# Java OpenTelemetry Examples

Spring Boot application examples with OpenTelemetry instrumentation for Sematext Cloud.

## Examples

| Environment | Auto-Instrumentation | Manual Instrumentation |
|-------------|----------------------|------------------------|
| **Baremetal** | [Spring Boot Auto](baremetal/auto-instrumentation/spring-boot/) | [Spring Boot Manual](baremetal/manual-instrumentation/spring-boot/) |
| **Docker** | [Spring Boot Auto](docker/auto-instrumentation/spring-boot/) | [Spring Boot Manual](docker/manual-instrumentation/spring-boot/) |
| **Kubernetes** | [Spring Boot Auto](kubernetes/auto-instrumentation/spring-boot/) | [Spring Boot Manual](kubernetes/manual-instrumentation/spring-boot/) |

**Auto-Instrumentation**: Traces ✅ Metrics ✅ Logs ✅ (zero code changes, OpenTelemetry Java Agent)

**Manual Instrumentation**: Traces ✅ Metrics ✅ Logs ✅ (full control, custom spans, complete observability)

**Versions**: Java 25, Spring Boot 4.2.0, OpenTelemetry Java agent v2.34.0 (auto), OpenTelemetry Java SDK 1.69.1 with semantic conventions 1.45.0 (manual).

## Sending to the Managed OTLP Endpoint Instead of the Sematext Agent

These examples ship to a local [Sematext Agent](https://sematext.com/docs/agents/sematext-agent/opentelemetry/), which receives each signal on its own port. To skip the agent and ship straight to the [managed OTLP endpoint](https://sematext.com/docs/guide/managed-otlp-endpoint/) from an **auto-instrumentation** example, replace its three `OTEL_EXPORTER_OTLP_*_ENDPOINT` variables with:

```bash
# US region; EU: https://otlp-receiver.eu.sematext.com
export OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-receiver.sematext.com
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
export OTEL_EXPORTER_OTLP_TRACES_HEADERS=X-API-TOKEN=<tracing-app-token>
export OTEL_EXPORTER_OTLP_METRICS_HEADERS=X-API-TOKEN=<monitoring-app-token>
export OTEL_EXPORTER_OTLP_LOGS_HEADERS=X-API-TOKEN=<logs-app-token>
```

Each signal needs the token of its own App. The Java agent and SDK export all three signals by default, so for a signal you don't ship, set `OTEL_METRICS_EXPORTER=none` or `OTEL_LOGS_EXPORTER=none` instead of leaving its header out; otherwise every export of that signal is rejected. Tokens are region-bound: use the endpoint of your account's region.

The **manual-instrumentation** examples build their exporters in `OpenTelemetryConfig.java`, which reads only the three per-signal endpoint variables. To use the managed endpoint there, set those to the full URLs (`https://otlp-receiver.sematext.com/v1/traces`, `/v1/metrics`, `/v1/logs`) and add the App token to each exporter builder, e.g. `OtlpHttpSpanExporter.builder().setEndpoint(tracesEndpoint).addHeader("X-API-TOKEN", tracingToken)`.

## OTel Java Agent Deployment Methods

The auto-instrumentation examples use different agent deployment strategies depending on the environment:

| Environment | Agent Deployment | How It Works |
|-------------|-----------------|--------------|
| **Baremetal** | Manual download | Download the agent JAR and pass `-javaagent` flag when running |
| **Docker** | Baked in Dockerfile | Agent downloaded during image build via `ADD` instruction |
| **Kubernetes** | Init container | Agent downloaded at pod startup by an init container into a shared volume |

The Kubernetes init container approach keeps application images clean and decoupled from instrumentation, making it easy to update the agent version or toggle instrumentation without rebuilding images.

## Resources

- [OpenTelemetry Java Documentation](https://opentelemetry.io/docs/languages/java/)
- [OpenTelemetry Java Agent](https://opentelemetry.io/docs/zero-code/java/agent/)
- [Sematext Agent Documentation](https://sematext.com/docs/agents/sematext-agent/opentelemetry/)
