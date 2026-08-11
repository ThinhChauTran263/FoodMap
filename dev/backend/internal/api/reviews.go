package api

import (
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type reviewHandler struct {
	pool *pgxpool.Pool
}

type reviewDTO struct {
	ID        string    `json:"id"`
	Content   string    `json:"content"`
	PricePaid *int      `json:"price_paid"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
	User      struct {
		ID          string  `json:"id"`
		Username    string  `json:"username"`
		DisplayName *string `json:"display_name"`
		AvatarURL   *string `json:"avatar_url"`
	} `json:"user"`
}

// GET /api/v1/restaurants/:id/reviews?cursor=&limit=20
// Keyset pagination theo (created_at, id) — ổn định hơn OFFSET khi có dữ liệu mới chen vào.
func (h *reviewHandler) list(c *gin.Context) {
	rid := c.Param("id")
	limit := clampInt(c.DefaultQuery("limit", "20"), 1, 50)

	var curTs any
	var curID any
	if raw := c.Query("cursor"); raw != "" {
		ts, id, ok := decodeCursor(raw)
		if !ok {
			fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED", "cursor không hợp lệ", nil)
			return
		}
		curTs, curID = ts, id
	}

	rows, err := h.pool.Query(c, `
		SELECT rv.id, rv.content, rv.price_paid, rv.created_at, rv.updated_at,
		       u.id, u.username, u.display_name, u.avatar_url
		FROM reviews rv
		JOIN users u ON u.id = rv.user_id
		WHERE rv.restaurant_id = $1
		  AND ($2::timestamptz IS NULL OR (rv.created_at, rv.id) < ($2::timestamptz, $3::uuid))
		ORDER BY rv.created_at DESC, rv.id DESC
		LIMIT $4`,
		rid, curTs, curID, limit+1) // lấy dư 1 để biết còn trang sau không
	if err != nil {
		notFoundOrInternal(c, err)
		return
	}
	defer rows.Close()

	items := []reviewDTO{}
	for rows.Next() {
		var rv reviewDTO
		if err := rows.Scan(&rv.ID, &rv.Content, &rv.PricePaid, &rv.CreatedAt, &rv.UpdatedAt,
			&rv.User.ID, &rv.User.Username, &rv.User.DisplayName, &rv.User.AvatarURL); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
			return
		}
		items = append(items, rv)
	}
	if rows.Err() != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
		return
	}

	var next *string
	if len(items) > limit {
		items = items[:limit]
		last := items[len(items)-1]
		cur := encodeCursor(last.CreatedAt, last.ID)
		next = &cur
	}
	c.JSON(http.StatusOK, gin.H{"items": items, "next_cursor": next})
}

// POST /api/v1/restaurants/:id/reviews — mỗi người 1 review/quán (constraint DB).
// Lần đầu đóng góp cho quán → +5 điểm Thổ địa (kind 'dong_gop').
func (h *reviewHandler) create(c *gin.Context) {
	uid := c.GetString(ctxUserID)
	rid := c.Param("id")

	var req struct {
		Content   string `json:"content" binding:"required,min=1,max=4000"`
		PricePaid *int   `json:"price_paid" binding:"omitempty,gte=0"`
		Photos    []struct {
			URL        string  `json:"url" binding:"required,url"`
			StorageKey *string `json:"storage_key"`
		} `json:"photos" binding:"omitempty,max=3,dive"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"Nội dung review 1–4000 ký tự, tối đa 3 ảnh", err.Error())
		return
	}

	var reviewID string
	err := h.pool.QueryRow(c, `
		INSERT INTO reviews (restaurant_id, user_id, content, price_paid)
		VALUES ($1, $2, $3, $4)
		RETURNING id`,
		rid, uid, req.Content, req.PricePaid,
	).Scan(&reviewID)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) {
			switch {
			case pgErr.Code == "23505": // uq_review_per_user
				fail(c, http.StatusConflict, "CONFLICT",
					"Bạn đã review quán này — dùng PUT /reviews/{id} để sửa", nil)
				return
			case pgErr.Code == "23503" || pgErr.Code == "22P02":
				fail(c, http.StatusNotFound, "NOT_FOUND", "Quán không tồn tại", nil)
				return
			}
		}
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}

	// Ảnh kèm review (đã upload Cloudinary trước qua /uploads/sign) —
	// lỗi 1 ảnh không chặn review, chỉ ghi nhận số ảnh vào được
	photosSaved := 0
	for _, p := range req.Photos {
		if _, err := h.pool.Exec(c, `
			INSERT INTO photos (restaurant_id, review_id, uploaded_by, url, storage_key)
			VALUES ($1, $2, $3, $4, $5)`,
			rid, reviewID, uid, p.URL, p.StorageKey); err == nil {
			photosSaved++
		}
	}

	awarded := 0
	tag, err := h.pool.Exec(c, `
		INSERT INTO point_events (user_id, points, kind, restaurant_id)
		SELECT $1, 5, 'dong_gop', $2
		WHERE NOT EXISTS (
			SELECT 1 FROM point_events
			WHERE user_id = $1 AND kind = 'dong_gop' AND restaurant_id = $2)`,
		uid, rid)
	if err == nil && tag.RowsAffected() == 1 {
		awarded = 5
	}

	c.JSON(http.StatusCreated, gin.H{
		"id":             reviewID,
		"photos_saved":   photosSaved,
		"points_awarded": awarded,
	})
}

// PUT /api/v1/reviews/:id — chỉ sửa được review của chính mình
func (h *reviewHandler) update(c *gin.Context) {
	uid := c.GetString(ctxUserID)
	reviewID := c.Param("id")

	var req struct {
		Content   string `json:"content" binding:"required,min=1,max=4000"`
		PricePaid *int   `json:"price_paid" binding:"omitempty,gte=0"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"Nội dung review 1–4000 ký tự", err.Error())
		return
	}

	tag, err := h.pool.Exec(c, `
		UPDATE reviews SET content = $1, price_paid = $2
		WHERE id = $3 AND user_id = $4`,
		req.Content, req.PricePaid, reviewID, uid)
	if err != nil {
		notFoundOrInternal(c, err)
		return
	}
	if tag.RowsAffected() == 0 {
		fail(c, http.StatusNotFound, "NOT_FOUND",
			"Review không tồn tại hoặc không phải của bạn", nil)
		return
	}
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

// ---- cursor helpers: base64("RFC3339Nano|uuid") ----

func encodeCursor(ts time.Time, id string) string {
	return base64.RawURLEncoding.EncodeToString(
		[]byte(fmt.Sprintf("%s|%s", ts.Format(time.RFC3339Nano), id)))
}

func decodeCursor(raw string) (ts string, id string, ok bool) {
	b, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil {
		return "", "", false
	}
	parts := strings.SplitN(string(b), "|", 2)
	if len(parts) != 2 {
		return "", "", false
	}
	if _, err := time.Parse(time.RFC3339Nano, parts[0]); err != nil {
		return "", "", false
	}
	return parts[0], parts[1], true
}
