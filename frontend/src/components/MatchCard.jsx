import { Link } from 'react-router-dom';
import { MapPin, ChevronRight } from 'lucide-react';
import { TeamCrest } from './ClubCrest';
import { StatusBadge, isLiveStatus } from './StatusBadge';

function stageLabel(stage) {
  if (stage === 'SEMI_FINAL') return 'Semi-Final';
  if (stage === 'THIRD_PLACE') return '3rd Place';
  if (stage === 'FINAL') return 'Final';
  return null;
}

export function MatchCard({ match, adminLink = false }) {
  const live = isLiveStatus(match.status);
  const goals = (match.events || []).filter((e) => e.event_type === 'GOAL' || e.event_type === 'OWN_GOAL');
  const cards = (match.events || []).filter((e) => e.event_type === 'YELLOW_CARD' || e.event_type === 'RED_CARD');
  const yellowCount = cards.filter((e) => e.event_type === 'YELLOW_CARD').length;
  const redCount = cards.filter((e) => e.event_type === 'RED_CARD').length;

  const homeGoals = goals.filter(
    (g) =>
      (g.event_type === 'GOAL' && g.team_id === match.home_team.id) ||
      (g.event_type === 'OWN_GOAL' && g.team_id === match.away_team.id)
  );
  const awayGoals = goals.filter(
    (g) =>
      (g.event_type === 'GOAL' && g.team_id === match.away_team.id) ||
      (g.event_type === 'OWN_GOAL' && g.team_id === match.home_team.id)
  );

  const dateStr = match.time_tba
    ? match.notes || 'Schedule TBA'
    : new Date(match.kickoff_at).toLocaleDateString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });

  const targetUrl = adminLink ? `/admin/matches/${match.id}/live` : `/matches/${match.id}`;
  const stLabel = stageLabel(match.stage);
  const displayNum = match.match_number ?? match.matchday;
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

  return (
    <Link
      to={targetUrl}
      className={`h-full flex flex-col justify-between rounded-2xl border p-4 transition hover:border-teal-400/50 ${
        live
          ? 'border-rose-500/40 bg-gradient-to-b from-slate-900 via-slate-900 to-rose-950/20 shadow-lg shadow-rose-950/20'
          : 'border-slate-800 bg-slate-900/85 hover:bg-slate-900'
      }`}
    >
      {/* Top Meta Row */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5 text-xs text-slate-400 min-w-0 truncate">
          {stLabel ? (
            <>
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ring-1 shrink-0 ${
                  match.stage === 'THIRD_PLACE'
                    ? 'bg-orange-500/15 text-orange-300 ring-orange-500/30'
                    : 'bg-amber-500/15 text-amber-300 ring-amber-500/30'
                }`}
              >
                {stLabel}
              </span>
              <span className="font-semibold text-slate-300 shrink-0">#{displayNum}</span>
            </>
          ) : (
            <span className="font-semibold text-slate-300 shrink-0">Match {displayNum}</span>
          )}
          <span>•</span>
          <span className="truncate">{dateStr}</span>
        </div>
        <StatusBadge status={match.status} kickoffAt={match.kickoff_at} timeTba={match.time_tba} />
      </div>

      {/* Scoreboard Row */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 my-1">
        <div className="flex items-center gap-2.5 min-w-0 justify-end text-right">
          <span className="font-bold text-sm sm:text-base text-white line-clamp-2 leading-tight">
            {match.home_team.name}
          </span>
          <TeamCrest team={match.home_team} size="md" />
        </div>

        <div className="px-3 py-1.5 rounded-xl bg-slate-950 ring-1 ring-slate-800 text-center min-w-[76px]">
          {match.status === 'SCHEDULED' ? (
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">VS</span>
          ) : (
            <>
              <div className="score-num text-2xl sm:text-3xl font-black tracking-tight text-white">
                {match.home_score} <span className="text-slate-600">-</span> {match.away_score}
              </div>
              {hasShootout && (
                <div className="text-[10px] font-bold text-amber-300 score-num mt-0.5">
                  Pen: {match.home_penalties} - {match.away_penalties}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5 min-w-0">
          <TeamCrest team={match.away_team} size="md" />
          <span className="font-bold text-sm sm:text-base text-white line-clamp-2 leading-tight">
            {match.away_team.name}
          </span>
        </div>
      </div>

      {/* Shootout / Toss Winner Badge */}
      {(tossWinnerName || shootoutWinnerName) && (
        <div className="mt-2.5 text-center text-[11px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg py-1 px-2">
          {tossWinnerName
            ? `${tossWinnerName} won by toss`
            : `${shootoutWinnerName} won on penalties`}
        </div>
      )}

      {/* For live matches: Show full goal scorers and card events right on the card */}
      {live && (goals.length > 0 || cards.length > 0) && (
        <div className="mt-3 pt-3 border-t border-rose-500/30 grid grid-cols-2 gap-3 text-[11px] text-slate-200">
          <div className="space-y-1 text-right pr-2">
            {homeGoals.map((g) => (
              <div key={g.id} className="truncate">
                ⚽ <span className="font-semibold text-white">{g.player_name || 'Goal'}</span>
                {g.event_type === 'OWN_GOAL' ? ' (OG)' : ''}
                {g.minute ? ` ${g.minute}'` : ''}
              </div>
            ))}
          </div>
          <div className="space-y-1 pl-2">
            {awayGoals.map((g) => (
              <div key={g.id} className="truncate">
                ⚽ <span className="font-semibold text-white">{g.player_name || 'Goal'}</span>
                {g.event_type === 'OWN_GOAL' ? ' (OG)' : ''}
                {g.minute ? ` ${g.minute}'` : ''}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className={`mt-3 pt-2.5 border-t ${live ? 'border-rose-500/20' : 'border-slate-800/80'} flex items-center justify-between gap-2 text-[11px] text-slate-400`}>
        <div className="flex items-center gap-3 min-w-0 truncate">
          {match.status === 'SCHEDULED' ? (
            <span className="inline-flex items-center gap-1 truncate">
              <MapPin className="h-3 w-3 text-teal-400 shrink-0" />
              <span className="truncate">{match.venue}</span>
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1 text-slate-300 font-medium">
                ⚽ {goals.length} {goals.length === 1 ? 'Goal' : 'Goals'}
              </span>
              {yellowCount > 0 && (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <span className="inline-block h-3 w-2 rounded-[2px] bg-amber-400" />
                  {yellowCount}
                </span>
              )}
              {redCount > 0 && (
                <span className="inline-flex items-center gap-1 text-rose-400">
                  <span className="inline-block h-3 w-2 rounded-[2px] bg-rose-500" />
                  {redCount}
                </span>
              )}
            </>
          )}
        </div>

        <span className="inline-flex items-center gap-0.5 text-teal-300 font-semibold shrink-0">
          {adminLink ? 'Live Console' : 'View Details'} <ChevronRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </Link>
  );
}
