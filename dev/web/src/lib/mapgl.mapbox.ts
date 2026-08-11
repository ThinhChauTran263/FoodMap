// ============================================================================
// Bindings Mapbox GL JS v3 (giấy phép độc quyền — Mapbox TOS).
// Cần NEXT_PUBLIC_MAPBOX_TOKEN; free 50.000 map load/tháng, vượt thì tính tiền.
// Bật bằng cách sửa src/lib/mapgl.ts → export * from './mapgl.mapbox';
// ============================================================================
import 'mapbox-gl/dist/mapbox-gl.css'; // thiếu dòng này là control/popup vỡ layout

export {
  default as Map,
  Source,
  Layer,
  Marker,
  Popup,
  GeolocateControl,
  NavigationControl,
} from 'react-map-gl/mapbox';

export type { MapRef, MapLayerMouseEvent } from 'react-map-gl/mapbox';

export const MAP_PROVIDER: 'mapbox' | 'maplibre' = 'mapbox';

/** Thiếu token thì Mapbox không vẽ được gì → MapView hiện màn hướng dẫn. */
export const MAP_NEEDS_TOKEN: boolean = true;

const DEFAULT_STYLE = 'mapbox://styles/mapbox/light-v11';

export interface MapProviderProps {
  mapStyle: string;
  mapboxAccessToken?: string;
}

// "||" chứ không "??" — biến rỗng từ docker-compose vẫn phải rơi về mặc định.
export const mapProviderProps: MapProviderProps = {
  mapStyle: process.env.NEXT_PUBLIC_MAP_STYLE || DEFAULT_STYLE,
  mapboxAccessToken: process.env.NEXT_PUBLIC_MAPBOX_TOKEN || undefined,
};

// Font phải nằm trong kho glyph của Mapbox (khác kho của OpenFreeMap).
export const MAP_FONT: string[] = ['Open Sans Bold', 'Arial Unicode MS Bold'];
