# PHP Laravel - Manual Instrumentation (Baremetal)

This example demonstrates manual OpenTelemetry instrumentation for a PHP Laravel application running on a local machine (baremetal).

## Telemetry Data

| Type | Supported | Notes |
|--------|-----------|-------|
| **Traces** | ✅ | Manual span creation with full control |
| **Metrics** | ✅ | Manual metric creation |
| **Logs** | ✅ | OTLP log records emitted through the SDK LoggerProvider, with trace correlation |

## Prerequisites

- PHP 8.3+ installed (Laravel 13 requires 8.3; 8.5 recommended)
- Composer installed
- Sematext Agent running on localhost
- Sematext Apps created (Tracing, Monitoring, Logs)

## Quick Start

The manual example uses only the OpenTelemetry API, SDK and OTLP exporter packages. It does not need the `ext-opentelemetry` extension or `opentelemetry-auto-laravel`, so no automatic spans are created next to the manual ones.

### 1. Install Dependencies and Configure Laravel

```bash
composer install
cp .env.example .env
php artisan key:generate
```

`.env.example` keeps sessions and cache in memory (`SESSION_DRIVER=array`, `CACHE_STORE=array`) and sends Laravel logs to stderr (`LOG_CHANNEL=stderr`), so no database is needed. `key:generate` writes a fresh `APP_KEY` into `.env`.

### 2. Configure Environment

Set environment variables for OpenTelemetry:

```bash
export OTEL_SERVICE_NAME=php-laravel-baremetal-manual
export OTEL_RESOURCE_ATTRIBUTES=service.version=1.0.0
export OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=http://localhost:4338/v1/traces
export OTEL_EXPORTER_OTLP_METRICS_ENDPOINT=http://localhost:4318/v1/metrics
export OTEL_EXPORTER_OTLP_LOGS_ENDPOINT=http://localhost:4328/v1/logs
```

**Note**: `app/OpenTelemetry/OtelConfig.php` uses each per-signal endpoint as-is, so it must include the `/v1/<signal>` path. The service name and version come from the SDK's standard resource detection (`OTEL_SERVICE_NAME`, `OTEL_RESOURCE_ATTRIBUTES`); the values hardcoded in `OtelConfig.php` are fallbacks only. Export these in the shell: `OtelConfig` runs before Laravel reads `.env`.

### 3. Install Sematext Agent (if not already installed)

