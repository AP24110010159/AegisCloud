
import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import ListPage, { Badge } from '../components/common/ListPage';
import { api, useData } from '../services/api/client';
import type { Service } from '../types';

function ErrorText({ error }: { error: Error | null }) {
  return error ? (
    <p className="text-sm text-red-700 my-2">API error: {error.message}</p>
  ) : null;
}

export function Overview() {
  const { data: services, error: serviceError } = useData('services', api.services, []);
  const { data: incidents } = useData('incidents', api.incidents, []);
  const { data: plans } = useData('plans', api.plans, []);
  const { data: dependencies } = useData('dependencies', api.dependencies, []);
  const { data: cluster } = useData('cluster', api.clusterStatus, {
    connected: false,
    node_count: 0,
    nodes: [],
    message: 'Checking...'
  });

  const [selected, setSelected] = useState('');

  const active = incidents.filter(
    (i: any) => !['Resolved', 'Closed'].includes(i.status)
  ).length;

  const healthy = services.filter((s: Service) => s.health === 'Healthy').length;
  const degraded = services.filter((s: Service) => s.health === 'Degraded').length;
  const critical = services.filter((s: Service) => s.health === 'Critical').length;

  const current = services.find((s: Service) => s.id === selected) ?? services[0];

  return (
    <div>
      <h1 className="text-xl font-semibold mb-1">Overview</h1>

      <p className="text-xs mb-3">
        Live backend records. Kubernetes measurements appear only when the
        cluster and metrics API provide them.
      </p>

      <div className="border rounded p-3 mb-4 flex flex-wrap gap-3 items-center justify-between">
        <div>
          <b>Kubernetes connection</b>
          <p className="text-sm">{cluster.message}</p>
        </div>

        <Badge v={cluster.connected ? 'Connected' : 'Unavailable'} />

        <div className="text-sm">
          Nodes: <b>{cluster.node_count}</b>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        {([
          ['Registered services', services.length],
          ['Healthy workloads', healthy],
          ['Degraded workloads', degraded],
          ['Critical workloads', critical],
          ['Active incidents', active],
          ['Recovery plans', plans.length]
        ] as [string, number][]).map(([label, value]) => (
          <div key={label} className="border rounded p-3">
            <div className="text-xs opacity-70">{label}</div>
            <div className="text-2xl font-semibold">{value}</div>
          </div>
        ))}
      </div>

      <ErrorText error={serviceError} />

      <div className="border rounded p-3">
        <b>Registered services and Kubernetes health</b>

        {services.length === 0 ? (
          <p className="text-sm mt-2">
            No registered services found in PostgreSQL.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2 mt-3">
            {services.map((s: Service) => (
              <button
                key={s.id}
                onClick={() => setSelected(s.id)}
                className="border rounded px-3 py-2 text-left"
              >
                <Badge v={s.health} />
                <span className="ml-1">{s.name}</span>
                <div className="text-xs opacity-70">{s.ns}</div>
              </button>
            ))}
          </div>
        )}

        {current && (
          <p className="text-sm mt-3">
            {current.name}: {current.pods ?? 'N/A'} pods,
            {' '}{current.available ?? 'N/A'} available of
            {' '}{current.desired ?? 'N/A'} desired.
          </p>
        )}

        <div className="mt-4 text-sm">
          <b>Declared service dependency chain</b>

          {dependencies.length === 0 ? (
            <p>No dependencies configured.</p>
          ) : (
            <div className="flex flex-wrap gap-2 mt-2">
              {dependencies.map((edge: any) => (
                <span key={edge.id} className="border rounded px-2 py-1">
                  {edge.upstream} → {edge.downstream}
                </span>
              ))}
            </div>
          )}

          <p className="text-xs opacity-70 mt-1">
            These are configured demo dependencies, not automatically
            inferred network calls.
          </p>
        </div>
      </div>
    </div>
  );
}

