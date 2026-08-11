# FoodMap API Contract — v1 (Core Loop R1)

> Hợp đồng giữa **Go backend** và **Next.js web / Flutter mobile**. Frontend và backend code song song dựa trên file này — đổi gì phải sửa contract trước, code sau. Phạm vi R1: map → xem quán → ghim quán → vote → filter + auth. (Reports có sẵn vì schema 003 đã hỗ trợ; saved/feed/AI để R1.1–R2.)

---

## 0. Chốt framework: Gin (không phải Fiber)

Lý do, ngắn gọn kiểu kỹ sư: Fiber nhanh hơn trên benchmark nhưng xây trên `fasthttp` — **không tương thích chuẩn `net/http`**, nghĩa là kém khớp với phần lớn hệ sinh thái middleware, thư viện OAuth, OpenTelemetry, và các ví dụ tuyển dụng VN hay dùng. Gin đủ nhanh (bottleneck thật của FoodMap là query PostGIS, không phải router), tài liệu dày, phỏng vấn Fresher dễ nói chuyện. Stack backend chốt: **Gin + pgx/v5 + sqlc + golang-migrate** (3 file SQL hiện tại chính là migration 001→003).

---

## 1. Quy ước chung

| Mục | Quy ước |
|---|---|
| Base URL | `/api/v1` (dev: Next rewrite `/api/*` → `localhost:8484`) |
| Định dạng | JSON, key `snake_case` — khớp tag `json:"..."` bên Go |
| ID | UUID string |
| Thời gian | ISO 8601 UTC (`2026-07-26T12:00:00Z`); giờ mở cửa là giờ địa phương quán |
| Tiền | VND, số nguyên (`50000`) |
| Khoảng cách | mét, số nguyên |
| Tọa độ | GeoJSON order: `[lng, lat]` — **kinh độ trước**, đồng bộ với PostGIS |
| Phân trang | Cursor: `?cursor=<opaque>&limit=20` → response có `next_cursor` (null = hết) |

**Error shape** (mọi lỗi):

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "Giá tối thiểu phải ≥ 0",
             "details": { "price_min": "must be >= 0" } } }
```

Codes: `UNAUTHORIZED` 401 · `FORBIDDEN` 403 · `NOT_FOUND` 404 · `VALIDATION_FAILED` 422 · `CONFLICT` 409 · `RATE_LIMITED` 429 · `INTERNAL` 500.

**Auth**: `Authorization: Bearer <access_token>` (JWT, sống 15 phút) + refresh token trong **cookie httpOnly** (30 ngày, rotate mỗi lần refresh). Endpoint có 🔒 yêu cầu token; 🔓 = optional (đăng nhập thì response thêm trường cá nhân hóa như `my_vote`).

**Vote-trước-login (chốt cơ chế)**: client cho phép bấm vote/lưu khi chưa đăng nhập → hiệu ứng optimistic ngay, hành động được xếp vào **pending queue phía client**; sau khi login thành công thì replay các request đó (kèm token). Server **không** có guest user — đơn giản, không rác DB. 401 từ server = tín hiệu mở login sheet, không phải lỗi hiển thị đỏ.

---

## 2. Bảng endpoint R1

| Method | Path | Auth | Mô tả |
|---|---|---|---|
| POST | `/auth/register` | — | Đăng ký email + password |
| POST | `/auth/login` | — | Đăng nhập local |
| POST | `/auth/google` | — | Đăng nhập/đăng ký bằng Google id_token |
| POST | `/auth/refresh` | cookie | Cấp access token mới (rotate refresh) |
| POST | `/auth/logout` | 🔒 | Thu hồi refresh token |
| GET | `/me` | 🔒 | Hồ sơ + điểm Thổ địa |
| GET | `/categories` | — | Danh mục (cache mạnh phía client) |
| GET | `/restaurants` | 🔓 | **Pins theo bbox — trả GeoJSON** cho Mapbox |
| GET | `/restaurants/nearby` | 🔓 | Danh sách quanh tọa độ (bottom sheet) |
| GET | `/restaurants/{id}` | 🔓 | Chi tiết quán (sheet 95% / trang SEO) |
| POST | `/restaurants` | 🔒 | Pin Drop — tạo quán (+10 điểm) |
| PUT | `/restaurants/{id}/vote` | 🔒 | Vote/đổi vote (upsert, idempotent) |
| DELETE | `/restaurants/{id}/vote` | 🔒 | Bỏ vote |
| GET | `/restaurants/{id}/reviews` | — | Review của quán (cursor) |
| POST | `/restaurants/{id}/reviews` | 🔒 | Viết review (1 người/quán → 409 nếu đã có) |
| PUT | `/reviews/{id}` | 🔒 | Sửa review của mình |
| POST | `/restaurants/{id}/reports` | 🔒 | Báo cáo "Có gì chưa đúng?" |
| POST | `/uploads/sign` | 🔒 | Chữ ký upload thẳng lên Cloudinary |

Rate limit gợi ý (middleware Gin): vote 30/phút, tạo quán 5/ngày, report 10/ngày, auth 10/phút/IP.

---

## 3. Chi tiết các endpoint quan trọng

### 3.1 · GET `/restaurants` — pins cho bản đồ (endpoint nóng nhất)

```
GET /api/v1/restaurants?bbox=106.68,10.76,106.71,10.79&open_now=1&categories=nhau,lau&price_max=100000&limit=500
```

`bbox=min_lng,min_lat,max_lng,max_lat` (bắt buộc) · `open_now=1` · `categories=` slug, phẩy · `price_min/price_max` · `q=` tìm tên không dấu · `limit` mặc định 500.

**Response là GeoJSON FeatureCollection chuẩn** — client đổ **thẳng** vào `<Source type="geojson" data={res}>`, không transform gì (đây là điểm ăn khớp FE–BE quan trọng nhất R1):

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "geometry": { "type": "Point", "coordinates": [106.6963, 10.7735] },
      "properties": {
        "id": "3f2b…", "name": "Bún chả Cô Ba",
        "price_min": 20000, "price_max": 35000,
        "percent_khen": 94, "vote_count": 218,
        "category_slugs": ["bun-pho-mi"],
        "is_open": true, "status": "active", "is_new": false
      }
    }
  ],
  "meta": { "count": 214, "truncated": false }
}
```

