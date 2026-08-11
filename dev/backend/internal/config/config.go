package config

import "os"

type Config struct {
	DatabaseURL string
	JWTSecret   string
	Port        string

	// Đăng nhập Google (mục 3.7 contract) — bỏ trống thì endpoint trả 501
	GoogleClientID string

	// Cloudinary (mục 3.6 contract) — bỏ trống thì /uploads/sign trả 501
	CloudinaryCloudName string
	CloudinaryAPIKey    string
	CloudinaryAPISecret string

	// true khi deploy HTTPS (cookie refresh token gắn cờ Secure)
	CookieSecure bool

	// Phase 3 — RAG AI. Bỏ trống thì /ai/ask chạy chế độ fallback keyword
	GeminiAPIKey     string
	GeminiChatModel  string
	GeminiEmbedModel string
}

func Load() Config {
	return Config{
		DatabaseURL: getenv("DATABASE_URL",
			"postgres://foodmap:foodmap_dev@localhost:5433/foodmap?sslmode=disable"),
		JWTSecret: getenv("JWT_SECRET", "dev-secret-nho-doi-khi-deploy"),
		Port:      getenv("PORT", "8484"),

		GoogleClientID: os.Getenv("GOOGLE_CLIENT_ID"),

		CloudinaryCloudName: os.Getenv("CLOUDINARY_CLOUD_NAME"),
		CloudinaryAPIKey:    os.Getenv("CLOUDINARY_API_KEY"),
		CloudinaryAPISecret: os.Getenv("CLOUDINARY_API_SECRET"),

		CookieSecure: os.Getenv("COOKIE_SECURE") == "true",

		GeminiAPIKey:     os.Getenv("GEMINI_API_KEY"),
		GeminiChatModel:  getenv("GEMINI_CHAT_MODEL", "gemini-2.0-flash"),
		GeminiEmbedModel: getenv("GEMINI_EMBED_MODEL", "text-embedding-004"),
	}
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
