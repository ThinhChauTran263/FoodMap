'use client';

import { Layer, MAP_FONT, Source } from '@/lib/mapgl';

import type { QuanFC } from '@/lib/types';

export const PIN_LAYER_ID = 'pins';
export const CLUSTER_LAYER_ID = 'clusters';

// QUY TẮC HIỆU NĂNG SỐ 1 (docs/02 mục 4): KHÔNG render <Marker> hàng loạt.
// Toàn bộ pin đi qua 1 Source GeoJSON + Layer để Mapbox vẽ trên GPU —
// kéo/zoom không re-render React, 1.000 pin vẫn 60fps.
export default function PinsLayer({ data }: { data: QuanFC }) {
  return (
    <Source
      id="quan"
      type="geojson"
      data={data}
      cluster
      clusterMaxZoom={14}
      clusterRadius={50}
    >
      {/* Vòng tròn cluster — to dần theo số lượng */}
      <Layer
        id={CLUSTER_LAYER_ID}
        type="circle"
        filter={['has', 'point_count']}
        paint={{
          'circle-color': '#FF5A1F', // brand-500
          'circle-radius': ['step', ['get', 'point_count'], 16, 10, 20, 50, 26],
          'circle-stroke-width': 3,
          'circle-stroke-color': '#FFFFFF',
        }}
      />
      {/* Số đếm trong cluster */}
      <Layer
        id="cluster-count"
        type="symbol"
        filter={['has', 'point_count']}
        layout={{
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': MAP_FONT, // đổi theo nhà cung cấp — xem lib/mapgl
          'text-size': 13,
        }}
        paint={{ 'text-color': '#FFFFFF' }}
      />
      {/* Pin đơn lẻ: đang mở = cam brand-600, đóng cửa/flagged = xám closed
          (đúng bảng trạng thái pin trong docs/03 mục 4) */}
      <Layer
        id={PIN_LAYER_ID}
        type="circle"
        filter={['!', ['has', 'point_count']]}
        paint={{
          'circle-color': [
            'case',
            ['==', ['get', 'status'], 'flagged'],
            '#9C948A',
            ['get', 'is_open'],
            '#E04A12',
            '#9C948A',
          ],
          'circle-radius': 9,
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#FFFFFF',
        }}
      />
    </Source>
  );
}
