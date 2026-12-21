# PHP Laravel - Auto-Instrumentation (Baremetal)

This example demonstrates automatic OpenTelemetry instrumentation for a PHP Laravel application running on a local machine (baremetal).

## Telemetry Data

| Type | Supported | Notes |
|--------|-----------|-------|
| **Traces** | ✅ | Automatic HTTP and Laravel instrumentation |
| **Metrics** | ❌ | The metrics exporter is configured, but `opentelemetry-auto-laravel` 1.x records no metrics. Add your own meters via `Globals::meterProvider()` or see [manual instrumentation](../../manual-instrumentation/laravel/) |
| **Logs** | ✅ | Laravel `Log::` calls exported as OTLP log records by the auto-laravel LogWatcher, with trace correlation |

## Prerequisites

- PHP 8.3+ installed (Laravel 13 requires 8.3; 8.5 recommended)
- Composer installed
- OpenTelemetry PHP extension (`ext-opentelemetry`) 1.5.0 installed
- Sematext Agent running on localhost
- Sematext Apps created (Tracing, Logs, and optionally Monitoring)

## Quick Start

### 1. Install the OpenTelemetry PHP Extension

```bash
pecl install opentelemetry-1.5.0
```

Add to your `php.ini`:
```ini
extension=opentelemetry.so
```

Verify installation:
```bash
php -m | grep opentelemetry
```

### 2. Install Dependencies and Configure Laravel

```bash
composer install
cp .env.example .env
php artisan key:generate
```

`.env.example` keeps sessions and cache in memory (`SESSION_DRIVER=array`, `CACHE_STORE=array`) and sends Laravel logs to stderr (`LOG_CHANNEL=stderr`), so no database is needed. `key:generate` writes a fresh `APP_KEY` into `.env`.

### 3. Configure Environment

Set environment variables for OpenTelemetry:

```bash
export OTEL_PHP_AUTOLOAD_ENABLED=true
export OTEL_SERVICE_NAME=php-laravel-baremetal-auto
export OTEL_RESOURCE_ATTRIBUTES=service.version=1.0.0
export OTEL_TRACES_EXPORTER=otlp
export OTEL_METRICS_EXPORTER=otlp
export OTEL_LOGS_EXPORTER=otlp
export OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=http://localhost:4338/v1/traces
export OTEL_EXPORTER_OTLP_METRICS_ENDPOINT=http://localhost:4318/v1/metrics
export OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE=delta
export OTEL_EXPORTER_OTLP_LOGS_ENDPOINT=http://localhost:4328/v1/logs
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
```

**Note**: `OTEL_PHP_AUTOLOAD_ENABLED=true` is required for the PHP SDK to auto-bootstrap. Traces use port 4338, metrics port 4318, logs port 4328. Per-signal endpoints are used as-is, so they must include the `/v1/<signal>` path. Export these in the shell: the SDK starts before Laravel reads `.env`.

### 4. Install Sematext Agent (if not already installed)

