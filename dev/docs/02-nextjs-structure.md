# FoodMap Web — Cấu trúc Next.js (App Router)

> Chuẩn theo **Next.js 16** (bản hiện hành 7/2026: Turbopack mặc định, React 19.2, `params/searchParams` async) và **react-map-gl v8** (mọi component map import qua `@/lib/mapgl` — mặc định MapLibre + OpenFreeMap, đổi sang Mapbox 1 dòng, xem `docs/07-adr-map-provider.md`). Backend Go phục vụ toàn bộ API — Next.js chỉ lo render + gọi API.

---

## 1. Nguyên tắc sống còn: ranh giới Server / Client

Trong App Router, **mọi component mặc định là Server Component** — chạy trên server, nơi **không có `window`, không có WebGL**. Trong khi đó `mapbox-gl` là thư viện thuần trình duyệt: import nó trong lúc SSR là crash ngay (`window is not defined`).

Quy tắc cho FoodMap:

1. **Mọi thứ đụng tới `react-map-gl` chỉ được sống trong `src/components/map/`** — cả thư mục này là "vùng client-only".
2. Điểm chạm duy nhất từ `app/` vào vùng đó là **`MapShell`** — một Client Component làm nhiệm vụ tắt SSR bằng `dynamic import`.
3. Bẫy kinh điển: gọi `dynamic(..., { ssr: false })` **ngay trong Server Component** → Next 15/16 báo lỗi. `ssr: false` chỉ hợp lệ **bên trong Client Component**, vì vậy cần pattern 2 lớp dưới đây.

```
app/page.tsx (Server)  →  MapShell.tsx ('use client' + dynamic ssr:false)  →  MapView.tsx (mapbox thật)
```

### Code của pattern 2 lớp

```tsx
// src/app/page.tsx — Server Component (KHÔNG có 'use client')
import MapShell from '@/components/map/MapShell';

export default function HomePage() {
  return (
    <main className="h-dvh w-full">
      <MapShell />
    </main>
  );
}
```

```tsx
// src/components/map/MapShell.tsx — "cửa khẩu" giữa server và client
'use client';

import dynamic from 'next/dynamic';

// ssr:false chỉ hợp lệ trong Client Component — đó là lý do tồn tại của file này
const MapView = dynamic(() => import('./MapView'), {
  ssr: false,
  loading: () => <div className="h-dvh w-full animate-pulse bg-cream" />,
});

export default function MapShell() {
  return <MapView />;
}
```

```tsx
// src/components/map/MapView.tsx
'use client';

// LUÔN import qua cửa khẩu @/lib/mapgl — KHÔNG import thẳng
// 'react-map-gl/mapbox' hay 'react-map-gl/maplibre' (xem docs/07: Map/Source/
// Layer khác entry point = khác React context = pin không hiện, không báo lỗi).
// mapProviderProps đã gói sẵn mapStyle (+ token nếu là Mapbox) và CSS của lib.
import { Map, mapProviderProps } from '@/lib/mapgl';
import PinsLayer from './PinsLayer';

export default function MapView() {
  return (
    <Map
      {...mapProviderProps}
      initialViewState={{ longitude: 106.698, latitude: 10.772, zoom: 14 }}
      style={{ width: '100%', height: '100%' }}
      interactiveLayerIds={['pin', 'clusters']}
      // onClick: đọc e.features → tap pin mở card, tap cluster thì easeTo zoom+2
      // onMoveEnd: lấy map.getBounds() → đẩy bbox cho hook fetch (mục 4)
    >
      <PinsLayer />
    </Map>
  );
}
```

---

## 2. Cây thư mục đề xuất

