import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, createLiveSocket, getToken, sendTelemetryPing, setToken } from '../api';

const LeagueContext = createContext(null);

export function LeagueProvider({ children }) {
  const [seasons, setSeasons] = useState([]);
  const [selectedSeasonId, setSelectedSeasonId] = useState(null);
  const [sponsors, setSponsors] = useState([]);
  const [adminUser, setAdminUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [liveTick, setLiveTick] = useState(0);
  const [liveUsers, setLiveUsers] = useState(null);
  const isFullAdmin = adminUser?.role === 'ADMIN';
  const isMatchdayUser = adminUser?.role === 'MATCHDAY';

  const loadSeasons = useCallback(async () => {
    try {
      const list = await api.get('/api/v1/seasons');
      setSeasons(list);
      setSelectedSeasonId((prev) => {
        if (prev && list.some((s) => s.id === prev)) return prev;
        const active = list.find((s) => s.is_active) || list[0];
        return active ? active.id : null;
      });
    } catch (e) {
      console.error('Failed to load seasons', e);
    }
  }, []);

  const loadSponsors = useCallback(async (seasonId) => {
    if (!seasonId) return;
    try {
      const data = await api.get(`/api/v1/seasons/${seasonId}/sponsors`);
      setSponsors(data);
    } catch (e) {
      console.error('Failed to load sponsors', e);
    }
  }, []);

  const checkAuth = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setAdminUser(null);
      setAuthChecked(true);
      return;
    }
    try {
      const me = await api.get('/api/v1/auth/me');
      setAdminUser(me);
    } catch {
      setToken(null);
      setAdminUser(null);
    } finally {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    loadSeasons();
    checkAuth();
    sendTelemetryPing('visit');
    const onAppInstalled = () => {
      sendTelemetryPing('installed');
    };
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [loadSeasons, checkAuth]);

  useEffect(() => {
    if (selectedSeasonId) {
      loadSponsors(selectedSeasonId);
    }
  }, [selectedSeasonId, loadSponsors, liveTick]);

  useEffect(() => {
    const disconnect = createLiveSocket(
      (msg) => {
        if (msg?.type === 'online_users') {
          setLiveUsers({
            online_users: msg.online_users ?? 0,
            active_connections: msg.active_connections ?? 0,
          });
          return;
        }
        setLiveTick((t) => t + 1);
        if (msg?.type === 'seasons_updated') {
          loadSeasons();
        }
      },
      setWsConnected,
      { includeAuth: isFullAdmin }
    );
    const pollId = setInterval(() => {
      setLiveTick((t) => t + 1);
    }, 25000);
    return () => {
      disconnect();
      clearInterval(pollId);
    };
  }, [loadSeasons, isFullAdmin]);

  useEffect(() => {
    if (!isFullAdmin) {
      setLiveUsers(null);
    }
  }, [isFullAdmin]);

  const login = useCallback(async (username, password) => {
    const res = await api.post('/api/v1/auth/login', { username, password });
    setToken(res.access_token);
    setAdminUser({ username: res.username, role: res.role });
    return res;
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setAdminUser(null);
    setLiveUsers(null);
  }, []);

  const selectedSeason = useMemo(
    () => seasons.find((s) => s.id === selectedSeasonId) || seasons.find((s) => s.is_active) || seasons[0] || null,
    [seasons, selectedSeasonId]
  );

  const value = {
    seasons,
    selectedSeason,
    selectedSeasonId: selectedSeason?.id || null,
    setSelectedSeasonId,
    sponsors,
    adminUser,
    isFullAdmin,
    isMatchdayUser,
    authChecked,
    login,
    logout,
    wsConnected,
    liveTick,
    liveUsers,
    setLiveUsers,
    triggerRefresh: () => setLiveTick((t) => t + 1),
    refreshSeasons: loadSeasons,
  };

  return <LeagueContext.Provider value={value}>{children}</LeagueContext.Provider>;
}

export function useLeague() {
  const ctx = useContext(LeagueContext);
  if (!ctx) throw new Error('useLeague must be used inside LeagueProvider');
  return ctx;
}
