import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Award,
  CalendarPlus,
  Check,
  Download,
  FileSpreadsheet,
  LogOut,
  Plus,
  Search,
  Settings,
  Trash2,
  Trophy,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { api, assetUrl } from '../../api';
import { useLeague } from '../../context/LeagueContext';
import { MatchCard } from '../../components/MatchCard';
import { LeagueLogo, TeamCrest } from '../../components/ClubCrest';

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const {
    adminUser,
    authChecked,
    logout,
    seasons,
    selectedSeason,
    selectedSeasonId,
    setSelectedSeasonId,
    refreshSeasons,
    triggerRefresh,
    liveTick,
  } = useLeague();

  const [tab, setTab] = useState('matches'); // matches | teams | players | table | sponsors | settings
  const [matches, setMatches] = useState([]);
  const [teams, setTeams] = useState([]);
  const [globalPlayers, setGlobalPlayers] = useState([]);
  const [playerSearch, setPlayerSearch] = useState('');
  const [standings, setStandings] = useState([]);
  const [adjustments, setAdjustments] = useState([]);
  const [sponsors, setSponsors] = useState([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Form states
  const [newTeam, setNewTeam] = useState({
    name: '',
    short_name: '',
    manager_name: '',
    manager_phone: '',
    primary_color: '#097379',
    group_name: 'Group A',
    logo_url: '',
  });
  const [expandedTeamId, setExpandedTeamId] = useState(null);
  const [newPlayer, setNewPlayer] = useState({
    name: '',
    house_name: '',
    phone: '',
    jersey_number: '',
    position: 'MID',
  });
  const [assignExisting, setAssignExisting] = useState({
    player_id: '',
    jersey_number: '',
    position: 'MID',
  });

  // Global Player Directory states
  const [newGlobalPlayer, setNewGlobalPlayer] = useState({
    name: '',
    house_name: '',
    phone: '',
    default_position: 'MID',
  });
  const [quickAssignTeam, setQuickAssignTeam] = useState({}); // { [playerId]: teamId }
  const [autoCreateTeamsImport, setAutoCreateTeamsImport] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState(null);

  const [newMatch, setNewMatch] = useState({
    home_team_id: '',
    away_team_id: '',
    matchday: 1,
    stage: 'GROUP',
    venue: 'Focus Club Turf',
    kickoff_at: new Date().toISOString().slice(0, 16),
  });

  const [newSponsor, setNewSponsor] = useState({
    name: '',
    tagline: '',
    logo_url: '',
    display_order: 1,
  });

  const [newAdjustment, setNewAdjustment] = useState({
    team_id: '',
    points_delta: 0,
    reason: '',
  });

  const [newSeasonName, setNewSeasonName] = useState('');
  const [copyFromSeasonId, setCopyFromSeasonId] = useState('');
  const [copyPlayers, setCopyPlayers] = useState(true);
  const [importSourceSeasonId, setImportSourceSeasonId] = useState('');

  useEffect(() => {
    if (authChecked && !adminUser) {
      navigate('/admin/login', { replace: true });
    }
  }, [authChecked, adminUser, navigate]);

  const loadAdminData = useCallback(async () => {
    if (!selectedSeasonId || !adminUser) return;
    try {
      const [m, t, gp, st, adj, sp] = await Promise.all([
        api.get(`/api/v1/seasons/${selectedSeasonId}/matches`),
        api.get(`/api/v1/admin/seasons/${selectedSeasonId}/teams`),
        api.get('/api/v1/admin/players'),
        api.get(`/api/v1/seasons/${selectedSeasonId}/standings`),
        api.get(`/api/v1/admin/seasons/${selectedSeasonId}/adjustments`),
        api.get(`/api/v1/admin/sponsors?season_id=${selectedSeasonId}`),
      ]);
      setMatches(m);
      setTeams(t);
      setGlobalPlayers(gp);
      setStandings(st);
      setAdjustments(adj);
      setSponsors(sp);
    } catch (e) {
      console.error(e);
    }
  }, [selectedSeasonId, adminUser, liveTick]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  function notify(msg) {
    setErrorMsg('');
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(''), 4000);
  }

  async function handleUploadImage(file, onUrl) {
    if (!file) return;
    try {
      const res = await api.upload(file);
      onUrl(res.url);
      notify('Image uploaded');
    } catch (e) {
      setErrorMsg(e.message || 'Upload failed');
    }
  }

  async function handleCreateTeam(e) {
    e.preventDefault();
    try {
      await api.post('/api/v1/admin/teams', {
        ...newTeam,
        season_id: selectedSeasonId,
        logo_url: newTeam.logo_url || null,
      });
      setNewTeam({
        name: '',
        short_name: '',
        manager_name: '',
        manager_phone: '',
        primary_color: '#097379',
        group_name: 'Group A',
        logo_url: '',
      });
      await loadAdminData();
      triggerRefresh();
      notify('Team created');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleUpdateTeamGroup(teamId, groupName) {
    try {
      await api.patch(`/api/v1/admin/teams/${teamId}`, { group_name: groupName });
      await loadAdminData();
      triggerRefresh();
      notify(`Moved team to ${groupName}`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleGenerateSemiFinals() {
    try {
      await api.post(`/api/v1/admin/seasons/${selectedSeasonId}/generate-semifinals`, {});
      await loadAdminData();
      triggerRefresh();
      notify('Semi-Finals generated (Group A #1 vs Group B #2, Group B #1 vs Group A #2)');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleDeleteTeam(teamId) {
    if (!confirm('Delete this team and its season roster/matches?')) return;
    try {
      await api.delete(`/api/v1/admin/teams/${teamId}`);
      await loadAdminData();
      triggerRefresh();
      notify('Team removed');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleAddNewPlayerToTeam(e, teamId) {
    e.preventDefault();
    try {
      await api.post(`/api/v1/admin/teams/${teamId}/players`, {
        name: newPlayer.name,
        house_name: newPlayer.house_name,
        phone: newPlayer.phone || null,
        jersey_number: newPlayer.jersey_number ? Number(newPlayer.jersey_number) : null,
        position: newPlayer.position,
      });
      setNewPlayer({ name: '', house_name: '', phone: '', jersey_number: '', position: 'MID' });
      await loadAdminData();
      triggerRefresh();
      notify('Player created & added to team');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleAssignExistingPlayerToTeam(e, teamId) {
    e.preventDefault();
    if (!assignExisting.player_id) return;
    try {
      await api.post(`/api/v1/admin/teams/${teamId}/players`, {
        player_id: Number(assignExisting.player_id),
        jersey_number: assignExisting.jersey_number ? Number(assignExisting.jersey_number) : null,
        position: assignExisting.position,
      });
      setAssignExisting({ player_id: '', jersey_number: '', position: 'MID' });
      await loadAdminData();
      triggerRefresh();
      notify('Existing player assigned to team');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleTransferPlayerTeam(currentTeamId, playerId, nextTeamId) {
    if (!nextTeamId || Number(nextTeamId) === currentTeamId) return;
    try {
      await api.patch(`/api/v1/admin/teams/${currentTeamId}/players/${playerId}`, {
        team_id: Number(nextTeamId),
      });
      await loadAdminData();
      triggerRefresh();
      notify('Player transferred to new team');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleRemovePlayerFromTeam(teamId, playerId) {
    try {
      await api.delete(`/api/v1/admin/teams/${teamId}/players/${playerId}`);
      await loadAdminData();
      triggerRefresh();
      notify('Removed player from this season team');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  // Global Player handlers
  async function handleCreateGlobalPlayer(e) {
    e.preventDefault();
    try {
      await api.post('/api/v1/admin/players', {
        name: newGlobalPlayer.name,
        house_name: newGlobalPlayer.house_name,
        phone: newGlobalPlayer.phone || null,
        default_position: newGlobalPlayer.default_position,
      });
      setNewGlobalPlayer({ name: '', house_name: '', phone: '', default_position: 'MID' });
      await loadAdminData();
      notify('Global player created');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleQuickAssignPlayer(playerId) {
    const teamId = quickAssignTeam[playerId];
    if (!teamId) return;
    try {
      const gp = globalPlayers.find((p) => p.id === playerId);
      await api.post(`/api/v1/admin/teams/${teamId}/players`, {
        player_id: playerId,
        position: gp?.default_position || 'MID',
      });
      await loadAdminData();
      triggerRefresh();
      notify(`Assigned ${gp?.name || 'player'} for ${selectedSeason?.name}`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleDeleteGlobalPlayer(playerId) {
    if (!confirm('Delete this player completely from all seasons?')) return;
    try {
      await api.delete(`/api/v1/admin/players/${playerId}/profile`);
      await loadAdminData();
      triggerRefresh();
      notify('Player profile deleted');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleSpreadsheetImport(e) {
    const file = e.target.files?.[0];
    if (!file || !selectedSeasonId) return;
    setImporting(true);
    setImportSummary(null);
    setErrorMsg('');
    try {
      const result = await api.uploadPlayers(selectedSeasonId, file, autoCreateTeamsImport);
      setImportSummary(result);
      await loadAdminData();
      triggerRefresh();
      notify(
        `Imported: ${result.created_players} new players, ${result.assigned_count} assigned to teams`
      );
    } catch (err) {
      setErrorMsg(err.message || 'Failed to import file');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  }

  function downloadSampleCsv() {
    const csv = [
      'player_name,house_name,phone,team_name,jersey_number,position,group_name',
      'Rashad K,Kallayi House,9876500001,Focus Strikers FC,10,FWD,Group A',
      'Ameen P,Pallikkara,9876500002,Malabar United,7,MID,Group A',
      'Niyas M,Meethal House,9876500003,Green Valley Rovers,9,FWD,Group B',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'focus_league_players_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCreateMatch(e) {
    e.preventDefault();
    try {
      await api.post('/api/v1/admin/matches', {
        season_id: selectedSeasonId,
        home_team_id: Number(newMatch.home_team_id),
        away_team_id: Number(newMatch.away_team_id),
        matchday: Number(newMatch.matchday),
        stage: newMatch.stage,
        venue: newMatch.venue,
        kickoff_at: new Date(newMatch.kickoff_at).toISOString(),
      });
      await loadAdminData();
      triggerRefresh();
      notify('Match scheduled');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleDeleteMatch(matchId) {
    if (!confirm('Delete this match?')) return;
    try {
      await api.delete(`/api/v1/admin/matches/${matchId}`);
      await loadAdminData();
      triggerRefresh();
      notify('Match deleted');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleCreateSponsor(e) {
    e.preventDefault();
    try {
      await api.post('/api/v1/admin/sponsors', {
        ...newSponsor,
        season_id: selectedSeasonId,
        logo_url: newSponsor.logo_url || null,
        display_order: Number(newSponsor.display_order || 0),
        is_active: true,
      });
      setNewSponsor({ name: '', tagline: '', logo_url: '', display_order: 1 });
      await loadAdminData();
      triggerRefresh();
      notify('Sponsor added');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleDeleteSponsor(sponsorId) {
    try {
      await api.delete(`/api/v1/admin/sponsors/${sponsorId}`);
      await loadAdminData();
      triggerRefresh();
      notify('Sponsor deleted');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleCreateAdjustment(e) {
    e.preventDefault();
    try {
      await api.post('/api/v1/admin/adjustments', {
        season_id: selectedSeasonId,
        team_id: Number(newAdjustment.team_id),
        points_delta: Number(newAdjustment.points_delta),
        reason: newAdjustment.reason,
      });
      setNewAdjustment({ team_id: '', points_delta: 0, reason: '' });
      await loadAdminData();
      triggerRefresh();
      notify('Point adjustment applied');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleDeleteAdjustment(id) {
    try {
      await api.delete(`/api/v1/admin/adjustments/${id}`);
      await loadAdminData();
      triggerRefresh();
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleCreateSeason(e) {
    e.preventDefault();
    if (!newSeasonName.trim()) return;
    try {
      const sourceId =
        copyFromSeasonId === 'none'
          ? null
          : copyFromSeasonId
          ? Number(copyFromSeasonId)
          : selectedSeasonId || null;
      const created = await api.post('/api/v1/admin/seasons', {
        name: newSeasonName.trim(),
        league_name: selectedSeason?.league_name || 'Focus Football League',
        club_name: selectedSeason?.club_name || 'Focus Kaithakkund',
        logo_url: selectedSeason?.logo_url || null,
        is_active: true,
        copy_from_season_id: sourceId,
        copy_players: copyPlayers,
      });
      setNewSeasonName('');
      await refreshSeasons();
      setSelectedSeasonId(created.id);
      notify(`Created & activated ${created.name}${sourceId ? ' with carried-over teams' : ''}`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleCarryOverTeams(e) {
    e.preventDefault();
    if (!importSourceSeasonId || !selectedSeasonId) return;
    try {
      const res = await api.post(`/api/v1/admin/seasons/${selectedSeasonId}/carry-over`, {
        source_season_id: Number(importSourceSeasonId),
        include_players: true,
      });
      await loadAdminData();
      triggerRefresh();
      notify(`Carried over ${res.copied_teams} team(s) with squads into ${selectedSeason?.name}`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleSetActiveSeason(seasonId) {
    try {
      await api.patch(`/api/v1/admin/seasons/${seasonId}`, { is_active: true });
      await refreshSeasons();
      setSelectedSeasonId(seasonId);
      notify('Active season updated');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  if (!authChecked || !adminUser) {
    return <div className="p-8 text-center text-sm text-slate-400">Checking admin access...</div>;
  }

  const filteredGlobalPlayers = globalPlayers.filter((p) => {
    if (!playerSearch.trim()) return true;
    const q = playerSearch.trim().toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      (p.house_name || '').toLowerCase().includes(q) ||
      (p.phone || '').toLowerCase().includes(q)
    );
  });

  const tabs = [
    { key: 'matches', label: 'Matches', icon: CalendarPlus },
    { key: 'teams', label: 'Teams & Squads', icon: Users },
    { key: 'players', label: 'Players & Import', icon: UserPlus },
    { key: 'table', label: 'Point Table', icon: Trophy },
    { key: 'sponsors', label: 'Sponsors', icon: Award },
    { key: 'settings', label: 'Seasons', icon: Settings },
  ];

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
        <div>
          <h2 className="text-lg font-extrabold text-white">
            Admin Console • {selectedSeason?.name || 'Season 5'}
          </h2>
          <p className="text-xs text-slate-400">
            Signed in as <span className="text-emerald-400 font-semibold">{adminUser.username}</span>
          </p>
        </div>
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

      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
          <Check className="h-4 w-4" /> {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap transition ${
                tab === t.key
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB: MATCHES */}
      {tab === 'matches' && (
        <div className="space-y-5">
          <form
            onSubmit={handleCreateMatch}
            className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              Schedule New Match
            </h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <select
                required
                value={newMatch.home_team_id}
                onChange={(e) => setNewMatch({ ...newMatch, home_team_id: e.target.value })}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="">Home Team...</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.group_name})
                  </option>
                ))}
              </select>
              <select
                required
                value={newMatch.away_team_id}
                onChange={(e) => setNewMatch({ ...newMatch, away_team_id: e.target.value })}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="">Away Team...</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.group_name})
                  </option>
                ))}
              </select>
              <select
                value={newMatch.stage}
                onChange={(e) => setNewMatch({ ...newMatch, stage: e.target.value })}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="GROUP">Group Stage</option>
                <option value="SEMI_FINAL">Semi-Final</option>
                <option value="FINAL">Final</option>
              </select>
              <input
                type="datetime-local"
                required
                value={newMatch.kickoff_at}
                onChange={(e) => setNewMatch({ ...newMatch, kickoff_at: e.target.value })}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newMatch.venue}
                onChange={(e) => setNewMatch({ ...newMatch, venue: e.target.value })}
                placeholder="Venue / Turf"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min="1"
                  value={newMatch.matchday}
                  onChange={(e) => setNewMatch({ ...newMatch, matchday: e.target.value })}
                  className="w-16 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                  title="Matchday"
                />
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3 py-2 text-xs font-bold text-slate-950"
                >
                  + Add
                </button>
              </div>
            </div>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#097379]/40 bg-[#082038]/60 p-4">
            <div>
              <div className="text-xs font-bold text-teal-300">Knockout Stage Shortcut</div>
              <div className="text-[11px] text-slate-300">
                Auto-pair Group A #1 vs Group B #2 and Group B #1 vs Group A #2 into Semi-Finals.
              </div>
            </div>
            <button
              type="button"
              onClick={handleGenerateSemiFinals}
              className="rounded-xl bg-teal-400 hover:bg-teal-300 px-3.5 py-2 text-xs font-bold text-[#082038]"
            >
              Generate Semi-Finals
            </button>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300">
              Tap Any Match to Open Pitch-Side Live Score Console
            </h3>
            <div className="grid gap-3 md:grid-cols-2">
              {matches.map((m) => (
                <div key={m.id} className="space-y-1.5">
                  <MatchCard match={m} adminLink />
                  <div className="flex justify-end px-1">
                    <button
                      type="button"
                      onClick={() => handleDeleteMatch(m.id)}
                      className="text-[11px] text-rose-400 hover:text-rose-300 inline-flex items-center gap-1"
                    >
                      <Trash2 className="h-3 w-3" /> Delete Match
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: TEAMS & SQUADS */}
      {tab === 'teams' && (
        <div className="space-y-5">
          {seasons.length > 1 && (
            <form
              onSubmit={handleCarryOverTeams}
              className="rounded-2xl border border-[#097379]/40 bg-[#082038]/60 p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <div className="text-xs font-bold text-teal-300">
                  Carry Over Teams from Previous Season
                </div>
                <div className="text-[11px] text-slate-300">
                  Import teams, managers &amp; player squads into {selectedSeason?.name}.
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  required
                  value={importSourceSeasonId}
                  onChange={(e) => setImportSourceSeasonId(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value="">Choose source season...</option>
                  {seasons
                    .filter((s) => s.id !== selectedSeasonId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
                <button
                  type="submit"
                  className="rounded-xl bg-teal-400 hover:bg-teal-300 px-3.5 py-2 text-xs font-bold text-[#082038]"
                >
                  Import Teams
                </button>
              </div>
            </form>
          )}

          <form
            onSubmit={handleCreateTeam}
            className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              Add New Team ({selectedSeason?.name})
            </h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={newTeam.name}
                onChange={(e) => setNewTeam({ ...newTeam, name: e.target.value })}
                placeholder="Team Name (e.g. Focus Strikers FC)"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                required
                maxLength={6}
                value={newTeam.short_name}
                onChange={(e) => setNewTeam({ ...newTeam, short_name: e.target.value })}
                placeholder="Short Code (e.g. FSF)"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white uppercase"
              />
              <input
                type="text"
                required
                value={newTeam.manager_name}
                onChange={(e) => setNewTeam({ ...newTeam, manager_name: e.target.value })}
                placeholder="Manager Name"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newTeam.manager_phone}
                onChange={(e) => setNewTeam({ ...newTeam, manager_phone: e.target.value })}
                placeholder="Manager Phone (Admin only)"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <select
                value={newTeam.group_name}
                onChange={(e) => setNewTeam({ ...newTeam, group_name: e.target.value })}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="Group A">Group A</option>
                <option value="Group B">Group B</option>
                <option value="Group C">Group C</option>
                <option value="Group D">Group D</option>
              </select>
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-400">Color:</label>
                <input
                  type="color"
                  value={newTeam.primary_color}
                  onChange={(e) => setNewTeam({ ...newTeam, primary_color: e.target.value })}
                  className="h-9 w-12 rounded border border-slate-700 bg-slate-950 cursor-pointer"
                />
                <label className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-300 cursor-pointer hover:border-emerald-500">
                  <Upload className="h-3.5 w-3.5" />
                  {newTeam.logo_url ? 'Logo Ready' : 'Upload Logo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      handleUploadImage(e.target.files?.[0], (url) =>
                        setNewTeam((prev) => ({ ...prev, logo_url: url }))
                      )
                    }
                  />
                </label>
              </div>
              <button
                type="submit"
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950"
              >
                + Create Team
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {teams.map((team) => {
              const expanded = expandedTeamId === team.id;
              return (
                <div
                  key={team.id}
                  className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden"
                >
                  <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <TeamCrest team={team} size="md" />
                      <div>
                        <div className="font-bold text-sm text-white">{team.name}</div>
                        <div className="text-xs text-slate-400">
                          Manager: {team.manager_name || 'TBA'}
                          {team.manager_phone ? ` • ${team.manager_phone}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={team.group_name || 'Group A'}
                        onChange={(e) => handleUpdateTeamGroup(team.id, e.target.value)}
                        className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-teal-300"
                      >
                        <option value="Group A">Group A</option>
                        <option value="Group B">Group B</option>
                        <option value="Group C">Group C</option>
                        <option value="Group D">Group D</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setExpandedTeamId(expanded ? null : team.id)}
                        className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-emerald-300"
                      >
                        {expanded ? 'Hide Squad' : `Manage Squad (${team.players.length})`}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTeam(team.id)}
                        className="rounded-xl bg-rose-500/15 hover:bg-rose-500/25 p-2 text-rose-400"
                        title="Delete Team"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="border-t border-slate-800 bg-slate-950/60 p-4 space-y-4">
                      {/* Assign existing global player */}
                      <form
                        onSubmit={(e) => handleAssignExistingPlayerToTeam(e, team.id)}
                        className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2"
                      >
                        <div className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
                          Assign Existing Player from Directory (for {selectedSeason?.name})
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <select
                            required
                            value={assignExisting.player_id}
                            onChange={(e) =>
                              setAssignExisting({ ...assignExisting, player_id: e.target.value })
                            }
                            className="flex-1 min-w-[200px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          >
                            <option value="">Choose player...</option>
                            {globalPlayers.map((gp) => (
                              <option key={gp.id} value={gp.id}>
                                {gp.name}
                                {gp.house_name ? ` — ${gp.house_name}` : ''}
                                {gp.phone ? ` (${gp.phone})` : ''}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min="1"
                            max="99"
                            value={assignExisting.jersey_number}
                            onChange={(e) =>
                              setAssignExisting({
                                ...assignExisting,
                                jersey_number: e.target.value,
                              })
                            }
                            placeholder="#"
                            className="w-16 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          />
                          <select
                            value={assignExisting.position}
                            onChange={(e) =>
                              setAssignExisting({ ...assignExisting, position: e.target.value })
                            }
                            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          >
                            <option value="GK">GK</option>
                            <option value="DEF">DEF</option>
                            <option value="MID">MID</option>
                            <option value="FWD">FWD</option>
                          </select>
                          <button
                            type="submit"
                            className="rounded-xl bg-teal-400 hover:bg-teal-300 px-3.5 py-2 text-xs font-bold text-[#082038]"
                          >
                            Assign to Team
                          </button>
                        </div>
                      </form>

                      {/* Or create brand new player & add */}
                      <form
                        onSubmit={(e) => handleAddNewPlayerToTeam(e, team.id)}
                        className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2"
                      >
                        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                          Or Create New Player &amp; Add to {team.short_name}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            required
                            value={newPlayer.name}
                            onChange={(e) => setNewPlayer({ ...newPlayer, name: e.target.value })}
                            placeholder="Player Name"
                            className="flex-1 min-w-[140px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          />
                          <input
                            type="text"
                            value={newPlayer.house_name}
                            onChange={(e) =>
                              setNewPlayer({ ...newPlayer, house_name: e.target.value })
                            }
                            placeholder="House Name"
                            className="flex-1 min-w-[130px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          />
                          <input
                            type="text"
                            value={newPlayer.phone}
                            onChange={(e) => setNewPlayer({ ...newPlayer, phone: e.target.value })}
                            placeholder="Phone"
                            className="w-32 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          />
                          <input
                            type="number"
                            min="1"
                            max="99"
                            value={newPlayer.jersey_number}
                            onChange={(e) =>
                              setNewPlayer({ ...newPlayer, jersey_number: e.target.value })
                            }
                            placeholder="#"
                            className="w-16 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          />
                          <select
                            value={newPlayer.position}
                            onChange={(e) =>
                              setNewPlayer({ ...newPlayer, position: e.target.value })
                            }
                            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          >
                            <option value="GK">GK</option>
                            <option value="DEF">DEF</option>
                            <option value="MID">MID</option>
                            <option value="FWD">FWD</option>
                          </select>
                          <button
                            type="submit"
                            className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2 text-xs font-bold text-slate-950"
                          >
                            + Add Player
                          </button>
                        </div>
                      </form>

                      {/* Current squad list with season transfer & remove */}
                      <div className="grid sm:grid-cols-2 gap-2">
                        {team.players.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="truncate">
                                <span className="font-bold text-slate-400 mr-1.5">
                                  #{p.jersey_number ?? '-'}
                                </span>
                                <span className="font-semibold text-white">{p.name}</span>
                                <span className="ml-1.5 text-[10px] text-slate-400">
                                  {p.position}
                                </span>
                              </div>
                              {(p.house_name || p.phone) && (
                                <div className="text-[10px] text-slate-400 truncate">
                                  {p.house_name}
                                  {p.house_name && p.phone ? ' • ' : ''}
                                  {p.phone}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {teams.length > 1 && (
                                <select
                                  title="Transfer player to another team in this season"
                                  value={team.id}
                                  onChange={(e) =>
                                    handleTransferPlayerTeam(team.id, p.id, e.target.value)
                                  }
                                  className="rounded-lg border border-slate-700 bg-slate-950 px-1.5 py-1 text-[10px] text-slate-300 max-w-[90px]"
                                >
                                  {teams.map((opt) => (
                                    <option key={opt.id} value={opt.id}>
                                      {opt.short_name}
                                    </option>
                                  ))}
                                </select>
                              )}
                              <button
                                type="button"
                                onClick={() => handleRemovePlayerFromTeam(team.id, p.id)}
                                title="Remove from this season's team"
                                className="text-rose-400 hover:text-rose-300 p-1"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB: GLOBAL PLAYERS DIRECTORY & EXCEL/CSV IMPORT */}
      {tab === 'players' && (
        <div className="space-y-5">
          {/* Bulk Import Card */}
          <div className="rounded-2xl border border-[#097379]/40 bg-[#082038]/60 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-widest text-teal-300 flex items-center gap-1.5">
                  <FileSpreadsheet className="h-4 w-4" />
                  Bulk Upload Players via Excel (.xlsx) or CSV
                </h3>
                <p className="text-xs text-slate-300 mt-1">
                  Columns supported:{' '}
                  <code className="text-teal-200">player_name</code>,{' '}
                  <code className="text-teal-200">house_name</code>,{' '}
                  <code className="text-teal-200">phone</code>,{' '}
                  <code className="text-teal-200">team_name</code> (assigns to{' '}
                  <strong>{selectedSeason?.name}</strong>),{' '}
                  <code className="text-teal-200">jersey_number</code>,{' '}
                  <code className="text-teal-200">position</code>,{' '}
                  <code className="text-teal-200">group_name</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={downloadSampleCsv}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-teal-400 px-3 py-2 text-xs font-semibold text-teal-200"
              >
                <Download className="h-3.5 w-3.5" /> Sample CSV Template
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="inline-flex items-center gap-2 rounded-xl bg-teal-400 hover:bg-teal-300 px-4 py-2.5 text-xs font-bold text-[#082038] cursor-pointer">
                <Upload className="h-4 w-4" />
                {importing ? 'Importing...' : `Upload Excel / CSV for ${selectedSeason?.name}`}
                <input
                  type="file"
                  accept=".csv,.xlsx,.xlsm"
                  disabled={importing}
                  className="hidden"
                  onChange={handleSpreadsheetImport}
                />
              </label>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoCreateTeamsImport}
                  onChange={(e) => setAutoCreateTeamsImport(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-teal-400"
                />
                Auto-create team in {selectedSeason?.name} if team_name doesn&apos;t exist yet
              </label>
            </div>

            {importSummary && (
              <div className="rounded-xl bg-slate-950/80 border border-teal-500/30 p-3 text-xs text-slate-200 space-y-1">
                <div className="font-bold text-teal-300">Import Complete:</div>
                <div className="flex flex-wrap gap-4">
                  <span>New Players Created: <strong>{importSummary.created_players}</strong></span>
                  <span>Existing Players Matched: <strong>{importSummary.updated_players}</strong></span>
                  <span>New Teams Created: <strong>{importSummary.created_teams}</strong></span>
                  <span>Assigned to {selectedSeason?.name}: <strong>{importSummary.assigned_count}</strong></span>
                </div>
                {importSummary.errors?.length > 0 && (
                  <div className="text-rose-300 text-[11px] pt-1">
                    {importSummary.errors.join(' | ')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Create Global Player Form */}
          <form
            onSubmit={handleCreateGlobalPlayer}
            className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              Create Independent Player Profile
            </h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="text"
                required
                value={newGlobalPlayer.name}
                onChange={(e) => setNewGlobalPlayer({ ...newGlobalPlayer, name: e.target.value })}
                placeholder="Player Name (e.g. Rashad)"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newGlobalPlayer.house_name}
                onChange={(e) =>
                  setNewGlobalPlayer({ ...newGlobalPlayer, house_name: e.target.value })
                }
                placeholder="House Name"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newGlobalPlayer.phone}
                onChange={(e) =>
                  setNewGlobalPlayer({ ...newGlobalPlayer, phone: e.target.value })
                }
                placeholder="Phone Number"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <select
                value={newGlobalPlayer.default_position}
                onChange={(e) =>
                  setNewGlobalPlayer({ ...newGlobalPlayer, default_position: e.target.value })
                }
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="GK">GK</option>
                <option value="DEF">DEF</option>
                <option value="MID">MID</option>
                <option value="FWD">FWD</option>
              </select>
              <button
                type="submit"
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950"
              >
                + Save Player
              </button>
            </div>
          </form>

          {/* Players Directory with Season History & Quick Assign */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300">
                All Registered Players ({filteredGlobalPlayers.length})
              </h3>
              <div className="relative w-full sm:w-72">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                  placeholder="Search name, house name or phone..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 pl-8 pr-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {filteredGlobalPlayers.map((gp) => {
                const currentSeasonEntry = gp.assignments.find(
                  (a) => a.season_id === selectedSeasonId
                );
                return (
                  <div
                    key={gp.id}
                    className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-white flex items-center gap-2">
                          <span className="truncate">{gp.name}</span>
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                            {gp.default_position}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {gp.house_name || 'No house name'}
                          {gp.phone ? ` • ${gp.phone}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteGlobalPlayer(gp.id)}
                        className="text-rose-400 hover:text-rose-300 p-1"
                        title="Delete player completely"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Season history */}
                    {gp.assignments.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {gp.assignments.map((a) => (
                          <span
                            key={`${a.season_id}-${a.team_id}`}
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium ${
                              a.season_id === selectedSeasonId
                                ? 'bg-teal-500/15 text-teal-200 ring-1 ring-teal-500/30'
                                : 'bg-slate-950 text-slate-300 border border-slate-800'
                            }`}
                          >
                            <strong>{a.season_name}:</strong> {a.team_name}
                            {a.goals > 0 ? ` • ⚽ ${a.goals}` : ''}
                            {a.yellow_cards > 0 ? ` • 🟨 ${a.yellow_cards}` : ''}
                            {a.red_cards > 0 ? ` • 🟥 ${a.red_cards}` : ''}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500">
                        Not assigned to any season team yet.
                      </div>
                    )}

                    {/* Quick assign / change team for selectedSeason */}
                    <div className="pt-2 border-t border-slate-800/80 flex items-center gap-2">
                      <select
                        value={
                          quickAssignTeam[gp.id] ??
                          (currentSeasonEntry ? String(currentSeasonEntry.team_id) : '')
                        }
                        onChange={(e) =>
                          setQuickAssignTeam((prev) => ({ ...prev, [gp.id]: e.target.value }))
                        }
                        className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="">
                          Select team for {selectedSeason?.name}...
                        </option>
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleQuickAssignPlayer(gp.id)}
                        className="rounded-xl bg-teal-400 hover:bg-teal-300 px-3 py-1.5 text-xs font-bold text-[#082038] shrink-0"
                      >
                        {currentSeasonEntry ? 'Switch Team' : 'Assign'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB: POINT TABLE MANAGEMENT */}
      {tab === 'table' && (
        <div className="space-y-5">
          <form
            onSubmit={handleCreateAdjustment}
            className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              Manual Point Table Adjustment (Optional)
            </h3>
            <p className="text-xs text-slate-400">
              Standings update automatically from match scores &amp; cards. Use this only if an admin needs to add bonus points or deduct points.
            </p>
            <div className="grid sm:grid-cols-4 gap-3">
              <select
                required
                value={newAdjustment.team_id}
                onChange={(e) => setNewAdjustment({ ...newAdjustment, team_id: e.target.value })}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="">Select Team...</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                required
                value={newAdjustment.points_delta}
                onChange={(e) => setNewAdjustment({ ...newAdjustment, points_delta: e.target.value })}
                placeholder="Points (+/- e.g. -1)"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                required
                value={newAdjustment.reason}
                onChange={(e) => setNewAdjustment({ ...newAdjustment, reason: e.target.value })}
                placeholder="Reason (e.g. Late arrival)"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950"
              >
                Apply Adjustment
              </button>
            </div>
          </form>

          {adjustments.length > 0 && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Active Adjustments
              </h4>
              {adjustments.map((adj) => (
                <div
                  key={adj.id}
                  className="flex items-center justify-between rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-white">{adj.team_name}</span>{' '}
                    <span className={adj.points_delta >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      ({adj.points_delta > 0 ? `+${adj.points_delta}` : adj.points_delta} pts)
                    </span>{' '}
                    <span className="text-slate-400">— {adj.reason}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteAdjustment(adj.id)}
                    className="text-rose-400 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300">
                Current Point Table Preview
              </h3>
              <Link to="/standings" className="text-xs text-emerald-400 font-semibold">
                Open Public Table →
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 text-left">#</th>
                    <th className="py-2 text-left">Team</th>
                    <th className="py-2 text-center">P</th>
                    <th className="py-2 text-center">GD</th>
                    <th className="py-2 text-center">YC</th>
                    <th className="py-2 text-center">RC</th>
                    <th className="py-2 text-center">Card Pts</th>
                    <th className="py-2 text-center">Cards</th>
                    <th className="py-2 text-right">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {standings.map((r) => (
                    <tr key={r.team_id}>
                      <td className="py-2 font-bold text-slate-400">{r.position}</td>
                      <td className="py-2 font-semibold text-white">{r.team_name}</td>
                      <td className="py-2 text-center">{r.played}</td>
                      <td className="py-2 text-center">{r.goal_difference}</td>
                      <td className="py-2 text-center text-amber-400">{r.yellow_cards}</td>
                      <td className="py-2 text-center text-rose-400">{r.red_cards}</td>
                      <td className="py-2 text-center font-semibold text-slate-200">{r.card_points}</td>
                      <td className="py-2 text-center">{r.total_cards}</td>
                      <td className="py-2 text-right font-bold text-emerald-400">{r.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: SPONSORS */}
      {tab === 'sponsors' && (
        <div className="space-y-5">
          <form
            onSubmit={handleCreateSponsor}
            className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              Add Tournament Sponsor
            </h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={newSponsor.name}
                onChange={(e) => setNewSponsor({ ...newSponsor, name: e.target.value })}
                placeholder="Sponsor Name"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newSponsor.tagline}
                onChange={(e) => setNewSponsor({ ...newSponsor, tagline: e.target.value })}
                placeholder="Tagline (e.g. Title Sponsor)"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <label className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-300 cursor-pointer hover:border-emerald-500">
                <Upload className="h-3.5 w-3.5" />
                {newSponsor.logo_url ? 'Sponsor Logo Ready' : 'Upload Sponsor Logo'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    handleUploadImage(e.target.files?.[0], (url) =>
                      setNewSponsor((prev) => ({ ...prev, logo_url: url }))
                    )
                  }
                />
              </label>
              <button
                type="submit"
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950"
              >
                + Add Sponsor
              </button>
            </div>
          </form>

          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
            {sponsors.map((sp) => (
              <div
                key={sp.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {sp.logo_url ? (
                    <img
                      src={assetUrl(sp.logo_url)}
                      alt={sp.name}
                      className="h-11 w-11 rounded-xl object-contain bg-white p-1 shrink-0"
                    />
                  ) : (
                    <div className="h-11 w-11 rounded-xl bg-emerald-500/15 flex items-center justify-center text-emerald-300 font-bold text-xs shrink-0">
                      {sp.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-white truncate">{sp.name}</div>
                    <div className="text-[11px] text-slate-400 truncate">{sp.tagline || 'Sponsor'}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteSponsor(sp.id)}
                  className="text-rose-400 hover:text-rose-300 shrink-0"
                  title="Remove Sponsor"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: SEASONS */}
      {tab === 'settings' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 flex items-center gap-4">
            <LeagueLogo size="lg" />
            <div>
              <h3 className="text-sm font-extrabold text-white">Focus Kaithakkund — Focus Football League</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Official club crest is permanently active across all seasons.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleCreateSeason}
            className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              Season Management
            </h3>
            <div className="grid sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={newSeasonName}
                onChange={(e) => setNewSeasonName(e.target.value)}
                placeholder="New Season Name (e.g. Season 6)"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white"
              />
              <select
                value={copyFromSeasonId || (selectedSeasonId ? String(selectedSeasonId) : '')}
                onChange={(e) => setCopyFromSeasonId(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="none">Start empty (no teams)</option>
                {seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    Carry over teams from {s.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 inline-flex items-center justify-center gap-1"
              >
                <Plus className="h-4 w-4" /> Create &amp; Activate Season
              </button>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={copyPlayers}
                onChange={(e) => setCopyPlayers(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950 text-emerald-500"
              />
              Also carry over player squads when copying teams to the new season
            </label>
            <div className="space-y-2 pt-2">
              {seasons.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-bold text-white">{s.name}</span>
                    <span className="ml-2 text-slate-400">({s.league_name})</span>
                  </div>
                  {s.is_active ? (
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400">
                      Active Season
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSetActiveSeason(s.id)}
                      className="rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-1 text-[11px] font-semibold text-slate-200"
                    >
                      Set Active
                    </button>
                  )}
                </div>
              ))}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