```
foodmap-web/
├─ src/
│  ├─ app/                          # App Router — mặc định Server Components
│  │  ├─ layout.tsx                 # root: next/font (Be Vietnam Pro), <Providers>
│  │  ├─ page.tsx                   # "/" — màn bản đồ (Server shell)
│  │  ├─ globals.css                # Tailwind v4 @theme = design tokens (xem 03-design-system.md)
│  │  ├─ providers.tsx              # 'use client': TanStack QueryClientProvider
│  │  ├─ (auth)/                    # route group — không ảnh hưởng URL
│  │  │  ├─ dang-nhap/page.tsx
│  │  │  └─ dang-ky/page.tsx
│  │  ├─ quan/[id]/page.tsx         # chi tiết quán — Server Component (SEO)
│  │  └─ them-quan/page.tsx         # luồng Pin Drop (form client)
│  │
│  ├─ components/
│  │  ├─ map/                       # ⛔ VÙNG CLIENT-ONLY — mapbox chỉ ở đây
│  │  │  ├─ MapShell.tsx            # dynamic(ssr:false) — điểm vào duy nhất
│  │  │  ├─ MapView.tsx             # <Map> + controls
│  │  │  ├─ PinsLayer.tsx           # Source GeoJSON + Layer (KHÔNG dùng <Marker> hàng loạt)
│  │  │  ├─ SelectedQuanCard.tsx    # mini card khi tap pin
│  │  │  └─ LocateButton.tsx        # flyTo vị trí GPS
│  │  ├─ ui/                        # primitives design system: Button, Chip, BottomSheet, Input
│  │  ├─ quan/                      # QuanCard, ReviewItem, VoteButtons, OpenBadge
│  │  └─ filters/                   # FilterChips — đọc/ghi URL searchParams
│  │
│  ├─ hooks/
│  │  ├─ useQuanTrongVung.ts        # TanStack Query: fetch quán theo bbox, debounce moveend
│  │  └─ useGeolocation.ts
│  ├─ stores/
│  │  └─ mapStore.ts                # Zustand: pin đang chọn, trạng thái bottom sheet
│  └─ lib/
│     ├─ api.ts                     # fetch wrapper gọi Go API — server & client dùng chung
│     ├─ types.ts                   # Restaurant, Review... khớp JSON của Go
│     ├─ mapgl.ts                   # CỬA KHẨU bản đồ: đổi MapLibre ⇄ Mapbox 1 dòng
│     └─ geo.ts                     # helpers bbox / format khoảng cách
│
├─ public/
├─ .env.local                       # (không bắt buộc) NEXT_PUBLIC_MAP_STYLE, NEXT_PUBLIC_API_BASE
├─ next.config.ts                   # rewrites /api/* → Go :8080
└─ package.json
```

Ghi chú: một số team thích colocate theo route (`app/(map)/_components/`). Với FoodMap mình chọn `components/` cấp cao vì map/card/vote sẽ được tái dùng ở nhiều route (trang chủ, chi tiết, search) — đơn giản và dễ giải thích trong portfolio hơn.

---

## 3. Khởi tạo project

```bash
npx create-next-app@latest foodmap-web --ts --app --tailwind --src-dir
cd foodmap-web
npm i react-map-gl maplibre-gl @tanstack/react-query zustand
npm i mapbox-gl && npm i -D @types/mapbox-gl   # chỉ cần nếu dùng nhánh Mapbox
```

`.env.local` (để trống hết vẫn chạy):

```bash
NEXT_PUBLIC_API_BASE=/api          # đi qua rewrite bên dưới
NEXT_PUBLIC_MAP_STYLE=             # tùy chọn: đổi style không cần sửa code
NEXT_PUBLIC_MAPBOX_TOKEN=          # chỉ cần khi mapgl.ts trỏ về './mapgl.mapbox'
```

Lưu ý: mọi biến `NEXT_PUBLIC_*` đều bị nhúng vào bundle client — **không bao giờ** đặt secret (JWT secret, API key trả phí server-side) với prefix này. Đây chính là lý do mặc định chọn MapLibre + OpenFreeMap: **không có token nào để lộ, không có hoá đơn nào để canh**. Nếu chuyển sang Mapbox thì token là public token, chấp nhận lộ nhưng **bắt buộc** restrict domain trong dashboard; free tier ~50.000 map load/tháng.

---

## 4. Chống giật lag khi render hàng ngàn pin (yêu cầu số 1 của MVP)

Đây là chỗ 90% người mới làm sai, và là điểm ăn tiền khi demo portfolio:

**a) KHÔNG render danh sách `<Marker>`.** Mỗi `<Marker>` của react-map-gl là một DOM node + một React component — 500 quán nghĩa là 500 DOM node được reposition mỗi frame khi kéo bản đồ. FPS chết ở đây. Thay vào đó, đưa toàn bộ quán vào **một `<Source type="geojson">` + `<Layer>`** — Mapbox vẽ chúng trên **GPU** (đúng như WebGL sinh ra để làm), React không hề re-render khi kéo/zoom:

```tsx
// src/components/map/PinsLayer.tsx
'use client';

import { Source, Layer, MAP_FONT } from '@/lib/mapgl';
import { useQuanTrongVung } from '@/hooks/useQuanTrongVung';

export default function PinsLayer() {
  const { geojson } = useQuanTrongVung();   // FeatureCollection từ Go API

  return (
    <Source id="quan" type="geojson" data={geojson}
            cluster clusterMaxZoom={14} clusterRadius={50}>
      {/* vòng tròn cluster */}
      <Layer id="clusters" type="circle" filter={['has', 'point_count']}
             paint={{ 'circle-color': '#F04E23', 'circle-radius':
               ['step', ['get', 'point_count'], 16, 10, 20, 50, 26] }} />
      {/* số đếm trong cluster */}
      <Layer id="cluster-count" type="symbol" filter={['has', 'point_count']}
             layout={{ 'text-field': '{point_count_abbreviated}', 'text-size': 13 }}
             paint={{ 'text-color': '#ffffff' }} />
      {/* pin đơn lẻ */}
      <Layer id="pin" type="circle" filter={['!', ['has', 'point_count']]}
             paint={{ 'circle-color': '#D63A14', 'circle-radius': 8,
                      'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' }} />
    </Source>
  );
}
```

