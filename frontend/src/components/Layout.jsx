import { Link, NavLink, useLocation } from 'react-router-dom';
import { CalendarDays, Trophy, Users, Radio, ShieldCheck } from 'lucide-react';
import { useLeague } from '../context/LeagueContext';
import { LeagueLogo } from './ClubCrest';
import { SponsorsSection } from './SponsorsSection';
import { InstallAppButton } from './InstallAppButton';

export function Layout({ children }) {
  const { seasons, selectedSeason, setSelectedSeasonId, sponsors, wsConnected, adminUser, isMatchdayUser } = useLeague();
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/admin') || location.pathname.startsWith('/matchday');

  // Navigation items: Matches, Point Table, Teams (+ Admin/Matchday only when signed in)
  const navItems = [
    { to: '/', label: 'Matches', icon: CalendarDays, end: true },
    { to: '/standings', label: 'Point Table', icon: Trophy },
    { to: '/teams', label: 'Teams', icon: Users },
    ...(adminUser
      ? [
          {
            to: isMatchdayUser ? '/matchday' : '/admin',
            label: isMatchdayUser ? 'Matchday' : 'Admin',
            icon: ShieldCheck,
          },
        ]
      : []),
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#050d18] text-slate-100 pb-20 sm:pb-0">
      {/* Top Header */}
      <header className="sticky top-0 z-40 border-b border-[#097379]/30 bg-[#082038]/95 backdrop-blur-md">
        <div className="mx-auto max-w-5xl px-4 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-3 min-w-0">
            <LeagueLogo size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-white truncate">
                  {selectedSeason?.league_name || 'Focus Football League'}
                </h1>
                {wsConnected && (
                  <span
                    title="Live updates connected"
                    className="hidden sm:inline-flex items-center gap-1 rounded-full bg-teal-500/15 px-2 py-0.5 text-[10px] font-semibold text-teal-300 ring-1 ring-teal-500/30"
                  >
                    <Radio className="h-2.5 w-2.5 animate-pulse" /> LIVE
                  </span>
                )}
              </div>
              <p className="text-[11px] text-teal-300 font-semibold truncate">
                Focus Kaithakkund{selectedSeason?.name ? ` • ${selectedSeason.name}` : ''}
              </p>
            </div>
          </Link>

          {/* Desktop Navigation + Install + Season Picker */}
          <div className="flex items-center gap-2 sm:gap-3">
            <InstallAppButton />
            {seasons.length > 0 && (
              <select
                aria-label="Select Season"
                value={selectedSeason?.id || ''}
                onChange={(e) => setSelectedSeasonId(Number(e.target.value))}
                className="max-w-[115px] sm:max-w-none truncate rounded-xl border border-[#097379]/40 bg-[#061729] px-2 sm:px-2.5 py-1.5 text-xs font-semibold text-slate-100 focus:border-teal-400 focus:outline-none"
              >
                {seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.is_active ? '(Active)' : ''}
                  </option>
                ))}
              </select>
            )}

            <nav className="hidden sm:flex items-center gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                        isActive
                          ? 'bg-[#097379]/30 text-teal-200 ring-1 ring-teal-400/40'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </NavLink>
                );
              })}
            </nav>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-5xl px-4 py-5 sm:py-6">
        {children}
      </main>

      {/* Persistent Sponsor Footer on Public Pages */}
      {!isAdminRoute && <SponsorsSection sponsors={sponsors} compact />}

      <footer className="border-t border-slate-900 py-4 px-4 text-center text-[11px] text-slate-500">
        {selectedSeason?.league_name || 'Focus Football League'} • Focus Kaithakkund
      </footer>

      {/* Mobile Bottom Navigation (3 tabs when logged out, 4 when signed in) */}
      <nav
        className={`sm:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#097379]/30 bg-[#082038]/95 backdrop-blur-md grid ${
          navItems.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
        }`}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-2.5 text-[11px] font-semibold transition ${
                  isActive ? 'text-teal-300' : 'text-slate-400'
                }`
              }
            >
              <Icon className="h-5 w-5 mb-0.5" />
              {item.label}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