Follow the [Sematext Agent Installation Guide](https://sematext.com/docs/agents/sematext-agent/installation/) for your operating system.

**Verify agent is running:**

```bash
sudo systemctl status sematext-agent
```

### 4. Configure Sematext Agent

**Enable OpenTelemetry with traces, metrics, and logs:**

```bash
# Enable all signals individually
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

# Add logs token
sudo /opt/spm/spm-monitor/bin/st-agent otel token-groups add \
  --token-group "my-otel-group" \
  --type logs \
  --token "YOUR_LOGS_TOKEN"

# Add metrics token (optional)
sudo /opt/spm/spm-monitor/bin/st-agent otel token-groups add \
  --token-group "my-otel-group" \
  --type metrics \
  --token "YOUR_MONITORING_TOKEN"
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
php artisan serve --host=0.0.0.0 --port=8080 --no-reload
```

The application will start on port 8080. `--no-reload` makes `artisan serve` pass every exported variable to the PHP server process; without it, when `.env` exists and your `php.ini` puts environment variables into `$_ENV`, the `OTEL_*` variables can be dropped.

### 6. Generate Test Traffic

```bash
# Root endpoint
curl http://localhost:8080/

# User endpoint with nested spans
curl http://localhost:8080/users/123

# Slow endpoint with multiple spans
curl http://localhost:8080/slow

# Error endpoint with error tracking
curl http://localhost:8080/error
```

### 7. View in Sematext Cloud

1. **Traces**: Open your Sematext Tracing App to see custom spans
2. **Metrics**: Open your Sematext Monitoring App to see custom metrics
3. **Logs**: Open your Sematext Logs App to see the log records from `DemoController::emitLog()`, correlated with traces

## Creating Custom Spans

Manual instrumentation provides full control over span creation:

### Simple Span

```php
use OpenTelemetry\API\Globals;
use OpenTelemetry\API\Trace\SpanKind;
use OpenTelemetry\API\Trace\StatusCode;

$tracer = Globals::tracerProvider()->getTracer('my-app', '1.0.0');

$span = $tracer->spanBuilder('my-operation')
    ->setSpanKind(SpanKind::KIND_SERVER)
    ->startSpan();
$span->setAttribute('key', 'value');
$span->setStatus(StatusCode::STATUS_OK);
$span->end();
```

### Span with Scope (Recommended)

```php
$span = $tracer->spanBuilder('my-operation')
    ->startSpan();
$scope = $span->activate();

try {
    $span->setAttribute('key', 'value');
    // Your code here
    $span->setStatus(StatusCode::STATUS_OK);
} finally {
    $scope->detach();
    $span->end();
}
```

### Nested Spans

```php
$parentSpan = $tracer->spanBuilder('parent-operation')->startSpan();
$parentScope = $parentSpan->activate();

try {
    $childSpan = $tracer->spanBuilder('child-operation')->startSpan();
    $childScope = $childSpan->activate();

    try {
        $childSpan->setAttribute('child.attr', 'value');
        $childSpan->setStatus(StatusCode::STATUS_OK);
    } finally {
        $childScope->detach();
        $childSpan->end();
    }

    $parentSpan->setStatus(StatusCode::STATUS_OK);
} finally {
    $parentScope->detach();
    $parentSpan->end();
}
```

### Database Query Span

```php
$dbSpan = $tracer->spanBuilder('database.lookup')
    ->setSpanKind(SpanKind::KIND_CLIENT)
    ->startSpan();
$dbScope = $dbSpan->activate();

$dbSpan->setAttribute('db.system', 'postgresql');
$dbSpan->setAttribute('db.operation', 'SELECT');
$dbSpan->setAttribute('db.table', 'users');
$dbSpan->setAttribute('user.id', $userId);

// ... database operation ...

$dbSpan->setStatus(StatusCode::STATUS_OK);
$dbScope->detach();
$dbSpan->end();
```

### Error Handling

```php
try {
    // Your code
    $span->setStatus(StatusCode::STATUS_OK);
} catch (\Throwable $e) {
    $span->recordException($e);
    $span->setStatus(StatusCode::STATUS_ERROR, $e->getMessage());
}
```

## Emitting Logs

`DemoController::emitLog()` sends OTel log records through the LoggerProvider configured in `OtelConfig`. The SDK attaches the active span context, so each record carries the trace and span IDs:

```php
use OpenTelemetry\API\Globals;
use OpenTelemetry\API\Logs\LogRecord;
use OpenTelemetry\API\Logs\Severity;

Globals::loggerProvider()
    ->getLogger('my-app', '1.0.0')
    ->emit(
        (new LogRecord('User fetched'))
            ->setSeverityNumber(Severity::INFO)
            ->setSeverityText('INFO')
            ->setAttributes(['user.id' => $userId])
    );
```

## Creating Custom Metrics

### Counter Metric

```php
$meter = Globals::meterProvider()->getMeter('my-app', '1.0.0');

$requestCounter = $meter->createCounter(
    'http.server.requests',
    '1',
    'Total number of HTTP requests'
);

$requestCounter->add(1, ['endpoint' => '/', 'method' => 'GET']);
```

### Histogram Metric

```php
$requestDuration = $meter->createHistogram(
    'http.server.duration',
    'ms',
    'HTTP request duration'
);

$duration = (microtime(true) - $startTime) * 1000;
$requestDuration->record($duration, ['endpoint' => '/', 'method' => 'GET']);
```

### UpDownCounter Metric

```php
$activeRequests = $meter->createUpDownCounter(
    'http.server.active_requests',
    '1',
    'Number of active HTTP requests'
);

$activeRequests->add(1, ['endpoint' => '/']);   // Increment
$activeRequests->add(-1, ['endpoint' => '/']);  // Decrement
```

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `OTEL_SERVICE_NAME` | Yes | `php-laravel-baremetal-manual` | Service name (must match agent config) |
| `OTEL_RESOURCE_ATTRIBUTES` | No | `service.version=1.0.0` | Resource attributes, including the service version |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | Yes | `http://localhost:4338/v1/traces` | OTLP endpoint for traces, used as-is |
| `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT` | Yes | `http://localhost:4318/v1/metrics` | OTLP endpoint for metrics, used as-is |
| `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` | Yes | `http://localhost:4328/v1/logs` | OTLP endpoint for logs, used as-is |

`OtelConfig` always exports OTLP over HTTP with protobuf. Laravel settings (`APP_KEY`, `SESSION_DRIVER`, `CACHE_STORE`, `LOG_CHANNEL`) live in `.env`, created from `.env.example`.

**Metric temporality**: Sematext stores sums as reported, so `OtelConfig.php` passes `TemporalityPreference::delta()` to the `MetricExporter` and counters and histograms are sent as deltas. A directly constructed `MetricExporter` does not read `OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE`, so that variable has no effect here.

## Comparing with Auto-Instrumentation

| Feature | Auto-Instrumentation | Manual Instrumentation |
|---------|---------------------|----------------------|
| **Setup** | Install extension + packages | Install SDK packages, configure in code |
| **Code Changes** | None required | Explicit instrumentation |
| **Control** | Limited | Full control |
| **Span Attributes** | Automatic | Custom attributes |
| **Metrics** | None automatic | Custom metrics |
| **Logs** | Laravel `Log::` calls | Explicit OTel log records |
| **Overhead** | Slightly higher | Lower |
| **Best For** | Quick setup, standard apps | Custom logic, specific needs |

## Troubleshooting

### No Custom Spans Appearing

1. **Verify OpenTelemetry is initialized**:
   Check the console for the `OpenTelemetry configured: service=...` line

2. **Ensure spans are ended**:
   ```php
   $span->end();  // Always end your spans!
   ```

3. **Ensure scopes are detached**:
   ```php
   $scope->detach();  // Always detach scopes!
   ```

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
php artisan serve --host=0.0.0.0 --port=3000 --no-reload
```

### MissingAppKeyException

Run `cp .env.example .env && php artisan key:generate`.

## Next Steps

- **Try Auto**: See [Auto-Instrumentation baremetal example](../../auto-instrumentation/laravel/)
- **Add database**: Instrument PDO/MySQL queries
- **Deploy to Docker**: See [Docker example](../../../docker/manual-instrumentation/laravel/)
- **Deploy to Kubernetes**: See [Kubernetes example](../../../kubernetes/manual-instrumentation/laravel/)

## Resources

- [OpenTelemetry PHP Documentation](https://opentelemetry.io/docs/languages/php/)
- [OpenTelemetry PHP Manual Instrumentation](https://opentelemetry.io/docs/languages/php/instrumentation/)
- [Sematext Agent Documentation](https://sematext.com/docs/agents/sematext-agent/opentelemetry/)
