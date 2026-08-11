'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import {
  createQuan,
  fetchCategories,
  signUpload,
  uploadToCloudinary,
} from '@/lib/api';
import type { CreateQuanBody } from '@/lib/types';
import { useUIStore } from '@/stores/uiStore';

// Luồng "Ghim quán mới" 3 bước, mục tiêu ≤ 60 giây (spec design kit):
// B1 chọn vị trí bằng CROSSHAIR giữa màn (map trượt dưới tâm ngắm — chính xác
// hơn tap ngón tay) → B2 form 1 màn duy nhất, nhập liệu chủ yếu bằng chip
// → B3 thưởng ngay +10 điểm Thổ địa.
const PRICE_CHIPS = [
  { label: '≤20k', min: undefined, max: 20000 },
  { label: '20–50k', min: 20000, max: 50000 },
  { label: '50–100k', min: 50000, max: 100000 },
  { label: '100k+', min: 100000, max: undefined },
] as const;

interface Props {
  getCenter: () => [number, number] | null;
  onCreated: (lng: number, lat: number) => void;
}

export default function PinDropFlow({ getCenter, onCreated }: Props) {
  const step = useUIStore((s) => s.pinDropStep);
  const setStep = useUIStore((s) => s.setPinDropStep);
  const toast = useUIStore((s) => s.toast);
  const qc = useQueryClient();

  const [coords, setCoords] = useState<[number, number] | null>(null);
  const [name, setName] = useState('');
  const [slugs, setSlugs] = useState<string[]>([]);
  const [priceIdx, setPriceIdx] = useState<number | null>(null);
  const [review, setReview] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [awarded, setAwarded] = useState(0);

  const { data: catData } = useQuery({
    queryKey: ['categories'],
    queryFn: fetchCategories,
    staleTime: Infinity,
    enabled: step === 2,
  });

  if (step === 0) return null;

  const reset = () => {
    setStep(0);
    setCoords(null);
    setName('');
    setSlugs([]);
    setPriceIdx(null);
    setReview('');
    setFile(null);
    setError(null);
  };

  const submit = async () => {
    if (!coords) return;
    if (name.trim().length < 2) {
      setError('Tên quán tối thiểu 2 ký tự');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      // Ảnh (tùy chọn): ký + upload thẳng Cloudinary; backend chưa cấu hình
      // (501) thì bỏ qua ảnh, không chặn luồng
      let photos: CreateQuanBody['photos'];
      if (file) {
        try {
          const sig = await signUpload();
          photos = [await uploadToCloudinary(file, sig)];
        } catch (e) {
          const status = (e as { status?: number }).status;
          if (status === 501) {
            toast('Chưa cấu hình Cloudinary — đăng quán không kèm ảnh');
          } else {
            toast('Upload ảnh lỗi — đăng quán không kèm ảnh');
          }
        }
      }

      const price = priceIdx !== null ? PRICE_CHIPS[priceIdx] : null;
      const body: CreateQuanBody = {
        name: name.trim(),
        lng: coords[0],
        lat: coords[1],
        category_slugs: slugs.length > 0 ? slugs : undefined,
        price_min: price?.min,
        price_max: price?.max,
        first_review: review.trim()
          ? { content: review.trim() }
          : undefined,
        photos,
      };

      const res = await createQuan(body);
      setAwarded(res.points_awarded);
      qc.invalidateQueries({ queryKey: ['quan'] });
      qc.invalidateQueries({ queryKey: ['nearby'] });
      setStep(3);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không đăng được quán');
    } finally {
      setBusy(false);
    }
  };

  const chipCls = (active: boolean) =>
    'rounded-chip px-3 py-2 text-[13px] font-medium transition-transform active:scale-95 ' +
    (active
      ? 'bg-ink-900 font-bold text-white'
      : 'border border-line bg-surface text-ink-900');

  // ---- B1: crosshair chọn vị trí ----
  if (step === 1) {
    return (
      <div className="pointer-events-none absolute inset-0 z-40">
        {/* tâm ngắm giữa màn — map phía dưới vẫn kéo được */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full text-5xl drop-shadow-lg">
          📍
        </div>
        <div className="pointer-events-auto absolute inset-x-3 top-4 rounded-card bg-ink-900/85 p-3 text-center text-sm font-medium text-white">
          Kéo bản đồ để đưa tâm ngắm vào đúng vị trí quán
        </div>
        <div className="pointer-events-auto absolute inset-x-3 bottom-6 rounded-card bg-surface p-4 shadow-card">
          <p className="font-bold text-ink-900">Ghim tại đây?</p>
          <p className="mt-0.5 text-xs text-ink-500">
            {fmtCoords(getCenter())} — tọa độ lấy tự động từ tâm bản đồ
          </p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={reset}
              className="rounded-full border-[1.5px] border-line px-4 py-2.5 text-sm font-bold text-ink-500"
            >
              Hủy
            </button>
            <button
              onClick={() => {
                const c = getCenter();
                if (!c) return;
                setCoords(c);
                setStep(2);
              }}
              className="flex-1 rounded-full bg-brand-600 py-2.5 text-sm font-bold text-white shadow-fab"
            >
              Tiếp tục
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---- B2: form 1 màn duy nhất ----
  if (step === 2) {
    return (
      <div className="absolute inset-0 z-40 overflow-y-auto bg-cream p-4 pb-10">
        <div className="mb-4 flex items-center justify-between">
          <button onClick={() => setStep(1)} className="text-sm font-medium text-ink-500">
            ‹ Chọn lại vị trí
          </button>
          <span className="text-xs text-ink-300">Bước 2/3</span>
        </div>

        <h2 className="text-xl font-extrabold text-ink-900">Quán này bán gì?</h2>

        <label className="mt-4 block text-sm font-bold text-ink-900">
          Tên quán *
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="VD: Bún chả Cô Ba"
            autoFocus
            className="mt-1.5 w-full rounded-chip border border-line bg-surface px-3.5 py-2.5 text-[15px] font-normal text-ink-900 placeholder:text-ink-300"
          />
        </label>

        <p className="mt-4 text-sm font-bold text-ink-900">Loại quán (tối đa 3)</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {(catData?.items ?? []).map((c) => {
            const active = slugs.includes(c.slug);
            return (
              <button
                key={c.slug}
                onClick={() =>
                  setSlugs((prev) =>
                    active
                      ? prev.filter((s) => s !== c.slug)
                      : prev.length < 3
                        ? [...prev, c.slug]
                        : prev,
                  )
                }
                className={chipCls(active)}
              >
                {c.icon} {c.name}
              </button>
            );
          })}
          {!catData && (
            <span className="text-xs text-ink-300">
              (Danh mục tải từ backend — bật backend để chọn)
            </span>
          )}
        </div>

        <p className="mt-4 text-sm font-bold text-ink-900">Tầm giá / người</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {PRICE_CHIPS.map((p, i) => (
            <button
              key={p.label}
              onClick={() => setPriceIdx(priceIdx === i ? null : i)}
              className={chipCls(priceIdx === i)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <label className="mt-4 block text-sm font-bold text-ink-900">
          Một câu thật lòng <span className="font-normal text-ink-300">(không bắt buộc)</span>
          <textarea
            value={review}
            onChange={(e) => setReview(e.target.value)}
            placeholder='"Chả nướng than, đông trưa…"'
            rows={2}
            className="mt-1.5 w-full rounded-chip border border-line bg-surface px-3.5 py-2.5 text-[15px] font-normal text-ink-900 placeholder:text-ink-300"
          />
        </label>

        <label className="mt-4 block text-sm font-bold text-ink-900">
          Ảnh món <span className="font-normal text-ink-300">(không bắt buộc)</span>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="mt-1.5 block w-full text-sm text-ink-500 file:mr-3 file:rounded-full file:border-0 file:bg-brand-50 file:px-4 file:py-2 file:text-sm file:font-bold file:text-brand-700"
          />
        </label>

        {error && <p className="mt-3 text-sm text-down">{error}</p>}

        <button
          onClick={submit}
          disabled={busy}
          className="mt-5 w-full rounded-full bg-brand-600 py-3.5 text-[15px] font-bold text-white shadow-fab disabled:opacity-60"
        >
          {busy ? 'Đang đăng…' : 'Đăng quán'}
        </button>
        <p className="mt-2 text-center text-xs text-ink-300">
          Không có rating sao — cộng đồng sẽ vote để lo việc đó
        </p>
      </div>
    );
  }

  // ---- B3: thưởng ngay ----
  return (
    <div className="absolute inset-0 z-40 grid place-items-center bg-ink-900/50 p-6">
      <div className="w-full max-w-sm rounded-card bg-surface p-6 text-center shadow-card">
        <div className="mb-2 text-4xl">🎉</div>
        <h2 className="text-lg font-extrabold text-ink-900">
          Đã ghim! +{awarded} điểm Thổ địa
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
          Bạn là người đầu tiên ghim quán này. Quán đã hiện ngay trên bản đồ
          cộng đồng.
        </p>
        <button
          onClick={() => {
            const c = coords;
            reset();
            if (c) onCreated(c[0], c[1]);
          }}
          className="mt-4 w-full rounded-full bg-brand-600 py-3 text-sm font-bold text-white shadow-fab"
        >
          Xem trên bản đồ
        </button>
      </div>
    </div>
  );
}

function fmtCoords(c: [number, number] | null): string {
  if (!c) return '—';
  return `${c[1].toFixed(5)}, ${c[0].toFixed(5)}`;
}
