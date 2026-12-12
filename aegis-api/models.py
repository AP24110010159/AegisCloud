
from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    DateTime,
    ForeignKey,
    Float,
    Boolean
)
from sqlalchemy.sql import func
from database import Base


class Service(Base):
    __tablename__ = "services"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)
    namespace = Column(String(100), default="default")
    status = Column(String(50), default="healthy")
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Incident(Base):
    __tablename__ = "incidents"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    description = Column(Text)
    severity = Column(String(30), default="medium")
    status = Column(String(30), default="open")
    service_id = Column(Integer, ForeignKey("services.id"), nullable=True)
    detected_at = Column(DateTime(timezone=True), server_default=func.now())


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    event_type = Column(String(100), nullable=False)
    message = Column(Text)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class MetricSample(Base):
    __tablename__ = "metric_samples"

    id = Column(Integer, primary_key=True, index=True)
    namespace = Column(String(100), nullable=False)
    workload = Column(String(150), nullable=False)
    pod_name = Column(String(200), nullable=False)
    cpu_millicores = Column(Float, nullable=True)
    memory_mib = Column(Float, nullable=True)
    sampled_at = Column(DateTime(timezone=True), server_default=func.now())


class AnomalyEvent(Base):
    __tablename__ = "anomaly_events"

    id = Column(Integer, primary_key=True, index=True)
    namespace = Column(String(100), nullable=False)
    service_name = Column(String(150), nullable=False)
    metric = Column(String(80), nullable=False)
    observed_value = Column(Float, nullable=False)
    threshold = Column(Float, nullable=False)
    score = Column(Float, nullable=False)
    severity = Column(String(30), nullable=False)
    model_name = Column(String(100), nullable=False)
    explanation = Column(Text)
    detected_at = Column(DateTime(timezone=True), server_default=func.now())


class RecoveryPlan(Base):
    __tablename__ = "recovery_plans"

    id = Column(Integer, primary_key=True, index=True)
    namespace = Column(String(100), nullable=False)
    service_name = Column(String(150), nullable=False)
    action = Column(String(80), nullable=False)
    target_replicas = Column(Integer, nullable=False)
    reason = Column(Text)
    risk_score = Column(Float, default=0.25)
    status = Column(String(40), default="Proposed")
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Approval(Base):
    __tablename__ = "recovery_approvals"

    id = Column(Integer, primary_key=True, index=True)
    plan_id = Column(
        Integer,
        ForeignKey("recovery_plans.id"),
        nullable=False,
        unique=True
    )
    decision = Column(String(30), nullable=False)
    actor = Column(String(100), nullable=False)
    reason = Column(Text)
    decided_at = Column(DateTime(timezone=True), server_default=func.now())


class SystemSetting(Base):
    __tablename__ = "system_settings"

    id = Column(Integer, primary_key=True, index=True)
    setting_key = Column(String(100), unique=True, nullable=False)
    setting_value = Column(String(500), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now()
    )


class ServiceDependency(Base):
    __tablename__ = "service_dependencies"

    id = Column(Integer, primary_key=True, index=True)
    upstream_service = Column(String(150), nullable=False)
    downstream_service = Column(String(150), nullable=False)
    dependency_type = Column(String(50), default="calls")
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(100), unique=True, nullable=False, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(30), nullable=False, default="Viewer")
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
