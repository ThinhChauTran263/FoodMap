'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { fetchFeed } from '@/lib/api';
import type { FeedItem } from '@/lib/types';
import { useMapStore } from '@/stores/mapStore';

// Bảng tin — "không phải feed vô tận, chỉ hoạt động quanh khu vực bạn chọn"
// (design kit mục 06): quán mới, review mới, câu hỏi xác minh cộng đồng.
const REASON_LABELS: Record<string, string> = {
  dong_cua_han: 'có thể đã nghỉ bán',
  sai_vi_tri: 'có thể sai vị trí',
  sai_gio_mo_cua: 'có thể sai giờ mở cửa',
  gia_thay_doi: 'giá có thể đã thay đổi',
  noi_dung_khong_phu_hop: 'nội dung bị báo cáo',
};

const DEFAULT_CENTER: [number, number] = [106.698, 10.772]; // Bến Thành

export default function FeedPage() {
  const mapCenter = useMapStore((s) => s.center);
  const center = mapCenter ?? DEFAULT_CENTER;

  const { data, isLoading, isError } = useQuery({
    queryKey: ['feed', center.map((n) => n.toFixed(3)).join(',')],
    queryFn: () => fetchFeed(center),
  });

  return (
    <main className="mx-auto min-h-dvh max-w-2xl bg-cream px-4 pb-16 pt-4">
      <div className="flex items-center justify-between">
        <Link href="/" className="text-sm font-medium text-ink-500">
          ‹ Bản đồ
        </Link>
        <h1 className="text-lg font-extrabold text-ink-900">Bảng tin quanh đây</h1>
      </div>
      <p className="mt-1 text-xs text-ink-300">
        Hoạt động cộng đồng trong bán kính 5km quanh vị trí bản đồ của bạn
      </p>

      {isLoading && <p className="mt-6 text-sm text-ink-300">Đang tải…</p>}
      {isError && (
        <p className="mt-6 text-sm text-down">
          Không gọi được backend — bật Go API rồi tải lại nhé.
        </p>
      )}

      {data?.items.length === 0 && (
        <div className="mt-8 rounded-card border border-line bg-surface p-5 text-center">
          <div className="mb-1 text-2xl">📰</div>
          <p className="font-bold text-ink-900">Khu này còn yên ắng</p>
          <p className="mt-1 text-sm text-ink-500">
            Ghim quán đầu tiên hoặc viết review để khởi động cộng đồng!
          </p>
        </div>
      )}

      <div className="mt-3 flex flex-col gap-2.5">
        {(data?.items ?? []).map((it, i) => (
          <FeedCard key={`${it.type}-${it.quan_id}-${i}`} item={it} />
        ))}
      </div>
    </main>
  );
}

function FeedCard({ item }: { item: FeedItem }) {
  const time = new Date(item.at).toLocaleDateString('vi-VN');
  const dist =
    item.distance_m < 1000
      ? `${item.distance_m}m`
      : `${(item.distance_m / 1000).toFixed(1)}km`;

  return (
    <Link
      href={`/quan/${item.quan_id}`}
      className={
        'rounded-card border p-3.5 ' +
        (item.type === 'flagged'
          ? 'border-[#F1D9A7] bg-[#FFF8E8]'
          : 'border-line bg-surface')
      }
    >
      {item.type === 'new_restaurant' && (
        <>
          <p className="text-sm text-ink-500">
            <b className="text-ink-900">@{item.username ?? 'ai đó'}</b> vừa ghim quán mới
          </p>
          <p className="mt-0.5 font-bold text-brand-700">
            📍 {item.quan_name}
          </p>
        </>
      )}

      {item.type === 'new_review' && (
        <>
          <p className="text-sm text-ink-500">
            <b className="text-ink-900">@{item.username ?? 'ai đó'}</b> review{' '}
            <b className="text-ink-900">{item.quan_name}</b>
          </p>
          {item.excerpt && (
            <p className="mt-1 text-[15px] leading-relaxed text-ink-900">
              &quot;{item.excerpt}
              {item.excerpt.length >= 120 ? '…' : ''}&quot;
            </p>
          )}
        </>
      )}

      {item.type === 'flagged' && (
        <>
          <p className="text-sm font-medium text-[#8F5A00]">
            ⚠ Cộng đồng báo: <b>{item.quan_name}</b>{' '}
            {REASON_LABELS[item.reason ?? ''] ?? 'cần xác minh'}
            {item.count != null && ` — ${item.count} báo cáo`}
          </p>
          <p className="mt-1 text-xs text-ink-500">
            Bạn ở gần? Ghé xem rồi xác nhận giúp trong trang quán →
          </p>
        </>
      )}

      <p className="mt-1.5 text-xs text-ink-300">
        {time} · cách {dist}
      </p>
    </Link>
  );
}
