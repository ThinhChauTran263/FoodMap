-- ============================================================================
-- FoodMap — 001_init_schema.sql
-- Migration 001: khởi tạo schema cho MVP (Phase 1)
--
-- Yêu cầu : PostgreSQL 16+ và PostGIS 3.4+
--           (pgvector: tùy chọn, chỉ cần cho Phase 3 — xem mục 7)
-- Chạy tay: psql -v ON_ERROR_STOP=1 -U foodmap -d foodmap -f 001_init_schema.sql
-- Docker  : đặt trong ./db/init/ — entrypoint tự chạy ở lần khởi tạo đầu tiên
--           (muốn init lại từ đầu: docker compose down -v && docker compose up -d)
--
-- File này là migration chạy-một-lần (không idempotent). Khi dự án lớn lên,
-- quản lý các file kiểu này bằng golang-migrate hoặc goose.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1) EXTENSIONS
-- ----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS postgis;   -- geometry/geography, GIST index, ST_*
CREATE EXTENSION IF NOT EXISTS citext;    -- text không phân biệt hoa/thường (email, username)
CREATE EXTENSION IF NOT EXISTS pg_trgm;   -- tìm kiếm gần đúng theo tên quán (index cho LIKE '%..%')
CREATE EXTENSION IF NOT EXISTS unaccent;  -- bỏ dấu tiếng Việt khi tìm kiếm ("pho" khớp "Phở")

-- pgvector chỉ cần từ Phase 3 (RAG). Nếu image DB đã cài thì bật luôn,
-- chưa cài thì chỉ RAISE NOTICE rồi đi tiếp — không làm hỏng quá trình init.
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS vector;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pgvector chua duoc cai — bo qua (chi can cho Phase 3 / AI).';
END$$;

-- ----------------------------------------------------------------------------
-- 2) HELPER FUNCTIONS
-- ----------------------------------------------------------------------------

-- Tự động cập nhật updated_at mỗi lần UPDATE (gắn trigger ở mục 5)
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END$$;

-- Wrapper IMMUTABLE cho unaccent() để dùng được trong index
-- (hàm unaccent gốc là STABLE nên PostgreSQL không cho index trực tiếp)
CREATE OR REPLACE FUNCTION vn_unaccent(text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
AS $$ SELECT unaccent('unaccent', $1) $$;

-- ----------------------------------------------------------------------------
-- 3) TABLES
-- ----------------------------------------------------------------------------

-- Lưu ý: tên bảng là "users" (số nhiều) vì "user" là reserved keyword của
-- PostgreSQL. PK dùng UUID để API công khai không lộ số lượng/thứ tự bản ghi
-- (chống đoán ID tuần tự — quan trọng với app UGC).
CREATE TABLE users (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email         citext      NOT NULL UNIQUE,
    username      citext      NOT NULL UNIQUE,
    -- NULL nếu đăng nhập OAuth (Google...). Tài khoản local thì bắt buộc (CHECK dưới).
    password_hash text,
    auth_provider text        NOT NULL DEFAULT 'local'
                              CHECK (auth_provider IN ('local', 'google')),
    display_name  text,
    avatar_url    text,
    bio           text,
    role          text        NOT NULL DEFAULT 'user'
                              CHECK (role IN ('user', 'moderator', 'admin')),
    is_active     boolean     NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_local_needs_password
        CHECK (auth_provider <> 'local' OR password_hash IS NOT NULL)
);

-- Bảng lookup nhỏ → PK integer cho nhẹ bảng nối many-to-many
CREATE TABLE categories (
    id   integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    slug text NOT NULL UNIQUE,  -- dùng trên URL/API, vd: "lau"
    name text NOT NULL UNIQUE,  -- tên hiển thị, vd: "Lẩu"
    icon text                   -- emoji/tên icon cho frontend
);

