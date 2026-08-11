package main

import (
	"context"
	"log"

	"github.com/joho/godotenv"

	"foodmap/backend/internal/api"
	"foodmap/backend/internal/config"
	"foodmap/backend/internal/database"
)

func main() {
	// Đọc .env nếu có (tiện khi dev, nhất là trên Windows); production dùng env thật.
	_ = godotenv.Load()

	cfg := config.Load()

	pool, err := database.Connect(context.Background(), cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("khong ket noi duoc PostgreSQL (da chay `docker compose up -d` chua?): %v", err)
	}
	defer pool.Close()
	log.Println("✓ da ket noi PostgreSQL")

	r := api.NewRouter(cfg, pool)
	log.Printf("✓ FoodMap API: http://localhost:%s  (healthcheck: /healthz)", cfg.Port)
	if err := r.Run(":" + cfg.Port); err != nil {
		log.Fatal(err)
	}
}
