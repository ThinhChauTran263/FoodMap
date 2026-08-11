package api

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Bộ sưu tập đầy đủ theo design kit ("Đã lưu — bộ sưu tập cá nhân, chia sẻ
// được như playlist"): CRUD + thêm/bớt quán vào bộ cụ thể + trang công khai.

// GET /api/v1/me/collections
func (h *collectionHandler) listCollections(c *gin.Context) {
	uid := c.GetString(ctxUserID)

	rows, err := h.pool.Query(c, `
		SELECT col.id, col.name, col.is_public, col.created_at,
		       (SELECT count(*)::int FROM collection_items ci
		        WHERE ci.collection_id = col.id) AS item_count
		FROM collections col
		WHERE col.user_id = $1
		ORDER BY col.created_at ASC`, uid)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi truy vấn", nil)
		return
	}
	defer rows.Close()

	type item struct {
		ID        string `json:"id"`
		Name      string `json:"name"`
		IsPublic  bool   `json:"is_public"`
		CreatedAt string `json:"created_at"`
		ItemCount int    `json:"item_count"`
	}
	items := []item{}
	for rows.Next() {
		var it item
		if err := rows.Scan(&it.ID, &it.Name, &it.IsPublic, &it.CreatedAt, &it.ItemCount); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
			return
		}
		items = append(items, it)
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

// POST /api/v1/me/collections  {"name": "...", "is_public": false}
func (h *collectionHandler) createCollection(c *gin.Context) {
	uid := c.GetString(ctxUserID)

	var req struct {
		Name     string `json:"name" binding:"required,min=1,max=60"`
		IsPublic bool   `json:"is_public"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED", "Tên bộ sưu tập 1–60 ký tự", nil)
		return
	}

	var id string
	err := h.pool.QueryRow(c, `
		INSERT INTO collections (user_id, name, is_public)
		VALUES ($1, $2, $3) RETURNING id`,
		uid, req.Name, req.IsPublic,
	).Scan(&id)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			fail(c, http.StatusConflict, "CONFLICT", "Bạn đã có bộ sưu tập tên này", nil)
			return
		}
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}
	c.JSON(http.StatusCreated, gin.H{"id": id})
}

// PUT /api/v1/me/collections/:id  {"name"?: string, "is_public"?: bool}
func (h *collectionHandler) updateCollection(c *gin.Context) {
	uid := c.GetString(ctxUserID)

	var req struct {
		Name     *string `json:"name" binding:"omitempty,min=1,max=60"`
		IsPublic *bool   `json:"is_public"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED", "Dữ liệu không hợp lệ", nil)
		return
	}

	tag, err := h.pool.Exec(c, `
		UPDATE collections SET
			name = COALESCE($1, name),
			is_public = COALESCE($2, is_public)
		WHERE id = $3 AND user_id = $4`,
		req.Name, req.IsPublic, c.Param("id"), uid)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			fail(c, http.StatusConflict, "CONFLICT", "Bạn đã có bộ sưu tập tên này", nil)
			return
		}
		notFoundOrInternal(c, err)
		return
	}
	if tag.RowsAffected() == 0 {
		fail(c, http.StatusNotFound, "NOT_FOUND", "Bộ sưu tập không tồn tại hoặc không phải của bạn", nil)
		return
	}
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

