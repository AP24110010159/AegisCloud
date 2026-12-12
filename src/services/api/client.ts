
import axios from 'axios';
import { useQuery } from '@tanstack/react-query';
import type { Service } from '../../types';
import * as m from '../mock/data';

// Mock data is opt-in.
export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';
const USE_REAL_SERVICES = import.meta.env.VITE_USE_REAL_SERVICES !== 'false';

const TOKEN_KEY = 'aegiscloud_access_token';

export const getAccessToken = (): string | null => {
  return localStorage.getItem(TOKEN_KEY);
};

export const setAccessToken = (token: string): void => {
  localStorage.setItem(TOKEN_KEY, token);
};

export const clearAccessToken = (): void => {
  localStorage.removeItem(TOKEN_KEY);
};

const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8001',
  timeout: 10000,
});

// Attach the logged-in user's token to API requests.
http.interceptors.request.use((config) => {
  const token = getAccessToken();

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

// Clear an expired or invalid session.
http.interceptors.response.use(
  response => response,
  error => {
    if (error.response?.status === 401) {
      clearAccessToken();
    }

    return Promise.reject(error);
  }
);

const get = <T,>(path: string, mock: T): Promise<T> =>
  USE_MOCK
    ? Promise.resolve(mock)
    : http.get<T>('/api/v1' + path).then(r => r.data);

export const api = {
  // Authentication
  auth: {
    register: (payload: {
      username: string;
      email: string;
      password: string;
    }) =>
      http.post('/api/v1/auth/register', payload).then(r => r.data),

    login: async (username: string, password: string) => {
      const response = await http.post('/api/v1/auth/login', {
        username,
        password
      });

      const token = response.data.access_token;

      if (token) {
        setAccessToken(token);
      }

      return response.data;
    },

    me: () =>
      http.get('/api/v1/auth/me').then(r => r.data),

    logout: () => {
      clearAccessToken();
    },

    isLoggedIn: () => Boolean(getAccessToken()),
  },

  services: async (): Promise<Service[]> => {
    if (!USE_REAL_SERVICES) return m.services;

    const response = await http.get('/api/v1/services');

    return response.data.map((item: any): Service => ({
      id: String(item.id),
      name: item.name,
      ns: item.namespace,
      pods: item.pod_count ?? null,
      desired: item.desired_replicas ?? null,
      available: item.available_replicas ?? null,
      cpu: null,
      mem: null,
      rps: null,
      err: null,
      p95: null,
      health:
        item.health === 'Healthy' ||
        item.health === 'Degraded' ||
        item.health === 'Critical'
          ? item.health
          : item.status?.toLowerCase() === 'healthy'
            ? 'Healthy'
            : 'Unknown',
      deps: 'Not configured',
    }));
  },

  createService: async (name: string, namespace: string) => {
    const response = await http.post('/api/v1/services', null, {
      params: { name, namespace }
    });

    return response.data as {
      message: string;
      id: number;
      name?: string;
    };
  },

  clusterStatus: () =>
    get('/cluster/status', {
      connected: false,
      node_count: 0,
      nodes: [],
      message: 'Mock mode'
    }),

  workloads: (namespace = 'default') =>
    get(`/kubernetes/workloads?namespace=${encodeURIComponent(namespace)}`, {
      connected: false,
      namespace,
      workloads: []
    }),

  metrics: () => get('/metrics', m.series),

  collectMetrics: (namespace = 'default') =>
    http.post('/api/v1/metrics/collect', null, {
      params: { namespace }
    }).then(r => r.data),

  anomalies: () => get('/anomalies', m.anomalies),

  detectAnomalies: (namespace = 'default') =>
    http.post('/api/v1/anomalies/detect', null, {
      params: { namespace }
    }).then(r => r.data),

  incidents: () => get('/incidents', m.incidents),

  dependencies: () => get('/dependencies', []),

  correlateIncidents: () =>
    http.post('/api/v1/incidents/correlate').then(r => r.data),

  plans: () => get('/recovery-plans', m.plans),

  createPlan: (payload: {
    service_name: string;
    namespace: string;
    target_replicas: number;
    reason: string;
  }) =>
    http.post('/api/v1/recovery-plans', payload).then(r => r.data),

  decideApproval: (id: string, approve: boolean) => {
    const numericId = id.replace('PLN-', '').replace(/^0+/, '');

    return http.post(
      `/api/v1/approvals/${numericId}/${approve ? 'approve' : 'reject'}`
    ).then(r => r.data);
  },

  executeDryRun: (id: string) => {
    const numericId = id.replace('PLN-', '').replace(/^0+/, '');

    return http.post(
      `/api/v1/recovery-plans/${numericId}/execute`,
      { dry_run: true }
    ).then(r => r.data);
  },

  safety: () =>
    get('/safety', {
      emergency_stop: true,
      dry_run_default: true,
      real_recovery_enabled: false,
      max_replicas: 4,
      allowed_deployments: []
    }),

  audit: () => get('/audit-logs', m.audit),

  prometheusStatus: () =>
    get('/prometheus/status', {
      configured: false,
      reachable: false,
      message: 'Mock mode'
    }),

  prometheusQuery: (query: string) =>
    http.get('/api/v1/prometheus/query', {
      params: { query }
    }).then(r => r.data),

  prometheusResources: () =>
    http.get('/api/v1/prometheus/resources').then(r => r.data),

  optimizationRecommendations: () =>
    http.get('/api/v1/optimization/recommendations').then(r => r.data),

  post: (path: string): Promise<void> =>
    http.post('/api/v1' + path).then(() => undefined),

  evaluation: () => get('/model-evaluation', []),
};

export function useData<T>(
  k: string,
  f: () => Promise<T>,
  d: T
) {
  const q = useQuery({
    queryKey: [k],
    queryFn: f,
    refetchInterval: 15000
  });

  return {
    data: q.data ?? d,
    loading: q.isLoading,
    error: q.error as Error | null,
    refetch: q.refetch
  };
}

