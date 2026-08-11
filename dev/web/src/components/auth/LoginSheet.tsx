'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { putVote, saveQuan } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { useUIStore } from '@/stores/uiStore';

// Login sheet CHỈ hiện SAU hành động (vote/lưu/ghim) — đúng UX kit:
// "Bắt login trước chạm sẽ giết 80% tương tác". Sau khi đăng nhập thành công,
// hành động đang chờ (pending) được replay tự động.
const GOOGLE_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: unknown) => void;
          renderButton: (el: HTMLElement, cfg: unknown) => void;
        };
      };
    };
  }
}

export default function LoginSheet() {
  const open = useUIStore((s) => s.loginOpen);
  const close = useUIStore((s) => s.closeLogin);
  const toast = useUIStore((s) => s.toast);
  const setPinDropStep = useUIStore((s) => s.setPinDropStep);
  const qc = useQueryClient();

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const googleDiv = useRef<HTMLDivElement>(null);

  // Nút Google Sign-In (chỉ khi đã cấu hình NEXT_PUBLIC_GOOGLE_CLIENT_ID)
  useEffect(() => {
    if (!open || !GOOGLE_ID) return;

    const mount = () => {
      if (!window.google || !googleDiv.current) return;
      window.google.accounts.id.initialize({
        client_id: GOOGLE_ID,
        callback: (resp: { credential: string }) => {
          void (async () => {
            setBusy(true);
            try {
              await useAuthStore.getState().loginGoogle(resp.credential);
              afterLogin();
            } catch {
              setError('Đăng nhập Google thất bại');
            } finally {
              setBusy(false);
            }
          })();
        },
      });
      window.google.accounts.id.renderButton(googleDiv.current, {
        theme: 'outline',
        size: 'large',
        width: 300,
        text: 'continue_with',
        locale: 'vi',
      });
    };

    if (window.google) {
      mount();
      return;
    }
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = mount;
    document.head.appendChild(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  // Replay hành động đang chờ sau khi đăng nhập thành công (mọi phương thức)
  const afterLogin = () => {
    close();
    const pending = useAuthStore.getState().consumePending();
    void (async () => {
      try {
        if (pending?.type === 'vote') {
          const res = await putVote(pending.quanId, {
            value: pending.value,
            reason: pending.reason as never,
          });
          qc.invalidateQueries({ queryKey: ['quan'] });
          qc.invalidateQueries({ queryKey: ['nearby'] });
          toast(
            res.points_awarded > 0
              ? `Vote đã được ghi! +${res.points_awarded} điểm Thổ địa`
              : 'Vote đã được ghi!',
          );
        } else if (pending?.type === 'save') {
          await saveQuan(pending.quanId);
          qc.invalidateQueries({ queryKey: ['saved'] });
          toast('Đã lưu vào "Muốn thử"');
        } else if (pending?.type === 'pindrop') {
          setPinDropStep(1);
        } else {
          toast('Đăng nhập thành công!');
        }
      } catch {
        toast('Hành động chưa gửi được — thử lại nhé');
      }
    })();
  };

  const submit = async () => {
    setError(null);
    setBusy(true);
    try {
      const store = useAuthStore.getState();
      if (tab === 'login') {
        await store.loginLocal(identifier.trim(), password);
      } else {
        await store.registerLocal(email.trim(), username.trim(), password);
      }
      afterLogin();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Có lỗi xảy ra');
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'w-full rounded-chip border border-line bg-surface px-3.5 py-2.5 text-[15px] text-ink-900 placeholder:text-ink-300 focus:outline-none focus-visible:outline-2 focus-visible:outline-brand-500';

  return (
    <div className="fixed inset-0 z-[60]">
      <button
        aria-label="Đóng"
        onClick={close}
        className="absolute inset-0 bg-ink-900/40"
      />
      <div className="absolute inset-x-0 bottom-0 rounded-t-sheet bg-surface p-5 pb-8 shadow-card">
        <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-line" />

        {useAuthStore.getState().pending && (
          <p className="mb-3 rounded-chip bg-leaf-50 px-3 py-2 text-sm text-leaf-600">
            ✓ Hành động của bạn đã được giữ lại — đăng nhập để hoàn tất
          </p>
        )}

        <div className="mb-4 flex gap-2">
          {(
            [
              ['login', 'Đăng nhập'],
              ['register', 'Tạo tài khoản'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => {
                setTab(key);
                setError(null);
              }}
              className={
                'rounded-full px-4 py-2 text-sm font-bold ' +
                (tab === key
                  ? 'bg-ink-900 text-white'
                  : 'border border-line text-ink-500')
              }
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2.5">
          {tab === 'login' ? (
            <input
              className={inputCls}
              placeholder="Email hoặc username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              autoFocus
            />
          ) : (
            <>
              <input
                className={inputCls}
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoFocus
              />
              <input
                className={inputCls}
                placeholder="Username (3–30 ký tự)"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </>
          )}
          <input
            className={inputCls}
            type="password"
            placeholder="Mật khẩu (tối thiểu 8 ký tự)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !busy && submit()}
          />
        </div>

        {error && <p className="mt-2 text-sm text-down">{error}</p>}

        <button
          onClick={submit}
          disabled={busy}
          className="mt-4 w-full rounded-full bg-brand-600 py-3 text-[15px] font-bold text-white shadow-fab disabled:opacity-60"
        >
          {busy
            ? 'Đang xử lý…'
            : tab === 'login'
              ? 'Đăng nhập'
              : 'Tạo tài khoản'}
        </button>

        {GOOGLE_ID ? (
          <div ref={googleDiv} className="mt-3 flex justify-center" />
        ) : (
          <p className="mt-3 text-center text-xs text-ink-300">
            Đăng nhập Google sẽ mở khi cấu hình NEXT_PUBLIC_GOOGLE_CLIENT_ID
          </p>
        )}
      </div>
    </div>
  );
}
