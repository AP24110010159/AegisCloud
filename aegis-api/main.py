
import os
import secrets
from datetime import datetime, timezone, timedelta
from typing import Optional

from fastapi import FastAPI, Depends, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from database import SessionLocal, engine, Base
from models import (
    Service, Incident, AuditLog, MetricSample, AnomalyEvent,
    RecoveryPlan, Approval, SystemSetting, ServiceDependency, User
)
from auth import router as auth_router, get_current_user, require_roles
import kubernetes_integration as kube
import prometheus_integration as prom

# Additive table creation only: existing tables and records are preserved.
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="AegisCloud API",
    description="Kubernetes observability, anomaly detection and policy-gated recovery",
    version="2.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1):\d+$",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"]
)

app.include_router(auth_router)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def audit(db: Session, event_type: str, message: str):
    db.add(AuditLog(event_type=event_type, message=message))
    db.commit()


def setting(db: Session, key: str, default: str):
    row = db.query(SystemSetting).filter(
        SystemSetting.setting_key == key
    ).first()

    if row:
        return row.setting_value

    row = SystemSetting(setting_key=key, setting_value=default)
    db.add(row)
    db.commit()
    return default


def admin_token_ok(token: Optional[str]):
    expected = os.getenv("AEGIS_ADMIN_TOKEN", "")
    return bool(expected) and bool(token) and secrets.compare_digest(expected, token)


@app.on_event("startup")
def initialize_safety_defaults():
    db = SessionLocal()
    try:
        setting(
            db,
            "emergency_stop",
            os.getenv("AEGIS_EMERGENCY_STOP", "true").lower()
        )

        if db.query(ServiceDependency).count() == 0:
            db.add_all([
                ServiceDependency(
                    upstream_service="api-gateway",
                    downstream_service="orders-service",
                    dependency_type="HTTP"
                ),
                ServiceDependency(
                    upstream_service="orders-service",
                    downstream_service="payments-service",
                    dependency_type="HTTP"
                ),
            ])
            db.commit()
    finally:
        db.close()


class RecoveryPlanInput(BaseModel):
    service_name: str = Field(min_length=1, max_length=150)
    namespace: str = Field(default="default", min_length=1, max_length=100)
    target_replicas: int = Field(ge=1, le=4)
    reason: str = Field(
        default="Operator-requested bounded scaling",
        max_length=1000
    )


class ExecuteInput(BaseModel):
    dry_run: bool = True


class EmergencyStopInput(BaseModel):
    enabled: bool


@app.get("/")
def home():
    return {
        "project": "AegisCloud",
        "status": "Backend Running",
        "database": "Connected"
    }


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.get("/api/v1/services")
def get_services(db: Session = Depends(get_db)):
    records = db.query(Service).order_by(Service.id.asc()).all()

    try:
        workloads = {
            w["name"]: w for w in kube.list_workloads("default")
        }
    except Exception:
        workloads = {}

    result = []
    registered_names = set()

    for service in records:
        registered_names.add(service.name)
        workload = (
            workloads.get(service.name)
            if service.namespace == "default"
            else None
        )

        result.append({
            "id": service.id,
            "name": service.name,
            "namespace": service.namespace,
            "status": service.status,
            "kubernetes_deployed": workload is not None,
            "pod_count": workload["pod_count"] if workload else None,
            "desired_replicas": workload["desired_replicas"] if workload else None,
            "available_replicas": workload["available_replicas"] if workload else None,
            "health": workload["health"] if workload else "Not deployed"
        })

    # Also expose discovered Kubernetes Deployments.
    for name, workload in workloads.items():
        if name not in registered_names:
            result.append({
                "id": f"k8s-{name}",
                "name": name,
                "namespace": "default",
                "status": "kubernetes-discovered",
                "kubernetes_deployed": True,
                "pod_count": workload["pod_count"],
                "desired_replicas": workload["desired_replicas"],
                "available_replicas": workload["available_replicas"],
                "health": workload["health"]
            })

    return result


