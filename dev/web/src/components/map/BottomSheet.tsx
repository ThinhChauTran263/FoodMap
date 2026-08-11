'use client';

import { useRef, useState } from 'react';

import { useNearby } from '@/hooks/useNearby';
import type { NearbyItem } from '@/lib/types';
import { useUIStore } from '@/stores/uiStore';
import VoteButtons from './VoteButtons';

// Bottom sheet 3 mức PEEK → HALF → FULL (spec màn Home trong design kit),
// kéo bằng pointer events — tự viết ~80 dòng thay vì thêm thư viện,
// bớt một dependency chưa kiểm chứng được.
type Snap = 'peek' | 'half' | 'full';

// translateY tính theo % chiều cao sheet (sheet cao 92dvh)
const SNAP_PCT: Record<Snap, number> = { peek: 0.86, half: 0.45, full: 0 };

const CATEGORY_EMOJI: Record<string, string> = {
  'bun-pho-mi': '🍜',
  com: '🍚',
  lau: '🍲',
  'nuong-bbq': '🍢',
  'an-vat': '🥟',
  'banh-mi-xoi': '🥖',
  'hai-san': '🦐',
  chay: '🥗',
  'ca-phe': '🧋',
  'trang-mieng': '🍧',
  nhau: '🍻',
  'an-khuya': '🌙',
};

interface Props {
  onFocusQuan: (item: NearbyItem) => void;
}

export default function BottomSheet({ onFocusQuan }: Props) {
  const { items, isLoading, sort, setSort } = useNearby();
  const setPinDropStep = useUIStore((s) => s.setPinDropStep);

  const [snap, setSnap] = useState<Snap>('peek');
  const [dragPct, setDragPct] = useState<number | null>(null);
  const dragStart = useRef<{ y: number; pct: number } | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const pct = dragPct ?? SNAP_PCT[snap];

  const onPointerDown = (e: React.PointerEvent) => {
    dragStart.current = { y: e.clientY, pct };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragStart.current) return;
    const h = sheetRef.current?.offsetHeight ?? 1;
    const next = dragStart.current.pct + (e.clientY - dragStart.current.y) / h;
    setDragPct(Math.min(0.9, Math.max(0, next)));
  };
  const onPointerUp = () => {
    if (dragPct !== null) {
      // snap về mức gần nhất
      const nearest = (Object.entries(SNAP_PCT) as [Snap, number][]).reduce(
        (a, b) => (Math.abs(b[1] - dragPct) < Math.abs(a[1] - dragPct) ? b : a),
      )[0];
      setSnap(nearest);
    }
    setDragPct(null);
    dragStart.current = null;
  };

  return (
    <div
      ref={sheetRef}
      className={
        'absolute inset-x-0 bottom-0 z-30 h-[92dvh] rounded-t-sheet bg-surface shadow-[0_-8px_30px_rgba(34,26,21,0.16)] ' +
        (dragPct === null ? 'transition-transform duration-300' : '')
      }
      style={{ transform: `translateY(${pct * 100}%)` }}
    >
      {/* vùng kéo */}
      <div
        className="cursor-grab touch-none px-4 pb-2 pt-2.5"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-line" />
        <div className="flex items-center justify-between">
          <span className="text-[15px] font-bold text-ink-900">
            {isLoading ? 'Đang tìm quán quanh bạn…' : `${items.length} quán quanh đây · 2 km`}
          </span>
          <button
            onClick={() => setSort(sort === 'distance' ? 'score' : 'distance')}
            className="rounded-full border border-line px-3 py-1.5 text-xs font-medium text-ink-500"
          >
            ⇅ {sort === 'distance' ? 'Gần nhất' : 'Điểm cao'}
          </button>
        </div>
      </div>

      {/* danh sách */}
      <div className="h-full overflow-y-auto px-3 pb-40 pt-1">
        {!isLoading && items.length === 0 && (
          <div className="mt-6 rounded-card border border-line bg-cream p-5 text-center">
            <div className="mb-1 text-2xl">📍</div>
            <p className="font-bold text-ink-900">Khu này chưa có quán nào</p>
            <p className="mt-1 text-sm text-ink-500">
              Bạn đang đứng trên mỏ vàng chưa ai khai phá — làm người đầu tiên
              ghim một hidden gem!
            </p>
            <button
              onClick={() => setPinDropStep(1)}
              className="mt-3 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-bold text-white shadow-fab"
            >
              + Ghim quán đầu tiên
            </button>
          </div>
        )}

        {items.map((it) => (
          <QuanRow key={it.id} item={it} onFocus={() => onFocusQuan(it)} />
        ))}
      </div>
    </div>
  );
}

function QuanRow({ item, onFocus }: { item: NearbyItem; onFocus: () => void }) {
  const emoji = CATEGORY_EMOJI[item.category_slugs[0] ?? ''] ?? '🍴';
  return (
    <div className="mb-2 flex items-center gap-3 rounded-card border border-line p-2.5">
      <button
        onClick={onFocus}
        className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-chip bg-gradient-to-br from-secondary-400 to-brand-500 text-3xl"
      >
        {item.cover_photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.cover_photo_url}
            alt=""
            className="size-full object-cover"
          />
        ) : (
          emoji
        )}
      </button>

      <button onClick={onFocus} className="min-w-0 flex-1 text-left">
        <p className="truncate font-bold text-ink-900">{item.name}</p>
        <p className="mt-0.5 truncate text-[13px] text-ink-500">
          {fmtDistance(item.distance_m)}
          {item.price_min !== null && <> · {fmtPrice(item.price_min)}–{fmtPrice(item.price_max ?? item.price_min)}</>}
          {' · '}
          <span className={item.is_open ? 'font-medium text-leaf-600' : 'text-closed'}>
            {item.is_open ? 'Đang mở' : 'Đã đóng'}
          </span>
        </p>
      </button>

      {/* Vote ngay trên card — không bắt vào trang chi tiết (UX kit #1) */}
      <VoteButtons
        key={item.id + String(item.my_vote)}
        quanId={item.id}
        initialMyVote={item.my_vote}
        initialPercent={item.percent_khen}
        initialCount={item.vote_count}
        compact
      />
    </div>
  );
}

function fmtDistance(m: number): string {
  return m < 1000 ? `${m}m` : `${(m / 1000).toFixed(1)}km`;
}
function fmtPrice(n: number): string {
  return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
}