Quy tắc dữ liệu (server tính, client chỉ hiển thị):
- `percent_khen`: `round(100 * up / (up+down))`; **null khi tổng vote < 10** → client hiện badge "Mới" (đúng UX kit).
- `is_open`: tính bằng query giờ-qua-đêm đã test trong 001 (mẫu c).
- `is_new`: quán tạo < 7 ngày → pin badge "MỚI".
- `status='flagged'` vẫn trả về — client vẽ pin xám + cảnh báo; `hidden` không bao giờ trả.
- Map SQL: query mẫu (b) của 001 (`&& ST_MakeEnvelope`, index `idx_restaurants_location_gist`).

### 3.2 · GET `/restaurants/nearby` — bottom sheet "24 quán quanh bạn"

```
GET /api/v1/restaurants/nearby?lat=10.7721&lng=106.6980&radius_m=2000&sort=distance&limit=20&cursor=…
```

Response: mảng object phẳng (không GeoJSON) + `distance_m` từng quán, sort `distance` | `score`. Map SQL: query mẫu (a) của 001 (`ST_DWithin ::geography`, index `idx_restaurants_location_geog_gist`).

```json
{ "items": [ { "id": "…", "name": "Bún chả Cô Ba", "distance_m": 240,
               "percent_khen": 94, "vote_count": 218, "price_min": 20000, "price_max": 35000,
               "category_slugs": ["bun-pho-mi"], "is_open": true,
               "cover_photo_url": "https://…", "my_vote": 1 } ],
  "next_cursor": null }
```

`my_vote`: `1 | -1 | null` — chỉ khác null khi có token (🔓).

### 3.3 · POST `/restaurants` — Pin Drop (form B2 của design)

```json
{
  "name": "Bún chả Cô Ba",
  "lat": 10.7735, "lng": 106.6963,
  "address": "Ngõ 74 Hàng Bún, Ba Đình",
  "category_slugs": ["bun-pho-mi"],
  "price_min": 20000, "price_max": 50000,
  "first_review": { "content": "Chả nướng than, đông trưa…", "price_paid": 35000 },
  "photos": [ { "url": "https://res.cloudinary.com/…", "storage_key": "foodmap/abc123" } ]
}
```

- Ảnh đã upload **trước** qua 3.6 — body chỉ gửi URL + storage_key.
- Server: tạo restaurant + review đầu (nếu có) + photos **trong 1 transaction**; ghi `point_events(kind='ghim_quan', +10)` → response trả `points_awarded: 10` để client hiện toast "+10 điểm Thổ địa" (màn B3).
- 201 trả về object quán đầy đủ (client bay về map, thả pin ngay không cần refetch).

### 3.4 · PUT `/restaurants/{id}/vote` — một câu SQL, đổi chiều cũng vậy

```json
{ "value": -1, "reason": "het_ban", "distance_m": 120 }
```