@app.post("/api/v1/services")
def create_service(
    name: str,
    namespace: str = "default",
    db: Session = Depends(get_db)
):
    name = name.strip()
    namespace = namespace.strip()

    if (
        not name or len(name) > 100
        or not namespace or len(namespace) > 100
    ):
        raise HTTPException(
            status_code=422,
            detail="Valid service name and namespace are required."
        )

    existing = db.query(Service).filter(Service.name == name).first()

    if existing:
        return {
            "message": "Service already exists",
            "id": existing.id,
            "name": existing.name
        }

    service = Service(name=name, namespace=namespace)
    db.add(service)
    db.flush()

    db.add(AuditLog(
        event_type="SERVICE_CREATED",
        message=f"Registered service {name} in namespace {namespace}"
    ))

    db.commit()
    db.refresh(service)

    return {
        "message": "Service created successfully",
        "id": service.id,
        "name": service.name
    }


@app.get("/api/v1/cluster/status")
def cluster_status():
    return kube.cluster_status()


@app.get("/api/v1/kubernetes/workloads")
def kubernetes_workloads(namespace: str = "default"):
    try:
        return {
            "connected": True,
            "namespace": namespace,
            "workloads": kube.list_workloads(namespace)
        }
    except Exception as exc:
        return {
            "connected": False,
            "namespace": namespace,
            "workloads": [],
            "message": str(exc)
        }


@app.get("/api/v1/kubernetes/pods")
def kubernetes_pods(namespace: str = "default"):
    try:
        workloads = kube.list_workloads(namespace)

        return [
            pod | {
                "workload": w["name"],
                "namespace": namespace
            }
            for w in workloads
            for pod in w["pods"]
        ]

    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Kubernetes API unavailable: {exc}"
        )


def current_metrics(namespace="default"):
    return kube.pod_metrics(namespace)


@app.get("/api/v1/metrics")
def get_metrics(namespace: str = "default"):
    try:
        rows = current_metrics(namespace)
        now = datetime.now().strftime("%H:%M:%S")

        if not rows:
            return []

        cpu = round(
            sum(r["cpu_millicores"] for r in rows),
            2
        )

        mem = round(
            sum(r["memory_mib"] for r in rows),
            2
        )

        return [{
            "t": now,
            "cpu": cpu,
            "mem": mem,
            "lat": None,
            "source": "Kubernetes Metrics API"
        }]

    except Exception:
        return []


@app.post("/api/v1/metrics/collect")
def collect_metrics(
    namespace: str = "default",
    db: Session = Depends(get_db)
):
    try:
        rows = current_metrics(namespace)
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Metrics API unavailable. Enable Minikube metrics-server: {exc}"
        )

    for row in rows:
        db.add(MetricSample(
            namespace=namespace,
            workload=row["workload"],
            pod_name=row["pod_name"],
            cpu_millicores=row["cpu_millicores"],
            memory_mib=row["memory_mib"]
        ))

    db.commit()

    audit(
        db,
        "METRICS_COLLECTED",
        f"Collected {len(rows)} live pod metric samples from namespace {namespace}"
    )

    return {
        "collected": len(rows),
        "samples": rows,
        "source": "metrics.k8s.io"
    }


@app.get("/api/v1/anomalies")
def get_anomalies(db: Session = Depends(get_db)):
    rows = (
        db.query(AnomalyEvent)
        .order_by(AnomalyEvent.detected_at.desc())
        .limit(200)
        .all()
    )

    return [{
        "id": f"AN-{r.id}",
        "metric": r.metric,
        "service": r.service_name,
        "score": r.score,
        "sev": r.severity.title(),
        "ts": r.detected_at.isoformat() if r.detected_at else "",
        "model": r.model_name,
        "why": r.explanation
    } for r in rows]


