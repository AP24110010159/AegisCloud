import React from 'react';
import { createRoot } from 'react-dom/client';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation
} from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import './index.css';
import { OpsProvider, useOps } from './context/Ops';
import AppLayout from './layouts/AppLayout';
import Login from './pages/Login';
import * as P from './pages/Pages';

const qc = new QueryClient();

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useOps();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        Checking authentication...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <>{children}</>;
}

function LoginRoute() {
  const { user, loading } = useOps();

  if (loading) {
    return <div className="p-8">Checking authentication...</div>;
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  return <Login />;
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={qc}>
      <OpsProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginRoute />} />

            <Route
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route index element={<P.Overview />} />
              <Route path="services" element={<P.Services />} />
              <Route path="monitoring" element={<P.Monitoring />} />
              <Route path="optimization" element={<P.Optimization />} />
              <Route path="anomalies" element={<P.Anomalies />} />
              <Route path="incidents" element={<P.Incidents />} />
              <Route path="recovery" element={<P.Recovery />} />
              <Route path="approvals" element={<P.Approvals />} />
              <Route path="audit" element={<P.AuditLogs />} />
              <Route path="models" element={<P.Models />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </OpsProvider>
    </QueryClientProvider>
  </React.StrictMode>
);
