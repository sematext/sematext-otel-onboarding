/*
 * OpenTelemetry initialization for the Express backend.
 *
 * Loaded via `node --require ./otel.js server.js` so it runs before any
 * application code. That is required for auto-instrumentation to patch
 * the http/express modules at import time.
 *
 * Ships traces to the Sematext managed OTLP endpoint (OTLP/HTTP protobuf)
 * with the App token in the X-API-TOKEN header.
 */

// Defaults only: values already set in the environment (or .env) win.
// The token goes into OTEL_EXPORTER_OTLP_HEADERS so every OTLP exporter the
// SDK creates carries it, not only the trace exporter.
const token = process.env.SEMATEXT_TRACING_TOKEN;
process.env.OTEL_EXPORTER_OTLP_ENDPOINT ||= 'https://otlp-receiver.sematext.com';
if (token) process.env.OTEL_EXPORTER_OTLP_HEADERS ||= `X-API-TOKEN=${token}`;
// This demo sends traces only (the token is a Tracing App token). Turn off
// the metrics and logs exporters the SDK would otherwise create by default.
process.env.OTEL_METRICS_EXPORTER ||= 'none';
process.env.OTEL_LOGS_EXPORTER ||= 'none';

const { NodeSDK } = require('@opentelemetry/sdk-node');
const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-proto');
const { getNodeAutoInstrumentations } = require('@opentelemetry/auto-instrumentations-node');
const { defaultResource, resourceFromAttributes } = require('@opentelemetry/resources');
const {
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
} = require('@opentelemetry/semantic-conventions');

const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
const serviceName = process.env.OTEL_SERVICE_NAME || 'e2e-backend';

if (!token) {
  console.error('[otel] SEMATEXT_TRACING_TOKEN is not set: traces will be exported but rejected by Sematext. Set it in .env');
}

const sdk = new NodeSDK({
  // Fallback resource. OTEL_SERVICE_NAME and OTEL_RESOURCE_ATTRIBUTES win.
  resource: defaultResource().merge(
    resourceFromAttributes({
      [ATTR_SERVICE_NAME]: 'e2e-backend',
      [ATTR_SERVICE_VERSION]: '1.0.0',
    })
  ),
  // Reads OTEL_EXPORTER_OTLP_ENDPOINT (appends /v1/traces) and
  // OTEL_EXPORTER_OTLP_HEADERS from the environment.
  traceExporter: new OTLPTraceExporter(),
  instrumentations: [
    getNodeAutoInstrumentations({
      // The fs instrumentation is very noisy and not interesting for this demo.
      '@opentelemetry/instrumentation-fs': { enabled: false },
      // Don't trace the OTLP proxy endpoint itself. Otherwise every span
      // the browser sends turns into another trace of the POST that
      // forwarded it, polluting the data and risking a feedback loop.
      '@opentelemetry/instrumentation-http': {
        ignoreIncomingRequestHook: (req) =>
          (req.url || '').startsWith('/api/otel-proxy'),
      },
    }),
  ],
});

sdk.start();
console.log(`[otel] backend tracing initialized: service=${serviceName} endpoint=${endpoint}`);

process.on('SIGTERM', () => {
  sdk.shutdown()
    .then(() => console.log('[otel] backend tracing shut down'))
    .finally(() => process.exit(0));
});