CREATE TABLE restaurants (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    created_by     uuid REFERENCES users(id) ON DELETE SET NULL,
    name           text NOT NULL,
    description    text,
    address        text,

    -- ==== TRÁI TIM CỦA FOODMAP ====
    -- geometry(Point, 4326): điểm theo hệ tọa độ WGS84 (chuẩn GPS).
    -- QUY ƯỚC PostGIS: Point(X, Y) = Point(KINH ĐỘ, VĨ ĐỘ) — longitude TRƯỚC!
    -- Insert từ Go:  ST_SetSRID(ST_MakePoint($lng, $lat), 4326)
    -- Đọc ra API  :  ST_X(location) AS lng, ST_Y(location) AS lat
    location       geometry(Point, 4326) NOT NULL,

    price_min      integer CHECK (price_min >= 0),  -- đơn vị: VND
    price_max      integer CHECK (price_max >= 0),
    phone          text,
    -- 'active' mặc định vì triết lý của app là cộng đồng tự kiểm duyệt bằng
    -- vote; 'hidden' dành cho moderator gỡ quán spam/sai phạm.
    status         text NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active', 'hidden')),

    -- Bộ đếm phi chuẩn hóa (denormalized), được TRIGGER đồng bộ từ bảng
    -- restaurant_votes / reviews → render pin không phải COUNT() mỗi lần.
    upvote_count   integer NOT NULL DEFAULT 0,
    downvote_count integer NOT NULL DEFAULT 0,
    review_count   integer NOT NULL DEFAULT 0,
    score          integer GENERATED ALWAYS AS (upvote_count - downvote_count) STORED,

    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT chk_price_range
        CHECK (price_min IS NULL OR price_max IS NULL OR price_min <= price_max),
    CONSTRAINT chk_location_bounds
        CHECK (ST_X(location) BETWEEN -180 AND 180 AND ST_Y(location) BETWEEN -90 AND 90)
);

-- Một quán có thể thuộc nhiều danh mục (vừa "Lẩu" vừa "Quán nhậu") → many-to-many
CREATE TABLE restaurant_categories (
    restaurant_id uuid    NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    category_id   integer NOT NULL REFERENCES categories(id)  ON DELETE CASCADE,
    PRIMARY KEY (restaurant_id, category_id)
);

-- Giờ mở cửa: tách bảng chuẩn hóa (thay vì JSONB) để filter "đang mở cửa"
-- chạy được thuần SQL có index. Một ngày có thể có nhiều ca (sáng + chiều).
-- Giờ lưu theo GIỜ ĐỊA PHƯƠNG của quán (Asia/Ho_Chi_Minh).
CREATE TABLE opening_hours (
    restaurant_id uuid     NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    -- Chuẩn ISO: 1 = Thứ 2 ... 7 = Chủ nhật (khớp EXTRACT(ISODOW FROM ...))
    day_of_week   smallint NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
    open_time     time     NOT NULL,
    -- close_time <= open_time nghĩa là mở QUA ĐÊM (vd 17:00 → 02:00 sáng hôm
    -- sau — quán nhậu/ăn khuya rất phổ biến). open = close = bán 24/24.
    close_time    time     NOT NULL,
    PRIMARY KEY (restaurant_id, day_of_week, open_time)
);

CREATE TABLE reviews (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    user_id       uuid NOT NULL REFERENCES users(id)       ON DELETE CASCADE,
    content       text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 4000),
    price_paid    integer CHECK (price_paid >= 0),  -- giá thực trả (VND), tùy chọn
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    -- Chống spam: mỗi người 1 review / quán (muốn bổ sung thì sửa review cũ).
    -- Nếu sau này muốn cho review theo từng lần ghé → bỏ constraint này.
    CONSTRAINT uq_review_per_user UNIQUE (restaurant_id, user_id)
);

-- Upvote/Downvote: bảng riêng thay vì chỉ lưu tổng, vì cần:
--   1) chặn 1 người vote 2 lần cùng quán (PRIMARY KEY lo việc này),
--   2) cho phép đổi chiều vote / bỏ vote,
--   3) hiển thị "bạn đã vote quán này" trên UI.
CREATE TABLE restaurant_votes (
    restaurant_id uuid     NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    user_id       uuid     NOT NULL REFERENCES users(id)       ON DELETE CASCADE,
    value         smallint NOT NULL CHECK (value IN (-1, 1)),  -- 1 = up, -1 = down
    created_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (restaurant_id, user_id)
);

-- Ảnh người dùng upload (Cloudinary/S3) — luôn gắn với quán, tùy chọn gắn
-- thêm với 1 review cụ thể.
CREATE TABLE photos (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    review_id     uuid REFERENCES reviews(id) ON DELETE CASCADE,
    uploaded_by   uuid REFERENCES users(id)   ON DELETE SET NULL,
    url           text NOT NULL,
    -- public_id (Cloudinary) / object key (S3) — cần lưu để xóa được file gốc
    storage_key   text,
    is_cover      boolean NOT NULL DEFAULT false,
    created_at    timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 4) INDEXES — tối ưu truy vấn không gian
-- ----------------------------------------------------------------------------
-- KIẾN THỨC QUAN TRỌNG NHẤT FILE NÀY:
-- Với geometry(Point, 4326), ST_DWithin(a, b, x) hiểu x theo ĐỘ (degrees),
-- KHÔNG phải mét → viết "bán kính 3km" trực tiếp trên geometry sẽ sai.
-- Cách chuẩn: khi query, cast sang geography → ST_DWithin(..., 3000) = 3000 MÉT.
-- Và để query đó vẫn chạy bằng index, ta tạo FUNCTIONAL INDEX trên
-- (location::geography) — xem Index 2.

