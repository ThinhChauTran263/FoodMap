package api

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

// Hai màn admin còn lại của design kit: "Quản Lý Quán" + "Người Dùng".
// requireStaff cho xem; riêng sửa USER phải là admin thật (moderator chỉ xem).

// GET /api/v1/admin/restaurants?status=&q=
func (h *adminHandler) listRestaurants(c *gin.Context) {
	status := c.Query("status") // '' = tất cả | active | flagged | hidden
	q := c.Query("q")

	rows, err := h.pool.Query(c, `
		SELECT r.id, r.name, r.address, r.status,
		       r.upvote_count, r.downvote_count, r.review_count, r.created_at,
		       u.username,
		       (SELECT count(*)::int FROM restaurant_reports rp
		        WHERE rp.restaurant_id = r.id AND rp.status = 'pending') AS pending_reports
		FROM restaurants r
		LEFT JOIN users u ON u.id = r.created_by
		WHERE ($1 = '' OR r.status = $1)
		  AND ($2 = '' OR vn_unaccent(lower(r.name)) LIKE '%' || vn_unaccent(lower($2)) || '%')
		ORDER BY r.created_at DESC
		LIMIT 50`, status, q)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi truy vấn", nil)
		return
	}
	defer rows.Close()

	type item struct {
		ID             string  `json:"id"`
		Name           string  `json:"name"`
		Address        *string `json:"address"`
		Status         string  `json:"status"`
		UpvoteCount    int     `json:"upvote_count"`
		DownvoteCount  int     `json:"downvote_count"`
		ReviewCount    int     `json:"review_count"`
		CreatedAt      string  `json:"created_at"`
		CreatedBy      *string `json:"created_by"`
		PendingReports int     `json:"pending_reports"`
	}
	items := []item{}
	for rows.Next() {
		var it item
		if err := rows.Scan(&it.ID, &it.Name, &it.Address, &it.Status,
			&it.UpvoteCount, &it.DownvoteCount, &it.ReviewCount, &it.CreatedAt,
			&it.CreatedBy, &it.PendingReports); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
			return
		}
		items = append(items, it)
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

// PUT /api/v1/admin/restaurants/:id  {"status": "active" | "flagged" | "hidden"}
// Ẩn/hiện/gỡ cờ thủ công — ngoài luồng tự động của reports.
func (h *adminHandler) setRestaurantStatus(c *gin.Context) {
	var req struct {
		Status string `json:"status" binding:"required,oneof=active flagged hidden"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"status phải là active/flagged/hidden", nil)
		return
	}

	tag, err := h.pool.Exec(c,
		`UPDATE restaurants SET status = $1 WHERE id = $2`, req.Status, c.Param("id"))
	if err != nil || tag.RowsAffected() == 0 {
		notFoundOrInternal(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"status": req.Status})
}

// GET /api/v1/admin/users?q=
func (h *adminHandler) listUsers(c *gin.Context) {
	q := c.Query("q")

	rows, err := h.pool.Query(c, `
		SELECT u.id, u.username, u.email, u.phone, u.points, u.role, u.is_active, u.created_at,
		       (SELECT count(*)::int FROM restaurants r WHERE r.created_by = u.id) AS quan_count,
		       (SELECT count(*)::int FROM restaurant_votes v WHERE v.user_id = u.id) AS vote_count
		FROM users u
		WHERE ($1 = '' OR u.username ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%')
		ORDER BY u.points DESC, u.created_at ASC
		LIMIT 50`, q)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi truy vấn", nil)
		return
	}
	defer rows.Close()

	type item struct {
		ID        string  `json:"id"`
		Username  string  `json:"username"`
		Email     *string `json:"email"`
		Phone     *string `json:"phone"`
		Points    int     `json:"points"`
		Role      string  `json:"role"`
		IsActive  bool    `json:"is_active"`
		CreatedAt string  `json:"created_at"`
		QuanCount int     `json:"quan_count"`
		VoteCount int     `json:"vote_count"`
	}
	items := []item{}
	for rows.Next() {
		var it item
		if err := rows.Scan(&it.ID, &it.Username, &it.Email, &it.Phone,
			&it.Points, &it.Role, &it.IsActive, &it.CreatedAt,
			&it.QuanCount, &it.VoteCount); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
			return
		}
		items = append(items, it)
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

// PUT /api/v1/admin/users/:id  {"is_active": bool?, "role": "user|moderator|admin"?}
// Khoá/mở tài khoản (design: "Khoá vote") + phân quyền. CHỈ admin thật —
// moderator không sửa được user; không ai tự khoá chính mình.
func (h *adminHandler) updateUser(c *gin.Context) {
	callerID := c.GetString(ctxUserID)
	targetID := c.Param("id")

	var callerRole string
	if err := h.pool.QueryRow(c,
		`SELECT role FROM users WHERE id = $1`, callerID).Scan(&callerRole); err != nil || callerRole != "admin" {
		fail(c, http.StatusForbidden, "FORBIDDEN", "Chỉ admin mới sửa được người dùng", nil)
		return
	}

	var req struct {
		IsActive *bool   `json:"is_active"`
		Role     *string `json:"role" binding:"omitempty,oneof=user moderator admin"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"role phải là user/moderator/admin", nil)
		return
	}
	if targetID == callerID && req.IsActive != nil && !*req.IsActive {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"Không thể tự khoá tài khoản của chính mình", nil)
		return
	}

	tag, err := h.pool.Exec(c, `
		UPDATE users SET
			is_active = COALESCE($1, is_active),
			role      = COALESCE($2, role)
		WHERE id = $3`, req.IsActive, req.Role, targetID)
	if err != nil || tag.RowsAffected() == 0 {
		notFoundOrInternal(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}
