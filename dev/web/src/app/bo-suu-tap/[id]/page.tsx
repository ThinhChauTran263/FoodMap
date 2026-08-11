import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import type { PublicCollection } from '@/lib/api';

// Trang bộ sưu tập CÔNG KHAI — share như playlist (design kit "Đã lưu").
// Server Component: SEO + OG khi share link về "food tour" của người dùng.
const INTERNAL =
  process.env.API_INTERNAL_BASE ?? 'http://localhost:8484/api/v1';

async function getCollection(id: string): Promise<PublicCollection | null> {
  try {
    const res = await fetch(`${INTERNAL}/collections/${id}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as PublicCollection;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const col = await getCollection(id);
  if (!col) return { title: 'FoodMap' };
  return {
    title: `${col.name} — bộ sưu tập của @${col.owner} | FoodMap`,
    description: `${col.items.length} quán do @${col.owner} tuyển chọn trên FoodMap`,
  };
}

export default async function PublicCollectionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const col = await getCollection(id);
  if (!col) notFound();

  return (
    <main className="mx-auto min-h-dvh max-w-2xl bg-cream px-4 pb-16 pt-4">
      <Link href="/" className="text-sm font-medium text-ink-500">
        ‹ FoodMap
      </Link>

      <h1 className="mt-3 text-2xl font-extrabold text-ink-900">{col.name}</h1>
      <p className="mt-1 text-sm text-ink-500">
        Bộ sưu tập của <b className="text-ink-900">@{col.owner}</b> ·{' '}
        {col.items.length} quán
      </p>

      <div className="mt-4 flex flex-col gap-2">
        {col.items.map((it) => (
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
              {it.address ?? '—'}
              {it.price_min !== null && (
                <>
                  {' · '}
                  {fmtPrice(it.price_min)}
                  {it.price_max !== null && it.price_max !== it.price_min
                    ? `–${fmtPrice(it.price_max)}`
                    : ''}
                </>
              )}
              {' · '}
              <span className={it.is_open ? 'font-medium text-leaf-600' : 'text-closed'}>
                {it.is_open ? 'Đang mở' : 'Đã đóng'}
              </span>
            </p>
          </Link>
        ))}
      </div>

      {col.items.length === 0 && (
        <p className="mt-8 text-center text-sm text-ink-300">
          Bộ sưu tập này chưa có quán nào.
        </p>
      )}

      <div className="mt-8 rounded-card bg-brand-50 p-4 text-center">
        <p className="text-sm font-bold text-brand-700">
          Thích danh sách này? Mở FoodMap để xem trên bản đồ và tự ghim quán
          ruột của bạn →
        </p>
        <Link
          href="/"
          className="mt-2.5 inline-block rounded-full bg-brand-600 px-5 py-2.5 text-sm font-bold text-white shadow-fab"
        >
          Mở bản đồ
        </Link>
      </div>
    </main>
  );
}

function fmtPrice(n: number): string {
  return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
}
