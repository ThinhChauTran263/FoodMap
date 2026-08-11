import Link from 'next/link';

// 404 — empty state có lời mời đóng góp, không phải ngõ cụt (nguyên tắc kit)
export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-cream p-6">
      <div className="w-full max-w-sm rounded-card bg-surface p-6 text-center shadow-card">
        <div className="mb-2 text-4xl">🗺️</div>
        <h1 className="text-lg font-extrabold text-ink-900">
          Không tìm thấy trang này
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
          Quán có thể đã bị ẩn sau kiểm duyệt, hoặc đường dẫn không đúng.
          Bản đồ vẫn đầy quán ngon đang chờ.
        </p>
        <Link
          href="/"
          className="mt-4 block w-full rounded-full bg-brand-600 py-3 text-sm font-bold text-white shadow-fab"
        >
          Về bản đồ
        </Link>
      </div>
    </main>
  );
}
