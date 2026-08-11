# FoodMap Design System v0.1

> Tính cách thương hiệu: **"Ấm — Thèm — Đường phố"**. Màu nóng (đỏ ớt, vàng nghệ) là nhóm màu được chứng minh kích thích vị giác — lý do McDonald's, KFC, ShopeeFood, Zomato đều đỏ/vàng. FoodMap dùng chúng có kỷ luật: màu nóng cho **hành động và món ăn**, nền kem ấm trung tính để bản đồ và ảnh món ăn là nhân vật chính.

---

## 1. Bảng màu

### Primary — "Đỏ Sa Tế"

| Token | Hex | Dùng cho |
|---|---|---|
| `primary-50` | `#FFF1EB` | Nền chip đang chọn, nền hover nhạt |
| `primary-500` | `#F04E23` | Pin trên map, icon nhấn, cluster, upvote |
| `primary-600` | `#D63A14` | **Nút CTA chính** (chữ trắng đạt ~4.7:1 — AA), pin đang chọn |
| `primary-700` | `#B22D0D` | Trạng thái pressed, link màu đỏ trên nền sáng |

Quy tắc: chữ trắng cỡ nhỏ chỉ đặt trên `600/700`; `500` dành cho icon, fill lớn, đồ họa.

### Secondary — "Vàng Nghệ"

| Token | Hex | Dùng cho |
|---|---|---|
| `secondary-400` | `#FFC24B` | Gradient, minh họa |
| `secondary-500` | `#F5A524` | Sao đánh giá, badge "Hot", điểm score nổi bật |
| `secondary-600` | `#D98A0B` | Viền/hover của thành phần vàng |

Quy tắc: vàng **không bao giờ** làm chữ nhỏ trên nền trắng (không đủ contrast) — chỉ làm icon, badge có nền, hoặc chữ trên nền tối.

### Nền & chữ (trung tính ấm)

| Token | Hex | Dùng cho |
|---|---|---|
| `cream` (Background) | `#FFF9F2` | Nền app, nền sheet/panel — kem ấm "bánh flan", ấm hơn trắng lạnh `#FAFAFA` |
| `surface` | `#FFFFFF` | Card, search pill, FAB phụ |
| `ink` | `#221A15` | Chữ chính (đen nâu ấm, không dùng đen thuần) |
| `muted` | `#6F6259` | Chữ phụ, placeholder (trên trắng ~5.2:1) |
| `line` | `#EFE3D8` | Border, divider |

### Semantic

| Token | Hex | Dùng cho |
|---|---|---|
| `open` | `#15803D` trên nền `#E7F6EC` | Badge "Đang mở cửa" |
| `closed` | `#8A8078` trên nền `#F1EBE4` | Badge "Đã đóng", pin desaturate |
| `upvote` | `#F04E23` (= primary-500) | ▲ đã vote — cộng đồng "đẩy quán lên" cùng ngôn ngữ màu thương hiệu |
| `downvote` | `#64748B` | ▼ đã vote (xám xanh lạnh — đối trọng cảm xúc, không dùng đỏ gây nhầm) |
| `error` | `#DC2626` | Lỗi form, xóa |

Map style: dùng nền sáng trung tính (mặc định OpenFreeMap `positron`; tương đương bên Mapbox là `mapbox://styles/mapbox/light-v11`) để pin đỏ và ảnh món ăn nổi bật — đừng dùng streets mặc định nhiều màu cạnh tranh với pin. Dark mode để sau MVP (làm sau rất dễ vì mọi màu đã đi qua token).

---

## 2. Typography

**Font: Be Vietnam Pro** (Google Fonts) — thiết kế gốc cho tiếng Việt, dấu thanh đặt đúng và đẹp ở cả weight đậm (Inter/Roboto hay bị lỗi khoảng cách dấu với chữ hoa: "Ẩ", "Ệ"). Load qua `next/font` để tự host, không giật layout:

```tsx
// src/app/layout.tsx
import { Be_Vietnam_Pro } from 'next/font/google';

const beVietnam = Be_Vietnam_Pro({
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '700'],
  variable: '--font-be-vietnam',
});
```

| Vai trò | Size/Line | Weight | Ví dụ |
|---|---|---|---|
| Display | 28/34 | 700 | Tiêu đề trang chi tiết quán |
| Title | 22/28 | 700 | Tên quán trên card lớn |
| Heading | 18/24 | 500 | Tên quán trên card nhỏ, section |
| Body | 16/24 | 400 | Review, mô tả |
| Body-sm | 14/20 | 400 | Meta (khoảng cách, giá) |
| Caption | 12/16 | 500 | Badge, nhãn chip |

---

## 3. Hình khối, bóng, khoảng cách

- **Bo góc** (đồ ăn = mềm mại, thân thiện): chip/input `12px` · card `16px` · bottom sheet `24px` (góc trên) · pill/FAB `full`.
- **Bóng ấm** (nâu, không đen): card `0 4px 16px rgba(93,50,26,.14)` · FAB chính `0 6px 20px rgba(214,58,20,.35)`.
- **Spacing lưới 4pt**: 4 / 8 / 12 / 16 / 20 / 24 / 32.
- **Touch target tối thiểu 44×44px** (FAB 56px). Focus ring: 2px `primary-500`, offset 2px.
- Icon: `lucide-react`, stroke 2, cỡ 20/24.

### Tokens sẵn sàng dán vào `globals.css` (Tailwind v4)

