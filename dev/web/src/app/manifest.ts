import type { MetadataRoute } from 'next';

// PWA manifest — Add to Home Screen trên mobile (đúng ghi chú platform
// trong design kit). Icon pin-bát-mì nằm ở public/ (nền gradient brand).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'FoodMap — Quanh đây có gì ngon?',
    short_name: 'FoodMap',
    description:
      'Bản đồ ẩm thực do cộng đồng xây dựng: quán vỉa hè, hidden gems, vote thật.',
    start_url: '/',
    display: 'standalone',
    background_color: '#FAF7F2',
    theme_color: '#FAF7F2',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
