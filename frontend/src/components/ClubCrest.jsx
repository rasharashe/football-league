import { assetUrl } from '../api';

export function LeagueLogo({ logoUrl, size = 'md' }) {
  const sizes = {
    sm: 'h-9 w-9',
    md: 'h-11 w-11',
    lg: 'h-16 w-16',
  };
  const src = assetUrl(logoUrl) || '/focus-logo.svg';
  return (
    <img
      src={src}
      alt="Focus Kaithakkund Football League"
      className={`${sizes[size] || sizes.md} rounded-xl object-contain shrink-0`}
    />
  );
}

export function TeamCrest({ team, size = 'md' }) {
  const sizes = {
    xs: 'h-6 w-6 text-[10px]',
    sm: 'h-8 w-8 text-xs',
    md: 'h-11 w-11 text-sm',
    lg: 'h-14 w-14 text-base',
  };
  const cls = sizes[size] || sizes.md;
  const src = assetUrl(team?.logo_url);
  if (src) {
    return (
      <img
        src={src}
        alt={team?.name || 'Team'}
        className={`${cls} rounded-xl object-cover bg-slate-800 ring-1 ring-white/10 shrink-0`}
      />
    );
  }
  const color = team?.primary_color || '#097379';
  const label = (team?.short_name || team?.name || 'FC').slice(0, 3).toUpperCase();
  return (
    <div
      className={`${cls} rounded-xl flex items-center justify-center font-extrabold tracking-tight text-white shadow-inner ring-1 ring-white/15 shrink-0`}
      style={{
        background: `linear-gradient(135deg, ${color}, #082038)`,
      }}
    >
      {label}
    </div>
  );
}
