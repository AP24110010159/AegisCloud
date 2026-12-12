# AegisCloud implementation and verification status

## Implemented in the updated source

- React pages call FastAPI for services, workloads, metrics, anomalies, incidents, recovery plans, approvals, safety status, and audit logs when `VITE_USE_MOCK=false`.
- FastAPI uses the existing PostgreSQL connection configuration and adds new tables without dropping the original tables.
- Kubernetes API integration reads cluster nodes, Deployments, Pods, replica health, and (when metrics-server is available) CPU/memory usage.
- Metric collection persists pod samples in PostgreSQL.
- Anomaly detection uses Isolation Forest when scikit-learn is installed and enough history exists; otherwise it uses explicit CPU/memory thresholds.
- Anomaly events and incidents are persisted. A correlation endpoint checks recent anomaly events against the configured demo dependency edges.
- Recovery plans and approval decisions are persisted.
- Dry-run reports that no Kubernetes change was made.
- Real Deployment scaling is disabled by default and protected by an admin token, approved-plan check, emergency-stop check, namespace/deployment allowlists, and a replica ceiling.
- Audit events are persisted in the existing `audit_logs` table.
- Optional Prometheus deployment and read-only query integration are included.
- Three demo microservices and Kubernetes manifests are included.

## Checks completed in the source workspace

- TypeScript strict type-check: passed (`tsc --noEmit`).
- Python syntax compilation: passed for backend modules.
- Kubernetes/Prometheus YAML parsing: passed (6 resources in each manifest).

## Checks still required on the user's Windows machine

These checks require the user's own PostgreSQL database, Minikube cluster, Docker Desktop and Python environment, so they have not been claimed as passed:

1. Install `aegis-api/requirements.txt` in the existing `.venv`.
2. Start FastAPI and verify `/health`, `/api/v1/cluster/status`, and `/api/v1/kubernetes/workloads`.
3. Enable metrics-server and verify `kubectl top pods -A`.
4. Build and deploy the demo image.
5. Verify Prometheus targets after deployment and port-forwarding.
6. Collect metrics, run anomaly detection, create/approve a recovery plan, and verify dry-run.
7. Run `npm run build` on Windows after `npm install`.

## Intentionally not claimed

- Production-grade authentication/RBAC: the dashboard role selector is a demo control. Real recovery has a separate backend admin-token gate.
- Automatic dependency discovery or service-mesh tracing.
- Real request latency or request-rate charts until Prometheus is running and queries are wired to application metrics.
- Model precision/recall/F1 until a labelled evaluation dataset is supplied.
- Successful real recovery execution; it remains disabled by default.
