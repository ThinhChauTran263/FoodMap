package api

import (
	"net/http"
	"sort"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Bảng tin (design kit mục 06): "không phải feed vô tận — chỉ hoạt động
// quanh khu vực đã chọn: quán mới, vote nổi bật, và câu hỏi xác minh
// cộng đồng". 3 nguồn trong bán kính 5km, trộn theo thời gian, cắt 30.
type feedHandler struct {
	pool *pgxpool.Pool
}

type feedItem struct {
	Type      string    `json:"type"` // new_restaurant | new_review | flagged
	QuanID    string    `json:"quan_id"`
	QuanName  string    `json:"quan_name"`
	Username  *string   `json:"username,omitempty"`
	Excerpt   *string   `json:"excerpt,omitempty"`
	Reason    *string   `json:"reason,omitempty"`
	Count     *int      `json:"count,omitempty"`
	DistanceM int       `json:"distance_m"`
	At        time.Time `json:"at"`
}

// GET /api/v1/feed?lat=&lng=&radius_m=5000
func (h *feedHandler) list(c *gin.Context) {
	lat, err1 := strconv.ParseFloat(c.Query("lat"), 64)
	lng, err2 := strconv.ParseFloat(c.Query("lng"), 64)
	if err1 != nil || err2 != nil || lat < -90 || lat > 90 || lng < -180 || lng > 180 {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED", "Cần lat & lng hợp lệ", nil)
		return
	}
	radius := clampInt(c.DefaultQuery("radius_m", "5000"), 500, 20000)

	items := []feedItem{}

	// 1) Quán mới ghim (14 ngày)
	rows, err := h.pool.Query(c, `
		SELECT r.id, r.name, u.username, r.created_at,
		       ST_Distance(r.location::geography,
		                   ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography)::int
		FROM restaurants r
		LEFT JOIN users u ON u.id = r.created_by
		WHERE r.status <> 'hidden'
		  AND r.created_at > now() - interval '14 days'
		  AND ST_DWithin(r.location::geography,
		                 ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)
		ORDER BY r.created_at DESC LIMIT 15`, lng, lat, radius)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi truy vấn", nil)
		return
	}
	for rows.Next() {
		it := feedItem{Type: "new_restaurant"}
		if rows.Scan(&it.QuanID, &it.QuanName, &it.Username, &it.At, &it.DistanceM) == nil {
			items = append(items, it)
		}
	}
	rows.Close()

	// 2) Review mới (14 ngày)
	rows, err = h.pool.Query(c, `
		SELECT r.id, r.name, u.username, left(rv.content, 120), rv.created_at,
		       ST_Distance(r.location::geography,
		                   ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography)::int
		FROM reviews rv
		JOIN restaurants r ON r.id = rv.restaurant_id AND r.status <> 'hidden'
		JOIN users u ON u.id = rv.user_id
		WHERE rv.created_at > now() - interval '14 days'
		  AND ST_DWithin(r.location::geography,
		                 ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)
		ORDER BY rv.created_at DESC LIMIT 15`, lng, lat, radius)
	if err == nil {
		for rows.Next() {
			it := feedItem{Type: "new_review"}
			if rows.Scan(&it.QuanID, &it.QuanName, &it.Username, &it.Excerpt, &it.At, &it.DistanceM) == nil {
				items = append(items, it)
			}
		}
		rows.Close()
	}

	// 3) Câu hỏi xác minh cộng đồng: quán đang bị gắn cờ + lý do nhiều nhất
	rows, err = h.pool.Query(c, `
		SELECT r.id, r.name, rp.reason, count(*)::int, max(rp.created_at),
		       ST_Distance(r.location::geography,
		                   ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography)::int
		FROM restaurants r
		JOIN restaurant_reports rp ON rp.restaurant_id = r.id AND rp.status = 'pending'
		WHERE r.status = 'flagged'
		  AND ST_DWithin(r.location::geography,
		                 ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)
		GROUP BY r.id, r.name, rp.reason
		ORDER BY max(rp.created_at) DESC LIMIT 10`, lng, lat, radius)
	if err == nil {
		for rows.Next() {
			it := feedItem{Type: "flagged"}
			if rows.Scan(&it.QuanID, &it.QuanName, &it.Reason, &it.Count, &it.At, &it.DistanceM) == nil {
				items = append(items, it)
			}
		}
		rows.Close()
	}

	// Trộn theo thời gian, mới nhất trước, cắt 30
	sort.Slice(items, func(i, j int) bool { return items[i].At.After(items[j].At) })
	if len(items) > 30 {
		items = items[:30]
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}
