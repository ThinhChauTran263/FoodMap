'use client';

// Error boundary toàn app — "dialog nguy hiểm" phiên bản thân thiện:
// nói rõ chuyện gì xảy ra, cho một đường thoát, không đổ lỗi người dùng.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="grid min-h-dvh place-items-center bg-cream p-6">
      <div className="w-full max-w-sm rounded-card bg-surface p-6 text-center shadow-card">
        <div className="mb-2 text-4xl">🫠</div>
        <h1 className="text-lg font-extrabold text-ink-900">
          Có gì đó vừa xịt lửa
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
          Lỗi không mong muốn phía giao diện. Thử lại — nếu vẫn lỗi, chụp màn
          hình console (F12) gửi cho dev nhé.
        </p>
        {error.digest && (
          <p className="mt-2 text-xs text-ink-300">Mã lỗi: {error.digest}</p>
        )}
        <button
          onClick={reset}
          className="mt-4 w-full rounded-full bg-brand-600 py-3 text-sm font-bold text-white shadow-fab"
        >
          Thử lại
        </button>
        <a href="/" className="mt-2 block text-sm text-ink-500">
          ‹ Về bản đồ
        </a>
      </div>
    </main>
  );
}
