# Node.js Express - Auto-Instrumentation (Baremetal)

This example demonstrates automatic OpenTelemetry instrumentation for a Node.js Express application running on a local machine (baremetal).

## Telemetry Data

| Type | Supported | Notes |
|--------|-----------|-------|
| **Traces** | ✅ | Automatic HTTP and Express instrumentation |
| **Metrics** | ✅ | Automatic HTTP metrics |
| **Logs** | ✅ | pino log records via `@opentelemetry/instrumentation-pino`, correlated with traces |

## Prerequisites

- Node.js 22.15+ installed (required by the current OpenTelemetry JS packages; Node.js 26 LTS recommended)
- npm or yarn
- Sematext Agent running on localhost
- Sematext Apps created (Tracing, Monitoring, Logs)

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

Set environment variables for OpenTelemetry:

```bash
export OTEL_SERVICE_NAME=my-nodejs-app
export OTEL_RESOURCE_ATTRIBUTES=service.version=1.0.0
export OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=http://localhost:4338/v1/traces
export OTEL_EXPORTER_OTLP_METRICS_ENDPOINT=http://localhost:4318/v1/metrics
export OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE=delta
export OTEL_EXPORTER_OTLP_LOGS_ENDPOINT=http://localhost:4328/v1/logs
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
```

**Note**: Traces use port 4338, metrics use port 4318, logs use port 4328. The example uses the OTLP/HTTP protobuf exporters (`@opentelemetry/exporter-*-otlp-proto`).

### 3. Install Sematext Agent (if not already installed)

