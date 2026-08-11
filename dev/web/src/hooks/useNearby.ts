'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { fetchNearby } from '@/lib/api';
import type { NearbyResponse } from '@/lib/types';
import { useMapStore } from '@/stores/mapStore';

// Danh sách "X quán quanh bạn" cho bottom sheet — lấy theo TÂM BẢN ĐỒ
// (cập nhật khi moveend, đã debounce). Backend dùng query ST_DWithin đã test.
export function useNearby() {
  const center = useMapStore((s) => s.center);
  const [sort, setSort] = useState<'distance' | 'score'>('distance');

  const key = center
    ? `${center[0].toFixed(3)},${center[1].toFixed(3)}`
    : 'none';

  const query = useQuery<NearbyResponse>({
    queryKey: ['nearby', key, sort],
    enabled: center !== null,
    placeholderData: (prev) => prev,
    queryFn: () =>
      fetchNearby(center![1], center![0], sort), // fetchNearby(lat, lng, ...)
  });

  return {
    items: query.data?.items ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    sort,
    setSort,
  };
}
