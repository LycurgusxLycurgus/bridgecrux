# BridgeCrux Plan

Locality budget: `{files: <= 28 bootstrap files excluding generated lockfile, LOC/file: <= 500 soft / 800 hard, deps: prod 1, dev 2}`

## Phase Zero: Context

### Environment matrix

- OS: Windows (`powershell`)
- Working directory: `C:\Users\Baham\Documents\pre-nexuz\memecorp&starfish\bridgeclaw-test\bridgecrux`
- Node: `v22.11.0`
- npm: `10.9.0`
- pnpm: not installed
- Git state: repository initialized, no commits yet
- External services: none required for bootstrap execution

### Non-functional requirements

- Cold start target: each service should boot in under 2 seconds locally
- Request latency target: local health and validation-only routes under 100 ms; local fetch route dominated by upstream latency
- Memory ceiling: no long-lived state; bootstrap services should stay process-local and stateless
- Reliability threshold: explicit error envelopes for all failures, no silent fallbacks
- Security boundary: API key guard for non-health routes when keys are configured
- Observability: structured JSON logs with correlation IDs on every request

### Constraints and assumptions

- We are bootstrapping a repo skeleton, not shipping the full final framework.
- `bridgecrux-web` must be immediately useful for fetch-style calls.
- `bridgecrux-browser` must be deployable with a real first driver.
- We will not create speculative package placeholders.

### Risks

- Over-scaffolding now would harden unstable abstractions.
- A fake browser implementation would mislead downstream cruxes.
- Adding extra dependencies now would make the bootstrap harder to reason about.

## Implementation block

Capability map:

- Shared contracts and validators
- Typed remote client for crux consumers
- Web service with health, fetch, and search slices
- Browser service with health and real Playwright snapshot slice
- Root documentation and CI/test wiring

Dependency map:

- `@bridgecrux/contracts` -> no internal dependencies
- `@bridgecrux/remote-client` -> depends on `@bridgecrux/contracts`
- `@bridgecrux/service-web` -> depends on `@bridgecrux/contracts`
- `@bridgecrux/service-browser` -> depends on `@bridgecrux/contracts`

Boundary map:

- HTTP caller -> service route boundary
- Service route -> contract validator boundary
- Web service -> upstream HTTP fetch boundary
- Typed client -> service response envelope boundary

Pass/fail criteria:

- PASS when all workspaces build, tests pass, services expose documented routes, and both services are deployable behind stable HTTP boundaries
- FAIL on any missing contract validation, missing structured envelopes, broken workspace build, or non-deployable service runtime

## Implementation-block breakdown

### C1: Foundation capability

Objective: create the minimal monorepo shape and shared contract layer.

Deliverable scope:

- Root `npm` workspace
- Shared TypeScript base config
- Shared contracts package
- Root README and env template

Implementation boundaries:

- Boundary A: raw JSON body -> validated contract object
- Boundary B: success or error outcome -> standardized envelope

Testscript:

- ID: `TS-C1-foundation`
- Objective: verify contracts build and validate inputs consistently
- Prerequisites: `npm install`
- Setup commands:
  - `npm run build`
- Run commands:
  - `npm test`
- Expected observations:
  - contracts workspace builds to `dist/`
  - validator tests pass
- Artifact capture points:
  - terminal build output
  - terminal test output
- Cleanup: none
- Known limitations: no real service routes yet

Observation checklist:

- environment details confirmed
- build/test commands executed exactly
- outputs match expected contract behavior
- reproducibility target: 3/3 local reruns once stable

Pass/fail gate:

- PASS if contracts package and root docs are usable
- FAIL if build graph or validation contract is unstable

### C2: Web service capability

Objective: ship a real consumable `bridgecrux-web` service for health and fetch.

Deliverable scope:

- HTTP server bootstrap
- API key guard
- `GET /health`
- `POST /v1/fetch`
- structured logs
- integration tests against a local upstream server

Implementation boundaries:

