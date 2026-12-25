import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, MapPin } from 'lucide-react';
import { api } from '../api';
import { useLeague } from '../context/LeagueContext';
import { TeamCrest } from '../components/ClubCrest';
import { ChampionsCard } from '../components/ChampionsCard';
import { StatusBadge, isLiveStatus } from '../components/StatusBadge';

export function MatchDetailPage() {
  const { id } = useParams();
  const { liveTick } = useLeague();
  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await api.get(`/api/v1/matches/${id}`);
        if (active) {
          setMatch(data);
          setError('');
        }
      } catch (e) {
        if (active) setError(e.message || 'Match not found');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [id, liveTick]);

  if (loading) {
    return <div className="p-8 text-center text-slate-400 text-sm">Loading match center...</div>;
  }

  if (error || !match) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center space-y-3">
        <p className="text-rose-400 text-sm">{error || 'Match not found'}</p>
        <Link to="/" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
          <ArrowLeft className="h-4 w-4" /> Back to Matches
        </Link>
      </div>
    );
  }

  const live = isLiveStatus(match.status);
  const firstHalfEvents = (match.events || []).filter((e) => e.half === 'FIRST_HALF');
  const secondHalfEvents = (match.events || []).filter((e) => e.half === 'SECOND_HALF');
  const displayNum = match.match_number ?? match.matchday;
  const stageBadge =
    match.stage === 'SEMI_FINAL'
      ? 'Semi-Final'
      : match.stage === 'THIRD_PLACE'
      ? '3rd Place'
      : match.stage === 'FINAL'
      ? 'Final'
      : null;
  const hasShootout = (match.home_penalties || 0) > 0 || (match.away_penalties || 0) > 0;
  const tossWinnerName = match.toss_winner_team_id
    ? match.toss_winner_team_id === match.home_team.id
      ? match.home_team.name
      : match.away_team.name
    : null;
  const shootoutWinnerName =
    !tossWinnerName && hasShootout && match.winner_team_id
      ? match.winner_team_id === match.home_team.id
        ? match.home_team.name
        : match.away_team.name
      : null;

  const renderEventRow = (ev) => {
    const isHome = ev.team_id === match.home_team.id;
    const badge =
      ev.event_type === 'GOAL' ? (
        <span className="text-base" title="Goal">⚽</span>
      ) : ev.event_type === 'OWN_GOAL' ? (
        <span className="text-xs font-bold text-rose-400">OG ⚽</span>
      ) : ev.event_type === 'YELLOW_CARD' ? (
        <span className="inline-block h-4 w-3 rounded-[2px] bg-amber-400" title="Yellow Card" />
      ) : (
        <span className="inline-block h-4 w-3 rounded-[2px] bg-rose-500" title="Red Card" />
      );

    return (
      <div
        key={ev.id}
        className="flex items-center justify-between gap-3 rounded-xl bg-slate-950/80 border border-slate-800/80 px-3.5 py-2.5 text-xs"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {badge}
          <div className="min-w-0">
            <div className="font-semibold text-white truncate">
              {ev.player_name || 'Team Event'}
              {ev.player_jersey ? <span className="text-slate-400 ml-1">#{ev.player_jersey}</span> : null}
            </div>
            <div className="text-[11px] text-slate-400">
              {isHome ? match.home_team.name : match.away_team.name}
              {ev.event_type === 'OWN_GOAL' ? ' • Own Goal' : ''}
            </div>
          </div>
        </div>
        <span className="score-num font-bold text-slate-300 shrink-0">
          {ev.minute ? `${ev.minute}'` : ev.half === 'SECOND_HALF' ? '2H' : '1H'}
        </span>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white">
        <ArrowLeft className="h-4 w-4" /> Back to Matches
      </Link>

      {/* Champions Banner on Final Match Detail */}
      {match.stage === 'FINAL' && match.status === 'FULL_TIME' && match.winner_team_id && (
        <ChampionsCard finalMatch={match} compact />
      )}

      {/* Match Hero Scoreboard */}
      <section
        className={`rounded-2xl border p-5 sm:p-6 ${
          live
            ? 'border-rose-500/40 bg-gradient-to-b from-slate-900 to-rose-950/20'
            : 'border-slate-800 bg-slate-900/90'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5 text-xs text-slate-400">
          <div className="flex items-center gap-3">
            {stageBadge && (
              <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300 ring-1 ring-amber-500/30">
                {stageBadge}
              </span>
            )}
            <span className="font-semibold text-slate-200">Match {displayNum}</span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5" />
              {match.time_tba
                ? 'Time TBA'
                : new Date(match.kickoff_at).toLocaleString([], {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    hour12: true,
                  })}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" /> {match.venue}
            </span>
          </div>
          <StatusBadge status={match.status} kickoffAt={match.kickoff_at} timeTba={match.time_tba} />
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          <Link to={`/teams/${match.home_team.id}`} className="flex flex-col items-center text-center gap-2 group">
            <TeamCrest team={match.home_team} size="lg" />
            <span className="font-bold text-sm sm:text-lg text-white group-hover:text-emerald-400 transition">
              {match.home_team.name}
            </span>
            <span className="text-[11px] text-slate-400">Manager: {match.home_team.manager_name || 'TBA'}</span>
          </Link>

          <div className="px-4 sm:px-6 py-3 rounded-2xl bg-slate-950 ring-1 ring-slate-800 text-center">
            {match.status === 'SCHEDULED' ? (
              <span className="text-lg font-bold text-slate-400">VS</span>
            ) : (
              <>
                <div className="score-num text-4xl sm:text-5xl font-black text-white tracking-tight">
                  {match.home_score} <span className="text-slate-600">:</span> {match.away_score}
                </div>
                {hasShootout && (
                  <div className="text-xs font-bold text-amber-300 score-num mt-1">
                    Penalties: {match.home_penalties} - {match.away_penalties}
                  </div>
                )}
              </>
            )}
          </div>

          <Link to={`/teams/${match.away_team.id}`} className="flex flex-col items-center text-center gap-2 group">
            <TeamCrest team={match.away_team} size="lg" />
            <span className="font-bold text-sm sm:text-lg text-white group-hover:text-emerald-400 transition">
              {match.away_team.name}
            </span>
            <span className="text-[11px] text-slate-400">Manager: {match.away_team.manager_name || 'TBA'}</span>
          </Link>
        </div>

        {(tossWinnerName || shootoutWinnerName) && (
          <div className="mt-4 text-center text-xs font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl py-2 px-3">
            {tossWinnerName
              ? `${tossWinnerName} won by toss${hasShootout ? ` (after ${match.home_penalties} - ${match.away_penalties} shootout)` : ''}`
              : `${shootoutWinnerName} won on penalty shootout (${match.home_penalties} - ${match.away_penalties})`}
          </div>
        )}
      </section>

      {/* Match Events Timeline by Half */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5 space-y-4">
        <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300">
          Goals &amp; Cards Timeline
        </h3>

        {match.events.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">
            No goals or cards recorded yet.
          </p>
        ) : (
          <div className="space-y-4">
            {firstHalfEvents.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  1st Half
                </div>
                <div className="space-y-2">{firstHalfEvents.map(renderEventRow)}</div>
              </div>
            )}

            {secondHalfEvents.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  2nd Half
                </div>
                <div className="space-y-2">{secondHalfEvents.map(renderEventRow)}</div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
