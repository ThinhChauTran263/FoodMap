package api

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Triết lý admin trong design kit: "cộng đồng tự vận hành, admin chỉ xử lý
// ngoại lệ" — nên API admin gọn: số liệu tổng quan + hàng chờ báo cáo + 2 nút
// hành động. Nâng cấp user thành admin bằng SQL:
//
//	UPDATE users SET role='admin' WHERE username='<bạn>';
type adminHandler struct {
	pool *pgxpool.Pool
}

// Middleware: yêu cầu role admin/moderator (tra DB — tần suất admin thấp,
// khỏi nhét role vào JWT cho phức tạp)
func requireStaff(pool *pgxpool.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		uid := c.GetString(ctxUserID)
		var role string
		err := pool.QueryRow(c, `SELECT role FROM users WHERE id = $1 AND is_active`, uid).Scan(&role)
		if err != nil || (role != "admin" && role != "moderator") {
			fail(c, http.StatusForbidden, "FORBIDDEN", "Cần quyền quản trị", nil)
			return
		}
		c.Next()
	}
}

// GET /api/v1/admin/stats — số liệu cho màn Tổng quan
func (h *adminHandler) stats(c *gin.Context) {
	var s struct {
		Restaurants    int `json:"restaurants"`
		RestaurantsNew int `json:"restaurants_new_30d"`
		Users          int `json:"users"`
		Votes          int `json:"votes"`
		PendingReports int `json:"pending_reports"`
		Flagged        int `json:"flagged_restaurants"`
	}
	err := h.pool.QueryRow(c, `
		SELECT
		  (SELECT count(*) FROM restaurants WHERE status <> 'hidden'),
		  (SELECT count(*) FROM restaurants WHERE created_at > now() - interval '30 days'),
		  (SELECT count(*) FROM users WHERE is_active),
		  (SELECT count(*) FROM restaurant_votes),
		  (SELECT count(*) FROM restaurant_reports WHERE status = 'pending'),
		  (SELECT count(*) FROM restaurants WHERE status = 'flagged')`,
	).Scan(&s.Restaurants, &s.RestaurantsNew, &s.Users, &s.Votes, &s.PendingReports, &s.Flagged)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi truy vấn", nil)
		return
	}
	c.JSON(http.StatusOK, s)
}

// GET /api/v1/admin/reports?status=pending — hàng chờ kiểm duyệt,
// gộp sẵn ngữ cảnh (quán nào, bao nhiêu báo cáo trùng) đúng spec kit.
func (h *adminHandler) listReports(c *gin.Context) {
	status := c.DefaultQuery("status", "pending")

	rows, err := h.pool.Query(c, `
		SELECT rp.id, rp.reason, rp.note, rp.status, rp.created_at,
		       r.id, r.name, r.status,
		       u.username,
		       (SELECT count(*) FROM restaurant_reports x
		        WHERE x.restaurant_id = rp.restaurant_id
		          AND x.reason = rp.reason AND x.status = 'pending') AS same_reason
		FROM restaurant_reports rp
		JOIN restaurants r ON r.id = rp.restaurant_id
		JOIN users u ON u.id = rp.user_id
		WHERE rp.status = $1
		ORDER BY rp.created_at ASC
		LIMIT 100`,
		status)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi truy vấn", nil)
		return
	}
	defer rows.Close()

	type item struct {
		ID               string  `json:"id"`
		Reason           string  `json:"reason"`
		Note             *string `json:"note"`
		Status           string  `json:"status"`
		CreatedAt        string  `json:"created_at"`
		RestaurantID     string  `json:"restaurant_id"`
		RestaurantName   string  `json:"restaurant_name"`
		RestaurantStatus string  `json:"restaurant_status"`
		ReportedBy       string  `json:"reported_by"`
		SameReasonCount  int     `json:"same_reason_count"`
	}
	items := []item{}
	for rows.Next() {
		var it item
		if err := rows.Scan(&it.ID, &it.Reason, &it.Note, &it.Status, &it.CreatedAt,
			&it.RestaurantID, &it.RestaurantName, &it.RestaurantStatus,
			&it.ReportedBy, &it.SameReasonCount); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
			return
		}
		items = append(items, it)
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

// POST /api/v1/admin/reports/:id/resolve  {"action": "confirmed" | "dismissed"}
// confirmed + dong_cua_han  → ẩn quán (status 'hidden')
// confirmed + sai_vi_tri    → cập nhật vị trí theo suggested_location (nếu có)
// dismissed                 → hết pending cùng lý do thì gỡ cờ quán
func (h *adminHandler) resolveReport(c *gin.Context) {
	uid := c.GetString(ctxUserID)
	reportID := c.Param("id")

	var req struct {
		Action string `json:"action" binding:"required,oneof=confirmed dismissed"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"action phải là confirmed hoặc dismissed", nil)
		return
	}

	tx, err := h.pool.Begin(c)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}
	defer tx.Rollback(c)

	var rid, reason string
	var hasSuggested bool
	err = tx.QueryRow(c, `
		UPDATE restaurant_reports
		SET status = $1, resolved_by = $2, resolved_at = now()
		WHERE id = $3 AND status = 'pending'
		RETURNING restaurant_id, reason, (suggested_location IS NOT NULL)`,
		req.Action, uid, reportID,
	).Scan(&rid, &reason, &hasSuggested)
	if err != nil {
		notFoundOrInternal(c, err)
		return
	}

	if req.Action == "confirmed" {
		switch {
		case reason == "dong_cua_han":
			_, err = tx.Exec(c, `UPDATE restaurants SET status = 'hidden' WHERE id = $1`, rid)
		case reason == "sai_vi_tri" && hasSuggested:
			_, err = tx.Exec(c, `
				UPDATE restaurants r SET location = rp.suggested_location, status = 'active'
				FROM restaurant_reports rp
				WHERE r.id = $1 AND rp.id = $2`, rid, reportID)
		}
	} else {
		// dismissed: không còn pending cùng lý do → gỡ cờ
		_, err = tx.Exec(c, `
			UPDATE restaurants SET status = 'active'
			WHERE id = $1 AND status = 'flagged'
			  AND NOT EXISTS (
			      SELECT 1 FROM restaurant_reports
			      WHERE restaurant_id = $1 AND status = 'pending')`, rid)
	}
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi cập nhật quán", nil)
		return
	}

	if err := tx.Commit(c); err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}

	var status string
	_ = h.pool.QueryRow(c, `SELECT status FROM restaurants WHERE id = $1`, rid).Scan(&status)
	c.JSON(http.StatusOK, gin.H{"status": "ok", "restaurant_status": status})
}
