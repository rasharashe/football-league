import { Link } from 'react-router-dom';
import { MapPin, ChevronRight } from 'lucide-react';
import { TeamCrest } from './ClubCrest';
import { StatusBadge, isLiveStatus } from './StatusBadge';

export function MatchCard({ match, adminLink = false }) {
  const live = isLiveStatus(match.status);
  const goals = (match.events || []).filter((e) => e.event_type === 'GOAL' || e.event_type === 'OWN_GOAL');
  const cards = (match.events || []).filter((e) => e.event_type === 'YELLOW_CARD' || e.event_type === 'RED_CARD');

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

  const dateStr = new Date(match.kickoff_at).toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const targetUrl = adminLink ? `/admin/matches/${match.id}/live` : `/matches/${match.id}`;

  return (
    <Link
      to={targetUrl}
      className={`block rounded-2xl border p-4 transition hover:border-emerald-500/40 ${
        live
          ? 'border-rose-500/40 bg-gradient-to-b from-slate-900 via-slate-900 to-rose-950/20 shadow-lg shadow-rose-950/20'
          : 'border-slate-800 bg-slate-900/80 hover:bg-slate-900'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="font-semibold text-slate-300">MD {match.matchday}</span>
          <span>•</span>
          <span>{dateStr}</span>
          <span className="hidden sm:inline">•</span>
          <span className="hidden sm:inline-flex items-center gap-1">
            <MapPin className="h-3 w-3" /> {match.venue}
          </span>
        </div>
        <StatusBadge status={match.status} kickoffAt={match.kickoff_at} />
      </div>

      {/* Scoreboard row */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className="flex items-center gap-2.5 min-w-0 justify-end text-right">
          <span className="font-bold text-sm sm:text-base text-white truncate">
            {match.home_team.name}
          </span>
          <TeamCrest team={match.home_team} size="md" />
        </div>

        <div className="px-3 py-1.5 rounded-xl bg-slate-950 ring-1 ring-slate-800 text-center min-w-[76px]">
          {match.status === 'SCHEDULED' ? (
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">VS</span>
          ) : (
            <div className="score-num text-2xl sm:text-3xl font-black tracking-tight text-white">
              {match.home_score} <span className="text-slate-600">-</span> {match.away_score}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 min-w-0">
          <TeamCrest team={match.away_team} size="md" />
          <span className="font-bold text-sm sm:text-base text-white truncate">
            {match.away_team.name}
          </span>
        </div>
      </div>

      {/* Scorers & Cards compact summary */}
      {(goals.length > 0 || cards.length > 0) && (
        <div className="mt-3 pt-3 border-t border-slate-800/80 grid grid-cols-2 gap-3 text-[11px] text-slate-300">
          <div className="space-y-0.5 text-right pr-2">
            {homeGoals.map((g) => (
              <div key={g.id} className="truncate">
                ⚽ {g.player_name || 'Goal'}
                {g.event_type === 'OWN_GOAL' ? ' (OG)' : ''}
                {g.minute ? ` ${g.minute}'` : ''}
              </div>
            ))}
          </div>
          <div className="space-y-0.5 pl-2">
            {awayGoals.map((g) => (
              <div key={g.id} className="truncate">
                ⚽ {g.player_name || 'Goal'}
                {g.event_type === 'OWN_GOAL' ? ' (OG)' : ''}
                {g.minute ? ` ${g.minute}'` : ''}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400">
        <div className="flex items-center gap-3">
          {cards.length > 0 && (
            <span className="inline-flex items-center gap-2">
              {cards.filter((c) => c.event_type === 'YELLOW_CARD').length > 0 && (
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-3 w-2 rounded-[2px] bg-amber-400" />
                  {cards.filter((c) => c.event_type === 'YELLOW_CARD').length}
                </span>
              )}
              {cards.filter((c) => c.event_type === 'RED_CARD').length > 0 && (
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-3 w-2 rounded-[2px] bg-rose-500" />
                  {cards.filter((c) => c.event_type === 'RED_CARD').length}
                </span>
              )}
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-0.5 text-emerald-400 font-medium">
          {adminLink ? 'Live Console' : 'Match Details'} <ChevronRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </Link>
  );
}
