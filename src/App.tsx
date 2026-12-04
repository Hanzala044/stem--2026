import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PlayerPage } from './pages/PlayerPage';
import { ProjectorPage } from './pages/ProjectorPage';
import { AdminPage } from './pages/AdminPage';
import { RegisterPage } from './pages/RegisterPage';
import { RoboIgnitePage } from './pages/RoboIgnitePage';
import { GravityRushPage } from './pages/GravityRushPage';
import { MarsRoverPage } from './pages/MarsRoverPage';
import { LapDokuPage } from './pages/LapDokuPage';
import { TripleThreatPage } from './pages/TripleThreatPage';
import { SlopShiftPage } from './pages/SlopShiftPage';
import { ApexFormulaPage } from './pages/ApexFormulaPage';
import { BombPassPage } from './pages/BombPassPage';
import { TestingPage } from './pages/TestingPage';

export default function App() {
  return (
    <BrowserRouter>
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
    </BrowserRouter>
  );
}
