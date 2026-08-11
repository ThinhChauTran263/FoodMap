import { API_BASE } from './base';
import { useAuthStore } from '@/stores/authStore';
import type {
  Bbox,
  Category,
  CreateQuanBody,
  CreateQuanResponse,
  DownvoteReason,
  Filters,
  NearbyResponse,
  QuanFC,
  SignUploadResponse,
  VoteResponse,
} from './types';

/** Ném ra khi hành động cần đăng nhập — caller bắt lỗi này để mở LoginSheet
 *  (cơ chế pending-action replay, contract mục 1). */
export class AuthRequiredError extends Error {
  constructor() {
    super('need-login');
    this.name = 'AuthRequiredError';
  }
}

interface FetchOpts {
  /** true = endpoint cần token; 401 sẽ thử refresh 1 lần rồi mới bỏ cuộc */
  auth?: boolean;
}

async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  opts: FetchOpts = {},
): Promise<T> {
  const doFetch = () => {
    const token = useAuthStore.getState().accessToken;
    return fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers ?? {}),
      },
    });
  };

  let res = await doFetch();

  if (res.status === 401 && opts.auth) {
    const refreshed = await useAuthStore.getState().silentRefresh();
    if (!refreshed) throw new AuthRequiredError();
    res = await doFetch();
    if (res.status === 401) throw new AuthRequiredError();
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const err = new Error(
      body?.error?.message ?? `API lỗi ${res.status}`,
    ) as Error & { status?: number; code?: string };
    err.status = res.status;
    err.code = body?.error?.code;
    throw err;
  }
  return res.json() as Promise<T>;
}

// ---- Bản đồ ----

export function fetchQuanInBbox(bbox: Bbox, f: Filters): Promise<QuanFC> {
  const p = new URLSearchParams({ bbox: bbox.join(','), limit: '500' });
  if (f.openNow) p.set('open_now', '1');
  if (f.categories) p.set('categories', f.categories);
  if (f.priceMax) p.set('price_max', f.priceMax);
  return apiFetch<QuanFC>(`/restaurants?${p.toString()}`);
}

export function fetchNearby(
  lat: number,
  lng: number,
  sort: 'distance' | 'score',
  radiusM = 2000,
): Promise<NearbyResponse> {
  const p = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
    radius_m: String(radiusM),
    sort,
    limit: '20',
  });
  return apiFetch<NearbyResponse>(`/restaurants/nearby?${p.toString()}`);
}

export function fetchCategories(): Promise<{ items: Category[] }> {
  return apiFetch<{ items: Category[] }>('/categories');
}

// ---- Vote (endpoint cần đăng nhập) ----

export function putVote(
  quanId: string,
  body: { value: 1 | -1; reason?: DownvoteReason; distance_m?: number },
): Promise<VoteResponse> {
  return apiFetch<VoteResponse>(
    `/restaurants/${quanId}/vote`,
    { method: 'PUT', body: JSON.stringify(body) },
    { auth: true },
  );
}

export function deleteVote(quanId: string): Promise<VoteResponse> {
  return apiFetch<VoteResponse>(
    `/restaurants/${quanId}/vote`,
    { method: 'DELETE' },
    { auth: true },
  );
}

// ---- Pin Drop ----

export function createQuan(body: CreateQuanBody): Promise<CreateQuanResponse> {
  return apiFetch<CreateQuanResponse>(
    '/restaurants',
    { method: 'POST', body: JSON.stringify(body) },
    { auth: true },
  );
}

/** Ký upload Cloudinary — 501 khi backend chưa cấu hình (bỏ qua phần ảnh) */
export function signUpload(): Promise<SignUploadResponse> {
  return apiFetch<SignUploadResponse>(
    '/uploads/sign',
    { method: 'POST', body: JSON.stringify({ count: 1 }) },
    { auth: true },
  );
}

// ---- Tìm kiếm / Đã lưu / Báo cáo / AI (R1.2) ----

export function searchQuan(
  q: string,
  center?: [number, number] | null,
): Promise<{ items: import('./types').SearchItem[] }> {
  const p = new URLSearchParams({ q });
  if (center) {
    p.set('lng', String(center[0]));
    p.set('lat', String(center[1]));
  }
  return apiFetch(`/search?${p.toString()}`);
}

export function fetchSaved(): Promise<{ items: import('./types').SavedItem[] }> {
  return apiFetch('/me/saved', {}, { auth: true });
}

export function checkSaved(quanId: string): Promise<{ saved: boolean }> {
  return apiFetch(`/me/saved/${quanId}`, {}, { auth: true });
}

export function saveQuan(quanId: string): Promise<{ saved: boolean }> {
  return apiFetch(`/me/saved/${quanId}`, { method: 'PUT' }, { auth: true });
}

export function unsaveQuan(quanId: string): Promise<{ saved: boolean }> {
  return apiFetch(`/me/saved/${quanId}`, { method: 'DELETE' }, { auth: true });
}

export function createReport(
  quanId: string,
  body: {
    reason: import('./types').ReportReason;
    note?: string;
    suggested_lat?: number;
    suggested_lng?: number;
  },
): Promise<{ id: string; restaurant_status: string }> {
  return apiFetch(
    `/restaurants/${quanId}/reports`,
    { method: 'POST', body: JSON.stringify(body) },
    { auth: true },
  );
}

export function fetchFeed(
  center: [number, number],
): Promise<{ items: import('./types').FeedItem[] }> {
  const p = new URLSearchParams({
    lng: String(center[0]),
    lat: String(center[1]),
  });
  return apiFetch(`/feed?${p.toString()}`);
}

