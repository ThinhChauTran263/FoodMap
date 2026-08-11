# ADR-001 — Chọn thư viện bản đồ: Mapbox GL JS hay MapLibre GL JS?

> Trạng thái: **đã quyết định** · 26/07/2026 · ảnh hưởng: `web/src/lib/mapgl.ts`, `web/package.json`, deploy demo.
> Câu hỏi khởi nguồn: "clone `github.com/mapbox/mapbox-gl-js` về áp dụng cho FoodMap được không?"

## 1. Bối cảnh

FoodMap là app bản đồ — thư viện render là phụ thuộc *nặng nhất* của frontend, đổi
về sau rất tốn công. Code đang dùng `react-map-gl` v8 bọc `mapbox-gl` v3, pin vẽ
bằng Source + Layer trên GPU (không dùng `<Marker>`), có cluster. Trước khi đi
tiếp cần trả lời dứt điểm: giữ Mapbox, hay đổi sang bản mã nguồn mở?

## 2. Điều tra

**Kho `mapbox/mapbox-gl-js` là mã nguồn mở "nhìn được, không dùng tự do được".**
README của chính kho ghi rõ thư viện được cấp phép theo Mapbox TOS, chỉ dùng cùng
sản phẩm Mapbox, chỉ dành cho tài khoản Mapbox đang hoạt động, và **giấy phép tự
động chấm dứt** khi tài khoản không còn hợp lệ. Từ v2.0 (12/2020) Mapbox đã bỏ
giấy phép BSD-3 cũ. Nghĩa là: clone về đọc/học thì được, **fork để tự host hay
vendor mã vào repo của mình thì không**.

**Chi phí.** Mapbox GL JS tính theo *map load*: mỗi lần khởi tạo một đối tượng
`Map` trên trang là một lượt (một session kéo dài tối đa 12 giờ, trong đó zoom/kéo
không tính thêm). Hạn mức miễn phí 50.000 lượt/tháng, sau đó 5 USD/1.000 lượt cho
bậc 50k–100k và rẻ dần ở các bậc cao hơn. Với một app portfolio thì 50k là dư
sức — nhưng có một chi tiết đáng lưu ý: token phải nhúng vào bundle
(`NEXT_PUBLIC_*`), tức là **ai xem source trang web cũng thấy**. Bắt buộc phải
vào dashboard restrict token theo domain, nếu không người khác đem token đi dùng
là hoá đơn về tay mình.

**Đối thủ trực tiếp.** MapLibre GL JS (bản v5.24, phát hành 23/04/2026) là nhánh
tách ra từ đúng `mapbox-gl-js` v1.13 — phiên bản BSD-3 cuối cùng — do cộng đồng
duy trì, giấy phép BSD-3, **không cần access token**. `react-map-gl` hỗ trợ sẵn
từ v7.1 qua entry point riêng `react-map-gl/maplibre` (song song với
`react-map-gl/mapbox`), nên toàn bộ `<Map> <Source> <Layer>` của FoodMap dùng lại
được gần như nguyên vẹn.

**Nguồn tile miễn phí.** MapLibre chỉ là bộ render — vẫn cần tile. OpenFreeMap
(dữ liệu OpenStreetMap, style OpenMapTiles) phát tile công khai **không cần API
key, không giới hạn lượt**, có sẵn các style `positron` (xám nhạt), `liberty`,
`bright`, `dark`. Kiểm tra style JSON ngày 26/07/2026: glyphs Noto Sans, sprite
`ofm_f384`, vector tile từ `tiles.openfreemap.org/planet` — hoạt động bình thường.

## 3. Quyết định

Không clone/vendor `mapbox-gl-js`. Thay vào đó **trừu tượng hoá nhà cung cấp bản
đồ sau một module duy nhất** `web/src/lib/mapgl.ts`, và **để MapLibre +
OpenFreeMap làm mặc định**; Mapbox trở thành lựa chọn bật bằng cách sửa đúng một
dòng.

