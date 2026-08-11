'use client';

import { useCallback, useRef } from 'react';
// Bản đồ đi qua LỚP TRUNG GIAN @/lib/mapgl (đổi Mapbox ↔ MapLibre bằng 1 dòng)
import {
  Map,
  GeolocateControl,
  MAP_NEEDS_TOKEN,
  mapProviderProps,
  type MapLayerMouseEvent,
  type MapRef,
} from '@/lib/mapgl';

import Link from 'next/link';

import AiChat from '@/components/ai/AiChat';
import { useQuanInView } from '@/hooks/useQuanInView';
import type { AiQuanCard, NearbyItem, QuanFeature } from '@/lib/types';
import { useAuthStore } from '@/stores/authStore';
import { useMapStore } from '@/stores/mapStore';
import { useUIStore } from '@/stores/uiStore';
import BottomSheet from './BottomSheet';
import FilterChips from './FilterChips';
import PeekCard from './PeekCard';
import PinDropFlow from './PinDropFlow';
import PinsLayer, { CLUSTER_LAYER_ID, PIN_LAYER_ID } from './PinsLayer';
import SearchPill from './SearchPill';

export default function MapView() {
  const mapRef = useRef<MapRef>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setView = useMapStore((s) => s.setView);
  const select = useMapStore((s) => s.select);
  const pinDropStep = useUIStore((s) => s.pinDropStep);
  const { data, isMock } = useQuanInView();

  // Đọc bounds + center hiện tại → commit vào store (typing lỏng để dùng
  // chung cho cả sự kiện load lẫn moveend)
  const commitView = useCallback(
    (e: { target: { getBounds: () => unknown; getCenter: () => unknown } }) => {
      const b = e.target.getBounds() as {
        getWest(): number;
        getSouth(): number;
        getEast(): number;
        getNorth(): number;
      } | null;
      const c = e.target.getCenter() as { lng: number; lat: number } | null;
      if (!b || !c) return;
      setView(
        [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
        [c.lng, c.lat],
      );
    },
    [setView],
  );

  // Debounce 300ms: kéo map liên tục không spam API (docs/02 mục 4c)
  const onMoveEnd = useCallback(
    (e: { target: { getBounds: () => unknown; getCenter: () => unknown } }) => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      debounceTimer.current = setTimeout(() => commitView(e), 300);
    },
    [commitView],
  );

  const onClick = useCallback(
    (e: MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) {
        select(null); // chạm nền map → đóng peek card
        return;
      }
      if (f.layer?.id === CLUSTER_LAYER_ID) {
        // Tap cluster → zoom +2 (đúng spec design kit)
        const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
        mapRef.current?.easeTo({
          center: [lng, lat],
          zoom: e.target.getZoom() + 2,
          duration: 500,
        });
        return;
      }
      if (f.layer?.id === PIN_LAYER_ID && f.properties) {
        // Gotcha chung Mapbox/MapLibre: properties dạng mảng bị stringify khi
        // đi qua GPU layer (vector tile hoá trong worker)
        const props = {
          ...f.properties,
          category_slugs: parseSlugArray(f.properties.category_slugs),
        } as QuanFeature['properties'];
        select({
          type: 'Feature',
          geometry: f.geometry as GeoJSON.Point,
          properties: props,
        });
      }
    },
    [select],
  );

  // Từ danh sách nearby → bay tới quán + mở peek card
  const focusQuan = useCallback(
    (item: NearbyItem) => {
      mapRef.current?.easeTo({
        center: [item.lng, item.lat],
        zoom: 16,
        duration: 600,
      });
      select({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [item.lng, item.lat] },
        properties: {
          id: item.id,
          name: item.name,
          price_min: item.price_min,
          price_max: item.price_max,
          percent_khen: item.percent_khen,
          vote_count: item.vote_count,
          category_slugs: item.category_slugs,
          is_open: item.is_open,
          status: item.status,
          is_new: false,
        },
      });
    },
    [select],
  );

  const getCenter = useCallback((): [number, number] | null => {
    const c = mapRef.current?.getCenter();
    return c ? [c.lng, c.lat] : null;
  }, []);

  const onFabClick = () => {
    if (useAuthStore.getState().accessToken) {
      useUIStore.getState().setPinDropStep(1);
    } else {
      // Giữ ý định "ghim quán" → login sheet → replay (contract mục 1)
      useAuthStore.getState().setPending({ type: 'pindrop' });
      useUIStore.getState().openLogin();
    }
  };

  const onCreated = useCallback(
    (lng: number, lat: number) => {
      mapRef.current?.easeTo({ center: [lng, lat], zoom: 17, duration: 600 });
    },
    [],
  );

  // Chỉ Mapbox mới cần token; MapLibre + OpenFreeMap chạy thẳng không cần gì.
  if (MAP_NEEDS_TOKEN && !mapProviderProps.mapboxAccessToken) {
    return <TokenMissing />;
  }

  const browsing = pinDropStep === 0;

  return (
    <>
      <Map
        ref={mapRef}
        {...mapProviderProps}
        initialViewState={{ longitude: 106.698, latitude: 10.772, zoom: 14 }}
        style={{ position: 'absolute', inset: 0 }}
        interactiveLayerIds={[PIN_LAYER_ID, CLUSTER_LAYER_ID]}
        onLoad={commitView}
        onMoveEnd={onMoveEnd}
        onClick={onClick}
      >
        <GeolocateControl
          position="bottom-right"
          trackUserLocation
          showUserHeading
        />
        {data && <PinsLayer data={data} />}
      </Map>

      {browsing && (
        <>
          <SearchPill />
          <FilterChips />
          <ProfileChip />
          {isMock && (
            <div className="absolute left-1/2 top-32 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-ink-900/85 px-3 py-1.5 text-xs text-white">
              Dữ liệu mẫu — bật Go backend để có dữ liệu thật
            </div>
          )}

          {/* FAB Ghim quán — linh hồn của app UGC, nổi trên vùng peek */}
          <button
            onClick={onFabClick}
            aria-label="Ghim quán mới"
            className="absolute bottom-[132px] right-3.5 z-30 grid size-14 place-items-center rounded-full bg-brand-600 text-3xl font-medium text-white shadow-fab transition-transform active:scale-95"
          >
            +
          </button>

          <BottomSheet onFocusQuan={focusQuan} />
          <PeekCard />
          <AiChat
            onFocusQuan={(q: AiQuanCard) =>
              focusQuan({
                ...q,
                status: 'active',
                cover_photo_url: null,
                my_vote: null,
              } as NearbyItem)
            }
          />
        </>
      )}

      <PinDropFlow getCenter={getCenter} onCreated={onCreated} />
    </>
  );
}

