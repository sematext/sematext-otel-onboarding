# Go OpenTelemetry Examples

Go application examples with OpenTelemetry instrumentation for Sematext Cloud.

## Examples

| Environment | Example | Approach | Flow |
|-------------|---------|----------|------|
| **Docker** | [Gin Manual](docker/manual-instrumentation/gin/) | Manual (SDK) | App → Sematext Agent (OTLP/HTTP, per-signal ports 4338/4318/4328) → Sematext Cloud |
| **Docker** | [Gin otelc](docker/compile-instrumentation/gin/) | Compile-time (otelc) | App → Sematext Agent (OTLP/HTTP, per-signal ports 4338/4318/4328) → Sematext Cloud |
| **Docker** | [Gin OBI](docker/auto-instrumentation/gin/) | eBPF (OBI) | OBI (traces, metrics) and app (logs) → Sematext managed OTLP endpoint, no agent |

**Manual (SDK)**: Traces ✅ Metrics ✅ Logs ✅. Full control, nested spans, custom business spans, trace-correlated logs. Runs anywhere Docker runs.

**Compile-time (otelc)**: Traces ✅ Metrics ✅ Logs ⚠️. Zero code changes, zero runtime overhead, no privileged container. Instrumentation is woven in during `go build`. Route-aware spans and automatic library coverage (DB, Redis, Kafka, gRPC), but no custom business spans and a slower image build.

**eBPF (OBI)**: Traces ✅ Metrics ✅ Logs ⚠️. Zero code changes via [OpenTelemetry eBPF Instrumentation](https://github.com/open-telemetry/opentelemetry-ebpf-instrumentation) (pinned to v1.0.1, Config v2). **Linux hosts only**, requires privileged containers, HTTP-boundary spans only, and logs cannot be correlated with traces.

## Which should I use?

Unlike most languages, Go has no runtime agent that can attach to a running process: it compiles to a static binary with no bytecode to rewrite. So "auto-instrumentation" for Go means either rewriting the build or watching the kernel, and the three examples above cover both.

| If you… | Use |
|---|---|
| Want spans around your own business logic | [Manual](docker/manual-instrumentation/gin/) |
| Need OTLP log export with trace correlation | [Manual](docker/manual-instrumentation/gin/) |
| Want broad coverage without touching source | [otelc](docker/compile-instrumentation/gin/) |
| Cannot add dependencies or telemetry code to the app | [otelc](docker/compile-instrumentation/gin/) |
| Cannot rebuild the binary at all | [OBI](docker/auto-instrumentation/gin/) |
| Are on macOS or Windows, or cannot run privileged containers | Manual or otelc (not OBI) |

**Starting fresh?** Use [manual instrumentation](docker/manual-instrumentation/gin/). It is the stable, mainstream Go path, gives all three signals with working log correlation, and is the only option that lets you trace your own logic rather than just library boundaries.

**Instrumenting an app you would rather not modify?** Use [otelc](docker/compile-instrumentation/gin/). It needs no source changes, no sidecar and no privileged container, and produces richer traces than eBPF.

The two approaches also compose: otelc can provide the automatic library coverage while you add manual spans for the business logic that matters most.

## Resources

- [OpenTelemetry Go Documentation](https://opentelemetry.io/docs/languages/go/)
- [OpenTelemetry Go Compile Instrumentation (otelc)](https://github.com/open-telemetry/opentelemetry-go-compile-instrumentation)
- [OpenTelemetry eBPF Instrumentation (OBI)](https://opentelemetry.io/docs/zero-code/obi/)
- [Sematext Agent Documentation](https://sematext.com/docs/agents/sematext-agent/opentelemetry/)
