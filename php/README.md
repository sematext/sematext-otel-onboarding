# PHP OpenTelemetry Examples

Laravel application examples with OpenTelemetry instrumentation for Sematext Cloud.

## Examples

| Environment | Auto-Instrumentation | Manual Instrumentation |
|-------------|----------------------|------------------------|
| **Baremetal** | [Laravel Auto](baremetal/auto-instrumentation/laravel/) | [Laravel Manual](baremetal/manual-instrumentation/laravel/) |
| **Docker** | [Laravel Auto](docker/auto-instrumentation/laravel/) | [Laravel Manual](docker/manual-instrumentation/laravel/) |
| **Kubernetes** | [Laravel Auto](kubernetes/auto-instrumentation/laravel/) | [Laravel Manual](kubernetes/manual-instrumentation/laravel/) |

**Auto-Instrumentation**: Traces ✅ Metrics ❌ Logs ✅ (zero code changes, `ext-opentelemetry` extension plus `opentelemetry-auto-laravel`; Laravel `Log::` calls are exported as OTLP logs, and auto-laravel records no metrics)

**Manual Instrumentation**: Traces ✅ Metrics ✅ Logs ✅ (full control, custom spans, OTLP log records; SDK packages only, no extension needed)

**Versions**: Laravel 13, PHP 8.3+ (Docker images use `php:8.5-cli`), `ext-opentelemetry` 1.5.0, `opentelemetry-auto-laravel` 1.12+, OpenTelemetry PHP SDK 1.x.

## Resources

- [OpenTelemetry PHP Documentation](https://opentelemetry.io/docs/languages/php/)
- [OpenTelemetry PHP Auto-Instrumentation](https://opentelemetry.io/docs/zero-code/php/)
- [Sematext Agent Documentation](https://sematext.com/docs/agents/sematext-agent/opentelemetry/)
