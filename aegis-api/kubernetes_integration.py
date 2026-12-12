
"""Read-only Kubernetes integration plus a narrowly scoped Deployment scaler."""
import os
from functools import lru_cache

try:
    from kubernetes import client, config
    from kubernetes.client.rest import ApiException
except Exception:
    client = config = ApiException = None


def _load_config():
    if client is None:
        raise RuntimeError(
            "Kubernetes Python client is not installed. Run: pip install kubernetes"
        )

    if os.getenv("KUBERNETES_SERVICE_HOST"):
        config.load_incluster_config()
    else:
        config.load_kube_config()


@lru_cache(maxsize=1)
def _apis():
    _load_config()
    return client.CoreV1Api(), client.AppsV1Api(), client.CustomObjectsApi()


def reset_clients():
    _apis.cache_clear()


def cluster_status():
    try:
        core, _, _ = _apis()
        nodes = core.list_node().items

        return {
            "connected": True,
            "node_count": len(nodes),
            "nodes": [{
                "name": n.metadata.name,
                "ready": any(
                    c.type == "Ready" and c.status == "True"
                    for c in (n.status.conditions or [])
                ),
                "version": (
                    n.status.node_info.kubelet_version
                    if n.status.node_info else None
                )
            } for n in nodes],
            "message": "Connected to Kubernetes API"
        }

    except Exception as exc:
        return {
            "connected": False,
            "node_count": 0,
            "nodes": [],
            "message": str(exc)
        }


def list_workloads(namespace="default"):
    core, apps, _ = _apis()

    deployments = apps.list_namespaced_deployment(
        namespace=namespace
    ).items

    pods = core.list_namespaced_pod(namespace=namespace).items
    result = []

    for dep in deployments:
        selector = dep.spec.selector.match_labels or {}

        matching = [
            p for p in pods
            if all(
                (p.metadata.labels or {}).get(k) == v
                for k, v in selector.items()
            )
        ]

        ready_pods = sum(
            1 for p in matching
            if p.status
            and p.status.phase == "Running"
            and all(
                c.ready for c in (p.status.container_statuses or [])
            )
        )

        desired = dep.spec.replicas or 0

        # Read configured CPU and memory requests and limits.
        containers = dep.spec.template.spec.containers or []

        cpu_request = 0.0
        cpu_limit = 0.0
        memory_request = 0.0
        memory_limit = 0.0

        for container in containers:
            resources = container.resources

            requests = (
                resources.requests or {}
                if resources else {}
            )

            limits = (
                resources.limits or {}
                if resources else {}
            )

            if "cpu" in requests:
                cpu_request += _cpu_millicores(requests["cpu"])

            if "cpu" in limits:
                cpu_limit += _cpu_millicores(limits["cpu"])

            if "memory" in requests:
                memory_request += _memory_mib(requests["memory"])

            if "memory" in limits:
                memory_limit += _memory_mib(limits["memory"])

        result.append({
            "name": dep.metadata.name,
            "namespace": namespace,
            "desired_replicas": desired,
            "ready_replicas": dep.status.ready_replicas or 0,
            "available_replicas": dep.status.available_replicas or 0,
            "pod_count": len(matching),
            "ready_pods": ready_pods,

            "health": (
                "Healthy"
                if ready_pods >= desired and desired > 0
                else (
                    "Degraded"
                    if ready_pods > 0
                    else "Critical"
                )
            ),

            # New: configured resource allocation information.
            # Values represent one replica's container template.
            "resources": {
                "cpu_request_millicores": round(cpu_request, 2),
                "cpu_limit_millicores": round(cpu_limit, 2),
                "memory_request_mib": round(memory_request, 2),
                "memory_limit_mib": round(memory_limit, 2)
            },

            "pods": [{
                "name": p.metadata.name,
                "phase": p.status.phase if p.status else "Unknown",

                "ready": bool(
                    p.status
                    and p.status.phase == "Running"
                    and all(
                        c.ready
                        for c in (p.status.container_statuses or [])
                    )
                ),

                "restarts": sum(
                    c.restart_count
                    for c in (p.status.container_statuses or [])
                ),

                "node": p.spec.node_name
            } for p in matching]
        })

    return result


def _cpu_millicores(value):
    value = str(value)

    if value.endswith("n"):
        return float(value[:-1]) / 1_000_000

    if value.endswith("u"):
        return float(value[:-1]) / 1_000

    if value.endswith("m"):
        return float(value[:-1])

    return float(value) * 1000


def _memory_mib(value):
    value = str(value)

    units = {
        "Ki": 1 / 1024,
        "Mi": 1,
        "Gi": 1024,
        "Ti": 1024 * 1024,
        "K": 1 / 1024,
        "M": 1,
        "G": 1024
    }

    for suffix, factor in units.items():
        if value.endswith(suffix):
            return float(value[:-len(suffix)]) * factor

    return float(value) / (1024 * 1024)


def pod_metrics(namespace="default"):
    _, _, custom = _apis()

    data = custom.list_namespaced_custom_object(
        group="metrics.k8s.io",
        version="v1beta1",
        namespace=namespace,
        plural="pods"
    )

    workloads = list_workloads(namespace)
    pod_to_workload = {}

    for workload in workloads:
        for pod in workload["pods"]:
            pod_to_workload[pod["name"]] = workload["name"]

    rows = []

    for item in data.get("items", []):
        pod_name = item.get("metadata", {}).get("name", "")
        containers = item.get("containers", [])

        cpu = sum(
            _cpu_millicores(c.get("usage", {}).get("cpu", "0"))
            for c in containers
        )

        memory = sum(
            _memory_mib(c.get("usage", {}).get("memory", "0"))
            for c in containers
        )

        rows.append({
            "pod_name": pod_name,
            "workload": pod_to_workload.get(pod_name, "unmapped"),
            "namespace": namespace,
            "cpu_millicores": round(cpu, 2),
            "memory_mib": round(memory, 2)
        })

    return rows


def scale_deployment(
    namespace,
    name,
    replicas,
    allowed_names,
    max_replicas
):
    if name not in allowed_names:
        raise PermissionError(
            f"Deployment '{name}' is not in the recovery allowlist."
        )

    allowed_namespaces = [
        x.strip()
        for x in os.getenv(
            "AEGIS_ALLOWED_NAMESPACES", "default"
        ).split(",")
        if x.strip()
    ]

    if namespace not in allowed_namespaces:
        raise PermissionError(
            f"Namespace '{namespace}' is not in the recovery allowlist."
        )

    if replicas < 1 or replicas > max_replicas:
        raise ValueError(
            f"Replica target must be between 1 and {max_replicas}."
        )

    _, apps, _ = _apis()

    return apps.patch_namespaced_deployment_scale(
        name=name,
        namespace=namespace,
        body={"spec": {"replicas": replicas}}
    )