@app.post("/api/v1/anomalies/detect")
def detect_anomalies(
    namespace: str = "default",
    db: Session = Depends(get_db)
):
    try:
        rows = current_metrics(namespace)
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Live metrics unavailable: {exc}"
        )

    for row in rows:
        db.add(MetricSample(
            namespace=namespace,
            workload=row["workload"],
            pod_name=row["pod_name"],
            cpu_millicores=row["cpu_millicores"],
            memory_mib=row["memory_mib"]
        ))

    db.flush()

    history = (
        db.query(MetricSample)
        .filter(MetricSample.namespace == namespace)
        .order_by(MetricSample.sampled_at.desc())
        .limit(200)
        .all()
    )

    model_name = "Threshold baseline"
    flagged = []

    # Isolation Forest is used only with sufficient real samples.
    try:
        from sklearn.ensemble import IsolationForest

        if len(history) >= 20 and rows:
            matrix = [
                [
                    float(x.cpu_millicores or 0),
                    float(x.memory_mib or 0)
                ]
                for x in reversed(history)
            ]

            model = IsolationForest(
                contamination=0.10,
                random_state=42
            )

            model.fit(matrix)
            model_name = "Isolation Forest"

            for row in rows:
                pred = int(model.predict([[
                    row["cpu_millicores"],
                    row["memory_mib"]
                ]])[0])

                score = float(
                    -model.decision_function([[
                        row["cpu_millicores"],
                        row["memory_mib"]
                    ]])[0]
                )

                if pred == -1:
                    flagged.append((
                        row,
                        "resource_usage",
                        max(0.0, min(1.0, 0.5 + score)),
                        "high",
                        "Outside learned multivariate workload baseline."
                    ))

    except Exception:
        model_name = "Threshold baseline"

    if model_name == "Threshold baseline":
        for row in rows:
            if row["cpu_millicores"] >= 800:
                flagged.append((
                    row,
                    "cpu_millicores",
                    min(1.0, row["cpu_millicores"] / 1000),
                    "high",
                    "Pod CPU usage is at least 800 millicores."
                ))

            if row["memory_mib"] >= 800:
                flagged.append((
                    row,
                    "memory_mib",
                    min(1.0, row["memory_mib"] / 1000),
                    "high",
                    "Pod memory usage is at least 800 MiB."
                ))

    created = []

    for row, metric, score, severity, explanation in flagged:
        recent_cutoff = (
            datetime.now(timezone.utc) - timedelta(minutes=5)
        )

        duplicate = db.query(AnomalyEvent).filter(
            AnomalyEvent.namespace == namespace,
            AnomalyEvent.service_name == row["workload"],
            AnomalyEvent.metric == metric,
            AnomalyEvent.detected_at >= recent_cutoff
        ).first()

        if duplicate:
            continue

        event = AnomalyEvent(
            namespace=namespace,
            service_name=row["workload"],
            metric=metric,
            observed_value=(
                row["cpu_millicores"]
                if metric == "cpu_millicores"
                else row["memory_mib"]
                if metric == "memory_mib"
                else max(
                    row["cpu_millicores"],
                    row["memory_mib"]
                )
            ),
            threshold=800,
            score=round(score, 4),
            severity=severity,
            model_name=model_name,
            explanation=explanation
        )

        db.add(event)

        service = db.query(Service).filter(
            Service.name == row["workload"]
        ).first()

        db.flush()

        db.add(Incident(
            title=f"Anomaly detected: {metric} on {row['workload']}",
            description=explanation,
            severity=severity,
            status="open",
            service_id=service.id if service else None
        ))

        created.append(row["workload"])

    db.commit()

    audit(
        db,
        "ANOMALY_SCAN",
        f"{model_name}: scanned {len(rows)} live pod samples; created {len(created)} anomaly events"
    )

    return {
        "model": model_name,
        "samples_scanned": len(rows),
        "anomalies_created": len(created),
        "services": created
    }


