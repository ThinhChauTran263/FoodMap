package api

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

const ctxUserID = "user_id"

// requireAuth: chặn nếu thiếu/sai token. Client nhận 401 → mở login sheet,
// giữ hành động trong pending queue rồi replay (cơ chế vote-trước-login).
func requireAuth(secret string) gin.HandlerFunc {
	return func(c *gin.Context) {
		uid, ok := userIDFromHeader(c, secret)
		if !ok {
			fail(c, http.StatusUnauthorized, "UNAUTHORIZED",
				"Cần đăng nhập để thực hiện hành động này", nil)
			return
		}
		c.Set(ctxUserID, uid)
		c.Next()
	}
}

// optionalAuth: có token hợp lệ thì cá nhân hóa response (my_vote...),
// không có vẫn cho qua — dùng cho các endpoint đọc công khai.
func optionalAuth(secret string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if uid, ok := userIDFromHeader(c, secret); ok {
			c.Set(ctxUserID, uid)
		}
		c.Next()
	}
}

func userIDFromHeader(c *gin.Context, secret string) (string, bool) {
	h := c.GetHeader("Authorization")
	if !strings.HasPrefix(h, "Bearer ") {
		return "", false
	}
	tok, err := jwt.Parse(strings.TrimPrefix(h, "Bearer "), func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, jwt.ErrSignatureInvalid
		}
		return []byte(secret), nil
	})
	if err != nil || !tok.Valid {
		return "", false
	}
	claims, ok := tok.Claims.(jwt.MapClaims)
	if !ok {
		return "", false
	}
	sub, _ := claims["sub"].(string)
	return sub, sub != ""
}
