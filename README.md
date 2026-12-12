# AegisCloud — Autonomous Cloud Optimization Platform

AegisCloud is a Kubernetes observability, anomaly detection, and safe recovery platform. It combines a React dashboard, FastAPI backend, PostgreSQL, Kubernetes integration, and Prometheus monitoring to help operators monitor workloads and make controlled infrastructure decisions.

## Key Features

- **Live dashboard:** View Kubernetes cluster status, registered services, workload health, and incidents.
- **Kubernetes monitoring:** Discover nodes, deployments, pods, and workload status.
- **Prometheus integration:** Connect monitoring data and application metrics.
- **Anomaly detection:** Identify unusual workload behavior using configured thresholds and optional machine-learning support.
- **Optimization:** Review workload utilization and configuration recommendations.
- **Incident management:** Track incidents and related monitoring events.
- **Recovery plans:** Create recovery plans and review approval requirements.
- **Authentication:** JWT-based login, session restoration, and authenticated frontend routes.
- **Role authorization:** Backend role checks for sensitive operations, including recovery-plan approval and recovery execution.
- **Audit logging:** Maintain records of important operational decisions.
- **Safety controls:** Real recovery is disabled by default. Dry-run and approval checks help prevent unintended infrastructure changes.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| UI and charts | React Router, Recharts, Lucide |
| Backend | Python, FastAPI |
| Database | PostgreSQL, SQLAlchemy |
| Authentication | JWT, Argon2 password hashing |
| Infrastructure | Docker, Kubernetes, Minikube |
| Monitoring | Prometheus |
| API documentation | FastAPI Swagger UI |

## Project Structure

```text
AegisCloud/
├── aegis-api/
│   ├── auth.py
│   ├── main.py
│   ├── models.py
│   ├── database.py
│   ├── kubernetes_integration.py
│   ├── prometheus_integration.py
│   └── requirements.txt
├── demo-services/
├── k8s/
├── monitoring/
├── scripts/
├── src/
│   ├── components/
│   ├── context/
│   ├── layouts/
│   ├── pages/
│   ├── services/
│   └── types/
├── .env.example
├── .gitignore
├── IMPLEMENTATION_STATUS.md
├── package.json
└── README.md
```

## Prerequisites

Install the following before running the project:

- Node.js and npm
- Python
- PostgreSQL
- Docker Desktop
- Minikube
- kubectl

## Installation and Setup

### 1. Clone the repository

```bash
git clone https://github.com/AP24110010159/AegisCloud.git
cd AegisCloud
```

### 2. Configure environment variables

Create your local environment files using the example templates where applicable.

Keep your existing database settings and credentials. Never commit `.env` files or share their contents.

Important backend safety settings:

```env
AEGIS_ENABLE_REAL_RECOVERY=false
AEGIS_EMERGENCY_STOP=true
PROMETHEUS_URL=http://localhost:9090
```

Configure the database connection, JWT secret, and bootstrap administrator secret in the backend environment file as required by the application.

Configure the frontend API URL to use:

```env
VITE_API_BASE_URL=http://127.0.0.1:8001
VITE_USE_MOCK=false
VITE_USE_REAL_SERVICES=true
```

Do not put backend secrets or administrator tokens in frontend environment variables.

### 3. Install backend dependencies

Open PowerShell:

```powershell
cd aegis-api
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

If creating a new Python virtual environment:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

### 4. Start the backend

From the `aegis-api` directory:

```powershell
uvicorn main:app --port 8001
```

Backend API:

http://127.0.0.1:8001

Swagger API documentation:

http://127.0.0.1:8001/docs

### 5. Start the frontend

Open another PowerShell terminal:

```powershell
cd C:\Users\chara\OneDrive\Desktop\aegiscloud
npm install
npm run typecheck
npm run build
npm run dev -- --port 5175
```

Open the application:

http://localhost:5175

Keep the backend and frontend terminals running while using the application.

## Authentication and Authorization

AegisCloud includes JWT-based authentication.

Available authentication endpoints:

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/v1/auth/register` | Register a user |
| POST | `/api/v1/auth/bootstrap-admin` | Create the initial administrator |
| POST | `/api/v1/auth/login` | Authenticate and receive a token |
| GET | `/api/v1/auth/me` | Retrieve the authenticated user |

