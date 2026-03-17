# BridgeCrux Canon

Prime directive: this file is the sole source of truth for the BridgeCrux bootstrap architecture.

## Non-generic perspective

BridgeCrux phase 1 is a capability-infrastructure monorepo for external cruxes. It does not host assistants, business workflows, memory stores, or orchestration frameworks yet. The bootstrap should ship only the workspaces already justified by the current use case:

- `services/bridgecrux-web`: HTTP-first web capability service
- `services/bridgecrux-browser`: HTTP-first browser capability service
- `packages/contracts`: shared request/response contracts plus runtime validators
- `packages/remote-client`: typed client for crux consumers

Future packages such as `core`, `channels`, `memory`, and `automation` are deferred until real reuse appears three times. They are documented here, not scaffolded as empty folders.

## Spec audit

### Keep

- Keep the monorepo approach.
- Keep assistants outside this repository.
- Keep web and browser as separate capability services.
- Keep a typed client package so callers feel library-first.
- Keep common contracts and machine-oriented documentation.

### Change

- Replace `pnpm` with `npm` workspaces because `npm` is installed locally and deterministic via `package-lock.json`.
- Replace broad placeholder-package scaffolding with only the two packages that already have immediate use.
- Replace docs sprawl with one root README plus this canon and [`agents/plan.md`](/Users/Baham/Documents/pre-nexuz/memecorp&starfish/bridgeclaw-test/bridgecrux/agents/plan.md).
- Replace future-service speculation with explicit deferral notes.

### Reject for phase 1

- Empty workspaces for `core`, `channels`, `memory`, `automation`, or `integrations`
- Multi-service expansion beyond web and browser
- Any assistant-specific state, identity, workflow, or persistence layer in BridgeCrux
- A browser implementation that pretends to be production-ready before a real driver is wired in

## Locality budget

`{files: <= 28 bootstrap files excluding generated lockfile, LOC/file: <= 500 soft / 800 hard, deps: prod 1, dev 2}`

Allowed dev dependencies:

- `typescript`
- `@types/node`

## Logic and behavior decisions

### A1. Authentication and authorization

- Auth method: API key header on service routes, health route exempt
- Header: `x-bridgecrux-key`
- User model location: no user model in phase 1; service-level caller identity is derived from API key presence only
- Permission enforcement point: request-entry guard inside each service HTTP handler
- Permission check pattern:

```ts
const apiKey = request.headers["x-bridgecrux-key"];
if (requiredKeys.length > 0 && !requiredKeys.includes(apiKey ?? "")) {
  throw new ContractError(401, "UNAUTHORIZED", "Missing or invalid BridgeCrux API key.");
}
```

### A2. Request flow and state management

- Entry point: HTTP routes only
- Request lifecycle: `read-request-id -> route-match -> auth-guard -> parse-json -> validate-contract -> execute-capability -> shape-envelope -> structured-log`
- State storage: no persistence in phase 1
- State location: none
- Transaction boundaries: per request

### A3. Error handling and recovery

- Error envelope format:

```ts
type ErrorEnvelope = {
  ok: false;
  error: {
    status: number;
    code: string;
    message: string;
    requestId: string;
    details?: Record<string, unknown>;
  };
};
```

- Validation tool: custom runtime validators in [`packages/contracts/src/index.ts`](/Users/Baham/Documents/pre-nexuz/memecorp&starfish/bridgeclaw-test/bridgecrux/packages/contracts/src/index.ts)
- Validation location: boundary/controller only
- Retry strategy: none inside services; callers own retries
- Fallback behavior on critical failure: return explicit error envelope, never silent degradation

### A4. Data contracts and schemas

- Schema definition tool: TypeScript types plus runtime validator functions
- Schema location: co-located in [`packages/contracts/src/index.ts`](/Users/Baham/Documents/pre-nexuz/memecorp&starfish/bridgeclaw-test/bridgecrux/packages/contracts/src/index.ts)
- Contract testing approach: example-based tests with `node:test`
- Main capability schema pattern:

```ts
export type FetchRequest = {
  url: string;
  format: "text" | "html";
  timeoutMs: number;
  maxBytes: number;
};

export function validateFetchRequest(input: unknown): FetchRequest {
  const body = asObject(input, "FetchRequest");
  return {
    url: asHttpUrl(body.url, "url"),
    format: asEnum(body.format, "format", ["text", "html"], "text"),
    timeoutMs: asInteger(body.timeoutMs, "timeoutMs", 1000, 30000, 10000),
    maxBytes: asInteger(body.maxBytes, "maxBytes", 1024, 1000000, 200000),
  };
}
```

### A5. Critical user journeys

- Primary happy path:
  `POST /v1/fetch -> handleFetchRoute() in services/bridgecrux-web/src/index.ts -> validateFetchRequest() in packages/contracts/src/index.ts -> fetchPage() in services/bridgecrux-web/src/index.ts -> ok() envelope -> caller via packages/remote-client/src/index.ts`
- First decision point:
  request auth in each service. Branches: `authorized -> continue` or `unauthorized -> 401 envelope`.