@app.get("/api/v1/dependencies")
def get_dependencies(db: Session = Depends(get_db)):
    rows = (
        db.query(ServiceDependency)
        .order_by(ServiceDependency.id.asc())
        .all()
    )

    return [{
        "id": r.id,
        "upstream": r.upstream_service,
        "downstream": r.downstream_service,
        "type": r.dependency_type
    } for r in rows]


@app.post("/api/v1/incidents/correlate")
def correlate_incidents(db: Session = Depends(get_db)):
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=10)

    events = db.query(AnomalyEvent).filter(
        AnomalyEvent.detected_at >= cutoff
    ).all()

    services = sorted({
        event.service_name for event in events
    })

    edges = db.query(ServiceDependency).all()

    related = [
        edge for edge in edges
        if (
            edge.upstream_service in services
            and edge.downstream_service in services
        )
    ]

    if len(events) < 2 or not related:
        return {
            "correlated": False,
            "events_considered": len(events),
            "message": "No cross-service dependency correlation found in the last 10 minutes."
        }

    chain = [
        f"{edge.upstream_service} -> {edge.downstream_service}"
        for edge in related
    ]

    description = (
        "Correlated live anomaly events: "
        + ", ".join(services)
        + ". Dependency edges: "
        + "; ".join(chain)
    )

    primary = db.query(Service).filter(
        Service.name == related[0].upstream_service
    ).first()

    recent_correlated = db.query(Incident).filter(
        Incident.title == "Correlated anomaly across service dependency chain",
        Incident.detected_at >= cutoff
    ).first()

    if recent_correlated:
        return {
            "correlated": True,
            "incident_id": recent_correlated.id,
            "events_considered": len(events),
            "dependency_chain": chain,
            "message": "A correlated incident already exists for this time window."
        }

    incident = Incident(
        title="Correlated anomaly across service dependency chain",
        description=description,
        severity="high",
        status="open",
        service_id=primary.id if primary else None
    )

    db.add(incident)
    db.commit()
    db.refresh(incident)

    audit(
        db,
        "INCIDENT_CORRELATED",
        f"Created incident INC-{incident.id:03d} from {len(events)} anomaly events"
    )

    return {
        "correlated": True,
        "incident_id": incident.id,
        "events_considered": len(events),
        "dependency_chain": chain
    }


@app.get("/api/v1/incidents")
def get_incidents(db: Session = Depends(get_db)):
    rows = (
        db.query(Incident)
        .order_by(Incident.detected_at.desc())
        .all()
    )

    result = []

    for r in rows:
        service = (
            db.query(Service)
            .filter(Service.id == r.service_id)
            .first()
            if r.service_id else None
        )

        result.append({
            "id": f"INC-{r.id:03d}",
            "title": r.title,
            "service": service.name if service else "Kubernetes workload",
            "sev": r.severity.title(),
            "method": (
                "Dependency correlation"
                if "Correlated" in r.title
                else (
                    "Live metric detection"
                    if "Anomaly" in r.title
                    else "Operator recorded"
                )
            ),
            "ts": r.detected_at.isoformat() if r.detected_at else "",
            "status": r.status.title(),
            "plan": "-"
        })

    return result


@app.get("/api/v1/recovery-plans")
def get_recovery_plans(db: Session = Depends(get_db)):
    rows = (
        db.query(RecoveryPlan)
        .order_by(RecoveryPlan.created_at.desc())
        .all()
    )

    result = []

    for r in rows:
        approval = db.query(Approval).filter(
            Approval.plan_id == r.id
        ).first()

        result.append({
            "id": f"PLN-{r.id:03d}",
            "incident": "-",
            "service": r.service_name,
            "action": f"Scale Deployment to {r.target_replicas} replicas",
            "reason": r.reason,
            "risk": r.risk_score,
            "status": r.status,
            "weights": {"Bounded action": 1.0},
            "namespace": r.namespace,
            "target_replicas": r.target_replicas,
            "approval": approval.decision if approval else "Pending"
        })

    return result


