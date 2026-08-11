'use client';

import VoteButtons from '@/components/map/VoteButtons';
import ReportSheet from './ReportSheet';
import SaveButton from './SaveButton';

// Cụm hành động trên trang chi tiết — client island trong Server Component.
interface Props {
  quanId: string;
  lat: number;
  lng: number;
  myVote: 1 | -1 | null;
  percentKhen: number | null;
  voteCount: number;
}

export default function DetailActions({
  quanId,
  lat,
  lng,
  myVote,
  percentKhen,
  voteCount,
}: Props) {
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-2">
        <VoteButtons
          key={quanId}
          quanId={quanId}
          initialMyVote={myVote}
          initialPercent={percentKhen}
          initialCount={voteCount}
        />
        <SaveButton quanId={quanId} />
        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-white shadow-fab"
        >
          Chỉ đường
        </a>
      </div>
      <div className="mt-3">
        <ReportSheet quanId={quanId} />
      </div>
    </div>
  );
}