```css
@import "tailwindcss";

@theme {
  --color-primary-50: #FFF1EB;
  --color-primary-500: #F04E23;
  --color-primary-600: #D63A14;
  --color-primary-700: #B22D0D;
  --color-secondary-400: #FFC24B;
  --color-secondary-500: #F5A524;
  --color-secondary-600: #D98A0B;
  --color-cream: #FFF9F2;
  --color-ink: #221A15;
  --color-muted: #6F6259;
  --color-line: #EFE3D8;
  --color-open: #15803D;
  --color-downvote: #64748B;

  --font-sans: var(--font-be-vietnam), system-ui, sans-serif;

  --radius-chip: 12px;
  --radius-card: 16px;
  --radius-sheet: 24px;
}
```

Dùng trong JSX: `bg-primary-600`, `text-muted`, `rounded-card`… — token đổi một chỗ, cả app đổi theo.

---

## 4. Trạng thái Pin trên bản đồ

| Trạng thái | Hình thức |
|---|---|
| Mặc định | Bubble trắng viền `primary-600` 2px, hiện **giá** ("45k") — thông tin quyết định của dân ăn vặt, học từ Airbnb |
| Đang chọn | Nền `primary-600` chữ trắng, scale 1.15, đổ bóng ấm, đuôi nhọn chỉ xuống |
| Cluster | Vòng tròn `primary-500` + số lượng trắng, kích thước tăng theo count |
| Quán đóng cửa | Desaturate về `closed`, chìm xuống dưới pin đang mở (layer order) |
| Vị trí người dùng | Chấm xanh dương `#2E7CF6` + vòng pulse — giữ ngôn ngữ quen thuộc của mọi app bản đồ |

---

## 5. Wireframe màn hình chính (Mobile-first)

```
┌──────────────────────────────────────┐
│ ①  ╭────────────────────────────╮    │  ① SEARCH PILL — nổi trên map, cách mép
│    │ 🔍  Tìm "bún bò", "lẩu"…    │    │     + safe-area 12px, radius full, shadow.
│    ╰────────────────────────────╯    │     Tap → mở trang search toàn màn hình.
│ ②  (🔥 Đang mở) (🍢 Vỉa hè) (🍻 Nhậu)│  ② FILTER CHIPS — cuộn ngang, toggle 1 chạm,
│                                      │     trạng thái active nền primary-50.
│                                      │     Chip đồng bộ lên URL (?mo=1&loai=nhau)
│                                      │
│         BẢN ĐỒ FULL MÀN HÌNH         │  Map = sân khấu chính, style sáng trung tính,
│                                      │  không header che — tối đa diện tích khám phá.
│   ③ (45k)   (89k)                    │  ③ PIN GIÁ — bubble hiện giá; tap → ④
│        ⑤(12)      (25k)◄chọn         │  ⑤ CLUSTER — vòng tròn đỏ + số; tap → zoom+2
│                                      │
│                            ╭───╮     │  ⑥ FAB ĐỊNH VỊ (◎, trắng, 48px)
│                          ⑥ │ ◎ │     │     → flyTo GPS + chấm xanh pulse
│                            ╰───╯     │
│                            ╭───╮     │  ⑦ FAB PIN DROP (＋, primary-600, 56px)
│                          ⑦ │ ＋ │     │     → luồng Ghim quán 3 bước (dưới).
│                            ╰───╯     │     Chưa đăng nhập → sheet login.
│ ╔════════════════════════════════════╗
│ ║ ⑧  ──                              ║  ⑧ BOTTOM SHEET — 3 mức kéo:
│ ║  24 quán quanh bạn · 2 km     [⇅]  ║     PEEK (~96px): đếm kết quả + sort
│ ║ ┌────┐ Bún Bò Huế Đông Ba          ║     HALF (~50%): danh sách card cuộn được
│ ║ │ 🍜 │ ▲128 · 240m · 50–65k        ║     FULL: che map, thành list view
│ ║ └────┘ 🟢 Đang mở                  ║     Card: ảnh 72px, tên, ▲score, khoảng
│ ╚════════════════════════════════════╝     cách, giá, badge trạng thái
└──────────────────────────────────────┘
```

### Luồng tương tác chính

- **Tap pin** → pin phồng to (`primary-600`), sheet bật lên mức HALF hiển thị card quán đó (ảnh cover, tên, ▲▼ score, khoảng cách, trạng thái, 2 review đầu) + nút "Chỉ đường" (mở Google Maps intent) và "Xem quán".
- **FAB ＋ (Ghim quán) — 3 bước**, mỗi bước một việc: ❶ chọn vị trí bằng **crosshair giữa màn hình** (map trượt dưới tâm ngắm, mặc định GPS hiện tại — chính xác hơn nhiều so với tap ngón tay) → ❷ form: ảnh món, tên quán, chips danh mục, khoảng giá (slider 2 đầu), review ngắn → ❸ xem lại + đăng. Thanh tiến trình 1/2/3 trên đầu.
- **Kéo map** → sau `moveend` 300ms, pins + số đếm trên sheet tự cập nhật theo vùng nhìn (không có nút "Search this area" — tự động luôn, đỡ 1 chạm).
- **Sheet PEEK → HALF → FULL** bằng gesture kéo; ở FULL có nút "🗺 Xem bản đồ" để quay lại.
- **Vote**: ▲▼ ngay trên card trong sheet — không bắt vào trang chi tiết; optimistic update (đổi màu ngay, API chạy sau).

### Accessibility checklist

- Chữ nhỏ chỉ dùng `ink`/`muted`/`primary-700` trên nền sáng (≥4.5:1); trắng trên `primary-600`+ ✓
- Touch target ≥44px; FAB cách mép ≥16px, cách sheet PEEK ≥12px
- Trạng thái mở/đóng không chỉ dựa vào màu — luôn kèm chữ ("Đang mở"/"Đã đóng")
- Map có thao tác thay thế: mọi quán trên map đều xem được qua list trong sheet (người không thao tác map vẫn dùng được app)
