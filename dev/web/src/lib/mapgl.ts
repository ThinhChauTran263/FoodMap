// ============================================================================
// ĐỔI NHÀ CUNG CẤP BẢN ĐỒ Ở ĐÂY — sửa ĐÚNG 1 DÒNG cuối file.
//
//   './mapgl.maplibre'  MapLibre GL JS + OpenFreeMap  ← MẶC ĐỊNH
//                       BSD-3 · không token · không hoá đơn · clone về chạy được ngay
//   './mapgl.mapbox'    Mapbox GL JS v3
//                       Mapbox TOS · cần NEXT_PUBLIC_MAPBOX_TOKEN · free 50k map load/tháng
//
// So sánh đầy đủ + lý do quyết định: docs/07-adr-map-provider.md
//
// VÌ SAO PHẢI GOM VỀ 1 FILE: <Map>, <Source>, <Layer> nói chuyện với nhau qua
// React context của react-map-gl. Trộn 'react-map-gl/mapbox' ở file này với
// 'react-map-gl/maplibre' ở file kia trong cùng cây component = context khác
// nhau = pin không bao giờ hiện. Mọi component map PHẢI import từ '@/lib/mapgl'.
// ============================================================================
export * from './mapgl.mapbox';
