import { create } from 'zustand';

import { API_BASE } from '@/lib/base';
import type { AuthResponse, PendingAction, User } from '@/lib/types';

// Access token sống TRONG MEMORY (không localStorage — XSS-safe hơn);
// refresh token nằm ở cookie httpOnly do Go set, JS không đọc được.
// F5 trang → silentRefresh() lấy lại phiên từ cookie.
interface AuthState {
  user: User | null;
  accessToken: string | null;
  /** Hành động đang chờ replay sau khi đăng nhập */
  pending: PendingAction | null;

  setAuth: (user: User, token: string) => void;
  setPending: (p: PendingAction | null) => void;
  consumePending: () => PendingAction | null;
  clear: () => void;

  registerLocal: (email: string, username: string, password: string) => Promise<User>;
  loginLocal: (identifier: string, password: string) => Promise<User>;
  loginGoogle: (idToken: string) => Promise<User>;
  /** Thử khôi phục phiên từ cookie refresh — gọi 1 lần khi app load */
  silentRefresh: () => Promise<boolean>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  pending: null,

  setAuth: (user, accessToken) => set({ user, accessToken }),
  setPending: (pending) => set({ pending }),
  consumePending: () => {
    const p = get().pending;
    set({ pending: null });
    return p;
  },
  clear: () => set({ user: null, accessToken: null }),

  registerLocal: async (email, username, password) => {
    const res = await authPost('/auth/register', { email, username, password });
    get().setAuth(res.user, res.access_token);
    return res.user;
  },

  loginLocal: async (identifier, password) => {
    const res = await authPost('/auth/login', { identifier, password });
    get().setAuth(res.user, res.access_token);
    return res.user;
  },

  loginGoogle: async (idToken) => {
    const res = await authPost('/auth/google', { id_token: idToken });
    get().setAuth(res.user, res.access_token);
    return res.user;
  },

  silentRefresh: async () => {
    try {
      const r = await fetch(`${API_BASE}/auth/refresh`, { method: 'POST' });
      if (!r.ok) return false;
      const body = (await r.json()) as { access_token: string };

      const me = await fetch(`${API_BASE}/me`, {
        headers: { Authorization: `Bearer ${body.access_token}` },
      });
      if (!me.ok) return false;
      const meBody = (await me.json()) as { user: User };

      get().setAuth(meBody.user, body.access_token);
      return true;
    } catch {
      return false;
    }
  },

  logout: async () => {
    const token = get().accessToken;
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch {
      // offline vẫn cho logout phía client
    }
    get().clear();
  },
}));

async function authPost(path: string, body: unknown): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error?.message ?? `Lỗi ${res.status}`);
  }
  return data as AuthResponse;
}
