import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, LogOut, ShieldCheck } from 'lucide-react';
import { api } from '../../api';
import { useLeague } from '../../context/LeagueContext';
import { MatchCard } from '../../components/MatchCard';

const LIVE_STATUSES = new Set(['FIRST_HALF', 'HALF_TIME', 'SECOND_HALF']);

export function MatchdayConsolePage() {
  const navigate = useNavigate();
  const { adminUser, authChecked, logout, liveTick } = useLeague();

  const [activeSeason, setActiveSeason] = useState(null);
  const [matches, setMatches] = useState([]);
  const [filter, setFilter] = useState('ALL'); // ALL | LIVE | UPCOMING | FULL_TIME
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (authChecked && !adminUser) {
      navigate('/admin/login', { replace: true });
    }
  }, [authChecked, adminUser, navigate]);

  const loadActiveMatches = useCallback(async () => {
    if (!adminUser) return;
    try {
      const season = await api.get('/api/v1/seasons/active');
      setActiveSeason(season);
      if (season?.id) {
        const list = await api.get(`/api/v1/seasons/${season.id}/matches`);
        setMatches(list);
      } else {
        setMatches([]);
      }
      setError('');
    } catch (e) {
      setActiveSeason(null);
      setMatches([]);
      setError(e.status === 404 ? 'No active season found right now.' : e.message || 'Failed to load matches');
    } finally {
      setLoading(false);
    }
  }, [adminUser]);

  useEffect(() => {
    loadActiveMatches();
  }, [loadActiveMatches, liveTick]);

  const orderedMatches = useMemo(() => {
    const rank = (status) => {
      if (LIVE_STATUSES.has(status)) return 0;
      if (status === 'SCHEDULED') return 1;
      return 2;
    };
    return [...matches].sort((a, b) => {
      const ra = rank(a.status);
      const rb = rank(b.status);
      if (ra !== rb) return ra - rb;
      return new Date(a.kickoff_at).getTime() - new Date(b.kickoff_at).getTime();
    });
  }, [matches]);

  const filteredMatches = useMemo(() => {
    if (filter === 'LIVE') return orderedMatches.filter((m) => LIVE_STATUSES.has(m.status));
    if (filter === 'UPCOMING') return orderedMatches.filter((m) => m.status === 'SCHEDULED');
    if (filter === 'FULL_TIME') return orderedMatches.filter((m) => m.status === 'FULL_TIME');
    return orderedMatches;
  }, [orderedMatches, filter]);

  const liveCount = useMemo(
    () => matches.filter((m) => LIVE_STATUSES.has(m.status)).length,
    [matches]
  );

  if (!authChecked || !adminUser) {
    return <div className="p-8 text-center text-sm text-slate-400">Checking access...</div>;
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-extrabold text-white">
              Matchday Live Control{activeSeason?.name ? ` • ${activeSeason.name}` : ''}
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-300 ring-1 ring-amber-500/30">
              <ShieldCheck className="h-3 w-3" /> Operator
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Signed in as <span className="text-emerald-400 font-semibold">{adminUser.username}</span> • Active season matches only (scores, cards &amp; half status)
          </p>
        </div>

        <div className="flex items-center gap-2">
          {adminUser.role === 'ADMIN' && (
            <Link
              to="/admin"
              className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-semibold text-slate-200"
            >
              Full Admin
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          {error}
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {[
          { key: 'ALL', label: `All (${matches.length})` },
          { key: 'LIVE', label: `Live (${liveCount})` },
          {
            key: 'UPCOMING',
            label: `Upcoming (${matches.filter((m) => m.status === 'SCHEDULED').length})`,
          },
          {
            key: 'FULL_TIME',
            label: `Full Time (${matches.filter((m) => m.status === 'FULL_TIME').length})`,
          },
        ].map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setFilter(chip.key)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap transition ${
              filter === chip.key
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Matches List (Read-only schedule + Open Live Console button) */}
      {loading ? (
        <div className="p-8 text-center text-sm text-slate-400">Loading active season matches...</div>
      ) : filteredMatches.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center space-y-2">
          <CalendarDays className="h-8 w-8 text-slate-500 mx-auto" />
          <p className="text-sm font-semibold text-slate-300">No matches in this view</p>
          <p className="text-xs text-slate-500">
            Ask the club admin to schedule fixtures for the active season.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {filteredMatches.map((m) => (
            <MatchCard key={m.id} match={m} adminLink />
          ))}
        </div>
      )}
    </div>
  );
}
