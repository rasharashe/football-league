import { Link } from 'react-router-dom';
import { Crown, Sparkles, Trophy, ChevronRight, Users } from 'lucide-react';
import { TeamCrest } from './ClubCrest';

export function findDecidedFinal(matches) {
  if (!Array.isArray(matches)) return null;
  const finals = matches
    .filter((m) => m.stage === 'FINAL' && m.status === 'FULL_TIME' && m.winner_team_id)
    .sort((a, b) => new Date(b.kickoff_at) - new Date(a.kickoff_at) || b.id - a.id);
  return finals[0] || null;
}

export function ChampionsCard({ finalMatch, seasonName, compact = false }) {
  if (!finalMatch || finalMatch.status !== 'FULL_TIME' || !finalMatch.winner_team_id) {
    return null;
  }

  const homeWon = finalMatch.winner_team_id === finalMatch.home_team.id;
  const champion = homeWon ? finalMatch.home_team : finalMatch.away_team;
  const runnerUp = homeWon ? finalMatch.away_team : finalMatch.home_team;
  const hasShootout = (finalMatch.home_penalties || 0) > 0 || (finalMatch.away_penalties || 0) > 0;
  const wonByToss = Boolean(finalMatch.toss_winner_team_id);
  const champScore = homeWon ? finalMatch.home_score : finalMatch.away_score;
  const runnerScore = homeWon ? finalMatch.away_score : finalMatch.home_score;
  const champPen = homeWon ? finalMatch.home_penalties : finalMatch.away_penalties;
  const runnerPen = homeWon ? finalMatch.away_penalties : finalMatch.home_penalties;

  return (
    <section className="relative overflow-hidden rounded-3xl border border-amber-400/50 bg-gradient-to-br from-[#2a1d06] via-[#0c1d30] to-[#1a1608] p-5 sm:p-7 shadow-2xl shadow-amber-950/40">
      {/* Ambient gold glow accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 -right-16 h-56 w-56 rounded-full bg-amber-400/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-20 -left-16 h-56 w-56 rounded-full bg-yellow-500/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-300/80 to-transparent"
      />

      {/* Subtle corner sparkles */}
      <Sparkles
        aria-hidden="true"
        className="pointer-events-none absolute top-4 right-4 h-5 w-5 text-amber-300/60"
      />
      <Sparkles
        aria-hidden="true"
        className="pointer-events-none absolute bottom-4 left-4 h-4 w-4 text-amber-300/40"
      />

      <div className="relative flex flex-col items-center text-center space-y-4">
        {/* Champions Pill */}
        <div className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-400/25 via-yellow-300/25 to-amber-400/25 px-4 py-1.5 ring-1 ring-amber-300/50 shadow-sm">
          <Crown className="h-4 w-4 text-amber-300" />
          <span className="text-[11px] sm:text-xs font-black uppercase tracking-[0.2em] text-amber-200">
            {seasonName ? `${seasonName} Champions` : 'Champions'}
          </span>
          <Crown className="h-4 w-4 text-amber-300" />
        </div>

        {/* Crest with golden ring + trophy */}
        <div className="relative">
          <div className="rounded-full p-1.5 bg-gradient-to-tr from-amber-500 via-yellow-200 to-amber-400 shadow-lg shadow-amber-500/30">
            <div className="rounded-full bg-slate-950 p-1">
              <TeamCrest team={champion} size="lg" />
            </div>
          </div>
          <div className="absolute -bottom-2 -right-2 h-8 w-8 rounded-full bg-gradient-to-br from-yellow-300 to-amber-500 ring-2 ring-slate-950 flex items-center justify-center shadow-md">
            <Trophy className="h-4 w-4 text-slate-950" />
          </div>
        </div>

        {/* Winner Title */}
        <div className="space-y-1">
          <Link
            to={`/teams/${champion.id}`}
            className={`font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-amber-100 via-yellow-200 to-amber-300 hover:brightness-110 transition ${
              compact ? 'text-2xl sm:text-3xl' : 'text-2xl sm:text-4xl'
            }`}
          >
            {champion.name}
          </Link>
          {champion.manager_name && (
            <div className="text-xs text-amber-100/75 font-medium">
              Manager: {champion.manager_name}
            </div>
          )}
        </div>

        {/* Final Score Summary */}
        <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-amber-400/30 bg-slate-950/75 px-4 py-2 text-xs">
          <span className="font-bold text-amber-300 uppercase tracking-wider text-[10px]">
            Final Result
          </span>
          <span className="text-slate-500">•</span>
          <span className="font-semibold text-white">{champion.short_name || champion.name}</span>
          <span className="score-num font-black text-sm text-amber-200">
            {champScore} - {runnerScore}
          </span>
          <span className="font-semibold text-slate-300">{runnerUp.short_name || runnerUp.name}</span>
          {hasShootout && (
            <span className="rounded-md bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-200 score-num ring-1 ring-amber-400/40">
              Pen: {champPen} - {runnerPen}
            </span>
          )}
          {wonByToss && (
            <span className="rounded-md bg-teal-400/20 px-2 py-0.5 text-[10px] font-bold text-teal-200 ring-1 ring-teal-400/40">
              Won by Toss
            </span>
          )}
        </div>

        {/* Runners-Up */}
        <div className="text-[11px] text-slate-300">
          Runners-Up:{' '}
          <Link
            to={`/teams/${runnerUp.id}`}
            className="font-semibold text-slate-100 hover:text-amber-200 transition"
          >
            {runnerUp.name}
          </Link>
        </div>

        {/* Action Links */}
        {!compact && (
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <Link
              to={`/teams/${champion.id}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 hover:brightness-105 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-md shadow-amber-500/20 transition"
            >
              <Users className="h-3.5 w-3.5" />
              View Champions Squad
            </Link>
            <Link
              to={`/matches/${finalMatch.id}`}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-400/35 bg-slate-950/70 hover:bg-slate-900 px-4 py-2 text-xs font-bold text-amber-200 transition"
            >
              Final Match Center
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
