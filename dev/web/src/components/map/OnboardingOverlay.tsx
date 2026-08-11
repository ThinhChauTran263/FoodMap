'use client';

import { useEffect, useState } from 'react';

// Onboarding 3 bước, BỎ QUA ĐƯỢC, không bắt tạo tài khoản (design kit mục 06:
// "B1 xin vị trí kèm giải thích lợi ích, B2 chọn món khoái khẩu, B3 vào map").
// Trạng thái lưu localStorage — chỉ hiện đúng 1 lần.
const FAVS = [
  ['bun-pho-mi', '🍜 Bún – Phở'],
  ['com', '🍚 Cơm'],
  ['lau', '🍲 Lẩu'],
  ['nuong-bbq', '🍢 Nướng'],
  ['an-vat', '🥟 Ăn vặt'],
  ['ca-phe', '🧋 Cà phê'],
  ['nhau', '🍻 Nhậu'],
  ['an-khuya', '🌙 Ăn khuya'],
] as const;

const DONE_KEY = 'fm_onboarded';
export const FAV_KEY = 'fm_favs';

export default function OnboardingOverlay() {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [show, setShow] = useState(false);
  const [favs, setFavs] = useState<string[]>([]);

  useEffect(() => {
    try {
      if (!localStorage.getItem(DONE_KEY)) setShow(true);
    } catch {
      /* private mode — bỏ qua */
    }
  }, []);

  if (!show) return null;

  const finish = () => {
    try {
      localStorage.setItem(DONE_KEY, '1');
      if (favs.length > 0) localStorage.setItem(FAV_KEY, favs.join(','));
    } catch {
      /* ignore */
    }
    setShow(false);
  };

  const askLocation = () => {
    // Chỉ kích hoạt prompt hệ thống — GeolocateControl trên map sẽ dùng quyền này
    navigator.geolocation?.getCurrentPosition(
      () => setStep(1),
      () => setStep(1), // từ chối vẫn đi tiếp — app không bắt buộc vị trí
      { timeout: 8000 },
    );
  };

  return (
    <div className="absolute inset-0 z-50 grid place-items-center bg-ink-900/55 p-5">
      <div className="w-full max-w-sm rounded-card bg-surface p-6 text-center shadow-card">
        {step === 0 && (
          <>
            <div className="mb-2 text-4xl">📍</div>
            <h2 className="text-lg font-extrabold text-ink-900">
              Quanh bạn có gì ngon?
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
              FoodMap cần vị trí để chỉ đúng quán ngon gần nhất — vỉa hè,
              hidden gem, do chính cộng đồng ghim. Không theo dõi, chỉ dùng
              lúc bạn mở bản đồ.
            </p>
            <button
              onClick={askLocation}
              className="mt-4 w-full rounded-full bg-brand-600 py-3 text-sm font-bold text-white shadow-fab"
            >
              Cho phép truy cập vị trí
            </button>
            <button
              onClick={() => setStep(1)}
              className="mt-2 text-sm text-ink-300"
            >
              Tự chọn khu vực trên bản đồ
            </button>
          </>
        )}

        {step === 1 && (
          <>
            <div className="mb-2 text-4xl">😋</div>
            <h2 className="text-lg font-extrabold text-ink-900">
              Bạn hảo món gì?
            </h2>
            <p className="mt-1 text-sm text-ink-500">Chọn vài món (bỏ qua được)</p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {FAVS.map(([slug, label]) => {
                const on = favs.includes(slug);
                return (
                  <button
                    key={slug}
                    onClick={() =>
                      setFavs((p) =>
                        on ? p.filter((s) => s !== slug) : [...p, slug],
                      )
                    }
                    className={
                      'rounded-chip px-3 py-2 text-[13px] font-medium ' +
                      (on
                        ? 'bg-ink-900 font-bold text-white'
                        : 'border border-line bg-surface text-ink-900')
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <button
              onClick={() => setStep(2)}
              className="mt-4 w-full rounded-full bg-brand-600 py-3 text-sm font-bold text-white shadow-fab"
            >
              Tiếp tục
            </button>
          </>
        )}

        {step === 2 && (
          <>
            <div className="mb-2 text-4xl">🍜</div>
            <h2 className="text-lg font-extrabold text-ink-900">Xong!</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-500">
              Chạm pin để xem quán · vote để cộng đồng tin nhau · thấy quán
              ngon chưa ai ghim thì bấm ＋ làm người đầu tiên. Không cần tài
              khoản cho tới khi bạn muốn đóng góp.
            </p>
            <button
              onClick={finish}
              className="mt-4 w-full rounded-full bg-brand-600 py-3 text-sm font-bold text-white shadow-fab"
            >
              Vào bản đồ
            </button>
          </>
        )}
      </div>
    </div>
  );
}
