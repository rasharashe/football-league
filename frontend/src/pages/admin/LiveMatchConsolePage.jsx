import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Lock, Minus, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { api } from '../../api';
import { useLeague } from '../../context/LeagueContext';
import { TeamCrest } from '../../components/ClubCrest';
import { StatusBadge } from '../../components/StatusBadge';

const PHASES = [
  { key: 'SCHEDULED', label: 'Scheduled' },
  { key: 'FIRST_HALF', label: '1st Half' },
  { key: 'HALF_TIME', label: 'Half Time' },
  { key: 'SECOND_HALF', label: '2nd Half' },
  { key: 'FULL_TIME', label: 'Full Time' },
];

export function LiveMatchConsolePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { adminUser, isMatchdayUser, authChecked, seasons, triggerRefresh } = useLeague();

  const [match, setMatch] = useState(null);
  const [seasonMatches, setSeasonMatches] = useState([]);
  const [homeTeamFull, setHomeTeamFull] = useState(null);
  const [awayTeamFull, setAwayTeamFull] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Modal state for adding Goal / Card
  const [modal, setModal] = useState(null); // { team, eventType: 'GOAL'|'YELLOW_CARD'|'RED_CARD' }
  const [selectedPlayerId, setSelectedPlayerId] = useState('');
  const [minuteInput, setMinuteInput] = useState('');
  const [isOwnGoal, setIsOwnGoal] = useState(false);

  useEffect(() => {
    if (authChecked && !adminUser) {
      navigate('/admin/login', { replace: true });
    }
  }, [authChecked, adminUser, navigate]);

  const loadData = useCallback(async () => {
    try {
      const m = await api.get(`/api/v1/matches/${id}`);
      setMatch(m);
      const [ht, at, sMatches] = await Promise.all([
        api.get(`/api/v1/teams/${m.home_team.id}`),
        api.get(`/api/v1/teams/${m.away_team.id}`),
        api.get(`/api/v1/seasons/${m.season_id}/matches`),
      ]);
      setHomeTeamFull(ht);
      setAwayTeamFull(at);
      setSeasonMatches(Array.isArray(sMatches) ? sMatches : []);
      setError('');
    } catch (e) {
      setError(e.message || 'Failed to load match');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handlePhaseChange(phaseKey) {
    setBusy(true);
    try {
      const updated = await api.patch(`/api/v1/admin/matches/${id}/phase`, { status: phaseKey });
      setMatch(updated);
      triggerRefresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function openEventModal(side, eventType) {
    const team = side === 'home' ? homeTeamFull : awayTeamFull;
    setModal({ team, eventType });
    setSelectedPlayerId(team?.players?.[0]?.id ? String(team.players[0].id) : '');
    setMinuteInput('');
    setIsOwnGoal(false);
  }

  async function submitEvent(e) {
    e.preventDefault();
    if (!modal) return;
    setBusy(true);
    setError('');
    try {
      const finalType =
        modal.eventType === 'GOAL' && isOwnGoal ? 'OWN_GOAL' : modal.eventType;
      const updated = await api.post(`/api/v1/admin/matches/${id}/events`, {
        team_id: modal.team.id,
        player_id: selectedPlayerId ? Number(selectedPlayerId) : null,
        event_type: finalType,
        minute: minuteInput ? Number(minuteInput) : null,
      });
      setMatch(updated);
      setModal(null);
      triggerRefresh();
    } catch (err) {
      setError(err.message || 'Failed to record event');
    } finally {
      setBusy(false);
    }
  }

  async function handleUndoEvent(eventId) {
    setBusy(true);
    try {
      const updated = await api.delete(`/api/v1/admin/events/${eventId}`);
      setMatch(updated);
      triggerRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleShootoutAdjust(homeDelta, awayDelta) {
    if (!match) return;
    const nextHome = Math.max(0, (match.home_penalties || 0) + homeDelta);
    const nextAway = Math.max(0, (match.away_penalties || 0) + awayDelta);
    setBusy(true);
    setError('');
    try {
      const updated = await api.patch(`/api/v1/admin/matches/${id}/shootout`, {
        home_penalties: nextHome,
        away_penalties: nextAway,
      });
      setMatch(updated);
      triggerRefresh();
    } catch (err) {
      setError(err.message || 'Failed to update penalty shootout');
    } finally {
      setBusy(false);
    }
  }

  async function handleShootoutReset() {
    setBusy(true);
    setError('');
    try {
      const updated = await api.patch(`/api/v1/admin/matches/${id}/shootout`, {
        home_penalties: 0,
        away_penalties: 0,
        toss_winner_team_id: null,
      });
      setMatch(updated);
      triggerRefresh();
    } catch (err) {
      setError(err.message || 'Failed to reset shootout');
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectTossWinner(teamId) {
    if (!match) return;
    setBusy(true);
    setError('');
    try {
      const updated = await api.patch(`/api/v1/admin/matches/${id}/shootout`, {
        home_penalties: match.home_penalties || 0,
        away_penalties: match.away_penalties || 0,
        toss_winner_team_id: teamId,
      });
      setMatch(updated);
      triggerRefresh();
    } catch (err) {
      setError(err.message || 'Failed to save toss winner');
    } finally {
      setBusy(false);
    }
  }

  if (loading || !match) {
    return <div className="p-8 text-center text-sm text-slate-400">Loading pitch-side console...</div>;
  }

  const matchSeason = seasons.find((s) => s.id === match.season_id);
  const blockedByInactiveSeason = isMatchdayUser && matchSeason && !matchSeason.is_active;
  const hasSemiFinals = seasonMatches.some((sm) => sm.stage === 'SEMI_FINAL');
  const hasFinalOrThirdPlace = seasonMatches.some(
    (sm) => sm.stage === 'FINAL' || sm.stage === 'THIRD_PLACE'
  );
  const stageLockReason = isMatchdayUser
    ? match.stage === 'GROUP' && hasSemiFinals
      ? 'Group stage matches are locked because Semi-Finals have been generated. Only the main admin can modify them.'
      : match.stage === 'SEMI_FINAL' && hasFinalOrThirdPlace
      ? 'Semi-Final matches are locked because the Final / 3rd Place match has been generated. Only the main admin can modify them.'
      : null
    : null;
  const controlsLocked = blockedByInactiveSeason || Boolean(stageLockReason);
  const displayNum = match.match_number ?? match.matchday;
  const stageLabel =
    match.stage === 'SEMI_FINAL'
      ? 'Semi-Final'
      : match.stage === 'THIRD_PLACE'
      ? '3rd Place'
      : match.stage === 'FINAL'
      ? 'Final'
      : null;
  const isKnockout =
    match.stage === 'SEMI_FINAL' || match.stage === 'THIRD_PLACE' || match.stage === 'FINAL';
  const homePen = match.home_penalties || 0;
  const awayPen = match.away_penalties || 0;
  const showShootoutPanel =
    isKnockout &&
    ((match.home_score === match.away_score && match.status !== 'SCHEDULED') ||
      homePen > 0 ||
      awayPen > 0);
  const penLeaderName =
    homePen > awayPen
      ? match.home_team.name
      : awayPen > homePen
      ? match.away_team.name
      : null;
  const tossWinnerId = match.toss_winner_team_id || null;
  const tossWinnerName =
    tossWinnerId === match.home_team.id
      ? match.home_team.name
      : tossWinnerId === match.away_team.id
      ? match.away_team.name
      : null;
  const showTossSelector =
    isKnockout &&
    match.status !== 'SCHEDULED' &&
    match.home_score === match.away_score &&
    homePen === awayPen;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <Link
          to={isMatchdayUser ? '/matchday' : '/admin'}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> {isMatchdayUser ? 'Back to Matchday' : 'Back to Admin'}
        </Link>
        <Link to={`/matches/${match.id}`} className="text-xs font-semibold text-emerald-400 hover:text-emerald-300">
          View Public Match Page →
        </Link>
      </div>

      {blockedByInactiveSeason && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          This match belongs to an inactive season. Matchday operators can only control matches in the active season.
        </div>
      )}

      {!blockedByInactiveSeason && stageLockReason && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-center gap-2">
          <Lock className="h-4 w-4 shrink-0 text-amber-300" />
          <span>{stageLockReason}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Scoreboard & Phase Stepper */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
            Pitch-Side Live Console • Match {displayNum}
            {stageLabel ? ` • ${stageLabel}` : ''}
          </span>
          <StatusBadge status={match.status} kickoffAt={match.kickoff_at} />
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="flex flex-col items-center text-center gap-1.5">
            <TeamCrest team={match.home_team} size="md" />
            <span className="font-bold text-sm text-white">{match.home_team.name}</span>
          </div>
          <div className="px-4 py-2 rounded-2xl bg-slate-950 ring-1 ring-slate-800 text-center">
            <div className="score-num text-3xl sm:text-4xl font-black text-white">
              {match.home_score} - {match.away_score}
            </div>
            {(homePen > 0 || awayPen > 0) && (
              <div className="text-xs font-bold text-amber-300 score-num mt-0.5">
                Pen: {homePen} - {awayPen}
              </div>
            )}
          </div>
          <div className="flex flex-col items-center text-center gap-1.5">
            <TeamCrest team={match.away_team} size="md" />
            <span className="font-bold text-sm text-white">{match.away_team.name}</span>
          </div>
        </div>

        {/* Match Half Controls */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Match Half / Status Controls
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {PHASES.map((ph) => {
              const active = match.status === ph.key;
              return (
                <button
                  key={ph.key}
                  type="button"
                  disabled={busy || controlsLocked}
                  onClick={() => handlePhaseChange(ph.key)}
                  className={`rounded-xl px-3 py-2.5 text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    active
                      ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/20'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {active && <CheckCircle2 className="h-3.5 w-3.5" />}
                  {ph.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Penalty Shootout Controls (Knockout Drawn Matches Only) */}
        {showShootoutPanel && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Penalty Shootout
                </div>
                <p className="text-[11px] text-amber-100/80">
                  No fixed shot limit — just add each scored penalty. Higher score wins.
                </p>
              </div>
              {(homePen > 0 || awayPen > 0 || tossWinnerId) && (
                <button
                  type="button"
                  disabled={busy || controlsLocked}
                  onClick={handleShootoutReset}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900/80 hover:bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300"
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              {[
                { side: 'home', team: match.home_team, score: homePen, delta: [1, 0], minus: [-1, 0] },
                { side: 'away', team: match.away_team, score: awayPen, delta: [0, 1], minus: [0, -1] },
              ].map(({ side, team, score, delta, minus }) => (
                <div
                  key={side}
                  className="rounded-xl bg-slate-950/90 border border-amber-500/25 p-3 flex flex-col items-center gap-2 text-center"
                >
                  <span className="text-[11px] font-bold text-white truncate max-w-full">
                    {team.name}
                  </span>
                  <div className="score-num text-3xl font-black text-amber-300">{score}</div>
                  <div className="flex items-center gap-2 w-full">
                    <button
                      type="button"
                      disabled={busy || controlsLocked || score === 0}
                      onClick={() => handleShootoutAdjust(minus[0], minus[1])}
                      className="rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-2.5 py-2 text-xs font-bold text-slate-200"
                      title="Remove shootout goal"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy || controlsLocked}
                      onClick={() => handleShootoutAdjust(delta[0], delta[1])}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 py-2 text-xs font-bold text-slate-950"
                    >
                      <Plus className="h-3.5 w-3.5" /> Goal
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {showTossSelector && (
              <div className="rounded-xl border border-teal-500/35 bg-slate-950/75 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
                      Select Winner (Toss)
                    </div>
                    <p className="text-[10px] text-slate-400">
                      Score and shootout are tied — select the winner decided by toss.
                    </p>
                  </div>
                  {tossWinnerId && (
                    <button
                      type="button"
                      disabled={busy || controlsLocked}
                      onClick={() => handleSelectTossWinner(null)}
                      className="text-[10px] font-semibold text-slate-400 hover:text-white"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[match.home_team, match.away_team].map((team) => {
                    const selected = tossWinnerId === team.id;
                    return (
                      <button
                        key={team.id}
                        type="button"
                        disabled={busy || controlsLocked}
                        onClick={() => handleSelectTossWinner(team.id)}
                        className={`rounded-xl px-3 py-2.5 text-xs font-bold transition flex items-center justify-center gap-1.5 border ${
                          selected
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-md shadow-emerald-500/20'
                            : 'bg-slate-900 text-slate-200 border-slate-700 hover:border-teal-400/60 hover:bg-slate-800'
                        }`}
                      >
                        {selected && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                        <span className="truncate">{team.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="text-center text-xs font-bold">
              {penLeaderName ? (
                <span className="text-emerald-300">
                  Shootout {match.status === 'FULL_TIME' ? 'Winner' : 'Leader'}: {penLeaderName} ({homePen} - {awayPen})
                </span>
              ) : tossWinnerName ? (
                <span className="text-emerald-300">
                  Winner (Toss): {tossWinnerName}
                </span>
              ) : (
                <span className="text-amber-200/80">
                  Tied — add shootout goals or select a toss winner above.
                </span>
              )}
            </div>
          </div>
        )}

        {/* Quick Team Event Buttons */}
        <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
          {[
            { side: 'home', team: match.home_team },
            { side: 'away', team: match.away_team },
          ].map(({ side, team }) => (
            <div key={side} className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-white flex items-center gap-2">
                <TeamCrest team={team} size="xs" />
                {team.name}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={busy || controlsLocked}
                  onClick={() => openEventModal(side, 'GOAL')}
                  className="rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 py-2.5 px-2 text-xs font-bold text-emerald-300 flex items-center justify-center gap-1"
                >
                  <Plus className="h-3.5 w-3.5" /> Goal
                </button>
                <button
                  type="button"
                  disabled={busy || controlsLocked}
                  onClick={() => openEventModal(side, 'YELLOW_CARD')}
                  className="rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 py-2.5 px-2 text-xs font-bold text-amber-300 flex items-center justify-center gap-1"
                >
                  🟨 Yellow
                </button>
                <button
                  type="button"
                  disabled={busy || controlsLocked}
                  onClick={() => openEventModal(side, 'RED_CARD')}
                  className="rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 py-2.5 px-2 text-xs font-bold text-rose-300 flex items-center justify-center gap-1"
                >
                  🟥 Red
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Match Events Log with Undo */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5 space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300">
          Recorded Goals &amp; Cards ({match.events.length})
        </h3>
        {match.events.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">No events recorded yet.</p>
        ) : (
          <div className="space-y-2">
            {[...match.events].reverse().map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span>
                    {ev.event_type === 'GOAL'
                      ? '⚽'
                      : ev.event_type === 'OWN_GOAL'
                      ? 'OG'
                      : ev.event_type === 'YELLOW_CARD'
                      ? '🟨'
                      : '🟥'}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">
                      {ev.player_name || 'Unknown Player'} ({ev.team_short_name})
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {ev.half === 'SECOND_HALF' ? '2nd Half' : '1st Half'}
                      {ev.minute ? ` • ${ev.minute}'` : ''}
                      {ev.event_type === 'OWN_GOAL' ? ' • Own Goal (counts for opponent)' : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy || controlsLocked}
                  onClick={() => handleUndoEvent(ev.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300 shrink-0"
                  title="Undo event"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Undo
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Event Modal */}
      {modal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {modal.eventType === 'GOAL'
                  ? '⚽ Record Goal'
                  : modal.eventType === 'YELLOW_CARD'
                  ? '🟨 Record Yellow Card'
                  : '🟥 Record Red Card'}{' '}
                — {modal.team.short_name}
              </h3>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={submitEvent} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Select Player
                </label>
                {modal.team.players?.length > 0 ? (
                  <select
                    value={selectedPlayerId}
                    onChange={(e) => setSelectedPlayerId(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  >
                    {modal.team.players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.jersey_number ? `#${p.jersey_number} ` : ''}
                        {p.name} ({p.position})
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-xs text-amber-300">
                    No players in squad yet — event will be recorded for team.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Match Minute (optional)
                </label>
                <input
                  type="number"
                  min="1"
                  max="120"
                  value={minuteInput}
                  onChange={(e) => setMinuteInput(e.target.value)}
                  placeholder="e.g. 24"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              {modal.eventType === 'GOAL' && (
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isOwnGoal}
                    onChange={(e) => setIsOwnGoal(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950 text-emerald-500"
                  />
                  Own Goal (adds 1 goal to opponent&apos;s score)
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-5 py-2.5 text-xs font-bold text-slate-950"
                >
                  {busy ? 'Saving...' : 'Save Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
