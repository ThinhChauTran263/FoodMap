'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import CollectionsManager from '@/components/quan/CollectionsManager';
import { deactivateMe, fetchSaved, updateMe } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { useUIStore } from '@/stores/uiStore';

// Hồ sơ cá nhân — xoay quanh ĐIỂM THỔ ĐỊA (design kit: cấp bậc mở khóa
// quyền lực thật, không chỉ huy hiệu trang trí).
const LEVELS = [
  { min: 400, name: 'Thổ địa · Cấp 3' },
  { min: 250, name: 'Thổ địa · Cấp 2' },
  { min: 100, name: 'Thổ địa · Cấp 1' },
  { min: 0, name: 'Thành viên' },
];

export default function ProfilePage() {
  const user = useAuthStore((s) => s.user);
  const openLogin = useUIStore((s) => s.openLogin);
  const router = useRouter();

  const { data: saved } = useQuery({
    queryKey: ['saved'],
    enabled: !!user,
    queryFn: fetchSaved,
  });

  if (!user) {
    return (
      <main className="grid min-h-dvh place-items-center bg-cream p-6">
        <div className="w-full max-w-sm rounded-card bg-surface p-6 text-center shadow-card">
          <div className="mb-2 text-3xl">👤</div>
          <h1 className="font-bold text-ink-900">Bạn chưa đăng nhập</h1>
          <p className="mt-1 text-sm text-ink-500">
            Đăng nhập để giữ điểm Thổ địa và danh sách quán đã lưu.
          </p>
          <button
            onClick={openLogin}
            className="mt-4 w-full rounded-full bg-brand-600 py-2.5 text-sm font-bold text-white shadow-fab"
          >
            Đăng nhập / Tạo tài khoản
          </button>
          <Link href="/" className="mt-3 block text-sm text-ink-500">
            ‹ Về bản đồ
          </Link>
        </div>
      </main>
    );
  }

  const level = LEVELS.find((l) => user.points >= l.min) ?? LEVELS[3];
  const next = [...LEVELS].reverse().find((l) => l.min > user.points);

  return (
    <main className="mx-auto min-h-dvh max-w-2xl bg-cream px-4 pb-16 pt-4">
      <Link href="/" className="text-sm font-medium text-ink-500">
        ‹ Bản đồ
      </Link>

      <div className="mt-4 flex items-center gap-4">
        <div className="grid size-16 place-items-center rounded-full bg-gradient-to-br from-secondary-400 to-brand-500 text-2xl font-extrabold text-white">
          {(user.display_name ?? user.username).charAt(0).toUpperCase()}
        </div>
        <div>
          <h1 className="text-xl font-extrabold text-ink-900">
            {user.display_name ?? user.username}
          </h1>
          <p className="text-sm text-ink-500">@{user.username}</p>
        </div>
      </div>

      {/* Điểm Thổ địa */}
      <div className="mt-5 rounded-card border border-line bg-surface p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-sm font-bold text-ink-900">{level.name}</span>
          <span className="text-2xl font-extrabold text-brand-600 tabular-nums">
            {user.points}
            <span className="ml-1 text-xs font-medium text-ink-300">điểm</span>
          </span>
        </div>
        {next && (
          <>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-brand-50">
              <div
                className="h-full rounded-full bg-brand-500"
                style={{ width: `${Math.min(100, (user.points / next.min) * 100)}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-ink-500">
              Còn {next.min - user.points} điểm nữa lên {next.name} — ghim quán
              (+10), đóng góp (+5), vote (+2)
            </p>
          </>
        )}
      </div>

      {/* Đã lưu */}
      <section className="mt-6">
        <h2 className="text-base font-bold text-ink-900">
          Đã lưu ({saved?.items.length ?? 0})
        </h2>
        {(saved?.items ?? []).map((it) => (
          <Link
            key={it.id}
            href={`/quan/${it.id}`}
            className="mt-2 block rounded-card border border-line bg-surface p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate font-bold text-ink-900">{it.name}</p>
              <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
                {it.collection_name}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[13px] text-ink-500">
              {it.address ?? '—'} ·{' '}
              <span className={it.is_open ? 'font-medium text-leaf-600' : 'text-closed'}>
                {it.is_open ? 'Đang mở' : 'Đã đóng'}
              </span>
            </p>
          </Link>
        ))}
        {saved && saved.items.length === 0 && (
          <p className="mt-2 text-sm text-ink-300">
            Chưa lưu quán nào — bấm ⚑ Lưu trên trang quán để thêm vào đây.
          </p>
        )}
      </section>

      <CollectionsManager />

      <EditProfile />

      <button
        onClick={() => {
          void useAuthStore.getState().logout();
          router.push('/');
        }}
        className="mt-6 w-full rounded-full border-[1.5px] border-line py-2.5 text-sm font-bold text-ink-500"
      >
        Đăng xuất
      </button>

      <DeactivateAccount onDone={() => router.push('/')} />
    </main>
  );
}

// Sửa hồ sơ inline (màn "Sửa hồ sơ" của kit — bản gọn)
function EditProfile() {
  const user = useAuthStore((s) => s.user);
  const toast = useUIStore((s) => s.toast);
  const [open, setOpen] = useState(false);
  const [displayName, setDisplayName] = useState(user?.display_name ?? '');
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const save = async () => {
    setBusy(true);
    try {
      const res = await updateMe({ display_name: displayName.trim() });
      const token = useAuthStore.getState().accessToken;
      if (token) useAuthStore.getState().setAuth(res.user, token);
      toast('Đã lưu hồ sơ');
      setOpen(false);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Không lưu được');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="mt-6 w-full rounded-full border-[1.5px] border-line py-2.5 text-sm font-bold text-ink-900"
      >
        ✏️ Sửa hồ sơ
      </button>
    );
  }

  return (
    <div className="mt-6 rounded-card border border-line bg-surface p-4">
      <label className="block text-sm font-bold text-ink-900">
        Tên hiển thị
        <input
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          maxLength={60}
          placeholder="Hiện trên mọi đóng góp của bạn"
          className="mt-1.5 w-full rounded-chip border border-line px-3.5 py-2.5 text-[15px] font-normal text-ink-900 placeholder:text-ink-300"
        />
      </label>
      <div className="mt-3 flex gap-2">
        <button
          onClick={() => setOpen(false)}
          className="rounded-full border-[1.5px] border-line px-4 py-2 text-sm font-bold text-ink-500"
        >
          Hủy
        </button>
        <button
          onClick={save}
          disabled={busy}
          className="flex-1 rounded-full bg-brand-600 py-2 text-sm font-bold text-white disabled:opacity-60"
        >
          {busy ? 'Đang lưu…' : 'Lưu'}
        </button>
      </div>
    </div>
  );
}

// Dialog nguy hiểm theo kit: nút an toàn là mặc định/đậm, nút phá hủy là
// outline đỏ và KHÔNG nằm ở vị trí "OK" quen tay; nói rõ mất gì – giữ gì.
function DeactivateAccount({ onDone }: { onDone: () => void }) {
  const user = useAuthStore((s) => s.user);
  const toast = useUIStore((s) => s.toast);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const doIt = async () => {
    setBusy(true);
    try {
      await deactivateMe();
      useAuthStore.getState().clear();
      toast('Tài khoản đã vô hiệu hóa');
      onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Không thực hiện được');
      setBusy(false);
    }
  };

  if (!confirming) {
    return (
      <button
        onClick={() => setConfirming(true)}
        className="mt-3 w-full py-2 text-sm font-medium text-down"
      >
        Xoá tài khoản
      </button>
    );
  }

  return (
    <div className="mt-3 rounded-card border border-down/30 bg-surface p-4 text-center">
      <p className="font-bold text-ink-900">Xoá tài khoản?</p>
      <p className="mt-1 text-sm leading-relaxed text-ink-500">
        Bạn sẽ mất <b>{user.points} điểm Thổ địa</b> và cấp bậc. Quán đã ghim
        vẫn ở lại với cộng đồng (ẩn danh). Muốn quay lại thì liên hệ quản trị.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          onClick={() => setConfirming(false)}
          className="flex-1 rounded-full bg-ink-900 py-2.5 text-sm font-bold text-white"
        >
          Giữ tài khoản
        </button>
        <button
          onClick={doIt}
          disabled={busy}
          className="rounded-full border-[1.5px] border-down px-4 py-2.5 text-sm font-bold text-down disabled:opacity-60"
        >
          {busy ? '…' : 'Xoá vĩnh viễn'}
        </button>
      </div>
    </div>
  );
}
