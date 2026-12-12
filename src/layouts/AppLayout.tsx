import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useState } from 'react';
import { Moon, Sun, LogOut } from 'lucide-react';
import { useOps } from '../context/Ops';
import { USE_MOCK, api, useData } from '../services/api/client';

export const nav = [
  ['/', 'Overview'],
  ['/services', 'Services'],
  ['/monitoring', 'Monitoring'],
  ['/optimization', 'Autonomous Optimization'],
  ['/anomalies', 'AI Anomalies'],
  ['/incidents', 'Incidents'],
  ['/recovery', 'Recovery Plans'],
  ['/approvals', 'Approvals & Safety'],
  ['/audit', 'Audit Logs'],
  ['/models', 'Model Evaluation'],
];

export default function AppLayout() {
  const { role, user, logout } = useOps();
  const [dark, setDark] = useState(false);
  const go = useNavigate();
  const location = useLocation();

  const { data: cluster } = useData(
    'cluster',
    api.clusterStatus,
    {
      connected: false,
      node_count: 0,
      nodes: [],
      message: 'Checking cluster...'
    }
  );

  const handleLogout = () => {
    logout();
    go('/login', { replace: true });
  };

  return (
    <div className={dark ? 'dark' : ''}>
      <div className="min-h-screen md:flex bg-slate-50 text-slate-900 dark:bg-slate-900 dark:text-slate-100">

        <aside className="hidden md:block w-56 bg-[#0b1f3a] text-slate-200 p-4 space-y-1">
          <div className="font-bold text-white mb-4">
            AegisCloud
          </div>

          {nav.map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `block px-3 py-2 rounded text-sm ${
                  isActive
                    ? 'bg-cyan-600 text-white'
                    : 'hover:bg-white/10'
                }`
              }
            >
              {label}
            </NavLink>
          ))}
        </aside>

        <div className="flex-1 min-w-0">
          <header className="flex flex-wrap gap-2 items-center p-3 border-b text-xs">

            <select
              className="md:hidden border rounded p-1 bg-transparent"
              onChange={e => go(e.target.value)}
              value={location.pathname}
            >
              {nav.map(([to, label]) => (
                <option key={to} value={to}>
                  {label}
                </option>
              ))}
            </select>

            <span
              className={`px-2 py-1 rounded ${
                USE_MOCK
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {USE_MOCK ? 'SIMULATION MODE' : 'LIVE BACKEND MODE'}
            </span>

            <span
              className={`px-2 py-1 rounded ${
                cluster.connected
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-rose-100 text-rose-800'
              }`}
            >
              Kubernetes: {cluster.connected ? 'Connected' : 'Unavailable'}
            </span>

            <span className="px-2 py-1 rounded bg-slate-200 text-slate-700">
              Recovery: human approval required
            </span>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <span className="font-semibold">
                {user?.username}
              </span>

              <span className="rounded bg-cyan-100 px-2 py-1 text-cyan-900">
                {role}
              </span>

              <button
                onClick={handleLogout}
                className="flex items-center gap-1 rounded border px-2 py-1"
              >
                <LogOut size={14} />
                Logout
              </button>

              <button
                onClick={() => setDark(!dark)}
                aria-label="Toggle theme"
                className="rounded p-1"
              >
                {dark ? <Sun size={16} /> : <Moon size={16} />}
              </button>
            </div>
          </header>

          <main className="p-4">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
