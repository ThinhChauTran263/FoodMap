package api

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"

	"foodmap/backend/internal/config"
)

func NewRouter(cfg config.Config, pool *pgxpool.Pool) *gin.Engine {
	r := gin.New()
	r.Use(gin.Logger(), gin.Recovery())

	r.GET("/healthz", func(c *gin.Context) {
		if err := pool.Ping(c); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Database không phản hồi", nil)
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	auth := &authHandler{
		pool:         pool,
		secret:       cfg.JWTSecret,
		googleClient: cfg.GoogleClientID,
		cookieSecure: cfg.CookieSecure,
	}
	rest := &restaurantHandler{pool: pool}
	votes := &voteHandler{pool: pool}
	reviews := &reviewHandler{pool: pool}
	reports := &reportHandler{pool: pool}
	uploads := &uploadHandler{cfg: cfg}
	searches := &searchHandler{pool: pool}
	cols := &collectionHandler{pool: pool}
	admin := &adminHandler{pool: pool}
	ai := &aiHandler{pool: pool, cfg: cfg}

	// Rate limit theo contract (per IP): auth 10/phút, vote 30/phút,
	// tạo quán 5/giờ (contract ghi 5/ngày — in-memory reset khi restart nên
	// dùng 5/giờ thực dụng hơn, siết lại khi có Redis), report 10/giờ.
	authRL := newRateLimiter(10, time.Minute)
	voteRL := newRateLimiter(30, time.Minute)
	createRL := newRateLimiter(5, time.Hour)
	reportRL := newRateLimiter(10, time.Hour)

	v1 := r.Group("/api/v1")
	{
		a := v1.Group("/auth", authRL.middleware())
		{
			a.POST("/register", auth.register)
			a.POST("/login", auth.login)
			a.POST("/google", auth.google)
			a.POST("/refresh", auth.refresh)
			a.POST("/logout", requireAuth(cfg.JWTSecret), auth.logout)
		}

		v1.GET("/me", requireAuth(cfg.JWTSecret), auth.me)
		v1.PUT("/me", requireAuth(cfg.JWTSecret), auth.updateMe)
		v1.POST("/me/deactivate", requireAuth(cfg.JWTSecret), auth.deactivateMe)
		v1.GET("/categories", rest.categories)

		// 🔓 optionalAuth: có đăng nhập thì response thêm my_vote
		v1.GET("/restaurants", optionalAuth(cfg.JWTSecret), rest.listInBbox)
		v1.GET("/restaurants/nearby", optionalAuth(cfg.JWTSecret), rest.nearby)
		v1.GET("/restaurants/:id", optionalAuth(cfg.JWTSecret), rest.detail)

		v1.POST("/restaurants", requireAuth(cfg.JWTSecret), createRL.middleware(), rest.create)

		v1.PUT("/restaurants/:id/vote", requireAuth(cfg.JWTSecret), voteRL.middleware(), votes.put)
		v1.DELETE("/restaurants/:id/vote", requireAuth(cfg.JWTSecret), voteRL.middleware(), votes.remove)

		v1.GET("/restaurants/:id/reviews", reviews.list)
		v1.POST("/restaurants/:id/reviews", requireAuth(cfg.JWTSecret), reviews.create)
		v1.PUT("/reviews/:id", requireAuth(cfg.JWTSecret), reviews.update)

		v1.POST("/restaurants/:id/reports", requireAuth(cfg.JWTSecret), reportRL.middleware(), reports.create)

		v1.POST("/uploads/sign", requireAuth(cfg.JWTSecret), uploads.sign)

		// R2 — tìm kiếm toàn cục + Đã lưu + Bảng tin
		v1.GET("/search", searches.search)
		v1.GET("/feed", (&feedHandler{pool: pool}).list)
		v1.GET("/me/saved", requireAuth(cfg.JWTSecret), cols.listSaved)
		v1.GET("/me/saved/:rid", requireAuth(cfg.JWTSecret), cols.isSaved)
		v1.PUT("/me/saved/:rid", requireAuth(cfg.JWTSecret), cols.save)
		v1.DELETE("/me/saved/:rid", requireAuth(cfg.JWTSecret), cols.unsave)

		// Bộ sưu tập đầy đủ (playlist chia sẻ được — design kit "Đã lưu")
		v1.GET("/me/collections", requireAuth(cfg.JWTSecret), cols.listCollections)
		v1.POST("/me/collections", requireAuth(cfg.JWTSecret), cols.createCollection)
		v1.PUT("/me/collections/:id", requireAuth(cfg.JWTSecret), cols.updateCollection)
		v1.DELETE("/me/collections/:id", requireAuth(cfg.JWTSecret), cols.deleteCollection)
		v1.PUT("/me/collections/:id/items/:rid", requireAuth(cfg.JWTSecret), cols.addItem)
		v1.DELETE("/me/collections/:id/items/:rid", requireAuth(cfg.JWTSecret), cols.removeItem)
		v1.GET("/collections/:id", cols.publicCollection) // công khai — share link

		// Phase 3 — AI hỏi đáp (RAG, tự hạ cấp khi thiếu key/pgvector)
		aiRL := newRateLimiter(15, time.Minute)
		v1.POST("/ai/ask", aiRL.middleware(), ai.ask)

		// Admin — cộng đồng tự vận hành, admin chỉ xử lý ngoại lệ
		ad := v1.Group("/admin", requireAuth(cfg.JWTSecret), requireStaff(pool))
		{
			ad.GET("/stats", admin.stats)
			ad.GET("/reports", admin.listReports)
			ad.POST("/reports/:id/resolve", admin.resolveReport)
			ad.GET("/restaurants", admin.listRestaurants)
			ad.PUT("/restaurants/:id", admin.setRestaurantStatus)
			ad.GET("/users", admin.listUsers)
			ad.PUT("/users/:id", admin.updateUser)
			ad.POST("/ai/reindex", ai.reindex)
		}
	}

	return r
}