- `value`: `1 | -1`. `reason` chỉ hợp lệ khi `value=-1` (4 mã: `het_ban`, `dat_hon_niem_yet`, `khong_ngon`, `chat_luong_tut`) — DB đã có constraint, API validate trước cho lỗi đẹp.
- `distance_m`: khoảng cách GPS lúc vote (client tính) — null nếu không cấp quyền vị trí.
- Idempotent: bấm lại/đổi chiều đều là PUT này (SQL: `INSERT … ON CONFLICT DO UPDATE` — trigger tự đồng bộ counter).
- Response trả **số liệu mới** để client reconcile sau optimistic update:

```json
{ "my_vote": -1, "upvote_count": 203, "downvote_count": 16,
  "percent_khen": 93, "vote_count": 219, "points_awarded": 2 }
```

`points_awarded`: 2 cho lần vote **đầu tiên** với quán đó, 0 các lần sau (server check tồn tại `point_events` kind `vote` cùng user+quán).

### 3.5 · POST `/restaurants/{id}/reports` — "Có gì chưa đúng?"

```json
{ "reason": "sai_vi_tri", "note": "Quán nằm trong hẻm đối diện",
  "suggested_lat": 10.7736, "suggested_lng": 106.6960 }
```

Reason: `dong_cua_han` · `sai_vi_tri` (kèm suggested_lat/lng) · `sai_gio_mo_cua` · `gia_thay_doi` · `noi_dung_khong_phu_hop` (kèm `photo_id`/`review_id`). Trùng người+quán+lý do → 409. Đủ 3 báo cáo trùng → server tự flag (trigger DB đã test) — response thêm `"restaurant_status": "flagged"` nếu vừa flip.

### 3.6 · POST `/uploads/sign` — upload ảnh không đi qua Go

```json
// request
{ "count": 3 }
// response
{ "cloud_name": "foodmap", "api_key": "…", "timestamp": 1753500000,
  "folder": "foodmap/places", "signature": "sha1…" }
```

Client upload **thẳng lên Cloudinary** bằng chữ ký này (Go không nhận bytes ảnh — tiết kiệm băng thông + đơn giản). Sau upload, Cloudinary trả `secure_url` + `public_id` → client đưa vào `photos[]` của 3.3. Giới hạn: ≤ 5 ảnh/lần ghim, server validate URL đúng cloud của mình.

### 3.7 · Auth

```
POST /auth/register  { "email": "a@b.c", "username": "minhfoodie", "password": "…" }
POST /auth/login     { "identifier": "a@b.c | minhfoodie", "password": "…" }
POST /auth/google    { "id_token": "eyJ…" }        ← Google Identity Services trên web
→ 200/201: { "user": { "id": "…", "username": "…", "display_name": "…",
                        "avatar_url": null, "points": 0 },
             "access_token": "eyJ…" }              + Set-Cookie: refresh_token (httpOnly)
POST /auth/refresh   (không body — đọc cookie)  → { "access_token": "…" }
```

- bcrypt cost 12; JWT claims: `sub` (user id), `role`, `exp`.
- SĐT OTP (thiết kế có, schema 003 đã sẵn cột `phone`): **hoãn sang R2** — cần nhà cung cấp SMS trả phí. Không chặn gì ở R1.
- Flutter sau này dùng chung toàn bộ — chỉ khác chỗ giữ refresh token (secure storage thay vì cookie).

---

## 4. Mapping contract ↔ schema (để viết sqlc)

| Endpoint | Query gốc |
|---|---|
| GET /restaurants | 001 mẫu (b) bbox + join categories + is_open mẫu (c) |
| GET /restaurants/nearby | 001 mẫu (a) ST_DWithin + ORDER BY distance |
| GET /restaurants/{id} | JOIN photos, opening_hours, reviews top, vote counts |
| PUT vote | 001 mẫu (e) upsert + 003 reason/distance |
| percent_khen | 003 mẫu (a) |
| POST reports | INSERT + trigger auto-flag (003) |
| Search `q=` | 001 mẫu (d) `vn_unaccent` |

## 5. Definition of Done cho R1 backend

- [ ] `docker compose up` → Go kết nối, migrate 001→003 bằng golang-migrate
- [ ] Toàn bộ endpoint bảng trên chạy + validate + error shape thống nhất
- [ ] Integration test cho: bbox trả đúng GeoJSON, vote flip counters đúng, 1 review/user, report ×3 → flagged
- [ ] Seed 002 hiển thị được trên map Next.js qua `/restaurants?bbox=…`
- [ ] README ghi lệnh chạy — người lạ clone về chạy được trong 5 phút (tiêu chí portfolio)
