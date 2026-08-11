import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import DetailActions from '@/components/quan/DetailActions';
import type { QuanDetail, ReviewItem } from '@/lib/types';

// Trang chi tiết quán — SERVER COMPONENT: fetch thẳng từ Go trên server
// → SEO được từng quán (title/OG theo tên quán). Next 16: params là Promise.
const INTERNAL =
  process.env.API_INTERNAL_BASE ?? 'http://localhost:8484/api/v1';

async function getQuan(id: string): Promise<QuanDetail | null> {
  try {
    const res = await fetch(`${INTERNAL}/restaurants/${id}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as QuanDetail;
  } catch {
    return null;
  }
}

async function getReviews(id: string): Promise<ReviewItem[]> {
  try {
    const res = await fetch(`${INTERNAL}/restaurants/${id}/reviews?limit=20`, {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const body = (await res.json()) as { items: ReviewItem[] };
    return body.items;
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const data = await getQuan(id);
  if (!data) return { title: 'FoodMap' };
  const r = data.restaurant;
  const khen =
    r.percent_khen !== null ? `${r.percent_khen}% khen · ` : '';
  return {
    title: `${r.name} — FoodMap`,
    description: `${khen}${r.vote_count} lượt vote cộng đồng${r.address ? ` · ${r.address}` : ''}`,
    openGraph: {
      title: r.name,
      description: r.description ?? 'Khám phá trên FoodMap — bản đồ ẩm thực cộng đồng',
      images: data.photos[0] ? [data.photos[0].url] : undefined,
    },
  };
}

const DAY_NAMES = ['', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const REASON_LABELS: Record<string, string> = {
  het_ban: 'Hết bán',
  dat_hon_niem_yet: 'Đắt hơn niêm yết',
  khong_ngon: 'Không ngon',
  chat_luong_tut: 'Chất lượng tụt',
};

export default async function QuanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await getQuan(id);
  if (!data) notFound();

  const r = data.restaurant;
  const reviews = await getReviews(id);

  return (
    <main className="mx-auto min-h-dvh max-w-2xl bg-cream px-4 pb-16 pt-4">
      <Link href="/" className="text-sm font-medium text-ink-500">
        ‹ Bản đồ
      </Link>

      {/* Ảnh cộng đồng */}
      {data.photos.length > 0 && (
        <div className="mt-3 flex gap-2 overflow-x-auto [scrollbar-width:none]">
          {data.photos.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={p.id}
              src={p.url}
              alt={r.name}
              className="h-44 w-64 shrink-0 rounded-card object-cover"
            />
          ))}
        </div>
      )}

      <h1 className="mt-4 text-2xl font-extrabold text-ink-900">{r.name}</h1>

      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-ink-500">
        <span
          className={
            'rounded-full px-2 py-0.5 text-xs font-medium ' +
            (r.is_open ? 'bg-leaf-50 text-leaf-600' : 'bg-[#F1EBE4] text-closed')
          }
        >
          {r.is_open ? '● Đang mở' : 'Đã đóng'}
        </span>
        {r.status === 'flagged' && (
          <span className="rounded-full bg-[#FFF4DE] px-2 py-0.5 text-xs font-medium text-[#8F5A00]">
            ⚠ Cộng đồng báo có thể đã nghỉ bán
          </span>
        )}
        {r.price_min !== null && (
          <span>
            {fmtPrice(r.price_min)}
            {r.price_max !== null && r.price_max !== r.price_min
              ? `–${fmtPrice(r.price_max)}`
              : ''}
            /người
          </span>
        )}
        {r.category_slugs.map((s) => (
          <span key={s} className="rounded-full border border-line px-2 py-0.5 text-xs">
            {s}
          </span>
        ))}
      </div>

      {r.address && <p className="mt-2 text-sm text-ink-500">📍 {r.address}</p>}
      {r.description && (
        <p className="mt-2 text-[15px] leading-relaxed text-ink-900">{r.description}</p>
      )}

      {/* Vote + Lưu + Chỉ đường + Báo cáo — client island */}
      <DetailActions
        quanId={r.id}
        lat={r.lat}
        lng={r.lng}
        myVote={r.my_vote}
        percentKhen={r.percent_khen}
        voteCount={r.vote_count}
      />

      {/* Lý do downvote — biến tiêu cực thành thông tin hữu ích */}
      {data.downvote_reasons.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {data.downvote_reasons.map((d) => (
            <span
              key={d.reason}
              className="rounded-full bg-[#FDECEF] px-2.5 py-1 text-xs font-medium text-down"
            >
              {REASON_LABELS[d.reason] ?? d.reason} ×{d.count}
            </span>
          ))}
        </div>
      )}

      {/* Giờ mở cửa */}
      {data.opening_hours.length > 0 && (
        <section className="mt-6 rounded-card border border-line bg-surface p-4">
          <h2 className="text-sm font-bold text-ink-900">Giờ mở cửa</h2>
          <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-sm text-ink-500">
            {data.opening_hours.map((h, i) => (
              <div key={i} className="flex justify-between">
                <span>{DAY_NAMES[h.day_of_week]}</span>
                <span className="tabular-nums">
                  {h.open}–{h.close}
                  {h.close <= h.open ? ' (+1)' : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Cộng đồng nói gì */}
      <section className="mt-6">
        <h2 className="text-base font-bold text-ink-900">
          Cộng đồng nói gì ({r.review_count})
        </h2>
        {reviews.length === 0 && (
          <p className="mt-2 text-sm text-ink-300">
            Chưa có review — ghé rồi thì kể cho cộng đồng nghe nhé.
          </p>
        )}
        {reviews.map((rv) => (
          <div key={rv.id} className="mt-3 rounded-card border border-line bg-surface p-3.5">
            <div className="flex items-center gap-2">
              <div className="grid size-8 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">
                {(rv.user.display_name ?? rv.user.username).charAt(0).toUpperCase()}
              </div>
              <div>
                <p className="text-sm font-bold text-ink-900">
                  {rv.user.display_name ?? rv.user.username}
                </p>
                <p className="text-xs text-ink-300">
                  {new Date(rv.created_at).toLocaleDateString('vi-VN')}
                  {rv.price_paid !== null && ` · đã trả ${fmtPrice(rv.price_paid)}`}
                </p>
              </div>
            </div>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-900">{rv.content}</p>
          </div>
        ))}
      </section>
    </main>
  );
}

function fmtPrice(n: number): string {
  return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
}
