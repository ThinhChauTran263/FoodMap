package api

import (
	"crypto/sha1"
	"encoding/hex"
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"foodmap/backend/internal/config"
)

type uploadHandler struct {
	cfg config.Config
}

// POST /api/v1/uploads/sign — ký để client upload THẲNG lên Cloudinary
// (bytes ảnh không đi qua Go — mục 3.6 contract).
// Client sau đó POST multipart tới upload_url với các field:
//
//	file, api_key, timestamp, folder, signature
//
// rồi lấy secure_url + public_id từ response của Cloudinary đưa vào photos[].
func (h *uploadHandler) sign(c *gin.Context) {
	if h.cfg.CloudinaryCloudName == "" || h.cfg.CloudinaryAPIKey == "" || h.cfg.CloudinaryAPISecret == "" {
		fail(c, http.StatusNotImplemented, "NOT_CONFIGURED",
			"Chưa cấu hình CLOUDINARY_* trong .env (tạo tài khoản free tại cloudinary.com)", nil)
		return
	}

	timestamp := time.Now().Unix()
	folder := "foodmap/places"

	// Chữ ký Cloudinary: sha1 của chuỗi param (sắp theo alphabet) + api_secret
	toSign := fmt.Sprintf("folder=%s&timestamp=%d%s",
		folder, timestamp, h.cfg.CloudinaryAPISecret)
	sum := sha1.Sum([]byte(toSign))

	c.JSON(http.StatusOK, gin.H{
		"cloud_name": h.cfg.CloudinaryCloudName,
		"api_key":    h.cfg.CloudinaryAPIKey,
		"timestamp":  timestamp,
		"folder":     folder,
		"signature":  hex.EncodeToString(sum[:]),
		"upload_url": fmt.Sprintf("https://api.cloudinary.com/v1_1/%s/image/upload",
			h.cfg.CloudinaryCloudName),
	})
}
