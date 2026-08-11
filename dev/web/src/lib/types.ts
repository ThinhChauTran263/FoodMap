// Type khớp JSON của Go backend — nguồn sự thật: docs/04-api-contract-r1.md

export interface QuanProps {
  id: string;
  name: string;
  price_min: number | null;
  price_max: number | null;
  /** null khi < 10 vote → hiện badge "Mới" */
  percent_khen: number | null;
  vote_count: number;
  category_slugs: string[];
  is_open: boolean;
  /** 'flagged' = bị cộng đồng gắn cờ — pin xám + cảnh báo */
  status: 'active' | 'flagged';
  is_new: boolean;
}

export type QuanFeature = GeoJSON.Feature<GeoJSON.Point, QuanProps>;

export type QuanFC = GeoJSON.FeatureCollection<GeoJSON.Point, QuanProps> & {
  meta?: { count: number; truncated: boolean; mock?: boolean };
};

/** [minLng, minLat, maxLng, maxLat] — kinh độ trước, khớp PostGIS/GeoJSON */
export type Bbox = [number, number, number, number];

export interface Filters {
  openNow: boolean;
  categories: string; // slug, phân cách bằng phẩy
  priceMax: string;
}

export interface Category {
  id: number;
  slug: string;
  name: string;
  icon: string | null;
}

// ---- Auth ----

export interface User {
  id: string;
  username: string;
  email: string | null;
  display_name: string | null;
  avatar_url: string | null;
  points: number;
}

export interface AuthResponse {
  user: User;
  access_token: string;
}

/** Hành động chờ replay sau khi đăng nhập (cơ chế vote-trước-login, contract mục 1) */
export type PendingAction =
  | { type: 'vote'; quanId: string; value: 1 | -1; reason?: string }
  | { type: 'save'; quanId: string }
  | { type: 'pindrop' };

// ---- Vote ----

export type DownvoteReason =
  | 'het_ban'
  | 'dat_hon_niem_yet'
  | 'khong_ngon'
  | 'chat_luong_tut';

export interface VoteResponse {
  my_vote: 1 | -1 | null;
  upvote_count: number;
  downvote_count: number;
  percent_khen: number | null;
  vote_count: number;
  points_awarded: number;
}

// ---- Nearby (bottom sheet) ----

export interface NearbyItem {
  id: string;
  name: string;
  price_min: number | null;
  price_max: number | null;
  percent_khen: number | null;
  vote_count: number;
  status: 'active' | 'flagged';
  lat: number;
  lng: number;
  distance_m: number;
  cover_photo_url: string | null;
  category_slugs: string[];
  is_open: boolean;
  my_vote: 1 | -1 | null;
}

export interface NearbyResponse {
  items: NearbyItem[];
  next_cursor: string | null;
}

// ---- Pin Drop ----

export interface CreateQuanBody {
  name: string;
  lat: number;
  lng: number;
  address?: string;
  category_slugs?: string[];
  price_min?: number;
  price_max?: number;
  first_review?: { content: string; price_paid?: number };
  photos?: { url: string; storage_key?: string }[];
}

export interface CreateQuanResponse {
  id: string;
  points_awarded: number;
  message: string;
}

export interface SignUploadResponse {
  cloud_name: string;
  api_key: string;
  timestamp: number;
  folder: string;
  signature: string;
  upload_url: string;
}

// ---- Tìm kiếm / Đã lưu ----

export interface SearchItem {
  id: string;
  name: string;
  address: string | null;
  price_min: number | null;
  price_max: number | null;
  percent_khen: number | null;
  vote_count: number;
  status: 'active' | 'flagged';
  lat: number;
  lng: number;
  distance_m: number | null;
  category_slugs: string[];
  is_open: boolean;
}

export interface SavedItem extends Omit<SearchItem, 'distance_m'> {
  collection_name: string;
  added_at: string;
}

// ---- Chi tiết quán (trang /quan/[id]) ----

export interface QuanDetail {
  restaurant: {
    id: string;
    name: string;
    description: string | null;
    address: string | null;
    phone: string | null;
    price_min: number | null;
    price_max: number | null;
    status: 'active' | 'flagged';
    lat: number;
    lng: number;
    percent_khen: number | null;
    vote_count: number;
    upvote_count: number;
    downvote_count: number;
    review_count: number;
    category_slugs: string[];
    is_open: boolean;
    my_vote: 1 | -1 | null;
  };
  photos: { id: string; url: string; is_cover: boolean }[];
  opening_hours: { day_of_week: number; open: string; close: string }[];
  downvote_reasons: { reason: string; count: number }[];
}

export interface ReviewItem {
  id: string;
  content: string;
  price_paid: number | null;
  created_at: string;
  updated_at: string;
  user: {
    id: string;
    username: string;
    display_name: string | null;
    avatar_url: string | null;
  };
}

export type ReportReason =
  | 'dong_cua_han'
  | 'sai_vi_tri'
  | 'sai_gio_mo_cua'
  | 'gia_thay_doi'
  | 'noi_dung_khong_phu_hop';

// ---- Bảng tin ----

export interface FeedItem {
  type: 'new_restaurant' | 'new_review' | 'flagged';
  quan_id: string;
  quan_name: string;
  username?: string | null;
  excerpt?: string | null;
  reason?: string | null;
  count?: number | null;
  distance_m: number;
  at: string;
}

// ---- AI (Phase 3) ----

export interface AiQuanCard {
  id: string;
  name: string;
  price_min: number | null;
  price_max: number | null;
  percent_khen: number | null;
  vote_count: number;
  distance_m: number;
  lat: number;
  lng: number;
  category_slugs: string[];
  is_open: boolean;
}

export interface AiAskResponse {
  answer: string;
  mode: 'rag' | 'rag_no_vector' | 'fallback' | 'empty';
  quan: AiQuanCard[];
}
