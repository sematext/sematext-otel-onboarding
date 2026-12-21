using OpenTelemetry;
using OpenTelemetry.Exporter;
using OpenTelemetry.Logs;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

namespace DotnetApp.Services;

public static class OpenTelemetryConfig
{
    // Fallbacks only: OTEL_SERVICE_NAME and OTEL_RESOURCE_ATTRIBUTES override them.
    private const string DefaultServiceName = "dotnet-aspnetcore-baremetal-manual";
    private const string DefaultServiceVersion = "1.0.0";

    public static void Configure(IServiceCollection services)
    {
        // Per-signal endpoints are used verbatim (they must include the /v1/<signal> path).
        // Default ports match the Sematext Agent: traces 4338, metrics 4318, logs 4328.
        var tracesEndpoint = ResolveEndpoint("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT", "/v1/traces", "http://localhost:4338/v1/traces");
        var metricsEndpoint = ResolveEndpoint("OTEL_EXPORTER_OTLP_METRICS_ENDPOINT", "/v1/metrics", "http://localhost:4318/v1/metrics");
        var logsEndpoint = ResolveEndpoint("OTEL_EXPORTER_OTLP_LOGS_ENDPOINT", "/v1/logs", "http://localhost:4328/v1/logs");

        services.AddOpenTelemetry()
            .ConfigureResource(ConfigureResource)
            .WithTracing(tracing =>
            {
                tracing
                    .AddSource("DotnetApp.Manual")
                    .AddAspNetCoreInstrumentation(options =>
                    {
                        options.RecordException = true;
                        options.EnrichWithHttpRequest = (activity, httpRequest) =>
                        {
                            activity.SetTag("custom.http.instrumentation", "manual");
                        };
                        options.EnrichWithHttpResponse = (activity, httpResponse) =>
                        {
                            activity.SetTag("http.response.status_code", httpResponse.StatusCode);
                        };
                    })
                    .AddHttpClientInstrumentation(options =>
                    {
                        options.RecordException = true;
                    })
                    .AddOtlpExporter(options =>
                    {
                        options.Endpoint = new Uri(tracesEndpoint);
                        options.Protocol = OtlpExportProtocol.HttpProtobuf;
                    });
            })
            .WithMetrics(metrics =>
            {
                metrics
                    .AddMeter("DotnetApp.Manual")
                    .AddAspNetCoreInstrumentation()
                    .AddHttpClientInstrumentation()
                    .AddRuntimeInstrumentation()
                    .AddProcessInstrumentation()
                    .AddOtlpExporter(options =>
                    {
                        options.Endpoint = new Uri(metricsEndpoint);
                        options.Protocol = OtlpExportProtocol.HttpProtobuf;
                    });
            })
            .WithLogging(logging =>
            {
                logging.AddOtlpExporter(options =>
                {
                    options.Endpoint = new Uri(logsEndpoint);
                    options.Protocol = OtlpExportProtocol.HttpProtobuf;
                });
            });

        // Configure additional logging options
        services.Configure<OpenTelemetryLoggerOptions>(options =>
        {
            options.IncludeFormattedMessage = true;
            options.IncludeScopes = true;
            options.ParseStateValues = true;
        });

        // Build the same resource once to print the effective service identity.
        var resourceBuilder = ResourceBuilder.CreateEmpty();
        ConfigureResource(resourceBuilder);
        var attributes = resourceBuilder.Build().Attributes.ToDictionary(a => a.Key, a => a.Value);

        Console.WriteLine("=== OpenTelemetry Manual Instrumentation Configured ===");
        Console.WriteLine($"Service Name: {attributes.GetValueOrDefault("service.name")}");
        Console.WriteLine($"Service Version: {attributes.GetValueOrDefault("service.version")}");
        Console.WriteLine($"Traces Endpoint: {tracesEndpoint}");
        Console.WriteLine($"Metrics Endpoint: {metricsEndpoint}");
        Console.WriteLine($"Logs Endpoint: {logsEndpoint}");
        Console.WriteLine("=======================================================");
    }

    // Hardcoded service name and version first, then the standard environment
    // detector (OTEL_SERVICE_NAME, OTEL_RESOURCE_ATTRIBUTES), so env values win.
    private static void ConfigureResource(ResourceBuilder resource)
    {
        resource
            .AddService(serviceName: DefaultServiceName, serviceVersion: DefaultServiceVersion)
            .AddEnvironmentVariableDetector();
    }

    // A per-signal variable is used as-is. Only the generic OTEL_EXPORTER_OTLP_ENDPOINT
    // gets the signal path appended, as the OTLP exporter spec requires.
    private static string ResolveEndpoint(string signalVariable, string signalPath, string fallback)
    {
        var signalEndpoint = Environment.GetEnvironmentVariable(signalVariable);
        if (!string.IsNullOrWhiteSpace(signalEndpoint))
        {
            return signalEndpoint;
        }

        var baseEndpoint = Environment.GetEnvironmentVariable("OTEL_EXPORTER_OTLP_ENDPOINT");
        if (!string.IsNullOrWhiteSpace(baseEndpoint))
        {
            return baseEndpoint.TrimEnd('/') + signalPath;
        }

        return fallback;
    }
}