```
web/src/lib/mapgl.ts            ← export * from './mapgl.maplibre'  (đổi 1 dòng)
├─ mapgl.maplibre.ts            MapLibre + OpenFreeMap · không token · Noto Sans
└─ mapgl.mapbox.ts              Mapbox GL JS v3 · cần token · Open Sans
```

Mọi component bản đồ import từ `@/lib/mapgl`, **tuyệt đối không import thẳng**
`react-map-gl/mapbox` hay `react-map-gl/maplibre` nữa. Lý do kỹ thuật: `<Map>`,
`<Source>`, `<Layer>` nhận nhau qua React context; hai entry point là hai module
khác nhau nên hai context khác nhau — trộn lẫn thì pin không bao giờ hiện, mà
cũng chẳng có lỗi đỏ nào để lần ra.

### Vì sao mặc định là MapLibre chứ không phải Mapbox

Ba lý do, xếp theo mức quan trọng với một dự án portfolio:

Thứ nhất, **người lạ clone repo về là chạy được ngay** — không phải đăng ký
Mapbox, không phải copy token, không gặp màn hình "Thiếu token" thay cho bản đồ.
Đây cũng là trải nghiệm của nhà tuyển dụng khi mở demo.

Thứ hai, **không có token nào để lộ và không có hoá đơn nào để lo**. Demo cứ để
chạy quanh năm, ai vào xem cũng được.

Thứ ba, **bản thân việc trừu tượng hoá là điểm cộng khi phỏng vấn**: nó cho thấy
người viết code đọc giấy phép trước khi khoá chặt dự án vào một nhà cung cấp, và
biết dựng ranh giới để đổi phụ thuộc mà không phải sửa khắp nơi.

Đổi lại, Mapbox vẫn hơn về chất lượng nhãn POI, style dựng sẵn đẹp hơn và các
tính năng riêng (globe, terrain 3D, Standard style). Khi nào cần: sửa `mapgl.ts`
thành `export * from './mapgl.mapbox';`, điền `NEXT_PUBLIC_MAPBOX_TOKEN`, xong.

## 4. Những chỗ trừu tượng hoá KHÔNG che được

Đây là phần dễ mất buổi tối nhất nếu không biết trước:

**Font glyph khác kho.** Mỗi style chỉ phục vụ đúng bộ font của nó. Style-spec
mặc định là `Open Sans Regular` — OpenFreeMap không có, server trả 404 và **chữ
số trong cluster biến mất trong im lặng** (map vẫn chạy). Vì thế `mapgl` export
hằng `MAP_FONT` (`Noto Sans Bold` cho MapLibre, `Open Sans Bold` cho Mapbox) và
`PinsLayer` phải dùng nó trong `text-font`.

**`getClusterExpansionZoom` lệch API.** MapLibre v5 trả Promise, Mapbox v3 vẫn
dùng callback. Code hiện tại cố tình *không* gọi hàm này — tap cluster chỉ
`easeTo(zoom + 2)` đúng như design kit — nên chạy giống nhau trên cả hai. Nếu về
sau muốn zoom "vừa khít" cụm, phải viết hai nhánh.

**URL style `mapbox://...`** chỉ Mapbox hiểu; MapLibre cần URL https đầy đủ. Đây
là lý do `mapStyle` nằm trong `mapProviderProps` chứ không hard-code trong
`MapView`.

**Sprite/icon khác nhau** — khi thay pin tròn bằng icon bát mì phải tự
`map.addImage()` ảnh của mình thay vì mượn icon có sẵn trong style.

**Attribution là nghĩa vụ pháp lý, không phải trang trí.** Dữ liệu OSM theo giấy
phép ODbL bắt buộc ghi nguồn; Mapbox cũng bắt buộc giữ logo + attribution. CSS
trong `globals.css` chỉ thu nhỏ chữ, không được ẩn.

## 5. Rủi ro đã biết & cách phòng

