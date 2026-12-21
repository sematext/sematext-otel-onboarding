# PHP Laravel - Auto-Instrumentation (Kubernetes)

This example demonstrates automatic OpenTelemetry instrumentation for a PHP Laravel application deployed to Kubernetes.

## Telemetry Data

| Type | Supported | Notes |
|--------|-----------|-------|
| **Traces** | ✅ | Automatic HTTP and Laravel instrumentation |
| **Metrics** | ❌ | The metrics exporter is configured, but `opentelemetry-auto-laravel` 1.x records no metrics. Add your own meters via `Globals::meterProvider()` or see [manual instrumentation](../../manual-instrumentation/laravel/) |
| **Logs** | ✅ | Laravel `Log::` calls exported as OTLP log records by the auto-laravel LogWatcher, with trace correlation |

## Prerequisites

- Kubernetes cluster (1.19+)
- `kubectl` configured to access your cluster
- Docker installed locally
- Minikube (for local testing)
- Sematext Cloud account with Apps created

## Quick Start with Minikube

### 1. Start Minikube

```bash
minikube start
```

### 2. Deploy Sematext Agent (if not already deployed)

```bash
helm repo add sematext https://helm.sematext.com
helm repo update

helm install sematext-agent sematext/sematext-agent \
  --namespace sematext \
  --create-namespace \
  --set infraToken=your-infra-token \
  --set region=US \
  --set otel.enabled=true \
  --set otel.traces.enabled=true \
  --set otel.logs.enabled=true \
  --set otel.services.all-services=my-otel-group \
  --set otel.token-groups.my-otel-group.monitoring-token=your-monitoring-token \
  --set otel.token-groups.my-otel-group.traces-token=your-traces-token \
  --set otel.token-groups.my-otel-group.logs-token=your-logs-token
```

**Note**: Use `region=US` for Sematext Cloud US or `region=EU` for Sematext Cloud EU.

### 3. Build Docker Image

```bash
docker build -t php-laravel-k8s-auto:latest .
```

### 4. Load Image into Minikube

```bash
minikube image load php-laravel-k8s-auto:latest
```

This makes your local Docker image available to Minikube.

### 5. Create the Laravel App Key Secret

The Deployment reads `APP_KEY` from a Secret. Generate your own key:

```bash
kubectl create secret generic php-laravel-k8s-auto \
  --from-literal=app-key="base64:$(openssl rand -base64 32)"
```

### 6. Deploy Application

```bash
kubectl apply -f deployment.yaml
```

### 7. Verify Deployment

```bash
# Check pod status
kubectl get pods -l app=php-laravel-k8s-auto

# Check logs
kubectl logs -l app=php-laravel-k8s-auto -f
```

### 8. Test the Application

```bash
# Port-forward to access locally
kubectl port-forward svc/php-laravel-k8s-auto 8080:80

# Generate traffic
curl http://localhost:8080/
curl http://localhost:8080/users/123
curl http://localhost:8080/slow
curl http://localhost:8080/error
```

### 9. View in Sematext Cloud

1. **Traces**: Open your Sematext Tracing App to see distributed traces
2. **Logs**: Open your Sematext Logs App to see the `Log::` messages from `DemoController`, correlated with traces

## Kubernetes Configuration

### Deployment Manifest

The `deployment.yaml` includes:

**Deployment:**
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: php-laravel-k8s-auto
spec:
  replicas: 1
  template:
    spec:
      containers:
      - name: php-laravel-k8s-auto
        image: php-laravel-k8s-auto:latest
        env:
        - name: OTEL_PHP_AUTOLOAD_ENABLED
          value: "true"
        - name: OTEL_SERVICE_NAME
          value: "php-laravel-k8s-auto"
        - name: OTEL_TRACES_EXPORTER
          value: "otlp"
        - name: OTEL_METRICS_EXPORTER
          value: "otlp"
        - name: OTEL_LOGS_EXPORTER
          value: "otlp"
        - name: OTEL_EXPORTER_OTLP_TRACES_ENDPOINT
          value: "http://sematext-agent.sematext.svc.cluster.local:4338/v1/traces"
        - name: OTEL_EXPORTER_OTLP_METRICS_ENDPOINT
          value: "http://sematext-agent.sematext.svc.cluster.local:4318/v1/metrics"
        - name: OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE
          value: "delta"
        - name: OTEL_EXPORTER_OTLP_LOGS_ENDPOINT
          value: "http://sematext-agent.sematext.svc.cluster.local:4328/v1/logs"
        - name: APP_KEY
          valueFrom:
            secretKeyRef:
              name: php-laravel-k8s-auto
              key: app-key
```

**Service:**
```yaml
apiVersion: v1
kind: Service
metadata:
  name: php-laravel-k8s-auto
spec:
  type: ClusterIP
  ports:
  - port: 80
    targetPort: 8080
```

### Key Configuration Points

**1. Service Name**
Must match Sematext Agent configuration:
```yaml
env:
- name: OTEL_PHP_AUTOLOAD_ENABLED
  value: "true"
- name: OTEL_SERVICE_NAME
  value: "php-laravel-k8s-auto"
