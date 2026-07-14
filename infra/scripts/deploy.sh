#!/bin/bash
set -e

echo "Deploying AI Employee Platform..."

# Build and push images
echo "Building Docker images..."
docker-compose build

# Push to registry (configure as needed)
# docker-compose push

# Apply Kubernetes manifests
echo "Applying Kubernetes manifests..."
kubectl apply -f infra/kubernetes/namespace.yaml
kubectl apply -f infra/kubernetes/secrets.yaml
kubectl apply -f infra/kubernetes/configmap.yaml

# Deploy infrastructure
kubectl apply -f infra/kubernetes/postgres-deployment.yaml
kubectl apply -f infra/kubernetes/redis-deployment.yaml
kubectl apply -f infra/kubernetes/rabbitmq-deployment.yaml
kubectl apply -f infra/kubernetes/qdrant-deployment.yaml
kubectl apply -f infra/kubernetes/minio-deployment.yaml

# Wait for infrastructure
echo "Waiting for infrastructure..."
kubectl wait --for=condition=ready pod -l app=postgres -n ai-employee --timeout=120s
kubectl wait --for=condition=ready pod -l app=redis -n ai-employee --timeout=60s

# Deploy services
echo "Deploying services..."
kubectl apply -f infra/kubernetes/api-gateway-deployment.yaml
kubectl apply -f infra/kubernetes/auth-service-deployment.yaml
kubectl apply -f infra/kubernetes/user-service-deployment.yaml
kubectl apply -f infra/kubernetes/tenant-service-deployment.yaml
kubectl apply -f infra/kubernetes/ai-agent-service-deployment.yaml
kubectl apply -f infra/kubernetes/whatsapp-service-deployment.yaml
kubectl apply -f infra/kubernetes/voice-service-deployment.yaml
kubectl apply -f infra/kubernetes/chat-service-deployment.yaml
kubectl apply -f infra/kubernetes/calendar-service-deployment.yaml
kubectl apply -f infra/kubernetes/crm-service-deployment.yaml
kubectl apply -f infra/kubernetes/knowledge-service-deployment.yaml
kubectl apply -f infra/kubernetes/notification-service-deployment.yaml
kubectl apply -f infra/kubernetes/analytics-service-deployment.yaml
kubectl apply -f infra/kubernetes/payment-service-deployment.yaml
kubectl apply -f infra/kubernetes/frontend-deployment.yaml

# Apply ingress
kubectl apply -f infra/kubernetes/ingress.yaml
kubectl apply -f infra/kubernetes/hpa.yaml

echo "Deployment complete!"
