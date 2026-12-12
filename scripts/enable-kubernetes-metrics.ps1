$ErrorActionPreference = "Stop"
minikube status
minikube addons enable metrics-server
Write-Host "Waiting briefly for metrics-server..."
Start-Sleep -Seconds 20
kubectl top nodes
kubectl top pods -A
