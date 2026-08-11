'use client';

import dynamic from 'next/dynamic';
import { Suspense } from 'react';

import OnboardingOverlay from './OnboardingOverlay';

// maplibre-gl/mapbox-gl cần window/WebGL → TẮT SSR. dynamic(ssr:false) chỉ hợp lệ
// TRONG Client Component — đó là lý do tồn tại của file "cửa khẩu" này
// (docs/02-nextjs-structure.md mục 1).
const MapView = dynamic(() => import('./MapView'), {
  ssr: false,
  loading: () => <MapSkeleton />,
});

function MapSkeleton() {
  return (
    <div className="grid h-dvh w-full animate-pulse place-items-center bg-cream">
      <span className="text-sm text-ink-300">Đang tải bản đồ…</span>
    </div>
  );
}

export default function MapShell() {
  return (
    <div className="relative h-dvh w-full overflow-hidden bg-cream">
      {/* Suspense: useSearchParams trong cây client cần boundary (Next 15+) */}
      <Suspense fallback={<MapSkeleton />}>
        <MapView />
      </Suspense>
      <OnboardingOverlay />
    </div>
  );
}
