import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode
} from 'react';

import { plans as seed, audit as seedAudit } from '../services/mock/data';
import { api, USE_MOCK } from '../services/api/client';

export type Role = 'Administrator' | 'Cloud Engineer' | 'Viewer';

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  role: Role;
  is_active: boolean;
}

interface Ctx {
  plans: typeof seed;
  audit: typeof seedAudit;
  stop: boolean;
  setStop: (v: boolean) => void;
  dry: boolean;
  setDry: (v: boolean) => void;
  role: Role;
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  decide: (id: string, ok: boolean) => Promise<string>;
}

const C = createContext<Ctx>(null!);

export const useOps = () => useContext(C);

export function OpsProvider({ children }: { children: ReactNode }) {
  const [plans, setPlans] = useState(seed);
  const [audit, setAudit] = useState(seedAudit);
  const [stop, setStop] = useState(false);
  const [dry, setDry] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const role: Role = user?.role ?? 'Viewer';

  useEffect(() => {
    let active = true;

    const restoreSession = async () => {
      if (!api.auth.isLoggedIn()) {
        if (active) setLoading(false);
        return;
      }

      try {
        const currentUser = await api.auth.me() as AuthUser;
        if (active) setUser(currentUser);
      } catch {
        api.auth.logout();
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    };

    restoreSession();

    return () => {
      active = false;
    };
  }, []);

  const login = async (username: string, password: string) => {
    await api.auth.login(username, password);
    const currentUser = await api.auth.me() as AuthUser;
    setUser(currentUser);
  };

  const logout = () => {
    api.auth.logout();
    setUser(null);
  };

  const log = (action: string, ref: string, result: string) => {
    setAudit(a => [{
      ts: new Date().toISOString().slice(0, 16).replace('T', ' '),
      user: user?.username ?? 'unknown',
      role,
      action,
      ref,
      result,
      mode: USE_MOCK || dry ? 'SIMULATED' : 'BACKEND'
    }, ...a]);
  };

  const decide = async (id: string, ok: boolean): Promise<string> => {
    if (!user) return 'Please log in first.';

    if (role !== 'Administrator') {
      return 'Administrator permission required.';
    }

    try {
      await api.decideApproval(id, ok);
    } catch (error: any) {
      return error?.response?.data?.detail ?? 'API error: action was not applied.';
    }

    setPlans(p => p.map(x => {
      if (x.id !== id) return x;
      return {
        ...x,
        status: ok ? 'Approved' : 'Rejected'
      } as typeof x;
    }));

    log(ok ? 'Approved' : 'Rejected', id, 'Decision recorded by backend');

    return ok ? 'Approval recorded.' : 'Plan rejected.';
  };

  return (
    <C.Provider value={{
      plans,
      audit,
      stop,
      setStop,
      dry,
      setDry,
      role,
      user,
      loading,
      login,
      logout,
      decide
    }}>
      {children}
    </C.Provider>
  );
}
