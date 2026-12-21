# Node.js Express - Auto-Instrumentation (Kubernetes)

This example demonstrates automatic OpenTelemetry instrumentation for a Node.js Express application deployed to Kubernetes.

## Telemetry Data

| Type | Supported | Notes |
|--------|-----------|-------|
| **Traces** | ✅ | Automatic HTTP and Express instrumentation |
| **Metrics** | ✅ | Automatic HTTP metrics |
| **Logs** | ✅ | pino log records via `@opentelemetry/instrumentation-pino`, correlated with traces |

## Prerequisites

- Kubernetes cluster (1.19+)
- `kubectl` configured to access your cluster
- Sematext Agent deployed to Kubernetes (via Helm)
- Sematext Cloud account with Apps created

## Quick Start

### 1. Deploy Sematext Agent (if not already deployed)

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
  --set otel.token-groups.my-otel-group.logs-token=your-logs-token \
  --set otel.token-groups.my-otel-group.traces-token=your-traces-token
```

**Note**: Use `region=US` for Sematext Cloud US or `region=EU` for Sematext Cloud EU.

### 2. Build Docker Image Locally

```bash
docker build -t nodejs-express-auto:latest .
```

The deployment.yaml is already configured to use `nodejs-express-auto:latest` with `imagePullPolicy: IfNotPresent`, which will use your local image.

### 3. Deploy Application

```bash
kubectl apply -f deployment.yaml
```

### 4. Verify Deployment

```bash
# Check pod status
kubectl get pods -l app=nodejs-express-auto

# Check logs
kubectl logs -l app=nodejs-express-auto -f
```

### 5. Test the Application

```bash
# Port-forward to access locally
kubectl port-forward svc/nodejs-express-auto 8080:80

# Generate traffic
curl http://localhost:8080/
curl http://localhost:8080/users/123
curl http://localhost:8080/slow
curl http://localhost:8080/error
```

### 6. View in Sematext Cloud

Open your Sematext Tracing, Monitoring and Logs Apps to see telemetry data. Logs are the application's pino log records (plain `console.log` output is not sent).

## Kubernetes Configuration

### Deployment Manifest

The `deployment.yaml` includes:

**Deployment:**
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: nodejs-express-auto
spec:
  replicas: 1
  template:
    spec:
      containers:
      - name: nodejs-express-auto
        image: nodejs-express-auto:latest
        env:
        - name: OTEL_SERVICE_NAME
          value: "nodejs-express-auto"
        - name: OTEL_RESOURCE_ATTRIBUTES
          value: "service.version=1.0.0,k8s.namespace.name=$(K8S_NAMESPACE),k8s.pod.name=$(K8S_POD_NAME)"
        - name: OTEL_EXPORTER_OTLP_TRACES_ENDPOINT
          value: "http://sematext-agent.sematext.svc.cluster.local:4338/v1/traces"
        - name: OTEL_EXPORTER_OTLP_METRICS_ENDPOINT
          value: "http://sematext-agent.sematext.svc.cluster.local:4318/v1/metrics"
        - name: OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE
          value: "delta"
        - name: OTEL_EXPORTER_OTLP_LOGS_ENDPOINT
          value: "http://sematext-agent.sematext.svc.cluster.local:4328/v1/logs"
        - name: OTEL_EXPORTER_OTLP_PROTOCOL
          value: "http/protobuf"
```

**Service:**
```yaml
apiVersion: v1
kind: Service
metadata:
  name: nodejs-express-auto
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
- name: OTEL_SERVICE_NAME
  value: "nodejs-express-auto"
```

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

Format: `http://<service-name>.<namespace>.svc.cluster.local:<port>/v1/<signal>`. The Helm release `sematext-agent` in namespace `sematext` creates the Service `sematext-agent`. Per-signal endpoints are used as is, so keep the `/v1/<signal>` path.
- Traces port: 4338 (OTLP/HTTP protobuf)
- Metrics port: 4318 (OTLP/HTTP protobuf)
- Logs port: 4328 (OTLP/HTTP protobuf)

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
  value: "service.version=1.0.0,k8s.namespace.name=$(K8S_NAMESPACE),k8s.pod.name=$(K8S_POD_NAME)"
