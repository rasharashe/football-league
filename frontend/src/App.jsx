import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LeagueProvider } from './context/LeagueContext';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { FixturesPage } from './pages/FixturesPage';
import { MatchDetailPage } from './pages/MatchDetailPage';
import { StandingsPage } from './pages/StandingsPage';
import { TeamsPage } from './pages/TeamsPage';
import { AdminLoginPage } from './pages/admin/AdminLoginPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { MatchdayConsolePage } from './pages/admin/MatchdayConsolePage';
import { LiveMatchConsolePage } from './pages/admin/LiveMatchConsolePage';

export default function App() {
  return (
    <BrowserRouter>
      <LeagueProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/fixtures" element={<FixturesPage />} />
            <Route path="/matches/:id" element={<MatchDetailPage />} />
            <Route path="/standings" element={<StandingsPage />} />
            <Route path="/teams" element={<TeamsPage />} />
            <Route path="/teams/:id" element={<TeamsPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/matchday" element={<MatchdayConsolePage />} />
            <Route path="/admin/matches/:id/live" element={<LiveMatchConsolePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </LeagueProvider>
    </BrowserRouter>
  );
}