Click vẫn hoạt động: khai báo `interactiveLayerIds={['pin', 'clusters']}` trên `<Map>` rồi đọc `e.features[0]` trong `onClick`.

**b) `cluster: true`** — supercluster tích hợp sẵn trong Mapbox, một dòng config, hết cảnh 300 pin chồng nhau ở zoom thấp.

**c) Fetch theo viewport, không fetch cả thành phố.** Khi `moveend` (debounce ~300ms), lấy `map.getBounds()` → gọi API bbox — chính là **query mẫu (b)** trong `001_init_schema.sql` (index `idx_restaurants_location_gist` đã chờ sẵn). Cache bằng TanStack Query với key là bbox đã làm tròn ~3 chữ số để tận dụng cache khi kéo qua lại.

**d) Đừng đưa viewport vào React state toàn cục.** Viewport thay đổi 60 lần/giây khi kéo — set state mỗi frame là cả cây component re-render. Để `<Map>` ở chế độ uncontrolled, chỉ commit vào Zustand tại thời điểm `moveend`.

**e) deck.gl: chưa cần ở MVP.** deck.gl tỏa sáng khi render 10.000+ điểm hoặc heatmap/3D. Với vài trăm–vài ngàn pin, Source+Layer của Mapbox đã 60fps. Kiến trúc trên không cản trở việc thêm deck.gl sau này (nó chồng canvas lên map qua `MapboxOverlay` — chỉ thêm, không đập đi làm lại). Ghi điểm senior: biết công nghệ mạnh **và** biết lúc nào chưa cần dùng.

---

## 5. Data & state — chia vai rõ ràng

| Loại state | Nơi sống | Lý do |
|---|---|---|
| Filter (đang mở, danh mục, giá) | **URL searchParams** (`?mo=1&loai=nhau`) | Share link được, back/forward hoạt động, F5 không mất — điểm cộng UX lớn |
| Dữ liệu quán/review từ API | **TanStack Query** | Cache, dedupe, retry, invalidate sau khi vote |
| Pin đang chọn, trạng thái sheet | **Zustand** | UI state thuần client, nhẹ, không cần context lồng nhau |
| Viewport bản đồ | **Trong Mapbox** (uncontrolled) | Xem mục 4d |

Trang chi tiết quán là Server Component — fetch thẳng từ Go trên server, SEO được từng quán (Next 16: `params` là **Promise**, phải `await`):

```tsx
// src/app/quan/[id]/page.tsx
export default async function QuanPage(
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;                       // Next 16: bắt buộc await
  const quan = await api.getQuan(id);                // chạy trên server
  return <ChiTietQuan data={quan} />;
}
// + export async function generateMetadata() → og:title, og:image cho share link
```

---

## 6. Nối Go backend khi dev — né CORS bằng rewrites

```ts
// next.config.ts
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: '/api/:path*', destination: 'http://localhost:8484/api/:path*' },
    ];
  },
};

export default nextConfig;
```

Frontend chỉ gọi `/api/...` cùng origin → không phải cấu hình CORS bên Go trong lúc dev, và khi deploy thật chỉ cần đổi destination (hoặc trỏ thẳng `NEXT_PUBLIC_API_BASE` sang domain API).

Auth cho MVP: Go trả JWT — giữ access token trong memory (Zustand), refresh token đặt cookie httpOnly. Khi cần chặn route theo đăng nhập, Next 16 dùng **`proxy.ts`** (tên mới của `middleware.ts`). Chi tiết sẽ chốt ở bước API contract.

---

## 7. Những thay đổi của Next.js 16 cần biết (tránh học theo tutorial cũ)

| Thay đổi | Ảnh hưởng tới FoodMap |
|---|---|
| Turbopack là bundler mặc định | Dev nhanh hơn hẳn; không cần config gì |
| `params`, `searchParams`, `cookies()` **async** | Phải `await` — tutorial 2023–2024 viết sync sẽ lỗi |
| `middleware.ts` → `proxy.ts` | Dùng tên mới ngay từ đầu khi làm auth guard |
| `next lint` bị gỡ | Dùng ESLint/Biome trực tiếp |
| Node.js ≥ 20.9, TypeScript ≥ 5.1 | Kiểm tra máy trước khi init |
| Cache Components (`"use cache"`) | Opt-in, MVP chưa cần đụng |

---

## Checklist hoàn thành Phase Frontend-skeleton

- [ ] `create-next-app` chạy được, Tailwind v4 nhận tokens từ `globals.css`
- [ ] Map full màn hình render, không lỗi hydration/SSR (kiểm tra cả `next build`, không chỉ `next dev`)
- [ ] Pins hiển thị từ **mock GeoJSON tĩnh** trước khi nối Go API
- [ ] Kéo/zoom 60fps với 1.000 điểm mock (bật FPS meter trong DevTools để chứng minh — quay video làm tư liệu portfolio)
- [ ] Tap pin → hiện card; tap cluster → zoom
- [ ] Nối API thật qua rewrite, filter đồng bộ lên URL
