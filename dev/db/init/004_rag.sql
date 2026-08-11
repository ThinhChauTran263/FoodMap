-- ============================================================================
-- FoodMap — 004_rag.sql
-- Migration 004: chuẩn bị Phase 3 (RAG AI) — cột embedding + index HNSW.
-- An toàn khi pgvector CHƯA cài: chỉ RAISE NOTICE rồi đi tiếp — API AI sẽ
-- tự chạy chế độ fallback keyword (xem internal/api/ai.go).
--
-- Chạy trên DB đang tồn tại:
--   docker exec -i foodmap_db psql -v ON_ERROR_STOP=1 -U foodmap -d foodmap \
--     < db/init/004_rag.sql
-- ============================================================================

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') THEN
        -- 768 chiều = Gemini text-embedding-004 (đổi model là đổi số chiều →
        -- phải DROP COLUMN rồi thêm lại + reindex)
        EXECUTE 'ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS embedding vector(768)';
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_restaurants_embedding
                 ON restaurants USING hnsw (embedding vector_cosine_ops)';
        RAISE NOTICE 'pgvector OK — da them cot embedding + index HNSW';
    ELSE
        RAISE NOTICE 'pgvector chua cai — bo qua (AI chay che do fallback keyword)';
    END IF;
END$$;

-- Pipeline RAG (đúng thứ tự — xem docs/04 mục 7):
--   1) Loc KHONG GIAN truoc: ST_DWithin ban kinh quanh user (index geog)
--   2) Rank cosine: ORDER BY embedding <=> :question_vec  (chi tren tap nho)
--   3) Nhet top-k vao prompt LLM → tra loi ngan + danh sach quan
--
-- Nap embedding: POST /api/v1/admin/ai/reindex (admin) — embed chuoi tom tat
-- "ten · danh muc · tam gia · %khen · vi tri" cua tung quan qua Gemini API.