@app.post("/api/v1/recovery-plans")
def create_recovery_plan(
    payload: RecoveryPlanInput,
    current_user: User = Depends(
        require_roles("Administrator", "Cloud Engineer")
    ),
    db: Session = Depends(get_db)
):
    allowed = [
        x.strip()
        for x in os.getenv(
            "AEGIS_ALLOWED_DEPLOYMENTS",
            "api-gateway,orders-service,payments-service"
        ).split(",")
        if x.strip()
    ]

    if payload.service_name not in allowed:
        raise HTTPException(
            status_code=400,
            detail="Service is not in the configured recovery allowlist."
        )

    plan = RecoveryPlan(
        service_name=payload.service_name,
        namespace=payload.namespace,
        action="scale",
        target_replicas=payload.target_replicas,
        reason=payload.reason,
        risk_score=0.25,
        status="Proposed"
    )

    db.add(plan)
    db.commit()
    db.refresh(plan)

    audit(
        db,
        "RECOVERY_PLAN_CREATED",
        f"Plan PLN-{plan.id:03d} created for {plan.service_name}"
    )

    return {
        "id": plan.id,
        "status": plan.status,
        "message": "Recovery plan created; approval required."
    }


@app.post("/api/v1/approvals/{plan_id}/{decision}")
def decide_approval(
    plan_id: int,
    decision: str,
    current_user: User = Depends(require_roles("Administrator")),
    db: Session = Depends(get_db)
):
    actor = current_user.username

    if decision not in {"approve", "reject"}:
        raise HTTPException(
            status_code=400,
            detail="Decision must be approve or reject."
        )

    plan = db.query(RecoveryPlan).filter(
        RecoveryPlan.id == plan_id
    ).first()

    if not plan:
        raise HTTPException(
            status_code=404,
            detail="Recovery plan not found."
        )

    approval = db.query(Approval).filter(
        Approval.plan_id == plan_id
    ).first()

    if approval is None:
        approval = Approval(
            plan_id=plan_id,
            decision=decision.title(),
            actor=actor
        )
        db.add(approval)
    else:
        approval.decision = decision.title()
        approval.actor = actor

    plan.status = (
        "Approved" if decision == "approve" else "Rejected"
    )

    db.commit()

    audit(
        db,
        "APPROVAL_DECISION",
        f"{decision.title()} decision for plan PLN-{plan_id:03d} by {actor}"
    )

    return {
        "plan_id": plan_id,
        "decision": decision.title(),
        "status": plan.status
    }


@app.get("/api/v1/safety")
def get_safety(db: Session = Depends(get_db)):
    stopped = (
        setting(
            db,
            "emergency_stop",
            os.getenv("AEGIS_EMERGENCY_STOP", "true").lower()
        ).lower() == "true"
    )

    return {
        "emergency_stop": stopped,
        "dry_run_default": True,
        "real_recovery_enabled": (
            os.getenv("AEGIS_ENABLE_REAL_RECOVERY", "false").lower() == "true"
        ),
        "max_replicas": int(os.getenv("AEGIS_MAX_REPLICAS", "4")),
        "allowed_deployments": [
            x.strip()
            for x in os.getenv(
                "AEGIS_ALLOWED_DEPLOYMENTS",
                "api-gateway,orders-service,payments-service"
            ).split(",")
            if x.strip()
        ]
    }