-- Index 1: truy vấn theo KHUNG NHÌN bản đồ (viewport / bounding box) —
-- kiểu truy vấn chạy nhiều nhất khi người dùng kéo/zoom bản đồ (query mẫu b).
CREATE INDEX idx_restaurants_location_gist
    ON restaurants USING gist (location);

-- Index 2: truy vấn BÁN KÍNH THEO MÉT quanh người dùng + sort khoảng cách
-- (query mẫu a). Cặp ngoặc kép quanh cast là bắt buộc với expression index.
CREATE INDEX idx_restaurants_location_geog_gist
    ON restaurants USING gist ((location::geography));

-- Tìm tên quán kiểu tiếng Việt: không dấu + gần đúng ("bun bo" khớp "Bún Bò Huế")
CREATE INDEX idx_restaurants_name_trgm
    ON restaurants USING gin (vn_unaccent(lower(name)) gin_trgm_ops);

-- Xếp hạng "quán hot" theo điểm cộng đồng
CREATE INDEX idx_restaurants_score ON restaurants (score DESC);

-- Chiều tra ngược: danh sách quán theo danh mục
CREATE INDEX idx_restcat_category ON restaurant_categories (category_id, restaurant_id);

-- Feed review của quán (mới nhất trước) và trang cá nhân người dùng
CREATE INDEX idx_reviews_restaurant_created ON reviews (restaurant_id, created_at DESC);
CREATE INDEX idx_reviews_user_created       ON reviews (user_id, created_at DESC);

-- "Những quán tôi đã vote" (chiều restaurant_id đã có sẵn trong PK)
CREATE INDEX idx_votes_user ON restaurant_votes (user_id);

CREATE INDEX idx_photos_restaurant ON photos (restaurant_id);
CREATE INDEX idx_photos_review     ON photos (review_id) WHERE review_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 5) TRIGGERS
-- ----------------------------------------------------------------------------
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_restaurants_updated_at
    BEFORE UPDATE ON restaurants
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_reviews_updated_at
    BEFORE UPDATE ON reviews
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Đồng bộ upvote_count / downvote_count trên restaurants.
-- Nhờ đó code Go chỉ cần 1 câu INSERT ... ON CONFLICT DO UPDATE (hoặc DELETE)
-- vào restaurant_votes — bộ đếm không bao giờ lệch dù vote/đổi chiều/bỏ vote.
CREATE OR REPLACE FUNCTION sync_vote_counts() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN  -- gỡ ảnh hưởng của vote cũ
        UPDATE restaurants SET
            upvote_count   = upvote_count   - (OLD.value = 1)::int,
            downvote_count = downvote_count - (OLD.value = -1)::int
        WHERE id = OLD.restaurant_id;
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN  -- cộng ảnh hưởng của vote mới
        UPDATE restaurants SET
            upvote_count   = upvote_count   + (NEW.value = 1)::int,
            downvote_count = downvote_count + (NEW.value = -1)::int
        WHERE id = NEW.restaurant_id;
    END IF;
    RETURN COALESCE(NEW, OLD);
END$$;

CREATE TRIGGER trg_votes_sync
    AFTER INSERT OR UPDATE OR DELETE ON restaurant_votes
    FOR EACH ROW EXECUTE FUNCTION sync_vote_counts();

CREATE OR REPLACE FUNCTION sync_review_count() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE restaurants SET review_count = review_count + 1 WHERE id = NEW.restaurant_id;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE restaurants SET review_count = review_count - 1 WHERE id = OLD.restaurant_id;
    END IF;
    RETURN COALESCE(NEW, OLD);
END$$;

CREATE TRIGGER trg_reviews_count
    AFTER INSERT OR DELETE ON reviews
    FOR EACH ROW EXECUTE FUNCTION sync_review_count();

-- ----------------------------------------------------------------------------
-- 6) SEED DANH MỤC (reference data — thuộc schema, không phải dữ liệu demo)
-- ----------------------------------------------------------------------------
INSERT INTO categories (slug, name, icon) VALUES
    ('bun-pho-mi',  'Bún – Phở – Mì',    '🍜'),
    ('com',         'Cơm',               '🍚'),
    ('lau',         'Lẩu',               '🍲'),
    ('nuong-bbq',   'Nướng – BBQ',       '🍢'),
    ('an-vat',      'Ăn vặt – Vỉa hè',   '🥟'),
    ('banh-mi-xoi', 'Bánh mì – Xôi',     '🥖'),
    ('hai-san',     'Hải sản',           '🦐'),
    ('chay',        'Món chay',          '🥗'),
    ('ca-phe',      'Cà phê – Trà sữa',  '🧋'),
    ('trang-mieng', 'Chè – Tráng miệng', '🍧'),
    ('nhau',        'Quán nhậu',         '🍻'),
    ('an-khuya',    'Ăn khuya',          '🌙')
