package api

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// ---- GET /api/v1/restaurants/:id — sheet chi tiết 95% / trang SEO ----

func (h *restaurantHandler) detail(c *gin.Context) {
	rid := c.Param("id")

	var uid any
	if s := c.GetString(ctxUserID); s != "" {
		uid = s
	}

	type detailDTO struct {
		ID            string   `json:"id"`
		Name          string   `json:"name"`
		Description   *string  `json:"description"`
		Address       *string  `json:"address"`
		Phone         *string  `json:"phone"`
		PriceMin      *int     `json:"price_min"`
		PriceMax      *int     `json:"price_max"`
		Status        string   `json:"status"`
		Lat           float64  `json:"lat"`
		Lng           float64  `json:"lng"`
		PercentKhen   *int     `json:"percent_khen"`
		VoteCount     int      `json:"vote_count"`
		UpvoteCount   int      `json:"upvote_count"`
		DownvoteCount int      `json:"downvote_count"`
		ReviewCount   int      `json:"review_count"`
		CategorySlugs []string `json:"category_slugs"`
		IsOpen        bool     `json:"is_open"`
		MyVote        *int16   `json:"my_vote"`
	}
	var d detailDTO
	err := h.pool.QueryRow(c, `
		SELECT r.id, r.name, r.description, r.address, r.phone,
		       r.price_min, r.price_max, r.status,
		       ST_Y(r.location)::float8, ST_X(r.location)::float8,
		       r.upvote_count, r.downvote_count, r.review_count,
		       `+categorySlugsExpr+`,
		       `+openNowExpr+`,
		       (SELECT value FROM restaurant_votes
		        WHERE restaurant_id = r.id AND user_id = $2)
		FROM restaurants r
		WHERE r.id = $1 AND r.status <> 'hidden'`,
		rid, uid,
	).Scan(&d.ID, &d.Name, &d.Description, &d.Address, &d.Phone,
		&d.PriceMin, &d.PriceMax, &d.Status, &d.Lat, &d.Lng,
		&d.UpvoteCount, &d.DownvoteCount, &d.ReviewCount,
		&d.CategorySlugs, &d.IsOpen, &d.MyVote)
	if err != nil {
		notFoundOrInternal(c, err)
		return
	}
	d.VoteCount = d.UpvoteCount + d.DownvoteCount
	d.PercentKhen = percentKhen(d.UpvoteCount, d.DownvoteCount)

	// Ảnh (cover trước)
	type photoDTO struct {
		ID      string `json:"id"`
		URL     string `json:"url"`
		IsCover bool   `json:"is_cover"`
	}
	photos := []photoDTO{}
	rows, err := h.pool.Query(c, `
		SELECT id, url, is_cover FROM photos
		WHERE restaurant_id = $1
		ORDER BY is_cover DESC, created_at ASC LIMIT 20`, rid)
	if err == nil {
		for rows.Next() {
			var p photoDTO
			if rows.Scan(&p.ID, &p.URL, &p.IsCover) == nil {
				photos = append(photos, p)
			}
		}
		rows.Close()
	}

	// Giờ mở cửa (ISO: 1 = Thứ 2 … 7 = CN; close < open = ca qua đêm)
	type hourDTO struct {
		DayOfWeek int    `json:"day_of_week"`
		Open      string `json:"open"`
		Close     string `json:"close"`
	}
	hours := []hourDTO{}
	rows, err = h.pool.Query(c, `
		SELECT day_of_week, to_char(open_time, 'HH24:MI'), to_char(close_time, 'HH24:MI')
		FROM opening_hours WHERE restaurant_id = $1
		ORDER BY day_of_week, open_time`, rid)
	if err == nil {
		for rows.Next() {
			var hr hourDTO
			if rows.Scan(&hr.DayOfWeek, &hr.Open, &hr.Close) == nil {
				hours = append(hours, hr)
			}
		}
		rows.Close()
	}

	// Thống kê lý do downvote — hiển thị "Hết bán ×5" (query mẫu b của 003)
	type reasonDTO struct {
		Reason string `json:"reason"`
		Count  int    `json:"count"`
	}
	reasons := []reasonDTO{}
	rows, err = h.pool.Query(c, `
		SELECT reason, count(*)::int FROM restaurant_votes
		WHERE restaurant_id = $1 AND value = -1 AND reason IS NOT NULL
		GROUP BY reason ORDER BY count(*) DESC`, rid)
	if err == nil {
		for rows.Next() {
			var rd reasonDTO
			if rows.Scan(&rd.Reason, &rd.Count) == nil {
				reasons = append(reasons, rd)
			}
		}
		rows.Close()
	}

	c.JSON(http.StatusOK, gin.H{
		"restaurant":       d,
		"photos":           photos,
		"opening_hours":    hours,
		"downvote_reasons": reasons,
	})
}

