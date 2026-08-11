'use client';

import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';

import { fetchQuanInBbox } from '@/lib/api';
import { MOCK_QUAN } from '@/lib/mock';
import type { Filters, QuanFC } from '@/lib/types';
import { useMapStore } from '@/stores/mapStore';

// Fetch quán theo khung nhìn hiện tại (bbox từ store) + filter trên URL.
// Filter sống ở URL searchParams (?mo=1&loai=nhau&gia=50000) → share link
// giữ nguyên bộ lọc, back/forward hoạt động (docs/02 mục 5).
export function useQuanInView() {
  const bbox = useMapStore((s) => s.bbox);
  const sp = useSearchParams();

  const filters: Filters = {
    openNow: sp.get('mo') === '1',
    categories: sp.get('loai') ?? '',
    priceMax: sp.get('gia') ?? '',
  };

  // Key làm tròn 3 chữ số (~110m) — kéo nhẹ map vẫn ăn cache
  const bboxKey = bbox ? bbox.map((n) => n.toFixed(3)).join(',') : 'none';

  const query = useQuery<QuanFC>({
    queryKey: ['quan', bboxKey, filters.openNow, filters.categories, filters.priceMax],
    enabled: bbox !== null,
    placeholderData: (prev) => prev, // giữ pin cũ trong lúc fetch vùng mới — không nháy
    queryFn: async () => {
      try {
        return await fetchQuanInBbox(bbox as NonNullable<typeof bbox>, filters);
      } catch {
        // Backend chưa bật → dùng dữ liệu mẫu để vẫn dev được UI
        return { ...MOCK_QUAN, meta: { ...(MOCK_QUAN.meta ?? { count: 7, truncated: false }), mock: true } };
      }
    },
  });

  return {
    data: query.data,
    isMock: query.data?.meta?.mock === true,
    isLoading: query.isLoading,
  };
}
