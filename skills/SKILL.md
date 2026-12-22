---
name: sematext-otel
description: Wire a service's OpenTelemetry (OTel) output to Sematext Cloud for observability and monitoring. Walks through region, App-type, instrumentation flow (managed OTLP endpoint vs Sematext Agent), and signal selection (traces/metrics/logs), then produces the exact env-var block and points at a runnable reference example in this repo. Invoke when instrumenting a new app for Sematext or sending telemetry to Sematext.
user-invocable: true
---

# Sematext OTel onboarding

Use this skill to wire a service that emits OpenTelemetry data into Sematext Cloud. It is parameter-driven; work through these in order:

1. **Triage**: ask the six questions below to fix region, Apps, flow, protocol, language/env, and instrumentation style.
2. **Assemble**: build the env-var block from Flow A (managed OTLP) or Flow B (Sematext Agent), placeholders intact.
3. **Point**: send the user to the matching reference example in this repo.
4. **Verify**: confirm data lands within 60s, looping through Troubleshooting until it does.

## Agent constraints

Two hard rules when running this skill:

**Never handle real token values.** Do not ask the user to paste an App token, and do not accept one if offered. Every env-var block you produce keeps the literal placeholders (`<tracing-app-token>`, etc.); the user substitutes real values themselves, outside the conversation. A token that appears in chat is in conversation history and agent context for good, and must be rotated in Sematext Cloud. If a user pastes one anyway, tell them to rotate it and continue with placeholders.

**Never run the privileged commands.** The `sudo st-agent otel enable` commands in Flow B are for the user to run in their own shell. Print them for the user to copy; do not execute them, and do not offer to.

## Triage

Ask the user, in order:

1. **Which Sematext region?** US or EU.
2. **Which App types are you wiring up?** Tracing, Logs, Monitoring — any combination. Each App has its own token; the user must have created the App(s) already in Sematext Cloud.
3. **Which flow?**
   - **Managed OTLP endpoint** — service ships directly to `otlp-receiver.sematext.com` (or EU). Simpler. Default for new users.
   - **Sematext Agent** — service ships to a local Sematext Agent which forwards. Required if the agent is already deployed for infra monitoring and you want one collector for everything.
4. **HTTP or gRPC?** Default HTTP (`http/protobuf`). gRPC only if the user has a specific reason.
5. **Language and deployment env?** Pick from the supported matrix below. Determines which reference example to point at and which instrumentation style (auto vs manual) to recommend.
6. **Auto or manual instrumentation?** Auto = zero code changes. Manual = SDK init code, custom spans, full control over log records. Signal coverage of the auto path in this repo's examples:
   - Java, .NET, Node.js, Python: traces, metrics, logs. Logs need the logs endpoint set (and, for Node.js, a supported logger such as pino).
   - PHP (Laravel): traces and logs; no metrics.
   - Go: no runtime agent. Compile-time `otelc` covers traces and metrics, logs are limited; eBPF `OBI` covers HTTP-boundary traces and metrics, Linux only.
   If the user needs a signal the auto path for their language does not cover, point them at manual.

## Sematext fundamentals

