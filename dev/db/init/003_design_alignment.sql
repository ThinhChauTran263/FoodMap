-- ============================================================================
-- FoodMap — 003_design_alignment.sql
-- Migration 003: đồng bộ database với Design Kit v0.1 (7/2026)
-- Nguyên tắc: CHỈ THÊM (additive) — không đổi/di chuyển dữ liệu đã có.
-- Yêu cầu: đã chạy 001 (schema) — 002 (seed demo) tùy chọn.
--
-- Chạy trên DB đang tồn tại (Docker):
--   docker exec -i foodmap_db psql -v ON_ERROR_STOP=1 -U foodmap -d foodmap \
--     < db/init/003_design_alignment.sql
-- Hoặc init lại từ đầu (MẤT dữ liệu): docker compose down -v && docker compose up -d
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1) TRẠNG THÁI QUÁN: thêm 'flagged'
--    Design: "3 báo cáo trùng → quán tự gắn cờ chờ kiểm duyệt" — quán flagged
--    VẪN hiện trên map kèm cảnh báo (pin xám #9C948A); 'hidden' mới là ẩn hẳn.
-- ----------------------------------------------------------------------------
ALTER TABLE restaurants DROP CONSTRAINT restaurants_status_check;
ALTER TABLE restaurants ADD CONSTRAINT restaurants_status_check
    CHECK (status IN ('active', 'flagged', 'hidden'));

-- ----------------------------------------------------------------------------
-- 2) DOWNVOTE KÈM LÝ DO + TRỌNG SỐ TIN CẬY
--    Design UX Vote: chạm ▼ bung 4 chip lý do (chọn 1, bỏ qua được) —
--    biến tiêu cực thành dữ liệu có ích thay vì chỉ trừ điểm.
-- ----------------------------------------------------------------------------
ALTER TABLE restaurant_votes ADD COLUMN reason text
    CHECK (reason IN ('het_ban', 'dat_hon_niem_yet', 'khong_ngon', 'chat_luong_tut'));

-- Upvote thì không được mang lý do downvote
ALTER TABLE restaurant_votes ADD CONSTRAINT chk_reason_only_downvote
    CHECK (value = -1 OR reason IS NULL);

-- Khoảng cách GPS tại thời điểm vote (NULL = không có GPS).
-- App coi <= 200m là "đã check-in" → vote nặng ký hơn khi xếp hạng tin cậy.
ALTER TABLE restaurant_votes ADD COLUMN voted_distance_m integer
    CHECK (voted_distance_m >= 0);

-- ----------------------------------------------------------------------------
-- 3) BÁO CÁO CỘNG ĐỒNG (màn "Có gì chưa đúng?" trong Forms)
-- ----------------------------------------------------------------------------
CREATE TABLE restaurant_reports (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    user_id       uuid NOT NULL REFERENCES users(id)       ON DELETE CASCADE,
    reason        text NOT NULL CHECK (reason IN (
                      'dong_cua_han',           -- Đã đóng cửa hẳn
                      'sai_vi_tri',             -- Sai vị trí trên bản đồ
                      'sai_gio_mo_cua',         -- Sai giờ mở cửa
                      'gia_thay_doi',           -- Giá đã thay đổi
                      'noi_dung_khong_phu_hop'  -- Ảnh/nội dung không phù hợp
                  )),
    note          text,
    -- Với 'sai_vi_tri': người dùng ghim lại vị trí đúng ngay trong form báo cáo
    suggested_location geometry(Point, 4326),
    -- Báo cáo nhắm vào ảnh / review cụ thể (tùy chọn)
    photo_id      uuid REFERENCES photos(id)  ON DELETE CASCADE,
    review_id     uuid REFERENCES reviews(id) ON DELETE CASCADE,
    status        text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'confirmed', 'dismissed')),
    resolved_by   uuid REFERENCES users(id) ON DELETE SET NULL,
    resolved_at   timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    -- Chống spam: mỗi người 1 báo cáo / quán / lý do
    CONSTRAINT uq_report_per_user UNIQUE (restaurant_id, user_id, reason)
);

-- Đếm nhanh báo cáo đang chờ theo quán+lý do (phục vụ trigger + hiển thị)
CREATE INDEX idx_reports_pending ON restaurant_reports (restaurant_id, reason)
    WHERE status = 'pending';
-- Hàng chờ kiểm duyệt của admin (cũ nhất trước)
CREATE INDEX idx_reports_queue ON restaurant_reports (status, created_at);

-- Design: "'Hết bán' ×3 lý do trùng nhau → quán tự gắn cờ chờ kiểm duyệt"
CREATE OR REPLACE FUNCTION auto_flag_restaurant() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF (SELECT count(*) FROM restaurant_reports
        WHERE restaurant_id = NEW.restaurant_id
          AND reason = NEW.reason
          AND status = 'pending') >= 3 THEN
        UPDATE restaurants SET status = 'flagged'
        WHERE id = NEW.restaurant_id AND status = 'active';
    END IF;
    RETURN NEW;