export function askAi(
  question: string,
  center: [number, number],
): Promise<import('./types').AiAskResponse> {
  return apiFetch('/ai/ask', {
    method: 'POST',
    body: JSON.stringify({ question, lng: center[0], lat: center[1] }),
  });
}

// ---- Admin (cần role admin/moderator — 403 nếu không đủ quyền) ----

export interface AdminStats {
  restaurants: number;
  restaurants_new_30d: number;
  users: number;
  votes: number;
  pending_reports: number;
  flagged_restaurants: number;
}

export interface AdminReport {
  id: string;
  reason: string;
  note: string | null;
  status: string;
  created_at: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_status: string;
  reported_by: string;
  same_reason_count: number;
}

export function fetchAdminStats(): Promise<AdminStats> {
  return apiFetch('/admin/stats', {}, { auth: true });
}

export function fetchAdminReports(): Promise<{ items: AdminReport[] }> {
  return apiFetch('/admin/reports?status=pending', {}, { auth: true });
}

export interface AdminRestaurant {
  id: string;
  name: string;
  address: string | null;
  status: 'active' | 'flagged' | 'hidden';
  upvote_count: number;
  downvote_count: number;
  review_count: number;
  created_at: string;
  created_by: string | null;
  pending_reports: number;
}

export interface AdminUser {
  id: string;
  username: string;
  email: string | null;
  phone: string | null;
  points: number;
  role: 'user' | 'moderator' | 'admin';
  is_active: boolean;
  created_at: string;
  quan_count: number;
  vote_count: number;
}

export function fetchAdminRestaurants(
  status = '',
  q = '',
): Promise<{ items: AdminRestaurant[] }> {
  const p = new URLSearchParams();
  if (status) p.set('status', status);
  if (q) p.set('q', q);
  return apiFetch(`/admin/restaurants?${p.toString()}`, {}, { auth: true });
}

export function setAdminRestaurantStatus(
  id: string,
  status: 'active' | 'flagged' | 'hidden',
): Promise<{ status: string }> {
  return apiFetch(
    `/admin/restaurants/${id}`,
    { method: 'PUT', body: JSON.stringify({ status }) },
    { auth: true },
  );
}

export function fetchAdminUsers(q = ''): Promise<{ items: AdminUser[] }> {
  const p = new URLSearchParams();
  if (q) p.set('q', q);
  return apiFetch(`/admin/users?${p.toString()}`, {}, { auth: true });
}

export function updateAdminUser(
  id: string,
  body: { is_active?: boolean; role?: 'user' | 'moderator' | 'admin' },
): Promise<{ status: string }> {
  return apiFetch(
    `/admin/users/${id}`,
    { method: 'PUT', body: JSON.stringify(body) },
    { auth: true },
  );
}

// ---- Bộ sưu tập (playlist chia sẻ được) ----

export interface MyCollection {
  id: string;
  name: string;
  is_public: boolean;
  created_at: string;
  item_count: number;
}

export interface PublicCollectionItem {
  id: string;
  name: string;
  address: string | null;
  price_min: number | null;
  price_max: number | null;
  percent_khen: number | null;
  vote_count: number;
  status: string;
  lat: number;
  lng: number;
  category_slugs: string[];
  is_open: boolean;
}

export interface PublicCollection {
  name: string;
  owner: string;
  items: PublicCollectionItem[];
}

export function fetchMyCollections(): Promise<{ items: MyCollection[] }> {
  return apiFetch('/me/collections', {}, { auth: true });
}

export function createCollection(
  name: string,
  isPublic = false,
): Promise<{ id: string }> {
  return apiFetch(
    '/me/collections',
    { method: 'POST', body: JSON.stringify({ name, is_public: isPublic }) },
    { auth: true },
  );
}

export function updateCollection(
  id: string,
  body: { name?: string; is_public?: boolean },
): Promise<{ status: string }> {
  return apiFetch(
    `/me/collections/${id}`,
    { method: 'PUT', body: JSON.stringify(body) },
    { auth: true },
  );
}

export function deleteCollection(id: string): Promise<{ status: string }> {
  return apiFetch(`/me/collections/${id}`, { method: 'DELETE' }, { auth: true });
}

export function updateMe(body: {
  display_name?: string;
  bio?: string;
  avatar_url?: string;
}): Promise<{ user: import('./types').User }> {
  return apiFetch('/me', { method: 'PUT', body: JSON.stringify(body) }, { auth: true });
}

export function deactivateMe(): Promise<{ status: string; message: string }> {
  return apiFetch('/me/deactivate', { method: 'POST' }, { auth: true });
}

export function resolveAdminReport(
  id: string,
  action: 'confirmed' | 'dismissed',
): Promise<{ status: string; restaurant_status: string }> {
  return apiFetch(
    `/admin/reports/${id}/resolve`,
    { method: 'POST', body: JSON.stringify({ action }) },
    { auth: true },
  );
}

/** Upload file thẳng lên Cloudinary bằng chữ ký từ backend */
export async function uploadToCloudinary(
  file: File,
  sig: SignUploadResponse,
): Promise<{ url: string; storage_key: string }> {
  const form = new FormData();
  form.append('file', file);
  form.append('api_key', sig.api_key);
  form.append('timestamp', String(sig.timestamp));
  form.append('folder', sig.folder);
  form.append('signature', sig.signature);

  const res = await fetch(sig.upload_url, { method: 'POST', body: form });
  if (!res.ok) throw new Error('Upload ảnh thất bại');
  const body = (await res.json()) as { secure_url: string; public_id: string };
  return { url: body.secure_url, storage_key: body.public_id };
}