// Chip hồ sơ + Bảng tin góc phải trên
function ProfileChip() {
  const user = useAuthStore((s) => s.user);
  return (
    <div className="absolute right-3 top-4 z-20 flex items-center gap-1.5">
      <Link
        href="/bang-tin"
        title="Bảng tin quanh đây"
        className="grid size-10 place-items-center rounded-full bg-surface text-base shadow-card"
      >
        📰
      </Link>
      <ProfileChipInner user={user} />
    </div>
  );
}

function ProfileChipInner({
  user,
}: {
  user: ReturnType<typeof useAuthStore.getState>['user'];
}) {
  return (
    <Link
      href="/toi"
      className="flex items-center gap-1.5 rounded-full bg-surface px-3 py-2.5 text-[13px] font-bold text-ink-900 shadow-card"
    >
      {user ? (
        <>
          <span className="grid size-5 place-items-center rounded-full bg-brand-500 text-[11px] text-white">
            {(user.display_name ?? user.username).charAt(0).toUpperCase()}
          </span>
          {user.points}đ
        </>
      ) : (
        '👤'
      )}
    </Link>
  );
}

function parseSlugArray(v: unknown): string[] {
  if (Array.isArray(v)) return v as string[];
  if (typeof v === 'string') {
    try {
      const parsed = JSON.parse(v);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function TokenMissing() {
  return (
    <div className="grid h-dvh w-full place-items-center bg-cream p-6">
      <div className="max-w-sm rounded-card bg-surface p-6 text-center shadow-card">
        <div className="mb-2 text-3xl">🗺️</div>
        <h2 className="mb-2 font-bold text-ink-900">Thiếu Mapbox token</h2>
        <p className="text-sm leading-relaxed text-ink-500">
          Tạo file <code className="rounded bg-brand-50 px-1">.env.local</code>{' '}
          (copy từ env.local.example) và điền{' '}
          <code className="rounded bg-brand-50 px-1">NEXT_PUBLIC_MAPBOX_TOKEN</code>{' '}
          — lấy free tại account.mapbox.com, rồi chạy lại{' '}
          <code className="rounded bg-brand-50 px-1">npm run dev</code>.
        </p>
        <p className="mt-3 text-xs leading-relaxed text-ink-500">
          Không muốn đăng ký Mapbox? Mở{' '}
          <code className="rounded bg-brand-50 px-1">src/lib/mapgl.ts</code> đổi
          về <code className="rounded bg-brand-50 px-1">./mapgl.maplibre</code> —
          MapLibre + OpenFreeMap chạy không cần token.
        </p>
      </div>
    </div>
  );
}
