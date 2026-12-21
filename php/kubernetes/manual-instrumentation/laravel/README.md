# PHP Laravel - Manual Instrumentation (Kubernetes)

This example demonstrates manual OpenTelemetry instrumentation for a PHP Laravel application deployed to Kubernetes with full control over traces, metrics, and logs.

## Telemetry Data

| Type | Supported | Notes |
|--------|-----------|-------|
| **Traces** | ✅ | Manual span creation with custom attributes |
| **Metrics** | ✅ | Custom metrics (counters, histograms, gauges) |
| **Logs** | ✅ | OTLP log records emitted through the SDK LoggerProvider, with trace correlation |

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
docker build -t php-laravel-k8s-manual:latest .
```

### 4. Load Image into Minikube

```bash
minikube image load php-laravel-k8s-manual:latest
```

### 5. Create the Laravel App Key Secret

The Deployment reads `APP_KEY` from a Secret. Generate your own key:

```bash
kubectl create secret generic php-laravel-k8s-manual \
  --from-literal=app-key="base64:$(openssl rand -base64 32)"
```

### 6. Deploy Application

```bash
kubectl apply -f deployment.yaml
```

### 7. Verify Deployment

```bash
# Check pod status
kubectl get pods -l app=php-laravel-k8s-manual

# Check logs
kubectl logs -l app=php-laravel-k8s-manual -f
```

### 8. Test the Application

```bash
# Port-forward to access locally
kubectl port-forward svc/php-laravel-k8s-manual 8080:80

# Generate traffic
curl http://localhost:8080/
curl http://localhost:8080/users/123
curl http://localhost:8080/slow
curl http://localhost:8080/error
```

### 9. View in Sematext Cloud

1. **Traces**: Open your Sematext Tracing App - see custom spans with nested operations
2. **Metrics**: Open your Sematext Monitoring App - view custom metrics
3. **Logs**: Open your Sematext Logs App - see correlated logs with trace IDs

## Kubernetes Configuration

### Deployment Manifest

The `deployment.yaml` includes all three OTLP endpoints, plus the service version and Kubernetes metadata as resource attributes:

```yaml
env:
- name: OTEL_RESOURCE_ATTRIBUTES
  value: "service.version=1.0.0,service.namespace=$(K8S_NAMESPACE),k8s.pod.name=$(K8S_POD_NAME)"
- name: OTEL_EXPORTER_OTLP_TRACES_ENDPOINT
  value: "http://sematext-agent.sematext.svc.cluster.local:4338/v1/traces"
- name: OTEL_EXPORTER_OTLP_METRICS_ENDPOINT
  value: "http://sematext-agent.sematext.svc.cluster.local:4318/v1/metrics"
- name: OTEL_EXPORTER_OTLP_LOGS_ENDPOINT
  value: "http://sematext-agent.sematext.svc.cluster.local:4328/v1/logs"
```

The Helm release `sematext-agent` in namespace `sematext` creates the Service `sematext-agent`. `OtelConfig.php` uses each per-signal endpoint as-is, so it includes the `/v1/<signal>` path.

**Metric temporality**: Sematext stores sums as reported, so `OtelConfig.php` passes `TemporalityPreference::delta()` to the `MetricExporter` and counters and histograms are sent as deltas. A directly constructed `MetricExporter` does not read `OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE`, so that variable has no effect here.

### Key Differences from Auto-Instrumentation

- No `ext-opentelemetry` extension and no `opentelemetry-auto-laravel`: only the manual spans are created
- `OtelConfig.php` configures TracerProvider, MeterProvider, and LoggerProvider; the resource comes from `OTEL_SERVICE_NAME` and `OTEL_RESOURCE_ATTRIBUTES`, with the values in the code as fallbacks only
- `DemoController::emitLog()` emits OTel log records through the LoggerProvider

## Common Tasks

### View Logs

```bash
kubectl logs -l app=php-laravel-k8s-manual -f
```

### Scale Deployment

```bash
kubectl scale deployment php-laravel-k8s-manual --replicas=3
```

### Update Application

```bash
# Build new image
docker build -t php-laravel-k8s-manual:latest .

# Load into Minikube
minikube image load php-laravel-k8s-manual:latest

# Restart deployment to use new image
kubectl rollout restart deployment/php-laravel-k8s-manual
```

### Delete Deployment

```bash
kubectl delete -f deployment.yaml
kubectl delete secret php-laravel-k8s-manual
```

## Troubleshooting

### Pods Not Starting

1. **Check pod status**:
   ```bash
   kubectl describe pod -l app=php-laravel-k8s-manual
   ```

2. **Check events**:
   ```bash
   kubectl get events --sort-by='.lastTimestamp'
   ```
   `CreateContainerConfigError` with `secret "php-laravel-k8s-manual" not found` means step 5 was skipped.

3. **Check image availability in Minikube**:
   ```bash
   minikube image ls | grep php-laravel-k8s-manual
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

### DNS Resolution Issues

```bash
kubectl run -it --rm debug --image=busybox:1.37 --restart=Never -- \
  nslookup sematext-agent.sematext.svc.cluster.local
```

## Next Steps

- **Add Ingress**: Expose application externally
- **Set up HPA**: Auto-scale based on metrics
- **Compare with auto**: See [Auto-Instrumentation K8s example](../../auto-instrumentation/laravel/)

## Resources

- [Kubernetes Documentation](https://kubernetes.io/docs/)
- [Minikube Documentation](https://minikube.sigs.k8s.io/docs/)
- [Sematext Agent Helm Chart](https://github.com/sematext/helm-charts)
- [Sematext Agent Documentation](https://sematext.com/docs/agents/sematext-agent/opentelemetry/)
- [OpenTelemetry PHP](https://opentelemetry.io/docs/languages/php/)
