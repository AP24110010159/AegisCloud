export type Sev = 'Critical' | 'High' | 'Medium' | 'Low';

export interface Service {
  id: string;
  name: string;
  ns: string;
  pods: number | null;
  desired: number | null;
  available: number | null;
  cpu: number | null;
  mem: number | null;
  rps: number | null;
  err: number | null;
  p95: number | null;
  health: 'Healthy' | 'Degraded' | 'Critical' | 'Unknown';
  deps: string;
}

export interface Incident {
  id: string;
  title: string;
  service: string;
  sev: Sev;
  method: string;
  ts: string;
  status: string;
  plan: string;
}

export interface Anomaly {
  id: string;
  metric: string;
  service: string;
  score: number;
  sev: Sev;
  ts: string;
  model: string;
  why: string;
}

export interface Plan {
  id: string;
  incident: string;
  service: string;
  action: string;
  reason: string;
  risk: number;
  status: string;
  weights: Record<string, number>;
}

export interface Audit {
  ts: string;
  user: string;
  role: string;
  action: string;
  ref: string;
  result: string;
  mode: string;
}

export interface Evaluation {
  model: string;
  version: string;
  dataset: string;
  precision: string;
  recall: string;
  f1: string;
  fpr: string;
}
