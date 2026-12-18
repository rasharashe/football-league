import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CalendarDays } from 'lucide-react';
import { api } from '../api';
import { useLeague } from '../context/LeagueContext';
import { MatchCard } from '../components/MatchCard';
import { isLiveStatus } from '../components/StatusBadge';

export function FixturesPage() {
  const { selectedSeason, selectedSeasonId, liveTick } = useLeague();
  const [matches, setMatches] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL'); // ALL | LIVE | SCHEDULED | FULL_TIME
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!selectedSeasonId) {
      setMatches([]);
      setLoading(false);
      return;
    }
    let active = true;
    async function load() {
      try {
        const data = await api.get(`/api/v1/seasons/${selectedSeasonId}/matches`);
        if (active) setMatches(data);
      } catch (e) {
        console.error(e);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [selectedSeasonId, liveTick]);

  const filtered = matches.filter((m) => {
    if (statusFilter === 'LIVE') return isLiveStatus(m.status);
    if (statusFilter === 'SCHEDULED') return m.status === 'SCHEDULED';
    if (statusFilter === 'FULL_TIME') return m.status === 'FULL_TIME';
    return true;
  });

  const tabs = [
    { key: 'ALL', label: `All (${matches.length})` },
    { key: 'LIVE', label: `Live (${matches.filter((m) => isLiveStatus(m.status)).length})` },
    { key: 'SCHEDULED', label: `Upcoming (${matches.filter((m) => m.status === 'SCHEDULED').length})` },
    { key: 'FULL_TIME', label: `Finished (${matches.filter((m) => m.status === 'FULL_TIME').length})` },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
          </Link>
          <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-teal-400" />
            {selectedSeason?.name ? `${selectedSeason.name} — ` : ''}All Fixtures
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Complete tournament schedule, live scores, and final results.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-900 p-1 border border-slate-800 self-start">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setStatusFilter(t.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === t.key
                  ? 'bg-teal-400 text-[#082038]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
          Loading fixtures...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
          No matches in this filter.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((m) => (
            <MatchCard key={m.id} match={m} />
          ))}
        </div>
      )}
    </div>
  );
}
