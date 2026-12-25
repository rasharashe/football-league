import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Award,
  CalendarPlus,
  Check,
  Download,
  FileSpreadsheet,
  Globe,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  UserPlus,
  Users,
  X,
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
    liveUsers,
    setLiveUsers,
  } = useLeague();

  const [tab, setTab] = useState('matches'); // matches | teams | players | table | sponsors | settings
  const [matches, setMatches] = useState([]);
  const [teams, setTeams] = useState([]);
  const [globalPlayers, setGlobalPlayers] = useState([]);
  const [playerSearch, setPlayerSearch] = useState('');
  const [groupedStandings, setGroupedStandings] = useState([]);
  const [adjustments, setAdjustments] = useState([]);
  const [sponsors, setSponsors] = useState([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Team & squad edit states
  const [editingTeam, setEditingTeam] = useState(null); // { id, name, short_name, manager_name, manager_phone, primary_color, group_name, logo_url }
  const [editingSquadPlayer, setEditingSquadPlayer] = useState(null); // { team_id, id, name, house_name, phone, jersey_number, position }
  const [editingGlobalPlayer, setEditingGlobalPlayer] = useState(null); // { id, name, house_name, phone, default_position }
  const [editingMatch, setEditingMatch] = useState(null); // { id, home_team_id, away_team_id, matchday, stage, venue, kickoff_at, time_tba, notes }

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
  const [includeThirdPlace, setIncludeThirdPlace] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState(null);

  const [newMatch, setNewMatch] = useState({
    home_team_id: '',
    away_team_id: '',
    matchday: 1,
    stage: 'GROUP',
    venue: 'Focus Club Turf',
    kickoff_at: '',
    time_tba: true,
  });

  const [autoSchedule, setAutoSchedule] = useState({
    start_at: '',
    interval_minutes: 60,
    venue: 'Focus Club Turf',
    double_round_robin: false,
    replace_existing_group_matches: false,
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

  // Users / Matchday Operators management state
  const [usersList, setUsersList] = useState([]);
  const [appStats, setAppStats] = useState(null);
  const [newUserForm, setNewUserForm] = useState({
    username: '',
    password: '',
    role: 'MATCHDAY',
  });
  const [resetPwdUser, setResetPwdUser] = useState(null); // { id, username, password }

  useEffect(() => {
    if (!authChecked) return;
    if (!adminUser) {
      navigate('/admin/login', { replace: true });
    } else if (adminUser.role === 'MATCHDAY') {
      navigate('/matchday', { replace: true });
    }
  }, [authChecked, adminUser, navigate]);

  const loadAdminData = useCallback(async () => {
    if (!adminUser || adminUser.role !== 'ADMIN') return;
    try {
      const [gp, online, ul, stats] = await Promise.all([
        api.get('/api/v1/admin/players'),
        api.get('/api/v1/admin/live-users').catch(() => null),
        api.get('/api/v1/admin/users').catch(() => []),
        api.get('/api/v1/admin/app-stats').catch(() => null),
      ]);
      setGlobalPlayers(gp);
      setUsersList(ul);
      if (online) {
        setLiveUsers(online);
      }
      if (stats) {
        setAppStats(stats);
      }

      if (!selectedSeasonId) {
        setMatches([]);
        setTeams([]);
        setGroupedStandings([]);
        setAdjustments([]);
        setSponsors([]);
        return;
      }

      const [m, t, stGroups, adj, sp] = await Promise.all([
        api.get(`/api/v1/seasons/${selectedSeasonId}/matches`),
        api.get(`/api/v1/admin/seasons/${selectedSeasonId}/teams`),
        api.get(`/api/v1/seasons/${selectedSeasonId}/standings/grouped`),
        api.get(`/api/v1/admin/seasons/${selectedSeasonId}/adjustments`),
        api.get(`/api/v1/admin/sponsors?season_id=${selectedSeasonId}`),
      ]);
      setMatches(m);
      setTeams(t);
      setGroupedStandings(stGroups);
      setAdjustments(adj);
      setSponsors(sp);
    } catch (e) {
      console.error(e);
    }
  }, [selectedSeasonId, adminUser, liveTick, setLiveUsers]);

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

  function startEditTeam(team) {
    setEditingTeam({
      id: team.id,
      name: team.name || '',
      short_name: team.short_name || '',
      manager_name: team.manager_name || '',
      manager_phone: team.manager_phone || '',
      primary_color: team.primary_color || '#097379',
      group_name: team.group_name || 'Group A',
      logo_url: team.logo_url || '',
    });
  }

  async function handleSaveTeamEdit(e) {
    e.preventDefault();
    if (!editingTeam) return;
    try {
      await api.patch(`/api/v1/admin/teams/${editingTeam.id}`, {
        name: editingTeam.name.trim(),
        short_name: editingTeam.short_name.trim().toUpperCase(),
        manager_name: editingTeam.manager_name.trim(),
        manager_phone: editingTeam.manager_phone ? editingTeam.manager_phone.trim() : null,
        primary_color: editingTeam.primary_color,
        group_name: editingTeam.group_name,
        logo_url: editingTeam.logo_url || null,
      });
      setEditingTeam(null);
      await loadAdminData();
      triggerRefresh();
      notify('Team & manager updated');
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

  async function handleGenerateFinal() {
    try {
      await api.post(`/api/v1/admin/seasons/${selectedSeasonId}/generate-final`, {
        include_third_place: includeThirdPlace,
      });
      await loadAdminData();
      triggerRefresh();
      notify(
        includeThirdPlace
          ? '3rd Place match & Final generated!'
          : 'Final match generated!'
      );
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleGenerateThirdPlace() {
    try {
      await api.post(`/api/v1/admin/seasons/${selectedSeasonId}/generate-third-place`, {});
      await loadAdminData();
      triggerRefresh();
      notify('3rd Place match generated!');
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

  async function handleSaveSquadPlayerEdit(e) {
    e.preventDefault();
    if (!editingSquadPlayer) return;
    try {
      await api.patch(
        `/api/v1/admin/teams/${editingSquadPlayer.team_id}/players/${editingSquadPlayer.id}`,
        {
          name: editingSquadPlayer.name.trim(),
          house_name: editingSquadPlayer.house_name.trim(),
          phone: editingSquadPlayer.phone ? editingSquadPlayer.phone.trim() : null,
          jersey_number: editingSquadPlayer.jersey_number
            ? Number(editingSquadPlayer.jersey_number)
            : null,
          position: editingSquadPlayer.position,
        }
      );
      setEditingSquadPlayer(null);
      await loadAdminData();
      triggerRefresh();
      notify('Player updated');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleSaveGlobalPlayerEdit(e) {
    e.preventDefault();
    if (!editingGlobalPlayer) return;
    try {
      await api.patch(`/api/v1/admin/players/${editingGlobalPlayer.id}/profile`, {
        name: editingGlobalPlayer.name.trim(),
        house_name: editingGlobalPlayer.house_name.trim(),
        phone: editingGlobalPlayer.phone ? editingGlobalPlayer.phone.trim() : null,
        default_position: editingGlobalPlayer.default_position,
      });
      setEditingGlobalPlayer(null);
      await loadAdminData();
      triggerRefresh();
      notify('Player profile updated');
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
      'Rashad K,Kallayi House,9876500001,Focus Strikers FC,10,Forward,Group A',
      'Ameen P,Pallikkara,9876500002,Malabar United,7,Midfielder,Group A',
      'Niyas M,Meethal House,9876500003,Green Valley Rovers,9,Defender,Group B',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'focus_league_players_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  function toLocalInputValue(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  }

  async function handleCreateMatch(e) {
    e.preventDefault();
    try {
      const useTba = newMatch.time_tba || !newMatch.kickoff_at;
      await api.post('/api/v1/admin/matches', {
        season_id: selectedSeasonId,
        home_team_id: Number(newMatch.home_team_id),
        away_team_id: Number(newMatch.away_team_id),
        matchday: Number(newMatch.matchday),
        stage: newMatch.stage,
        venue: newMatch.venue,
        kickoff_at: useTba ? null : new Date(newMatch.kickoff_at).toISOString(),
        time_tba: useTba,
      });
      await loadAdminData();
      triggerRefresh();
      notify('Match scheduled');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleAutoGenerateSchedule(e) {
    e.preventDefault();
    try {
      const created = await api.post(
        `/api/v1/admin/seasons/${selectedSeasonId}/generate-schedule`,
        {
          start_at: autoSchedule.start_at ? new Date(autoSchedule.start_at).toISOString() : null,
          interval_minutes: Number(autoSchedule.interval_minutes || 60),
          venue: autoSchedule.venue || 'Focus Club Turf',
          double_round_robin: autoSchedule.double_round_robin,
          replace_existing_group_matches: autoSchedule.replace_existing_group_matches,
        }
      );
      await loadAdminData();
      triggerRefresh();
      notify(`Created ${created.length} alternating group fixtures with max team rest gap`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  function startEditMatch(m) {
    setEditingMatch({
      id: m.id,
      home_team_id: String(m.home_team.id),
      away_team_id: String(m.away_team.id),
      matchday: m.matchday,
      stage: m.stage || 'GROUP',
      venue: m.venue || 'Focus Club Turf',
      kickoff_at: m.time_tba ? '' : toLocalInputValue(m.kickoff_at),
      time_tba: Boolean(m.time_tba),
      notes: m.notes || '',
    });
  }

  async function handleSaveMatchEdit(e) {
    e.preventDefault();
    if (!editingMatch) return;
    try {
      const useTba = editingMatch.time_tba || !editingMatch.kickoff_at;
      await api.patch(`/api/v1/admin/matches/${editingMatch.id}`, {
        home_team_id: Number(editingMatch.home_team_id),
        away_team_id: Number(editingMatch.away_team_id),
        matchday: Number(editingMatch.matchday),
        stage: editingMatch.stage,
        venue: editingMatch.venue,
        kickoff_at: useTba ? null : new Date(editingMatch.kickoff_at).toISOString(),
        time_tba: useTba,
        notes: editingMatch.notes || null,
      });
      setEditingMatch(null);
      await loadAdminData();
      triggerRefresh();
      notify('Match updated');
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

  async function handleDeleteSeason(season) {
    const activeWarning = season.is_active ? '\n\nNote: This is currently the ACTIVE season!' : '';
    const confirmed = confirm(
      `Delete "${season.name}" permanently?${activeWarning}\n\nThis removes all teams, matches, scores, and sponsors in this season. Global player profiles will be kept.`
    );
    if (!confirmed) return;
    try {
      await api.delete(`/api/v1/admin/seasons/${season.id}`);
      const remaining = seasons.filter((s) => s.id !== season.id);
      if (selectedSeasonId === season.id) {
        const next = remaining.find((s) => s.is_active) || remaining[0];
        setSelectedSeasonId(next ? next.id : null);
      }
      await refreshSeasons();
      triggerRefresh();
      notify(`Deleted season "${season.name}"`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    try {
      await api.post('/api/v1/admin/users', {
        username: newUserForm.username.trim(),
        password: newUserForm.password,
        role: newUserForm.role,
        is_active: true,
      });
      setNewUserForm({ username: '', password: '', role: 'MATCHDAY' });
      await loadAdminData();
      notify('User account created');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleToggleUserActive(u) {
    try {
      await api.patch(`/api/v1/admin/users/${u.id}`, { is_active: !u.is_active });
      await loadAdminData();
      notify(`${u.username} ${u.is_active ? 'disabled' : 'enabled'}`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleResetUserPassword(e) {
    e.preventDefault();
    if (!resetPwdUser) return;
    try {
      await api.patch(`/api/v1/admin/users/${resetPwdUser.id}`, {
        password: resetPwdUser.password,
      });
      setResetPwdUser(null);
      notify('Password updated');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleDeleteUser(u) {
    if (!window.confirm(`Delete user "${u.username}"?`)) return;
    try {
      await api.delete(`/api/v1/admin/users/${u.id}`);
      await loadAdminData();
      notify(`Deleted user ${u.username}`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  if (!authChecked || !adminUser || adminUser.role !== 'ADMIN') {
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
    { key: 'users', label: 'Users', icon: ShieldCheck },
    { key: 'settings', label: 'Seasons', icon: Settings },
  ];

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
        <div>
          <h2 className="text-lg font-extrabold text-white">
            Admin Console{selectedSeason?.name ? ` • ${selectedSeason.name}` : ''}
          </h2>
          <p className="text-xs text-slate-400">
            Signed in as <span className="text-emerald-400 font-semibold">{adminUser.username}</span>
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {liveUsers && (
            <div
              title={`${liveUsers.online_users} unique user(s) online (${liveUsers.active_connections} open tab(s)/connection(s))`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-300"
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span>{liveUsers.online_users} Live</span>
              {liveUsers.active_connections > liveUsers.online_users && (
                <span className="text-[10px] font-medium text-emerald-200/75">
                  ({liveUsers.active_connections} tabs)
                </span>
              )}
            </div>
          )}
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

      {/* App & Browser Audience Stats */}
      {appStats && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-teal-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                App Installs &amp; Browser Visitors
              </h3>
            </div>
            <button
              type="button"
              onClick={loadAdminData}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition cursor-pointer"
              title="Refresh stats"
            >
              <RefreshCw className="h-3 w-3" /> Refresh
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-teal-500/30 bg-teal-500/10 p-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-teal-300">
                <span>Installed App</span>
                <Download className="h-3.5 w-3.5" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-white">{appStats.installed_users}</div>
              <div className="mt-1 text-[10px] text-teal-200/80">
                Android {appStats.installed_android} • iOS {appStats.installed_ios}
                {appStats.installed_desktop > 0 ? ` • PC ${appStats.installed_desktop}` : ''}
              </div>
            </div>

            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-sky-300">
                <span>Browser Only</span>
                <Globe className="h-3.5 w-3.5" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-white">{appStats.browser_only_users}</div>
              <div className="mt-1 text-[10px] text-sky-200/80">
                Android {appStats.browser_android} • iOS {appStats.browser_ios}
                {appStats.browser_desktop > 0 ? ` • PC ${appStats.browser_desktop}` : ''}
              </div>
            </div>

            <div className="rounded-xl border border-slate-700/80 bg-slate-800/60 p-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                <span>Total Devices</span>
                <Users className="h-3.5 w-3.5" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-white">{appStats.total_unique_users}</div>
              <div className="mt-1 text-[10px] text-slate-400">
                Unique anonymous IDs
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-300">
                <span>Active (24h)</span>
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-white">{appStats.active_today}</div>
              <div className="mt-1 text-[10px] text-emerald-200/80">
                {liveUsers ? `${liveUsers.online_users} online right now` : 'Seen in last 24h'}
              </div>
            </div>
          </div>
          <p className="mt-2.5 text-[10px] text-slate-500">
            Note: On iPhone (Safari), the Home Screen app uses separate storage from Safari, so an iOS user who visits in Safari and then opens the installed app counts once in each until Safari is unused.
          </p>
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

      {!selectedSeasonId && tab !== 'settings' && tab !== 'players' && tab !== 'users' && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-200">
            No season created yet. Create your first tournament season to add teams, schedules, and standings.
          </div>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className="rounded-xl bg-amber-400 hover:bg-amber-300 px-3.5 py-2 text-xs font-bold text-slate-950"
          >
            Create First Season
          </button>
        </div>
      )}

      {/* TAB: MATCHES */}
      {tab === 'matches' && (
        <div className="space-y-5">
          {/* Auto-Generate Balanced Alternating Group Schedule */}
          <form
            onSubmit={handleAutoGenerateSchedule}
            className="rounded-2xl border border-[#097379]/40 bg-[#082038]/60 p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-widest text-teal-300 flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4" />
                  Create Group Schedule (Auto Alternating Sets)
                </h3>
                <p className="text-[11px] text-slate-300 mt-1">
                  Generates group fixtures in balanced sets (e.g. 1 match from Group A + 1 match from Group B per set) with maximum rest gap so no team plays back-to-back. Kickoff time is optional.
                </p>
              </div>
              <button
                type="submit"
                disabled={!selectedSeasonId || teams.length < 2}
                className="rounded-xl bg-teal-400 hover:bg-teal-300 disabled:opacity-50 px-4 py-2 text-xs font-bold text-[#082038] shrink-0"
              >
                Create Schedule
              </button>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                  Start Date &amp; Time (Optional)
                </label>
                <input
                  type="datetime-local"
                  value={autoSchedule.start_at}
                  onChange={(e) => setAutoSchedule({ ...autoSchedule, start_at: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                  Minutes Between Matches
                </label>
                <input
                  type="number"
                  min="10"
                  disabled={!autoSchedule.start_at}
                  value={autoSchedule.interval_minutes}
                  onChange={(e) =>
                    setAutoSchedule({ ...autoSchedule, interval_minutes: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                  Venue / Turf
                </label>
                <input
                  type="text"
                  value={autoSchedule.venue}
                  onChange={(e) => setAutoSchedule({ ...autoSchedule, venue: e.target.value })}
                  placeholder="Focus Club Turf"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSchedule.double_round_robin}
                  onChange={(e) =>
                    setAutoSchedule({ ...autoSchedule, double_round_robin: e.target.checked })
                  }
                  className="rounded border-slate-700 bg-slate-950 text-teal-400"
                />
                Home &amp; Away (2 rounds per group)
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSchedule.replace_existing_group_matches}
                  onChange={(e) =>
                    setAutoSchedule({
                      ...autoSchedule,
                      replace_existing_group_matches: e.target.checked,
                    })
                  }
                  className="rounded border-slate-700 bg-slate-950 text-teal-400"
                />
                Replace existing scheduled group matches
              </label>
            </div>
          </form>

          {/* Manual Schedule New Match */}
          <form
            onSubmit={handleCreateMatch}
            className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                Add Single Match Manually
              </h3>
              <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newMatch.time_tba}
                  onChange={(e) =>
                    setNewMatch({
                      ...newMatch,
                      time_tba: e.target.checked,
                      kickoff_at: e.target.checked ? '' : newMatch.kickoff_at,
                    })
                  }
                  className="rounded border-slate-700 bg-slate-950 text-emerald-500"
                />
                Time TBA (no fixed time)
              </label>
            </div>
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
                <option value="THIRD_PLACE">3rd Place</option>
                <option value="FINAL">Final</option>
              </select>
              <input
                type="datetime-local"
                disabled={newMatch.time_tba}
                value={newMatch.kickoff_at}
                onChange={(e) => setNewMatch({ ...newMatch, kickoff_at: e.target.value })}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white disabled:opacity-40"
                title="Optional kickoff date & time"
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
                  title="Matchday / Set"
                />
                <button
                  type="submit"
                  disabled={!selectedSeasonId}
                  className="flex-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 px-3 py-2 text-xs font-bold text-slate-950"
                >
                  + Add
                </button>
              </div>
            </div>
          </form>

          {(() => {
            const groupMatches = matches.filter((m) => m.stage === 'GROUP');
            const completedGroups = groupMatches.filter((m) => m.status === 'FULL_TIME').length;
            const allGroupFullTime =
              groupMatches.length > 0 && completedGroups === groupMatches.length;
            const semiFinals = matches.filter((m) => m.stage === 'SEMI_FINAL');
            const thirdPlaceMatches = matches.filter((m) => m.stage === 'THIRD_PLACE');
            const finalMatches = matches.filter((m) => m.stage === 'FINAL');
            const allSemiFullTime =
              semiFinals.length >= 2 &&
              semiFinals.slice(0, 2).every((m) => m.status === 'FULL_TIME');
            const unresolvedSfs = semiFinals
              .slice(0, 2)
              .filter((m) => m.status === 'FULL_TIME' && !m.winner_team_id);
            const canGenerateSemi = allGroupFullTime && semiFinals.length < 2;
            const canGenerateFinal =
              allSemiFullTime && unresolvedSfs.length === 0 && finalMatches.length === 0;
            const canGenerateThirdPlace =
              allSemiFullTime &&
              unresolvedSfs.length === 0 &&
              finalMatches.length >= 1 &&
              thirdPlaceMatches.length === 0;

            if (semiFinals.length >= 2 && finalMatches.length >= 1 && thirdPlaceMatches.length >= 1) {
              return null;
            }

            return (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
                {semiFinals.length < 2 && (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-teal-300">Knockout Stage — Semi-Finals</div>
                      <div className="text-[11px] text-slate-300">
                        {allGroupFullTime
                          ? 'All group matches are Full Time. Auto-pair Group A #1 vs Group B #2 and Group B #1 vs Group A #2.'
                          : groupMatches.length === 0
                          ? 'Create group stage matches first.'
                          : `Group stage progress: ${completedGroups}/${groupMatches.length} matches Full Time. Finish all group matches to unlock Semi-Finals.`}
                      </div>
                    </div>
                    {canGenerateSemi && (
                      <button
                        type="button"
                        disabled={!selectedSeasonId}
                        onClick={handleGenerateSemiFinals}
                        className="rounded-xl bg-teal-400 hover:bg-teal-300 disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-[#082038]"
                      >
                        Generate Semi-Finals
                      </button>
                    )}
                  </div>
                )}

                {semiFinals.length >= 2 && finalMatches.length === 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-2">
                      <div>
                        <div className="text-xs font-bold text-amber-300">Knockout Stage — Final</div>
                        <div className="text-[11px] text-slate-300">
                          {canGenerateFinal
                            ? includeThirdPlace && thirdPlaceMatches.length === 0
                              ? 'Both Semi-Finals are Full Time with winners decided. Ready to generate the 3rd Place Match & Final!'
                              : 'Both Semi-Finals are Full Time with winners decided. Ready to generate the Final!'
                            : allSemiFullTime && unresolvedSfs.length > 0
                            ? `Record the penalty shootout result or select a toss winner for drawn Semi-Final (${unresolvedSfs.map((m) => `Match ${m.match_number ?? m.matchday}`).join(', ')}) before generating the Final.`
                            : `Semi-Finals completed: ${semiFinals.slice(0, 2).filter((m) => m.status === 'FULL_TIME').length}/2.`}
                        </div>
                      </div>
                      {thirdPlaceMatches.length === 0 && (
                        <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-orange-200 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={includeThirdPlace}
                            onChange={(e) => setIncludeThirdPlace(e.target.checked)}
                            className="h-3.5 w-3.5 rounded accent-amber-400"
                          />
                          Also generate 3rd Place Match (Semi-Final losers)
                        </label>
                      )}
                    </div>
                    {canGenerateFinal && (
                      <button
                        type="button"
                        disabled={!selectedSeasonId}
                        onClick={handleGenerateFinal}
                        className="rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-slate-950"
                      >
                        {includeThirdPlace && thirdPlaceMatches.length === 0
                          ? 'Generate 3rd Place & Final'
                          : 'Generate Final'}
                      </button>
                    )}
                  </div>
                )}

                {canGenerateThirdPlace && (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-orange-300">Knockout Stage — 3rd Place Match</div>
                      <div className="text-[11px] text-slate-300">
                        Final is already created. Generate the 3rd Place Match between both Semi-Final losers.
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!selectedSeasonId}
                      onClick={handleGenerateThirdPlace}
                      className="rounded-xl bg-orange-400 hover:bg-orange-300 disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-slate-950"
                    >
                      Generate 3rd Place
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300">
              Scheduled &amp; Played Matches ({matches.length}) — Tap Card for Live Console
            </h3>
            <div className="grid gap-4 md:grid-cols-2 items-stretch">
              {matches.map((m) => {
                const isEditing = editingMatch?.id === m.id;
                return (
                  <div key={m.id} className="flex flex-col gap-2">
                    <div className="flex-1 flex flex-col">
                      <MatchCard match={m} adminLink />
                    </div>
                    <div className="flex items-center justify-end gap-3 px-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingMatch(null) : startEditMatch(m))}
                        className="text-[11px] text-teal-300 hover:text-teal-200 inline-flex items-center gap-1 font-semibold"
                      >
                        <Pencil className="h-3 w-3" /> {isEditing ? 'Close Edit' : 'Edit Match'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMatch(m.id)}
                        className="text-[11px] text-rose-400 hover:text-rose-300 inline-flex items-center gap-1"
                      >
                        <Trash2 className="h-3 w-3" /> Delete Match
                      </button>
                    </div>

                    {isEditing && editingMatch && (
                      <form
                        onSubmit={handleSaveMatchEdit}
                        className="rounded-2xl border border-teal-500/40 bg-slate-900 p-3.5 space-y-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-teal-300 uppercase tracking-wider text-[11px]">
                            Edit Match
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingMatch(null)}
                            className="text-slate-400 hover:text-white"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            required
                            value={editingMatch.home_team_id}
                            onChange={(e) =>
                              setEditingMatch({ ...editingMatch, home_team_id: e.target.value })
                            }
                            className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                          >
                            {teams.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                          </select>
                          <select
                            required
                            value={editingMatch.away_team_id}
                            onChange={(e) =>
                              setEditingMatch({ ...editingMatch, away_team_id: e.target.value })
                            }
                            className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                          >
                            {teams.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={editingMatch.stage}
                            onChange={(e) =>
                              setEditingMatch({ ...editingMatch, stage: e.target.value })
                            }
                            className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                          >
                            <option value="GROUP">Group Stage</option>
                            <option value="SEMI_FINAL">Semi-Final</option>
                            <option value="THIRD_PLACE">3rd Place</option>
                            <option value="FINAL">Final</option>
                          </select>
                          <input
                            type="number"
                            min="1"
                            value={editingMatch.matchday}
                            onChange={(e) =>
                              setEditingMatch({ ...editingMatch, matchday: e.target.value })
                            }
                            placeholder="Matchday"
                            className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                          />
                          <input
                            type="text"
                            value={editingMatch.venue}
                            onChange={(e) =>
                              setEditingMatch({ ...editingMatch, venue: e.target.value })
                            }
                            placeholder="Venue"
                            className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                          />
                          <input
                            type="text"
                            value={editingMatch.notes}
                            onChange={(e) =>
                              setEditingMatch({ ...editingMatch, notes: e.target.value })
                            }
                            placeholder="Notes / Group"
                            className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editingMatch.time_tba}
                              onChange={(e) =>
                                setEditingMatch({
                                  ...editingMatch,
                                  time_tba: e.target.checked,
                                  kickoff_at: e.target.checked ? '' : editingMatch.kickoff_at,
                                })
                              }
                              className="rounded border-slate-700 bg-slate-950 text-teal-400"
                            />
                            Time TBA
                          </label>
                          <input
                            type="datetime-local"
                            disabled={editingMatch.time_tba}
                            value={editingMatch.kickoff_at}
                            onChange={(e) =>
                              setEditingMatch({ ...editingMatch, kickoff_at: e.target.value })
                            }
                            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white disabled:opacity-40"
                          />
                          <button
                            type="submit"
                            className="rounded-xl bg-teal-400 hover:bg-teal-300 px-3.5 py-1.5 text-xs font-bold text-[#082038]"
                          >
                            Save Changes
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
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
              const isEditingTeam = editingTeam?.id === team.id;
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
                    <div className="flex flex-wrap items-center gap-2">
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
                        onClick={() =>
                          isEditingTeam ? setEditingTeam(null) : startEditTeam(team)
                        }
                        className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-teal-300 inline-flex items-center gap-1"
                        title="Edit Team & Manager"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        {isEditingTeam ? 'Close Edit' : 'Edit Team'}
                      </button>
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

                  {isEditingTeam && editingTeam && (
                    <form
                      onSubmit={handleSaveTeamEdit}
                      className="border-t border-teal-500/30 bg-slate-950/80 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
                          Edit Team &amp; Manager Details
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingTeam(null)}
                          className="text-slate-400 hover:text-white"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          required
                          value={editingTeam.name}
                          onChange={(e) =>
                            setEditingTeam({ ...editingTeam, name: e.target.value })
                          }
                          placeholder="Team Name"
                          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                        />
                        <input
                          type="text"
                          required
                          maxLength={6}
                          value={editingTeam.short_name}
                          onChange={(e) =>
                            setEditingTeam({ ...editingTeam, short_name: e.target.value })
                          }
                          placeholder="Short Code"
                          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white uppercase"
                        />
                        <input
                          type="text"
                          value={editingTeam.manager_name}
                          onChange={(e) =>
                            setEditingTeam({ ...editingTeam, manager_name: e.target.value })
                          }
                          placeholder="Manager Name"
                          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                        />
                        <input
                          type="text"
                          value={editingTeam.manager_phone}
                          onChange={(e) =>
                            setEditingTeam({ ...editingTeam, manager_phone: e.target.value })
                          }
                          placeholder="Manager Phone (Admin only)"
                          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                        />
                        <select
                          value={editingTeam.group_name}
                          onChange={(e) =>
                            setEditingTeam({ ...editingTeam, group_name: e.target.value })
                          }
                          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                        >
                          <option value="Group A">Group A</option>
                          <option value="Group B">Group B</option>
                          <option value="Group C">Group C</option>
                          <option value="Group D">Group D</option>
                        </select>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={editingTeam.primary_color}
                            onChange={(e) =>
                              setEditingTeam({ ...editingTeam, primary_color: e.target.value })
                            }
                            className="h-9 w-12 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                          />
                          <label className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300 cursor-pointer hover:border-teal-400">
                            <Upload className="h-3.5 w-3.5" />
                            {editingTeam.logo_url ? 'Change Logo' : 'Upload Logo'}
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) =>
                                handleUploadImage(e.target.files?.[0], (url) =>
                                  setEditingTeam((prev) => ({ ...prev, logo_url: url }))
                                )
                              }
                            />
                          </label>
                          <button
                            type="submit"
                            className="rounded-xl bg-teal-400 hover:bg-teal-300 px-3.5 py-2 text-xs font-bold text-[#082038]"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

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

                      {/* Current squad list with edit, season transfer & remove */}
                      {editingSquadPlayer && editingSquadPlayer.team_id === team.id && (
                        <form
                          onSubmit={handleSaveSquadPlayerEdit}
                          className="rounded-xl border border-teal-500/40 bg-slate-900 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-teal-300">
                            <span>Edit Squad Player</span>
                            <button
                              type="button"
                              onClick={() => setEditingSquadPlayer(null)}
                              className="text-slate-400 hover:text-white"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              required
                              value={editingSquadPlayer.name}
                              onChange={(e) =>
                                setEditingSquadPlayer({
                                  ...editingSquadPlayer,
                                  name: e.target.value,
                                })
                              }
                              placeholder="Player Name"
                              className="flex-1 min-w-[130px] rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                            />
                            <input
                              type="text"
                              value={editingSquadPlayer.house_name}
                              onChange={(e) =>
                                setEditingSquadPlayer({
                                  ...editingSquadPlayer,
                                  house_name: e.target.value,
                                })
                              }
                              placeholder="House Name"
                              className="flex-1 min-w-[120px] rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                            />
                            <input
                              type="text"
                              value={editingSquadPlayer.phone}
                              onChange={(e) =>
                                setEditingSquadPlayer({
                                  ...editingSquadPlayer,
                                  phone: e.target.value,
                                })
                              }
                              placeholder="Phone"
                              className="w-28 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                            />
                            <input
                              type="number"
                              min="1"
                              max="99"
                              value={editingSquadPlayer.jersey_number}
                              onChange={(e) =>
                                setEditingSquadPlayer({
                                  ...editingSquadPlayer,
                                  jersey_number: e.target.value,
                                })
                              }
                              placeholder="#"
                              className="w-16 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                            />
                            <select
                              value={editingSquadPlayer.position}
                              onChange={(e) =>
                                setEditingSquadPlayer({
                                  ...editingSquadPlayer,
                                  position: e.target.value,
                                })
                              }
                              className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                            >
                              <option value="GK">GK</option>
                              <option value="DEF">DEF</option>
                              <option value="MID">MID</option>
                              <option value="FWD">FWD</option>
                            </select>
                            <button
                              type="submit"
                              className="rounded-xl bg-teal-400 hover:bg-teal-300 px-3 py-1.5 text-xs font-bold text-[#082038]"
                            >
                              Save
                            </button>
                          </div>
                        </form>
                      )}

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
                                onClick={() =>
                                  setEditingSquadPlayer({
                                    team_id: team.id,
                                    id: p.id,
                                    name: p.name || '',
                                    house_name: p.house_name || '',
                                    phone: p.phone || '',
                                    jersey_number: p.jersey_number ?? '',
                                    position: p.position || 'MID',
                                  })
                                }
                                title="Edit player details"
                                className="text-teal-300 hover:text-teal-200 p-1"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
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
                  <code className="text-teal-200">position</code> (e.g. Forward/FWD, Midfielder/MID, Defender/DEF, Goalkeeper/GK),{' '}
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
                const isEditingProfile = editingGlobalPlayer?.id === gp.id;
                return (
                  <div
                    key={gp.id}
                    className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3"
                  >
                    {isEditingProfile && editingGlobalPlayer ? (
                      <form onSubmit={handleSaveGlobalPlayerEdit} className="space-y-2.5">
                        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-teal-300">
                          <span>Edit Player Profile</span>
                          <button
                            type="button"
                            onClick={() => setEditingGlobalPlayer(null)}
                            className="text-slate-400 hover:text-white"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            required
                            value={editingGlobalPlayer.name}
                            onChange={(e) =>
                              setEditingGlobalPlayer({
                                ...editingGlobalPlayer,
                                name: e.target.value,
                              })
                            }
                            placeholder="Player Name"
                            className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                          />
                          <input
                            type="text"
                            value={editingGlobalPlayer.house_name}
                            onChange={(e) =>
                              setEditingGlobalPlayer({
                                ...editingGlobalPlayer,
                                house_name: e.target.value,
                              })
                            }
                            placeholder="House Name"
                            className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                          />
                          <input
                            type="text"
                            value={editingGlobalPlayer.phone}
                            onChange={(e) =>
                              setEditingGlobalPlayer({
                                ...editingGlobalPlayer,
                                phone: e.target.value,
                              })
                            }
                            placeholder="Phone Number"
                            className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                          />
                          <select
                            value={editingGlobalPlayer.default_position}
                            onChange={(e) =>
                              setEditingGlobalPlayer({
                                ...editingGlobalPlayer,
                                default_position: e.target.value,
                              })
                            }
                            className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                          >
                            <option value="GK">GK (Goalkeeper)</option>
                            <option value="DEF">DEF (Defender)</option>
                            <option value="MID">MID (Midfielder)</option>
                            <option value="FWD">FWD (Forward)</option>
                          </select>
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            className="rounded-xl bg-teal-400 hover:bg-teal-300 px-3.5 py-1.5 text-xs font-bold text-[#082038]"
                          >
                            Save Player
                          </button>
                        </div>
                      </form>
                    ) : (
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
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingGlobalPlayer({
                                id: gp.id,
                                name: gp.name || '',
                                house_name: gp.house_name || '',
                                phone: gp.phone || '',
                                default_position: gp.default_position || 'MID',
                              })
                            }
                            className="text-teal-300 hover:text-teal-200 p-1"
                            title="Edit player profile"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteGlobalPlayer(gp.id)}
                            className="text-rose-400 hover:text-rose-300 p-1"
                            title="Delete player completely"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}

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
                    {selectedSeasonId && teams.length > 0 && (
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
                    )}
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

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300">
                Group-wise Point Table Preview
              </h3>
              <Link to="/standings" className="text-xs text-emerald-400 font-semibold">
                Open Public Table →
              </Link>
            </div>

            {groupedStandings.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 text-center text-xs text-slate-400">
                No teams in this season yet.
              </div>
            ) : (
              groupedStandings.map((group) => (
                <div
                  key={group.group_name}
                  className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden"
                >
                  <div className="px-4 py-2.5 border-b border-slate-800 bg-[#082038]/80 flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-widest text-teal-300">
                      {group.group_name}
                    </span>
                    <span className="text-[11px] text-slate-300">Top 2 → Semi-Finals</span>
                  </div>
                  <div className="p-3 overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2 text-left">#</th>
                          <th className="py-2 text-left">Team</th>
                          <th className="py-2 text-center">P</th>
                          <th className="py-2 text-center">W</th>
                          <th className="py-2 text-center">D</th>
                          <th className="py-2 text-center">L</th>
                          <th className="py-2 text-center">GF</th>
                          <th className="py-2 text-center">GA</th>
                          <th className="py-2 text-center">GD</th>
                          <th className="py-2 text-right">Pts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {group.rows.map((r) => (
                          <tr key={r.team_id}>
                            <td className="py-2 font-bold text-slate-400">
                              <span
                                className={`inline-flex h-5 w-5 items-center justify-center rounded text-[11px] ${
                                  r.qualifies_semifinal
                                    ? 'bg-teal-500/20 text-teal-300 ring-1 ring-teal-500/40'
                                    : 'text-slate-400'
                                }`}
                              >
                                {r.position}
                              </span>
                            </td>
                            <td className="py-2 font-semibold text-white">
                              {r.team_name}
                              {r.qualifies_semifinal && (
                                <span className="ml-1.5 rounded bg-teal-500/15 px-1.5 py-0.5 text-[9px] font-bold text-teal-300">
                                  SF
                                </span>
                              )}
                            </td>
                            <td className="py-2 text-center">{r.played}</td>
                            <td className="py-2 text-center">{r.won}</td>
                            <td className="py-2 text-center">{r.drawn}</td>
                            <td className="py-2 text-center">{r.lost}</td>
                            <td className="py-2 text-center text-slate-400">{r.goals_for}</td>
                            <td className="py-2 text-center text-slate-400">{r.goals_against}</td>
                            <td className="py-2 text-center">
                              {r.goal_difference > 0 ? `+${r.goal_difference}` : r.goal_difference}
                            </td>
                            <td className="py-2 text-right font-bold text-emerald-400">
                              {r.points}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )}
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

      {/* TAB: USERS & MATCHDAY OPERATORS */}
      {tab === 'users' && (
        <div className="space-y-5">
          <form
            onSubmit={handleCreateUser}
            className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 space-y-3"
          >
            <div>
              <h3 className="text-xs font-bold uppercase tracking-widest text-emerald-400 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" /> Create Matchday Operator / Admin User
              </h3>
              <p className="text-[11px] text-slate-400 mt-1">
                Matchday Operators can only control live scores, cards, and half status for matches in the <strong className="text-slate-200">active season</strong>. They cannot edit teams, squads, players, venues, times, sponsors, or point tables.
              </p>
            </div>
            <div className="grid sm:grid-cols-4 gap-2">
              <input
                type="text"
                required
                minLength={3}
                value={newUserForm.username}
                onChange={(e) => setNewUserForm((f) => ({ ...f, username: e.target.value }))}
                placeholder="Username (e.g. matchday1)"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white"
              />
              <input
                type="password"
                required
                minLength={4}
                value={newUserForm.password}
                onChange={(e) => setNewUserForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Password (min 4 chars)"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white"
              />
              <select
                value={newUserForm.role}
                onChange={(e) => setNewUserForm((f) => ({ ...f, role: e.target.value }))}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="MATCHDAY">Matchday Operator (Live Only)</option>
                <option value="ADMIN">Full Admin</option>
              </select>
              <button
                type="submit"
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 inline-flex items-center justify-center gap-1"
              >
                <Plus className="h-4 w-4" /> Create User
              </button>
            </div>
          </form>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-300">
              Existing Accounts ({usersList.length})
            </h3>
            <div className="space-y-2">
              {usersList.map((u) => {
                const isSelf = u.username === adminUser.username;
                return (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-bold text-white">{u.username}</span>
                      {isSelf && (
                        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                          You
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          u.role === 'ADMIN'
                            ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                            : 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
                        }`}
                      >
                        {u.role === 'ADMIN' ? 'Full Admin' : 'Matchday Operator'}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          u.is_active
                            ? 'bg-teal-500/15 text-teal-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {u.is_active ? 'Active' : 'Disabled'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setResetPwdUser({ id: u.id, username: u.username, password: '' })}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200"
                      >
                        <KeyRound className="h-3.5 w-3.5" /> Reset Password
                      </button>
                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleUserActive(u)}
                            className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                              u.is_active
                                ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300'
                                : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300'
                            }`}
                          >
                            {u.is_active ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300"
                            title="Delete user"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {resetPwdUser && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
              <form
                onSubmit={handleResetUserPassword}
                className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">
                    Reset Password — {resetPwdUser.username}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setResetPwdUser(null)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={resetPwdUser.password}
                  onChange={(e) =>
                    setResetPwdUser((prev) => ({ ...prev, password: e.target.value }))
                  }
                  placeholder="Enter new password (min 4 chars)"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setResetPwdUser(null)}
                    className="rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950"
                  >
                    Update Password
                  </button>
                </div>
              </form>
            </div>
          )}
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
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-bold text-white">{s.name}</span>
                    <span className="ml-2 text-slate-400">({s.league_name})</span>
                  </div>
                  <div className="flex items-center gap-2">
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
                    <button
                      type="button"
                      onClick={() => handleDeleteSeason(s)}
                      title={`Delete ${s.name}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 px-2.5 py-1 text-[11px] font-semibold text-rose-300 transition"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
