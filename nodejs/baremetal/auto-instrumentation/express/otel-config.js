const { NodeSDK } = require('@opentelemetry/sdk-node');
const { getNodeAutoInstrumentations } = require('@opentelemetry/auto-instrumentations-node');
const { defaultResource, resourceFromAttributes } = require('@opentelemetry/resources');
const { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } = require('@opentelemetry/semantic-conventions');
const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-proto');
const { OTLPMetricExporter } = require('@opentelemetry/exporter-metrics-otlp-proto');
const { OTLPLogExporter } = require('@opentelemetry/exporter-logs-otlp-proto');
const { PeriodicExportingMetricReader } = require('@opentelemetry/sdk-metrics');
const { BatchLogRecordProcessor } = require('@opentelemetry/sdk-logs');

// Local Sematext Agent ports, used only when no OTLP endpoint env var is set.
const DEFAULT_ENDPOINTS = {
    TRACES: 'http://localhost:4338/v1/traces',
    METRICS: 'http://localhost:4318/v1/metrics',
    LOGS: 'http://localhost:4328/v1/logs',
};

// The exporters read OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT (used verbatim) and
// OTEL_EXPORTER_OTLP_ENDPOINT (exporter appends /v1/<signal>) themselves.
// Pass a URL only when neither is set.
function exporterUrl(signal) {
    if (process.env[`OTEL_EXPORTER_OTLP_${signal}_ENDPOINT`] || process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
        return undefined;
    }
    return DEFAULT_ENDPOINTS[signal];
}

function describeEndpoint(signal) {
    if (process.env[`OTEL_EXPORTER_OTLP_${signal}_ENDPOINT`]) {
        return process.env[`OTEL_EXPORTER_OTLP_${signal}_ENDPOINT`];
    }
    if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
        return `${process.env.OTEL_EXPORTER_OTLP_ENDPOINT}/v1/${signal.toLowerCase()}`;
    }
    return DEFAULT_ENDPOINTS[signal];
}

function configureOpenTelemetry() {
    // Fallback resource. OTEL_SERVICE_NAME and OTEL_RESOURCE_ATTRIBUTES
    // (for example service.version=1.0.0) are detected by the SDK and win.
    const resource = defaultResource().merge(
        resourceFromAttributes({
            [ATTR_SERVICE_NAME]: 'nodejs-express-auto',
            [ATTR_SERVICE_VERSION]: '1.0.0',
        }),
    );

    // Configure exporters (OTLP over HTTP, protobuf encoding)
    const traceExporter = new OTLPTraceExporter({ url: exporterUrl('TRACES') });
    const metricExporter = new OTLPMetricExporter({ url: exporterUrl('METRICS') });
    const logExporter = new OTLPLogExporter({ url: exporterUrl('LOGS') });

    // Configure metrics reader (OTEL_METRIC_EXPORT_INTERVAL in ms, default 60s)
    const metricReader = new PeriodicExportingMetricReader({
        exporter: metricExporter,
        exportIntervalMillis: Number(process.env.OTEL_METRIC_EXPORT_INTERVAL) || 60000,
    });

    // Create and configure SDK with auto-instrumentations
    const sdk = new NodeSDK({
        resource,
        traceExporter,
        metricReaders: [metricReader],
        // Ships log records from instrumented loggers (pino, winston, bunyan)
        logRecordProcessors: [new BatchLogRecordProcessor({ exporter: logExporter })],
        instrumentations: [
            getNodeAutoInstrumentations({
                // HTTP and Express auto-instrumentation
                '@opentelemetry/instrumentation-http': {
                    enabled: true,
                },
                '@opentelemetry/instrumentation-express': {
                    enabled: true,
                },
                // pino: sends each log record as an OTLP log and adds
                // trace_id/span_id to the log line
                '@opentelemetry/instrumentation-pino': {
                    enabled: true,
                },

                // Uncomment to enable additional instrumentations:

                // Database
                // '@opentelemetry/instrumentation-mongodb': { enabled: true },
                // '@opentelemetry/instrumentation-mysql': { enabled: true },
                // '@opentelemetry/instrumentation-mysql2': { enabled: true },
                // '@opentelemetry/instrumentation-pg': { enabled: true },

                // Messaging
                // '@opentelemetry/instrumentation-kafkajs': { enabled: true },
                // '@opentelemetry/instrumentation-amqplib': { enabled: true },

                // Caching & External Services
                // '@opentelemetry/instrumentation-redis': { enabled: true },
                // '@opentelemetry/instrumentation-ioredis': { enabled: true },
            }),
        ],
    });

    // Initialize SDK
    sdk.start();

    console.log('=== OpenTelemetry Auto-Instrumentation Configured ===');
    console.log(`Service Name: ${process.env.OTEL_SERVICE_NAME || 'nodejs-express-auto'}`);
    console.log(`Resource Attributes: ${process.env.OTEL_RESOURCE_ATTRIBUTES || '(none)'}`);
    console.log(`Traces Endpoint: ${describeEndpoint('TRACES')}`);
    console.log(`Metrics Endpoint: ${describeEndpoint('METRICS')}`);
    console.log(`Logs Endpoint: ${describeEndpoint('LOGS')}`);
    console.log('=====================================================');

    // Graceful shutdown (flushes pending spans, metrics and logs)
    process.on('SIGTERM', () => {
        sdk.shutdown()
            .then(() => console.log('OpenTelemetry SDK shut down'))
            .catch((error) => console.error('Error shutting down SDK', error))
            .finally(() => process.exit(0));
    });

    return sdk;
}

module.exports = { configureOpenTelemetry };
