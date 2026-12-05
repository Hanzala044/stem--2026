import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

const PlayerPage = lazy(() => import('./pages/PlayerPage').then((module) => ({ default: module.PlayerPage })));
const ProjectorPage = lazy(() => import('./pages/ProjectorPage').then((module) => ({ default: module.ProjectorPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((module) => ({ default: module.AdminPage })));
const RegisterPage = lazy(() => import('./pages/RegisterPage').then((module) => ({ default: module.RegisterPage })));
const RoboIgnitePage = lazy(() => import('./pages/RoboIgnitePage').then((module) => ({ default: module.RoboIgnitePage })));
const GravityRushPage = lazy(() => import('./pages/GravityRushPage').then((module) => ({ default: module.GravityRushPage })));
const MarsRoverPage = lazy(() => import('./pages/MarsRoverPage').then((module) => ({ default: module.MarsRoverPage })));
const LapDokuPage = lazy(() => import('./pages/LapDokuPage').then((module) => ({ default: module.LapDokuPage })));
const TripleThreatPage = lazy(() => import('./pages/TripleThreatPage').then((module) => ({ default: module.TripleThreatPage })));
const SlopShiftPage = lazy(() => import('./pages/SlopShiftPage').then((module) => ({ default: module.SlopShiftPage })));
const ApexFormulaPage = lazy(() => import('./pages/ApexFormulaPage').then((module) => ({ default: module.ApexFormulaPage })));
const BombPassPage = lazy(() => import('./pages/BombPassPage').then((module) => ({ default: module.BombPassPage })));
const TestingPage = lazy(() => import('./pages/TestingPage').then((module) => ({ default: module.TestingPage })));

export default function App() {
  return (
    <BrowserRouter>
      {import.meta.env.MODE === 'offline' && (
        <div className="pointer-events-none fixed bottom-1 right-1 z-50 rounded bg-slate-900 px-2 py-1 text-xs text-white">
          Local branch
        </div>
      )}
      <Suspense fallback={<main className="grid min-h-dvh place-items-center px-6 text-sm font-semibold" role="status">Loading Code Heist…</main>}>
        <Routes>
          <Route path="/" element={<Navigate to="/play" replace />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/play" element={<PlayerPage />} />
          <Route path="/robo-ignite" element={<RoboIgnitePage />} />
          <Route path="/gravity-rush" element={<GravityRushPage />} />
          <Route path="/mars-rover-crew" element={<MarsRoverPage />} />
          <Route path="/lapdoku" element={<LapDokuPage />} />
          <Route path="/triple-threat" element={<TripleThreatPage />} />
          <Route path="/slop-shift" element={<SlopShiftPage />} />
          <Route path="/apex-formula" element={<ApexFormulaPage />} />
          <Route path="/bomb-pass" element={<BombPassPage />} />
          <Route path="/projector" element={<ProjectorPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/testing" element={<TestingPage />} />
          <Route path="*" element={<Navigate to="/play" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
