# 🍜 FoodMap

> Bản đồ ẩm thực do cộng đồng xây dựng — quán vỉa hè, hidden gems, upvote/downvote thật thay cho review PR. Web/Mobile GIS + mạng xã hội thu nhỏ.

**Stack**: Go (Gin + pgx) · PostgreSQL + PostGIS + pgvector · Next.js 16 + React 19 + Tailwind v4 · Mapbox GL JS (react-map-gl) · Flutter (phase sau).

## Chạy toàn bộ — CÁCH DỄ NHẤT: chỉ cần Docker Desktop

```bash
# Double-click chay.bat  — hoặc:
docker compose --profile full up --build
# → DB + Go API + Web tự build và chạy hết trong Docker (lần đầu 5–10 phút)
# → mở http://localhost:3333 (web) · http://localhost:8484/healthz (API)
# PostgreSQL host: localhost:5433
# Bản đồ chạy bằng Mapbox: cần NEXT_PUBLIC_MAPBOX_TOKEN trong .env.
```

<details>
<summary>Cách chạy tay từng phần (khi dev, cần Go 1.22+ / Node 20.9+)</summary>

```bash
docker compose up -d --build                                   # ① chỉ DB
cd backend && copy .env.example .env && go mod tidy && go run ./cmd/api   # ②
cd web && npm install && copy env.local.example .env.local && npm run dev # ③
```

</details>

Chưa bật backend? Web vẫn chạy với dữ liệu mẫu — xem `web/README.md`. Bản đồ
không cần đăng ký gì: nhà cung cấp bản đồ nằm sau `web/src/lib/mapgl.ts`, mặc
định MapLibre (BSD-3) + OpenFreeMap, đổi sang Mapbox bằng đúng một dòng
(`docs/07-adr-map-provider.md`).

**Nghiệm thu tự động**: backend bật rồi thì chạy `powershell -File scripts\smoke-test.ps1` — 10 bài kiểm tra tự động (bbox, nearby, vote + điểm, search, AI). **Push repo lên GitHub là CI tự compile toàn bộ Go + Next và chạy migrations trên PostGIS thật** — cách nhanh nhất để bắt lỗi mà không cần cài gì thêm.

## Cấu trúc repo

```
├─ docker-compose.yml      # PostGIS 16-3.5 + pgvector
├─ db/
│  ├─ Dockerfile
│  └─ init/                # migrations: 001 schema · 002 seed · 003 khớp design · 004 RAG
├─ backend/                # Go API — xem backend/README.md
├─ web/                    # Next.js — xem web/README.md
├─ mobile/                 # Flutter (Phase 4) — xem mobile/README.md
├─ scripts/                # smoke-test.ps1 / .sh — nghiệm thu backend tự động
├─ .github/workflows/      # CI: compile Go+Next, migrations trên PostGIS thật
└─ docs/
   ├─ 02-nextjs-structure.md      # kiến trúc frontend + quy tắc Server/Client
   ├─ 03-design-system.md         # màu, chữ, wireframe (kèm foodmap-design-mockup.html)
   ├─ 04-api-contract-r1.md       # HỢP ĐỒNG API — đổi gì sửa file này trước
   ├─ 05-deploy.md                # đưa demo lên mạng ≈ 0đ (Neon + Railway + Vercel)
   ├─ 06-portfolio.md             # CV bullets EN + talking points phỏng vấn + kịch bản demo
   └─ 07-adr-map-provider.md      # ADR: vì sao MapLibre + OpenFreeMap thay cho Mapbox
```

Thiết kế giao diện đầy đủ (design kit .dc.html) nằm ở thư mục cha của repo.

## Trạng thái (cập nhật 26/7/2026)

| Hạng mục | Trạng thái |
|---|---|
| Schema PostGIS + migrations 001–004 | ✅ đã test trên PostgreSQL thật (trigger vote/điểm/gắn cờ, giờ qua đêm, tìm không dấu, guard pgvector) |
| Design kit + design system + tokens | ✅ |
| Backend R1+R2 (auth+Google+refresh · bbox GeoJSON · nearby · detail · pin drop · vote · review · report · upload · search · Đã lưu · admin) | ✅ code xong — chờ `go mod tidy && go run` lần đầu |
| Backend Phase 3: RAG AI `/ai/ask` (Gemini + pgvector, tự hạ cấp fallback) | ✅ code xong — hoạt động cả khi CHƯA có API key |
| Web R1+R1.1+R1.2 (map GPU · vote+login replay · bottom sheet · pin drop · chi tiết SEO · tìm kiếm · báo cáo · hồ sơ+Đã lưu · AI chat · PWA) | ✅ code xong — chờ `npm install && npm run dev` lần đầu |
| Admin UI (`/admin`: stats + hàng chờ kiểm duyệt + 2 nút xử lý) | ✅ code xong |
| Icon PWA (pin bát mì, nền gradient brand) + backend Dockerfile + compose `--profile full` | ✅ |
| Lớp trừu tượng nhà cung cấp bản đồ (`lib/mapgl` — MapLibre ⇄ Mapbox đổi 1 dòng) | ✅ code xong — chạy không cần token |
| Flutter mobile (Phase 4 — `mobile/`: map OSM + vote + login, chung API) | ✅ skeleton code xong — ghép vào `flutter create` theo mobile/README.md |
| **Nghiệm thu lần đầu trên máy dev (compile + chạy toàn bộ)** | ⬅️ **BƯỚC DUY NHẤT CÒN LẠI** |

## Quy ước làm việc

- Commit đều đặn, message tiếng Anh dạng `feat: ...`, `fix: ...` — lịch sử git cũng là portfolio.
- Không commit `.env`, `.env.local` (đã có trong `.gitignore`).
- FE ↔ BE chỉ nói chuyện qua `docs/04-api-contract-r1.md` — sửa contract trước, code sau.