- Failure recovery example:
  upstream fetch timeout returns `504 UPSTREAM_TIMEOUT`; browser navigation timeout returns `504 BROWSER_TIMEOUT`.

## Interface decisions

BridgeCrux phase 1 has no end-user frontend. The interface is machine-oriented JSON plus concise Markdown docs.

### B1. Design foundation

- Base system: none, because phase 1 ships no UI
- Documentation style location: root [`README.md`](/Users/Baham/Documents/pre-nexuz/memecorp&starfish/bridgeclaw-test/bridgecrux/README.md)
- Why this choice: any bootstrap UI would be decorative scope that violates locality and file budget

### B2. Visual language

- Typography: repository-native Markdown only
- Color palette: none
- Motion: none

### B3. Component architecture

- Component pattern: HTTP route handlers and typed client methods, not visual components
- Example file path: [`services/bridgecrux-web/src/index.ts`](/Users/Baham/Documents/pre-nexuz/memecorp&starfish/bridgeclaw-test/bridgecrux/services/bridgecrux-web/src/index.ts)

### B4. Responsive strategy

- Not applicable in phase 1

### B5. Accessibility baseline

- Not applicable for runtime code; docs remain plain Markdown

## Architecture and operations decisions

### C1. Environment and configuration

- Environment files required:
  - `.env.example`
- Config loading library: none
- Config validation: fail-fast custom parsing at service boot
- Example env template lives in [`/.env.example`](/Users/Baham/Documents/pre-nexuz/memecorp&starfish/bridgeclaw-test/bridgecrux/.env.example)

### C2. Repository structure

```text
/
|-- agents/
|   |-- canon.md
|   `-- plan.md
|-- packages/
|   |-- contracts/
|   `-- remote-client/
|-- services/
|   |-- bridgecrux-browser/
|   `-- bridgecrux-web/
|-- .env.example
|-- .gitignore
|-- package.json
|-- README.md
`-- tsconfig.base.json
```

- File size limit: 400 LOC soft, 800 hard
- Max nesting depth: 4 directories

### C3. Dependency management

- Package manager: `npm`
- Lockfile: `package-lock.json`
- Dependency count budget: production 1, development 2
- Vanilla-first exceptions:
  - `typescript` for stable compile output
  - `@types/node` for Node 22 typing
  - `playwright` for the browser automation concern only

### C4. Build and development

- Build commands:
  - `npm install`
  - `npm run install:browser-runtime`
  - `npm run build`
  - `npm test`
  - `npm run dev:web`
  - `npm run dev:browser`
- Dev server ports: web `8787`, browser `8788`
- Hot reload: yes, via Node watch mode for local development
- Build tool: `tsc`
- Output directories: each workspace writes to `dist/`

### C5. Testing infrastructure

- Test framework: `node:test`
- Test file pattern: `src/index.test.ts`
- Test database approach: none
- Required test types:
  - Smoke: yes
  - Unit: yes
  - Integration: yes
  - E2E: limited to local HTTP path verification in phase 1
- Coverage target: behavior coverage on all route boundaries before adding more features

### C6. Logging and observability

- Logging library: built-in `console`
- Log format: JSON structured lines
- Log levels: `info`, `error`
- Correlation ID strategy: caller-provided `x-request-id` or generated UUID
- Example line:

```json
{"level":"info","service":"bridgecrux-web","requestId":"a2f7","method":"POST","path":"/v1/fetch","status":200,"durationMs":18,"msg":"request_complete"}
```

### C7. Security baseline

- Secrets management: environment variables only
- Input sanitization: boundary validation in contracts
- Injection prevention: no shell execution, no implicit HTML rendering, no browser automation by default
- CORS: not enabled in phase 1; services are server-to-server only
- Rate limiting: deferred to upstream gateway or reverse proxy

### C8. Git and version control

- Branch strategy: trunk with short-lived feature branches prefixed `codex/` when branches are created
- Commit message format: conventional commits preferred

### C9. Deployment and infrastructure

- Deployment target: Cloud Run first, plain container runtime second
- Deployment trigger: manual until CI is connected
- Environment parity: dev/prod identical at process level
- Infrastructure-as-code: none in bootstrap

### C10. CI/CD pipeline

- CI tool: GitHub Actions
- Pipeline stages: `install -> build -> test`
- Test execution in CI: all tests
- Deployment approval: none in bootstrap

## Deferred extraction list

Create these only after reuse is proven by at least three concrete consumers or features:

- `@bridgecrux/core`
- `@bridgecrux/channels`
- `@bridgecrux/memory`
- `@bridgecrux/automation`
- `@bridgecrux/integrations`

## Project-specific constitution

1. BridgeCrux remains capability infrastructure only until a real crux proves reusable orchestration seams.
2. Every new capability must arrive as a complete vertical slice: contract, handler, behavior, tests, and documentation in one pass.
3. Shared code lives in `packages/contracts` only when both services or the client need the exact same boundary logic.
4. Empty folders, placeholder workspaces, and speculative abstractions are regressions.
5. Browser capability must never impersonate readiness; unsupported operations return explicit `501` envelopes until the real driver is wired.
6. Runtime behavior must stay readable on first encounter by a human or another LLM without chasing hidden indirection.
