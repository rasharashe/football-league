import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Info, Trophy, Swords } from 'lucide-react';
import { api } from '../api';
import { useLeague } from '../context/LeagueContext';
import { TeamCrest } from '../components/ClubCrest';
import { MatchCard } from '../components/MatchCard';

export function StandingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { selectedSeason, selectedSeasonId, liveTick } = useLeague();
  const [groups, setGroups] = useState([]);
  const [knockoutMatches, setKnockoutMatches] = useState([]);
  const [scorers, setScorers] = useState([]);
  const initialTab = searchParams.get('tab') === 'scorers' ? 'scorers' : 'table';
  const [tab, setTab] = useState(initialTab);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = searchParams.get('tab');
    if (q === 'scorers' || q === 'table') setTab(q);
  }, [searchParams]);

  useEffect(() => {
    if (!selectedSeasonId) return;
    let active = true;
    async function load() {
      try {
        const [gr, matches, sc] = await Promise.all([
          api.get(`/api/v1/seasons/${selectedSeasonId}/standings/grouped`),
          api.get(`/api/v1/seasons/${selectedSeasonId}/matches`),
          api.get(`/api/v1/seasons/${selectedSeasonId}/top-scorers`),
        ]);
        if (!active) return;
        setGroups(gr);
        setKnockoutMatches(matches.filter((m) => m.stage === 'SEMI_FINAL' || m.stage === 'FINAL'));
        setScorers(sc);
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

  function switchTab(next) {
    setTab(next);
    setSearchParams(next === 'scorers' ? { tab: 'scorers' } : {});
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
            <Trophy className="h-5 w-5 text-amber-400" />
            {selectedSeason?.name || 'Season 5'} Standings
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Top 2 teams from each group qualify for the Semi-Finals.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-900 p-1 border border-slate-800 self-start">
          <button
            type="button"
            onClick={() => switchTab('table')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === 'table' ? 'bg-teal-400 text-[#082038]' : 'text-slate-300 hover:text-white'
            }`}
          >
            Group Tables
          </button>
          <button
            type="button"
            onClick={() => switchTab('scorers')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === 'scorers' ? 'bg-teal-400 text-[#082038]' : 'text-slate-300 hover:text-white'
            }`}
          >
            Top Scorers &amp; Cards
          </button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
          Loading standings...
        </div>
      ) : tab === 'table' ? (
        <>
          {groups.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-xs text-slate-400">
              No teams registered yet in this season.
            </div>
          ) : (
            <div className="space-y-5">
              {groups.map((group) => (
                <section
                  key={group.group_name}
                  className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden"
                >
                  <div className="px-4 py-3 border-b border-slate-800 bg-[#082038]/80 flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-widest text-teal-300">
                      {group.group_name}
                    </h3>
                    <span className="text-[11px] text-slate-300">
                      Top 2 → Semi-Finals
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-slate-800 bg-slate-950/50 text-slate-400 text-[11px] uppercase tracking-wider">
                          <th className="py-2.5 pl-4 pr-2 text-left">#</th>
                          <th className="py-2.5 px-2 text-left">Team</th>
                          <th className="py-2.5 px-2 text-center">P</th>
                          <th className="py-2.5 px-2 text-center">W</th>
                          <th className="py-2.5 px-2 text-center">D</th>
                          <th className="py-2.5 px-2 text-center">L</th>
                          <th className="py-2.5 px-2 text-center hidden sm:table-cell">GF</th>
                          <th className="py-2.5 px-2 text-center hidden sm:table-cell">GA</th>
                          <th className="py-2.5 px-2 text-center">GD</th>
                          <th className="py-2.5 px-2 text-center" title="Yellow Cards (-1 pt each)">YC</th>
                          <th className="py-2.5 px-2 text-center" title="Red Cards (-3 pts each)">RC</th>
                          <th className="py-2.5 px-2 text-center" title="Card Score: Yellow = -1, Red = -3">Card Pts</th>
                          <th className="py-2.5 px-2 text-center" title="Total Cards">Cards</th>
                          <th className="py-2.5 pl-2 pr-4 text-right">Pts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {group.rows.map((row) => (
                          <tr key={row.team_id} className="hover:bg-slate-800/30 transition">
                            <td className="py-3 pl-4 pr-2 font-extrabold text-slate-300 score-num">
                              <span
                                className={`inline-flex h-6 w-6 items-center justify-center rounded-lg text-xs ${
                                  row.qualifies_semifinal
                                    ? 'bg-teal-500/20 text-teal-300 ring-1 ring-teal-500/40'
                                    : 'text-slate-400'
                                }`}
                                title={row.qualifies_semifinal ? 'Semi-Final Qualifier' : ''}
                              >
                                {row.position}
                              </span>
                            </td>
                            <td className="py-3 px-2">
                              <Link
                                to={`/teams/${row.team_id}`}
                                className="flex items-center gap-2.5 font-semibold text-white hover:text-teal-300"
                              >
                                <TeamCrest team={row} size="sm" />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate">{row.team_name}</span>
                                    {row.qualifies_semifinal && (
                                      <span className="hidden sm:inline-flex rounded bg-teal-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-teal-300">
                                        SF
                                      </span>
                                    )}
                                    {row.is_playing_live && (
                                      <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-400">
                                        LIVE
                                      </span>
                                    )}
                                  </div>
                                  {row.tie_breaker_note && (
                                    <span className="text-[10px] text-teal-300/90 font-medium">
                                      Tie-break: {row.tie_breaker_note}
                                    </span>
                                  )}
                                </div>
                              </Link>
                            </td>
                            <td className="py-3 px-2 text-center text-slate-300 score-num">{row.played}</td>
                            <td className="py-3 px-2 text-center text-slate-300 score-num">{row.won}</td>
                            <td className="py-3 px-2 text-center text-slate-300 score-num">{row.drawn}</td>
                            <td className="py-3 px-2 text-center text-slate-300 score-num">{row.lost}</td>
                            <td className="py-3 px-2 text-center text-slate-400 score-num hidden sm:table-cell">
                              {row.goals_for}
                            </td>
                            <td className="py-3 px-2 text-center text-slate-400 score-num hidden sm:table-cell">
                              {row.goals_against}
                            </td>
                            <td className="py-3 px-2 text-center font-semibold text-slate-200 score-num">
                              {row.goal_difference > 0 ? `+${row.goal_difference}` : row.goal_difference}
                            </td>
                            <td className="py-3 px-2 text-center text-amber-400 score-num">{row.yellow_cards}</td>
                            <td className="py-3 px-2 text-center text-rose-400 score-num">{row.red_cards}</td>
                            <td className="py-3 px-2 text-center font-semibold text-slate-200 score-num">
                              {row.card_points}
                            </td>
                            <td className="py-3 px-2 text-center text-slate-400 score-num">
                              {row.total_cards}
                            </td>
                            <td className="py-3 pl-2 pr-4 text-right font-black text-teal-300 text-base score-num">
                              {row.points}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
            </div>
          )}

          {/* Knockout Stage (Semi-Finals & Final) */}
          {knockoutMatches.length > 0 && (
            <section className="space-y-3 pt-2">
              <div className="flex items-center gap-2">
                <Swords className="h-4 w-4 text-amber-400" />
                <h3 className="text-xs font-bold uppercase tracking-widest text-amber-300">
                  Knockout Stage (Semi-Finals &amp; Final)
                </h3>
              </div>
              <div className="grid gap-3 md:grid-cols-2 items-stretch">
                {knockoutMatches.map((m) => (
                  <MatchCard key={m.id} match={m} />
                ))}
              </div>
            </section>
          )}

          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-3.5 flex items-start gap-2.5 text-xs text-slate-400">
            <Info className="h-4 w-4 text-teal-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-slate-200">Tie-Breaker Rules:</span>{' '}
              Teams tied on <strong>Points</strong> are separated by <strong>Goal Difference (GD)</strong>, then{' '}
              <strong>Goals Scored (GF)</strong>, then <strong>Card Points</strong> (Yellow = <code>-1</code>, Red = <code>-3</code>), and finally by{' '}
              <strong>Total Number of Cards</strong> (fewest cards wins).
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden">
          {scorers.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No goals or cards recorded yet in this season.
            </div>
          ) : (
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-800 bg-[#082038]/80 text-slate-300 text-[11px] uppercase">
                  <th className="py-3 pl-4 pr-2 text-left">#</th>
                  <th className="py-3 px-2 text-left">Player</th>
                  <th className="py-3 px-2 text-left">Team</th>
                  <th className="py-3 px-2 text-center">Goals</th>
                  <th className="py-3 px-2 text-center">YC</th>
                  <th className="py-3 pr-4 pl-2 text-center">RC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {scorers.map((p, idx) => (
                  <tr key={p.player_id} className="hover:bg-slate-800/30">
                    <td className="py-3 pl-4 pr-2 font-bold text-slate-400 score-num">{idx + 1}</td>
                    <td className="py-3 px-2 font-semibold text-white">
                      {p.player_name}
                      {p.jersey_number ? (
                        <span className="ml-1.5 text-[11px] text-slate-400">#{p.jersey_number}</span>
                      ) : null}
                    </td>
                    <td className="py-3 px-2 text-slate-300">
                      <Link to={`/teams/${p.team_id}`} className="hover:text-teal-300">
                        {p.team_name}
                      </Link>
                    </td>
                    <td className="py-3 px-2 text-center font-extrabold text-teal-300 score-num">
                      {p.goals}
                    </td>
                    <td className="py-3 px-2 text-center text-amber-400 score-num">{p.yellow_cards}</td>
                    <td className="py-3 pr-4 pl-2 text-center text-rose-400 score-num">{p.red_cards}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
