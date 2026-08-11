// ============================================================================
// Bindings MapLibre GL JS (BSD-3, mã nguồn mở) + tile OpenFreeMap.
// KHÔNG cần token, KHÔNG cần tài khoản, KHÔNG bị tính tiền theo map load.
// Lý do chọn & so sánh với Mapbox: docs/07-adr-map-provider.md
// ============================================================================
import 'maplibre-gl/dist/maplibre-gl.css'; // thiếu dòng này là control/popup vỡ layout

export {
  default as Map,
  Source,
  Layer,
  Marker,
  Popup,
  GeolocateControl,
  NavigationControl,
} from 'react-map-gl/maplibre';

export type { MapRef, MapLayerMouseEvent } from 'react-map-gl/maplibre';

export const MAP_PROVIDER: 'mapbox' | 'maplibre' = 'maplibre';

/** MapLibre không cần access token → không bao giờ hiện màn "thiếu token". */
export const MAP_NEEDS_TOKEN: boolean = false;

// OpenFreeMap "positron": nền xám nhạt, chữ nhỏ — hợp palette cream/cam của
// FoodMap và gần như trùng với mapbox/light-v11 trong design kit.
//
// Đổi style/nhà cung cấp chỉ bằng NEXT_PUBLIC_MAP_STYLE, KHÔNG sửa code
// (bảng so sánh đầy đủ: docs/07 phụ lục A):
//   https://tiles.openfreemap.org/styles/liberty | bright | dark   (không cần key)
//   https://api.maptiler.com/maps/streets-v2/style.json?key=KEY     (free 5k session/thg)
//   https://tiles.stadiamaps.com/styles/alidade_smooth.json         (free, phi thương mại)
//   file .pmtiles tự host trên R2/S3 (Protomaps)                    (gần như 0đ, không phụ thuộc ai)
const DEFAULT_STYLE = 'https://tiles.openfreemap.org/styles/positron';

export interface MapProviderProps {
  mapStyle: string;
  mapboxAccessToken?: string;
}

// Dùng "||" chứ KHÔNG dùng "??": docker-compose truyền biến rỗng ('') khi máy
// chưa đặt env — '' không phải nullish nên "??" sẽ nhận style rỗng → map trắng.
export const mapProviderProps: MapProviderProps = {
  mapStyle: process.env.NEXT_PUBLIC_MAP_STYLE || DEFAULT_STYLE,
};

// BẪY khi đổi nhà cung cấp: mỗi style chỉ phục vụ đúng bộ font của nó. Style
// OpenFreeMap có glyphs Noto Sans (Regular/Bold/Italic) — để trống thì
// style-spec mặc định "Open Sans Regular" → server trả 404 → CHỮ TRONG CLUSTER
// BIẾN MẤT (map vẫn chạy nên rất dễ tưởng là lỗi khác).
export const MAP_FONT: string[] = ['Noto Sans Bold'];

// Attribution OSM/OpenMapTiles do chính style khai báo → MapLibre tự hiện ở
// góc dưới. ĐỪNG ẩn control này: giấy phép ODbL bắt buộc ghi nguồn.
