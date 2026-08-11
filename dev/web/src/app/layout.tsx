import type { Metadata, Viewport } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import GlobalUI from '@/components/GlobalUI';
import Providers from './providers';
import './globals.css';

// Be Vietnam Pro — thiết kế gốc cho tiếng Việt, dấu chuẩn ở mọi weight
// (quyết định trong docs/03-design-system.md)
const beVietnam = Be_Vietnam_Pro({
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-be-vietnam',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'FoodMap — Quanh đây có gì ngon?',
  description:
    'Bản đồ ẩm thực do cộng đồng xây dựng: quán vỉa hè, hidden gems, upvote/downvote thật.',
  icons: {
    icon: '/icon-192.png',
    apple: '/icon-192.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#FAF7F2',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" className={beVietnam.variable} suppressHydrationWarning>
      <body suppressHydrationWarning>
        <Providers>
          {children}
          <GlobalUI />
        </Providers>
      </body>
    </html>
  );
}
