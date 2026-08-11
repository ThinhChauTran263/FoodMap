'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { searchQuan } from '@/lib/api';
import { useMapStore } from '@/stores/mapStore';

// Trang tìm kiếm — backend tìm KHÔNG DẤU ("bun bo" khớp "Bún Bò Huế",
// index pg_trgm đã test). Có tâm bản đồ thì kèm khoảng cách.
export default function SearchPage() {
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const center = useMapStore((s) => s.center);

  // debounce 350ms
  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), 350);
    return () => clearTimeout(t);
  }, [input]);

  const { data, isFetching } = useQuery({
    queryKey: ['search', q],
    enabled: q.length >= 2,
    queryFn: () => searchQuan(q, center),
    placeholderData: (prev) => prev,
  });

  return (
    <main className="mx-auto min-h-dvh max-w-2xl bg-cream px-4 pb-16 pt-4">
      <div className="flex items-center gap-3">
        <Link href="/" className="text-sm font-medium text-ink-500">
          ‹
        </Link>
        <input
          type="search"
          autoFocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Tìm "bún bò", "lẩu", "ốc"… (không cần gõ dấu)'
          className="w-full rounded-full border border-line bg-surface px-4 py-3 text-[15px] text-ink-900 shadow-card placeholder:text-ink-300 focus:outline-none focus-visible:outline-2 focus-visible:outline-brand-500"
        />
      </div>

      {q.length >= 2 && (
        <p className="mt-3 text-xs text-ink-300">
          {isFetching ? 'Đang tìm…' : `${data?.items.length ?? 0} kết quả cho "${q}"`}
        </p>
      )}

      <div className="mt-2 flex flex-col gap-2">
        {(data?.items ?? []).map((it) => (
          <Link
            key={it.id}
            href={`/quan/${it.id}`}
            className="rounded-card border border-line bg-surface p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate font-bold text-ink-900">{it.name}</p>
              {it.percent_khen !== null ? (
                <span className="shrink-0 text-sm font-bold text-up">
                  ▲ {it.percent_khen}%
                </span>
              ) : (
                <span className="shrink-0 rounded-full bg-leaf-50 px-2 py-0.5 text-xs font-medium text-leaf-600">
                  Mới
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[13px] text-ink-500">
              {it.address ?? 'Chưa có địa chỉ'}
              {it.distance_m !== null && <> · cách {fmtDistance(it.distance_m)}</>}
              {' · '}
              <span className={it.is_open ? 'font-medium text-leaf-600' : 'text-closed'}>
                {it.is_open ? 'Đang mở' : 'Đã đóng'}
              </span>
            </p>
          </Link>
        ))}
      </div>

      {q.length >= 2 && !isFetching && (data?.items.length ?? 0) === 0 && (
        <div className="mt-8 text-center text-sm text-ink-300">
          Không thấy quán nào — có khi bạn vừa tìm ra một hidden gem chưa ai
          ghim. <Link href="/" className="font-bold text-brand-700">Ghim ngay →</Link>
        </div>
      )}
    </main>
  );
}

function fmtDistance(m: number): string {
  return m < 1000 ? `${m}m` : `${(m / 1000).toFixed(1)}km`;
}
