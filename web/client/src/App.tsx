import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { api } from './api/client';
import { Navbar } from './components/Navbar';
import { OverviewPage } from './pages/OverviewPage';
import { CatalogPage } from './pages/CatalogPage';
import { PipelinePage } from './pages/PipelinePage';
import { ThreatAnalysisPage } from './pages/ThreatAnalysisPage';
import type { SocStatusResponse } from './types';

export function App() {
  const [socStatus, setSocStatus] = useState<SocStatusResponse | null>(null);

  const refreshSocStatus = useCallback(async () => {
    try {
      const status = await api.getSocStatus();
      setSocStatus(status);
    } catch {
      setSocStatus(null);
    }
  }, []);

  useEffect(() => {
    void refreshSocStatus();
  }, [refreshSocStatus]);

  return (
    <BrowserRouter>
      <div className="app-shell">
        <Navbar socStatus={socStatus} />
        <main className="main-container">
          <Routes>
            <Route path="/" element={<OverviewPage socStatus={socStatus} />} />
            <Route path="/catalog" element={<CatalogPage />} />
            <Route path="/pipeline" element={<PipelinePage />} />
            <Route
              path="/threat-analysis"
              element={<ThreatAnalysisPage socStatus={socStatus} onStatusRefresh={refreshSocStatus} />}
            />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
