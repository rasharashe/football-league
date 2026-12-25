import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Info, Trophy, Swords } from 'lucide-react';
import { api } from '../api';
import { useLeague } from '../context/LeagueContext';
import { TeamCrest } from '../components/ClubCrest';
import { MatchCard } from '../components/MatchCard';
import { ChampionsCard, findDecidedFinal } from '../components/ChampionsCard';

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
    if (!selectedSeasonId) {
      setGroups([]);
      setKnockoutMatches([]);
      setScorers([]);
      setLoading(false);
      return;
    }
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
        setKnockoutMatches(
          matches.filter(
            (m) => m.stage === 'SEMI_FINAL' || m.stage === 'THIRD_PLACE' || m.stage === 'FINAL'
          )
        );
        const filteredScorers = sc.filter((p) => p.goals > 0);
        let rank = 0;
        setScorers(
          filteredScorers.map((p, idx) => {
            const prev = filteredScorers[idx - 1];
            const cards = (p.yellow_cards || 0) + (p.red_cards || 0);
            const prevCards = prev ? (prev.yellow_cards || 0) + (prev.red_cards || 0) : -1;
            if (idx === 0 || p.goals !== prev.goals || cards !== prevCards) {
              rank = idx + 1;
            }
            return { ...p, rank };
          })
        );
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
            {selectedSeason?.name ? `${selectedSeason.name} ` : ''}Standings
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Top 2 teams from each group qualify for the Semi-Finals.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-900 p-1 border border-slate-800 self-start">
          <button
            type="button"
            onClick={() => switchTab('table')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${tab === 'table' ? 'bg-teal-400 text-[#082038]' : 'text-slate-300 hover:text-white'
              }`}
          >
            Group Tables
          </button>
          <button
            type="button"
            onClick={() => switchTab('scorers')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${tab === 'scorers' ? 'bg-teal-400 text-[#082038]' : 'text-slate-300 hover:text-white'
              }`}
          >
            Top Scorers
          </button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
          Loading standings...
        </div>
      ) : tab === 'table' ? (
        <>
          {/* Champions Card on Standings Page when Final is decided */}
          {findDecidedFinal(knockoutMatches) && (
            <ChampionsCard
              finalMatch={findDecidedFinal(knockoutMatches)}
              seasonName={selectedSeason?.name}
            />
          )}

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
                    {/* <span className="text-[11px] text-slate-300">
                      Top 2 → Semi-Finals
                    </span> */}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-slate-800 bg-slate-950/50 text-slate-400 text-[11px] uppercase tracking-wider">
                          <th className="py-2.5 pl-4 pr-2 text-left">#</th>
                          <th className="py-2.5 px-2 text-left">Team</th>
                          <th className="py-2.5 px-2 text-center" title="Matches Played">P</th>
                          <th className="py-2.5 px-2 text-center" title="Wins">W</th>
                          <th className="py-2.5 px-2 text-center" title="Draws">D</th>
                          <th className="py-2.5 px-2 text-center" title="Losses">L</th>
                          <th className="py-2.5 px-2 text-center" title="Goals Scored">GF</th>
                          <th className="py-2.5 px-2 text-center" title="Goals Conceded">GA</th>
                          <th className="py-2.5 px-2 text-center" title="Goal Difference">GD</th>
                          <th className="py-2.5 pl-2 pr-4 text-right" title="Points">Pts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {group.rows.map((row) => (
                          <tr key={row.team_id} className="hover:bg-slate-800/30 transition">
                            <td className="py-3 pl-4 pr-2 font-extrabold text-slate-300 score-num">
                              <span
                                className={`inline-flex h-6 w-6 items-center justify-center rounded-lg text-xs ${row.qualifies_semifinal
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
                                </div>
                              </Link>
                            </td>
                            <td className="py-3 px-2 text-center text-slate-300 score-num">{row.played}</td>
                            <td className="py-3 px-2 text-center text-slate-300 score-num">{row.won}</td>
                            <td className="py-3 px-2 text-center text-slate-300 score-num">{row.drawn}</td>
                            <td className="py-3 px-2 text-center text-slate-300 score-num">{row.lost}</td>
                            <td className="py-3 px-2 text-center text-slate-400 score-num">
                              {row.goals_for}
                            </td>
                            <td className="py-3 px-2 text-center text-slate-400 score-num">
                              {row.goals_against}
                            </td>
                            <td className="py-3 px-2 text-center font-semibold text-slate-200 score-num">
                              {row.goal_difference > 0 ? `+${row.goal_difference}` : row.goal_difference}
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

          {/* Knockout Stage (Semi-Finals, 3rd Place & Final) */}
          {knockoutMatches.length > 0 && (
            <section className="space-y-3 pt-2">
              <div className="flex items-center gap-2">
                <Swords className="h-4 w-4 text-amber-400" />
                <h3 className="text-xs font-bold uppercase tracking-widest text-amber-300">
                  Knockout Stage (Semi-Finals, 3rd Place &amp; Final)
                </h3>
              </div>
              <div className="grid gap-3 md:grid-cols-2 items-stretch">
                {knockoutMatches.map((m) => (
                  <MatchCard key={m.id} match={m} />
                ))}
              </div>
            </section>
          )}

          {/* <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-3.5 flex items-start gap-2.5 text-xs text-slate-400">
            <Info className="h-4 w-4 text-teal-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-slate-200">Tie-Breaker Rules:</span>{' '}
              Teams tied on <strong>Points</strong> are separated by <strong>Goal Difference (GD)</strong>, then{' '}
              <strong>Goals Scored (GF)</strong>, then <strong>Card Points</strong> (Yellow = <code>-1</code>, Red = <code>-3</code>), and finally by{' '}
              <strong>Total Number of Cards</strong> (fewest cards wins).
            </div>
          </div> */}
        </>
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden">
          {scorers.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No goals scored yet in this season.
            </div>
          ) : (
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-800 bg-[#082038]/80 text-slate-300 text-[11px] uppercase">
                  <th className="py-3 pl-4 pr-2 text-left">#</th>
                  <th className="py-3 px-2 text-left">Player</th>
                  <th className="py-3 px-2 text-left">Team</th>
                  <th className="py-3 pr-4 pl-2 text-right">Goals</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {scorers.map((p) => (
                  <tr key={p.player_id} className="hover:bg-slate-800/30">
                    <td
                      className={`py-3 pl-4 pr-2 font-bold score-num ${
                        p.rank === 1 ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      {p.rank}
                    </td>
                    <td className="py-3 px-2 font-semibold text-white">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>
                          {p.player_name}
                          {p.jersey_number ? (
                            <span className="ml-1.5 text-[11px] text-slate-400">#{p.jersey_number}</span>
                          ) : null}
                        </span>
                        {p.yellow_cards > 0 && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-300"
                            title={`${p.yellow_cards} Yellow Card${p.yellow_cards > 1 ? 's' : ''}`}
                          >
                            <span className="inline-block h-2.5 w-2 rounded-[1px] bg-amber-400" />
                            {p.yellow_cards > 1 ? p.yellow_cards : ''}
                          </span>
                        )}
                        {p.red_cards > 0 && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-400"
                            title={`${p.red_cards} Red Card${p.red_cards > 1 ? 's' : ''}`}
                          >
                            <span className="inline-block h-2.5 w-2 rounded-[1px] bg-rose-500" />
                            {p.red_cards > 1 ? p.red_cards : ''}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-2 text-slate-300">
                      <Link to={`/teams/${p.team_id}`} className="hover:text-teal-300">
                        {p.team_name}
                      </Link>
                    </td>
                    <td className="py-3 pr-4 pl-2 text-right font-extrabold text-teal-300 score-num">
                      ⚽ {p.goals}
                    </td>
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