The initial administrator is created through the protected bootstrap process using the configured bootstrap secret. New registrations receive the Viewer role by default.

The frontend provides login and logout functionality and protects application routes from unauthenticated access.

The backend enforces role checks on sensitive operations. Not every read-only API endpoint should be assumed to require authentication. Additional security hardening is required before production deployment.

## Kubernetes Setup

Start Minikube:

```powershell
minikube start
minikube status
```

Enable the metrics server:

```powershell
minikube addons enable metrics-server
kubectl get nodes
kubectl top nodes
kubectl top pods -A
```

The metrics API may need a short time to become available.

### Deploy demo services

From the project root:

```powershell
minikube image build -t aegiscloud-demo:local .\demo-services
kubectl apply -f .\k8s\demo-apps.yaml
kubectl rollout status deployment/api-gateway
kubectl rollout status deployment/orders-service
kubectl rollout status deployment/payments-service
kubectl get deployments,pods,services
```

For a bounded workload demonstration, use a separate port:

```powershell
kubectl port-forward service/orders-service 8081:80
```

Then open:

http://localhost:8081/work?iterations=3000000

### Prometheus setup

Deploy Prometheus:

```powershell
kubectl apply -f .\monitoring\prometheus.yaml
kubectl rollout status deployment/aegis-prometheus
kubectl port-forward service/aegis-prometheus 9090:9090
```

Prometheus dashboard:

http://localhost:9090

Targets:

http://localhost:9090/targets

Ensure the backend Prometheus URL is configured as:

```env
PROMETHEUS_URL=http://localhost:9090
```

Restart the backend after changing its environment configuration.

## Main API Areas

The backend provides API functionality for:

- Authentication and user information
- Dashboard information
- Kubernetes cluster status
- Workloads, deployments, and pods
- Metrics collection and history
- Anomaly detection
- Service dependencies
- Incident management
- Optimization recommendations
- Recovery plans and approvals
- Safety controls
- Recovery execution
- Audit logs
- Prometheus integration

See `/docs` for the available routes and request schemas.

## Recovery Safety

Real Kubernetes recovery is intentionally disabled by default.

The recovery workflow includes approval checks, authorization, safety controls, allowlisted resources, and bounded scaling.

Dry-run should be used for initial demonstrations. It must not modify Kubernetes resources.

Do not enable real recovery on a production cluster or an unfamiliar environment. Keep administrator tokens and JWT secrets out of source control, frontend code, screenshots, and public documentation.

## Testing Checklist

- [ ] Backend starts successfully.
- [ ] Frontend builds successfully.
- [ ] Administrator login works.
- [ ] Logout works.
- [ ] Protected frontend routes redirect unauthenticated users to login.
- [ ] Dashboard retrieves live backend data.
- [ ] Kubernetes connection and workload discovery work.
- [ ] Metrics are available when the Kubernetes metrics API is enabled.
- [ ] Optimization recommendations load.
- [ ] Recovery plan and approval workflows work.
- [ ] Dry-run confirms that no Kubernetes resources were changed.
- [ ] Real recovery remains disabled.

## Security Notes

- Never commit `.env` files.
- Use strong, unique JWT and bootstrap secrets.
- Keep real recovery disabled unless deliberately testing in a disposable cluster.
- Protect administrator credentials.
- Review backend authorization before exposing the API publicly.
- This project is a local demonstrator and is not yet a production-hardened cloud control plane.

## Academic and Project Scope

AegisCloud demonstrates how cloud observability, Kubernetes integration, anomaly detection, optimization recommendations, and approval-gated recovery can work together.

It is intended as an educational and development prototype. Machine-learning performance should be evaluated using a labelled dataset before reporting precision, recall, or F1 scores.

## Author

**Ram Charan**

GitHub: https://github.com/AP24110010159

## Repository

https://github.com/AP24110010159/AegisCloud