// ---- POST /api/v1/restaurants — Pin Drop (form B2 của design, +10 điểm) ----

func (h *restaurantHandler) create(c *gin.Context) {
	uid := c.GetString(ctxUserID)

	var req struct {
		Name          string   `json:"name" binding:"required,min=2,max=120"`
		Lat           float64  `json:"lat" binding:"required,gte=-90,lte=90"`
		Lng           float64  `json:"lng" binding:"required,gte=-180,lte=180"`
		Address       *string  `json:"address"`
		Description   *string  `json:"description"`
		CategorySlugs []string `json:"category_slugs" binding:"omitempty,max=5"`
		PriceMin      *int     `json:"price_min" binding:"omitempty,gte=0"`
		PriceMax      *int     `json:"price_max" binding:"omitempty,gte=0"`
		OpeningHours  []struct {
			DayOfWeek int    `json:"day_of_week" binding:"required,gte=1,lte=7"`
			Open      string `json:"open" binding:"required"`
			Close     string `json:"close" binding:"required"`
		} `json:"opening_hours" binding:"omitempty,max=21,dive"`
		FirstReview *struct {
			Content   string `json:"content" binding:"required,min=1,max=4000"`
			PricePaid *int   `json:"price_paid" binding:"omitempty,gte=0"`
		} `json:"first_review"`
		Photos []struct {
			URL        string  `json:"url" binding:"required,url"`
			StorageKey *string `json:"storage_key"`
		} `json:"photos" binding:"omitempty,max=5,dive"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"Dữ liệu ghim quán không hợp lệ", err.Error())
		return
	}
	if req.PriceMin != nil && req.PriceMax != nil && *req.PriceMin > *req.PriceMax {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"price_min phải ≤ price_max", nil)
		return
	}

	tx, err := h.pool.Begin(c)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}
	defer tx.Rollback(c) // no-op nếu đã Commit

	var rid string
	err = tx.QueryRow(c, `
		INSERT INTO restaurants (created_by, name, description, address, location, price_min, price_max)
		VALUES ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326), $7, $8)
		RETURNING id`,
		uid, req.Name, req.Description, req.Address, req.Lng, req.Lat, req.PriceMin, req.PriceMax,
	).Scan(&rid)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Không tạo được quán", nil)
		return
	}

	if len(req.CategorySlugs) > 0 {
		if _, err = tx.Exec(c, `
			INSERT INTO restaurant_categories (restaurant_id, category_id)
			SELECT $1, id FROM categories WHERE slug = ANY($2)`,
			rid, req.CategorySlugs); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi gán danh mục", nil)
			return
		}
	}

	for _, oh := range req.OpeningHours {
		if _, err = tx.Exec(c, `
			INSERT INTO opening_hours (restaurant_id, day_of_week, open_time, close_time)
			VALUES ($1, $2, $3::time, $4::time)
			ON CONFLICT DO NOTHING`,
			rid, oh.DayOfWeek, oh.Open, oh.Close); err != nil {
			fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
				"Giờ mở cửa không hợp lệ (định dạng HH:MM)", nil)
			return
		}
	}

	if req.FirstReview != nil {
		if _, err = tx.Exec(c, `
			INSERT INTO reviews (restaurant_id, user_id, content, price_paid)
			VALUES ($1, $2, $3, $4)`,
			rid, uid, req.FirstReview.Content, req.FirstReview.PricePaid); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi lưu review", nil)
			return
		}
	}

	for i, p := range req.Photos {
		if _, err = tx.Exec(c, `
			INSERT INTO photos (restaurant_id, uploaded_by, url, storage_key, is_cover)
			VALUES ($1, $2, $3, $4, $5)`,
			rid, uid, p.URL, p.StorageKey, i == 0); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi lưu ảnh", nil)
			return
		}
	}

	// +10 điểm Thổ địa — "người đầu tiên ghim quán này" (màn B3 của design)
	if _, err = tx.Exec(c, `
		INSERT INTO point_events (user_id, points, kind, restaurant_id)
		VALUES ($1, 10, 'ghim_quan', $2)`, uid, rid); err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi cộng điểm", nil)
		return
	}

	if err = tx.Commit(c); err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"id":             rid,
		"points_awarded": 10,
		"message":        "Đã ghim! Quán hiện ngay trên bản đồ cộng đồng.",
	})
}

// ---- helper chung cho lỗi tra cứu theo id ----

func notFoundOrInternal(c *gin.Context, err error) {
	var pgErr *pgconn.PgError
	if errors.Is(err, pgx.ErrNoRows) ||
		(errors.As(err, &pgErr) && pgErr.Code == "22P02") { // id không phải uuid
		fail(c, http.StatusNotFound, "NOT_FOUND", "Quán không tồn tại", nil)
		return
	}
	fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
}
