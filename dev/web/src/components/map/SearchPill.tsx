'use client';

import Link from 'next/link';

// Search pill nổi trên map — không có header đặc, map là sân khấu chính.
// Dẫn sang trang tìm kiếm (tìm không dấu, index pg_trgm phía backend).
export default function SearchPill() {
  return (
    <Link
      href="/tim-kiem"
      className="absolute inset-x-3 top-4 z-20 mr-[4.2rem] flex items-center gap-2.5 rounded-full bg-surface px-4 py-3 text-sm text-ink-300 shadow-card"
    >
      <span aria-hidden>🔍</span>
      <span>Tìm &quot;bún bò&quot;, &quot;lẩu&quot;, &quot;ốc&quot;…</span>
    </Link>
  );
}