Follow the [Sematext Agent Installation Guide](https://sematext.com/docs/agents/sematext-agent/installation/) for your operating system.

**Verify agent is running:**

```bash
sudo systemctl status sematext-agent
```

### 4. Configure Sematext Agent

**Enable OpenTelemetry with traces, metrics and logs:**

```bash
# Enable traces, metrics and logs individually
sudo /opt/spm/spm-monitor/bin/st-agent otel enable --type traces
sudo /opt/spm/spm-monitor/bin/st-agent otel enable --type metrics
sudo /opt/spm/spm-monitor/bin/st-agent otel enable --type logs
```

**Configure token group with your Sematext App tokens:**

```bash
# Add traces token
sudo /opt/spm/spm-monitor/bin/st-agent otel token-groups add \
  --token-group "my-otel-group" \
  --type traces \
  --token "YOUR_TRACES_TOKEN"

# Add metrics token (optional)
sudo /opt/spm/spm-monitor/bin/st-agent otel token-groups add \
  --token-group "my-otel-group" \
  --type metrics \
  --token "YOUR_MONITORING_TOKEN"

# Add logs token
sudo /opt/spm/spm-monitor/bin/st-agent otel token-groups add \
  --token-group "my-otel-group" \
  --type logs \
  --token "YOUR_LOGS_TOKEN"
```

Get your tokens from each App in Sematext Cloud.

**Map your service name to the token group:**

```bash
sudo /opt/spm/spm-monitor/bin/st-agent otel services add \
  --all-services \
  --token-group "my-otel-group"
```

**Restart the agent:**

```bash
sudo systemctl restart sematext-agent
```

### 5. Run the Application

```bash
npm start
```

The application will start on port 8080.

### 6. Generate Test Traffic

```bash
# Root endpoint
curl http://localhost:8080/

# User endpoint
curl http://localhost:8080/users/123

# Slow endpoint
curl http://localhost:8080/slow

# Error endpoint
curl http://localhost:8080/error
```

### 7. View in Sematext Cloud

1. **Traces**: Open your Sematext Tracing App to see distributed traces
2. **Metrics**: Open your Sematext Monitoring App to see HTTP metrics
3. **Logs**: Open your Sematext Logs App to see the application's pino log records

## How Auto-Instrumentation Works

### Automatic Instrumentation

The `@opentelemetry/auto-instrumentations-node` package automatically instruments:

- **HTTP/HTTPS**: Incoming and outgoing HTTP requests
- **Express**: Route handlers and middleware
- **pino**: Each log record is also sent as an OTLP log, with `trace_id` and `span_id` of the active span

No code changes required in your application logic beyond using a supported logger (pino, winston or bunyan).

**Note**: Plain `console.log` output is not captured. It goes to stdout only.

### Configuration

OpenTelemetry configuration is in `otel-config.js`:

```javascript
const sdk = new NodeSDK({
    resource,
    traceExporter,
    metricReaders: [metricReader],
    logRecordProcessors: [new BatchLogRecordProcessor({ exporter: logExporter })],
    instrumentations: [
        getNodeAutoInstrumentations({
            '@opentelemetry/instrumentation-http': { enabled: true },
            '@opentelemetry/instrumentation-express': { enabled: true },
            '@opentelemetry/instrumentation-pino': { enabled: true },
        }),
    ],
});
```

`OTEL_SERVICE_NAME` and `OTEL_RESOURCE_ATTRIBUTES` are read by the SDK and override the fallback service name and version set in `otel-config.js`. The metrics export interval follows `OTEL_METRIC_EXPORT_INTERVAL` (default 60000 ms).

### Adding Custom Attributes

While auto-instrumentation handles most tracing, you can add custom attributes:

```javascript
const { trace } = require('@opentelemetry/api');

const span = trace.getActiveSpan();
if (span) {
    span.setAttributes({
        'user.id': userId,
        'operation': 'get_user'
    });
}
```

## Application Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/` | GET | Root endpoint - returns welcome message |
| `/users/:id` | GET | Get user by ID (with custom span attributes) |
| `/slow` | GET | Slow endpoint - simulates 2s latency |
| `/error` | GET | Error endpoint - throws intentional error |
| `/health` | GET | Health check |
| `/ready` | GET | Readiness check |

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `OTEL_SERVICE_NAME` | Yes | `nodejs-express-auto` | Service name (must match agent config) |
| `OTEL_RESOURCE_ATTRIBUTES` | No | `service.version=1.0.0` | Resource attributes, including the service version |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | Yes | `http://localhost:4338/v1/traces` | OTLP endpoint for traces (used as is) |
| `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT` | Yes | `http://localhost:4318/v1/metrics` | OTLP endpoint for metrics (used as is) |
| `OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE` | Yes | `delta` | Send counters and histograms as deltas (Sematext stores sums as reported) |
| `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` | Yes | `http://localhost:4328/v1/logs` | OTLP endpoint for logs (used as is) |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | No | `http/protobuf` | OTLP protocol (the example uses the protobuf exporters) |
| `OTEL_METRIC_EXPORT_INTERVAL` | No | `60000` | Metrics export interval in milliseconds |
| `PORT` | No | `8080` | Application port |

## Enabling Additional Instrumentations

Uncomment lines in `otel-config.js` to enable database, messaging, or caching instrumentation:

```javascript
instrumentations: [
    getNodeAutoInstrumentations({
        // ... existing config ...

        // Database
        '@opentelemetry/instrumentation-mongodb': { enabled: true },
        '@opentelemetry/instrumentation-pg': { enabled: true },

        // Caching
        '@opentelemetry/instrumentation-redis': { enabled: true },
    }),
],
```

These instrumentations ship with `@opentelemetry/auto-instrumentations-node`, so no extra OpenTelemetry package is needed. They only produce spans once your app uses the matching client library (`mongodb`, `pg`, `redis`).

## Troubleshooting

### No Data in Sematext

1. **Check agent is running**:
   ```bash
   sudo systemctl status sematext-agent
   ```

2. **Verify service name matches**:
   ```bash
   echo $OTEL_SERVICE_NAME
   cat /opt/spm/properties/otel.yml
   ```

3. **Check application logs** for OpenTelemetry configuration output

### Port Already in Use

Change the port:

```bash
export PORT=3000
npm start
```

### Logs Not Appearing

Only records written through a supported logger (pino, winston, bunyan) are sent as OTLP logs. `console.log` output goes to stdout only. Check that `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` points at port 4328 and that the agent has a logs token in the token group.

## Next Steps

- **Add database**: Install PostgreSQL/MongoDB instrumentation
- **Custom spans**: Create custom spans for business logic
- **Deploy to Docker**: See [Docker example](../../../docker/auto-instrumentation/express/)
- **Deploy to Kubernetes**: See [Kubernetes example](../../../kubernetes/auto-instrumentation/express/)

## Resources

- [OpenTelemetry Node.js Documentation](https://opentelemetry.io/docs/languages/js/)
- [OpenTelemetry Node.js Auto-Instrumentation](https://opentelemetry.io/docs/zero-code/js/)
- [Sematext Agent Documentation](https://sematext.com/docs/agents/sematext-agent/opentelemetry/)
