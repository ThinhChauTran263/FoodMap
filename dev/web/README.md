# FoodMap Web (Next.js 16 + React 19 + MapLibre/Mapbox)

Frontend R1 + R1.1 — vòng lặp sản phẩm ĐẦY ĐỦ trên web:

- Map full màn hình, pin render trên **GPU** (Source+Layer, không Marker), cluster, pin cam/xám theo trạng thái mở cửa
- Filter chips (active nền đen) đồng bộ **URL** — share link giữ nguyên bộ lọc
- **Peek card** khi chạm pin + nút Chỉ đường
- **Bottom sheet 3 mức** (PEEK/HALF/FULL, kéo bằng tay) — danh sách quán quanh tâm bản đồ, sort gần nhất/điểm cao, empty state "ghim quán đầu tiên"
- **Vote thật** ngay trên card: optimistic <100ms, downvote bung 4 chip lý do, toast "+2 điểm Thổ địa"
- **Login sheet chỉ hiện SAU hành động** — vote/ghim khi chưa đăng nhập được GIỮ LẠI và tự replay sau khi login (đúng UX kit "bắt login trước giết 80% tương tác")
- **Luồng Ghim quán 3 bước**: crosshair giữa màn → form 1 trang (chip danh mục + tầm giá + 1 câu thật lòng + ảnh tùy chọn qua Cloudinary) → 🎉 +10 điểm
- Phiên đăng nhập: access token trong memory + refresh cookie httpOnly, F5 tự khôi phục
- Chưa bật backend? Map vẫn chạy với 7 quán mẫu + banner thông báo

## Máy cần cài

Node.js **20.9+** (`node -v`) — yêu cầu tối thiểu của Next 16.

## Chạy

```bash
cd web
npm install
copy env.local.example .env.local    # không bắt buộc — để trống hết vẫn chạy
npm run dev                          # → http://localhost:3333
```

**Bản đồ không cần token.** Nhà cung cấp bản đồ nằm sau đúng một module
`src/lib/mapgl.ts`: mặc định MapLibre GL JS (BSD-3) + tile OpenFreeMap. Muốn
dùng Mapbox thì đổi dòng cuối file đó thành `export * from './mapgl.mapbox';`
rồi điền `NEXT_PUBLIC_MAPBOX_TOKEN`. Lý do & bẫy khi đổi: `docs/07-adr-map-provider.md`.

> Quy tắc: **không import thẳng** `react-map-gl/mapbox` hay `react-map-gl/maplibre`
> trong component. Map/Source/Layer phải cùng một entry point, nếu không React
> context lệch nhau và pin sẽ không hiện mà chẳng báo lỗi gì.

Bật backend (`go run ./cmd/api` cổng 8484) để có dữ liệu thật + vote/ghim hoạt động.

## Nếu npm install/build lỗi version

Phương án dự phòng (docs/02): tạo project chuẩn rồi chép src vào —

```bash
npx create-next-app@latest foodmap-web --ts --app --tailwind --src-dir
# xóa src/ mặc định của nó, copy src/ + next.config.ts + env vào
npm i react-map-gl maplibre-gl mapbox-gl @tanstack/react-query zustand
npm i -D @types/mapbox-gl
```

## Cấu trúc

```
src/
├─ app/              layout (font VN) · page (Server shell) · providers (Query + AuthInit) · globals.css
├─ components/
│  ├─ map/           MapShell (ssr:false) · MapView · PinsLayer (GPU) · PeekCard
│  │                 · BottomSheet (3 mức) · VoteButtons · PinDropFlow (3 bước)
│  │                 · FilterChips · SearchPill
│  ├─ auth/          LoginSheet (login-sau-hành-động + replay)
│  └─ ui/            Toaster
├─ hooks/            useQuanInView (bbox) · useNearby (tâm map)
├─ stores/           mapStore · authStore (token in-memory) · uiStore (sheet/toast/flow)
└─ lib/              api (tự refresh khi 401) · types (khớp contract) · mock · base
                     · mapgl (CỬA KHẨU bản đồ: mapgl.maplibre ⇄ mapgl.mapbox)
```

## Kiểm tra hiệu năng (tư liệu portfolio!)

DevTools → Ctrl+Shift+P → "Show frames per second" → kéo/zoom map: pin vẽ bằng
GPU nên phải giữ ~60fps. Quay video làm bằng chứng "render mượt" cho CV.

## TODO R1.2

- [ ] Nút Google Sign-In trong LoginSheet (backend đã sẵn POST /auth/google)
- [ ] Trang chi tiết `/quan/[id]` (Server Component, SEO) + danh sách review đầy đủ
- [ ] Trang tìm kiếm (backend đã sẵn `q=` tìm không dấu)
- [ ] Màn "Có gì chưa đúng?" (báo cáo) + hồ sơ cá nhân (điểm Thổ địa)
- [ ] PWA manifest + icon
