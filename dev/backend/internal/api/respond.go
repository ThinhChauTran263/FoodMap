package api

import "github.com/gin-gonic/gin"

// Error shape thống nhất theo 04-api-contract-r1.md:
// { "error": { "code": "...", "message": "...", "details": {...} } }
type apiError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Details any    `json:"details,omitempty"`
}

func fail(c *gin.Context, status int, code, message string, details any) {
	c.AbortWithStatusJSON(status, gin.H{
		"error": apiError{Code: code, Message: message, Details: details},
	})
}

// percentKhen: quy tắc trong contract — dưới 10 lượt vote trả null
// để client hiện badge "Mới" thay vì bêu con số chưa đáng tin.
func percentKhen(up, down int) *int {
	total := up + down
	if total < 10 {
		return nil
	}
	p := int(float64(up)/float64(total)*100 + 0.5)
	return &p
}
