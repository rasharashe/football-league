import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, Check, Lock, LogOut, ShieldCheck, Trophy } from 'lucide-react';
import { api } from '../../api';
import { useLeague } from '../../context/LeagueContext';
import { MatchCard } from '../../components/MatchCard';

const LIVE_STATUSES = new Set(['FIRST_HALF', 'HALF_TIME', 'SECOND_HALF']);

export function MatchdayConsolePage() {
  const navigate = useNavigate();
  const { adminUser, isMatchdayUser, authChecked, logout, liveTick, triggerRefresh } = useLeague();

  const [activeSeason, setActiveSeason] = useState(null);
  const [matches, setMatches] = useState([]);
  const [filter, setFilter] = useState('ALL'); // ALL | LIVE | UPCOMING | FULL_TIME
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [includeThirdPlace, setIncludeThirdPlace] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');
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

  function notify(msg) {
    setError('');
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(''), 4000);
  }

  async function handleGenerateSemiFinals() {
    if (!activeSeason?.id) return;
    setBusy(true);
    try {
      await api.post(`/api/v1/admin/seasons/${activeSeason.id}/generate-semifinals`, {});
      await loadActiveMatches();
      triggerRefresh();
      notify('Semi-Finals generated!');
    } catch (e) {
      setError(e.message || 'Failed to generate Semi-Finals');
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateFinal() {
    if (!activeSeason?.id) return;
    setBusy(true);
    try {
      await api.post(`/api/v1/admin/seasons/${activeSeason.id}/generate-final`, {
        include_third_place: includeThirdPlace,
      });
      await loadActiveMatches();
      triggerRefresh();
      notify(
        includeThirdPlace
          ? '3rd Place match & Final generated!'
          : 'Final match generated!'
      );
    } catch (e) {
      setError(e.message || 'Failed to generate Final');
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateThirdPlace() {
    if (!activeSeason?.id) return;
    setBusy(true);
    try {
      await api.post(`/api/v1/admin/seasons/${activeSeason.id}/generate-third-place`, {});
      await loadActiveMatches();
      triggerRefresh();
      notify('3rd Place match generated!');
    } catch (e) {
      setError(e.message || 'Failed to generate 3rd Place match');
    } finally {
      setBusy(false);
    }
  }

  const groupMatches = useMemo(() => matches.filter((m) => m.stage === 'GROUP'), [matches]);
  const completedGroupCount = useMemo(
    () => groupMatches.filter((m) => m.status === 'FULL_TIME').length,
    [groupMatches]
  );
  const allGroupFullTime = groupMatches.length > 0 && completedGroupCount === groupMatches.length;

  const semiFinals = useMemo(() => matches.filter((m) => m.stage === 'SEMI_FINAL'), [matches]);
  const thirdPlaceMatches = useMemo(() => matches.filter((m) => m.stage === 'THIRD_PLACE'), [matches]);
  const finalMatches = useMemo(() => matches.filter((m) => m.stage === 'FINAL'), [matches]);
  const allSemiFullTime =
    semiFinals.length >= 2 && semiFinals.slice(0, 2).every((m) => m.status === 'FULL_TIME');
  const unresolvedSemiFinals = semiFinals
    .slice(0, 2)
    .filter((m) => m.status === 'FULL_TIME' && !m.winner_team_id);
  const canGenerateSemiFinals = allGroupFullTime && semiFinals.length < 2;
  const canGenerateFinal =
    allSemiFullTime && unresolvedSemiFinals.length === 0 && finalMatches.length === 0;
  const canGenerateThirdPlace =
    allSemiFullTime &&
    unresolvedSemiFinals.length === 0 &&
    finalMatches.length >= 1 &&
    thirdPlaceMatches.length === 0;

  const showKnockoutCard =
    activeSeason &&
    (semiFinals.length < 2 ||
      (semiFinals.length >= 2 && finalMatches.length === 0) ||
      canGenerateThirdPlace);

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
            Signed in as <span className="text-emerald-400 font-semibold">{adminUser.username}</span> • Active season matches only (scores, cards, shootout &amp; half status)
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

      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
          <Check className="h-4 w-4" /> {statusMsg}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          {error}
        </div>
      )}

      {/* Knockout Progression Actions */}
      {showKnockoutCard && (
        <div className="rounded-2xl border border-[#097379]/40 bg-[#082038]/60 p-4 space-y-3">
          {semiFinals.length < 2 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-teal-300 flex items-center gap-1.5">
                  <Trophy className="h-4 w-4" /> Semi-Finals
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">
                  {allGroupFullTime
                    ? 'All group matches are Full Time. Ready to pair Group A #1 vs Group B #2 and Group B #1 vs Group A #2.'
                    : groupMatches.length === 0
                    ? 'Waiting for group stage fixtures.'
                    : `Group stage progress: ${completedGroupCount}/${groupMatches.length} matches Full Time.`}
                </div>
              </div>
              {canGenerateSemiFinals && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGenerateSemiFinals}
                  className="rounded-xl bg-teal-400 hover:bg-teal-300 disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-[#082038]"
                >
                  Generate Semi-Finals
                </button>
              )}
            </div>
          )}

          {semiFinals.length >= 2 && finalMatches.length === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-2">
                <div>
                  <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                    <Trophy className="h-4 w-4" /> Final Match
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    {canGenerateFinal
                      ? includeThirdPlace && thirdPlaceMatches.length === 0
                        ? 'Both Semi-Finals are complete. Ready to generate the 3rd Place Match & Final!'
                        : 'Both Semi-Finals are complete. Ready to generate the Final!'
                      : allSemiFullTime && unresolvedSemiFinals.length > 0
                      ? `Drawn Semi-Final needs shootout score or toss winner (${unresolvedSemiFinals.map((m) => `Match ${m.match_number ?? m.matchday}`).join(', ')}).`
                      : `Semi-Finals completed: ${semiFinals.slice(0, 2).filter((m) => m.status === 'FULL_TIME').length}/2.`}
                  </div>
                </div>
                {thirdPlaceMatches.length === 0 && (
                  <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-orange-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeThirdPlace}
                      onChange={(e) => setIncludeThirdPlace(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-amber-400"
                    />
                    Also generate 3rd Place Match (Semi-Final losers)
                  </label>
                )}
              </div>
              {canGenerateFinal && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGenerateFinal}
                  className="rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-slate-950"
                >
                  {includeThirdPlace && thirdPlaceMatches.length === 0
                    ? 'Generate 3rd Place & Final'
                    : 'Generate Final'}
                </button>
              )}
            </div>
          )}

          {canGenerateThirdPlace && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-orange-300 flex items-center gap-1.5">
                  <Trophy className="h-4 w-4" /> 3rd Place Match
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">
                  Final is already created. Generate the 3rd Place Match between both Semi-Final losers.
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleGenerateThirdPlace}
                className="rounded-xl bg-orange-400 hover:bg-orange-300 disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-slate-950"
              >
                Generate 3rd Place
              </button>
            </div>
          )}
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

      {/* Matches List (Read-only schedule + Open Live Console) */}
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
          {filteredMatches.map((m) => {
            const lockedForOperator =
              isMatchdayUser &&
              ((m.stage === 'GROUP' && semiFinals.length > 0) ||
                (m.stage === 'SEMI_FINAL' &&
                  (finalMatches.length > 0 || thirdPlaceMatches.length > 0)));
            return (
              <div key={m.id} className="relative flex flex-col">
                <MatchCard match={m} adminLink />
                {lockedForOperator && (
                  <div className="mt-1 flex items-center justify-end gap-1 px-1 text-[10px] font-semibold text-amber-300/90">
                    <Lock className="h-3 w-3" /> Locked (Admin only)
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