END$$;

CREATE TRIGGER trg_reports_auto_flag
    AFTER INSERT ON restaurant_reports
    FOR EACH ROW EXECUTE FUNCTION auto_flag_restaurant();

-- ----------------------------------------------------------------------------
-- 4) "ĐÃ LƯU" — BỘ SƯU TẬP kiểu playlist (tab Muốn thử / Ruột trong design)
--    API tạo sẵn 2 bộ mặc định ("Muốn thử", "Ruột") khi user đăng ký —
--    không ép ở tầng DB để user tự do xoá/đổi tên.
-- ----------------------------------------------------------------------------
CREATE TABLE collections (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    is_public  boolean NOT NULL DEFAULT false,   -- design: chia sẻ bộ sưu tập "Ruột"
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_collection_name UNIQUE (user_id, name)
);

CREATE TABLE collection_items (
    collection_id uuid NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    added_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (collection_id, restaurant_id)
);
-- Chiều ngược: "X người đã lưu quán này"
CREATE INDEX idx_collection_items_restaurant ON collection_items (restaurant_id);

-- ----------------------------------------------------------------------------
-- 5) ĐIỂM "THỔ ĐỊA" (gamification) — event log + bộ đếm denormalized
--    Điểm chuẩn theo design: ghim quán mới +10 · đóng góp gộp +5 · vote +2.
--    Lưu event để audit được (admin thấy vì sao user có điểm — chống gian lận).
-- ----------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN points integer NOT NULL DEFAULT 0;

CREATE TABLE point_events (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    points        integer NOT NULL CHECK (points BETWEEN -100 AND 100),
    kind          text NOT NULL CHECK (kind IN (
                      'ghim_quan',      -- +10: người đầu tiên ghim quán
                      'dong_gop',       -- +5 : sheet đóng góp (vote + ảnh + nhận xét)
                      'vote',           -- +2 : vote đầu tiên cho một quán
                      'bao_cao_dung',   -- thưởng khi báo cáo được admin xác nhận
                      'dieu_chinh'      -- admin cộng/trừ tay (ghi chú ở note của admin log)
                  )),
    restaurant_id uuid REFERENCES restaurants(id) ON DELETE SET NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_point_events_user ON point_events (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION sync_user_points() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE users SET points = points + NEW.points WHERE id = NEW.user_id;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE users SET points = points - OLD.points WHERE id = OLD.user_id;
    END IF;
    RETURN COALESCE(NEW, OLD);
END$$;

CREATE TRIGGER trg_point_events_sync
    AFTER INSERT OR DELETE ON point_events
    FOR EACH ROW EXECUTE FUNCTION sync_user_points();

-- Cấp bậc Thổ địa (C1/C2/C3...) tính ở tầng app từ users.points — không lưu DB.

-- ----------------------------------------------------------------------------
-- 6) AUTH MỞ RỘNG theo design (Google + Apple + SĐT OTP)
--    Hạ tầng SMS làm sau — schema sẵn sàng trước để khỏi migrate lần nữa.
-- ----------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN phone text UNIQUE;

-- Tài khoản đăng ký bằng SĐT không có email → email chuyển thành tùy chọn,
-- nhưng bắt buộc phải có ÍT NHẤT một kênh liên hệ (email hoặc phone).
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ADD CONSTRAINT chk_user_has_contact
    CHECK (email IS NOT NULL OR phone IS NOT NULL);

ALTER TABLE users DROP CONSTRAINT users_auth_provider_check;
ALTER TABLE users ADD CONSTRAINT users_auth_provider_check
    CHECK (auth_provider IN ('local', 'google', 'apple', 'phone'));
-- chk_local_needs_password giữ nguyên: chỉ 'local' bắt buộc password_hash.
-- Design: username tự sinh dạng "user_8231" khi đăng ký bằng SĐT (làm ở app).

COMMIT;

-- ----------------------------------------------------------------------------
-- QUERY MẪU MỚI đi kèm migration này
-- ----------------------------------------------------------------------------
-- (a) "% khen" hiển thị trên pin/card — dưới 10 lượt trả NULL để client hiện "Mới"
-- SELECT CASE WHEN upvote_count + downvote_count >= 10
--             THEN round(100.0 * upvote_count / (upvote_count + downvote_count))
--             ELSE NULL END AS percent_khen,
--        upvote_count + downvote_count AS vote_count
-- FROM restaurants WHERE id = :id;
--
-- (b) Thống kê lý do downvote của một quán (hiện trong sheet chi tiết + admin)
-- SELECT reason, count(*) FROM restaurant_votes
-- WHERE restaurant_id = :id AND value = -1 AND reason IS NOT NULL
-- GROUP BY reason ORDER BY count(*) DESC;
--
-- (c) Đếm "X người đã lưu quán này"
-- SELECT count(DISTINCT c.user_id) FROM collection_items ci
-- JOIN collections c ON c.id = ci.collection_id
-- WHERE ci.restaurant_id = :id;
