'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import {
  createCollection,
  deleteCollection,
  fetchMyCollections,
  updateCollection,
} from '@/lib/api';
import { useUIStore } from '@/stores/uiStore';

// Quản lý bộ sưu tập — playlist cá nhân, bật công khai là có link chia sẻ
// (design kit: "Chia sẻ bộ sưu tập 'Ruột' → link công khai").
export default function CollectionsManager() {
  const toast = useUIStore((s) => s.toast);
  const qc = useQueryClient();
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);

  const cols = useQuery({
    queryKey: ['my-collections'],
    queryFn: fetchMyCollections,
    retry: false,
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['my-collections'] });

  const create = async () => {
    const name = newName.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      await createCollection(name);
      setNewName('');
      refresh();
      toast(`Đã tạo bộ "${name}"`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Không tạo được');
    } finally {
      setBusy(false);
    }
  };

  const togglePublic = async (id: string, isPublic: boolean, name: string) => {
    try {
      await updateCollection(id, { is_public: !isPublic });
      refresh();
      if (!isPublic) {
        const url = `${window.location.origin}/bo-suu-tap/${id}`;
        try {
          await navigator.clipboard.writeText(url);
          toast(`"${name}" đã công khai — link đã copy!`);
        } catch {
          toast(`"${name}" đã công khai — link: /bo-suu-tap/${id}`);
        }
      } else {
        toast(`"${name}" đã chuyển về riêng tư`);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Lỗi cập nhật');
    }
  };

  const remove = async (id: string, name: string) => {
    try {
      await deleteCollection(id);
      refresh();
      toast(`Đã xóa bộ "${name}"`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Không xóa được');
    }
  };

  return (
    <section className="mt-6">
      <h2 className="text-base font-bold text-ink-900">Bộ sưu tập</h2>

      {(cols.data?.items ?? []).map((col) => (
        <div
          key={col.id}
          className="mt-2 flex items-center justify-between gap-2 rounded-card border border-line bg-surface p-3"
        >
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-ink-900">
              {col.name}{' '}
              <span className="font-medium text-ink-300">· {col.item_count} quán</span>
            </p>
            {col.is_public && (
              <a
                href={`/bo-suu-tap/${col.id}`}
                className="text-xs font-medium text-brand-700 underline-offset-2 hover:underline"
              >
                🔗 Link công khai — bấm để xem
              </a>
            )}
          </div>
          <div className="flex shrink-0 gap-1.5">
            <button
              onClick={() => void togglePublic(col.id, col.is_public, col.name)}
              className={
                'rounded-full px-3 py-1.5 text-xs font-bold ' +
                (col.is_public
                  ? 'bg-leaf-50 text-leaf-600'
                  : 'border border-line text-ink-500')
              }
            >
              {col.is_public ? 'Công khai' : 'Riêng tư'}
            </button>
            <button
              onClick={() => void remove(col.id, col.name)}
              aria-label={`Xóa bộ ${col.name}`}
              className="rounded-full border border-line px-2.5 py-1.5 text-xs text-ink-300"
            >
              ✕
            </button>
          </div>
        </div>
      ))}

      <div className="mt-2.5 flex gap-2">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void create()}
          maxLength={60}
          placeholder='Tạo bộ mới: "Hẹn hò", "Ăn sập Q.4"…'
          className="flex-1 rounded-chip border border-line bg-surface px-3.5 py-2.5 text-sm text-ink-900 placeholder:text-ink-300"
        />
        <button
          onClick={() => void create()}
          disabled={busy || !newName.trim()}
          className="rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-white shadow-fab disabled:opacity-50"
        >
          Tạo
        </button>
      </div>
    </section>
  );
}
