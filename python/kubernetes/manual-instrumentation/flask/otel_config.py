import logging
import os

from opentelemetry import metrics, trace
from opentelemetry.exporter.otlp.proto.http.log_exporter import OTLPLogExporter
from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.flask import FlaskInstrumentor
from opentelemetry.instrumentation.logging.handler import LoggingHandler
from opentelemetry.instrumentation.requests import RequestsInstrumentor
from opentelemetry.logs import set_logger_provider
from opentelemetry.sdk.logs import LoggerProvider
from opentelemetry.sdk.logs.export import BatchLogRecordProcessor
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
from opentelemetry.sdk.resources import (
    SERVICE_NAME,
    SERVICE_VERSION,
    OTELResourceDetector,
    Resource,
)
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor

# Fallbacks only: OTEL_SERVICE_NAME and OTEL_RESOURCE_ATTRIBUTES win when set.
DEFAULT_SERVICE_NAME = 'python-flask-k8s-manual'
DEFAULT_SERVICE_VERSION = '1.0.0'

# Per-signal OTLP/HTTP endpoints, used verbatim (they already carry the /v1/<signal> path).
DEFAULT_TRACES_ENDPOINT = 'http://sematext-agent.sematext.svc.cluster.local:4338/v1/traces'
DEFAULT_METRICS_ENDPOINT = 'http://sematext-agent.sematext.svc.cluster.local:4318/v1/metrics'
DEFAULT_LOGS_ENDPOINT = 'http://sematext-agent.sematext.svc.cluster.local:4328/v1/logs'


def build_resource():
    """Hardcoded fallbacks, overridden by OTEL_SERVICE_NAME / OTEL_RESOURCE_ATTRIBUTES."""
    fallback = Resource.create({
        SERVICE_NAME: DEFAULT_SERVICE_NAME,
        SERVICE_VERSION: DEFAULT_SERVICE_VERSION,
    })
    return fallback.merge(OTELResourceDetector().detect())


def configure_opentelemetry():
    """Configure OpenTelemetry with manual instrumentation for Flask"""

    traces_endpoint = os.getenv('OTEL_EXPORTER_OTLP_TRACES_ENDPOINT', DEFAULT_TRACES_ENDPOINT)
    metrics_endpoint = os.getenv('OTEL_EXPORTER_OTLP_METRICS_ENDPOINT', DEFAULT_METRICS_ENDPOINT)
    logs_endpoint = os.getenv('OTEL_EXPORTER_OTLP_LOGS_ENDPOINT', DEFAULT_LOGS_ENDPOINT)

    resource = build_resource()

    # Configure Tracing
    trace_provider = TracerProvider(resource=resource)
    trace_exporter = OTLPSpanExporter(endpoint=traces_endpoint)
    trace_provider.add_span_processor(BatchSpanProcessor(trace_exporter))
    trace.set_tracer_provider(trace_provider)

    # Configure Metrics
    metric_exporter = OTLPMetricExporter(endpoint=metrics_endpoint)
    metric_reader = PeriodicExportingMetricReader(
        exporter=metric_exporter,
        export_interval_millis=60000  # Export every 60 seconds
    )
    meter_provider = MeterProvider(
        resource=resource,
        metric_readers=[metric_reader]
    )
    metrics.set_meter_provider(meter_provider)

    # Configure Logging
    logger_provider = LoggerProvider(resource=resource)
    log_exporter = OTLPLogExporter(endpoint=logs_endpoint)
    logger_provider.add_log_record_processor(BatchLogRecordProcessor(log_exporter))
    set_logger_provider(logger_provider)

    # Attach OTLP handler to root logger
    handler = LoggingHandler(level=logging.INFO, logger_provider=logger_provider)
    logging.getLogger().addHandler(handler)
    logging.getLogger().setLevel(logging.INFO)

    # Manual instrumentation: explicitly configure Flask instrumentation
    # This will be applied when Flask app is created
    FlaskInstrumentor().instrument()

    # Also instrument outgoing HTTP requests if needed
    RequestsInstrumentor().instrument()

    print('=== OpenTelemetry Manual Instrumentation Configured ===')
    print(f'Service Name: {resource.attributes.get(SERVICE_NAME)}')
    print(f'Service Version: {resource.attributes.get(SERVICE_VERSION)}')
    print(f'Traces Endpoint: {traces_endpoint}')
    print(f'Metrics Endpoint: {metrics_endpoint}')
    print(f'Logs Endpoint: {logs_endpoint}')
    print('=======================================================')

    return {
        'trace_provider': trace_provider,
        'meter_provider': meter_provider,
        'logger_provider': logger_provider
    }
