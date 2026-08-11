'use client';

import { useEffect, useState } from 'react';

import { AuthRequiredError, checkSaved, saveQuan, unsaveQuan } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { useUIStore } from '@/stores/uiStore';

// Bookmark 1 chạm → bộ sưu tập "Muốn thử". Chưa đăng nhập → giữ hành động
// và mở login sheet (replay sau) — cùng cơ chế với vote.
export default function SaveButton({ quanId }: { quanId: string }) {
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const user = useAuthStore((s) => s.user);
  const toast = useUIStore((s) => s.toast);
  const openLogin = useUIStore((s) => s.openLogin);

  useEffect(() => {
    if (!user) return;
    checkSaved(quanId)
      .then((r) => setSaved(r.saved))
      .catch(() => {});
  }, [quanId, user]);

  const toggle = async () => {
    if (busy) return;
    if (!useAuthStore.getState().accessToken) {
      useAuthStore.getState().setPending({ type: 'save', quanId });
      openLogin();
      return;
    }
    const prev = saved;
    setSaved(!prev); // optimistic
    setBusy(true);
    try {
      if (prev) {
        await unsaveQuan(quanId);
        toast('Đã bỏ lưu');
      } else {
        await saveQuan(quanId);
        toast('Đã lưu vào "Muốn thử"');
      }
    } catch (e) {
      setSaved(prev);
      if (e instanceof AuthRequiredError) {
        useAuthStore.getState().setPending({ type: 'save', quanId });
        openLogin();
      } else {
        toast('Không lưu được — thử lại nhé');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      onClick={toggle}
      className={
        'rounded-full px-4 py-2 text-sm font-bold transition-transform active:scale-95 ' +
        (saved
          ? 'bg-brand-50 text-brand-700'
          : 'border-[1.5px] border-line bg-surface text-ink-500')
      }
    >
      {saved ? '✓ Đã lưu' : '⚑ Lưu'}
    </button>
  );
}
