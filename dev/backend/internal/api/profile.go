package api

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

// Sửa hồ sơ + xoá tài khoản (màn "Sửa hồ sơ" và dialog nguy hiểm trong Forms
// của design kit). Method gắn vào authHandler để dùng chung pool + cookie.

// PUT /api/v1/me — chỉ cập nhật field nào client gửi (nil = giữ nguyên)
func (h *authHandler) updateMe(c *gin.Context) {
	uid := c.GetString(ctxUserID)

	var req struct {
		DisplayName *string `json:"display_name" binding:"omitempty,max=60"`
		Bio         *string `json:"bio" binding:"omitempty,max=300"`
		AvatarURL   *string `json:"avatar_url" binding:"omitempty,url"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"display_name ≤60, bio ≤300, avatar_url phải là URL", err.Error())
		return
	}

	var u userDTO
	err := h.pool.QueryRow(c, `
		UPDATE users SET
			display_name = COALESCE($1, display_name),
			bio          = COALESCE($2, bio),
			avatar_url   = COALESCE($3, avatar_url)
		WHERE id = $4 AND is_active
		RETURNING `+userCols,
		req.DisplayName, req.Bio, req.AvatarURL, uid,
	).Scan(&u.ID, &u.Username, &u.Email, &u.DisplayName, &u.AvatarURL, &u.Points)
	if err != nil {
		fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "Phiên không hợp lệ", nil)
		return
	}
	c.JSON(http.StatusOK, gin.H{"user": u})
}

// POST /api/v1/me/deactivate — vô hiệu hóa tài khoản + xóa cookie refresh.
// Design nói "30 ngày để đổi ý — đăng nhập lại là khôi phục": ở đây login
// filter is_active nên chưa tự khôi phục; admin bật lại qua /admin/users
// (TODO R3: luồng tự khôi phục trong 30 ngày).
func (h *authHandler) deactivateMe(c *gin.Context) {
	uid := c.GetString(ctxUserID)

	tag, err := h.pool.Exec(c,
		`UPDATE users SET is_active = false WHERE id = $1 AND is_active`, uid)
	if err != nil || tag.RowsAffected() == 0 {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Không vô hiệu hóa được", nil)
		return
	}
	h.setRefreshCookie(c, "", -1)
	c.JSON(http.StatusOK, gin.H{
		"status":  "deactivated",
		"message": "Tài khoản đã vô hiệu hóa. Đóng góp của bạn vẫn ở lại với cộng đồng (ẩn danh dần).",
	})
}