export function Services() {
  const { data, loading, error } = useData('services', api.services, []);

  const { data: workloads } = useData(
    'workloads',
    () => api.workloads('default'),
    { connected: false, namespace: 'default', workloads: [] as any[] }
  );

  const qc = useQueryClient();

  const [name, setName] = useState('');
  const [namespace, setNamespace] = useState('default');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');

    try {
      const result = await api.createService(name.trim(), namespace.trim());
      setMessage(`${result.message} (ID: ${result.id})`);
      setName('');
      await qc.invalidateQueries({ queryKey: ['services'] });
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : 'Service registration failed.'
      );
    } finally {
      setSaving(false);
    }
  };

  const workloadRows = (workloads as any).workloads ?? [];

  return (
    <div>
      <h1 className="text-xl font-semibold mb-3">Services</h1>

      <form
        onSubmit={handleCreate}
        className="border rounded p-4 mb-4 flex flex-wrap gap-3 items-end"
      >
        <div>
          <label className="block text-sm mb-1">Service name</label>
          <input
            required
            value={name}
            onChange={e => setName(e.target.value)}
            className="border rounded px-3 py-2 bg-transparent"
            placeholder="e.g. api-gateway"
          />
        </div>

        <div>
          <label className="block text-sm mb-1">Namespace</label>
          <input
            required
            value={namespace}
            onChange={e => setNamespace(e.target.value)}
            className="border rounded px-3 py-2 bg-transparent"
          />
        </div>

        <button
          disabled={saving}
          className="bg-blue-600 text-white rounded px-4 py-2"
        >
          {saving ? 'Saving...' : 'Register service'}
        </button>

        {message && <p className="w-full text-sm">{message}</p>}
      </form>

      <ErrorText error={error} />

      <ListPage
        title="PostgreSQL service registry"
        rows={data}
        loading={loading}
        cols={[
          { k: 'name', l: 'Name' },
          { k: 'id', l: 'Database ID' },
          { k: 'ns', l: 'Namespace' },
          { k: 'pods', l: 'Pods' },
          { k: 'desired', l: 'Desired' },
          { k: 'available', l: 'Available' },
          { k: 'health', l: 'Kubernetes health' },
          { k: 'deps', l: 'Dependencies' },
        ]}
      />

      <h2 className="font-semibold mt-6 mb-2">
        Kubernetes Deployments (live)
      </h2>

      {(workloads as any).connected ? (
        <ListPage
          title="Deployments in default namespace"
          rows={workloadRows}
          cols={[
            { k: 'name', l: 'Deployment' },
            { k: 'namespace', l: 'Namespace' },
            { k: 'desired_replicas', l: 'Desired' },
            { k: 'ready_replicas', l: 'Ready' },
            { k: 'available_replicas', l: 'Available' },
            { k: 'health', l: 'Health' },
          ]}
        />
      ) : (
        <p className="text-sm">
          Kubernetes API not available: {(workloads as any).message ??
            'check backend kubeconfig and client package'}.
        </p>
      )}
    </div>
  );
}

