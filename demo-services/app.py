import os
import time
from fastapi import FastAPI, Query
from prometheus_client import Counter, Histogram, generate_latest, CONTENT_TYPE_LATEST
from starlette.responses import Response

SERVICE_NAME = os.getenv("SERVICE_NAME", "demo-service")
app = FastAPI(title=f"AegisCloud {SERVICE_NAME}")
REQUESTS = Counter("aegis_http_requests_total", "HTTP requests", ["service", "path"])
LATENCY = Histogram("aegis_http_request_duration_seconds", "Request duration", ["service", "path"])

@app.middleware("http")
async def metrics_middleware(request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    LATENCY.labels(SERVICE_NAME, request.url.path).observe(time.perf_counter() - start)
    REQUESTS.labels(SERVICE_NAME, request.url.path).inc()
    return response

@app.get("/")
def home():
    return {"service": SERVICE_NAME, "status": "running"}

@app.get("/health")
def health():
    return {"service": SERVICE_NAME, "status": "healthy"}

@app.get("/work")
def controlled_work(iterations: int = Query(default=100000, ge=1, le=3000000)):
    # Bounded CPU workload for a controlled resilience/metrics demonstration.
    value = 0
    for i in range(iterations):
        value = (value + i * 31) % 1000003
    return {"service": SERVICE_NAME, "iterations": iterations, "result": value}

@app.get("/metrics")
def metrics():
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)