OpenFreeMap là dịch vụ cộng đồng, sống bằng tài trợ, **không có SLA**. Nếu đúng
hôm phỏng vấn mà tile chậm/chết thì mất mặt. Phòng bằng ba lớp: đổi style qua
`NEXT_PUBLIC_MAP_STYLE` mà không cần build lại code; dự phòng MapTiler bản free
(có key, 100k tile/tháng); và trong trường hợp xấu nhất thì bật lại Mapbox — vẫn
là một dòng.

## 6. Việc còn lại (làm sau khi build xanh)

- [ ] Chạy lần đầu, xác nhận: bản đồ hiện, **số trong cluster hiện**, attribution ở góc dưới.
- [ ] Highlight pin đang chọn (halo cam) — hiện mới chỉ có PeekCard báo hiệu.
- [ ] Icon pin bát mì bằng sprite tự nạp (`map.addImage`) thay pin tròn.
- [ ] Đo FPS khi kéo/zoom với ~1.000 pin trên cả hai nhà cung cấp — số liệu đẹp để đưa vào CV.

## Phụ lục A — Còn nhà cung cấp nào khác? (khảo sát 26/07/2026)

Trước hết phải tách hai tầng, vì gộp lại là chỗ mọi người nhầm và trả tiền oan:

**Tầng 1 — thư viện vẽ bản đồ**: MapLibre GL JS, Leaflet, OpenLayers, deck.gl.
Tất cả đều **miễn phí vĩnh viễn, mã nguồn mở**. Riêng Mapbox GL JS v2+ là ngoại
lệ (độc quyền, xem phần 2). Tầng này gần như không bao giờ là chỗ tốn tiền.

**Tầng 2 — nguồn tile/dữ liệu**: đây mới là chỗ tính tiền. Với MapLibre, đổi nhà
cung cấp = đổi một URL style, không phải viết lại code. Đó chính là lý do FoodMap
để `NEXT_PUBLIC_MAP_STYLE` ở ngoài.

### Nhóm 1 — không cần key, không hạn mức

| Nhà cung cấp | Hạn mức | Ràng buộc |
|---|---|---|
| **OpenFreeMap** (đang dùng) | không giới hạn view/request, không key | thương mại OK; **không SLA**, sống bằng tài trợ |
| **Protomaps + PMTiles** | tự host: 1 file `.pmtiles` trên S3/R2, tile phục vụ bằng HTTP range request | gần như 0đ, toàn quyền; API hosted của họ free cho **phi thương mại** |
| `tile.openstreetmap.org` | "miễn phí" theo fair-use | **KHÔNG được dùng cho app thật**; chỉ để thử nhanh |

### Nhóm 2 — có free tier, phải đăng ký

| Nhà cung cấp | Free tier/tháng | Ghi chú |
|---|---|---|
| **MapTiler** | 5.000 map session + 100.000 API request | không cần thẻ; có logo MapTiler trên bản đồ |
| **Esri ArcGIS Location Platform** | **2.000.000 tile** + 20k geocode + 20k route | hào phóng nhất nhóm; hệ sinh thái nặng |
| **Stadia Maps** | 200.000 credit (1 credit = 1 tile) | **chỉ phi thương mại** — portfolio thì được |
| **Geoapify** | 3.000 credit/ngày (1 tile = 0,25 credit) | mạnh cả geocoding |
| **LocationIQ** | 5.000 request/ngày | thiên về geocoding |
| **HERE** | 250.000 transaction | |
| **Thunderforest / Jawg** | free cho dev, style đẹp | thương mại phải trả phí |
| **Mapbox** | 50.000 map load (+100k geocoding, +100k directions) | token public, phải restrict domain |
| **Google Maps Platform** | từ 01/03/2025 bỏ credit 200$/tháng, đổi sang **10.000 call/SKU** (Essentials; riêng Map Tiles 100.000) | phải bật billing account; khoá chặt vào SDK riêng |

### Nhóm 3 — nhà cung cấp Việt Nam (đáng cân nhắc cho FoodMap)

