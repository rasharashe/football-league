import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Shield, UserCheck, Users } from 'lucide-react';
import { api } from '../api';
import { useLeague } from '../context/LeagueContext';
import { TeamCrest } from '../components/ClubCrest';

export function TeamsPage() {
  const { id } = useParams();
  const { selectedSeason, selectedSeasonId, liveTick } = useLeague();
  const [teams, setTeams] = useState([]);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id && !selectedSeasonId) {
      setTeams([]);
      setSelectedTeam(null);
      setLoading(false);
      return;
    }
    let active = true;
    async function load() {
      setLoading(true);
      try {
        if (id) {
          const team = await api.get(`/api/v1/teams/${id}`);
          if (active) setSelectedTeam(team);
        } else if (selectedSeasonId) {
          const list = await api.get(`/api/v1/seasons/${selectedSeasonId}/teams`);
          if (active) {
            setTeams(list);
            setSelectedTeam(null);
          }
        }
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
  }, [id, selectedSeasonId, liveTick]);

  if (loading) {
    return <div className="p-8 text-center text-sm text-slate-400">Loading teams...</div>;
  }

  if (id && selectedTeam) {
    return (
      <div className="space-y-5">
        <Link to="/teams" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> All Teams
        </Link>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 flex items-center gap-4">
          <TeamCrest team={selectedTeam} size="lg" />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-extrabold text-white">{selectedTeam.name}</h2>
              <span className="rounded-lg bg-[#097379]/30 px-2 py-0.5 text-[11px] font-bold text-teal-200 ring-1 ring-teal-500/30">
                {selectedTeam.group_name || 'Group A'}
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-1 flex items-center gap-1.5">
              <UserCheck className="h-3.5 w-3.5 text-teal-400" />
              Manager: <span className="font-semibold">{selectedTeam.manager_name || 'TBA'}</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Squad Size: {selectedTeam.players?.length || 0} players
            </p>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300">
              Squad Roster
            </h3>
          </div>
          {selectedTeam.players?.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No players added yet.</div>
          ) : (
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 text-slate-400 text-[11px] uppercase">
                  <th className="py-2.5 pl-4 pr-2 text-left">#</th>
                  <th className="py-2.5 px-2 text-left">Player</th>
                  <th className="py-2.5 px-2 text-center">Pos</th>
                  <th className="py-2.5 px-2 text-center">⚽</th>
                  <th className="py-2.5 px-2 text-center">YC</th>
                  <th className="py-2.5 pr-4 pl-2 text-center">RC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {selectedTeam.players.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pl-4 pr-2 font-bold text-slate-400 score-num">
                      {p.jersey_number ?? '-'}
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="font-semibold text-white">{p.name}</div>
                      {p.house_name && (
                        <div className="text-[11px] text-slate-400">{p.house_name}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                        {p.position}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold text-teal-300 score-num">
                      {p.goals}
                    </td>
                    <td className="py-2.5 px-2 text-center text-amber-400 score-num">
                      {p.yellow_cards}
                    </td>
                    <td className="py-2.5 pr-4 pl-2 text-center text-rose-400 score-num">
                      {p.red_cards}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    );
  }

  const groupNames = Array.from(new Set(teams.map((t) => t.group_name || 'Group A'))).sort();

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
          <Users className="h-5 w-5 text-teal-400" />
          {selectedSeason?.name ? `${selectedSeason.name} ` : ''}Teams
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Tap any team to view its manager and player squad stats.
        </p>
      </div>

      {teams.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
          No teams added to this season yet.
        </div>
      ) : (
        <div className="space-y-6">
          {groupNames.map((gName) => {
            const groupTeams = teams.filter((t) => (t.group_name || 'Group A') === gName);
            return (
              <section key={gName} className="space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-widest text-teal-300 px-1">
                  {gName} ({groupTeams.length} Teams)
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {groupTeams.map((team) => (
                    <Link
                      key={team.id}
                      to={`/teams/${team.id}`}
                      className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex items-center justify-between gap-3 hover:border-teal-400/50 transition"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <TeamCrest team={team} size="md" />
                        <div className="min-w-0">
                          <div className="font-bold text-base text-white truncate">{team.name}</div>
                          <div className="text-xs text-slate-400 truncate">
                            Manager: {team.manager_name || 'TBA'}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="inline-flex items-center gap-1 rounded-xl bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200">
                          <Shield className="h-3 w-3 text-teal-400" />
                          {team.players?.length || 0} Players
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
