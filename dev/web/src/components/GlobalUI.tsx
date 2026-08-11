'use client';

import LoginSheet from '@/components/auth/LoginSheet';
import Toaster from '@/components/ui/Toaster';

// Mount ở root layout để login sheet + toast hoạt động trên MỌI trang
// (bản đồ, chi tiết quán, tìm kiếm, hồ sơ...).
export default function GlobalUI() {
  return (
    <>
      <LoginSheet />
      <Toaster />
    </>
  );
}