@app.post("/api/v1/safety/emergency-stop")
def set_emergency_stop(
    payload: EmergencyStopInput,
    current_user: User = Depends(require_roles("Administrator")),
    x_aegis_admin_token: Optional[str] = Header(default=None),
    db: Session = Depends(get_db)
):
    if not admin_token_ok(x_aegis_admin_token):
        raise HTTPException(
            status_code=403,
            detail="Valid X-Aegis-Admin-Token required."
        )

    row = db.query(SystemSetting).filter(
        SystemSetting.setting_key == "emergency_stop"
    ).first()

    if row is None:
        row = SystemSetting(
            setting_key="emergency_stop",
            setting_value=str(payload.enabled).lower()
        )
        db.add(row)
    else:
        row.setting_value = str(payload.enabled).lower()

    db.commit()

    audit(
        db,
        "EMERGENCY_STOP_CHANGED",
        f"Emergency stop set to {payload.enabled}"
    )

    return {"emergency_stop": payload.enabled}


@app.post("/api/v1/recovery-plans/{plan_id}/execute")
def execute_recovery(
    plan_id: int,
    payload: ExecuteInput,
    current_user: User = Depends(get_current_user),
    x_aegis_admin_token: Optional[str] = Header(default=None),
    db: Session = Depends(get_db)
):
    if payload.dry_run and current_user.role not in {
        "Administrator", "Cloud Engineer"
    }:
        raise HTTPException(
            status_code=403,
            detail="Your account role does not permit recovery dry-runs."
        )

    if not payload.dry_run and current_user.role != "Administrator":
        raise HTTPException(
            status_code=403,
            detail="Administrator role required for real recovery."
        )

    plan = db.query(RecoveryPlan).filter(
        RecoveryPlan.id == plan_id
    ).first()

    if not plan:
        raise HTTPException(
            status_code=404,
            detail="Recovery plan not found."
        )

    if payload.dry_run:
        audit(
            db,
            "RECOVERY_DRY_RUN",
            f"Dry-run only: would scale {plan.service_name} to {plan.target_replicas}"
        )

        return {
            "executed": False,
            "dry_run": True,
            "message": "Dry-run complete. No Kubernetes resource was changed."
        }

    if not admin_token_ok(x_aegis_admin_token):
        raise HTTPException(
            status_code=403,
            detail="Valid X-Aegis-Admin-Token required for real recovery."
        )

    if os.getenv("AEGIS_ENABLE_REAL_RECOVERY", "false").lower() != "true":
        raise HTTPException(
            status_code=403,
            detail="Real recovery is disabled. Explicitly enable AEGIS_ENABLE_REAL_RECOVERY to proceed."
        )

    if setting(
        db,
        "emergency_stop",
        os.getenv("AEGIS_EMERGENCY_STOP", "true").lower()
    ).lower() == "true":
        raise HTTPException(
            status_code=423,
            detail="Emergency stop is active; recovery is blocked."
        )

    approval = db.query(Approval).filter(
        Approval.plan_id == plan_id
    ).first()

    if not approval or approval.decision != "Approve":
        raise HTTPException(
            status_code=409,
            detail="An approved recovery decision is required."
        )

    if plan.action != "scale":
        raise HTTPException(
            status_code=400,
            detail="Only bounded Deployment scaling is supported."
        )

    allowed = [
        x.strip()
        for x in os.getenv(
            "AEGIS_ALLOWED_DEPLOYMENTS",
            "api-gateway,orders-service,payments-service"
        ).split(",")
        if x.strip()
    ]

    maximum = int(os.getenv("AEGIS_MAX_REPLICAS", "4"))

    try:
        kube.scale_deployment(
            plan.namespace,
            plan.service_name,
            plan.target_replicas,
            allowed,
            maximum
        )

    except Exception as exc:
        audit(
            db,
            "RECOVERY_FAILED",
            f"Scaling failed for {plan.service_name}: {exc}"
        )

        raise HTTPException(
            status_code=400,
            detail=f"Recovery was not applied: {exc}"
        )

    plan.status = "Executed"
    db.commit()

    audit(
        db,
        "RECOVERY_EXECUTED",
        f"Scaled {plan.service_name} to {plan.target_replicas} replicas"
    )

    return {
        "executed": True,
        "dry_run": False,
        "message": "Deployment scale request accepted by Kubernetes."
    }