ON CONFLICT (slug) DO NOTHING;

COMMIT;

-- ----------------------------------------------------------------------------
-- 7) PHASE 3 — RAG / pgvector (CHƯA CHẠY — giữ làm migration sau)
-- ----------------------------------------------------------------------------
-- Số chiều vector phụ thuộc model embedding, chốt model rồi mới thêm cột:
--   Gemini text-embedding-004 = 768 | OpenAI text-embedding-3-small = 1536
--
-- ALTER TABLE restaurants ADD COLUMN embedding vector(768);
-- CREATE INDEX idx_restaurants_embedding
--     ON restaurants USING hnsw (embedding vector_cosine_ops);
--
-- Pipeline RAG khi đó: lọc KHÔNG GIAN trước (ST_DWithin bán kính quanh user)
-- → rank cosine similarity trên tập nhỏ còn lại → đưa vào prompt LLM.
-- Đừng làm ngược (vector trước) — sẽ lấy nhầm quán ngoài bán kính.

-- ----------------------------------------------------------------------------
-- 8) QUERY MẪU — các access pattern chính (tham khảo khi viết layer Go)
-- ----------------------------------------------------------------------------
-- (a) QUÁN QUANH TÔI — bán kính :radius_m MÉT quanh (:lng, :lat), gần nhất trước
--     → dùng idx_restaurants_location_geog_gist
--
-- SELECT r.id, r.name, r.price_min, r.price_max, r.score, r.review_count,
--        ST_Y(r.location) AS lat, ST_X(r.location) AS lng,
--        ST_Distance(r.location::geography,
--                    ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography) AS distance_m
-- FROM restaurants r
-- WHERE r.status = 'active'
--   AND ST_DWithin(r.location::geography,
--                  ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography,
--                  :radius_m)
-- ORDER BY distance_m
-- LIMIT 50;
--
-- (b) PIN TRONG KHUNG BẢN ĐỒ (khi người dùng kéo/zoom map)
--     → dùng idx_restaurants_location_gist
--
-- SELECT id, name, score, ST_Y(location) AS lat, ST_X(location) AS lng
-- FROM restaurants
-- WHERE status = 'active'
--   AND location && ST_MakeEnvelope(:min_lng, :min_lat, :max_lng, :max_lat, 4326);
--
-- (c) FILTER "ĐANG MỞ CỬA" (giờ VN, xử lý cả ca qua đêm)
--
-- WITH now_vn AS (
--     SELECT (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::time AS t,
--            EXTRACT(ISODOW FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::smallint AS d
-- )
-- SELECT r.* FROM restaurants r
-- WHERE EXISTS (
--     SELECT 1 FROM opening_hours oh, now_vn
--     WHERE oh.restaurant_id = r.id AND (
--            (oh.open_time < oh.close_time                    -- ca thường trong ngày
--             AND oh.day_of_week = now_vn.d
--             AND now_vn.t >= oh.open_time AND now_vn.t < oh.close_time)
--         OR (oh.open_time >= oh.close_time                   -- ca qua đêm: phần tối nay
--             AND oh.day_of_week = now_vn.d AND now_vn.t >= oh.open_time)
--         OR (oh.open_time >= oh.close_time                   -- ca qua đêm: phần rạng sáng
--             AND oh.day_of_week = ((now_vn.d + 5) % 7) + 1   -- (ca thuộc ngày HÔM QUA)
--             AND now_vn.t < oh.close_time)
--     )
-- );
--
-- (d) TÌM TÊN QUÁN không dấu, gần đúng → dùng idx_restaurants_name_trgm
--
-- SELECT id, name FROM restaurants
-- WHERE vn_unaccent(lower(name)) LIKE '%' || vn_unaccent(lower(:q)) || '%';
--
-- (e) VOTE (upsert) — đổi chiều vote cũng chỉ 1 câu lệnh, trigger tự đếm lại
--
-- INSERT INTO restaurant_votes (restaurant_id, user_id, value)
-- VALUES (:rid, :uid, :value)
-- ON CONFLICT (restaurant_id, user_id) DO UPDATE SET value = EXCLUDED.value;
-- -- bỏ vote:
-- DELETE FROM restaurant_votes WHERE restaurant_id = :rid AND user_id = :uid;
