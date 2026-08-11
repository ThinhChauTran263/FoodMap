# FoodMap Backend (Go + Gin + pgx)

Backend R1 theo `docs/04-api-contract-r1.md` — **đủ bộ endpoint core loop**:

| Nhóm | Endpoint | Ghi chú |
|---|---|---|
| Hệ thống | `GET /healthz` | ping DB |
| Auth | `POST /auth/register` · `login` · `google` · `refresh` · `logout` · `GET /me` | JWT access 30' + refresh cookie httpOnly 30 ngày (rotate); Google cần `GOOGLE_CLIENT_ID` |
| Danh mục | `GET /categories` | |
| Bản đồ | `GET /restaurants?bbox=` | **GeoJSON FeatureCollection** đổ thẳng vào Mapbox; filter `open_now/categories/price_max/q` |
| Bản đồ | `GET /restaurants/nearby?lat&lng&radius_m` | distance_m + my_vote |
| Quán | `GET /restaurants/{id}` | detail + photos + giờ mở cửa + thống kê lý do downvote |
| Quán | `POST /restaurants` | Pin Drop, transaction, **+10 điểm Thổ địa** |
| Vote | `PUT /restaurants/{id}/vote` · `DELETE` | upsert idempotent, lý do downvote, +2 điểm lần đầu |
| Review | `GET/POST /restaurants/{id}/reviews` · `PUT /reviews/{id}` | keyset cursor; 1 review/người/quán; +5 điểm đóng góp |
| Báo cáo | `POST /restaurants/{id}/reports` | 3 báo cáo trùng → quán tự 'flagged' (trigger DB) |
| Ảnh | `POST /uploads/sign` | ký upload thẳng Cloudinary (501 nếu chưa cấu hình) |

**R2 + Phase 3** (thêm 26/7): `GET /search` (không dấu) · `GET/PUT/DELETE /me/saved` (Đã lưu) · `POST /ai/ask` (**RAG**: lọc không gian → rank pgvector → Gemini; không có `GEMINI_API_KEY` thì tự chạy chế độ keyword — không bao giờ chết) · nhóm `/admin/*` (stats, hàng chờ báo cáo, resolve — confirmed "đóng cửa hẳn" tự ẩn quán, "sai vị trí" tự dời pin; nâng quyền: `UPDATE users SET role='admin' WHERE username='...'`) · `POST /admin/ai/reindex` (embed lại toàn bộ quán).

Rate limit per IP: auth 10/phút · vote 30/phút · tạo quán 5/giờ · report 10/giờ · AI 15/phút (in-memory — chuyển Redis khi scale).

## Máy cần cài

Go **1.22+** (`go version`) và Docker Desktop.

## Chạy lần đầu

```bash
# 1. Database (từ thư mục dev/ — nơi có docker-compose.yml)
docker compose up -d --build
#    Lần đầu tự chạy 001 → 002 → 003. DB tạo từ trước khi có 003 thì nạp thêm:
#    docker exec -i foodmap_db psql -v ON_ERROR_STOP=1 -U foodmap -d foodmap < db/init/003_design_alignment.sql

# 2. Backend
cd backend
copy .env.example .env        # Windows (macOS/Linux: cp)
go mod tidy
go run ./cmd/api
```

## Smoke test

```bash
curl http://localhost:8484/healthz

# 7 quán seed dạng GeoJSON:
curl "http://localhost:8484/api/v1/restaurants?bbox=106.68,10.75,106.72,10.80"

# Quanh Bến Thành 2km (quán Thủ Đức phải KHÔNG xuất hiện):
curl "http://localhost:8484/api/v1/restaurants/nearby?lat=10.7721&lng=106.6980&radius_m=2000"

# Đăng ký:
curl -X POST http://localhost:8484/api/v1/auth/register -H "Content-Type: application/json" ^
     -d "{\"email\":\"toi@foodmap.local\",\"username\":\"toidev\",\"password\":\"matkhau123\"}"

# Vote (lấy access_token từ response trên):
curl -X PUT http://localhost:8484/api/v1/restaurants/<id-quán>/vote ^
     -H "Authorization: Bearer <token>" -H "Content-Type: application/json" ^
     -d "{\"value\":-1,\"reason\":\"het_ban\",\"distance_m\":120}"
# → counters mới + points_awarded: 2 (lần đầu)

# Ghim quán mới (+10 điểm) — body mẫu xem mục 3.3 của contract:
curl -X POST http://localhost:8484/api/v1/restaurants ^
     -H "Authorization: Bearer <token>" -H "Content-Type: application/json" ^
     -d "{\"name\":\"Bún đậu Cô Chín\",\"lat\":10.7745,\"lng\":106.6952,\"category_slugs\":[\"bun-pho-mi\"],\"price_min\":30000,\"price_max\":60000}"
```

## Trạng thái kiểm thử — minh bạch

- **SQL trong handler**: là các query đã test thật trên PostgreSQL (bbox/radius/giờ-qua-đêm/vote counters/points/keyset pagination — xem 001 & 003).
- **Code Go chưa compile trong môi trường Claude** (sandbox chặn tải package). Đã qua gofmt toàn bộ. Nếu `go mod tidy`/`go run` báo lỗi vặt → gửi message lỗi cho Claude sửa (loại lỗi 1–2 phút).

## TODO R1.1 → R2

- [ ] Search endpoint riêng (`q=` toàn cục, không cần bbox)
- [ ] Collections (Đã lưu) API — schema 003 đã sẵn
- [ ] SĐT OTP (cần SMS provider) · thu hồi refresh token chủ động
- [ ] Admin API (hàng chờ kiểm duyệt reports, khoá vote)
- [ ] Integration tests (testcontainers-go) · CI GitHub Actions
- [ ] RAG AI (pgvector — Phase 3)
