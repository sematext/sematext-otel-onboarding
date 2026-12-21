# End-to-End OpenTelemetry Examples

Multi-service examples demonstrating distributed tracing with **W3C trace context propagation** across the full request path: frontend → backend → "database". The point is to show what an end-to-end trace looks like in Sematext Cloud, not just a single-service span.

Each example here is intentionally minimal: one frontend, one (or more) backend services, the smallest amount of business logic needed to produce a multi-span trace tree.

## Examples

| Stack | Path |
|---|---|
| React + Express | [`react-express/`](react-express/) |

(More language combinations welcome. PRs appreciated.)

## Why these examples use the managed OTLP endpoint

The per-language single-service examples in this repo target the Sematext Agent flow: the service ships OTLP locally to a running Sematext Agent. That's the recommended path when you already run the agent for infrastructure monitoring.

The end-to-end examples use Sematext's **managed OTLP endpoint** instead, because a browser frontend has no local agent to talk to. The managed endpoint accepts cross-origin requests (it answers CORS preflights with `Access-Control-Allow-Origin: *` and allows the `X-API-TOKEN` and `Authorization` headers), so a browser could export to it directly. These examples still route browser spans through a same-origin proxy endpoint on their own backend, which forwards them to Sematext. The reason is the App token: with the proxy, the token stays on the server and never ships in the browser bundle. The backend → Sematext leg is the simplest with the managed endpoint (one URL, one header). The same proxy pattern works if you'd rather forward through a local agent: only the upstream URL changes.

This is a design choice for the demo, not a recommendation against the agent. Both flows are first-class.

## What "end-to-end" actually means here

Each example produces a single distributed trace per user action, with a span tree like:

```
user.interaction (frontend root span)
└── HTTP <method> /api/<endpoint> (frontend auto-instrumented fetch span)
    └── <method> /api/<endpoint> (backend auto-instrumented HTTP server span)
        └── db.query <table> (backend manual span)
```

The W3C `traceparent` header is the glue: the frontend's fetch instrumentation injects it on outbound HTTP requests, and the backend's auto-instrumentation reads it and attaches its spans to the correct parent.

## Browser export and CORS

Sematext's managed OTLP endpoint serves CORS, so a browser can POST OTLP spans to it directly. Doing that means putting the App token in the browser bundle, where anyone can read it. These examples avoid that by having the backend act as an OTLP proxy: the frontend POSTs to a same-origin endpoint on its own backend, which forwards to Sematext with the `X-API-TOKEN` header attached.

For production browser-side telemetry, the proxy pattern keeps the token private. Exporting directly from the browser also works if exposing a Tracing App token is acceptable for your use case.
