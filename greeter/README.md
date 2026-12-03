# Greeter

A TypeScript HTTP server without dependencies. Node 24 runs `src/index.ts` directly, there is no build step.

`GET /` answers `<GREETING> from <VERSION>`, `GET /healthz` answers `ok`. Both values come from environment variables.

The image `lsxol/greeter` runs as two Deployments in `exercises`: `greeter-v1` (`hello from v1`) and `greeter-v2` (`hi from v2`). The log output reader calls `greeter-svc`. An HTTPRoute with that Service as its parent sends 75% of the requests to `greeter-svc-1` (v1) and 25% to `greeter-svc-2` (v2). The waypoint in the namespace applies the route.
