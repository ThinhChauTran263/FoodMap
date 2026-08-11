# FoodMap — Gói Portfolio & Phỏng vấn Fresher

> Dự án xong mà kể không hay thì phí nửa công sức. File này là "vũ khí" khi
> nộp CV và ngồi phòng phỏng vấn.

## 1. Đoạn giới thiệu tiếng Anh (dán đầu README GitHub)

> **FoodMap** — a community-driven food discovery map for Vietnamese street
> food ("hidden gems" that Google Maps and delivery apps miss). Full-stack
> solo project: **Go (Gin) + PostgreSQL/PostGIS/pgvector** backend,
> **Next.js 16 + Mapbox GL** web app, **Flutter** mobile client sharing the
> same REST API, and a **RAG-based AI assistant** (spatial filtering →
> vector search → Gemini) that answers questions like *"anywhere good and
> cheap for hotpot around me?"* with real nearby places. Reddit-style
> up/downvotes with mandatory downvote reasons replace fake-able star
> ratings; three matching community reports auto-flag a restaurant for
> moderation.

## 2. CV bullets (English — chọn 3–4 cái hợp JD)

- Designed and built a geospatial REST API in **Go/Gin** on
  **PostgreSQL + PostGIS**: viewport and radius queries backed by GIST
  indexes (functional index on `geography` cast), open-now filtering with
  overnight business hours, and trigger-maintained vote/point counters.
- Implemented a **RAG pipeline** for a food Q&A assistant: spatial
  candidate filtering (`ST_DWithin`) → **pgvector** cosine ranking →
  Gemini prompt with graceful 3-tier degradation when no API key/vector
  index is configured.
- Built a **Next.js 16 (App Router)** map UI rendering hundreds of pins at
  60fps via **GPU layers + clustering** (no DOM markers), URL-synced
  filters, optimistic voting with **pending-action replay after login**.
- Abstracted the map vendor behind a single module after auditing licenses
  and unit costs, shipping on **MapLibre GL JS (BSD-3) + OpenFreeMap** —
  **zero API keys, zero per-map-load billing** — with Mapbox GL JS kept as a
  one-line switch (documented in an ADR).
- Modeled community moderation in SQL: unique-constrained votes with
  downvote reasons, report thresholds that **auto-flag restaurants via DB
  triggers**, and an audit-able gamification point ledger.
- Shipped end-to-end: Docker Compose infra, migrations, CI (GitHub Actions
  compiling Go/Next + running migrations against real PostGIS), PWA, and a
  Flutter mobile client on the same API.

## 3. Chuyện kỹ thuật để kể khi phỏng vấn (8 câu "ăn điểm")

1. **Độ vs mét** — "Câu SQL đầu tiên của em sai: `ST_DWithin` trên
   `geometry(4326)` tính bằng ĐỘ. Em fix bằng cast sang `geography` + tạo
   functional GIST index để query bán kính theo mét vẫn ăn index." → chứng
   minh hiểu bản chất, không copy tutorial.
2. **Vì sao Gin chứ không Fiber** — Fiber nhanh hơn benchmark nhưng dùng
   fasthttp, lệch chuẩn `net/http`, kém tương thích middleware/ecosystem.
   Bottleneck thật là query PostGIS chứ không phải router. → biết trade-off.
3. **Vì sao không có rating sao** — sao dễ bơm PR bẩn; up/downvote + bắt lý
   do khi downvote biến "chê" thành dữ liệu vận hành ("Hết bán ×3 → tự gắn
   cờ bằng trigger"). → tư duy sản phẩm.
4. **Đếm bằng trigger** — counter vote/điểm do DB tự đồng bộ, API chỉ 1 câu
   upsert idempotent; không bao giờ lệch số dù client retry. → hiểu
   consistency.
5. **Vote trước, login sau** — hành động giữ ở client, replay sau khi đăng
   nhập; server không cần guest user. → UX + kiến trúc gọn.
6. **60fps với hàng trăm pin** — không render DOM marker; đổ GeoJSON vào
   GPU layer của Mapbox + cluster; fetch theo bbox debounce; viewport không
   sống trong React state. → hiểu vì sao chậm trước khi tối ưu.
7. **RAG đúng thứ tự** — lọc KHÔNG GIAN trước rồi mới rank vector (làm ngược
   sẽ gợi ý quán ngoài bán kính); hạ cấp 3 tầng khi thiếu key/pgvector nên
   demo không bao giờ chết. → hiểu RAG thật chứ không buzzword.
8. **"% khen" ẩn khi <10 vote** — hiện badge "Mới" thay vì con số chưa đáng
   tin; downvote hiển thị trung tính. → nghĩ về công bằng dữ liệu.
9. **Đọc giấy phép trước khi khoá dự án vào một nhà cung cấp** — mapbox-gl-js
   từ v2 không còn mã nguồn mở (Mapbox TOS, tính tiền theo map load, token
   nhúng vào bundle client). Mình gom nhà cung cấp bản đồ sau đúng một module
   rồi chạy mặc định MapLibre + OpenFreeMap: demo không cần key, không thể
   phát sinh hoá đơn, mà vẫn đổi lại Mapbox bằng 1 dòng khi cần
   (`docs/07-adr-map-provider.md`). → biết cân nhắc chi phí/ràng buộc, không
   chỉ "cài lib nào tutorial bảo".

## 4. Kịch bản demo 2 phút (phỏng vấn / video CV)

1. Mở map → kéo/zoom cho thấy pin cluster mượt (bật FPS meter nếu online).
2. Chạm pin → peek card → bấm ▲ khi CHƯA đăng nhập → login sheet hiện →
   đăng ký → vote tự ghi + toast "+2 điểm" (khoe pending-replay).
3. Bấm ▼ một quán → 4 chip lý do → chọn "Hết bán" (khoe triết lý dữ liệu).
4. FAB ＋ → ghim quán mới bằng crosshair → +10 điểm → pin hiện ngay.
5. Hỏi AI: "trưa nay ăn gì rẻ quanh đây?" → trả lời + thẻ quán → bấm "Xem
   trên bản đồ" bay về pin.
6. Kết bằng `/admin`: hàng chờ báo cáo → "Xác nhận đúng" → quán biến mất
   khỏi map. Khép vòng: cộng đồng tạo — cộng đồng giám sát — admin chỉ chốt.

## 5. Checklist trước khi gắn link vào CV

- [ ] README GitHub: đoạn EN ở mục 1 + ảnh chụp màn hình + badge CI xanh
- [ ] Repo public, không còn `.env` trong lịch sử git
- [ ] Link demo sống (docs/05-deploy.md) + tài khoản demo cho nhà tuyển dụng
- [ ] Video demo 60–90s (quay theo kịch bản mục 4, up YouTube unlisted)
- [ ] Ghi rõ "solo project, ~X tuần" — trung thực về phần nào dùng AI hỗ trợ
      và phần nào tự quyết định kiến trúc (nhà tuyển dụng 2026 sẽ hỏi!)
