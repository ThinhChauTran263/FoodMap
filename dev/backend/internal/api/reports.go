package api

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type reportHandler struct {
	pool *pgxpool.Pool
}

// POST /api/v1/restaurants/:id/reports — màn "Có gì chưa đúng?" (Forms).
// Đủ 3 báo cáo trùng lý do → trigger DB tự chuyển quán sang 'flagged'
// (đã test ở migration 003) — response trả restaurant_status để client
// hiện ngay trạng thái mới.
func (h *reportHandler) create(c *gin.Context) {
	uid := c.GetString(ctxUserID)
	rid := c.Param("id")

	var req struct {
		Reason       string   `json:"reason" binding:"required,oneof=dong_cua_han sai_vi_tri sai_gio_mo_cua gia_thay_doi noi_dung_khong_phu_hop"`
		Note         *string  `json:"note" binding:"omitempty,max=1000"`
		SuggestedLat *float64 `json:"suggested_lat" binding:"omitempty,gte=-90,lte=90"`
		SuggestedLng *float64 `json:"suggested_lng" binding:"omitempty,gte=-180,lte=180"`
		PhotoID      *string  `json:"photo_id"`
		ReviewID     *string  `json:"review_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"reason phải thuộc 5 mã báo cáo", err.Error())
		return
	}
	// "Ghim lại vị trí đúng" phải đủ cả cặp tọa độ
	if (req.SuggestedLat == nil) != (req.SuggestedLng == nil) {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"suggested_lat và suggested_lng phải đi cùng nhau", nil)
		return
	}

	var reportID string
	err := h.pool.QueryRow(c, `
		INSERT INTO restaurant_reports
			(restaurant_id, user_id, reason, note, suggested_location, photo_id, review_id)
		VALUES ($1, $2, $3, $4,
		        CASE WHEN $5::float8 IS NULL THEN NULL
		             ELSE ST_SetSRID(ST_MakePoint($5, $6), 4326) END,
		        $7, $8)
		RETURNING id`,
		rid, uid, req.Reason, req.Note, req.SuggestedLng, req.SuggestedLat,
		req.PhotoID, req.ReviewID,
	).Scan(&reportID)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) {
			switch pgErr.Code {
			case "23505": // uq_report_per_user
				fail(c, http.StatusConflict, "CONFLICT",
					"Bạn đã báo cáo quán này với lý do này rồi", nil)
				return
			case "23503", "22P02":
				fail(c, http.StatusNotFound, "NOT_FOUND", "Quán không tồn tại", nil)
				return
			}
		}
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}

	var status string
	_ = h.pool.QueryRow(c,
		`SELECT status FROM restaurants WHERE id = $1`, rid).Scan(&status)

	c.JSON(http.StatusCreated, gin.H{
		"id":                reportID,
		"restaurant_status": status, // 'flagged' nếu báo cáo này là cái thứ 3
	})
}
