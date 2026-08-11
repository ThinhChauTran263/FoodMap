-- ============================================================================
-- FoodMap — 002_dev_seed.sql
-- Dữ liệu DEMO để dev/test local (khu trung tâm Q.1, TP.HCM).
-- KHÔNG chạy trên production. Muốn init sạch không có demo: xóa file này
-- khỏi thư mục db/init/ trước khi `docker compose up`.
-- ============================================================================

BEGIN;

-- Hash dưới đây chỉ là placeholder cho demo — user thật phải đăng ký qua API
-- (Go hash bằng bcrypt, cost 10-12).
INSERT INTO users (id, email, username, password_hash, display_name) VALUES
    ('00000000-0000-4000-8000-000000000001', 'demo1@foodmap.local', 'demo1',
     '$2a$10$placeholderplaceholderplaceholderplaceholderplacehold', 'Minh Demo'),
    ('00000000-0000-4000-8000-000000000002', 'demo2@foodmap.local', 'demo2',
     '$2a$10$placeholderplaceholderplaceholderplaceholderplacehold', 'Lan Demo');

-- 6 quán quanh trung tâm Q.1 + 1 quán ở Thủ Đức (cách ~10km) để thấy rõ
-- filter bán kính hoạt động.
-- NHỚ: ST_MakePoint(KINH ĐỘ, VĨ ĐỘ) — longitude trước, latitude sau!
INSERT INTO restaurants (id, created_by, name, description, address, location, price_min, price_max) VALUES
    ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000001',
     'Bún Bò Huế Đông Ba', 'Nước lèo đậm vị, sáng nào cũng đông',
     '110 Nguyễn Du, P. Bến Thành, Q.1',
     ST_SetSRID(ST_MakePoint(106.6963, 10.7735), 4326), 50000, 65000),

    ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000001',
     'Lẩu Dê Hẻm 76', 'Quán nhậu lề đường, mở tới 2h sáng',
     'Hẻm 76 Hai Bà Trưng, Q.1',
     ST_SetSRID(ST_MakePoint(106.6990, 10.7770), 4326), 150000, 300000),

    ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000002',
     'Bánh Mì Cô Ba', 'Bánh mì thịt nguội gia truyền, xếp hàng giờ trưa',
     'Cửa Nam chợ Bến Thành, Q.1',
     ST_SetSRID(ST_MakePoint(106.6982, 10.7718), 4326), 25000, 40000),

    ('00000000-0000-4000-8000-000000000104', '00000000-0000-4000-8000-000000000002',
     'Cháo Khuya 24/7', 'Cháo trắng hột vịt muối, bán 24/24',
     '15 Nguyễn Thái Bình, Q.1',
     ST_SetSRID(ST_MakePoint(106.6998, 10.7690), 4326), 20000, 45000),

    ('00000000-0000-4000-8000-000000000105', '00000000-0000-4000-8000-000000000001',
     'Phở Sáng Pasteur', 'Chỉ bán buổi sáng, hết là nghỉ',
     '260 Pasteur, Q.3',
     ST_SetSRID(ST_MakePoint(106.6907, 10.7867), 4326), 55000, 75000),

    ('00000000-0000-4000-8000-000000000106', '00000000-0000-4000-8000-000000000002',
     'Ốc Cô Tư Bến Vân Đồn', 'Ốc + bia chiều tối, ngồi bờ kênh',
     'Bến Vân Đồn, Q.4',
     ST_SetSRID(ST_MakePoint(106.6935, 10.7605), 4326), 60000, 200000),

    ('00000000-0000-4000-8000-000000000107', '00000000-0000-4000-8000-000000000001',
     'Cơm Tấm Ngã Tư Thủ Đức', 'Quán này nằm NGOÀI bán kính 2km — để test ST_DWithin',
     'Ngã tư Thủ Đức, TP. Thủ Đức',
     ST_SetSRID(ST_MakePoint(106.7717, 10.8498), 4326), 35000, 60000);

