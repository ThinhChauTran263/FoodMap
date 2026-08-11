# FoodMap — Hướng dẫn Deploy (chi phí ≈ 0đ cho portfolio)

> Mục tiêu: có **link demo sống** để dán vào CV. Kiến trúc rẻ nhất mà vẫn
> "thật": mỗi tầng một dịch vụ free tier. (Giá/tier thay đổi theo thời gian —
> kiểm tra trang pricing hiện tại trước khi chốt.)

## Kiến trúc đề xuất

```
Người dùng ──> Vercel (Next.js web, free)
                 │  rewrite /api/* (same-origin → không cần CORS, cookie OK)
                 ▼
               Railway / Fly.io (Go API — build bằng backend/Dockerfile)
                 │
                 ▼
               Neon.tech (PostgreSQL free — CÓ SẴN postgis + pgvector)
```

Vì sao giữ kiểu proxy same-origin cả trên production: không phải viết CORS
middleware, refresh cookie httpOnly hoạt động y như dev, và đổi backend chỉ là
đổi 1 env trên Vercel.

## Bước 1 — Database (Neon)

1. Tạo project tại neon.tech → lấy connection string.
2. Bật extension: `CREATE EXTENSION postgis; CREATE EXTENSION vector;` (chạy
   trong SQL editor của Neon — cả hai đều được hỗ trợ).
3. Nạp schema **không kèm demo**: chạy lần lượt `001` → `003` → `004`
   (BỎ QUA `002_dev_seed.sql` — dữ liệu demo không lên production).
4. Categories đã nằm trong 001 (reference data) nên không cần seed gì thêm.

## Bước 2 — Go API (Railway hoặc Fly.io)

- Deploy từ repo, chọn thư mục `backend/` — cả hai platform tự nhận `Dockerfile`.
- Env bắt buộc:

```
DATABASE_URL=postgres://...neon...?sslmode=require
JWT_SECRET=<chuỗi ngẫu nhiên ≥32 ký tự — sinh bằng: openssl rand -base64 32>
COOKIE_SECURE=true
PORT=8080
```

- Env tùy chọn (bật dần): `GOOGLE_CLIENT_ID`, `CLOUDINARY_*`, `GEMINI_API_KEY`.
- Xong lấy URL public, thử: `curl https://<api-url>/healthz`.

## Bước 3 — Web (Vercel)

- Import repo, **Root Directory = `web/`**.
- Env:

```
                                      # bản đồ mặc định MapLibre + OpenFreeMap: KHÔNG cần env gì
NEXT_PUBLIC_MAPBOX_TOKEN=pk...        # CHỈ khi đã đổi mapgl.ts sang Mapbox — nhớ restrict domain (bước 4)
API_PROXY_TARGET=https://<api-url>    # rewrite same-origin trỏ về Go
API_INTERNAL_BASE=https://<api-url>/api/v1   # Server Components fetch
NEXT_PUBLIC_GOOGLE_CLIENT_ID=...      # nếu bật Google
```

## Bước 4 — Khóa an toàn trước khi công khai

- [ ] Mapbox dashboard → token restrict theo domain Vercel (localhost:3333 + domain thật)
- [ ] `JWT_SECRET` production ≠ dev; không commit `.env` (đã có .gitignore)
- [ ] Google OAuth: thêm domain Vercel vào Authorized JavaScript origins
- [ ] Tạo tài khoản admin: đăng ký thường rồi
      `UPDATE users SET role='admin' WHERE username='...';` trong Neon SQL editor
- [ ] Nếu bật AI: gọi `POST /api/v1/admin/ai/reindex` (bằng token admin) sau khi có dữ liệu

## Bí quyết demo cho nhà tuyển dụng

Production trống trơn thì demo không "sướng" — tự ghim 10–15 quán THẬT quanh
khu bạn ở bằng chính luồng Pin Drop (vừa có data thật, vừa chứng minh app dùng
được ngoài đời). Đừng import seed giả lên production.

## Nâng cấp sau (không gấp)

- Domain riêng (`foodmap.vn`?) · Sentry cho error tracking · Umami/Plausible
  cho analytics · GitHub Actions deploy tự động (CI hiện tại đã build sẵn)
- Ảnh OG động cho share link (`opengraph-image.tsx` theo từng quán)
