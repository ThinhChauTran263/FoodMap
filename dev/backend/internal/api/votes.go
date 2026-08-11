package api

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type voteHandler struct {
	pool *pgxpool.Pool
}

// PUT /api/v1/restaurants/:id/vote
// Idempotent: vote mới / đổi chiều / bấm lại đều là request này —
// SQL = query mẫu (e) của 001 + reason/distance của 003; trigger DB tự
// đồng bộ upvote_count/downvote_count nên Go không phải đếm gì cả.
func (h *voteHandler) put(c *gin.Context) {
	uid := c.GetString(ctxUserID)
	rid := c.Param("id")

	var req struct {
		Value     int    `json:"value" binding:"required,oneof=1 -1"`
		Reason    string `json:"reason" binding:"omitempty,oneof=het_ban dat_hon_niem_yet khong_ngon chat_luong_tut"`
		DistanceM *int   `json:"distance_m" binding:"omitempty,gte=0"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"value phải là 1 hoặc -1; reason thuộc 4 mã downvote", err.Error())
		return
	}
	// Lý do chỉ đi kèm downvote (DB cũng có constraint chặn — đây là lớp
	// validate sớm để trả lỗi đẹp)
	if req.Value == 1 && req.Reason != "" {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"Upvote không kèm reason", nil)
		return
	}

	var reason any
	if req.Reason != "" {
		reason = req.Reason
	}

	_, err := h.pool.Exec(c, `
		INSERT INTO restaurant_votes (restaurant_id, user_id, value, reason, voted_distance_m)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (restaurant_id, user_id) DO UPDATE
		    SET value = EXCLUDED.value,
		        reason = EXCLUDED.reason,
		        voted_distance_m = EXCLUDED.voted_distance_m`,
		rid, uid, req.Value, reason, req.DistanceM)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) {
			// 23503 = quán không tồn tại; 22P02 = id không phải uuid
			if pgErr.Code == "23503" || pgErr.Code == "22P02" {
				fail(c, http.StatusNotFound, "NOT_FOUND", "Quán không tồn tại", nil)
				return
			}
		}
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}

	// +2 điểm Thổ địa cho lần vote ĐẦU TIÊN với quán này (design UX Vote #6).
	// Trigger sync_user_points của 003 tự cộng vào users.points.
	awarded := 0
	tag, err := h.pool.Exec(c, `
		INSERT INTO point_events (user_id, points, kind, restaurant_id)
		SELECT $1, 2, 'vote', $2
		WHERE NOT EXISTS (
			SELECT 1 FROM point_events
			WHERE user_id = $1 AND kind = 'vote' AND restaurant_id = $2)`,
		uid, rid)
	if err == nil && tag.RowsAffected() == 1 {
		awarded = 2
	}

	h.respondCounters(c, rid, uid, awarded)
}

// DELETE /api/v1/restaurants/:id/vote — bỏ vote
func (h *voteHandler) remove(c *gin.Context) {
	uid := c.GetString(ctxUserID)
	rid := c.Param("id")

	_, err := h.pool.Exec(c,
		`DELETE FROM restaurant_votes WHERE restaurant_id = $1 AND user_id = $2`,
		rid, uid)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "22P02" {
			fail(c, http.StatusNotFound, "NOT_FOUND", "Quán không tồn tại", nil)
			return
		}
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}

	h.respondCounters(c, rid, uid, 0)
}

// Trả số liệu MỚI sau khi vote để client reconcile optimistic update
// (shape đúng mục 3.4 của contract).
func (h *voteHandler) respondCounters(c *gin.Context, rid, uid string, awarded int) {
	var up, down int
	var myVote *int16
	err := h.pool.QueryRow(c, `
		SELECT r.upvote_count, r.downvote_count,
		       (SELECT value FROM restaurant_votes
		        WHERE restaurant_id = r.id AND user_id = $2) AS my_vote
		FROM restaurants r WHERE r.id = $1`,
		rid, uid,
	).Scan(&up, &down, &myVote)
	if err != nil {
		fail(c, http.StatusNotFound, "NOT_FOUND", "Quán không tồn tại", nil)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"my_vote":        myVote,
		"upvote_count":   up,
		"downvote_count": down,
		"percent_khen":   percentKhen(up, down),
		"vote_count":     up + down,
		"points_awarded": awarded,
	})
}