// DELETE /api/v1/me/collections/:id — items tự xóa theo (ON DELETE CASCADE)
func (h *collectionHandler) deleteCollection(c *gin.Context) {
	uid := c.GetString(ctxUserID)

	tag, err := h.pool.Exec(c,
		`DELETE FROM collections WHERE id = $1 AND user_id = $2`,
		c.Param("id"), uid)
	if err != nil {
		notFoundOrInternal(c, err)
		return
	}
	if tag.RowsAffected() == 0 {
		fail(c, http.StatusNotFound, "NOT_FOUND", "Bộ sưu tập không tồn tại hoặc không phải của bạn", nil)
		return
	}
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

// PUT /api/v1/me/collections/:id/items/:rid — thêm quán vào bộ cụ thể
func (h *collectionHandler) addItem(c *gin.Context) {
	uid := c.GetString(ctxUserID)
	colID, rid := c.Param("id"), c.Param("rid")

	// Xác minh chủ sở hữu trước — tách bạch lỗi 404 với "đã có sẵn"
	var owned bool
	if err := h.pool.QueryRow(c,
		`SELECT EXISTS (SELECT 1 FROM collections WHERE id = $1 AND user_id = $2)`,
		colID, uid).Scan(&owned); err != nil || !owned {
		fail(c, http.StatusNotFound, "NOT_FOUND", "Bộ sưu tập không tồn tại hoặc không phải của bạn", nil)
		return
	}

	if _, err := h.pool.Exec(c, `
		INSERT INTO collection_items (collection_id, restaurant_id)
		VALUES ($1, $2) ON CONFLICT DO NOTHING`, colID, rid); err != nil {
		notFoundOrInternal(c, err) // 23503/22P02 = quán không tồn tại
		return
	}
	c.JSON(http.StatusOK, gin.H{"saved": true})
}

// DELETE /api/v1/me/collections/:id/items/:rid
func (h *collectionHandler) removeItem(c *gin.Context) {
	uid := c.GetString(ctxUserID)

	_, err := h.pool.Exec(c, `
		DELETE FROM collection_items ci
		USING collections col
		WHERE col.id = ci.collection_id
		  AND ci.collection_id = $1 AND ci.restaurant_id = $2 AND col.user_id = $3`,
		c.Param("id"), c.Param("rid"), uid)
	if err != nil {
		notFoundOrInternal(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"saved": false})
}

// GET /api/v1/collections/:id — TRANG CÔNG KHAI (chia sẻ như playlist).
// Bộ private trả 404 (không lộ cả sự tồn tại).
func (h *collectionHandler) publicCollection(c *gin.Context) {
	colID := c.Param("id")

	var name, owner string
	var isPublic bool
	err := h.pool.QueryRow(c, `
		SELECT col.name, col.is_public, u.username
		FROM collections col JOIN users u ON u.id = col.user_id
		WHERE col.id = $1`, colID,
	).Scan(&name, &isPublic, &owner)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !isPublic) {
		fail(c, http.StatusNotFound, "NOT_FOUND", "Bộ sưu tập không tồn tại hoặc không công khai", nil)
		return
	}
	if err != nil {
		notFoundOrInternal(c, err)
		return
	}

	rows, err := h.pool.Query(c, `
		SELECT r.id, r.name, r.address, r.price_min, r.price_max,
		       r.upvote_count, r.downvote_count, r.status,
		       ST_Y(r.location)::float8, ST_X(r.location)::float8,
		       `+categorySlugsExpr+`,
		       `+openNowExpr+`
		FROM collection_items ci
		JOIN restaurants r ON r.id = ci.restaurant_id AND r.status <> 'hidden'
		WHERE ci.collection_id = $1
		ORDER BY ci.added_at DESC LIMIT 100`, colID)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi truy vấn", nil)
		return
	}
	defer rows.Close()

	type item struct {
		ID            string   `json:"id"`
		Name          string   `json:"name"`
		Address       *string  `json:"address"`
		PriceMin      *int     `json:"price_min"`
		PriceMax      *int     `json:"price_max"`
		PercentKhen   *int     `json:"percent_khen"`
		VoteCount     int      `json:"vote_count"`
		Status        string   `json:"status"`
		Lat           float64  `json:"lat"`
		Lng           float64  `json:"lng"`
		CategorySlugs []string `json:"category_slugs"`
		IsOpen        bool     `json:"is_open"`
	}
	items := []item{}
	for rows.Next() {
		var it item
		var up, down int
		if err := rows.Scan(&it.ID, &it.Name, &it.Address, &it.PriceMin, &it.PriceMax,
			&up, &down, &it.Status, &it.Lat, &it.Lng,
			&it.CategorySlugs, &it.IsOpen); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
			return
		}
		it.VoteCount = up + down
		it.PercentKhen = percentKhen(up, down)
		items = append(items, it)
	}

	c.JSON(http.StatusOK, gin.H{
		"name":  name,
		"owner": owner,
		"items": items,
	})
}
