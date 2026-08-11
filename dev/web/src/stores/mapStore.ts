import { create } from 'zustand';
import type { Bbox, QuanFeature } from '@/lib/types';

// UI state thuần client. LƯU Ý hiệu năng (docs/02 mục 4d): bbox/center chỉ
// được commit vào store lúc moveend (đã debounce) — KHÔNG set mỗi frame khi kéo.
interface MapState {
  bbox: Bbox | null;
  /** Tâm bản đồ [lng, lat] — nguồn cho danh sách nearby */
  center: [number, number] | null;
  selected: QuanFeature | null;

  setView: (bbox: Bbox, center: [number, number]) => void;
  select: (f: QuanFeature | null) => void;
}

export const useMapStore = create<MapState>((set) => ({
  bbox: null,
  center: null,
  selected: null,

  setView: (bbox, center) => set({ bbox, center }),
  select: (selected) => set({ selected }),
}));
