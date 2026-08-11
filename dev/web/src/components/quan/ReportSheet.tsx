'use client';

import { useState } from 'react';

import { AuthRequiredError, createReport } from '@/lib/api';
import type { ReportReason } from '@/lib/types';
import { useUIStore } from '@/stores/uiStore';

// Màn "Có gì chưa đúng?" (Forms trong design kit) — radio 1 chạm, 5 lý do.
// Đủ 3 báo cáo trùng → backend tự gắn cờ quán (trigger DB đã test).
const REASONS: { key: ReportReason; label: string; hint?: string }[] = [
  { key: 'dong_cua_han', label: 'Đã đóng cửa hẳn', hint: 'Quán nghỉ bán vĩnh viễn' },
  { key: 'sai_vi_tri', label: 'Sai vị trí trên bản đồ' },
  { key: 'sai_gio_mo_cua', label: 'Sai giờ mở cửa' },
  { key: 'gia_thay_doi', label: 'Giá đã thay đổi' },
  { key: 'noi_dung_khong_phu_hop', label: 'Ảnh/nội dung không phù hợp' },
];

export default function ReportSheet({ quanId }: { quanId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useUIStore((s) => s.toast);
  const openLogin = useUIStore((s) => s.openLogin);

  const submit = async () => {
    if (!reason || busy) return;
    setBusy(true);
    try {
      const res = await createReport(quanId, {
        reason,
        note: note.trim() || undefined,
      });
      setOpen(false);
      setReason(null);
      setNote('');
      toast(
        res.restaurant_status === 'flagged'
          ? 'Đã gửi — quán vừa bị gắn cờ chờ kiểm duyệt'
          : 'Cảm ơn bạn — báo cáo đã được ghi nhận',
      );
    } catch (e) {
      if (e instanceof AuthRequiredError) {
        openLogin();
      } else {
        const msg = e instanceof Error ? e.message : 'Không gửi được báo cáo';
        toast(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="text-sm font-medium text-ink-300 underline-offset-2 hover:underline"
      >
        Có gì chưa đúng? Báo cho cộng đồng →
      </button>
    );
  }

  return (
    <div className="rounded-card border border-line bg-surface p-4">
      <p className="font-bold text-ink-900">Có gì chưa đúng?</p>
      <div className="mt-2.5 flex flex-col gap-1.5">
        {REASONS.map((r) => (
          <label
            key={r.key}
            className={
              'flex cursor-pointer items-center gap-2.5 rounded-chip border px-3 py-2.5 text-sm ' +
              (reason === r.key
                ? 'border-brand-500 bg-brand-50 font-bold text-brand-700'
                : 'border-line text-ink-900')
            }
          >
            <input
              type="radio"
              name="report-reason"
              checked={reason === r.key}
              onChange={() => setReason(r.key)}
              className="accent-brand-600"
            />
            <span>
              {r.label}
              {r.hint && (
                <span className="block text-xs font-normal text-ink-300">{r.hint}</span>
              )}
            </span>
          </label>
        ))}
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Ghi chú thêm (tùy chọn)…"
        rows={2}
        className="mt-2.5 w-full rounded-chip border border-line px-3 py-2 text-sm text-ink-900 placeholder:text-ink-300"
      />
      <div className="mt-3 flex gap-2">
        <button
          onClick={() => setOpen(false)}
          className="rounded-full border-[1.5px] border-line px-4 py-2 text-sm font-bold text-ink-500"
        >
          Đóng
        </button>
        <button
          onClick={submit}
          disabled={!reason || busy}
          className="flex-1 rounded-full bg-ink-900 py-2 text-sm font-bold text-white disabled:opacity-50"
        >
          {busy ? 'Đang gửi…' : 'Gửi báo cáo'}
        </button>
      </div>
    </div>
  );
}
