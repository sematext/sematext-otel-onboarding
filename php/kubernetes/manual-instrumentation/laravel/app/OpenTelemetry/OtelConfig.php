<?php

namespace App\OpenTelemetry;

use OpenTelemetry\API\Common\Time\Clock;
use OpenTelemetry\API\Trace\Propagation\TraceContextPropagator;
use OpenTelemetry\Context\ScopeInterface;
use OpenTelemetry\Contrib\Otlp\LogsExporter;
use OpenTelemetry\Contrib\Otlp\MetricExporter;
use OpenTelemetry\Contrib\Otlp\SpanExporter;
use OpenTelemetry\SDK\Common\Attribute\Attributes;
use OpenTelemetry\SDK\Common\Export\Http\PsrTransportFactory;
use OpenTelemetry\SDK\Logs\LoggerProvider;
use OpenTelemetry\SDK\Logs\Processor\BatchLogRecordProcessor;
use OpenTelemetry\SDK\Metrics\MeterProvider;
use OpenTelemetry\SDK\Metrics\MetricReader\ExportingReader;
use OpenTelemetry\SDK\Metrics\TemporalityPreference;
use OpenTelemetry\SDK\Resource\Detectors\Environment;
use OpenTelemetry\SDK\Resource\Detectors\Service;
use OpenTelemetry\SDK\Resource\ResourceInfo;
use OpenTelemetry\SDK\Resource\ResourceInfoFactory;
use OpenTelemetry\SDK\Sdk;
use OpenTelemetry\SDK\Trace\SpanProcessor\BatchSpanProcessor;
use OpenTelemetry\SDK\Trace\TracerProvider;
use OpenTelemetry\SemConv\Attributes\ServiceAttributes;

class OtelConfig
{
    // Fallbacks only: OTEL_SERVICE_NAME and OTEL_RESOURCE_ATTRIBUTES win when set.
    private const DEFAULT_SERVICE_NAME = 'php-laravel-k8s-manual';
    private const DEFAULT_SERVICE_VERSION = '1.0.0';

    // Fallbacks only: the OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT variables win when set.
    private const DEFAULT_TRACES_ENDPOINT = 'http://sematext-agent.sematext.svc.cluster.local:4338/v1/traces';
    private const DEFAULT_METRICS_ENDPOINT = 'http://sematext-agent.sematext.svc.cluster.local:4318/v1/metrics';
    private const DEFAULT_LOGS_ENDPOINT = 'http://sematext-agent.sematext.svc.cluster.local:4328/v1/logs';

    private const CONTENT_TYPE = 'application/x-protobuf';

    private static ?ScopeInterface $scope = null;

    public static function configure(): void
    {
        if (self::$scope !== null) {
            return;
        }

        // Per-signal endpoints are used verbatim, as the OpenTelemetry spec requires,
        // so they must already include the signal path (/v1/traces, /v1/metrics, /v1/logs).
        $tracesEndpoint = env('OTEL_EXPORTER_OTLP_TRACES_ENDPOINT', self::DEFAULT_TRACES_ENDPOINT);
        $metricsEndpoint = env('OTEL_EXPORTER_OTLP_METRICS_ENDPOINT', self::DEFAULT_METRICS_ENDPOINT);
        $logsEndpoint = env('OTEL_EXPORTER_OTLP_LOGS_ENDPOINT', self::DEFAULT_LOGS_ENDPOINT);

        $resource = self::resource();
        $transportFactory = PsrTransportFactory::discover();
        $clock = Clock::getDefault();

        // Traces
        $tracerProvider = TracerProvider::builder()
            ->addSpanProcessor(new BatchSpanProcessor(
                new SpanExporter($transportFactory->create($tracesEndpoint, self::CONTENT_TYPE)),
                $clock,
            ))
            ->setResource($resource)
            ->build();

        // Metrics. Sematext stores sums as reported, so counters and histograms are sent as
        // deltas. A directly constructed MetricExporter does not read
        // OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE, so delta is set here.
        $meterProvider = MeterProvider::builder()
            ->addReader(new ExportingReader(
                new MetricExporter(
                    $transportFactory->create($metricsEndpoint, self::CONTENT_TYPE),
                    TemporalityPreference::delta(),
                ),
            ))
            ->setResource($resource)
            ->build();

        // Logs
        $loggerProvider = LoggerProvider::builder()
            ->addLogRecordProcessor(new BatchLogRecordProcessor(
                new LogsExporter($transportFactory->create($logsEndpoint, self::CONTENT_TYPE)),
                $clock,
            ))
            ->setResource($resource)
            ->build();

        // Register the providers globally (Globals::tracerProvider() and friends).
        // setAutoShutdown(true) flushes and shuts the providers down when the request ends.
        self::$scope = Sdk::builder()
            ->setTracerProvider($tracerProvider)
            ->setMeterProvider($meterProvider)
            ->setLoggerProvider($loggerProvider)
            ->setPropagator(TraceContextPropagator::getInstance())
            ->setAutoShutdown(true)
            ->buildAndRegisterGlobal();

        register_shutdown_function(static function (): void {
            self::$scope?->detach();
            self::$scope = null;
        });

        $serviceName = $resource->getAttributes()->get(ServiceAttributes::SERVICE_NAME);
        error_log("OpenTelemetry configured: service={$serviceName}, traces={$tracesEndpoint}, metrics={$metricsEndpoint}, logs={$logsEndpoint}");
    }

    /**
     * Resource from the SDK's standard detection (OTEL_SERVICE_NAME, OTEL_RESOURCE_ATTRIBUTES,
     * host, process, SDK info). The hardcoded service name and version apply only when the
     * environment does not set them.
     */
    private static function resource(): ResourceInfo
    {
        $fallback = ResourceInfo::create(Attributes::create([
            ServiceAttributes::SERVICE_NAME => self::DEFAULT_SERVICE_NAME,
            ServiceAttributes::SERVICE_VERSION => self::DEFAULT_SERVICE_VERSION,
        ]));

        return ResourceInfoFactory::defaultResource()
            ->merge($fallback)
            ->merge((new Environment())->getResource())
            ->merge((new Service())->getResource());
    }
}
