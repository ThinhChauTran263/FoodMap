'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import {
  fetchAdminReports,
  fetchAdminRestaurants,
  fetchAdminStats,
  fetchAdminUsers,
  resolveAdminReport,
  setAdminRestaurantStatus,
  updateAdminUser,
} from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { useUIStore } from '@/stores/uiStore';

// Admin đúng triết lý kit: "cộng đồng tự vận hành, admin chỉ xử lý ngoại lệ".
// 3 tab = 3 màn trong design: Kiểm duyệt · Quản lý quán · Người dùng.
// Nâng quyền: UPDATE users SET role='admin' WHERE username='...';
const REASON_LABELS: Record<string, string> = {
  dong_cua_han: 'Đã đóng cửa hẳn',
  sai_vi_tri: 'Sai vị trí',
  sai_gio_mo_cua: 'Sai giờ mở cửa',
  gia_thay_doi: 'Giá thay đổi',
  noi_dung_khong_phu_hop: 'Nội dung không phù hợp',
};

type Tab = 'reports' | 'quan' | 'users';

export default function AdminPage() {
  const user = useAuthStore((s) => s.user);
  const openLogin = useUIStore((s) => s.openLogin);
  const [tab, setTab] = useState<Tab>('reports');

  const stats = useQuery({
    queryKey: ['admin-stats'],
    enabled: !!user,
    queryFn: fetchAdminStats,
    retry: false,
  });

  const forbidden = (stats.error as { status?: number } | null)?.status === 403;

  return (
    <main className="mx-auto min-h-dvh max-w-3xl bg-cream px-4 pb-16 pt-4">
      <div className="flex items-center justify-between">
        <Link href="/" className="text-sm font-medium text-ink-500">
          ‹ Bản đồ
        </Link>
        <h1 className="text-lg font-extrabold text-ink-900">FoodMap Admin</h1>
      </div>

      {!user && (
        <div className="mt-10 text-center">
          <p className="text-sm text-ink-500">Cần đăng nhập bằng tài khoản quản trị.</p>
          <button
            onClick={openLogin}
            className="mt-3 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-bold text-white shadow-fab"
          >
            Đăng nhập
          </button>
        </div>
      )}

      {user && forbidden && (
        <div className="mt-8 rounded-card border border-line bg-surface p-5 text-sm text-ink-500">
          Tài khoản <b className="text-ink-900">@{user.username}</b> chưa có quyền quản trị.
          Chạy trong psql:
          <code className="mt-2 block rounded-chip bg-cream p-2.5 text-xs">
            UPDATE users SET role=&apos;admin&apos; WHERE username=&apos;{user.username}&apos;;
          </code>
        </div>
      )}

      {stats.data && (
        <>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <Stat label="Quán" value={stats.data.restaurants} sub={`+${stats.data.restaurants_new_30d}/30 ngày`} />
            <Stat label="Người dùng" value={stats.data.users} />
            <Stat label="Lượt vote" value={stats.data.votes} />
            <Stat label="Báo cáo chờ" value={stats.data.pending_reports} hot={stats.data.pending_reports > 0} />
            <Stat label="Quán gắn cờ" value={stats.data.flagged_restaurants} hot={stats.data.flagged_restaurants > 0} />
          </div>

          <div className="mt-5 flex gap-2">
            {(
              [
                ['reports', 'Kiểm duyệt'],
                ['quan', 'Quán ăn'],
                ['users', 'Người dùng'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={
                  'rounded-full px-4 py-2 text-sm font-bold ' +
                  (tab === key ? 'bg-ink-900 text-white' : 'border border-line text-ink-500')
                }
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'reports' && <ReportsTab />}
          {tab === 'quan' && <QuanTab />}
          {tab === 'users' && <UsersTab myId={user?.id ?? ''} />}
        </>
      )}
    </main>
  );
}

// ---------------------------------------------------------------- Kiểm duyệt

function ReportsTab() {
  const toast = useUIStore((s) => s.toast);
  const qc = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);

  const reports = useQuery({
    queryKey: ['admin-reports'],
    queryFn: fetchAdminReports,
    retry: false,
  });

  const resolve = async (id: string, action: 'confirmed' | 'dismissed') => {
    setBusyId(id);
    try {
      const res = await resolveAdminReport(id, action);
      toast(
        action === 'confirmed'
          ? `Đã xác nhận — quán chuyển: ${res.restaurant_status}`
          : 'Đã bỏ qua báo cáo',
      );
      qc.invalidateQueries({ queryKey: ['admin-reports'] });
      qc.invalidateQueries({ queryKey: ['admin-stats'] });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Lỗi xử lý');
    } finally {
      setBusyId(null);
    }
  };

  const items = reports.data?.items ?? [];
  return (
    <section className="mt-4">
      {items.length === 0 && (
        <p className="text-sm text-ink-300">Sạch sẽ — cộng đồng đang tự vận hành tốt 🎉</p>
      )}
      {items.map((rp) => (
        <div key={rp.id} className="mb-2.5 rounded-card border border-line bg-surface p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/quan/${rp.restaurant_id}`}
              className="font-bold text-ink-900 underline-offset-2 hover:underline"
            >
              {rp.restaurant_name}
            </Link>
            <span className="rounded-full bg-[#FDECEF] px-2 py-0.5 text-xs font-medium text-down">
              {REASON_LABELS[rp.reason] ?? rp.reason}
              {rp.same_reason_count > 1 && ` ×${rp.same_reason_count}`}
            </span>
            {rp.restaurant_status === 'flagged' && (
              <span className="rounded-full bg-[#FFF4DE] px-2 py-0.5 text-xs font-medium text-[#8F5A00]">
                đang gắn cờ
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-ink-300">
            bởi @{rp.reported_by} · {new Date(rp.created_at).toLocaleString('vi-VN')}
            {rp.note && <> · &quot;{rp.note}&quot;</>}
          </p>
          <div className="mt-2.5 flex gap-2">
            <button
              disabled={busyId === rp.id}
              onClick={() => void resolve(rp.id, 'confirmed')}
              className="rounded-full bg-ink-900 px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-50"
            >
              Xác nhận đúng
            </button>
            <button
              disabled={busyId === rp.id}
              onClick={() => void resolve(rp.id, 'dismissed')}
              className="rounded-full border border-line px-3.5 py-1.5 text-xs font-bold text-ink-500 disabled:opacity-50"
            >
              Bỏ qua
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}

// -------------------------------------------------------------- Quản lý quán

function QuanTab() {
  const toast = useUIStore((s) => s.toast);
  const qc = useQueryClient();
  const [status, setStatus] = useState('');

  const quan = useQuery({
    queryKey: ['admin-quan', status],
    queryFn: () => fetchAdminRestaurants(status),
    retry: false,
  });

  const setSt = async (id: string, st: 'active' | 'flagged' | 'hidden') => {
    try {
      await setAdminRestaurantStatus(id, st);
      toast(`Quán → ${st}`);
      qc.invalidateQueries({ queryKey: ['admin-quan'] });
      qc.invalidateQueries({ queryKey: ['admin-stats'] });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Lỗi xử lý');
    }
  };

  return (
    <section className="mt-4">
      <div className="flex gap-1.5">
        {(
          [
            ['', 'Tất cả'],
            ['active', 'Hoạt động'],
            ['flagged', 'Gắn cờ'],
            ['hidden', 'Đã ẩn'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setStatus(key)}
            className={
              'rounded-chip px-3 py-1.5 text-xs font-medium ' +
              (status === key ? 'bg-ink-900 text-white' : 'border border-line text-ink-500')
            }
          >
            {label}
          </button>
        ))}
      </div>

      {(quan.data?.items ?? []).map((r) => (
        <div key={r.id} className="mt-2.5 rounded-card border border-line bg-surface p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/quan/${r.id}`}
              className="font-bold text-ink-900 underline-offset-2 hover:underline"
            >
              {r.name}
            </Link>
            <StatusBadge status={r.status} />
            {r.pending_reports > 0 && (
              <span className="rounded-full bg-[#FDECEF] px-2 py-0.5 text-xs text-down">
                {r.pending_reports} báo cáo chờ
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-ink-300">
            {r.address ?? '—'} · ▲{r.upvote_count} ▼{r.downvote_count} · {r.review_count} review
            {r.created_by && <> · bởi @{r.created_by}</>}
          </p>
          <div className="mt-2 flex gap-1.5">
            {r.status !== 'active' && (
              <ActBtn onClick={() => void setSt(r.id, 'active')}>Kích hoạt lại</ActBtn>
            )}
            {r.status !== 'hidden' && (
              <ActBtn danger onClick={() => void setSt(r.id, 'hidden')}>Ẩn quán</ActBtn>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}

// --------------------------------------------------------------- Người dùng

function UsersTab({ myId }: { myId: string }) {
  const toast = useUIStore((s) => s.toast);
  const qc = useQueryClient();

  const users = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => fetchAdminUsers(),
    retry: false,
  });

  const update = async (id: string, body: { is_active?: boolean; role?: 'user' | 'moderator' | 'admin' }) => {
    try {
      await updateAdminUser(id, body);
      toast('Đã cập nhật');
      qc.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Lỗi xử lý (chỉ admin thật mới sửa được)');
    }
  };

  return (
    <section className="mt-4">
      {(users.data?.items ?? []).map((u) => (
        <div key={u.id} className="mb-2.5 rounded-card border border-line bg-surface p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-ink-900">@{u.username}</span>
            {u.role !== 'user' && (
              <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700">
                {u.role}
              </span>
            )}
            {!u.is_active && (
              <span className="rounded-full bg-[#F1EBE4] px-2 py-0.5 text-xs text-closed">
                đã khoá
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-ink-300">
            {u.email ?? u.phone ?? '—'} · {u.points} điểm · {u.quan_count} quán · {u.vote_count} vote
          </p>
          {u.id !== myId && (
            <div className="mt-2 flex gap-1.5">
              {u.is_active ? (
                <ActBtn danger onClick={() => void update(u.id, { is_active: false })}>
                  Khoá tài khoản
                </ActBtn>
              ) : (
                <ActBtn onClick={() => void update(u.id, { is_active: true })}>Mở khoá</ActBtn>
              )}
              {u.role === 'user' ? (
                <ActBtn onClick={() => void update(u.id, { role: 'moderator' })}>
                  Cấp moderator
                </ActBtn>
              ) : (
                u.role === 'moderator' && (
                  <ActBtn onClick={() => void update(u.id, { role: 'user' })}>Gỡ moderator</ActBtn>
                )
              )}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

// ------------------------------------------------------------------- helpers

function Stat({ label, value, sub, hot }: { label: string; value: number; sub?: string; hot?: boolean }) {
  return (
    <div
      className={
        'rounded-card border p-3 ' + (hot ? 'border-brand-500 bg-brand-50' : 'border-line bg-surface')
      }
    >
      <p className="text-2xl font-extrabold text-ink-900 tabular-nums">{value}</p>
      <p className="text-xs text-ink-500">{label}</p>
      {sub && <p className="text-[11px] text-leaf-600">{sub}</p>}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    active: ['bg-leaf-50 text-leaf-600', 'hoạt động'],
    flagged: ['bg-[#FFF4DE] text-[#8F5A00]', 'gắn cờ'],
    hidden: ['bg-[#F1EBE4] text-closed', 'đã ẩn'],
  };
  const [cls, label] = map[status] ?? ['bg-cream text-ink-500', status];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{label}</span>;
}

function ActBtn({
  children,
  onClick,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={
        'rounded-full px-3 py-1.5 text-xs font-bold ' +
        (danger
          ? 'border border-down/40 text-down'
          : 'border border-line text-ink-500')
      }
    >
      {children}
    </button>
  );
}