| Nhà cung cấp | Free tier | Vì sao đáng quan tâm |
|---|---|---|
| **Goong** | credit 100$ khi đăng ký ≈ 30.000 request/tháng, 5 req/s, không cần thẻ | API/SDK thiết kế tương thích kiểu Mapbox; **địa chỉ + POI Việt Nam và autocomplete tiếng Việt tốt hơn OSM rõ rệt** |
| **TrackAsia** | 3.000 request dùng thử, sau đó 10–17 đ/query | SDK web/React/Flutter, gốc MapLibre |
| **VietMap** | dùng thử 2 tháng: tile 1.000 trans/ngày, geocoding/routing 500/ngày | dữ liệu bản đồ VN, có routing riêng |

### Kết luận áp dụng cho FoodMap

Nền bản đồ giữ **OpenFreeMap** (0đ, không key). Dự phòng khi họ chậm/chết:
**MapTiler** (không cần thẻ) hoặc **Stadia** (portfolio = phi thương mại nên hợp
lệ) — đổi bằng `NEXT_PUBLIC_MAP_STYLE`, không đụng code. Muốn demo "bất tử" và
độc lập hoàn toàn thì cắt vùng TP.HCM ra file `.pmtiles` (Protomaps) đẩy lên
Cloudflare R2.

Chỗ OSM thua thật sự **không phải** ở nền bản đồ mà ở **tìm địa chỉ tiếng Việt**.
Hiện FoodMap tìm quán trong DB của chính mình (pg_trgm + `vn_unaccent`) nên chưa
đụng tới. Khi nào làm autocomplete địa chỉ lúc ghim quán ("số 12 Nguyễn Huệ,
P.Bến Nghé"), hãy quay lại **Goong** — 30.000 request/tháng miễn phí là quá đủ
cho demo, và đó cũng là câu trả lời tốt khi phỏng vấn hỏi "sao không dùng Google".

## Nguồn

- [mapbox/mapbox-gl-js — README + điều khoản giấy phép](https://github.com/mapbox/mapbox-gl-js)
- [Mapbox GL JS pricing — tính theo map load, session 12 giờ](https://docs.mapbox.com/mapbox-gl-js/guides/pricing/)
- [Mapbox pricing — 50.000 map load/tháng miễn phí, bậc giá tiếp theo](https://www.mapbox.com/pricing)
- [maplibre/maplibre-gl-js — v5.24.0, BSD-3, nhánh tách từ mapbox-gl-js v1.13](https://github.com/maplibre/maplibre-gl-js)
- [react-map-gl — upgrade guide: entry point `react-map-gl/maplibre` và `react-map-gl/mapbox`](https://visgl.github.io/react-map-gl/docs/upgrade-guide)
- [OpenFreeMap — quick start, các style URL, không cần API key](https://openfreemap.org/quick_start/)
- [OpenFreeMap — cam kết miễn phí/không giới hạn, không SLA, tự host được](https://openfreemap.org/)
- [MapTiler Cloud — bảng giá & free tier](https://www.maptiler.com/cloud/pricing/)
- [Stadia Maps — bảng giá, free tier chỉ phi thương mại](https://stadiamaps.com/pricing/)
- [Esri ArcGIS Location Platform — bảng giá, 2M tile miễn phí](https://location.arcgis.com/pricing/)
- [Protomaps — bản đồ tự host bằng một file PMTiles](https://protomaps.com/)
- [Google Maps Platform — thay credit 200$ bằng free call theo SKU (từ 01/03/2025)](https://mapsplatform.google.com/resources/blog/start-building-today-with-up-to-10-000-monthly-free-calls-per-product/)
- [Goong — bảng giá, credit 100$ khi đăng ký](https://goong.io/pricing/)
- [TrackAsia — API bản đồ Việt Nam](https://track-asia.com/en)
- [VietMap — sản phẩm & giá](https://maps.vietmap.vn/)
