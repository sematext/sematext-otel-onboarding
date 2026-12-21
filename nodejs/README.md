# Node.js OpenTelemetry Examples

Express application examples with OpenTelemetry instrumentation for Sematext Cloud.

## Examples

| Environment | Auto-Instrumentation | Manual Instrumentation |
|-------------|----------------------|------------------------|
| **Baremetal** | [Express Auto](baremetal/auto-instrumentation/express/) | [Express Manual](baremetal/manual-instrumentation/express/) |
| **Docker** | [Express Auto](docker/auto-instrumentation/express/) | [Express Manual](docker/manual-instrumentation/express/) |
| **Kubernetes** | [Express Auto](kubernetes/auto-instrumentation/express/) | [Express Manual](kubernetes/manual-instrumentation/express/) |

**Auto-Instrumentation**: Traces ✅ Metrics ✅ Logs ✅ (zero code changes, automatic instrumentation; logs come from instrumented loggers such as pino, winston and bunyan)

**Manual Instrumentation**: Traces ✅ Metrics ✅ Logs ✅ (full control, custom spans, complete observability)

**Requirements**: Node.js 22.15 or newer (required by the current OpenTelemetry JS packages). The Docker images use `node:26-alpine` (Node.js 26 LTS). All examples export over OTLP/HTTP with protobuf encoding to the Sematext Agent: traces to port 4338 (`/v1/traces`), metrics to 4318 (`/v1/metrics`), logs to 4328 (`/v1/logs`).

## Resources

- [OpenTelemetry Node.js Documentation](https://opentelemetry.io/docs/languages/js/)
- [OpenTelemetry Auto-Instrumentation](https://opentelemetry.io/docs/zero-code/js/)
- [Sematext Agent Documentation](https://sematext.com/docs/agents/sematext-agent/opentelemetry/)