@app.get("/api/v1/audit-logs")
def get_audit_logs(db: Session = Depends(get_db)):
    rows = (
        db.query(AuditLog)
        .order_by(AuditLog.id.desc())
        .limit(500)
        .all()
    )

    return [{
        "ts": r.created_at.isoformat() if r.created_at else "",
        "user": "backend",
        "role": "system",
        "action": r.event_type,
        "ref": str(r.id),
        "result": "OK",
        "mode": "BACKEND"
    } for r in rows]


@app.get("/api/v1/dashboard")
def dashboard(db: Session = Depends(get_db)):
    services = db.query(Service).all()

    incidents = (
        db.query(Incident)
        .filter(Incident.status != "resolved")
        .count()
    )

    try:
        workloads = kube.list_workloads("default")
        healthy = sum(
            1 for w in workloads if w["health"] == "Healthy"
        )

        return {
            "total_services": len(services),
            "healthy_services": healthy,
            "active_incidents": incidents,
            "kubernetes_connected": True,
            "workloads": len(workloads),
            "platform_status": "Operational"
        }

    except Exception:
        return {
            "total_services": len(services),
            "healthy_services": 0,
            "active_incidents": incidents,
            "kubernetes_connected": False,
            "workloads": 0,
            "platform_status": "Kubernetes unavailable"
        }


@app.get("/api/v1/model-evaluation")
def model_evaluation():
    # Do not fabricate precision/recall/F1 without labelled data.
    return []


@app.get("/api/v1/prometheus/status")
def prometheus_status():
    return prom.prometheus_status()


@app.get("/api/v1/prometheus/query")
def prometheus_query(query: str = "up"):
    # Read-only Prometheus query endpoint.
    try:
        return {
            "query": query,
            "results": prom.query_prometheus(query)
        }

    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Prometheus query unavailable: {exc}"
        )


@app.get("/api/v1/prometheus/resources")
def prometheus_resources():
    try:
        cpu_query = (
            'rate(container_cpu_usage_seconds_total'
            '{namespace="default",container="app"}[1m])'
        )

        memory_query = (
            'container_memory_working_set_bytes'
            '{namespace="default",container="app"}'
        )

        cpu_results = prom.query_prometheus(cpu_query)
        memory_results = prom.query_prometheus(memory_query)

        return {
            "status": "success",
            "cpu": cpu_results,
            "memory": memory_results
        }

    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Resource metrics unavailable: {exc}"
        )


