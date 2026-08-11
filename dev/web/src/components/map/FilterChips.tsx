'use client';

import { useRouter, useSearchParams } from 'next/navigation';

// Chip active nền ĐEN — cố ý không dùng cam để nhường màu cho pin
// (quyết định trong design kit, mục Filter chips).
// Trạng thái filter sống trên URL → share link giữ nguyên bộ lọc.
const CHIPS = [
  { key: 'mo', value: '1', label: '🔥 Đang mở' },
  { key: 'loai', value: 'nhau', label: '🍻 Nhậu' },
  { key: 'loai', value: 'an-vat', label: '🥟 Ăn vặt' },
  { key: 'loai', value: 'an-khuya', label: '🌙 Ăn khuya' },
  { key: 'gia', value: '50000', label: '💸 ≤50k' },
] as const;

export default function FilterChips() {
  const router = useRouter();
  const sp = useSearchParams();

  const toggle = (key: string, value: string) => {
    const p = new URLSearchParams(sp.toString());
    if (p.get(key) === value) {
      p.delete(key);
    } else {
      p.set(key, value);
    }
    const qs = p.toString();
    router.replace(qs ? `/?${qs}` : '/', { scroll: false });
  };

  return (
    <div className="absolute inset-x-0 top-[4.25rem] z-20 flex gap-2 overflow-x-auto px-3 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {CHIPS.map((ch) => {
        const active = sp.get(ch.key) === ch.value;
        return (
          <button
            key={ch.label}
            onClick={() => toggle(ch.key, ch.value)}
            className={
              'shrink-0 whitespace-nowrap rounded-chip px-3.5 py-2 text-[13px] font-medium shadow-card transition-transform active:scale-95 ' +
              (active
                ? 'bg-ink-900 font-bold text-white'
                : 'border border-line bg-surface text-ink-900')
            }
          >
            {ch.label}
          </button>
        );
      })}
    </div>
  );
}
