import { create } from 'zustand';

// UI toàn cục: login sheet, luồng Ghim quán, toast.
type PinDropStep = 0 | 1 | 2 | 3; // 0 = tắt · 1 = chọn vị trí · 2 = form · 3 = xong

interface Toast {
  id: number;
  msg: string;
}

interface UIState {
  loginOpen: boolean;
  pinDropStep: PinDropStep;
  toasts: Toast[];

  openLogin: () => void;
  closeLogin: () => void;
  setPinDropStep: (s: PinDropStep) => void;
  toast: (msg: string) => void;
  dismissToast: (id: number) => void;
}

let toastId = 0;

export const useUIStore = create<UIState>((set) => ({
  loginOpen: false,
  pinDropStep: 0,
  toasts: [],

  openLogin: () => set({ loginOpen: true }),
  closeLogin: () => set({ loginOpen: false }),
  setPinDropStep: (pinDropStep) => set({ pinDropStep }),

  toast: (msg) => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts, { id, msg }] }));
    // tự ẩn sau 2.8s
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 2800);
  },
  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
