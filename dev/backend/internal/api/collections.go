package api

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

type collectionHandler struct {
	pool *pgxpool.Pool
}

const defaultCollection = "Muốn thử"

// PUT /api/v1/me/saved/:rid — bookmark nhanh 1 chạm: tự tạo bộ "Muốn thử"
// nếu chưa có rồi thêm quán vào (idempotent).
func (h *collectionHandler) save(c *gin.Context) {
	uid := c.GetString(ctxUserID)
	rid := c.Param("rid")

	var colID string
	err := h.pool.QueryRow(c, `
		WITH ins AS (
			INSERT INTO collections (user_id, name)
			VALUES ($1, $2)
			ON CONFLICT (user_id, name) DO NOTHING
			RETURNING id
		)
		SELECT id FROM ins
		UNION ALL
		SELECT id FROM collections WHERE user_id = $1 AND name = $2
		LIMIT 1`,
		uid, defaultCollection,
	).Scan(&colID)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}

	if _, err := h.pool.Exec(c, `
		INSERT INTO collection_items (collection_id, restaurant_id)
		VALUES ($1, $2) ON CONFLICT DO NOTHING`,
		colID, rid); err != nil {
		notFoundOrInternal(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"saved": true})
}

// DELETE /api/v1/me/saved/:rid — bỏ lưu khỏi MỌI bộ sưu tập của user
func (h *collectionHandler) unsave(c *gin.Context) {
	uid := c.GetString(ctxUserID)
	rid := c.Param("rid")

	_, err := h.pool.Exec(c, `
		DELETE FROM collection_items ci
		USING collections col
		WHERE col.id = ci.collection_id
		  AND col.user_id = $1 AND ci.restaurant_id = $2`,
		uid, rid)
	if err != nil {
		notFoundOrInternal(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"saved": false})
}

// GET /api/v1/me/saved — danh sách quán đã lưu (tab "Đã lưu")
func (h *collectionHandler) listSaved(c *gin.Context) {
	uid := c.GetString(ctxUserID)

	rows, err := h.pool.Query(c, `
		SELECT DISTINCT ON (r.id)
		       r.id, r.name, r.address, r.price_min, r.price_max,
		       r.upvote_count, r.downvote_count, r.status,
		       ST_Y(r.location)::float8, ST_X(r.location)::float8,
		       col.name AS collection_name, ci.added_at,
		       `+categorySlugsExpr+`,
		       `+openNowExpr+`
		FROM collection_items ci
		JOIN collections col ON col.id = ci.collection_id AND col.user_id = $1
		JOIN restaurants r  ON r.id = ci.restaurant_id AND r.status <> 'hidden'
		ORDER BY r.id, ci.added_at DESC`,
		uid)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi truy vấn", nil)
		return
	}
	defer rows.Close()

	type item struct {
		ID             string   `json:"id"`
		Name           string   `json:"name"`
		Address        *string  `json:"address"`
		PriceMin       *int     `json:"price_min"`
		PriceMax       *int     `json:"price_max"`
		PercentKhen    *int     `json:"percent_khen"`
		VoteCount      int      `json:"vote_count"`
		Status         string   `json:"status"`
		Lat            float64  `json:"lat"`
		Lng            float64  `json:"lng"`
		CollectionName string   `json:"collection_name"`
		AddedAt        string   `json:"added_at"`
		CategorySlugs  []string `json:"category_slugs"`
		IsOpen         bool     `json:"is_open"`
	}
	items := []item{}
	for rows.Next() {
		var it item
		var up, down int
		if err := rows.Scan(&it.ID, &it.Name, &it.Address, &it.PriceMin, &it.PriceMax,
			&up, &down, &it.Status, &it.Lat, &it.Lng,
			&it.CollectionName, &it.AddedAt,
			&it.CategorySlugs, &it.IsOpen); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
			return
		}
		it.VoteCount = up + down
		it.PercentKhen = percentKhen(up, down)
		items = append(items, it)
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

// GET /api/v1/me/saved/:rid — kiểm tra 1 quán đã lưu chưa (cho nút bookmark)
func (h *collectionHandler) isSaved(c *gin.Context) {
	uid := c.GetString(ctxUserID)
	rid := c.Param("rid")

	var saved bool
	err := h.pool.QueryRow(c, `
		SELECT EXISTS (
			SELECT 1 FROM collection_items ci
			JOIN collections col ON col.id = ci.collection_id
			WHERE col.user_id = $1 AND ci.restaurant_id = $2)`,
		uid, rid,
	).Scan(&saved)
	if err != nil {
		notFoundOrInternal(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"saved": saved})
}