- **One token per App.** Each Tracing / Logs / Monitoring App has its own token, wired as a separate signal-specific header. Signals with no header are skipped.
- **Auth header.** Sematext recommends `X-API-TOKEN=<token>`. The managed endpoint also accepts `Authorization=Bearer <token>` ("Bearer" is case-sensitive; if both are sent, `X-API-TOKEN` wins). The env-var path below works uniformly across SDKs.
- **Region-bound tokens.** US and EU have different endpoint hostnames, and a token belongs to one region. A US token against the EU endpoint (or the reverse) is rejected with HTTP 400 `receiver rejected the payload`, which the SDK logs as a failed export.
- **Compression and size limits (managed endpoint).** HTTP and gRPC both accept `gzip` and `zstd`; recommend `OTEL_EXPORTER_OTLP_COMPRESSION=gzip`, which every SDK supports. One export is capped at 20 MiB (HTTP: the body as sent, and 64 MiB after decompression; gRPC: the message after decompression). Over the cap the receiver answers `413` or `RESOURCE_EXHAUSTED` and the batch is lost: no exporter retries a `413`, and SDKs that retry `RESOURCE_EXHAUSTED` (Java's gRPC exporter) get the same answer. A single log record over 1 MiB (as JSON) is dropped on its own and the export still reports success. SDK span and log record batch processors (512 per export) stay well under the cap. For an OpenTelemetry Collector, cap batches with exporter-level `sending_queue.batch` (`sizer: bytes`, `max_size: 16777216`); on older Collectors without it, set `send_batch_max_size` on the deprecated `batch` processor (8192, lower for large records), since it is unbounded by default.

## Flow A — Managed OTLP endpoint

### Endpoint matrix

| Region | Protocol | `OTEL_EXPORTER_OTLP_ENDPOINT` | `OTEL_EXPORTER_OTLP_PROTOCOL` |
|---|---|---|---|
| US | HTTP (default) | `https://otlp-receiver.sematext.com` | `http/protobuf` |
| US | gRPC | `https://otlp-grpc-receiver.sematext.com:443` | `grpc` |
| EU | HTTP (default) | `https://otlp-receiver.eu.sematext.com` | `http/protobuf` |
| EU | gRPC | `https://otlp-grpc-receiver.eu.sematext.com:443` | `grpc` |

### Env-var block

Set the headers only for the signals the user is wiring up. Each `<token>` is the token of the corresponding Sematext App.

Emit this block **with the placeholders intact**; the user fills in real tokens themselves. See Agent constraints above. Point the user at their platform's secret store rather than a literal `export`: `--env-file` for Docker (never `ENV` in a Dockerfile, since it persists in the image layer), a Secret for Kubernetes, encrypted variables in CI. A plain `export` also writes the token to shell history.

```bash
# Endpoint + protocol — pick one row from the matrix above
export OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-receiver.sematext.com
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf

# Per-signal token. Omit a line if the user doesn't have that App type.
export OTEL_EXPORTER_OTLP_TRACES_HEADERS=X-API-TOKEN=<tracing-app-token>
export OTEL_EXPORTER_OTLP_LOGS_HEADERS=X-API-TOKEN=<logs-app-token>
export OTEL_EXPORTER_OTLP_METRICS_HEADERS=X-API-TOKEN=<monitoring-app-token>

# Sematext stores sums as reported: send counters and histograms as deltas.
export OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE=delta

# Resource attributes: service.name is what shows up in the UI.
# There is no OTEL_SERVICE_VERSION env var in the OTel spec; set the version as a resource attribute.
export OTEL_SERVICE_NAME=my-service
export OTEL_RESOURCE_ATTRIBUTES=service.version=1.0.0
```

The managed endpoint serves `/v1/traces`, `/v1/metrics` and `/v1/logs`. SDKs append that path to `OTEL_EXPORTER_OTLP_ENDPOINT` themselves, but use a per-signal `OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT` verbatim: if the user sets one of those instead, it must include the path (for example `https://otlp-receiver.sematext.com/v1/traces`).

`OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE=delta` is required whenever metrics are sent: OTel SDKs default to cumulative, and Sematext stores sums as reported, so cumulative counters and histograms chart as ever-growing lines. Code that builds the metric exporter directly may ignore the variable (Java `OtlpHttpMetricExporter.builder()`, PHP `new MetricExporter(...)`); there, set delta in code as the Java and PHP manual examples do.

If the user is on auto-instrumentation, this env block plus the SDK's auto-instrumentation hook is all they need. If manual, they additionally need the SDK init code from the reference example.

## Flow B — Sematext Agent

The service ships to the locally-running Sematext Agent, which forwards to Sematext Cloud. No token in the service config — the agent already has one.

### Default ports

| Signal | Port |
|---|---|
| Traces | `4338` |
| Metrics | `4318` |
| Logs | `4328` |

These are signal-specific, so the umbrella `OTEL_EXPORTER_OTLP_ENDPOINT` is not used here; the per-signal `OTEL_EXPORTER_OTLP_*_ENDPOINT` env vars are. SDKs use per-signal endpoints verbatim, so include the `/v1/<signal>` path. The agent also accepts POSTs to `/`, but the spec-shaped path keeps the config portable to the managed endpoint.

Default gRPC ports are one lower: traces `4337`, metrics `4317`, logs `4327`.

### Env-var block

```bash
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
export OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=http://localhost:4338/v1/traces
export OTEL_EXPORTER_OTLP_METRICS_ENDPOINT=http://localhost:4318/v1/metrics
export OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE=delta
export OTEL_EXPORTER_OTLP_LOGS_ENDPOINT=http://localhost:4328/v1/logs

export OTEL_SERVICE_NAME=my-service
export OTEL_RESOURCE_ATTRIBUTES=service.version=1.0.0
```

**For the user to run**, once per signal type they want. These reconfigure a system service and need root, so the user runs them in their own shell. Present them for copying and do not execute them:

```bash
sudo /opt/spm/spm-monitor/bin/st-agent otel enable --type traces
sudo /opt/spm/spm-monitor/bin/st-agent otel enable --type metrics
sudo /opt/spm/spm-monitor/bin/st-agent otel enable --type logs
```

Each opens a local OTLP listener on the port above. Those ports are plaintext HTTP and unauthenticated, meant for same-host traffic only, so the agent should be reachable from localhost and not exposed across the network. Verify against the [Sematext Agent OpenTelemetry docs](https://sematext.com/docs/agents/sematext-agent/opentelemetry/) before running, since paths and flags vary by agent version.

## Reference examples in this repo

Once the user has picked language + env + instrumentation, send them to the corresponding directory. The READMEs there have language-specific build and run commands.

### Single-service (one App at a time)

| Language | Framework | Path | Flow |
|---|---|---|---|
| Node.js | Express | [`nodejs/`](../nodejs/) | Sematext Agent |
| Java | Spring Boot | [`java/`](../java/) | Sematext Agent |
| Python | Flask | [`python/`](../python/) | Sematext Agent |
| .NET | ASP.NET Core | [`dotnet/`](../dotnet/) | Sematext Agent |
| PHP | Laravel | [`php/`](../php/) | Sematext Agent |
| Go | Gin | [`go/`](../go/) | Sematext Agent (manual, otelc), managed OTLP endpoint (OBI) |

Each language directory except Go has the same structure (Go covers Docker only, with manual, compile-time `otelc` and eBPF `OBI` variants; see [`go/README.md`](../go/README.md)):

```
{lang}/
├── README.md
├── baremetal/
│   ├── auto-instrumentation/{framework}/
│   └── manual-instrumentation/{framework}/
├── docker/
│   ├── auto-instrumentation/{framework}/
│   └── manual-instrumentation/{framework}/
└── kubernetes/
    ├── auto-instrumentation/{framework}/
    └── manual-instrumentation/{framework}/
```

The per-language examples target the Sematext Agent flow. If the user picked the managed OTLP flow instead, the SDK init code is identical — only the endpoint + auth headers differ (follow the env-var block in Flow A above).

### End-to-end (multi-service trace with W3C context propagation)

| Stack | Path | Flow |
|---|---|---|
| React + Express | [`e2e/react-express/`](../e2e/react-express/) | Managed OTLP endpoint (via backend-as-proxy for the browser-side spans) |

The e2e example is the natural reference for any setup that includes browser-side OpenTelemetry. The managed endpoint answers CORS preflights (`Access-Control-Allow-Origin: *`, `X-API-Token` and `Authorization` allowed), so a browser can export to it directly, but that puts the App token in the browser bundle. The example instead has the frontend POST spans to a same-origin endpoint on its own backend, which adds the token and forwards to Sematext.

## Verify the data is landing

Within 60 seconds of starting the instrumented service:

| Signal | Where to look |
|---|---|
| Traces | Tracing App → Services → look for the `service.name` you set |
| Metrics | Monitoring App → look for the OTel metric names emitted by your SDK |
| Logs | Logs App → filter by `service.name` |

If nothing arrives, loop until it does: match the symptom in Troubleshooting below, apply the fix, restart the instrumented service, then re-check the table above after 60s. If two passes produce no data, drop to the narrowest test you can (one signal, `OTEL_LOG_LEVEL=debug` for exporter errors) before changing anything else.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Managed endpoint answers `400 receiver rejected the payload` | The token is not valid for that signal in that region: wrong region, another App type's token (e.g. Logs token in the traces header), or a mistyped token |
| Managed endpoint answers `401` | No token reached it: the signal's header is missing or malformed. To skip a signal, set `OTEL_<SIGNAL>_EXPORTER=none` rather than leaving its header out |
| Traces but no metrics | Auto-instrumentation doesn't enable metrics in all SDKs by default; check SDK-specific flag. PHP auto-instrumentation (Laravel) records no metrics at all |
| Auto-instrumented but no logs | Logs endpoint not set (the SDK then posts to `localhost:4318`, the agent's metrics port), or `OTEL_LOGS_EXPORTER=none`, or the app logs through a logger the auto-instrumentation does not hook (Node.js: use pino or winston; Python: stdlib `logging`). Go `otelc` and `OBI` have limited log support; use manual. |
| `Connection refused` on agent ports | Agent not running, or `st-agent otel enable --type <signal>` not run for that signal |
| `Connection refused` on managed endpoint | Wrong protocol (gRPC URL with HTTP protocol setting or vice versa) |
| Traces dropped intermittently | Batch size or queue full — bump `OTEL_BSP_MAX_QUEUE_SIZE` |
| TLS errors against managed endpoint | Old SDK / system CA bundle missing — update OS certs or SDK. Do not "fix" this by disabling certificate verification or setting the exporter to insecure; that sends the App token over an unverified connection. |
| `401 Unauthorized` from managed endpoint | No token header on that signal. Each signal needs its own `OTEL_EXPORTER_OTLP_<SIGNAL>_HEADERS`; `Authorization` must be `Bearer <token>` with capital B |
| `404` from managed endpoint | Per-signal endpoint without the `/v1/<signal>` path |
| `413` or gRPC `RESOURCE_EXHAUSTED` (`larger than max`) from managed endpoint | One export batch is over the 20 MiB limit. Lower the batch size; for a Collector, set `sending_queue.batch.max_size` on the exporter, or `send_batch_max_size` on the `batch` processor |
| gRPC `RESOURCE_EXHAUSTED` with `daily span limit reached` | The Tracing App's daily span limit is reached (the gRPC form of the `429` row below); exports are rejected until 00:00 UTC |
| `429 Too Many Requests` with `Retry-After` | The Tracing App's daily span limit is reached; `Retry-After` points at the next UTC midnight and exporters drop until then |
| CORS errors (browser) | Requests through a proxy or a custom endpoint that drops the preflight; the managed endpoint itself allows any origin. See the e2e example for the backend-proxy pattern that keeps the token out of the browser |

## Next steps after the user has data flowing

- Tracing App → set up a few starter alert rules (the platform now ships defaults: high response time, error count, HTTP 5xx, slow DB ops, volume anomaly, error rate anomaly).
- Monitoring App → if the user also runs the Sematext Agent for infrastructure, the OTel metrics will correlate with infra metrics automatically.
- Logs App → if the user wants logs correlated with traces, ensure `traceId` / `spanId` are emitted with each log record (manual instrumentation gives full control over this).

## Resources

- [Sematext Docs](https://sematext.com/docs/)
- [Sematext Agent — OpenTelemetry](https://sematext.com/docs/agents/sematext-agent/opentelemetry/)
- [OpenTelemetry SDK documentation](https://opentelemetry.io/docs/)
- This repo's per-language READMEs (linked above)
