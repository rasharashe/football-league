import { Award } from 'lucide-react';
import { assetUrl } from '../api';

export function SponsorsSection({ sponsors, compact = false, variant = 'grid' }) {
  if (!sponsors || sponsors.length === 0) return null;

  if (compact) {
    return (
      <div className="border-t border-slate-800/80 bg-[#061526] py-4 px-4">
        <div className="mx-auto max-w-5xl flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">
            Official Sponsors
          </span>
          {sponsors.map((sp) => (
            <div key={sp.id} className="flex items-center gap-2 text-xs text-slate-300">
              {sp.logo_url ? (
                <img
                  src={assetUrl(sp.logo_url)}
                  alt={sp.name}
                  className="h-5 w-5 rounded object-contain bg-white/90 p-0.5"
                />
              ) : (
                <Award className="h-3.5 w-3.5 text-teal-400" />
              )}
              <span className="font-medium">{sp.name}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Sleek top horizontal partner strip (great above matches without pushing content down)
  if (variant === 'banner') {
    return (
      <section className="rounded-2xl border border-[#097379]/30 bg-[#082038]/60 px-4 py-3">
        <div className="flex items-center gap-3 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 shrink-0 pr-2 border-r border-slate-700/80">
            <Award className="h-3.5 w-3.5 text-teal-400" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-teal-300">
              Sponsors
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {sponsors.map((sp) => (
              <div
                key={sp.id}
                className="flex items-center gap-2 rounded-xl border border-slate-700/60 bg-slate-950/70 px-3 py-1.5 shrink-0"
              >
                {sp.logo_url ? (
                  <img
                    src={assetUrl(sp.logo_url)}
                    alt={sp.name}
                    className="h-6 w-6 rounded-md object-contain bg-white p-0.5 shrink-0"
                  />
                ) : (
                  <div className="h-6 w-6 rounded-md bg-[#097379]/30 ring-1 ring-teal-400/30 flex items-center justify-center text-teal-200 font-bold text-[10px] shrink-0">
                    {sp.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="leading-tight">
                  <div className="text-xs font-semibold text-white whitespace-nowrap">{sp.name}</div>
                  {sp.tagline && (
                    <div className="text-[10px] text-slate-400 whitespace-nowrap">{sp.tagline}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-[#082038]/80 to-slate-900/70 p-4 sm:p-5">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Award className="h-4 w-4 text-teal-400" />
          <h2 className="text-xs font-bold uppercase tracking-widest text-teal-300">
            Tournament Sponsors
          </h2>
        </div>
        <span className="text-[11px] text-slate-400">Supporting Focus Football League</span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {sponsors.map((sp) => (
          <div
            key={sp.id}
            className="flex items-center gap-3 rounded-xl border border-slate-800/90 bg-slate-950/70 p-3 hover:border-teal-500/40 transition"
          >
            {sp.logo_url ? (
              <img
                src={assetUrl(sp.logo_url)}
                alt={sp.name}
                className="h-11 w-11 rounded-lg object-contain bg-white p-1 shrink-0"
              />
            ) : (
              <div className="h-11 w-11 rounded-lg bg-[#097379]/25 ring-1 ring-teal-500/30 flex items-center justify-center text-teal-300 font-bold text-sm shrink-0">
                {sp.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">{sp.name}</div>
              {sp.tagline && (
                <div className="text-[11px] text-slate-400 truncate">{sp.tagline}</div>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
