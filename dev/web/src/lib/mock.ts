import type { QuanFC } from './types';

// Dữ liệu mẫu = 7 quán seed của 002_dev_seed.sql — để map có pin ngay cả khi
// CHƯA bật Go backend (hook tự fallback về đây khi fetch lỗi).
export const MOCK_QUAN: QuanFC = {
  type: 'FeatureCollection',
  meta: { count: 7, truncated: false, mock: true },
  features: [
    q('101', 'Bún Bò Huế Đông Ba', 106.6963, 10.7735, 50000, 65000, ['bun-pho-mi'], true, 94, 218),
    q('102', 'Lẩu Dê Hẻm 76', 106.699, 10.777, 150000, 300000, ['lau', 'nhau', 'an-khuya'], false, null, 2),
    q('103', 'Bánh Mì Cô Ba', 106.6982, 10.7718, 25000, 40000, ['banh-mi-xoi'], true, null, 1),
    q('104', 'Cháo Khuya 24/7', 106.6998, 10.769, 20000, 45000, ['an-khuya', 'com'], true, null, 1),
    q('105', 'Phở Sáng Pasteur', 106.6907, 10.7867, 55000, 75000, ['bun-pho-mi'], false, null, 0),
    q('106', 'Ốc Cô Tư Bến Vân Đồn', 106.6935, 10.7605, 60000, 200000, ['hai-san', 'nhau'], false, null, 0),
    q('107', 'Cơm Tấm Ngã Tư Thủ Đức', 106.7717, 10.8498, 35000, 60000, ['com'], true, null, 0),
  ],
};

function q(
  id: string,
  name: string,
  lng: number,
  lat: number,
  priceMin: number,
  priceMax: number,
  slugs: string[],
  isOpen: boolean,
  percentKhen: number | null,
  voteCount: number,
): QuanFC['features'][number] {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [lng, lat] },
    properties: {
      id,
      name,
      price_min: priceMin,
      price_max: priceMax,
      percent_khen: percentKhen,
      vote_count: voteCount,
      category_slugs: slugs,
      is_open: isOpen,
      status: 'active',
      is_new: false,
    },
  };
}
