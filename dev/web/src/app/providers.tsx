'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { useAuthStore } from '@/stores/authStore';

export default function Providers({ children }: { children: React.ReactNode }) {
  // useState để QueryClient chỉ tạo 1 lần cho mỗi phiên trình duyệt
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <AuthInit />
      {children}
    </QueryClientProvider>
  );
}

// Khôi phục phiên từ cookie refresh (httpOnly) khi mở app — chạy đúng 1 lần.
// Thất bại thì thôi: người dùng vẫn xem map bình thường (login-sau-hành-động).
function AuthInit() {
  useEffect(() => {
    void useAuthStore.getState().silentRefresh();
  }, []);
  return null;
}