- Boundary A: `POST /v1/fetch` body -> validated `FetchRequest`
- Boundary B: upstream fetch result -> normalized `FetchResult`
- Structured error envelope: `{ status, code, message, requestId, details? }`

Testscript:

- ID: `TS-C2-web`
- Objective: verify health, auth, and fetch behavior end-to-end
- Prerequisites: `npm install`
- Setup commands:
  - `npm run build`
- Run commands:
  - `npm test`
- Expected observations:
  - health route returns capability metadata
  - unauthorized fetch returns 401 envelope
  - authorized fetch against local upstream returns normalized content
- Artifact capture points:
  - service test output
  - structured log lines in terminal
- Cleanup: stop local ephemeral servers
- Known limitations: search quality depends on the external Tavily Search API plan and quota

Observation checklist:

- exact request/response statuses captured
- request IDs present
- upstream timeout and invalid URL paths stay explicit

Pass/fail gate:

- PASS if a downstream crux can call fetch through the service boundary safely
- FAIL if fetch bypasses validation or returns inconsistent envelopes

### C3: Browser service capability

Objective: expose a real browser-service boundary with a first deployable Playwright runtime.

Deliverable scope:

- HTTP server bootstrap
- API key guard
- `GET /health`
- `POST /v1/browser/snapshot-url`
- real page navigation and snapshot extraction

Implementation boundaries:

- Boundary A: snapshot request body -> validated `BrowserSnapshotRequest`
- Boundary B: page navigation -> normalized snapshot envelope

Testscript:

- ID: `TS-C3-browser`
- Objective: verify the browser boundary is callable and honest
- Prerequisites: `npm install`
- Setup commands:
  - `npm run build`
- Run commands:
  - `npm test`
- Expected observations:
- health reports snapshot capability true
- unauthorized snapshot returns 401 envelope
- authorized snapshot returns real page title/text/html payload
- Artifact capture points:
  - browser test output
  - structured log lines in terminal
- Cleanup: stop local ephemeral server
- Known limitations: local tests require `npm run install:browser-runtime`

Observation checklist:

- browser runtime launches and closes deterministically
- page output is returned through the stable envelope

Pass/fail gate:

- PASS if downstream callers can integrate against a real browser snapshot contract now
- FAIL if the browser runtime cannot launch or return normalized output

### C4: Typed client and CI capability

Objective: make the services easy for other cruxes to consume and keep regressions visible.

Deliverable scope:

- `@bridgecrux/remote-client`
- typed methods for web and browser services
- local integration tests with mock HTTP server
- GitHub Actions workflow for build and test

Implementation boundaries:

- Boundary A: client method input -> HTTP JSON request
- Boundary B: service envelope -> typed return value or thrown remote error

Testscript:

- ID: `TS-C4-client`
- Objective: verify callers can use the services through one library surface
- Prerequisites: `npm install`
- Setup commands:
  - `npm run build`
- Run commands:
  - `npm test`
- Expected observations:
  - client sends API key header when configured
  - client surfaces remote envelope failures as typed exceptions
  - CI workflow command path matches local build/test path
- Artifact capture points:
  - client test output
  - workflow YAML
- Cleanup: stop mock HTTP server
- Known limitations: no retry layer in phase 1

Observation checklist:

- local client-to-server handshake validated
- CI runs same build/test commands as local workflow

Pass/fail gate:

- PASS if another crux can import one package and call both services
- FAIL if consumers must hand-roll envelopes or route URLs

## Regression rule

After each capability gate within the implementation-block:

- rerun all prior phase tests
- do not advance unless all pass

## Failure-at-tests rule

If, after two debug turns or more, tests still fail, create `agents/testscripts/failure_report.md` with:

- title
- severity
- implementation block
- debug scope
- reproduction steps
- observed behavior
- expected behavior
- artifact references
- current hypothesis
- required human follow-up

## Execution handoff

Execute the implementation block in one shot, then run the full test path:

1. `npm install`
2. `npm run build`
3. `npm test`
