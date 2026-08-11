import type { NextConfig } from 'next';

// Dev: proxy sang Go local. Production (Vercel): đặt env API_PROXY_TARGET =
// https://api-cua-ban.xyz → vẫn same-origin, không cần CORS, cookie refresh
// hoạt động nguyên vẹn (xem docs/05-deploy.md).
const API_TARGET = process.env.API_PROXY_TARGET ?? 'http://localhost:8484';

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${API_TARGET}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