Follow the [Sematext Agent Installation Guide](https://sematext.com/docs/agents/sematext-agent/installation/) for your operating system.

**Verify agent is running:**

```bash
sudo systemctl status sematext-agent
```

### 5. Configure Sematext Agent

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

### 6. Run the Application

```bash
php artisan serve --host=0.0.0.0 --port=8080 --no-reload
```

The application will start on port 8080. `--no-reload` makes `artisan serve` pass every exported variable to the PHP server process; without it, when `.env` exists and your `php.ini` puts environment variables into `$_ENV`, the `OTEL_*` variables can be dropped. The OpenTelemetry extension and auto-instrumentation packages automatically configure instrumentation based on environment variables.

### 7. Generate Test Traffic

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

### 8. View in Sematext Cloud

1. **Traces**: Open your Sematext Tracing App to see distributed traces
2. **Logs**: Open your Sematext Logs App to see the `Log::` messages from `DemoController`, correlated with traces

## How Auto-Instrumentation Works

### Automatic Instrumentation

The `open-telemetry/opentelemetry-auto-laravel` package automatically instruments:

- **HTTP**: Laravel request/response handling
- **Laravel**: Console commands, queues, Eloquent, cache and database queries (if used)
- **Logs**: Laravel log messages, exported as OTLP log records

No code changes required in your application logic!

### Configuration

The auto-instrumentation uses environment variables to configure OpenTelemetry:

- `OTEL_PHP_AUTOLOAD_ENABLED`: Must be `true` to enable SDK auto-bootstrap
- `OTEL_SERVICE_NAME`: Service name
- `OTEL_TRACES_EXPORTER`: Exporter type for traces (`otlp`)
- `OTEL_METRICS_EXPORTER`: Exporter type for metrics (`otlp`)
- `OTEL_LOGS_EXPORTER`: Exporter type for logs (`otlp`)
- `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`: Traces endpoint
- `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT`: Metrics endpoint
- `OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE`: Metric temporality (`delta`)
- `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT`: Logs endpoint
- `OTEL_EXPORTER_OTLP_PROTOCOL`: Protocol (http/protobuf)

### Adding Custom Attributes

While auto-instrumentation handles most tracing, you can add custom attributes:

```php
use OpenTelemetry\API\Trace\Span;

$span = Span::getCurrent();
$span->setAttribute('user.id', $userId);
$span->setAttribute('operation', 'get_user');
```

## Application Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/` | GET | Root endpoint - returns welcome message |
| `/users/<id>` | GET | Get user by ID (with custom span attributes) |
| `/slow` | GET | Slow endpoint - simulates 2s latency |
| `/error` | GET | Error endpoint - throws intentional error |
| `/health` | GET | Health check |
| `/ready` | GET | Readiness check |

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `OTEL_PHP_AUTOLOAD_ENABLED` | Yes | - | Must be `true` to enable SDK auto-bootstrap |
| `OTEL_SERVICE_NAME` | Yes | `php-laravel-baremetal-auto` | Service name (must match agent config) |
| `OTEL_RESOURCE_ATTRIBUTES` | No | `service.version=1.0.0` | Resource attributes, including the service version |
| `OTEL_TRACES_EXPORTER` | Yes | `otlp` | Exporter type for traces |
| `OTEL_METRICS_EXPORTER` | Yes | `otlp` | Exporter type for metrics |
| `OTEL_LOGS_EXPORTER` | Yes | `otlp` | Exporter type for logs |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | Yes | `http://localhost:4338/v1/traces` | OTLP endpoint for traces |
| `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT` | Yes | `http://localhost:4318/v1/metrics` | OTLP endpoint for metrics |
| `OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE` | Yes | `delta` | Send counters and histograms as deltas (Sematext stores sums as reported) |
| `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` | Yes | `http://localhost:4328/v1/logs` | OTLP endpoint for logs |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | No | `http/protobuf` | OTLP protocol |
| `PORT` | No | `8080` | Application port |

Laravel settings (`APP_KEY`, `SESSION_DRIVER`, `CACHE_STORE`, `LOG_CHANNEL`) live in `.env`, created from `.env.example`.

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

3. **Check application logs** for OpenTelemetry initialization messages

### Port Already in Use

Change the port:

```bash
php artisan serve --host=0.0.0.0 --port=3000 --no-reload
```

### Logs Not Appearing

1. Check `OTEL_LOGS_EXPORTER=otlp` and `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT=http://localhost:4328/v1/logs` are exported
2. Check the agent has logs enabled and a logs token in the token group
3. Only messages at or above Laravel's `LOG_LEVEL` (`debug` in `.env.example`) are exported

### MissingAppKeyException

Run `cp .env.example .env && php artisan key:generate`.

### Extension Not Found

Ensure `ext-opentelemetry` is installed:

```bash
pecl install opentelemetry-1.5.0
php -m | grep opentelemetry
```

## Comparing with Manual Instrumentation

| Feature | Auto-Instrumentation | Manual Instrumentation |
|---------|---------------------|----------------------|
| **Setup** | Install extension + packages | Configure SDK manually |
| **Code Changes** | None required | Explicit instrumentation |
| **Control** | Limited | Full control |
| **Span Attributes** | Automatic | Custom attributes |
| **Metrics** | None automatic | Custom metrics |
| **Logs** | Laravel `Log::` calls | Explicit OTel log records |
| **Overhead** | Slightly higher | Lower |
| **Best For** | Quick setup, standard apps | Custom logic, specific needs |

## Next Steps

- **Try Manual**: See [Manual Instrumentation baremetal example](../../manual-instrumentation/laravel/)
- **Add database**: Install PDO/MySQL instrumentation
- **Deploy to Docker**: See [Docker example](../../../docker/auto-instrumentation/laravel/)
- **Deploy to Kubernetes**: See [Kubernetes example](../../../kubernetes/auto-instrumentation/laravel/)

## Resources

- [OpenTelemetry PHP Documentation](https://opentelemetry.io/docs/languages/php/)
- [OpenTelemetry PHP Auto-instrumentation](https://opentelemetry.io/docs/zero-code/php/)
- [Sematext Agent Documentation](https://sematext.com/docs/agents/sematext-agent/opentelemetry/)