```

This adds the service version plus namespace and pod information to all telemetry data. `k8s.namespace.name` and `k8s.pod.name` are the semantic-convention attributes for the Kubernetes namespace and pod identity. The SDK reads `OTEL_RESOURCE_ATTRIBUTES` and `OTEL_SERVICE_NAME` itself; they override the fallback values in `otel-config.js`.

## Common Tasks

### View Logs

```bash
kubectl logs -l app=nodejs-express-auto -f
```

### Scale Deployment

```bash
kubectl scale deployment nodejs-express-auto --replicas=3
```

### Update Application

```bash
# Build new image
docker build -t nodejs-express-auto:latest .

# Restart deployment to use new image
kubectl rollout restart deployment/nodejs-express-auto
```

### Delete Deployment

```bash
kubectl delete -f deployment.yaml
```

## Troubleshooting

### Pods Not Starting

1. **Check pod status**:
   ```bash
   kubectl describe pod -l app=nodejs-express-auto
   ```

2. **Check events**:
   ```bash
   kubectl get events --sort-by='.lastTimestamp'
   ```

3. **Check image pull**:
   ```bash
   kubectl get pods -l app=nodejs-express-auto -o jsonpath='{.items[*].status.containerStatuses[*].state}'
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
   kubectl exec -it <pod-name> -- wget -S -O- http://sematext-agent.sematext.svc.cluster.local:4338/v1/traces
   ```

4. **Check agent configuration**:
   ```bash
   kubectl get configmap -n sematext sematext-agent -o yaml | grep -A20 "otel:"
   ```

### DNS Resolution Issues

```bash
# Test DNS resolution
kubectl run -it --rm debug --image=busybox --restart=Never -- \
  nslookup sematext-agent.sematext.svc.cluster.local
```

Expected output should show the agent service IP.

### Network Policies Blocking Traffic

If using NetworkPolicies, ensure traffic to sematext namespace is allowed:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-sematext-agent
spec:
  podSelector:
    matchLabels:
      app: nodejs-express-auto
  egress:
  - to:
    - namespaceSelector:
        matchLabels:
          name: sematext
    ports:
    - protocol: TCP
      port: 4338
    - protocol: TCP
      port: 4318
    - protocol: TCP
      port: 4328
```

## Production Best Practices

### 1. Use ConfigMaps for Configuration

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: otel-config
data:
  OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: "http://sematext-agent.sematext.svc.cluster.local:4338/v1/traces"
  OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: "http://sematext-agent.sematext.svc.cluster.local:4318/v1/metrics"
  OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE: "delta"
  OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: "http://sematext-agent.sematext.svc.cluster.local:4328/v1/logs"
---
# In Deployment
envFrom:
- configMapRef:
    name: otel-config
```

### 2. Set Resource Quotas

```yaml
resources:
  requests:
    memory: "128Mi"  # Guaranteed
    cpu: "100m"
  limits:
    memory: "512Mi"  # Maximum
    cpu: "500m"
```

### 3. Implement Probes

Always include both liveness and readiness probes.

### 4. Use HorizontalPodAutoscaler

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: nodejs-express-auto
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: nodejs-express-auto
  minReplicas: 2
  maxReplicas: 10
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70
```

### 5. Use PodDisruptionBudget

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: nodejs-express-auto
spec:
  minAvailable: 1
  selector:
    matchLabels:
      app: nodejs-express-auto
```

## Multi-Environment Setup

Use namespaces for different environments:

```bash
# Production
kubectl apply -f deployment.yaml -n production

# Staging
kubectl apply -f deployment.yaml -n staging
```

Update agent configuration with environment-specific token groups.

## Next Steps

- **Add Ingress**: Expose application externally
- **Set up HPA**: Auto-scale based on metrics
- **Add monitoring**: Create Sematext dashboards
- **Implement CI/CD**: Automate deployments

## Resources

- [Kubernetes Documentation](https://kubernetes.io/docs/)
- [Sematext Agent Helm Chart](https://github.com/sematext/helm-charts)
- [Sematext Agent Documentation](https://sematext.com/docs/agents/sematext-agent/opentelemetry/)
- [OpenTelemetry Node.js](https://opentelemetry.io/docs/languages/js/)
