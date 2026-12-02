import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PlayerPage } from './pages/PlayerPage';
import { ProjectorPage } from './pages/ProjectorPage';
import { AdminPage } from './pages/AdminPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/play" replace />} />
        <Route path="/play" element={<PlayerPage />} />
        <Route path="/projector" element={<ProjectorPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/play" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