-- Gán danh mục (một quán có thể nhiều danh mục)
INSERT INTO restaurant_categories (restaurant_id, category_id)
SELECT m.rid::uuid, c.id
FROM (VALUES
    ('00000000-0000-4000-8000-000000000101', 'bun-pho-mi'),
    ('00000000-0000-4000-8000-000000000102', 'lau'),
    ('00000000-0000-4000-8000-000000000102', 'nhau'),
    ('00000000-0000-4000-8000-000000000102', 'an-khuya'),
    ('00000000-0000-4000-8000-000000000103', 'banh-mi-xoi'),
    ('00000000-0000-4000-8000-000000000104', 'an-khuya'),
    ('00000000-0000-4000-8000-000000000104', 'com'),
    ('00000000-0000-4000-8000-000000000105', 'bun-pho-mi'),
    ('00000000-0000-4000-8000-000000000106', 'hai-san'),
    ('00000000-0000-4000-8000-000000000106', 'nhau'),
    ('00000000-0000-4000-8000-000000000107', 'com')
) AS m(rid, cslug)
JOIN categories c ON c.slug = m.cslug;

-- Giờ mở cửa (generate_series(1,7) = Thứ 2 → Chủ nhật)
-- Quán 101: cả tuần 06:00–20:00
INSERT INTO opening_hours (restaurant_id, day_of_week, open_time, close_time)
SELECT '00000000-0000-4000-8000-000000000101', d, '06:00', '20:00' FROM generate_series(1, 7) AS d;

-- Quán 102 (nhậu): cả tuần 17:00 → 02:00 SÁNG HÔM SAU (ca qua đêm)
INSERT INTO opening_hours (restaurant_id, day_of_week, open_time, close_time)
SELECT '00000000-0000-4000-8000-000000000102', d, '17:00', '02:00' FROM generate_series(1, 7) AS d;

-- Quán 103: 05:30–18:00, nghỉ Chủ nhật
INSERT INTO opening_hours (restaurant_id, day_of_week, open_time, close_time)
SELECT '00000000-0000-4000-8000-000000000103', d, '05:30', '18:00' FROM generate_series(1, 6) AS d;

-- Quán 104: 24/24 (quy ước open = close)
INSERT INTO opening_hours (restaurant_id, day_of_week, open_time, close_time)
SELECT '00000000-0000-4000-8000-000000000104', d, '00:00', '00:00' FROM generate_series(1, 7) AS d;

-- Quán 105: chỉ bán sáng 05:30–11:00
INSERT INTO opening_hours (restaurant_id, day_of_week, open_time, close_time)
SELECT '00000000-0000-4000-8000-000000000105', d, '05:30', '11:00' FROM generate_series(1, 7) AS d;

-- Quán 106: chiều tối 15:00–23:00
INSERT INTO opening_hours (restaurant_id, day_of_week, open_time, close_time)
SELECT '00000000-0000-4000-8000-000000000106', d, '15:00', '23:00' FROM generate_series(1, 7) AS d;

-- Quán 107: 09:00–21:00
INSERT INTO opening_hours (restaurant_id, day_of_week, open_time, close_time)
SELECT '00000000-0000-4000-8000-000000000107', d, '09:00', '21:00' FROM generate_series(1, 7) AS d;

-- Reviews (trigger tự tăng review_count trên restaurants)
INSERT INTO reviews (restaurant_id, user_id, content, price_paid) VALUES
    ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000001',
     'Nước lèo chuẩn Huế, chả cua ngon. Đi sớm kẻo hết.', 55000),
    ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000002',
     'Ổn trong tầm giá, hơi đông giờ cao điểm.', 60000),
    ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000001',
     'Lẩu dê chấm chao đỉnh, ngồi vỉa hè chill.', 180000),
    ('00000000-0000-4000-8000-000000000104', '00000000-0000-4000-8000-000000000002',
     '2h sáng đói bụng có chỗ cứu rỗi.', 30000);

-- Votes (trigger tự đồng bộ upvote_count / downvote_count / score)
INSERT INTO restaurant_votes (restaurant_id, user_id, value) VALUES
    ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000001', 1),
    ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000002', 1),
    ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000001', 1),
    ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000002', -1),
    ('00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000002', 1),
    ('00000000-0000-4000-8000-000000000104', '00000000-0000-4000-8000-000000000001', 1);

-- Ảnh demo (URL mẫu của Cloudinary)
INSERT INTO photos (restaurant_id, uploaded_by, url, is_cover)
SELECT r.id, r.created_by, 'https://res.cloudinary.com/demo/image/upload/sample.jpg', true
FROM restaurants r;

COMMIT;

-- Kiểm tra nhanh sau khi seed:
-- SELECT name, upvote_count, downvote_count, score, review_count
-- FROM restaurants ORDER BY score DESC;
