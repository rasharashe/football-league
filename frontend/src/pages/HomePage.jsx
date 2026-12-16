import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, CalendarDays, ChevronRight, Flame, Award, Trophy } from 'lucide-react';
import { api } from '../api';
import { useLeague } from '../context/LeagueContext';
import { MatchCard } from '../components/MatchCard';
import { SponsorsSection } from '../components/SponsorsSection';
import { isLiveStatus } from '../components/StatusBadge';
import { LeagueLogo, TeamCrest } from '../components/ClubCrest';

export function HomePage() {
  const { selectedSeason, selectedSeasonId, sponsors, liveTick } = useLeague();
  const [matches, setMatches] = useState([]);
  const [standings, setStandings] = useState([]);
  const [scorers, setScorers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!selectedSeasonId) return;
    let active = true;
    async function load() {
      try {
        const [mAll, st, sc] = await Promise.all([
          api.get(`/api/v1/seasons/${selectedSeasonId}/matches`),
          api.get(`/api/v1/seasons/${selectedSeasonId}/standings`),
          api.get(`/api/v1/seasons/${selectedSeasonId}/top-scorers`),
        ]);
        if (!active) return;
        setMatches(mAll);
        setStandings(st);
        setScorers(sc.filter((p) => p.goals > 0));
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

  const liveMatches = matches.filter((m) => isLiveStatus(m.status));

  // Last completed match (most recent FULL_TIME)
  const completedMatches = [...matches]
    .filter((m) => m.status === 'FULL_TIME')
    .sort((a, b) => new Date(b.kickoff_at) - new Date(a.kickoff_at) || b.id - a.id);

  // Next upcoming match (earliest SCHEDULED)
  const upcomingMatches = [...matches]
    .filter((m) => m.status === 'SCHEDULED')
    .sort((a, b) => new Date(a.kickoff_at) - new Date(b.kickoff_at) || a.id - b.id);

  // Spotlight slots:
  // 1) Last completed match, 2) Next upcoming match (or 2nd-last completed match if no upcoming match)
  const spotlightCards = [];
  if (completedMatches.length > 0) {
    spotlightCards.push({ label: 'Last Match Result', match: completedMatches[0] });
    if (upcomingMatches.length > 0) {
      spotlightCards.push({ label: 'Next Match', match: upcomingMatches[0] });
    } else if (completedMatches.length > 1) {
      spotlightCards.push({ label: 'Previous Match', match: completedMatches[1] });
    }
  } else if (upcomingMatches.length > 0) {
    spotlightCards.push({ label: 'Next Match', match: upcomingMatches[0] });
    if (upcomingMatches.length > 1) {
      spotlightCards.push({ label: 'Following Match', match: upcomingMatches[1] });
    }
  }

  return (
    <div className="space-y-5">
      {/* Hero Banner — Focus Kaithakkund Navy (#082038) & Teal (#097379) */}
      <section className="rounded-2xl border border-[#097379]/40 bg-gradient-to-r from-[#082038] via-[#093b4f] to-[#097379]/75 p-5 sm:p-6 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-4">
            <LeagueLogo logoUrl={selectedSeason?.logo_url} size="lg" />
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-400/15 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-teal-200 ring-1 ring-teal-300/30 mb-1.5">
                Focus Kaithakkund • {selectedSeason?.name || 'Season 5'}
              </span>
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                {selectedSeason?.league_name || 'Focus Football League'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-200/90 mt-0.5">
                Live match scores, half updates, goal scorers, cards &amp; point table.
              </p>
            </div>
          </div>

          <Link
            to="/fixtures"
            className="inline-flex items-center gap-2 rounded-xl bg-teal-400 hover:bg-teal-300 px-4 py-2.5 text-xs font-bold text-[#082038] transition self-start sm:self-center shrink-0 shadow"
          >
            <CalendarDays className="h-4 w-4" />
            All Fixtures
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      {/* Top Sponsors Strip */}
      <SponsorsSection sponsors={sponsors} variant="banner" />

      {/* Live Matches */}
      {liveMatches.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-rose-400" />
            <h3 className="text-xs font-bold uppercase tracking-widest text-rose-400">
              Live Now
            </h3>
          </div>
          <div className="grid gap-3">
            {liveMatches.map((m) => (
              <MatchCard key={m.id} match={m} />
            ))}
          </div>
        </section>
      )}

      {/* Matchday Spotlight: Last Completed Match + Next Upcoming (or 2nd-last Completed) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-teal-400" />
            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300">
              Matchday Spotlight
            </h3>
          </div>
          <Link
            to="/fixtures"
            className="inline-flex items-center gap-1 text-xs font-semibold text-teal-300 hover:text-teal-200"
          >
            All Fixtures <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
            Loading matches...
          </div>
        ) : spotlightCards.length === 0 && liveMatches.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
            No matches scheduled yet for {selectedSeason?.name || 'this season'}.
          </div>
        ) : spotlightCards.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2">
            {spotlightCards.map(({ label, match }) => (
              <div key={match.id} className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-teal-300/90 px-1">
                  {label}
                </div>
                <MatchCard match={match} />
              </div>
            ))}
          </div>
        ) : null}
      </section>

      {/* Point Table Snapshot + Top Scorers Side-by-Side */}
      {(standings.length > 0 || scorers.length > 0) && (
        <div className="grid gap-4 lg:grid-cols-5">
          {standings.length > 0 && (
            <section className="lg:col-span-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 sm:p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-amber-400" />
                  <h3 className="text-xs font-bold uppercase tracking-widest text-slate-200">
                    Point Table
                  </h3>
                </div>
                <Link
                  to="/standings"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-teal-300 hover:text-teal-200"
                >
                  Full Table <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 text-left">
                      <th className="py-2 pr-2">#</th>
                      <th className="py-2">Team</th>
                      <th className="py-2 text-center">P</th>
                      <th className="py-2 text-center">GD</th>
                      <th className="py-2 text-center">Card Pts</th>
                      <th className="py-2 text-right">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {standings.slice(0, 6).map((row) => (
                      <tr key={row.team_id} className="hover:bg-slate-800/30">
                        <td className="py-2.5 pr-2 font-bold text-slate-400">{row.position}</td>
                        <td className="py-2.5">
                          <Link
                            to={`/teams/${row.team_id}`}
                            className="flex items-center gap-2 font-semibold text-white hover:text-teal-300"
                          >
                            <TeamCrest team={row} size="xs" />
                            <span className="truncate">{row.team_name}</span>
                            {row.is_playing_live && (
                              <span
                                className="h-2 w-2 rounded-full bg-rose-500 animate-pulse shrink-0"
                                title="Playing Live"
                              />
                            )}
                          </Link>
                        </td>
                        <td className="py-2.5 text-center text-slate-300 score-num">{row.played}</td>
                        <td className="py-2.5 text-center text-slate-300 score-num">
                          {row.goal_difference > 0 ? `+${row.goal_difference}` : row.goal_difference}
                        </td>
                        <td className="py-2.5 text-center text-slate-400 score-num">
                          {row.card_points}
                        </td>
                        <td className="py-2.5 text-right font-extrabold text-teal-300 score-num">
                          {row.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Top Scorers Widget */}
          <section className="lg:col-span-2 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-teal-400" />
                <h3 className="text-xs font-bold uppercase tracking-widest text-slate-200">
                  Top Scorers
                </h3>
              </div>
              <Link
                to="/standings?tab=scorers"
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-300 hover:text-teal-200"
              >
                All Scorers <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {scorers.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                No goals scored yet this season.
              </p>
            ) : (
              <div className="space-y-2">
                {scorers.slice(0, 5).map((player, idx) => (
                  <Link
                    key={player.player_id}
                    to={`/teams/${player.team_id}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2.5 hover:border-teal-500/30 transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`h-6 w-6 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 ${
                          idx === 0
                            ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {player.player_name}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {player.team_name}
                          {player.jersey_number ? ` • #${player.jersey_number}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#097379]/25 px-2.5 py-1 text-xs font-black text-teal-200 ring-1 ring-teal-500/30 score-num shrink-0">
                      ⚽ {player.goals}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
