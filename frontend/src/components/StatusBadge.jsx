export function StatusBadge({ status, kickoffAt, timeTba = false }) {
  if (status === 'FIRST_HALF') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-rose-400 ring-1 ring-rose-500/40">
        <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
        Live • 1st Half
      </span>
    );
  }
  if (status === 'HALF_TIME') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300 ring-1 ring-amber-500/40">
        Half Time
      </span>
    );
  }
  if (status === 'SECOND_HALF') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-rose-400 ring-1 ring-rose-500/40">
        <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
        Live • 2nd Half
      </span>
    );
  }
  if (status === 'FULL_TIME') {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-500/30">
        Full Time
      </span>
    );
  }

  const timeLabel = timeTba
    ? 'Time TBA'
    : kickoffAt
    ? new Date(kickoffAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true })
    : 'Scheduled';
  return (
    <span className="inline-flex items-center rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-300 ring-1 ring-slate-700">
      {timeLabel}
    </span>
  );
}

export function isLiveStatus(status) {
  return status === 'FIRST_HALF' || status === 'HALF_TIME' || status === 'SECOND_HALF';
}