// UPDATED: Live Prometheus resource monitoring
export function Monitoring() {
  const qc = useQueryClient();

  // Existing Kubernetes metrics collection
  const {
    data: data,
    loading: metricsLoading,
    error: metricsError,
    refetch
  } = useData('metrics', api.metrics, []);

  // Prometheus connection status
  const { data: promStatus } = useData(
    'prometheus-status',
    api.prometheusStatus,
    {
      configured: false,
      reachable: false,
      message: 'Checking...'
    }
  );

  // NEW: Live CPU and memory from Prometheus
  const {
    data: resources,
    loading: resourceLoading,
    error: resourceError
  } = useData(
    'prometheus-resources',
    api.prometheusResources,
    {
      status: 'loading',
      cpu: [],
      memory: []
    }
  );

  const [message, setMessage] = useState('');

  const collect = async () => {
    try {
      const r = await api.collectMetrics();

      setMessage(`Collected ${r.collected} live pod samples.`);

      await qc.invalidateQueries({ queryKey: ['metrics'] });
      await refetch();
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : 'Metrics collection failed.'
      );
    }
  };

  // Convert Prometheus CPU results from cores to millicores
  const cpuRows = (resources.cpu ?? []).map((item: any) => {
    const pod = item.metric?.pod ?? 'Unknown';
    const cores = Number(item.value?.[1] ?? 0);

    return {
      pod,
      cpu: Number((cores * 1000).toFixed(2))
    };
  });

  // Convert Prometheus memory results from bytes to MiB
  const memoryRows = (resources.memory ?? []).map((item: any) => {
    const pod = item.metric?.pod ?? 'Unknown';
    const bytes = Number(item.value?.[1] ?? 0);

    return {
      pod,
      mem: Number((bytes / (1024 * 1024)).toFixed(2))
    };
  });

  // Combine CPU and memory values using the pod name
  const rows = cpuRows.map((cpu: any) => {
    const memory = memoryRows.find(
      (item: any) => item.pod === cpu.pod
    );

    return {
      pod: cpu.pod,
      cpu: cpu.cpu,
      mem: memory?.mem ?? 0
    };
  });

  const totalCpu = rows.reduce(
    (sum: number, item: any) => sum + item.cpu,
    0
  );

  const totalMemory = rows.reduce(
    (sum: number, item: any) => sum + item.mem,
    0
  );

  return (
    <div>
      <h1 className="text-xl font-semibold mb-1">
        Live Resource Monitoring
      </h1>

      <p className="text-xs mb-3">
        CPU and memory resource measurements collected from Kubernetes
        through Prometheus.
      </p>

      {/* Prometheus connection */}
      <div className="border rounded p-3 mb-4 text-sm">
        <b>Prometheus connection: </b>
        <Badge v={promStatus.reachable ? 'Connected' : 'Unavailable'} />
        <p className="mt-1">{promStatus.message}</p>
      </div>

      {/* Resource summary cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
        <div className="border rounded p-4">
          <p className="text-xs opacity-70">Total CPU usage</p>
          <p className="text-2xl font-semibold">
            {totalCpu.toFixed(2)} m
          </p>
          <p className="text-xs opacity-70">Millicores</p>
        </div>

        <div className="border rounded p-4">
          <p className="text-xs opacity-70">Total memory usage</p>
          <p className="text-2xl font-semibold">
            {totalMemory.toFixed(2)} MiB
          </p>
          <p className="text-xs opacity-70">Working set memory</p>
        </div>

        <div className="border rounded p-4">
          <p className="text-xs opacity-70">Monitored workloads</p>
          <p className="text-2xl font-semibold">
            {rows.length}
          </p>
          <p className="text-xs opacity-70">Live metric series</p>
        </div>
      </div>

      {/* Existing collection button */}
      <button
        onClick={collect}
        className="rounded bg-blue-600 text-white px-3 py-2 text-sm"
      >
        Collect Kubernetes metrics
      </button>

      {message && <p className="text-sm my-2">{message}</p>}

      <ErrorText error={metricsError} />
      <ErrorText error={resourceError} />

      {(resourceLoading || metricsLoading) && (
        <p className="text-sm my-3">Loading resource metrics...</p>
      )}

      {!resourceLoading && rows.length === 0 && (
        <p className="border rounded p-4 mt-3 text-sm">
          No Prometheus resource metrics available.
          Check the Prometheus connection and Kubernetes monitoring targets.
        </p>
      )}

      {rows.length > 0 && (
        <>
          {/* CPU chart */}
          <div className="border rounded p-3 mt-4">
            <h2 className="font-semibold mb-3">
              CPU Usage by Workload
            </h2>

            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows}>
                  <XAxis dataKey="pod" />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="cpu"
                    name="CPU (millicores)"
                    fill="#0891b2"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Memory chart */}
          <div className="border rounded p-3 mt-4">
            <h2 className="font-semibold mb-3">
              Memory Usage by Workload
            </h2>

            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows}>
                  <XAxis dataKey="pod" />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="mem"
                    name="Memory (MiB)"
                    fill="#2563eb"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Resource details table */}
          <div className="border rounded p-3 mt-4">
            <h2 className="font-semibold mb-3">
              Workload Resource Details
            </h2>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b">
                    <th className="p-2">Workload / Pod</th>
                    <th className="p-2">CPU (m)</th>
                    <th className="p-2">Memory (MiB)</th>
                  </tr>
                </thead>

                <tbody>
                  {rows.map((item: any) => (
                    <tr key={item.pod} className="border-b">
                      <td className="p-2">{item.pod}</td>
                      <td className="p-2">
                        {item.cpu.toFixed(2)}
                      </td>
                      <td className="p-2">
                        {item.mem.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Existing historical metrics chart */}
      {data.length > 0 && (
        <div className="border rounded p-3 mt-4">
          <h2 className="font-semibold mb-3">
            Collected Kubernetes Metrics
          </h2>

          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data}>
                <XAxis dataKey="t" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Line
                  dataKey="cpu"
                  name="CPU millicores"
                  stroke="#0891b2"
                />
                <Line
                  dataKey="mem"
                  name="Memory MiB"
                  stroke="#2563eb"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <p className="text-xs opacity-70 mt-3">
        Prometheus resource metrics refresh every 15 seconds.
        CPU is converted from cores to millicores.
        Memory is converted from bytes to MiB.
      </p>
    </div>
  );
}

export function Anomalies() {
  const qc = useQueryClient();

  const { data, loading, error } = useData(
    'anomalies',
    api.anomalies,
    []
  );

  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<any>(null);

  const detect = async () => {
    try {
      const r = await api.detectAnomalies();

      setMessage(
        `${r.model}: scanned ${r.samples_scanned} samples; created ${r.anomalies_created} anomaly events.`
      );

      await qc.invalidateQueries({ queryKey: ['anomalies'] });
      await qc.invalidateQueries({ queryKey: ['incidents'] });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Detection failed.');
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <h1 className="text-xl font-semibold mr-auto">
          AI Anomaly Detection
        </h1>

        <button
          onClick={detect}
          className="rounded bg-blue-600 text-white px-3 py-2 text-sm"
        >
          Run detection on live metrics
        </button>
      </div>

      <p className="text-xs mb-2">
        Isolation Forest is used after enough persisted metric samples
        exist; otherwise the system uses explicit resource thresholds.
      </p>

      {message && <p className="text-sm mb-2">{message}</p>}

      <ErrorText error={error} />

      <ListPage
        title="Persisted anomaly events"
        rows={data}
        loading={loading}
        onRow={setSelected}
        cols={[
          { k: 'id', l: 'ID' },
          { k: 'metric', l: 'Metric' },
          { k: 'service', l: 'Workload' },
          { k: 'score', l: 'Anomaly score' },
          { k: 'sev', l: 'Severity' },
          { k: 'model', l: 'Detector' },
          { k: 'ts', l: 'Detected' },
        ]}
      />

      <div className="border rounded p-3 mt-3 text-sm">
        <b>Detection explanation:</b>
        {' '}{selected?.why ?? 'Select an anomaly row.'}

        <p className="text-xs mt-1">
          Anomaly scores are not calibrated failure probabilities.
        </p>
      </div>
    </div>
  );
}

export function Incidents() {
  const qc = useQueryClient();

  const { data, loading, error } = useData(
    'incidents',
    api.incidents,
    []
  );

  const [message, setMessage] = useState('');

  const correlate = async () => {
    try {
      const r = await api.correlateIncidents();

      setMessage(
        r.message ?? `Created correlated incident ${r.incident_id}.`
      );

      await qc.invalidateQueries({ queryKey: ['incidents'] });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Correlation failed.');
    }
  };

  return (
    <div>
      <div className="flex flex-wrap gap-3 items-center mb-2">
        <h1 className="text-xl font-semibold mr-auto">Incidents</h1>

        <button
          onClick={correlate}
          className="rounded bg-blue-600 text-white px-3 py-2 text-sm"
        >
          Correlate recent anomalies
        </button>
      </div>

      {message && <p className="text-sm mb-2">{message}</p>}

      <ErrorText error={error} />

      <ListPage
        title="Persisted incidents"
        rows={data}
        loading={loading}
        cols={[
          { k: 'id', l: 'ID' },
          { k: 'title', l: 'Title' },
          { k: 'service', l: 'Workload' },
          { k: 'sev', l: 'Severity' },
          { k: 'method', l: 'Detection' },
          { k: 'ts', l: 'Detected' },
          { k: 'status', l: 'Status' },
          { k: 'plan', l: 'Plan' },
        ]}
      />
    </div>
  );
}

export function Recovery() {
  const qc = useQueryClient();

  const { data: plans, loading, error } = useData(
    'plans',
    api.plans,
    []
  );

  const { data: workloadData } = useData(
    'workloads',
    () => api.workloads('default'),
    { connected: false, namespace: 'default', workloads: [] as any[] }
  );

  const workloads = (workloadData as any).workloads ?? [];

  const [service, setService] = useState('');
  const [replicas, setReplicas] = useState(2);
  const [reason, setReason] = useState(
    'Bounded scale-out proposed after workload health review'
  );
  const [message, setMessage] = useState('');

  const selectedService = service || workloads[0]?.name || '';

  const create = async (e: FormEvent) => {
    e.preventDefault();

    try {
      const r = await api.createPlan({
        service_name: selectedService,
        namespace: 'default',
        target_replicas: replicas,
        reason
      });

      setMessage(r.message);
      await qc.invalidateQueries({ queryKey: ['plans'] });
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : 'Could not create plan.'
      );
    }
  };

  return (
    <div>
      <h1 className="text-xl font-semibold mb-1">Recovery Plans</h1>

      <p className="text-xs mb-3">
        Only bounded Deployment scaling is implemented.
        Plan creation does not execute an action.
      </p>

      <form
        onSubmit={create}
        className="border rounded p-3 mb-4 flex flex-wrap gap-3 items-end"
      >
        <div>
          <label className="block text-xs mb-1">Deployment</label>

          <select
            required
            value={selectedService}
            onChange={e => setService(e.target.value)}
            className="border rounded px-2 py-2 bg-transparent"
          >
            {workloads.map((w: any) => (
              <option key={w.name} value={w.name}>
                {w.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs mb-1">
            Target replicas (1–4)
          </label>

          <input
            type="number"
            min={1}
            max={4}
            value={replicas}
            onChange={e => setReplicas(Number(e.target.value))}
            className="border rounded px-2 py-2 w-24 bg-transparent"
          />
        </div>

        <button
          disabled={!selectedService}
          className="bg-blue-600 text-white rounded px-3 py-2 text-sm"
        >
          Create recovery plan
        </button>

        {message && <p className="w-full text-sm">{message}</p>}
      </form>

      <ErrorText error={error} />

      {loading ? (
        <p>Loading plans...</p>
      ) : (
        plans.map((p: any) => (
          <div key={p.id} className="border rounded p-3 mb-2 text-sm">
            <b>{p.id}</b> · {p.service} · <Badge v={p.status} />
            <div>{p.action}</div>
            <div className="opacity-70">
              {p.reason} · risk score {p.risk}
            </div>
          </div>
        ))
      )}
    </div>
  );
}

export function Approvals() {
  const qc = useQueryClient();

  const { data: plans, loading, error } = useData(
    'plans',
    api.plans,
    []
  );

  const { data: safety } = useData(
    'safety',
    api.safety,
    {
      emergency_stop: true,
      dry_run_default: true,
      real_recovery_enabled: false,
      max_replicas: 4,
      allowed_deployments: []
    }
  );

  const [message, setMessage] = useState('');

  const decide = async (id: string, ok: boolean) => {
    try {
      await api.decideApproval(id, ok);

      setMessage(
        `${id}: ${ok ? 'approved' : 'rejected'} decision saved in PostgreSQL.`
      );

      await qc.invalidateQueries({ queryKey: ['plans'] });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Decision failed.');
    }
  };

  const dryRun = async (id: string) => {
    try {
      const r = await api.executeDryRun(id);
      setMessage(r.message);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Dry-run failed.');
    }
  };

  return (
    <div>
      <h1 className="text-xl font-semibold mb-3">Approvals & Safety</h1>

      <div className="border rounded p-3 mb-3 text-sm space-y-1">
        <div>
          Backend emergency stop:
          {' '}<Badge v={safety.emergency_stop ? 'ACTIVE / BLOCKED' : 'Released'} />
        </div>

        <div>
          Dry-run default: <b>{String(safety.dry_run_default)}</b>
          {' '}· Real recovery enabled:
          {' '}<b>{String(safety.real_recovery_enabled)}</b>
        </div>

        <div>
          Maximum replicas: <b>{safety.max_replicas}</b>
          {' '}· Allowlisted deployments:
          {' '}{safety.allowed_deployments.join(', ') || 'none'}
        </div>

        <p className="text-xs">
          Real recovery is disabled by default. Actual execution also
          requires an admin token, an approved plan, emergency stop
          released, and a matching Kubernetes Deployment allowlist.
        </p>
      </div>

      {message && <p className="text-sm mb-2">{message}</p>}

      <ErrorText error={error} />

      {loading ? (
        <p>Loading...</p>
      ) : (
        plans.map((p: any) => (
          <div
            key={p.id}
            className="border rounded p-3 mb-2 flex flex-wrap gap-2 items-center text-sm"
          >
            <b>{p.id}</b>
            <span>{p.action}</span>
            <Badge v={p.status} />

            <span className="ml-auto flex flex-wrap gap-2">
              <button
                onClick={() => decide(p.id, true)}
                className="px-2 py-1 rounded bg-green-700 text-white"
              >
                Approve
              </button>

              <button
                onClick={() => decide(p.id, false)}
                className="px-2 py-1 rounded bg-red-700 text-white"
              >
                Reject
              </button>

              <button
                onClick={() => dryRun(p.id)}
                className="px-2 py-1 rounded border"
              >
                Dry-run
              </button>
            </span>
          </div>
        ))
      )}
    </div>
  );
}

export function AuditLogs() {
  const { data, loading, error } = useData(
    'audit',
    api.audit,
    []
  );

  return (
    <div>
      <ErrorText error={error} />

      <ListPage
        title="Persistent backend audit log"
        rows={data}
        loading={loading}
        csv
        cols={[
          { k: 'ts', l: 'Time' },
          { k: 'user', l: 'Actor' },
          { k: 'role', l: 'Role' },
          { k: 'action', l: 'Action' },
          { k: 'ref', l: 'Reference' },
          { k: 'result', l: 'Result' },
          { k: 'mode', l: 'Mode' },
        ]}
      />
    </div>
  );
}

export function Models() {
  const { data, loading, error } = useData(
    'eval',
    api.evaluation,
    []
  );

  return (
    <div>
      <h1 className="text-xl font-semibold mb-2">Model Evaluation</h1>

      <ErrorText error={error} />

      <ListPage
        title="Evaluation results"
        rows={data}
        loading={loading}
        cols={[
          { k: 'model', l: 'Model' },
          { k: 'version', l: 'Version' },
          { k: 'dataset', l: 'Dataset' },
          { k: 'precision', l: 'Precision' },
          { k: 'recall', l: 'Recall' },
          { k: 'f1', l: 'F1' },
          { k: 'fpr', l: 'False-positive rate' },
        ]}
      />

      <p className="text-sm mt-3">
        No precision, recall, F1 or false-positive rate is claimed
        until a labelled evaluation dataset and experiment are run.
      </p>
    </div>
  );
}
export function Optimization() {
  const {
    data,
    loading,
    error,
    refetch
  } = useData(
    'optimization-recommendations',
    api.optimizationRecommendations,
    {
      status: 'loading',
      mode: 'advisory_only',
      namespace: 'default',
      summary: {
        total_workloads: 0,
        high_utilization: 0,
        normal: 0,
        insufficient_data: 0,
        configuration_review: 0
      },
      recommendations: [],
      action_taken: false
    }
  );

  const recommendations = data.recommendations ?? [];
  const summary = data.summary ?? {};

  const format = (value: any) =>
    typeof value === 'number' ? value.toFixed(2) : 'N/A';

  const statusColor = (status: string) => {
    if (status === 'normal') return 'bg-green-100 text-green-800';
    if (status === 'high_utilization') return 'bg-red-100 text-red-800';
    if (status === 'configuration_review') return 'bg-yellow-100 text-yellow-800';
    return 'bg-gray-100 text-gray-800';
  };

  return (
    <div>
      <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
        <div>
          <h1 className="text-xl font-semibold">
            Autonomous Resource Optimization
          </h1>
          <p className="text-xs mt-1">
            Live Kubernetes resource analysis powered by Prometheus.
          </p>
        </div>

        <button
          onClick={() => refetch()}
          className="bg-blue-600 text-white rounded px-4 py-2 text-sm"
        >
          Refresh recommendations
        </button>
      </div>

      <div className="border rounded p-3 mb-4 text-sm">
        <b>Optimization mode:</b> Advisory only
        <p className="text-xs mt-1">
          Recommendations are informational. No Kubernetes resources
          are automatically modified.
        </p>
        <p className="text-xs mt-1">
          Namespace: {data.namespace ?? 'default'}
        </p>
      </div>

      <ErrorText error={error} />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
        {[
          ['Total workloads', summary.total_workloads ?? 0],
          ['Normal', summary.normal ?? 0],
          ['High utilization', summary.high_utilization ?? 0],
          ['Insufficient data', summary.insufficient_data ?? 0],
          ['Configuration review', summary.configuration_review ?? 0]
        ].map(([label, value]) => (
          <div key={String(label)} className="border rounded p-3">
            <p className="text-xs opacity-70">{label}</p>
            <p className="text-2xl font-semibold">{value}</p>
          </div>
        ))}
      </div>

      {loading && (
        <p className="text-sm my-3">
          Loading live optimization recommendations...
        </p>
      )}

      {!loading && !error && recommendations.length === 0 && (
        <p className="border rounded p-4 text-sm">
          No workload recommendations are currently available.
        </p>
      )}

      {recommendations.map((item: any) => (
        <div
          key={`${item.namespace}-${item.workload}`}
          className="border rounded p-4 mb-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="font-semibold">{item.workload}</h2>
              <p className="text-xs opacity-70">
                Namespace: {item.namespace} · Replicas: {item.replicas}
              </p>
            </div>

            <span className={`rounded px-3 py-1 text-xs ${statusColor(item.status)}`}>
              {String(item.status ?? 'unknown').replace(/_/g, ' ').toUpperCase()}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-gray-50 rounded p-3 text-sm">
              <b>CPU resources</b>
              <p className="mt-2">
                Usage: {format(item.cpu?.usage_millicores)} m
              </p>
              <p>
                Request: {format(item.cpu?.request_millicores_per_pod)} m / pod
              </p>
              <p>
                Limit: {format(item.cpu?.limit_millicores_per_pod)} m / pod
              </p>
              <p>
                Request utilization: {format(item.cpu?.request_utilization_percent)}%
              </p>
            </div>

            <div className="bg-gray-50 rounded p-3 text-sm">
              <b>Memory resources</b>
              <p className="mt-2">
                Usage: {format(item.memory?.usage_mib)} MiB
              </p>
              <p>
                Request: {format(item.memory?.request_mib_per_pod)} MiB / pod
              </p>
              <p>
                Limit: {format(item.memory?.limit_mib_per_pod)} MiB / pod
              </p>
              <p>
                Request utilization: {format(item.memory?.request_utilization_percent)}%
              </p>
            </div>
          </div>

          <div className="mt-3 text-sm">
            <b>Recommendation</b>
            {(item.messages ?? []).map((message: string, index: number) => (
              <p key={index} className="mt-1">{message}</p>
            ))}
          </div>

          <p className="text-xs opacity-70 mt-3">
            Health: {item.health} · Observed pods: {item.observed_pods}
            {' '}· Action taken: {String(item.action_taken)}
          </p>
        </div>
      ))}

      <p className="text-xs opacity-70 mt-3">
        Recommendations are based on current resource measurements.
        Historical trends and sustained utilization should be reviewed
        before making resource changes.
      </p>
    </div>
  );
}
  