```

`OTEL_PHP_AUTOLOAD_ENABLED=true` is required for the PHP SDK to auto-bootstrap.

**2. Agent Endpoints**
Uses Kubernetes DNS for traces, metrics and logs:
```yaml
- name: OTEL_EXPORTER_OTLP_TRACES_ENDPOINT
  value: "http://sematext-agent.sematext.svc.cluster.local:4338/v1/traces"
- name: OTEL_EXPORTER_OTLP_METRICS_ENDPOINT
  value: "http://sematext-agent.sematext.svc.cluster.local:4318/v1/metrics"
- name: OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE
  value: "delta"
- name: OTEL_EXPORTER_OTLP_LOGS_ENDPOINT
  value: "http://sematext-agent.sematext.svc.cluster.local:4328/v1/logs"
```

Format: `http://<service-name>.<namespace>.svc.cluster.local:<port>/v1/<signal>`. The Helm release `sematext-agent` in namespace `sematext` creates the Service `sematext-agent`. Per-signal endpoints are used as-is, so they include the `/v1/<signal>` path.
- Traces port: 4338 (HTTP)
- Metrics port: 4318 (HTTP)
- Logs port: 4328 (HTTP)

**3. Health Checks**
```yaml
livenessProbe:
  httpGet:
    path: /health
    port: 8080
readinessProbe:
  httpGet:
    path: /ready
    port: 8080
```

**4. Resource Limits**
```yaml
resources:
  requests:
    memory: "128Mi"
    cpu: "100m"
  limits:
    memory: "512Mi"
    cpu: "500m"
```

**5. Security Context**
```yaml
securityContext:
  runAsNonRoot: true
  runAsUser: 1000
  capabilities:
    drop:
      - ALL
```

## Kubernetes Metadata

Inject Kubernetes metadata as OpenTelemetry resource attributes:

```yaml
env:
# Capture Kubernetes metadata
- name: K8S_NAMESPACE
  valueFrom:
    fieldRef:
      fieldPath: metadata.namespace
- name: K8S_POD_NAME
  valueFrom:
    fieldRef:
      fieldPath: metadata.name

# Add to OpenTelemetry resource attributes
- name: OTEL_RESOURCE_ATTRIBUTES
  value: "service.version=1.0.0,service.namespace=$(K8S_NAMESPACE),k8s.pod.name=$(K8S_POD_NAME)"
```

This sets the service version and adds namespace and pod information to all telemetry data. The `service.namespace` attribute groups services logically, while `k8s.pod.name` provides the Kubernetes pod identity.

## Common Tasks

### View Logs

```bash
kubectl logs -l app=php-laravel-k8s-auto -f
```

### Scale Deployment

```bash
kubectl scale deployment php-laravel-k8s-auto --replicas=3
```

### Update Application

```bash
# Build new image
docker build -t php-laravel-k8s-auto:latest .

# Load into Minikube
minikube image load php-laravel-k8s-auto:latest

# Restart deployment to use new image
kubectl rollout restart deployment/php-laravel-k8s-auto
```

### Delete Deployment

```bash
kubectl delete -f deployment.yaml
kubectl delete secret php-laravel-k8s-auto
```

## Troubleshooting

### Pods Not Starting

1. **Check pod status**:
   ```bash
   kubectl describe pod -l app=php-laravel-k8s-auto
   ```

2. **Check events**:
   ```bash
   kubectl get events --sort-by='.lastTimestamp'
   ```
   `CreateContainerConfigError` with `secret "php-laravel-k8s-auto" not found` means step 5 was skipped.

3. **Check image availability in Minikube**:
   ```bash
   minikube image ls | grep php-laravel-k8s-auto
   ```

### No Data in Sematext

1. **Verify agent is running**:
   ```bash
   kubectl get pods -n sematext
   ```

2. **Check service name matches**:
   ```bash
   kubectl exec -it <pod-name> -- env | grep OTEL_SERVICE_NAME
   ```

3. **Test connectivity to agent**:
   ```bash
   kubectl exec -it <pod-name> -- curl -s http://sematext-agent.sematext.svc.cluster.local:4338
   ```

4. **Check agent configuration**:
   ```bash
   kubectl get configmap -n sematext sematext-agent -o yaml | grep -A20 "otel:"
   ```

### DNS Resolution Issues

```bash
# Test DNS resolution
kubectl run -it --rm debug --image=busybox:1.37 --restart=Never -- \
  nslookup sematext-agent.sematext.svc.cluster.local
```

Expected output should show the agent service IP.

### Image Not Found

If the pod shows `ImagePullBackOff`:

```bash
# Verify image was loaded
minikube image ls | grep php-laravel-k8s-auto

# Reload if necessary
minikube image load php-laravel-k8s-auto:latest
```

## Next Steps

- **Add Ingress**: Expose application externally
- **Set up HPA**: Auto-scale based on metrics
- **Add monitoring**: Create Sematext dashboards
- **Implement CI/CD**: Automate deployments

## Resources

- [Kubernetes Documentation](https://kubernetes.io/docs/)
- [Minikube Documentation](https://minikube.sigs.k8s.io/docs/)
- [Sematext Agent Helm Chart](https://github.com/sematext/helm-charts)
- [Sematext Agent Documentation](https://sematext.com/docs/agents/sematext-agent/opentelemetry/)
- [OpenTelemetry PHP](https://opentelemetry.io/docs/languages/php/)
