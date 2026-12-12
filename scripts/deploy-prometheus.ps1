$ErrorActionPreference = "Stop"
kubectl apply -f .\monitoring\prometheus.yaml
kubectl rollout status deployment/aegis-prometheus --timeout=180s
Write-Host "Open a SECOND PowerShell terminal and run:"
Write-Host "kubectl port-forward service/aegis-prometheus 9090:9090"
Write-Host "Then add PROMETHEUS_URL=http://localhost:9090 to aegis-api\.env and restart FastAPI."
