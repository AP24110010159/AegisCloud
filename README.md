# AegisCloud — Kubernetes Observability and Safe Recovery MVP

AegisCloud is a local Kubernetes resilience prototype. It reads Kubernetes Deployments/Pods, optionally collects resource metrics through `metrics.k8s.io`, persists metric samples and anomaly events in PostgreSQL, and provides approval-gated, bounded Deployment scaling.

## Current implementation boundaries

- **Implemented in this source:** FastAPI + PostgreSQL service registry; Kubernetes read-only cluster/workload/pod discovery; optional Kubernetes Metrics API collection; persistent metric samples, anomalies, incidents, recovery plans, approvals and audit logs; threshold detection with optional Isolation Forest when the optional scikit-learn package is installed and enough historical samples exist; dry-run recovery; backend checks for real scaling.
- **Optional component:** Prometheus for application `/metrics` scraping. It is deployed separately with `monitoring/prometheus.yaml`.
- **Real recovery is disabled by default.** It additionally requires an admin token, a persisted approved plan, emergency stop released, an allowlisted Deployment/namespace, and a replica count within the configured bound.
- **Not production security:** the role selector in the frontend is a demonstration control, not authentication. Protect the API with real identity/authentication before production use.
- **Dependency correlation:** the demo dependency chain `api-gateway → orders-service → payments-service` is seeded as declared configuration; recent anomalies are correlated only when both ends of a configured edge have anomaly events. This is not automatic service-mesh discovery.
- **Not fabricated:** HTTP request rate/latency and model evaluation metrics are not reported unless instrumented/labelled data is available.

## 1. Protect existing credentials

Do not delete your current `aegis-api/.env` or root `.env`. The example files are templates only. Do not upload `.env` to GitHub or share it.

The backend uses the existing database `aegiscloud`. `Base.metadata.create_all()` only creates missing tables; it does not drop or recreate existing tables. New tables are `metric_samples`, `anomaly_events`, `recovery_plans`, `recovery_approvals`, and `system_settings`.

## 2. Install backend dependencies

In PowerShell:
```powershell
cd C:\Users\chara\OneDrive\Desktop\aegiscloud\aegis-api
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
# Optional: install the Isolation Forest dependency if a compatible wheel is available for your Python version
python -m pip install -r requirements-ml.txt
```

Keep your existing `.env` unchanged. Add the optional variables from `.env.example` to the existing file only if needed. Do not replace your current DB values. Keep:
- `AEGIS_ENABLE_REAL_RECOVERY=false`
- `AEGIS_EMERGENCY_STOP=true`
- `PROMETHEUS_URL=http://localhost:9090`

## 3. Switch the frontend from mock mode

Back up your root `.env` first. Edit only the `VITE_USE_MOCK` value to `false` and keep:
```env
VITE_API_BASE_URL=http://localhost:8000
VITE_USE_MOCK=false
VITE_USE_REAL_SERVICES=true
```
Restart Vite after changing the file.

## 4. Start backend and frontend

Backend terminal:
```powershell
cd C:\Users\chara\OneDrive\Desktop\aegiscloud\aegis-api
.\.venv\Scripts\Activate.ps1
python -m uvicorn main:app --reload
```

Frontend terminal:
```powershell
cd C:\Users\chara\OneDrive\Desktop\aegiscloud
npm install
npm run typecheck
npm run build
npm run dev
```

Open `http://localhost:5173` and API docs at `http://localhost:8000/docs`.

## 5. Enable live Kubernetes metrics

```powershell
minikube status
minikube addons enable metrics-server
kubectl get nodes
kubectl top nodes
kubectl top pods -A
```
Metrics can take a minute or two to become available. The Python Kubernetes client uses your local kubeconfig; run the backend as the same Windows user that owns the Minikube kubeconfig.

## 6. Build and deploy demo microservices

From the project root:
```powershell
minikube image build -t aegiscloud-demo:local .\demo-services
kubectl apply -f .\k8s\demo-apps.yaml
kubectl rollout status deployment/api-gateway
kubectl rollout status deployment/orders-service
kubectl rollout status deployment/payments-service
kubectl get deployments,pods,services
```

The demo services expose `/health`, `/work` (bounded CPU test), and Prometheus `/metrics`. Use `kubectl port-forward service/orders-service 8001:80` and call `http://localhost:8001/work?iterations=3000000` for a bounded load demonstration.

## 7. Deploy Prometheus (optional, resource usage approx. 256 MiB requested)

```powershell
kubectl apply -f .\monitoring\prometheus.yaml
kubectl rollout status deployment/aegis-prometheus
kubectl port-forward service/aegis-prometheus 9090:9090
```
In another terminal, add `PROMETHEUS_URL=http://localhost:9090` to `aegis-api/.env` and restart FastAPI. Check `http://localhost:9090/targets` and `http://localhost:8000/api/v1/prometheus/status`.

## 8. Test the workflow

1. Check cluster: `GET /api/v1/cluster/status`.
2. Check workloads: `GET /api/v1/kubernetes/workloads?namespace=default`.
3. Check pods and metrics: `GET /api/v1/kubernetes/pods`, `GET /api/v1/metrics`.
4. Collect metric history: `POST /api/v1/metrics/collect`.
5. Run detection: `POST /api/v1/anomalies/detect`.
6. Create a recovery plan from the Recovery Plans page.
7. Approve/reject it in Approvals & Safety.
8. Use **Dry-run**. It must explicitly report that no Kubernetes resource was changed.

## 9. Real recovery safety

Real scaling is intentionally disabled by default. Do not enable it for a first demo. If you later test it in a disposable local cluster, first set `AEGIS_ENABLE_REAL_RECOVERY=true`, create a strong `AEGIS_ADMIN_TOKEN`, ensure emergency stop is false via the protected endpoint, approve the plan, and use only an allowlisted demo Deployment. Send the token only in the `X-Aegis-Admin-Token` header; never put it in frontend code, Vite variables, screenshots, or Git.

## 10. Troubleshooting

- Kubernetes unavailable: `kubectl config current-context` should be `minikube`; run `kubectl get nodes`.
- Metrics unavailable: enable metrics-server and verify `kubectl top pods -A`.
- Prometheus unavailable: verify `kubectl get pods -l app=aegis-prometheus`, port-forward, and `PROMETHEUS_URL`.
- Database connection error: confirm PostgreSQL service is running and preserve your existing `.env` DB settings.
- Frontend shows mock data: set root `.env` `VITE_USE_MOCK=false`, then restart Vite.

## Academic note

This is a local demonstrator, not a production self-healing platform. Evaluate anomaly detection with a labelled dataset before reporting precision/recall/F1. Kubernetes itself restarts failed containers; AegisCloud adds observability, anomaly evidence, persisted decisions, safety gates, controlled scaling, and audit records.
