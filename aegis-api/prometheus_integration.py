"""Optional read-only Prometheus HTTP API client."""
import json
import os
from urllib.parse import urlencode
from urllib.request import urlopen
from urllib.error import URLError, HTTPError


def prometheus_status():
    base = os.getenv("PROMETHEUS_URL", "").rstrip("/")
    if not base:
        return {"configured": False, "reachable": False, "url": None, "message": "PROMETHEUS_URL is not configured."}
    try:
        with urlopen(base + "/-/ready", timeout=3) as response:
            return {"configured": True, "reachable": response.status == 200, "url": base, "message": "Prometheus is ready."}
    except Exception as exc:
        return {"configured": True, "reachable": False, "url": base, "message": str(exc)}


def query_prometheus(query: str):
    base = os.getenv("PROMETHEUS_URL", "").rstrip("/")
    if not base:
        raise RuntimeError("PROMETHEUS_URL is not configured.")
    url = base + "/api/v1/query?" + urlencode({"query": query})
    with urlopen(url, timeout=5) as response:
        data = json.loads(response.read().decode("utf-8"))
    if data.get("status") != "success":
        raise RuntimeError("Prometheus query did not succeed.")
    return data.get("data", {}).get("result", [])
