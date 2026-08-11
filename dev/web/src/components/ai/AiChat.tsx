'use client';

import { useState } from 'react';

import { askAi } from '@/lib/api';
import type { AiQuanCard } from '@/lib/types';
import { useMapStore } from '@/stores/mapStore';

// Trợ lý FoodMap (Phase 3 — RAG): trả lời ≤2 câu + thẻ quán, chạm thẻ →
// bay về map focus pin. AI luôn kết nối ngược về bản đồ (nguyên tắc kit).
const SUGGESTIONS = [
  'Trưa nay ăn gì quanh đây?',
  'Quán nhậu nào đông vui?',
  'Cà phê yên tĩnh để làm việc?',
];

interface Msg {
  role: 'user' | 'ai';
  text: string;
  quan?: AiQuanCard[];
}

interface Props {
  onFocusQuan: (card: AiQuanCard) => void;
}

export default function AiChat({ onFocusQuan }: Props) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const center = useMapStore((s) => s.center);

  const send = async (q: string) => {
    const question = q.trim();
    if (!question || busy || !center) return;
    setInput('');
    setMsgs((m) => [...m, { role: 'user', text: question }]);
    setBusy(true);
    try {
      const res = await askAi(question, center);
      setMsgs((m) => [...m, { role: 'ai', text: res.answer, quan: res.quan }]);
    } catch {
      setMsgs((m) => [
        ...m,
        { role: 'ai', text: 'Mình chưa kết nối được backend — bật Go API rồi hỏi lại nhé.' },
      ]);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        aria-label="Hỏi Trợ lý FoodMap"
        className="absolute bottom-[196px] right-3.5 z-30 grid size-12 place-items-center rounded-full bg-surface text-xl shadow-card transition-transform active:scale-95"
      >
        ✨
      </button>
    );
  }

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-cream">
      <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-3">
        <div>
          <p className="font-bold text-ink-900">✨ Trợ lý FoodMap</p>
          <p className="text-xs text-ink-300">Hỏi bằng lời — trả lời bằng quán thật quanh bạn</p>
        </div>
        <button
          onClick={() => setOpen(false)}
          className="grid size-9 place-items-center rounded-full text-ink-300 hover:bg-cream"
          aria-label="Đóng"
        >
          ✕
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {msgs.length === 0 && (
          <div className="flex flex-col items-start gap-2">
            <p className="mb-1 text-sm text-ink-500">Thử hỏi:</p>
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                onClick={() => void send(s)}
                className="rounded-full border border-line bg-surface px-3.5 py-2 text-sm text-ink-900 shadow-card"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {msgs.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="mb-3 flex justify-end">
              <div className="max-w-[85%] rounded-card rounded-br-md bg-brand-600 px-3.5 py-2.5 text-[15px] text-white">
                {m.text}
              </div>
            </div>
          ) : (
            <div key={i} className="mb-3">
              <div className="max-w-[90%] rounded-card rounded-bl-md bg-surface px-3.5 py-2.5 text-[15px] leading-relaxed text-ink-900 shadow-card">
                {m.text}
              </div>
              {(m.quan ?? []).slice(0, 3).map((q) => (
                <button
                  key={q.id}
                  onClick={() => {
                    setOpen(false);
                    onFocusQuan(q);
                  }}
                  className="mt-2 flex w-[90%] items-center justify-between gap-2 rounded-card border border-line bg-surface p-3 text-left"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink-900">{q.name}</p>
                    <p className="text-xs text-ink-500">
                      {q.percent_khen !== null ? `▲ ${q.percent_khen}% khen · ` : ''}
                      cách {q.distance_m}m · {q.is_open ? 'đang mở' : 'đã đóng'}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-brand-700">
                    Xem trên bản đồ →
                  </span>
                </button>
              ))}
            </div>
          ),
        )}
        {busy && <p className="text-sm text-ink-300">Đang nghĩ…</p>}
      </div>

      <div className="flex gap-2 border-t border-line bg-surface p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void send(input)}
          placeholder="Đói quá, quanh đây có gì ngon mà rẻ?"
          className="flex-1 rounded-full border border-line px-4 py-2.5 text-[15px] text-ink-900 placeholder:text-ink-300 focus:outline-none focus-visible:outline-2 focus-visible:outline-brand-500"
        />
        <button
          onClick={() => void send(input)}
          disabled={busy || !input.trim()}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-600 text-white shadow-fab disabled:opacity-50"
          aria-label="Gửi"
        >
          ➤
        </button>
      </div>
    </div>
  );
}
