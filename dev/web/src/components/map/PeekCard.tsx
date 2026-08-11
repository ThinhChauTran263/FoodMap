'use client';

import { useMapStore } from '@/stores/mapStore';
import VoteButtons from './VoteButtons';

// Peek card (chạm pin) — trả lời 3 câu trong 1 giây: món gì · ngon không (%)
// · bao xa. Nổi phía trên vùng peek của bottom sheet.
export default function PeekCard() {
  const selected = useMapStore((s) => s.selected);
  const select = useMapStore((s) => s.select);

  if (!selected) return null;
  const p = selected.properties;
  const [lng, lat] = selected.geometry.coordinates;

  return (
    <div className="absolute inset-x-3 bottom-[132px] z-30 rounded-card bg-surface p-4 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-bold text-ink-900">{p.name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-500">
            {p.percent_khen === null && (
              <span className="rounded-full bg-leaf-50 px-2 py-0.5 text-xs font-medium text-leaf-600">
                Mới
              </span>
            )}
            <span>{p.vote_count} lượt vote</span>
            {p.price_min !== null && (
              <>
                <span>·</span>
                <span>
                  {fmtPrice(p.price_min)}
                  {p.price_max !== null && p.price_max !== p.price_min
                    ? `–${fmtPrice(p.price_max)}`
                    : ''}
                </span>
              </>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span
              className={
                'rounded-full px-2 py-0.5 text-xs font-medium ' +
                (p.is_open
                  ? 'bg-leaf-50 text-leaf-600'
                  : 'bg-[#F1EBE4] text-closed')
              }
            >
              {p.is_open ? '● Đang mở' : 'Đã đóng'}
            </span>
            {p.status === 'flagged' && (
              <span className="rounded-full bg-[#FFF4DE] px-2 py-0.5 text-xs font-medium text-[#8F5A00]">
                ⚠ Cộng đồng báo có thể đã nghỉ bán
              </span>
            )}
            {p.category_slugs.slice(0, 3).map((s) => (
              <span
                key={s}
                className="rounded-full border border-line px-2 py-0.5 text-xs text-ink-500"
              >
                {s}
              </span>
            ))}
          </div>
        </div>

        <button
          onClick={() => select(null)}
          aria-label="Đóng"
          className="grid size-8 shrink-0 place-items-center rounded-full text-ink-300 hover:bg-cream"
        >
          ✕
        </button>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 rounded-full bg-brand-600 px-4 py-2.5 text-center text-sm font-bold text-white shadow-fab"
        >
          Chỉ đường
        </a>
        {/* Vote thật — chưa login thì hành động được giữ lại và replay sau */}
        <VoteButtons
          key={p.id}
          quanId={p.id}
          initialMyVote={null}
          initialPercent={p.percent_khen}
          initialCount={p.vote_count}
        />
      </div>
    </div>
  );
}

function fmtPrice(n: number): string {
  return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
}
