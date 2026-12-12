$ErrorActionPreference = "Stop"
Write-Host "Building the demo image inside Minikube..."
minikube image build -t aegiscloud-demo:local .\demo-services
Write-Host "Applying the three demo microservices..."
kubectl apply -f .\k8s\demo-apps.yaml
kubectl rollout status deployment/api-gateway --timeout=120s
kubectl rollout status deployment/orders-service --timeout=120s
kubectl rollout status deployment/payments-service --timeout=120s
kubectl get deployments,pods,services
