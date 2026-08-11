import MapShell from '@/components/map/MapShell';

// Server Component — KHÔNG có 'use client'. Toàn bộ phần đụng mapbox
// nằm sau "cửa khẩu" MapShell (xem docs/02-nextjs-structure.md mục 1).
export default function HomePage() {
  return (
    <main className="h-dvh w-full">
      <MapShell />
    </main>
  );
}
