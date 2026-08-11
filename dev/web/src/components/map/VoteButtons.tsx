'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { AuthRequiredError, deleteVote, putVote } from '@/lib/api';
import type { DownvoteReason, VoteResponse } from '@/lib/types';
import { useAuthStore } from '@/stores/authStore';
import { useUIStore } from '@/stores/uiStore';

// UX Vote theo kit: 1 chạm không rào cản (chưa login → giữ hành động + mở
// login sheet), phản hồi optimistic <100ms, downvote bung 4 chip lý do
// (chọn 1, bỏ qua được), hiện "% khen" thay điểm trừ.
const REASONS: { key: DownvoteReason; label: string }[] = [
  { key: 'het_ban', label: 'Hết bán' },
  { key: 'dat_hon_niem_yet', label: 'Đắt hơn niêm yết' },
  { key: 'khong_ngon', label: 'Không ngon' },
  { key: 'chat_luong_tut', label: 'Chất lượng tụt' },
];

interface Props {
  quanId: string;
  initialMyVote: 1 | -1 | null;
  initialPercent: number | null;
  initialCount: number;
  compact?: boolean;
}

export default function VoteButtons({
  quanId,
  initialMyVote,
  initialPercent,
  initialCount,
  compact = false,
}: Props) {
  const [myVote, setMyVote] = useState<1 | -1 | null>(initialMyVote);
  const [percent, setPercent] = useState(initialPercent);
  const [count, setCount] = useState(initialCount);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const toast = useUIStore((s) => s.toast);
  const openLogin = useUIStore((s) => s.openLogin);
  const qc = useQueryClient();

  const reconcile = (res: VoteResponse) => {
    setMyVote(res.my_vote);
    setPercent(res.percent_khen);
    setCount(res.vote_count);
    // pin trên map + list nearby dùng số liệu này → cho refetch nền
    qc.invalidateQueries({ queryKey: ['quan'] });
    qc.invalidateQueries({ queryKey: ['nearby'] });
    if (res.points_awarded > 0) {
      toast(`+${res.points_awarded} điểm Thổ địa!`);
    }
  };

  const send = async (value: 1 | -1, reason?: DownvoteReason) => {
    if (busy) return;
    setReasonOpen(false);

    // Chưa đăng nhập → giữ hành động, mở login sheet (replay sau)
    if (!useAuthStore.getState().accessToken) {
      useAuthStore.getState().setPending({ type: 'vote', quanId, value, reason });
      openLogin();
      return;
    }

    const prev = myVote;
    setMyVote(value === prev ? null : value); // optimistic đổi màu ngay
    setBusy(true);
    try {
      const res =
        value === prev ? await deleteVote(quanId) : await putVote(quanId, { value, reason });
      reconcile(res);
    } catch (e) {
      setMyVote(prev); // rollback
      if (e instanceof AuthRequiredError) {
        useAuthStore.getState().setPending({ type: 'vote', quanId, value, reason });
        openLogin();
      } else {
        toast('Không gửi được vote — kiểm tra mạng/backend');
      }
    } finally {
      setBusy(false);
    }
  };

  const onDownClick = () => {
    if (myVote === -1) {
      void send(-1); // bấm lại ▼ = bỏ vote
    } else {
      setReasonOpen((v) => !v); // bung chip lý do (đúng spec kit)
    }
  };

  const pad = compact ? 'px-3 py-1.5 text-[13px]' : 'px-4 py-2 text-sm';

  return (
    <div className="relative">
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => void send(1)}
          className={
            `${pad} rounded-full font-bold transition-transform active:scale-95 ` +
            (myVote === 1
              ? 'bg-up text-white shadow-card'
              : 'border-[1.5px] border-line bg-surface text-up')
          }
        >
          ▲ {percent !== null ? `${percent}%` : 'Ngon'}
          {!compact && count > 0 && (
            <span className="ml-1 font-medium opacity-80">({count})</span>
          )}
        </button>

        <button
          onClick={onDownClick}
          aria-label="Downvote"
          className={
            `${pad} rounded-full font-bold transition-transform active:scale-95 ` +
            (myVote === -1
              ? 'bg-down text-white shadow-card'
              : 'border-[1.5px] border-line bg-surface text-ink-300')
          }
        >
          ▼
        </button>
      </div>

      {reasonOpen && (
        <div className="absolute bottom-full right-0 z-10 mb-2 w-56 rounded-card border border-line bg-surface p-2 shadow-card">
          <p className="px-1.5 pb-1.5 text-xs font-medium text-ink-500">
            Có gì chưa ổn? (chọn 1 — giúp cộng đồng)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {REASONS.map((r) => (
              <button
                key={r.key}
                onClick={() => void send(-1, r.key)}
                className="rounded-full border border-line px-2.5 py-1 text-xs text-ink-900 hover:bg-brand-50"
              >
                {r.label}
              </button>
            ))}
            <button
              onClick={() => void send(-1)}
              className="rounded-full px-2.5 py-1 text-xs text-ink-300"
            >
              Bỏ qua
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
