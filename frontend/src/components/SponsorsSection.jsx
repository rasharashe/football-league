import { Award } from 'lucide-react';
import { assetUrl } from '../api';

function SponsorPill({ sp, compact = false }) {
  return (
    <div
      className={`flex items-center shrink-0 rounded-xl border border-slate-700/60 bg-slate-900/75 transition hover:border-teal-500/40 ${
        compact ? 'gap-2 px-3 py-1.5' : 'gap-2.5 px-3 py-1.5 bg-slate-950/75'
      }`}
    >
      {sp.logo_url ? (
        <img
          src={assetUrl(sp.logo_url)}
          alt={sp.name}
          className={`${
            compact ? 'h-5 w-5' : 'h-6 w-6'
          } rounded-md object-contain bg-white p-0.5 shrink-0`}
        />
      ) : (
        <div
          className={`${
            compact ? 'h-5 w-5 text-[9px]' : 'h-6 w-6 text-[10px]'
          } rounded-md bg-[#097379]/30 ring-1 ring-teal-400/30 flex items-center justify-center text-teal-200 font-bold shrink-0`}
        >
          {sp.name.slice(0, 2).toUpperCase()}
        </div>
      )}
      <div className="leading-tight">
        <div
          className={`${
            compact ? 'text-[11px] font-semibold text-slate-200' : 'text-xs font-semibold text-white'
          } whitespace-nowrap`}
        >
          {sp.name}
        </div>
        {!compact && sp.tagline && (
          <div className="text-[10px] text-slate-400 whitespace-nowrap">{sp.tagline}</div>
        )}
      </div>
    </div>
  );
}

export function SponsorsSection({ sponsors, compact = false, variant = 'grid' }) {
  if (!sponsors || sponsors.length === 0) return null;

  const durationSeconds = Math.max(20, sponsors.length * 3.5);
  const shouldScroll = sponsors.length > 3;

  // Persistent compact footer: dedicated centered label + single-row auto-scrolling strip
  if (compact) {
    return (
      <div className="border-t border-slate-800/80 bg-[#061526] py-4 px-4">
        <div className="mx-auto max-w-5xl space-y-2.5">
          <div className="flex items-center justify-center gap-3">
            <span className="h-px flex-1 max-w-[60px] bg-slate-800" />
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
              <Award className="h-3 w-3 text-teal-400" />
              Official Sponsors
            </span>
            <span className="h-px flex-1 max-w-[60px] bg-slate-800" />
          </div>

          {shouldScroll ? (
            <div
              className="sponsor-marquee-wrapper sponsor-marquee-mask no-scrollbar overflow-hidden"
              style={{ '--marquee-duration': `${durationSeconds}s` }}
            >
              <div className="sponsor-marquee-track">
                <div className="flex items-center gap-2.5 pr-2.5">
                  {sponsors.map((sp) => (
                    <SponsorPill key={sp.id} sp={sp} compact />
                  ))}
                </div>
                <div
                  className="sponsor-marquee-dup flex items-center gap-2.5 pr-2.5"
                  aria-hidden="true"
                >
                  {sponsors.map((sp) => (
                    <SponsorPill key={`dup-${sp.id}`} sp={sp} compact />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {sponsors.map((sp) => (
                <SponsorPill key={sp.id} sp={sp} compact />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Sleek top horizontal partner strip (above matches, stays 1 clean row)
  if (variant === 'banner') {
    return (
      <section className="rounded-2xl border border-[#097379]/30 bg-[#082038]/60 px-3.5 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 shrink-0 pr-3 border-r border-slate-700/80">
            <Award className="h-3.5 w-3.5 text-teal-400" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-teal-300">
              Sponsors
            </span>
          </div>

          {shouldScroll ? (
            <div
              className="sponsor-marquee-wrapper sponsor-marquee-mask no-scrollbar overflow-hidden flex-1 min-w-0"
              style={{ '--marquee-duration': `${durationSeconds}s` }}
            >
              <div className="sponsor-marquee-track">
                <div className="flex items-center gap-2.5 pr-2.5">
                  {sponsors.map((sp) => (
                    <SponsorPill key={sp.id} sp={sp} />
                  ))}
                </div>
                <div
                  className="sponsor-marquee-dup flex items-center gap-2.5 pr-2.5"
                  aria-hidden="true"
                >
                  {sponsors.map((sp) => (
                    <SponsorPill key={`dup-${sp.id}`} sp={sp} />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar flex-1 min-w-0">
              {sponsors.map((sp) => (
                <SponsorPill key={sp.id} sp={sp} />
              ))}
            </div>
          )}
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
