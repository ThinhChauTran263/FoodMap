'use client';

import { useUIStore } from '@/stores/uiStore';

// Toast tối giản — dùng cho "+2 điểm Thổ địa", lỗi mạng, v.v.
export default function Toaster() {
  const toasts = useUIStore((s) => s.toasts);
  const dismiss = useUIStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-20 z-50 flex flex-col items-center gap-2">
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismiss(t.id)}
          className="pointer-events-auto max-w-[85%] rounded-full bg-ink-900/90 px-4 py-2 text-sm font-medium text-white shadow-card"
        >
          {t.msg}
        </button>
      ))}
    </div>
  );
}