@app.get("/api/v1/optimization/recommendations")
def optimization_recommendations(namespace: str = "default"):
    """
    Read-only resource optimization recommendations.
    Uses live CPU and memory metrics from all named containers.
    Does not modify Kubernetes resources.
    """
    try:
        workloads = kube.list_workloads(namespace)

        # CPU usage in cores, converted to millicores below.
        cpu_query = (
            'sum by (pod) (rate(container_cpu_usage_seconds_total'
            f'{{namespace="{namespace}",container!=""}}[1m]))'
        )

        # Memory usage in bytes, converted to MiB below.
        memory_query = (
            'sum by (pod) (container_memory_working_set_bytes'
            f'{{namespace="{namespace}",container!=""}})'
        )

        cpu_results = prom.query_prometheus(cpu_query)
        memory_results = prom.query_prometheus(memory_query)

        cpu_by_pod = {
            item["metric"]["pod"]: float(item["value"][1]) * 1000
            for item in cpu_results
            if item.get("metric", {}).get("pod")
        }

        memory_by_pod = {
            item["metric"]["pod"]: float(item["value"][1]) / (1024 * 1024)
            for item in memory_results
            if item.get("metric", {}).get("pod")
        }

        recommendations = []

        for workload in workloads:
            pod_names = [
                pod.get("name")
                for pod in workload.get("pods", [])
                if pod.get("name")
            ]

            cpu_observed = [
                pod for pod in pod_names if pod in cpu_by_pod
            ]

            memory_observed = [
                pod for pod in pod_names if pod in memory_by_pod
            ]

            cpu_usage = sum(
                cpu_by_pod[pod] for pod in cpu_observed
            )

            memory_usage = sum(
                memory_by_pod[pod] for pod in memory_observed
            )

            resources = workload.get("resources", {})

            cpu_request = float(
                resources.get("cpu_request_millicores", 0)
            )

            cpu_limit = float(
                resources.get("cpu_limit_millicores", 0)
            )

            memory_request = float(
                resources.get("memory_request_mib", 0)
            )

            memory_limit = float(
                resources.get("memory_limit_mib", 0)
            )

            # Compare usage only against pods with observed metrics.
            cpu_allocated = cpu_request * len(cpu_observed)
            memory_allocated = memory_request * len(memory_observed)

            cpu_percent = (
                cpu_usage / cpu_allocated * 100
                if cpu_allocated > 0 else None
            )

            memory_percent = (
                memory_usage / memory_allocated * 100
                if memory_allocated > 0 else None
            )

            status = "normal"
            messages = []

            if (
                not pod_names
                or len(cpu_observed) != len(pod_names)
                or len(memory_observed) != len(pod_names)
            ):
                status = "insufficient_data"
                messages.append(
                    "CPU or memory metrics are missing for one or more pods."
                )

            elif cpu_request <= 0 or memory_request <= 0:
                status = "configuration_review"
                messages.append(
                    "CPU or memory requests are not configured. "
                    "Configure resource requests before rightsizing."
                )

            else:
                if cpu_percent is not None and cpu_percent >= 80:
                    status = "high_utilization"
                    messages.append(
                        "CPU usage is at least 80% of configured requests. "
                        "Review workload capacity and scaling."
                    )

                if memory_percent is not None and memory_percent >= 80:
                    status = "high_utilization"
                    messages.append(
                        "Memory usage is at least 80% of configured requests. "
                        "Review memory capacity and possible memory pressure."
                    )

                if status == "normal":
                    messages.append(
                        "Current usage is within configured resource requests. "
                        "Continue monitoring. A single measurement is not "
                        "enough to recommend reducing resources."
                    )

            recommendations.append({
                "workload": workload.get("name"),
                "namespace": namespace,
                "health": workload.get("health"),
                "status": status,
                "replicas": workload.get("ready_replicas", 0),
                "observed_pods": len(cpu_observed),
                "cpu": {
                    "usage_millicores": round(cpu_usage, 2),
                    "request_millicores_per_pod": cpu_request,
                    "limit_millicores_per_pod": cpu_limit,
                    "request_utilization_percent": (
                        round(cpu_percent, 2)
                        if cpu_percent is not None else None
                    )
                },
                "memory": {
                    "usage_mib": round(memory_usage, 2),
                    "request_mib_per_pod": memory_request,
                    "limit_mib_per_pod": memory_limit,
                    "request_utilization_percent": (
                        round(memory_percent, 2)
                        if memory_percent is not None else None
                    )
                },
                "messages": messages,
                "action_taken": False
            })

        return {
            "status": "success",
            "mode": "advisory_only",
            "namespace": namespace,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "summary": {
                "total_workloads": len(recommendations),
                "high_utilization": sum(
                    r["status"] == "high_utilization"
                    for r in recommendations
                ),
                "normal": sum(
                    r["status"] == "normal"
                    for r in recommendations
                ),
                "insufficient_data": sum(
                    r["status"] == "insufficient_data"
                    for r in recommendations
                ),
                "configuration_review": sum(
                    r["status"] == "configuration_review"
                    for r in recommendations
                )
            },
            "recommendations": recommendations
        }

    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Optimization recommendations unavailable: {exc}"
        )
