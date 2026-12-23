# Flarelens — Progress

Status snapshot, last reviewed **2026-11-04** against a read of the tree, the gate, and a live
probe of the deployed Worker (running version and response headers). See [README.md](README.md) for how to run the app; this file tracks where the
work stands.

**TL;DR** — Twenty-three sections, 34 API routes (32 under `/api/*`, plus `/health` and `/docs`), 1,516 tests green across 109 files, all type-checked, `tsc -b` clean, 0 lint errors and 0 warnings, `npm audit` clean.
**Deployed and live** at `flarelens.example.com`, behind Cloudflare Access, running in server
mode: the Worker holds a read-only `CF_API_TOKEN` and Access authenticates operators, so the UI
no longer asks for a token. Every section has been exercised against real account data through an
Access service token. Two halves were built from Cloudflare's docs before the token could read
them and have since been verified live: bot management (2026-09-27) and API Shield (2026-09-27).
Connector CPU/memory is the one feature still tested only against mocks — see Open issues.
`npm run verify:live` prints the running version, and the sidebar shows it. Deploys that changed the app, newest first: `3036c3bc`, 2026-12-23 (reusable-policy rows keep focus when sorted; before it the same day, `52200a11`: Policy Changes: snapshots and their comparison; before it the same day, `eedcf887`: dependency security updates; before it, 2026-12-15, `aa5eaba4`: creator and last change in the Tunnels list; before it the same day, `3c60fc19`: who created and last changed each tunnel; before it, 2026-11-11, `44c46868`: full per-rule WAF counts; Tunnel Map keeps an app's hostnames no tunnel serves; before it, 2026-11-10, `c14ac91a`: Tunnel Map rows keyed per Access app, every app on a tunnel hostname joined to it; before it, 2026-11-06, `e9c8999e`: budgets, coverage gaps, flags, slice-aware logs, chart by action, cache savings, emails hidden on every page; before it the same day, `3b835b01`: gateway settings, dynamic routes and refusal reasons from the AI Gateway REST API; before it the same day, `a9251d95`: hide names while presenting; Sankey tag column, latency colour, tour, PNG/SVG export, Blocked → AI Security link; before it the same day, `6c7778e5`: Sankey margins fitted to their labels; `a5925e16`: Sankey sizes by requests with the action column; 2026-11-05, `25b865ef`: Sankey action column; `d817d068`: Sankey columns and colours, band figures and a small-path cut-off, table view and CSV export; before it the same day, `26010d25`: Sankey band drill and change since the previous window; `b35e5903`: Sankey health colours, tap-to-pin traces and the untagged-gateway insight; before it the same day, `aacdabff`: AI Gateway user → gateway → model Sankey, chart axis labels scale with presentation text; before it the same day, `be6b68a9`: larger text in presentation mode; before it the same day, `59a89e1b`: AI Gateway fits a 1080p presentation screen, no float residue as untagged spend; before it the same day, `1f977c7a`: AI Gateway chart opens on spend; before it, `326b382b` on 2026-11-04: AI Gateway page laid out for a demo; before it the same day, `46b2b954`: AI Gateway cost and tokens per user; before it the same day, `61d851f8`: AI Gateway cost view: budget, forecast, granularity, chart types, donuts; before it the same day, `72fe6709`: AI Gateway spend by tag; before it the same day, `720c787b`: AI Gateway sessions, clients, provider names, spend line, active days, session health, prompt cache; before it the same day, `a9e33353`: page rotation in presentation mode; before it the same day, `662526be`: full-screen presentation mode on every page; before it the same day, `59db4f87`: AI Gateway timeframe buttons and stacked chart by gateway, model, Workers AI vs third-party; before it the same day, `19bcacaa`: AI Gateway overview and drill-down; before it, 2026-10-28, `1ba2856c`: Request Trace: every rule's action and collapsible condition, match credited to the right deployment; before it, 2026-10-27, `62f72dcb`: 7-day slice search, why each rule matched or not, a draft's reach, the rule across the zone, the client's timeline, OWASP and bot detail, managed-rule exception options, Markdown case report; before it the same day, `fc809574`: Request Trace and Why Blocked? merged into one false-positive / false-negative page; before it the same day, `c044627c`: added accounts, Why Was This Blocked?). Before it, 2026-09-28: full WAF counts from the groups dataset, timeouts, rulesets cache, AI-crawler finding, managed-rule overrides, Audit Log, Access Policy Tester. Each earlier deploy, and what
it carried, is recorded under Recently resolved; the performance baseline from `fe2564bb` stands:
`/api/data` 13.8s → 4.4s, `/api/access/tunnels` 12.7s → 4.0s (now ~5.2s with the connector reads),
`/api/pqc/report` 6.5s → 4.3s, uncached, measured in production.

**In `8bb29774` and `fe2564bb`:** the Zone Health section, access posture findings, a 60-second per-credential edge
cache on four configuration routes, PQC validation-record exclusion, the WAF wide-window warning, and
an allowlist test over every scoped route. Verified in production after deploy: Access gate 302,
repeat loads 4.0s → 0.05s on tunnels and PQC with `no-store` still sent to the browser, a
non-allowlisted account refused with 403, PQC down to 0 not-ready with 2 validation records excluded,
Zone Health with 0 findings and 8 certificate checks unknown pending the SSL scope. See the
2026-09-14 entry under Recently resolved.

Source lives at `bkrbybk-org/flarelens` (public). `wrangler.jsonc` carries placeholder account,
zone and Access ids; the real deployment config is the gitignored `wrangler.local.jsonc`, used by
`npm run deploy:live`. GitHub Actions runs the tests, lint, a
browser smoke test of every page and `npm audit` on every branch push, and `deploy:live` refuses a
commit they have not passed (README, "Releasing a change"); there is no deploy job, deliberately — see the note under Recently resolved.
---

## Sections

Twenty-three sections, grouped in the sidebar by Cloudflare product area:

| Group | Routes |
|---|---|
| Zero Trust | `#/access`, `#/groups`, `#/access-tester`, `#/access-usage`, `#/tunnels`, `#/gateway`, `#/gateway-policies` |
| Security | `#/waf`, `#/ai-security`, `#/request`, `#/pqc`, `#/zone-health`, `#/dns`, `#/bots`, `#/shields` |
| Performance | `#/cache` |
| Developer Platform | `#/workers`, `#/workers-ai`, `#/ai-gateway`, `#/cost` |
| Audit | `#/findings`, `#/changes`, `#/audit` |

Beyond the sections: a command palette (⌘K), saved views per account, a light/dark/system theme,
full-screen presentation mode with page rotation,
and the API documentation at `/docs` (Swagger UI over `GET /api/openapi.json`), linked from the
sidebar footer.

All time-windowed sections share one range picker in the top bar (`hooks/useTimeRange.ts`),
stored in minutes and clamped per section to whatever its upstream dataset allows — Access Usage
to 7 days, Cache to 24h/7d/30d, WAF to the Worker's own bounds.

The analytics sections that read login, Gateway or AI telemetry are **aggregate only**: the
datasets expose `userUuid`, `email`, `ipAddress` and `deviceId`, and none of them are queried.
Tests assert those field names never appear in an outgoing GraphQL document.

The one place prompt content is shown is the AI Security events table, and it is decrypted in the
browser with a payload-logging private key the operator supplies per session — never stored, never
sent to the Worker, which only ever handles ciphertext.

---

## Architecture

### Request flow

```
browser ──► Worker (Hono, src/index.ts → src/routes/*) ──► api.cloudflare.com
              │                              (REST + GraphQL)
              └─► ASSETS binding ──► web/dist (Vite build)
```

`assets.run_worker_first: true` means the Worker sees every request first, so security headers and CSP land on the HTML document too — not just API responses.

Credentials resolve at one choke point, [src/lib/auth.ts](src/lib/auth.ts). A request carrying
`Authorization: Bearer` is BYOT: the Worker forwards that token upstream within the same
invocation and holds nothing. A request without one is server mode, which this deployment uses:
the Worker's own read-only `CF_API_TOKEN` secret is used, but only after a Cloudflare Access JWT
verifies and only for accounts and zones on the deploy-time allowlist. A Bearer header always
wins, so a caller's own token can never be silently upgraded to the bound one.

Storage is therefore not quite "nothing": a `CF_API_TOKEN` secret (no KV, no D1), and the AI
Security layer writes per-zone results to the edge Cache API, namespaced by a SHA-256 fingerprint
of the calling token — see the P2 entry below.

### API routes ([src/routes/](src/routes/), registered in order by [src/index.ts](src/index.ts))

| Route | Scope | Consumed by |
|---|---|---|
| `GET /health` | — | uptime checks |
| `GET /api/accounts` | account | connect screen, account switcher |
| `GET /api/zones` | account | zone picker (WAF, Cache, AI Security). Edge-cached |
| `GET /api/data` | account | Access Applications, Access Groups, Findings. Policies come from the apps list payload, which embeds them; per-app policy fetches happen only for apps missing the field |
| `POST /api/waf/events` | account or zone | WAF Analytics (firewallEventsAdaptive, cursor-paginated 5×10k, deduped) |
| `GET /api/waf/rulesets` | account or zone | WAF Analytics (ruleset metadata) |
| `POST /api/cache/analyze` | zone | Cache Rules (rules + GraphQL analytics + attribution + insights) |
| `GET /api/config` | — | SPA bootstrap: credential mode, allowlisted accounts, running version. Answers `byot` rather than 401 when the Access gate does not pass, so an unauthenticated caller learns nothing about the deployment |
| `POST /api/ai-security/analyze` | account or zone | AI Security (one fan-out builds every panel) |
| `POST /api/access/usage` | account | Access Usage. Upstream caps this dataset at 1 week |
| `POST /api/request/trace` | account or zone | Request Trace — Ray ID lookup across zones in 7-day slices, schema-driven field selection |
| `POST /api/request/context` | zone | Request Trace — a draft's reach, the deciding rule across the zone, the client's ±1 h timeline |
| `GET /api/pqc/report` | account (optional zone) | PQC Readiness — zones, their TLS settings, and every A/AAAA/CNAME record classified per TLS leg. Underscore-prefixed validation records are excluded and counted. Edge-cached |
| `GET /api/dns/records` | account (optional zone) | DNS Records — every record across the account's zones, with `origin-exposed` (public IP, DNS-only, proxiable) and `internal-address` (private IP, DNS-only) flags; a zone whose read fails is listed with its reason. Edge-cached |
| `GET /api/bots/report` | account (optional zone) | Rate Limits & Bots — `http_ratelimit` entrypoint rules (account + zones; 404 is a real zero, 403 is unknown) and per-zone `bot_management` settings with inferred plan tier and findings. Edge-cached |
| `GET /api/zone-health/report` | account (optional zone) | Zone Health — certificate expiry across edge packs, custom certificates and Origin CA (each degrading on its own permission), plus DNS hygiene: dangling tunnel and external CNAMEs, DNS-only origins, duplicates. Edge-cached |
| `GET /api/access/tunnels` | account | Tunnel Map — joins Access apps, their policies (reusable ones resolved), tunnel ingress rules and private routes. Tunnel-side reads start without waiting for the apps. Edge-cached |
| `POST /api/gateway/usage` | account | Gateway Usage (DNS resolver + Gateway HTTP) |
| `GET /api/workers/scripts` | account | Workers Analytics filter — needs `Workers Scripts: Read`, degrades if absent |
| `POST /api/workers/metrics` | account | Workers Analytics; also half of Cost & Usage |
| `POST /api/workers-ai/usage` | account | Workers AI; also half of Cost & Usage |
| `GET /api/gateway/policies` | account | Gateway Policies — the account's Gateway rules in enforcement order (DNS resolver → DNS → network → HTTP), with findings. Edge-cached |
| `GET /api/shields/report` | account (optional zone) | Page & API Shield — Page Shield status, scripts, connections and policies, and API Shield endpoints, schema validation and session identifiers, each read degrading on its own. Edge-cached |
| `GET /api/tunnels/:tunnelId/metrics` | account | Connector CPU/memory from a metrics endpoint named only in the `TUNNEL_METRICS` secret, never in the request; 404 when the tunnel has none |
| `GET /api/policy-config` | account | Policy Changes — every custom ruleset rule, Gateway rule and list, whole, with an `error` on each part that could not be read. Header values fingerprinted. Not cached, not stored |
| `POST /api/audit/logs` | account | Audit Log — Cloudflare's v2 account audit log for a window of up to 30 days, paged by cursor to 5,000 events. Actor IPs and request/response bodies are withheld. Not cached |
| `GET /api/openapi.json` | — (auth required) | OpenAPI 3.0.3 document for every route, server URL taken from the request |
| `GET /docs` | — (auth required) | Swagger UI, self-hosted; the one path whose CSP adds `'unsafe-inline'` to `style-src` |
| `POST /api/ai-gateway/usage` | account | AI Gateway overview and drill-down (requests, tokens, spend, errors, cache, p50/p95, previous window, breakdowns by gateway/provider/model/user/client/status, sessions and session health, prompt cache, latest requests; optional `filter` (gateway, provider, model, user) and `tag` — a metadata key, refused when it names people or single items, email values reduced to their domain). Field names resolved from the live schema — see [src/lib/ai-gateway.ts](src/lib/ai-gateway.ts) |
| `app.all("*")` | — | static asset fallback |

All `/api/*` responses carry `Cache-Control: no-store`. Invalid IDs → 400, missing/bad token →
401, token lacking a scope → 403 (the client shows it in place; only a 401 ends the session),
disallowed account or zone → 403 before any upstream call, upstream failure → 502.

**Edge cache.** `/api/zones`, `/api/access/tunnels`, `/api/pqc/report`, `/api/zone-health/report`,
`/api/dns/records`, `/api/bots/report`, `/api/gateway/policies`, `/api/shields/report` and `/api/waf/rulesets` are held in
the Worker's Cache API for 60 seconds ([src/lib/edge-cache.ts](src/lib/edge-cache.ts)). The key is the auth mode, a
SHA-256 fingerprint of the *resolved* credential, the path and only the already-validated params, and it is
consulted only after auth, validation and the allowlist have all passed. Only `success: true` 200s are stored.
The top bar's Sync sends `X-Flarelens-Fresh: 1`, which bypasses and refreshes the entry; a mount or account
switch takes the cached read. Pages served from cache say so with the clock time it was cached. Browser
responses stay `no-store`.

Every route that takes a time window parses both bounds into ISO instants and re-emits them
through `toISOString()`. That is the injection boundary: the bounds are interpolated into GraphQL
documents, so no caller text reaches a query.

`/api/waf/rulesets` fetches its scopes (account + one per zone) with bounded concurrency, each into its own map, then merges them in original scope order — so zone entries still override account entries for the same rule id regardless of which request finishes first.

### Modules

| Path | Role |
|---|---|
| [src/index.ts](src/index.ts), [src/routes/](src/routes/) | Entry point (app, security-header middleware, route registration in order, asset fallback) and one module per area exporting `register<Area>Routes` |
| [src/http.ts](src/http.ts), [src/env.ts](src/env.ts), [src/cf-types.ts](src/cf-types.ts) | Shared route helpers (`validHexId`, cache headers, `SECURITY_HEADERS`, `securityHeadersFor` with the `/docs` CSP exception), the `Env`/`App` types, Cloudflare shapes shared between routes |
| [src/lib/cf-rest.ts](src/lib/cf-rest.ts) | The one Cloudflare REST client: `upstreamFetch` (25s limit; a timeout becomes a 504 in Cloudflare's error shape), `CF_API_BASE`, `authHeaders`, `fetchCloudflare`/`fetchCloudflareAll`, paginated `restList`, bounded `mapWithConcurrency` |
| [src/openapi.ts](src/openapi.ts) | OpenAPI 3.0.3 document builder — 3.0 because API Shield rejects 3.1; tests pin it against Hono's own route table |
| [src/lib/policy-config.ts](src/lib/policy-config.ts) | The rules half of a policy snapshot: per-scope ruleset reads, every failure named |
| [web/src/lib/snapshots/](web/src/lib/snapshots/) | Policy snapshots: `capture`, `store` (IndexedDB), `diff` (the comparison), `redact` (single source, also run by the Worker) |
| [src/lib/audit-log.ts](src/lib/audit-log.ts) | Account audit log: cursor-paged v2 read capped at 5,000 events; IPs and bodies withheld; dashboard analytics queries flagged read-only |
| [src/lib/dns-records.ts](src/lib/dns-records.ts) | DNS Records: flattened records, `origin-exposed` / `internal-address` flags, per-zone errors kept |
| [src/lib/ratelimit-bot.ts](src/lib/ratelimit-bot.ts) | Rate-limit entrypoint rules (404 = real zero, 403 = unknown) and bot management settings with plan-tier inference and findings |
| [src/lib/gateway-policies.ts](src/lib/gateway-policies.ts) | Gateway rules by enforcement stage and precedence, terminating actions per type, findings |
| [src/lib/shields.ts](src/lib/shields.ts) | Page Shield and API Shield reads, each degrading on its own (missing scope vs not entitled vs unavailable), findings |
| [src/lib/tunnel-metrics.ts](src/lib/tunnel-metrics.ts), [src/lib/cloudflared-version.ts](src/lib/cloudflared-version.ts) | Connector metrics from deploy-configured targets only (https, no IP/localhost, 5s, no redirects, 2 MB cap, strict Prometheus parser); latest `cloudflared` release from GitHub, cached 1h, `YYYY.M.P` compare |
| [src/lib/waf-meta.ts](src/lib/waf-meta.ts) | Flattens rulesets (account + zone scopes, managed `execute` targets, custom firewall entrypoint) into a rule-id/ref keyed map |
| [src/lib/cache-analysis.ts](src/lib/cache-analysis.ts) | Cache GraphQL queries, last-match attribution, insights, A–F health grade, labeled mock fallback |
| [src/lib/cache-cf-types.ts](src/lib/cache-cf-types.ts) | Cloudflare REST/GraphQL response shapes for the cache path |
| [src/lib/auth.ts](src/lib/auth.ts) | Credential resolution for every route: Access JWT verification against the team JWKS, BYOT-wins precedence, account/zone allowlist |
| [src/lib/access-usage.ts](src/lib/access-usage.ts) | Access login telemetry; folds success/failure rows and resolves app/IdP uuids to names |
| [src/lib/gateway-usage.ts](src/lib/gateway-usage.ts) | Gateway DNS + HTTP telemetry; conservative block classification, multi-value category handling |
| [src/lib/access-tunnels.ts](src/lib/access-tunnels.ts) | Tunnel Map: joins Access apps, tunnel ingress and private routes, and classifies each destination's origin kind |
| [src/lib/pqc.ts](src/lib/pqc.ts) | Post-quantum readiness: zone TLS settings + DNS inventory + tunnel and Worker origins, classified into two legs and one verdict, plus `gradeCipher`/`summariseCiphers` for the zone's TLS 1.0–1.2 suite list. `buildPqcReport` is pure and carries the classification rules |
| [src/lib/pqc-adoption.ts](src/lib/pqc-adoption.ts) | Measured post-quantum adoption: introspects `httpRequestsAdaptiveGroups` for a key-exchange dimension, matched by shape rather than one spelling, then reports per-hostname adoption or states why it cannot. A cipher or protocol dimension deliberately does not match |
| [src/lib/zone-health.ts](src/lib/zone-health.ts) | Certificate expiry (managed packs held to 7 days since they should renew themselves, custom 14/30, Origin CA 30; a pack that never issued is a finding) and DNS hygiene. Dangling means NXDOMAIN from DNS-over-HTTPS and nothing else; any other outcome is unknown. Tunnel CNAMEs are checked against the account tunnel list, domain-validation targets are skipped and counted, lookups capped at 200 per report |
| [src/lib/edge-cache.ts](src/lib/edge-cache.ts) | `cacheKey` and `withEdgeCache`: the tenant-isolated 60s cache described under API routes. A malformed entry is a miss, a cache failure falls through to a live read |
| [web/src/lib/edge-cache-caption.ts](web/src/lib/edge-cache-caption.ts) | The one sentence that tells a reader their data came from cache. States the clock time it was cached, not an age — an age is computed once at render and is untrue a few minutes later |
| [src/lib/request-trace.ts](src/lib/request-trace.ts) | Ray ID forensics: schema-swept field selection, adaptive retry around per-zone entitlements and Cloudflare's field ceiling, the window searched in 7-day slices newest first |
| [src/lib/request-context.ts](src/lib/request-context.ts) | A traced request's surroundings: a draft's reach, the deciding rule across the zone, the client's ±1 h timeline; request values sent as GraphQL variables |
| [src/lib/waf-aggregates.ts](src/lib/waf-aggregates.ts) | Full, sample-adjusted WAF counts from `firewallEventsAdaptiveGroups`: by action, time series, top countries |
| [src/lib/workers-analytics.ts](src/lib/workers-analytics.ts) | Workers invocation metrics; script list degrades when the scope is absent |
| [src/lib/workers-ai.ts](src/lib/workers-ai.ts) | Workers AI inference metrics; folds rows split by `errorCode` |
| [src/lib/ai-gateway.ts](src/lib/ai-gateway.ts) | AI Gateway proxy usage across four `aiGateway*AdaptiveGroups` datasets. Dataset, dimension and aggregate names are **resolved from the live schema at runtime** (`resolveAiGatewayFields`, 10-minute module cache) and the response carries the `candidates` it chose between, so a wrong resolution is diagnosable rather than a confident zero. The requests dataset is load-bearing (throws on failure); errors/cache/spend degrade independently, each reporting `{ available, reason }` |
| [web/src/features/ai-gateway/](web/src/features/ai-gateway/) | `insights` ("At a glance"), `stack` (chart buckets, top keys + Other, accumulation, budget pro-rating, month forecast), `UsageChart` (columns stacked or grouped, line, area, budget line, spend axis), `DonutPanel` (share donuts) |
| [src/lib/ai-sec/](src/lib/ai-sec/) | AI Security: zone fan-out, schema-capability probing, per-token edge caching of the **aggregate half only** (rows are never cached), and the `buildDashboard` aggregation |
| [web/src/hooks/useTimeRange.ts](web/src/hooks/useTimeRange.ts) | Shared analytics window in minutes, hash-synced, clamped per section |
| [web/src/components/chart/ChartHover.tsx](web/src/components/chart/ChartHover.tsx) | Hover readout for every inline-SVG chart: bucket hit-testing and measured, clamped placement |
| [web/src/features/ai-security/matchedData.ts](web/src/features/ai-security/matchedData.ts) | HPKE decryption of logged prompts. Browser-only; the key never reaches the Worker or storage |
| [web/src/lib/expr.ts](web/src/lib/expr.ts) | **Wirefilter evaluator — single source.** Worker imports it for attribution (strict boolean); client imports it for the URL tester (Kleene tri-state). Pulled into the Worker build via the `web/src/lib/expr.ts` entry in `tsconfig.worker.json` |
| [web/src/lib/waf/](web/src/lib/waf/) | `aggregate` (correlation, action drift, per-rule detail), `chart` (bucketing), `format`, `constants`, `types`; for Request Trace `ray-verdict` (matches over the evaluation order), `ray-review` (false-positive / false-negative review and drafts), `explain-expr` (why an expression matched, three-valued) and `ray-report` (Markdown case report) |
| [web/src/lib/rules.ts](web/src/lib/rules.ts) | Access rule vocabulary (`describeRule`, ~20 rule types), `resolvePolicy`, decision tones |
| [web/src/lib/findings.ts](web/src/lib/findings.ts) | Pure audit checks per source (`accessFindings`, `groupsFindings`, `wafFindings`, `cacheFindings`), plus the shared `groupUsedBy` cross-reference |
| [web/src/lib/csv.ts](web/src/lib/csv.ts) | RFC 4180 `toCsv` + `downloadCsv`; cells that would run as spreadsheet formulas get a leading apostrophe; UTF-8 BOM so Excel reads Thai names |
| [web/src/lib/findings-sources.ts](web/src/lib/findings-sources.ts) | Findings mappers for every section added after the first four, including WAF evaluation order grouped by cause |
| [web/src/lib/report.ts](web/src/lib/report.ts) | `buildReportHtml` — the executive report: self-contained HTML, every interpolated value escaped |
| [web/src/lib/waf/evaluation.ts](web/src/lib/waf/evaluation.ts) | `buildEvaluationOrder` — WAF rules as Cloudflare runs them, managed rules with each deployment's overrides applied (`effectiveRule`: rule, then last matching category, then ruleset), with "never runs" claimed only for disabled deployments and literal match-all stoppers |
| [web/src/lib/access-eval.ts](web/src/lib/access-eval.ts) | `evaluateAccess` — Access policy evaluation for the Policy Tester, three-valued so an undecidable rule makes the verdict "depends" |
| [web/src/lib/savedViews.ts](web/src/lib/savedViews.ts), [web/src/lib/storage.ts](web/src/lib/storage.ts) | Saved views per account; Web Storage access that never throws when a browser blocks site data |
| [web/src/lib/sectionSnapshot.ts](web/src/lib/sectionSnapshot.ts) | Account-scoped cross-page store carrying the last WAF/Cache load to Findings — see the note under Frontend |
| [web/src/lib/ui.ts](web/src/lib/ui.ts) | **Style tokens — single source.** `CARD`, `ALERT_ERROR`/`ALERT_WARN`, `BTN_*`, `INPUT`/`SEARCH_INPUT`/`SELECT`, `BADGE`, `MUTED`, `SECTION_TITLE`, `FOCUS_RING`/`FOCUS_ROW`. Adding a second token for one role is a bug, not a choice |
| [web/src/features/tunnels/sankey.ts](web/src/features/tunnels/sankey.ts) | Pure layout for the Tunnel Map's flow diagram (Access → tunnel → origin): node stacking, ribbon geometry, and the tone rules — a node reads as the worst thing inside it, so "No tunnel" turns amber when it holds an unidentified origin |
| [web/src/features/tunnels/TunnelSankey.tsx](web/src/features/tunnels/TunnelSankey.tsx) | Renders that layout as inline SVG; a tunnel node is a filter for the table below |
| [web/src/components/PageShell.tsx](web/src/components/PageShell.tsx) | The frame every section renders inside: `h-full overflow-auto` + `space-y-4 p-4 md:p-6`. Applications is the deliberate exception — its table owns the scrolling |
| [web/src/components/StatCard.tsx](web/src/components/StatCard.tsx) | `StatCard` (label over value, optional icon/hint/tone; formats numbers itself) and `StatGrid` (two columns on a phone, `cols` at `lg`) |
| [web/src/components/EmptyState.tsx](web/src/components/EmptyState.tsx) | `EmptyState` (page), `EmptyNote` (inside a card), `EmptyRow` (inside a table). `loading` is a separate state from empty |
| [web/src/components/Tabs.tsx](web/src/components/Tabs.tsx) | The full ARIA tabs contract: `aria-controls`/`aria-labelledby` both ways, roving tabindex, Left/Right/Home/End with wrapping |
| [web/src/components/LoadingVeil.tsx](web/src/components/LoadingVeil.tsx) | The loading treatment: progress bar with a time caption above content dimmed to 50% with `aria-busy`. Dimmed, not disabled — the stale data stays readable. Used by `PageShell` and by Applications |
| [web/src/components/ErrorBoundary.tsx](web/src/components/ErrorBoundary.tsx) | Per-section render-failure boundary; `formatErrorDetails` is unit-tested |
| [web/src/hooks/useSectionRefresh.ts](web/src/hooks/useSectionRefresh.ts) | Lets the mounted section register its reload so the top bar's Sync can drive it; single slot, cleared on unmount |

### Frontend

React 19 + Vite 8 + Tailwind 4 + TanStack Table 9. One feature folder per section under `web/src/features/`, shared UI in `web/src/components/` (`PageShell`, `StatCard`, `EmptyState`, `Tabs`, `ProgressBar`, `table/ColumnFilterPopover`, `Icons`, `shell/{Sidebar,Topbar}`).

**One of everything.** Sections used to disagree about their own shape: two page frames, two stat-card
layouts, four empty states with four voices, two sizes of error banner, and a refresh control that
lived in the top bar on three sections and inside the page on eleven. That drift was structural — a
new section inherited whichever section its author had copied — so the fix is a shared component
plus a test that fails when a second copy appears, not a style guide. See
[web/src/lib/ui.ts](web/src/lib/ui.ts) for the tokens and
[tests/components/shared-ui.test.tsx](tests/components/shared-ui.test.tsx),
[tests/refresh-affordance.test.ts](tests/refresh-affordance.test.ts) and
[tests/shell-layout.test.ts](tests/shell-layout.test.ts) for the pins.

Routing is hash-based with no router dependency — [useRoute.ts](web/src/hooks/useRoute.ts) parses the path segment, [useHashParams.ts](web/src/hooks/useHashParams.ts) syncs query params. Every route is listed once in [nav.ts](web/src/components/shell/nav.ts) (see Sections above); old `#/why` links redirect to `#/request`. Deep links like `#/waf?zone=…&lookback=1440&tab=rules` win over saved prefs on load, then mirror state back via `replaceState`.

**Hooks**

| Hook | Responsibility |
|---|---|
| [useSession](web/src/hooks/useSession.ts) | Token + account in sessionStorage |
| [usePrefs](web/src/hooks/usePrefs.ts) | Theme, density, columns, page size, zone selections (localStorage, versioned) |
| [useRoute](web/src/hooks/useRoute.ts) / [useHashParams](web/src/hooks/useHashParams.ts) | Hash routing + deep-linkable state |
| [useZones](web/src/hooks/useZones.ts) | Lazy zone list, cached per account |
| [useZeroTrustData](web/src/hooks/useZeroTrustData.ts) / [useWafData](web/src/features/waf/useWafData.ts) / [useCacheData](web/src/features/cache/useCacheData.ts) | Per-section fetch + state |
| [useEstimatedProgress](web/src/hooks/useEstimatedProgress.ts) | Progress estimated from this section's last real load duration. Exposes `etaMs`, `elapsedMs` and `measured`: a countdown is shown only when the estimate was measured and still ahead of the clock, otherwise elapsed time |
| [useSectionRefresh](web/src/hooks/useSectionRefresh.ts) | Puts the mounted section's reload behind the top bar's Sync button |
| [usePresentation](web/src/hooks/usePresentation.ts) | Full-screen presentation mode: Fullscreen API with an in-window fallback, Esc to leave, auto-refresh that never stacks on a running load |
| [usePageRotation](web/src/hooks/usePageRotation.ts) | Presentation-mode page rotation: chosen pages in sidebar order, 30 s – 5 min each, countdown restarted by interaction, stopped on leaving full screen |
| [useFocusTrap](web/src/hooks/useFocusTrap.ts) | Keyboard contract shared by the command palette, the name dialog and the tunnel drawer: Tab cycles inside, Escape closes, focus returns |

Every data loader ends the session only through `isSessionError` in
[web/src/api/client.ts](web/src/api/client.ts) — a 401. A 403 is a permission answer about one
read and is shown in place; [tests/session-errors.test.ts](tests/session-errors.test.ts) fails if
any `onAuthError` call is not guarded by it.

**Cross-page snapshots.** WAF and Cache data lives in their pages' hooks, which unmount on
navigation, so [sectionSnapshot.ts](web/src/lib/sectionSnapshot.ts) carries the last load
across to the Findings page without lifting state into `App` or re-fetching. Snapshots are
**stamped with the account that captured them** and readers pass the account they expect —
without that guard a snapshot keeps being reported under the next customer you switch to.
Disconnect clears the store.

> **Hook contract:** the three data hooks keep `load` referentially stable (callbacks held in refs, progress fns destructured) so page effects can list it in their dependency arrays. Don't reintroduce `onAuthError` into a `useCallback` dep list — it re-fires the effect on every parent render.

### Client storage

| Key | Store | Notes |
|---|---|---|
| `flarelens_extra_accounts` | sessionStorage | Accounts added in this tab with their own token (id, name, token). Wiped on disconnect; never written to disk |
| `cf_api_token`, `cf_account_id`, `cf_account_name` | sessionStorage | Cleared on tab close; never persisted to disk |
| `cf_zt_prefs` | localStorage | `PREFS_VERSION = 3`; a version bump discards saved column order/visibility so new defaults apply. The policies table keeps its own `policyColumnVisibility` / `policyColumnOrder` keys: it shares column ids (`name`, `updated_at`, `id`) with the applications table, so one saved order would scramble the other |
| `flarelens` / `snapshots` | IndexedDB | Policy Changes snapshots, by account, 20 each. Holds customer configuration, so it is the one store that outlives signing out by design; the page says so and can delete all of it |
| `flarelens_saved_views` | localStorage | Saved views: name + hash + account, listed only for the current account, capped at 50 each |
| `flarelens_recent_commands` | localStorage | Command palette's recently used commands |
| `flarelens_rotation` | localStorage | Presentation-mode page rotation: the chosen pages and interval |
| `flarelens_aig_budget:<accountId>` | localStorage | AI Gateway cost view: the monthly budget, per account. Not shared with other viewers or stored by the Worker |
| `cf_zt_last_load_ms`, `cf_<section>_last_load_ms` (19 keys in all, one per data hook) | sessionStorage | Rolling load-duration estimates, blended 50/50 with the previous value on each successful load; a failed load records nothing |

### Tests

`npm test` (Vitest `test.projects`: a `node` project, `environment: "node"`, pure logic only, no
DOM; and a `component` project, `environment: "jsdom"` + `@testing-library/react`, for actually
rendered components — `tests/components/setup.ts` wires jest-dom matchers and RTL's auto-cleanup
into that project only, so the node project's Workers-shaped globals stay untouched).

109 test files, 1,516 tests, plus 25 browser smoke checks (`npm run test:smoke`). [README.md](README.md#tests) keeps the per-file table by layer (unit,
component, integration, system, compatibility, security, regression, opt-in E2E) and is the one
place that list is maintained — this file used to carry a second copy that had fallen a dozen
files behind.

---

## Done

**Foundation**
- `f8b0e64` Zero Trust Access dashboard on Workers (paginated fetches, bounded concurrency, security headers)
- `3066fb1` Full UI rewrite: React sidebar shell, stats, detail drawer, mobile cards, dark/light
- `50c5e1a` Worker routing moved to Hono with byte-for-byte response parity
- `4ae26d7` Feature-folder layout, hash routing, multi-section rebrand

**Merge of the two sibling analyzers**
- `8d0468c` **WAF Analytics** ported from `cf-waf-rules-analyzer` (Preact+signals → React): KPIs, events-over-time chart, ruleset table with expandable child rules, Rules Review, action-drift detection
- `e372f85` **Cache Rules** ported from `cf-cache-analyzer` (vanilla → React): health grade, trend chart, per-rule attribution cards, insights, unattributed block, client-side URL tester
- `53f9562` Zone selection for zone-scoped sections

**Features**
- `2148202` Excel-style per-column filters (facet checkboxes + type-to-search), fixed default column order
- `0715ae2` Table-only scroll with sticky header, revised default columns
- `84d1bcf` Deep-linkable state + account switcher (no disconnect needed)
- `dc99f87` WAF rule drill-down drawer (top paths/hosts/countries/IPs; added `clientCountryName`/`clientIP` to the GraphQL query)
- `8c08c8e` Access Groups section with "used by N applications" cross-references
- `89b4597` Line-by-line permission checklist on connect, with live granted/missing status

**Hardening**
- `277636b` 64 unit tests (expr evaluator incl. Kleene laws, WAF aggregation, cache attribution/insights/grades, rule descriptions) + `expr.ts` deduped to a single source
- `2d8e7e3` Wrangler 4, workers-types 5, README, ESLint flat config — caught 3 real defects (render-time mutation, setState-in-effect, ref-write-during-render)
- `1f396ff` Stable data-hook identities, shared `ProgressBar` across all sections

**Branding / deploy config**
- `60db24b` Renamed to Flarelens · `6636210` Custom domain `flarelens.example.com`, `workers_dev: false`

**Findings, export, performance** (2026-08-02)
- `cdac5e0` WAF ruleset scopes fetched concurrently, merged in scope order (per-scope maps so completion order can't race last-write-wins); first tests for `waf-meta.ts`
- `31c6a5e` **Findings** section — severity-ranked audit view aggregating Access/Groups/WAF/Cache signals, with explicit per-source "not loaded" status lines
- `20dfd05` CSV export (filtered + visible rows only) and a print stylesheet for PDF export
- `9a747ea` Docs brought back in line with the shipped app
- `8c2f04d` Fixed cross-account leakage in the new cross-page snapshot store — see below

**Sections added**
- `fa17935` `767b858` Tunnel Map — Access app → tunnel → origin, with both gaps surfaced (a tunnel ingress nobody gates; a destination with no route). Classifies by application type, because WARP, App Launcher, Browser Isolation, Worker and private destinations legitimately have no tunnel and were all being flagged.
- `bb4efac` `22c4db3` Request Trace — Ray ID forensics across zones. Field selection is swept from the schema rather than hard-coded, with adaptive retry around per-zone entitlements and Cloudflare's 70-field ceiling. Where a payload-logging rule captured the body, it is decrypted in the browser with the AI Security key panel.

- **PQC Readiness** (2026-09-08) — one page answering "which of our names are post-quantum, and
  which are not". Inventory is every A/AAAA/CNAME record across the account's zones; each is
  classified on both TLS legs and given one verdict. Three deliberate calls, all of which make the
  report read worse than a naive one and all of which are correct:
  - A Full-mode origin is **eligible**, never ready. Automatic key exchange prefers
    `X25519MLKEM768` when the origin supports it, but Cloudflare publishes no per-zone scan
    result, so claiming compliance would be inventing evidence.
  - A DNS-only record is **not ready**, not partially covered — Cloudflare terminates no TLS for it.
  - Flexible/Off SSL mode is **not ready** however good the inbound leg is, because the origin leg
    is plain HTTP.
  The deprecated `origin_post_quantum_encryption` API is deliberately not read; Cloudflare
  documents it as a no-op.
  The zone table also grades allowed TLS 1.0–1.2 cipher suites, read from the same settings
  call: forward secrecy and AEAD judged independently, obsolete families (RC4, 3DES,
  export-grade, MD5) called out. It never moves a verdict — cipher selection does not apply to
  TLS 1.3 — and an empty list is reported as “Cloudflare default” rather than graded.
  A "TLS posture" section grades zone hygiene from the same settings call — minimum TLS version,
  Full vs Full (strict), HSTS on/off and max-age, Always Use HTTPS — as a third axis that also
  never moves a verdict: these are classical-TLS configuration choices, not key agreement.

- **PQC measured adoption** (2026-09-08) — the schema question is settled: GraphQL *does* expose
  `clientTLSKeyExchangeGroup` on `httpRequestsAdaptiveGroups`. Live on this account: 2,327
  post-quantum against 5,960 classical over 24h, about 28%, across 60 hostnames. The probe stays
  in rather than being replaced by the literal name, so an account without the dimension gets a
  stated reason instead of a fabricated 0%.

- **AI Gateway verified against real data** (2026-09-08) — 74 requests over 30 days, 16,294 input
  and 2,455 output tokens, $0.0072, 18 errors (24%), 1 cache hit. Getting there took three
  deploys and is the reason the module now resolves field names from the schema by priority-
  ordered exact name: the first guess failed loudly (`unknown field "totalTokensIn"`), and the
  first probe failed *quietly* by matching `cachedTokensIn` and `abnormalCostSessions` — real
  fields that answer different questions and report zero.

- **Access Groups gained tabs** (2026-09-08) — Rule groups and Reusable policies. The account's
  reusable policies were already fetched by `/api/data` and already used to resolve group
  references, but nothing rendered them, so a policy attached to no application was invisible.
  That is the case the new tab calls out by name: it is either dead configuration or a policy
  someone believes is in force. Deep-linkable as `#/groups?tab=groups`.
  Policies lead, as a table modelled on the Applications page: sortable columns (last update
  first, since this page is for review), Excel-style column filters — including a "Not attached"
  facet, the row most worth isolating — search, CSV export and an expandable row for the rules.
  Columns are declared rather than discovered from the row's keys the way AppsTable does it: an
  application is a bag of loosely-related settings, a policy is four things, and its rules are
  nested arrays that make poor columns.

- **Policy list references resolve to their contents** (2026-09-09) — a rule reading
  `Email in list 55e12a45-…` is unreviewable, since the question a policy review asks is who it
  lets in. `/api/data` now resolves the Zero Trust lists a policy references — referenced ones
  only, items capped at 500 — and the rule renders as `Email in list "NTT TH Staff" (42 entries)`
  with the entries expandable inline. A list whose items could not be read says so rather than
  rendering empty, which would read as an empty list. The policies table also gained a column
  selector with drag-to-reorder, saved under its own prefs keys because it shares column ids
  (name, updated_at, id) with the applications table; `created_at` is hidden by default.

- **Login counts on the Applications page** (2026-09-09) — a `Logins (7d)` column answering
  "is anyone actually using this app" where the applications are listed, not only in the separate
  Access Usage section. Loaded by its own hook so a token without `Analytics: Read` still gets the
  table, with the column stating why it is empty. Unknown and zero stay distinct throughout: null
  renders as a dash and exports as `unavailable`, zero renders amber. The telemetry now also
  carries the raw app uuid alongside the resolved name, because the join has to match on the
  uuid — names repeat, get renamed, and are missing for an application deleted since its logins
  were recorded. On this account 8 of 24 applications saw a login in the window, and 220 logins
  belong to four applications that no longer exist.

**Incidents**
- 2026-09-09: **the Logins column shipped blank.** The loading effect guarded on
  `session.token` being truthy, but in server mode the browser holds no credential and that field
  is deliberately the empty string — so on the only deployment that matters the fetch never
  happened: no request, no error, no banner, just a column of dashes. Guard on the session
  instead. `tests/no-adhoc-auth.test.ts` now pins it, and fails if the old condition returns.
- 2026-09-07: **server mode broke for every gated route.** The Access application was recreated, which changed its AUD, so JWT verification failed audience check and the SPA fell back to asking for a token. Found while testing an unrelated route — the control route failed the same way, which ruled out the new code. Fixed by reading the live AUD from the login redirect and updating `CF_ACCESS_AUD`. See the constraints section in [README.md](README.md).

**Layout**
- `51bde1a` `min-h-0` on the shell column — a flex item defaults to `min-height: auto`, so the column grew to fit its content instead of the viewport and no section could become its own scroll container. Real bug, but not the one being chased.
- `1ddc364` `relative` on `<main>` — the actual cause of the shell scrolling. `overflow` does **not** create a containing block, so every `sr-only` label and every icon absolutely positioned inside an input anchored to the initial containing block rather than the scroller. Deep in a long page they sit past the fold: the `sr-only` span for the events-table expander landed at 1444px against a 900px viewport, stretching `<html>` until the document itself scrolled — taking the sidebar and top bar with it. Measured before/after in the running app: `html.scrollHeight` 1444 → 900, `documentScrolls` true → false, page keeps its own 2796px scroll.

**Docs / review**
- `faf1348` PROGRESS.md created
- Codebase review (2026-08-02): fixed the `engines.node` / Wrangler 4 mismatch and the missing Sync button on Access Groups; reconciled README with the shipped feature set

---

## Open issues

| # | Issue | Impact | Fix |
|---|---|---|---|
| P2 | **Deployed security headers do not match source — cause found, fix is a zone setting.** Prod returns `x-frame-options: SAMEORIGIN`, `referrer-policy: same-origin`, `x-xss-protection: 1; mode=block` and `expect-ct: max-age=86400, enforce`; [src/http.ts](src/http.ts) sets `DENY` and `strict-origin-when-cross-origin` and neither of the others. Those four values are exactly what the zone's **Add security headers** Managed Transform writes ([reference](https://developers.cloudflare.com/rules/transform/managed-transforms/reference/)), and they appear even on Access's own 302 for an unauthenticated visitor, which never reaches the Worker — so the rewrite is zone-level, after the Worker (checked 2026-11-04 on `61d851f8`; the read-only token cannot read Transform Rules to confirm it directly: `request is not authorized`) | Cosmetic only — CSP `frame-ancestors 'none'` survives and is the authoritative framing control; `x-xss-protection` is obsolete and `expect-ct` is ignored by current browsers | No code change can move it: the transform runs after the Worker. Managed Transforms run *before* Response Header Transform Rules, so add one rule on the zone, scoped to this host, that puts the Worker's values back without touching other hostnames: expression `http.host eq "flarelens.example.com"`; **Set static** `X-Frame-Options: DENY`, **Set static** `Referrer-Policy: strict-origin-when-cross-origin`, **Remove** `X-XSS-Protection`, **Remove** `Expect-CT`. (Turning the Managed Transform off would also work, but strips those headers from every other site on the zone.) Needs Transform Rules: Edit — deliberately not on the app's token. Then confirm with `curl -sI` that the four headers match source |
| P3 | **Bound token lacks SSL and Certificates: Read** | Zone Health reports edge and custom certificates as *not checked* on every zone (8 unknown checks), so certificate expiry is currently unmonitored | Add the scope to `CF_API_TOKEN`; no code change — the section starts grading on the next load |
| P3 | **Two zones are not entitled to API Shield** | Their API Shield configuration reads answer 403 code 10403; the other reads succeed. The page now says "not entitled" rather than asking for a scope | Nothing to fix in the app. Enable API Shield on those zones only if they should have it |
| P3 | **Connector metrics not verified live** | CPU/memory in the tunnel drawer is tested against mocks only | Publish one connector's metrics endpoint behind Access and set the `TUNNEL_METRICS` secret (README has the setup) |

### Recently resolved

- **Cache Rules: this window against the last, and correct request counts (2026-12-23).** The page
  compares hit ratio, requests and each cache status with the equally long window just before.
  - **The page had been overstating traffic.** `count` on `httpRequestsAdaptiveGroups` is already scaled
    up from the sample, and the code multiplied it by `sampleInterval` again: one zone showed 4.1M
    requests over 30 days where Cloudflare's daily rollup has 357K. Busier paths are sampled harder,
    so ratios built from the inflated counts were skewed too. Short windows were off by less.
  - Both windows are read whole, grouped by cache status alone. Per-rule figures are not compared: they
    come from the busiest 2,000 paths, whose share of the traffic differs from window to window.
  - The headline ratio, request count and health grade now cover the whole zone for the same reason.
  - The coverage line never appeared at 7 days: `httpRequests1hGroups` refuses more than 3 days on these
    zones. It now uses the same whole-zone count.
  - The earlier window was readable at 24 hours, 7 days and 30 days on every zone the token reaches.
- **CI before deploy (2026-12-23).** CI used to start after the deploy, so it could not stop a bad one.
  Work now goes to a branch, and `deploy:live` waits for that commit's `check`, `browser` and `audit`
  jobs. New: a Chromium smoke test of all 23 pages on the real Worker with a made-up account, `npm audit`
  on every push and weekly, Node 24 in CI (it tested on 22 while production was built on 24), a pre-push
  scan for private names, and `npm run verify:live` in place of throwaway probe scripts.
  - Every smoke check was seen to fail on an account with no data, so none passes on static text.
  - The name scan and the live checks stay off CI on purpose: the repository and its logs are public.
- **Reusable-policy rows lost focus on a re-sort (2026-12-23, `3036c3bc`).** The list key sat on the row inside
  a keyless fragment, so React rebuilt every row that moved. React had been printing the warning in CI
  unnoticed; `tests/components/setup.ts` now fails a component test on any list-key warning. This was the
  only one in the suite.
- **Policy Changes: snapshot diff (2026-12-23, `52200a11`).** `#/changes`; what it covers is in the README.
  - Stored in IndexedDB, not Worker KV (decided 2026-08-02): KV would put customer Access and WAF config
    at rest in our account and need every read to re-verify the caller's token against the account.
  - The existing WAF and Gateway routes could not feed it. They keep only the fields their pages show, so
    a rate-limit threshold could change unseen, and the WAF read silently skips a ruleset it is refused,
    which a comparison would report as deleted. `GET /api/policy-config` returns whole rules and names
    each unread part; the comparison leaves those out and says so.
  - Live: 46 applications, 94 rules (all 94 operator rules the WAF page knows), 43 Gateway rules, 6 lists;
    about 160 KB and 6–12 s a read. Two reads in a row differ by nothing; four edits made to a copy came
    back as exactly four changes. Four rulesets answer `request is not authorized` and are always listed
    as not compared. The first deploy read no rulesets at all: that endpoint refuses `per_page` over 50
    and pages by cursor, unlike the rest; now pinned by a test.
- **Dependency security updates, and the auth-test gaps (2026-12-23, `eedcf887`).**
  - `npm audit` had gone from clean to 23 advisories (2 critical, 7 high, 14 moderate). `npm audit fix`
    cleared all of them within the existing ranges, so only the lockfile changed. One was in shipped
    code: `hono` 4.13.8 → 4.13.28 (moderate; wildcard middleware skipped on some paths, which here sets
    headers, not auth). The rest were build and test tools, `vite` and `cross-spawn` the criticals.
  - `config`, `refusals` and `flags` under `/api/ai-gateway`, and `/api/request/context`, are in the
    server-mode scope table. The table is now compared with the routes the app registers, so a new
    route fails the suite until it is added or listed with a reason it has no scope. Every scoped route
    is also checked to refuse an unauthenticated request, and `/api/request/context` to refuse another
    zone under an allowed account.
- **Creator and last change in the Tunnels list (2026-12-15, `aa5eaba4`).** Asked for directly.
  - `GET /api/tunnels/history` lists the account's tunnels server-side and makes two account-wide
    audit reads (tunnel creates, tunnel updates; `resource_product=cfd_tunnel`, back to the oldest
    tunnel's creation, up to 5 pages of 1,000 each), grouped by tunnel id, instead of 2–3 reads per
    tunnel. The install-token fetches in the create read carry the tunnel id, so the *First activity*
    lead costs no extra read. Live: 122 creates and 48 updates, one page each, 2–4 s warm.
  - Live result matches the per-tunnel route on all 13 tunnels (creator, lead, last change, count).
  - The page reads it once the map has tunnels (again on Sync or account switch); the drawer reuses it
    and reads its own tunnel only if the list read failed or lacks that tunnel.
- **Who created a tunnel and who last changed it (2026-12-15, `3c60fc19`).** Asked for directly.
  - Cloudflare's tunnel API names neither, so `GET /api/tunnels/:tunnelId/history` reads the v2 audit log
    for one tunnel when its drawer opens; the map makes no audit calls. The tunnel is checked to be the
    account's first, as for metrics.
  - The create is logged as `POST /cfd_tunnel` with no tunnel id, 0.1–1 s before `created_at`, so the
    creator is matched by time; several creates by different actors within the minute are reported as
    ambiguous. Changes carry the id, and `resource_id` plus `action_type=update` filter server-side
    (one tunnel: 682 events, 22 of them updates). The log refuses a `since` past 18 months.
  - Live: creators found for 11 of 13 tunnels. The other 2 have no create in the log at all; for those
    the first non-view action within 15 minutes (both times a dashboard user fetching the management
    token) is shown as *First activity*, a lead, not the creator. No actor IP or body is read.
  - Also from the security review the same week: the route is in the server-mode scope table.
    The four routes then missing from it were added on 2026-12-23.

- **Exact per-rule WAF counts, and the Tunnel Map's partial-match gap (2026-11-11, `44c46868`).**
  - A fourth groups read, `firewallEventsAdaptiveGroups` by `ruleId`, `action` and `source` over the
    headline actions, returns `aggregates.byRule`. The ruleset table, Rules Review, the rule drawer and
    the WAF findings take each rule's total and actions from it; hosts, paths, clients and timing stay
    the sample's. Live it sums to the headline exactly (24 hours: 26 rules, 14,776; 30 days: 59 rules,
    491,380), and every rule is in both. The busiest rule had shown 4,790 of 7,742 over 24 hours and
    9,971 of 210,080 over 30 days. A rule with a count but no sampled row gets a row marked *not in the
    sample* rather than *no activity*, and Rules Review no longer calls it idle. Past 7 days the warning
    now covers only hosts, paths and timing. Without `byRule` (an older Worker, or failed full counts)
    the tables count rows as before.
  - Tunnel Map: matches are tracked per application and hostname, so an app with one hostname a tunnel
    serves keeps rows, and `no-tunnel` gaps, for its others; a private destination of such an app is
    listed too. A hostname reached through a wildcard rule counts as served. Live rows unchanged (59,
    gaps 8 / 9, 0 duplicate keys): no app on the account has hostnames on and off a tunnel.

- **Tunnel Map rows when Access apps share a hostname (2026-11-10, `c14ac91a`).**
  - React logged "Encountered two children with the same key" on the Tunnel Map. The row key was
    hostname, path, service and tunnel. Rows for Access apps that no tunnel serves have no path and no
    tunnel, so apps on one hostname collided. Live: 2 groups, 5 rows. One group was the App Launcher,
    WARP and Browser Isolation apps on the team domain; the other was two self-hosted apps on one
    Worker. Each row showed a different app with different policies, so they were distinct rows.
    `mappingRowKey` (web/src/features/tunnels/types.ts) now adds the app id, and the page and drawer
    both use it. The Worker drops true repeats (one ingress rule twice in a tunnel, one destination
    twice in an app); the live account has none.
  - The ingress join kept only the first app per hostname, and for a wildcard rule only the first
    matching subdomain. Any other app on that hostname was reported as `no-tunnel`, a false finding.
    Every app a rule serves now gets a tunnel row. The live account has no such hostname, so its gaps
    are unchanged.
  - App domains keep their path, shown beside the hostname on rows for apps no tunnel serves. Tunnel
    rows still show the ingress rule's path only.
  - Verified in production: 59 rows before and after, 0 duplicate keys, gaps unchanged (42 / 8 / 9),
    4 app rows now show a path. Locally, against live data, the old key logged 114 duplicate-key
    errors and the new key logged none.
  - Still open, now under Open issues: an app matched on one hostname loses its other hostnames.

- **Budgets, coverage gaps, flagged-but-allowed, and logs that follow the slice (2026-11-06, `e9c8999e`).** Picked as 3–10 of a list of twelve.
  - Logs follow the slice: gateway by path, provider and model by `filters`, and a user by
    `metadata.key`/`metadata.value`, so Cloudflare matches it and no metadata is read here (probed: the
    log counts equal analytics for each user). `readFilter` is shared with the usage route.
  - *Flagged but allowed* (`/api/ai-gateway/flags`): Guardrails flags have no log filter, so this scans
    successful logs, at most 250 a gateway on 8 gateways, and says how much it read. `dlp_action` does
    filter, but only in capitals (`FLAG`), and `dlp_profiles` names policies in `policy_ids`. Live, 30
    days: 25 of 363 read, 4 Prompt Injection flags on real requests; all 33 DLP hits sit on calls to the
    guard model, which AI Gateway logs as requests of their own, so the panel counts them apart.
  - Chart by action: `seriesByAction` over the status code, cache and rate-limit flags, folded as the
    flows are; opens on requests unless a measure was picked. Live it sums to the totals and matches the
    flows per action (1,236 over 29 days).
  - Coverage gaps from settings × traffic; the busiest gateway nothing blocks on leads At a glance,
    after anything failing. Cache savings: each model's average for requests that reached it × its
    cached requests (blocked ones do not lower the average); free models are counted apart.
  - Budgets per user and tag value, per account in this browser, on the same run-rate forecast as the
    account budget; while drilled in, the panel says the figures cover only the slice. A column's
    *Other* names what it holds.
  - Hide names now reaches every page, with `useMaskEmails`, one observer on what was rendered rather
    than a change per component: swept live, emails showed only on the audit log, Gateway Policies and
    DNS. Masked before paint, tooltips included, restored on leaving (Gateway Policies live: 7 on screen,
    0 presenting, 7 after). The audit log could not be re-proved on real rows: its latest 200 were by
    then all this token's own views. Email-shaped text only; typed input and placeholders are left alone.
  - Seen in passing, not fixed: the Tunnel Map logs duplicate React keys for apps sharing a host and target.

- **Gateway settings, dynamic routes and why requests were refused (2026-11-06, `3b835b01`).**
  With AI Gateway: Read on the token (both the `.dev.vars` one and the Worker's answer now), probed
  the REST API first: gateways carry `guardrails` ({prompt,response}: code → BLOCK/FLAG), `dlp`
  (policies named by id, action, check), cache, rate limit, logging, spend limits; routes answer
  under `data.routes` (not `result`), each version a graph of start / conditional / rate / model /
  end steps; log entries carry `guardrails` with the categories found, `dlp_action`,
  `rejection_reason` — and the prompt, answer and metadata, which the Worker never passes on
  (a test plants them and checks the payload). Logs filter by `success`, `start_date`/`end_date`
  and some keys, but not by status code; 50 a page. New routes `/api/ai-gateway/config` and
  `/api/ai-gateway/refusals`; the page shows *Why requests were refused* and *Gateway settings*,
  and the Sankey's pinned Blocked and `dynamic/…` traces explain themselves. Live: 13 gateways,
  4 routes, 33 refusals in 30 days (15 rate limited, 11 blocked with no category logged — the
  Workers AI binding's 422s — 2 blocked as Prompt Injection, 4 payment, 1 HTTP 400).
  - What it cannot say: which model a dynamic route actually picked. Logs and analytics both
    record `dynamic/<route>` and no successful routed request exists on the account yet, so the
    route tree says where it *can* go. Flags on passed requests (Guardrails FLAG, DLP FLAG) sit
    on successful logs — thousands of them — and are not scanned.

- **Hide names while presenting, and the Sankey's tag column, latency colour, tour and image export (2026-11-06, `a9251d95`).**
  Picked from a list of twelve; 1, 3–6 and 9 built, 7, 8 and 11 waiting on a token permission (below).
  - *Hide names* on the presentation bar, on by default: a context from App, read by the AI Gateway
    page, which maps each user to User A, B… (busiest first, then alphabetical) everywhere a person
    shows — diagram, chart, donuts, users list, breadcrumb, recent requests, tooltips, accessible
    names. A page test checks the rendered HTML (bar data-* attributes) holds no email. Live,
    presenting: users A–E, no email anywhere on the page. Other pages that show people (the audit
    log's actors) are not masked yet.
  - Tag column: with a tag key picked, the flows query adds `flowTag: metadataValue(key: $tagKey)`
    to both aliases (probed live: two aliased metadataValue fields group together). Layouts
    *key → user → model* and *key → gateway → model → action*; never a drill filter. Live, 29 days
    by `source`: chat, gadget-title, thread-title, (not tagged), reconciling with the totals.
  - Latency colour: `quantiles { durationMsP95 }` per path (probed live), request-weighted where
    groups fold; an untagged remainder takes its pair's p95, so it is an estimate, said as "≈".
  - Tour (6 busiest first-column nodes, 5 s each, stops at any pick), Save PNG / SVG (computed
    styles inlined where a class set them, column names drawn in, data-*/aria stripped so a hidden
    name stays hidden, PNG at 2×), and a pinned Blocked trace links to AI Security for the window.
  - Correction: DLP blocks answer HTTP 400 (docs), not 422/424; the key now says so, and 400 stays
    Failed since it cannot be told from a bad request.
  - Not built: 7 (gateway settings), 8 (why a request was blocked) and 11 (dynamic routes) need the
    AI Gateway REST API (gateways, Logs), which answers "Authentication error" to this token: it
    needs **AI Gateway: Read**. The Logs API documents DLP fields; guardrail categories and the
    requested-vs-served model are still to be probed once the permission is there.

- **Sankey margins fitted to their labels, checked in presentation mode at 1920×1080 (2026-11-06, `6c7778e5`).**
  The whole card (922px at the 20px presentation root) fits a 1080p screen with the action column.
  The right margin was a fixed 17rem while action labels need ~110px: each outer margin is now as
  wide as its longest label and value need, up to the same cap, so the bands gain the rest. A middle
  column's labels take half the gap only when all of them fit there (then that gap can carry band
  figures), otherwise the whole gap — a single width threshold had cut gateway names once the
  gaps grew. The live check ran through the local proxy with Node's `--use-system-ca`, which
  trusts the system's certificates on a TLS-inspecting network (verification stays on).

- **Sankey sizes by requests with the action column (2026-11-06, `a5925e16`).**
  A *Size by* picker (requests, tokens, spend, errors — those the data reports) sizes the diagram on
  its own. Unpicked, it follows the chart, except that any layout with the action column sizes by
  requests: by spend, blocked and cached requests are $0 and would not be drawn. A pick holds across
  layouts. The unsized note now says to size by requests.

- **What AI Gateway did, as a Sankey column (2026-11-05, `25b865ef`).**
  The requests dataset has no action field (probed: `statusCode`, `cached`, `rateLimited`, `error`
  are the outcome dimensions), so the flows query also groups by those three and the Worker tells
  the action from them: cached → From cache; rate limited or 429 → Rate limited; 422 or 424 →
  Blocked (Guardrails and DLP refuse with 424, or 422 through the Workers AI binding; live, every
  422/424 is on the guardrail gateway and none on its no-guardrail twin); 499 → Cancelled; other
  4xx/5xx → Failed; else Passed. Untagged remainders are taken per action (status codes summed into
  their action first). `FLOW_LIMIT` is now 1,000. Live over 7 days: 368 passed, 13 blocked, 5 from
  cache, 5 cancelled, 3 failed, reconciling with the totals. The diagram opens on user → gateway →
  model → action where the data has it; actions have fixed colours, are never a drill filter, and
  the key spells out what each status means. New/quiet and the table (when the action is not a
  column) sum a path's actions; the CSV carries an action column. Sizing by spend, requests that
  cost nothing are not drawn, and a line now says how many and to chart requests — which is also
  why a guardrail-blocked user did not appear before. Not checked in a browser this round: the
  local proxy to production failed on a TLS-inspecting network; API figures and the deployed bundle
  were verified.

- **Sankey columns and colours, figures for a big screen, table and CSV (2026-11-05, `d817d068`).**
  The flows query also groups by provider where the schema has it (the untagged remainder is now
  per gateway × provider × model, so one model through two providers is two pairs); live, the
  paths still reconcile exactly with the totals. *Columns* offers user → gateway → model, user →
  gateway → provider → model (only when a provider is reported) and model → gateway → user.
  *Colour by* takes any shown column: a band carries that column's key across every column, and
  its drill names it. The three biggest bands write their figure beside the node they run into;
  a middle column's labels take half the gap when it is wide (20rem+), the whole gap when it is
  narrow, and then figures stay in the first gap, which no label reaches. A label too tight to
  read beside its value drops the value to the tooltip. *Small paths* hides paths under 1% or 5%
  and says how many and how much. *Table* lists every path (whatever the diagram folds or leaves
  out), with a drill per row; *Export CSV* writes raw names with the provider and a
  new_this_window column (model ids starting `@` arrive apostrophe-guarded, as every export here).

- **Sankey bands drill on two or three filters, and change since the previous window (2026-11-05, `26010d25`).**
  A band is now a button like a node (keyboard-reachable, which closes that gap): it traces only
  its user's paths along that segment, and its pinned row drills into user + gateway, or user +
  gateway + model, in one step (`drillMany` on the page); untagged or folded keys are left out of
  the filter. The usage route also returns `previousFlows` — the same two aliases over
  `$prevSince`/`$prevUntil` (probed live first). Below the diagram, *New this window* and *Gone
  quiet* list paths by the charted measure (4 each, then "and N more"), said only when the window
  before had flows. New bands are outlined dashed, but only while they are the minority: live, 13
  of 15 paths over 7 days are new (tagging started recently), and outlining 18 of 28 bands marked
  nothing, so then the list says the diagram does not outline them.

- **Sankey health, pinned traces, and the untagged-gateway insight (2026-11-05, `b35e5903`).**
  `flows` now carries `errors` and `cached` per path (untagged remainder included; probed live
  first, and on prod they equal the page totals: 3 errors, 221 cache hits over 29 days). The
  diagram can be coloured by error rate (under 1% / 1–5% / 5%+) or cache hit rate (50%+ / 10–50% /
  under 10%, grey not red — not caching is a choice), with a key, and sized by errors. A click, tap
  or Enter now pins a trace instead of drilling in: it holds after the pointer leaves (a touch
  screen has no hover), a status row names the node with its figure and health, and *Drill into*
  is a separate button; Esc, *Clear* or a second click lets go. *At a glance* gains a line naming
  the gateway whose traffic most often carries no user tag — by spend first, by requests where
  the untagged traffic is cheap — only on an account that tags some traffic, and only when the gap
  is at least a tenth of the window and a fifth of that gateway. The request fallback came from the
  live check: untagged spend was 2.4% (quiet), but one gateway had 71% of its requests untagged.
  `SELECT_SM` moved to `lib/ui` for the page and the diagram to share.

- **AI Gateway "Who uses what" Sankey, and chart axis labels that scale (2026-11-05, `aacdabff`).**
  The usage route returns `flows`: tagged requests grouped by `metadataValue(key: $userKey)` ×
  gateway × model, plus all requests by gateway × model, so each pair's untagged remainder is its
  own "(not tagged)" flow (spend residue snapped to 0 as in `withUntagged`). The query shape was
  probed against live GraphQL before shipping, since an unknown field would fail the whole
  load-bearing requests query. Live check: flow requests and spend equal the totals exactly for 7
  and 29 days, and tagged flow requests equal the per-user breakdown. The diagram
  (`FlowSankey.tsx`, plain SVG, no library) sits below the donuts: users → gateways → models, bands
  sized by the chart's measure (errors are not carried per path, so they size by requests), up to
  8 nodes a column with the rest as Other. Every row is a whole path, so pointing at a node lights
  the exact paths through it; a node drills in. It is drawn 1:1 in px at the card's measured width,
  so labels stay 0.75rem whatever the width, with each label cut to its column's room and a node
  never given less than a line's height — no overflow or overlap at 478, 1,598 or 1,838 px, nor at
  presentation's Large and Extra large; under 640 px the values move to the tooltip. The usage
  chart's axis labels and height are now in rem, so they grow with presentation text (axis text
  13 → 18.5 → 22.5 px box at Normal / Large / Extra large) and are unchanged at Normal.

- **Larger text in presentation mode (2026-11-05, `be6b68a9`).** A *Text size* picker on the
  presentation bar — Normal, Large, Extra large (100 / 125 / 150% of the root font size), Large by
  default, remembered per browser. Everything is in rem, so the page scales as a whole; leaving the
  mode restores 16 px. Because rem breakpoints move with the root size, the AI Gateway's wide layout
  (*At a glance* beside the chart) now switches at `min-[1536px]` rather than `2xl`, which would be
  2,304 px at 150%. The donut's ring-beside-legend switch stays a rem container query on purpose:
  at larger text the card goes back to ring above legend, so names are not cut off. Checked live at
  1920x1080: Large shows everything down to the chart with the donuts a scroll below (Normal still
  fits on one screen); no truncated legend names and no horizontal scroll at any size, including
  the home, WAF, zones and Access pages at Extra large. Chart axis labels did not grow with the text
  at first; fixed in `aacdabff`.

- **AI Gateway checked in presentation mode at 1920x1080 (2026-11-05, `59a89e1b`).** The donut rings
  fell below the fold (page ~1,290 px tall). On a wide screen (`2xl`) *At a glance* now sits beside
  the chart, and a donut card puts its ring beside the legend once the card is wide enough (container
  query), so everything down to the donuts fits, with the *More detail* heading still in view. The
  same check found the untagged user row showing `$4.4e-16`: the total less the tagged rows left
  floating-point residue, now snapped to 0 within a billionth of the whole. 1536 px with the sidebar
  still lays out cleanly (no truncated legend names, no horizontal scroll).

- **AI Gateway chart opens on spend (2026-11-05, `1f977c7a`).** The figure a demo leads with comes
  first; a window with no priced requests still opens on requests, and a pick of measure sticks.
  Prod serves the same chunk as the local build.

- **AI Gateway page laid out for a high-level demo (2026-11-04, `326b382b`).** Nine headline cards,
  a separate cost header, three always-open detail sections and a row of chart controls became:
  four headline cards (spend with forecast and budget status, requests, tokens, users), one health
  strip, At a glance capped at three lines, the chart with only Group by and the measure in view
  (the rest under *Chart options*), donuts defaulting to user / model / provider with the ring above
  a full-width legend (value and share; models without their `@cf/vendor/` prefix), and *More
  detail* — Breakdown, Session health (now carrying active days) and Recent requests — closed until
  asked for, each summarised beside its heading. Nothing was removed; every figure is still one click
  away. Checked against live data through a local Vite proxy with the Access service token (outside
  the repo, removed afterwards): no console errors, sections open, the donut legends no longer cut
  names at three characters.

- **AI Gateway: cost and tokens per user (2026-11-04, `46b2b954`).** The per-user decision, taken
  for chargeback: users are the values of the `user` key in `cf-aig-metadata`, shown as sent — full
  email addresses — to anyone the deployment admits. Every other person key stays refused and
  masked. Cloudflare's own user-id field is empty on this account (`uniq users` = 0), so the tag is
  the only source. A Users tab (with "(not tagged)"), Group by user on the chart and donuts, a
  drill-in (`filter.user`), and the user on each recent request. There is no "value of key X"
  filter in the schema, so one user is `AND: [{ metadataKeys_has: user }, { metadataValues_has:
  <value> }]` — checked live to select exactly the requests grouping by the key's value does, for
  every user. The first deploy (`e8eb7030`) put both tests at the top level and Cloudflare refused the
  drilled query with `duplicate field`, since the per-user breakdown adds its own `metadataKeys_has`;
  the mock cannot catch that, so a test now pins the shape. Session analysis cannot be narrowed to a
  user and says so. Live, 29 days: 4 users carry 220 of 554 requests and $3.20 of $3.29; the rows sum
  to the total and each drill matches its row.

- **`tests/data-fanout.test.ts` no longer depends on timing (2026-11-04).** The concurrency test
  gave the tunnel-side reads a fixed 20ms to reach their gate, so a loaded machine could count
  fewer than three in flight (it failed once, 2026-09-19). It now waits with `vi.waitFor` until
  three are held — none can finish while the gate is shut, so sequential reads still fail it,
  checked against a mutant that awaits the configurations first (`expected 1 to be 3`) — and
  always opens the gate, so a failure cannot leave the request hanging. Test-only; no deploy.

- **AI Gateway: a cost view on the usage chart (2026-11-04, `61d851f8`).** Modelled on a cloud
  cost-management page: actual / forecast / budget header (forecast = the window's daily spend ×
  days in the calendar month; budget per account in localStorage), Group by, Granularity (None,
  Accumulated, Daily, Hourly, 15 minutes — bucket sizes offered only where they suit the window; no
  Monthly, since the window is at most 30 days), chart type (stacked or grouped columns, line, area),
  a dashed budget line pro-rated per bar or to the window with overage in red, and three donuts with a
  dimension picker each. Live, 7 days: $3.11 spent, forecast $13.32 for November — 133% of a $10
  budget. The chart moved into `UsageChart.tsx`, the donuts into `DonutPanel.tsx`.

- **AI Gateway: spend by tag (2026-11-04, `72fe6709`).** Cost allocation from the
  `cf-aig-metadata` header: the keys in use (`metadataKey`), and for a chosen key, requests and spend
  per value via `metadataValue(key: $tagKey)` filtered on `metadataKeys_has` — the key travels as a
  variable — with "(not tagged)" as the remainder of the totals, a Tags tab and a chart split. Found
  live: the account's tags include a `user` key carrying email addresses and `gadgetId` / `chatId` /
  `cf.session_id`, so a tag breakdown would have been a per-user list by another route. The Worker
  refuses keys that name people or single items and reduces email-shaped values to their domain under
  any key; live, the full response carries no email address. Live, 30 days, `source`: chat 183
  requests $3.11, thread-title 17, gadget-title 3, not tagged 358.

- **AI Gateway: adoption view (2026-11-04, `720c787b`).** From a review of an internal "AI
  Metrics & Adoption" dashboard, the aggregate parts: sessions and users (`uniq { users sessions }`
  — counts only; users is 0 on this account because no user id is sent), clients from the user
  agent (versions folded; their latency quantiles dropped since quantiles do not add), provider
  names, a spend line on a right-hand axis, active days with per-active-day averages, prompt-cache
  share (`cacheReadTokens / contextTokens` — `contextTokens` is fresh + cache-read + cache-write
  input, verified live: 7.8M of 17.1M, 46%, 83% of requests), and session health from the
  spend-sessions dataset. That dataset's sums read zero live, so its `flag*` dimensions are counted
  one filtered alias each; it counts 14 sessions where the requests dataset's `uniq` counts 16, so
  the panel says "analysed" rather than repeating the card. Per-user breakdowns remain the open
  privacy decision.

- **Page rotation (2026-11-04, `a9e33353`).** Presentation mode can loop through two or more chosen
  pages, 30 s to 5 min each, with a "Rotating 2/4 · next: … in 0:45" status, Pause and Stop. The
  countdown restarts on any page change (so a visitor clicking around gets the full interval), each
  page remounts and reloads on arrival, and leaving full screen by any means stops it. The loop and
  interval persist per browser under `flarelens_rotation` (localStorage, via lib/storage.ts; unknown
  pages and intervals dropped on read). Live bundle checked; not exercised in a browser.

- **Full screen on every page (2026-11-04, `662526be`).** For booths and presentations: a top-bar
  button and a ⌘K command enter full screen with the sidebar and top bar replaced by a slim bar
  (page, account, window, "Updated hh:mm"; faint auto-refresh / refresh / exit controls). Auto-refresh
  reuses each section's registered reload — the same one Sync runs — and skips a tick while a load
  is in flight. Leaving full screen by the browser's own means leaves the mode; if full screen is
  refused, the mode still works in the window and Esc exits. Live bundle checked for the feature;
  not exercised in a browser (the pane's Access session had lapsed).

- **AI Gateway: timeframe and stacked chart (2026-11-04, `59db4f87`).** Timeframe buttons on the
  page (the top-bar setting, made visible where it matters). The chart now buckets by 15 minutes
  (to 6 h), hours (24 h) or days (7–30 d) and stacks by gateway, model, or Workers AI against
  third-party providers — default — from per-bucket splits added to the same query
  (`seriesByGateway/Model/Provider`). 15-minute buckets fall back to hourly where the schema lacks
  them. Buckets come from the window, not the rows: live, 7 days had traffic on two days, and the
  chart shows five empty days rather than two adjacent busy bars.

- **AI Gateway: overview and drill-down (2026-11-04, `19bcacaa`).** The page showed four
  numbers, a request chart and two request-count lists. It now leads with six headline cards
  compared against the previous window, an "At a glance" list, a metric-switchable chart,
  breakdown tabs with full measures per row, and the latest 50 requests; any gateway, provider or
  model name drills the whole page into that slice (URL-carried, breadcrumb to step out). Built on
  a live schema probe: `aiGatewayRequestsAdaptiveGroups` alone carries every measure (provider,
  status code, rate limiting, duration quantiles, and `requestId` for one row per request), so one
  query answers the page and the filter applies to all of it. Live, 7 days: 161 requests, $2.26,
  p50 11.4 s against 296 requests, $0.09 and p50 61 ms the week before — cache hit rate 73% → 0%,
  the first thing "At a glance" says; the `default` gateway drilled in gives 80 requests and
  $1.07. The REST API (gateway settings, logs with bodies) needs `AI Gateway: Read`, which the
  bound token lacks, so it is not used; the request details point to the dashboard for bodies.
  The file's "unverified field names" header, stale since the schema probe, now records what was
  verified.

- **Request Trace: each rule's action and condition (2026-10-28, `1ba2856c`).** Every rule shows its
  effective action and a collapsible condition, including the rule that matched. Found on the live
  render: a ruleset deployed three times (OWASP: one deployment per host, a blocking one, a log-only
  one) had its match shown under all three, including the one whose host condition the request
  fails. Now credited to one deployment — ruled out if its condition is provably false or it is
  disabled, then the one whose action equals the recorded action (live: the log-only copy). Disabled
  rules and deployments no longer read as "no match" or "ran this ruleset".

- **Request Trace, past "which rule" (2026-10-27, `62f72dcb`).**
  - *7-day slices.* A 30-day search now runs newest-first in week-long slices and stops at the
    hit. Live: the Ray ID a single 30-day query missed is found in the first slice.
  - *Why it matched, why not.* `explain-expr.ts` evaluates each rule's expression against the
    request record. Live, the blocked request's geo rule is proven by `ip.src.continent = "EU"
    (from country NL)`; account deployments read "did not run: http.host …" or "ran this ruleset —
    none of its rules recorded a match". Two things this needed: rule expressions were cut to 500
    characters by `waf-meta.ts` (now 4,096, Cloudflare's cap — the longest live one is 567), and
    `cf.zone.plan` — which Cloudflare adds to every account-level deployment — needed the zone's
    plan, now carried in the trace result.
  - *Surroundings* (`POST /api/request/context`). Live, blocked request: the drafted exception
    covers 152 requests from 66 clients, 109 of them stopped by the geo rule; that rule fired
    22,212 times in 7 days, 289 from this client; the client's hour either side is 52 sampled
    rows of WordPress probing. Request values travel as GraphQL variables, never in query text.
  - *OWASP.* The scoring rule's event carries `score_total` and `score_rules`; live: 131 against
    the deployment's threshold of 60, with the contributing rules named.
  - *Bot detection.* Detection IDs and tags, verified-bot category, decision and JS detection are
    now always selected; live: score 1, tags `chrome_imitator, header_format, scraper`.
  - *Managed-rule options.* A rule skip, a ruleset skip, a Log override and category overrides,
    each with what else it reaches. *Case report:* Markdown download or copy.
  - Fixed while verifying: AI Labyrinth was told to "Block or Managed Challenge" like a rule; a
    deployment with no event read as "matched but no event". Not verified in a browser — the pane's
    Access session had lapsed — so the page was rendered in jsdom against the live responses.

- **One page for a Ray ID: false positives and false negatives (2026-10-27, `fc809574`).** Why
  Was This Blocked? merged into Request Trace (`#/request`); `#/why` links redirect with their
  query. The page now leads with the verdict and the rules top-down, then a review
  (`web/src/lib/waf/ray-review.ts`): a block asks "false positive?" — deciding rule, `matched_vars`,
  scores for and against, and a draft fix (the rule narrowed with `and not (host and path)`, or a
  skip exception for a managed rule); a let-through asks "false negative?" — skips, log-only rules
  (and the override that set them), disabled rules, flagging scores with a draft rule on the score,
  and a draft block rule. The request record follows. A token without WAF read still gets the
  record. Default window is now 7 days. Live: the blocked ray gets mixed signals (attack score 84
  clean, bot score 17 automated) and a narrowed geo rule; the logged ray names both log-only rules
  (one set by a ruleset override) and 2 disabled rules. Found while verifying: a 28–30 day window
  returned the ray as not found while 26 days found it — wide ranges read more heavily sampled
  data — so the not-found card no longer says "widen the window".

- **More accounts, and why a request was blocked (2026-10-27, `c044627c`).**
  - *Added accounts.* The deployment's token reaches one account. **+ Add account** takes a pasted
    read-only token, lists the accounts it reaches, and adds the chosen ones to the switcher. The
    token stays in this tab's session storage and travels as a Bearer header, which the Worker
    already prefers over its own; nothing is stored server-side, and disconnect wipes it. Chosen
    over a deploy-time secret per account, which would have shared the accounts with everyone
    behind Access. Switching to an added account deliberately does not replace the stored sign-in, so
    a reload comes back to the primary account, and the account list keeps coming from the primary
    credential. Also fixed in passing: the palette's account switch did not reset the Bots zone.
  - *Why Was This Blocked? (`#/why`).* Composes the existing trace and rulesets routes — no new
    endpoint. Live: a request blocked on certs.example zone shows "Block by Geography-based rule",
    rule #3 of the zone's custom rules, in red, account rules above it, and the zone's later rules
    greyed as not reached. Two things found while testing on real requests: `matchIndex` does not
    follow phase order (a managed-phase match had index 0, a custom one index 3), so hits are placed
    by evaluation order; and Cloudflare reports `log` as a request's security action, which the
    first build turned into "Log by WAF managed rule" — a logged request is now said not to be
    blocked.

- **WAF counts were sampled (2026-09-28, `c2170fc9`).** WAF Analytics counted `firewallEventsAdaptive`
  rows, which are adaptively sampled — the rows carry no `sampleInterval`, which is why the
  2026-09-12 reading of the 30-day anomaly concluded it was not sampling. The groups dataset reports
  it: about 3 events per row over 6 hours, 4 over 24 hours, 6 over 7 days, 39 over 30 days. Totals,
  the timeline and a new top-countries card now come from `firewallEventsAdaptiveGroups`, read in
  parallel with the rows. Live: 24h blocks 1,406 → **5,739**; 30 days, where rows fell to 8,477
  (fewer than 7 days' 16,690), the full count is 333,910 against 7 days' 100,967 — the anomaly is
  explained and gone from the headline. The per-rule tables are still built from rows, and the page
  says so with the sample size and interval, and names the actions left out of the totals (skip,
  AI Labyrinth). Found while testing: series points placed at their bucket's start landed one chart
  bucket early whenever the window did not start on the hour; they now sit at the bucket midpoint.
  Idea ported from `cf-attack-analyzer`, a half-finished side project whose Worker file was empty.

- **Six items (2026-09-28, `87b13af0`).** Verified against the live account after deploy.
  - *Every upstream call bounded.* `upstreamFetch` gives each Cloudflare request 25s and turns a
    timeout into a 504 in Cloudflare's own error shape, so each section's existing degrade path
    reports it; AI Security's retry loop skips it. 23 call sites moved onto it, and a source test
    fails on any direct `fetch`. Closes the P2 from 2026-09-27.
  - *WAF rulesets cached.* Same 60s per-credential cache as the other configuration routes; live,
    ~20s → 0.15s on a repeat load. Sync bypasses it; auto-refresh does not.
  - *AI-crawler finding.* Reads `ai_training`, `ai_search` and `ai_user` (values from Cloudflare's
    API reference) instead of the deprecated switch, and says a robots.txt `disallow` is not a
    block. Live: all four zones only ask training crawlers via robots.txt and allow search and
    agent crawlers.
  - *Managed-rule overrides in evaluation order.* Each execute rule's overrides are recorded and
    applied per deployment — rule, then the last matching category, then ruleset-wide, per
    Cloudflare's docs — and a changed rule is marked Overridden with its default. Live: 6 execute
    rules carry overrides; 2,230 managed rules carry categories. The "never runs" count for the zone
    with the disabled deployment moved from 852 to 861 as the managed ruleset grew.
  - *Audit Log (`#/audit`).* v2 account audit log under the scope already required. Live: 1,014
    events in a week, 179 of them dashboard analytics queries that the log files as creates —
    hidden by default. Actor IPs and request/response bodies are withheld, pinned by a test.
  - *Access Policy Tester (`#/access-tester`).* Evaluates an application's own policies for a
    described request, following Cloudflare's order of enforcement. Three-valued, so groups not
    entered, device posture or a partly-read list give "depends", never a guess. On live data an
    outside address is denied, with each policy's rule-by-rule trace.
  - *Polish found in the browser:* Policy Tester and Gateway Policies shared a sidebar icon, and the
    Audit Log's action column wrapped word by word at narrow widths. Both fixed. Also restored the
    spacing in 18 import lines an earlier script had collapsed.

- **Review against the tree and the live account (2026-09-27, `fb0da916`).** A read of every
  route, module and doc, checked against the gate and a live probe of each route.
  - *Now verified live:* the token gained Bot Management and API Gateway scopes. **Bot
    management:** all four zones read as Enterprise, confirming the plan-tier inference and the
    decision to count an Enterprise zone as protected without `fight_mode` — those responses carry
    no `fight_mode` or `sbfm_*` keys at all. **API Shield:** 43 saved endpoints, 4 discovered but not
    saved, 2 uploaded schemas and log-only schema validation on one zone (a medium finding), 3
    endpoints on another.
  - *Bug found:* the other two zones answer API Shield configuration with 403 code 10403, "You are
    not entitled for this service", and the page told the operator to add "API Gateway: Read" — a
    fix that changes nothing. Not-entitled is now its own reason, checked before the generic 403,
    with a test built on the live response.
  - *Connect screen:* it listed every optional scope except **Zone Settings: Read**, which every
    PQC verdict depends on. Added.
  - *Docs corrected:* section count (README said nineteen, this file twenty-one and eighteen; there
    are twenty), the OpenAPI version (3.1 → 3.0.3 in two places), five routes and four edge-cached
    routes missing from the route table, eighteen modules missing from the modules table, TanStack
    Table 8 → 9, two storage keys, a test table here that had fallen a dozen files behind (now a
    pointer to the README's), two test files missing from the README's, and "unverified" notes on
    scopes that have since been confirmed. A leftover "unverified" comment on the rate-limit scope
    survived the 2026-09-19 cleanup because its wording differed from what was matched.
  - *Untracked:* `result.html` and `result.yaml`, output of an endpoint-scanning tool committed
    by accident on 2026-09-09. Nothing referenced them and they held no identifiers; the local
    copies are kept.
  - *A hang, bounded where it could be:* during the route sweep, `/api/access/tunnels` returned no
    response at all while every other route answered; it has answered in ~6s on every attempt
    since. The route awaits a GitHub call (the latest-`cloudflared` comparison) that had no
    timeout, so a stalled GitHub could hold the whole Tunnel Map and Findings' tunnels source. It
    is now bounded at 3s and degrades to "latest version unknown", with a test. That the hang was
    GitHub is not proven — the route's Cloudflare reads have no timeout either, which is now an
    open issue.
  - *New open items:* upstream reads without timeouts, the "AI bots not blocked" finding reading a
    deprecated field, and one test that times real delays. All listed above.

- **The API documents itself (2026-09-20, `70c69cb1`).** `GET /api/openapi.json` serves an
  OpenAPI 3.1 document for all 24 endpoints — both credential modes, the success/error envelopes,
  the id parameters, the edge-cache headers and `X-Flarelens-Fresh`, and each route's real error
  statuses — and `GET /docs` serves Swagger UI for it. Both sit behind the same auth as every
  other route, so Access already gates them; `/health` is the one path documented as unsecured.
  Swagger UI is self-hosted (the CSP allows scripts from `'self'` only, so a CDN copy could not
  run) and copied out of `swagger-ui-dist` at build time rather than committed. `/docs` is the
  only path that relaxes the CSP, and only `style-src`, for the inline styles Swagger UI injects.
  A drift test compares the document against Hono's own route table in both directions, so a new
  route cannot ship undocumented — checked by deleting a path and watching it fail.
  *Found in review:* the first build put the Swagger bootstrap in an inline `<script>`, which the
  page's own `script-src 'self'` blocked — the page rendered blank while every header test passed.
  The bootstrap is now `/docs/init.js`, and a test rejects any inline script in that page.
  *Also:* the guard keeping credential reads inside `src/lib/auth.ts` exempts the document module
  for the header *name* it has to print, but the test now also asserts that module never touches a
  request at all.
  *Follow-up the same day:* uploading the document to Cloudflare API Shield failed with
  `failed to construct endpoint URLs: server URL: host not present` — the document declared a
  relative server (`/`). It now names the absolute origin of the request that asked for it. The
  same check turned up a second blocker: API Shield relies on **OAS 3.0 and rejects 3.1**, which
  the document declared. It is now 3.0.3, with fixed values written as one-value `enum`s instead
  of `const`, and tests pin the version, the absolute server, the absence of 3.1-only constructs
  and external `$ref`s.

- **Ten items in one pass (2026-09-19, `c9403a43`).** Built by Sonnet agents in separate worktrees:
  the refactor first on its own, then five in parallel. Each diff was reviewed, merged,
  checked in the gate and verified against the live account.
  - *Route split (#16):* `src/index.ts` 1,624 → 65 lines. The routes moved into 16 files under
    `src/routes/`, with shared helpers in `src/http.ts` and shared types in `src/env.ts` and
    `src/cf-types.ts`. All 21 routes are unchanged and registered in the same order. *One REST
    client (#17):* `fetchCloudflare`/`fetchCloudflareAll` moved into `src/lib/cf-rest.ts`.
    *DNS URL key (#18):* the DNS page's zone filter now uses its own key, `dns_zone`.
  - *Upgrades (#19):* TanStack Table 9, which also removed all 5 known lint warnings, and Vitest 5.
    **TypeScript 7 was skipped:** it is the Go-native compiler, and `typescript-eslint` 8.70
    (latest) requires TypeScript `<6.1.0`.
  - *Findings covers every section (#1):* Tunnels, Zone Health, PQC, DNS, Rate Limits & Bots, WAF
    evaluation order, Gateway Policies and Page & API Shield. Each source shows whether it was
    checked (with a count), is loading, could not be checked (with the reason), or has not been
    opened. Live: 11 high / 35 medium / 69 low. *Executive report (#5):* a self-contained HTML
    download; every interpolated value is escaped.
  - *cloudflared version check (#8):* latest release from GitHub, cached 1h — the app's first call
    to a service outside Cloudflare. Live: **one connector runs 2025.8.1, 13 months behind**; the
    rest run 2026.6.x, about 3 months behind 2026.9.1. *Connector metrics (#7):* the endpoints to
    read come from the `TUNNEL_METRICS` secret, never from a request. Before fetching, the tunnel
    must belong to the account. The fetch uses https only, gives up after 5s, treats a redirect as
    an error, caps the body at 2 MB, and returns only parsed numbers. **Not verified live**: no
    metrics endpoint is published yet (the route correctly answers 404 "not configured").
  - *Gateway Policies (#11):* the account's 33 Gateway rules in enforcement order (DNS resolver →
    DNS → network → HTTP, by precedence), following Cloudflare's order-of-enforcement docs. 14
    findings, including 2 HTTP allow rules with no identity condition and 1 that passes untrusted
    certificates through.
  - *Page & API Shield (#12):* Page Shield is on for 1 of 4 zones (7 scripts, 4 connections, none
    flagged malicious). **API Shield is not checked on any zone:** the token lacks "API Gateway:
    Read", so the page says so instead of showing zeros. It is built from the API docs and has
    not been verified live.
  - *Found in review and fixed:* **a 403 logged the operator out.** Every loader treated 403 as a
    dead session, and routes pass Cloudflare's 403 through, so opening a section the token could
    not read disconnected the user. On Findings, any one of its sources could do it. Now only a
    401 ends the session (`isSessionError`), and a test requires every session-ending call to be
    inside that check; the test fails when a loader is changed back. The Cache loader already
    ended the session on 401 only, which is how the inconsistency showed. Also rejected
    `localhost.` / `*.localhost` as metrics targets.
  - *Noticed, not fixed:* an uncached `/api/waf/rulesets` takes about 20s on this account. It
    fetches every ruleset's detail for every zone and is not edge-cached.

- **WAF evaluation order (2026-09-18, `4cdb50c5`).** Rules Review can now list rules in the
  order Cloudflare evaluates them: custom rules → rate limiting → managed rules; the account
  entrypoint before each zone's; each list top-down; an `execute` rule expands into the ruleset
  it runs. To support this, the WAF metadata now records each rule's position, the ruleset an
  `execute` rule runs, and where each ruleset is deployed (live: all 2,322 rules have a position,
  14 deployments). Live findings: **one zone disables its Cloudflare Managed Ruleset
  deployment, so 852 managed rules never run in that zone**. Cloudflare Exposed Credentials Check
  and Managed Free are deployed nowhere. No rule on the account blocks every request.
  Fixed on the way: account custom rulesets were labelled "Managed". The entry recorded for a
  ruleset from the rule that deploys it assumed managed, and overwrote the ruleset's own entry
  whenever the deploying rule was read later (7 rulesets on this account). The real entry now
  always takes precedence, in either read order. The first deploy (`53721ea5`) had two
  misleading displays, fixed before release: "852 rules never run" gave no zone, and each
  deployment row showed its ruleset's events summed across every zone, even when that zone had
  the deployment disabled.
  Known limits, stated on the page: managed-rule overrides are not applied; "never runs" is only
  claimed behind a disabled deployment or a rule whose expression is literally `true`.

- **Audit pass: bugs, security, debt (2026-09-17, `5eaae590`).** Fixes:
  - *CSV formula injection.* Exports include text other people control: WAF request paths,
    DNS TXT content, application names. A cell starting `=`, `+`, `-`, `@`, tab or CR now gets a
    leading apostrophe, so spreadsheets show it as text instead of running it as a formula.
    Numbers are not changed.
  - *CSV encoding.* Downloads now start with a UTF-8 byte-order mark. Without it, Excel shows
    Thai application names as unreadable characters.
  - *Unchecked ids in upstream paths.* `/api/zones` and `/api/data` put `account_id` into the
    Cloudflare URL without checking it. The allowlist blocked this in server mode, but a caller
    using their own token could send a path-shaped value. Both routes now require a 32-hex id,
    like every other route. List ids taken from policy rules must be UUIDs before they go into a
    path. The allowlist test now accepts either refusal code (400 or 403); it still requires
    that nothing reaches Cloudflare.
  - *Blocked browser storage crashed the app.* When a browser blocks site data, simply touching
    `sessionStorage` throws, and the session, prefs and progress hooks did so while the app was
    starting. They now go through `web/src/lib/storage.ts`, which never throws. The new test was
    checked by putting one unguarded call back: the test failed.
  - *Hono advisories.* 7 moderate advisories, fixed by moving to 4.13.8 (`package.json` now
    requires at least that version). Other dependencies were updated within their existing
    version ranges. `npm audit` reports 0.
  - *Duplicated Cloudflare client code.* `mapWithConcurrency` had five identical copies and the
    paginated list reader had four. Both now live in `src/lib/cf-rest.ts` (−157 lines).
  - Checked and left alone: the `zone` value kept in the URL is shared by App and the DNS page.
    App does nothing with it on `#/dns`, so DNS deep links work, but the arrangement breaks
    easily if either side changes.

- **Tunnel Map connector details (2026-09-17, `0f744ea2`).** Clicking a tunnel opens a detail
  panel: its connectors (cloudflared version, architecture, start time, features) and each
  connector's edge connections (data center, when opened, source IP, reconnecting). Also its
  hostnames and private routes. Connectors come from `GET /cfd_tunnel/{id}/connections`. Cloudflare
  deprecated the `connections` field on the tunnel list on 2026-07-09, so the app now reads that
  field only when the connections call fails. Live: 8 tunnels,
  no read errors. One tunnel runs two connectors on different versions (2026.6.0 / 2026.6.1),
  five healthy tunnels run a **single connector with no redundancy**, two are down with none.
  **CPU and memory are not available**: Cloudflare's API does not report them, and `cloudflared`
  serves them only on its local Prometheus endpoint, which the Worker cannot reach. The page says
  so. Cost: 8 more upstream calls, so an uncached `/api/access/tunnels` went from about 4.0s to 5.3s.

- **WAF Rules Review grouped by ruleset (2026-09-17, `6394e637`).** A flat list of 1,208 rules,
  25 per page, did not show which ruleset a rule belongs to until each card was read. Rules are now
  grouped by ruleset id (collapsible, busiest first, 10 rules shown before "Show all"). On the
  live account that is 28 rulesets. Grouping by name would have merged rulesets from different zones: five
  zone custom rulesets are all called `default`, so zone custom groups now show their zone.
  Managed groups do not: one managed ruleset id is deployed to many zones, and the metadata keeps
  only one of them. 59 events on 3 rules not in the metadata are grouped last as *Unattributed*.

- **Five features in one pass (2026-09-17, `286c5402`).** Implemented by three Sonnet agents in
  separate worktrees, then reviewed, merged, fixed and verified against the live account:
  - *DNS Records (`#/dns`)* — 46 records across 4 zones, no zone errors. Review caught a private
    address graded as an exposed origin; it is now `internal-address`, matching Zone Health.
  - *Rate Limits & Bots (`#/bots`)* — 7 rules on one zone, three zones with none, account
    entrypoint 404 read as a real zero. Review caught three misreadings of bot settings: "Block AI
    bots" (offered on every plan) marking a zone Enterprise, Super Bot Fight Mode set to `allow`
    counted as on, and an Enterprise zone without `fight_mode` flagged unprotected. The live UI
    showed two more: "Not checked" printed twice, and a "0 on" headline when all four zones were
    unreadable, which now says "Unknown".
  - *Command palette (⌘K)*, *saved views* (per account, localStorage) and a *system* theme mode,
    with `web/public/theme-init.js` setting the theme before first paint (the CSP blocks inline
    scripts). The sidebar and the palette read one nav list (`web/src/components/shell/nav.ts`),
    and a test checks that every route appears in it exactly once.
  - *Process note:* two of the three agents stalled on a 600s watchdog — one had already
    committed, the other was resumed and finished. The vite dev proxy against production needs
    `secure: false` from this network: TLS inspection breaks Node's certificate chain, while curl
    uses the system trust store.

- **Tunnel Map gained a flow diagram (2026-09-16, `3a924e84`).** The table says what each
  destination is; it cannot say that most of the estate is gated yet reaches no tunnel. Three
  columns — Access → tunnel → origin — each ribbon one destination tall. An earlier four-column
  draft opened with application type, but "no Access app" and "ungated" are the same rows under two
  names, so that column was dropped. Drawn against the live account before shipping, which caught
  three things tests could not: "reaches a tunnel" was rendered in the Cloudflare brand orange and
  read as a warning next to the red exposure bands (now emerald), long tunnel names ran into the
  middle of the drawing (now right-aligned outside it), and the "No tunnel" node was grey while
  carrying all eight unidentified origins (now amber, matching its own ribbons).

- ~~`tests/` was not type-checked~~ (2026-09-15, #9). `tsc -b` now builds two more projects —
  `tests/tsconfig.json` (Workers types + Node, no DOM) and `tests/components/tsconfig.json` (DOM +
  JSX) — referencing the source projects they import, so tests are checked against the real
  declarations. One real stale fixture surfaced: `GroupsPage.test.tsx` built `RuleContext` as
  `{ idpNames, groupNames }` lookup maps while the real type takes resolver functions. Verified the
  check bites: a planted wrong type in a node test, a planted wrong type in a component test, and
  that exact stale fixture each fail `tsc -b`. `tests/tsconfig-references.test.ts` fails if the
  root tsconfig stops referencing either project; a shared typed `ctx()` in
  `tests/helpers/execution-context.ts` replaced nine ad-hoc mocks.

- **Feature batch #5–#7, #10–#13 (2026-09-14, deployed as `8bb29774`).** Assessed first, implemented by
  Sonnet agents in worktrees, then reviewed, corrected and verified against the live account:
  - *Access posture findings:* long sessions, session cookies without `HttpOnly`, CORS wildcards,
    broad allows with no second condition. On live data 23 of 29 apps lack `HttpOnly`; before
    shipping a finding that fires that often, the API field was checked against the real
    `CF_Authorization` Set-Cookie header, which indeed carries no `HttpOnly` flag.
  - *Zone Health (new section):* see the modules table. The live run caught a false positive the
    tests could not — Google's `dv.googlehosted.com` verification target is NXDOMAIN by design and
    was reported as a high takeover risk; validation targets are now skipped and counted. Review
    also added unissued certificate packs as findings and stopped the DNS card calling a partly
    unread account "clean".
  - *Edge cache:* see API routes. Review replaced an age caption that went stale on screen with a
    clock time, and made malformed entries a miss.
  - *Allowlist coverage:* deleting the scope check from `/api/pqc/report` passed the entire suite —
    only 5 of 15 scoped routes had it pinned. All 15 now do; 19 mutants killed.
  - *Also:* PQC excludes underscore-prefixed validation records (the lone "not ready" row was an
    ACME record); WAF warns beyond 7 days; server mode no longer refetches accounts at bootstrap.
  - *Deploy note:* the first attempt failed with `Authentication error [code: 10000]` because the
    deploy shell had sourced `.dev.vars`, and wrangler accepts `CF_API_TOKEN` as a legacy alias for
    its own token — so it tried to deploy with the app's read-only token. Deploy from a shell
    without `.dev.vars` loaded.
  - *Process note:* worktree isolation branched agents from `origin/main` (10 commits stale), and a
    `node_modules` symlink got committed and overwrote main's install on merge. Both caught before
    anything was pushed; history rewritten locally, `.gitignore` now matches symlinks.

- **API latency cut by two-thirds (2026-09-12).** `/api/data` and `/api/access/tunnels` each
  fetched `/access/apps/{app}/policies` for every application — 29 round trips at five at a time,
  about six seconds — although `GET /access/apps` already embeds identical policy objects (verified
  field by field for all 29 apps). They now read the embedded policies and fetch individually only
  for apps whose `policies` field is absent (`private_ip` today), so `policies_error` still means
  what it says. The tunnel map's configuration, route and Worker-domain reads now run together,
  and PQC's adoption probe runs alongside the readiness report. Production, before → after:
  `/api/data` 13.8s → 4.4s, tunnels 12.7s → 4.0s, PQC 6.5s → 4.3s. Responses compared before and
  after on live data: tunnels byte-identical, data identical apart from Cloudflare's own
  nondeterministic array order, PQC identical apart from adoption counts in a window that slid
  two minutes.

- **Loading states say how long and show what is stale (2026-09-12).** `useEstimatedProgress`
  computed an ETA nothing rendered. The bar now carries a caption — a countdown only when the
  estimate came from a measured load and is still ahead of the clock, elapsed time otherwise,
  and "taking longer than usual" once a load outruns its estimate — and the content under it dims
  with `aria-busy` while stale. Shared through `LoadingVeil`.

- **UI/UX consistency pass across every section (2026-09-13).** An audit against every page found
  the app had two design generations, split exactly rather than randomly: nine sections framed
  themselves one way and five another, six drew a headline number one way and three another, and
  refresh lived in the top bar on three sections and inside the page on eleven under a different
  name and two different styles. Root cause was the absence of any shared style module — nine
  byte-identical `CARD` constants, five byte-identical `StatCard` components — so every new page
  copy-pasted from whichever page its author happened to open. Resolved in four commits: tokens
  (`web/src/lib/ui.ts`), shared components (`PageShell`, `StatCard`, `EmptyState`, `Tabs`), an
  accessibility sweep, and one refresh control. Three accessibility defects were fixed along the
  way — 58 uses of `text-zinc-400` with no dark-mode pair (about 2.8:1 on white, failing WCAG AA),
  17 elements whose `outline-none` left keyboard focus invisible, and two tab strips carrying half
  the ARIA pattern with no tabpanel and no arrow keys. Everything that has no runtime failure mode
  is pinned in tests.

- ~~Bound token lacked `Zone: DNS: Read` and `Zone Settings: Read`~~ — both granted; verified
  against the deployed endpoint 2026-09-12. PQC Readiness now returns **35 hostnames with zero
  errors**: 19 ready, 15 eligible, 1 not-ready, and 13 TLS hygiene findings across four zones.
  Measured post-quantum adoption is live at **33.3%** (3,838 of 11,519 measured requests) over 93
  hostnames, via the `clientTLSKeyExchangeGroup` dimension.

- ~~`useHashSyncedState` adopted URL params on mount only~~ — keyed on `route` as well, so a
  hand-edited cross-route deep link is adopted rather than overwritten. The hook gained a
  required `route` argument, which is why three call sites changed.

- ~~Worker's `CfGroup` understated what the endpoint returns~~ — widened to match the client's
  declared shape.

- ~~No git remote, and nothing enforcing the gate~~ — published at
  `bkrbybk-org/flarelens` with a GitHub Actions workflow running `npm run check` and
  `npm run lint` on every push and pull request. There is deliberately no deploy job: deployment
  needs account, zone and Access ids that this repository does not carry, and supplying them as
  Actions secrets would put the deployment's identity back into a public repo by another route.
  Deploys stay local, through the gitignored `wrangler.local.jsonc` and `npm run deploy:live`.

- ~~Bound token lacked `Workers Scripts: Read`~~ — scope added 2026-09-08 and verified live
  through Access: `/api/workers/scripts` returns 8 scripts, and the Tunnel Map now classifies 29
  rows as tunnel 15 / worker 5 / cloudflare 3 / unknown 6. The five that previously read "no route
  found" name their Worker (`certs`, `flarelens`, `worker-one`, `worker-two`,
  `worker-three`). The six still unknown match no Worker script name, so their origins are something
  else — not a scope gap.

**2026-09-08 — the P2/P3 sweep.** Everything below was closed in one pass; only the two entries
that need a change in the Cloudflare dashboard are still open above.

- ~~AI Security cached client IPs and payload ciphertext at the edge~~ — the per-zone GraphQL
  query is now **split**: aggregates (counts, series) are cached under the same token-fingerprint
  key, per-request rows are re-fetched every load and never written. `RESULT_VERSION` bumped to 6
  so entries written by the old shape are not read back. Costs a second round trip per zone on a
  cold cache. Posture and the split are documented in [README.md](README.md).
- ~~`buildMitigations` doc/code mismatch~~ — decision: severity-first ranking is correct (a block
  is a live configuration choice that can be removed; the tier is what the category costs when it
  gets through). Comment rewritten to state that; the test's NOTE calling the comment wrong is
  gone. No behaviour change.
- ~~`graphBuckets` clamped out-of-window events into the edge buckets~~ — now excluded. An event
  exactly at `end` still lands in the last bucket, since the window is inclusive of its own upper
  bound. `tests/waf-chart.test.ts` updated from pinning the bug to asserting the fix.
- ~~Connect screen did not list the newer sections' scopes~~ — `OPTIONAL_PERMISSIONS` now carries
  Cloudflare Tunnel: Read and Workers Scripts: Read, and the Analytics: Read entry names every
  section behind it. Matches the README table.
- ~~No live schema-probe readout~~ — `/api/ai-security/analyze` now returns a `schema` block
  (dataset, probe time, one row per detection field with the field name and what is lost when it
  is absent), rendered as a collapsed "Detection field coverage" panel. A KPI that is zero because
  the field does not resolve is now distinguishable from one that is zero because nothing fired.
  The other two gaps in that entry — custom absolute range and bar drill-down — had already
  shipped (`isAbsolute` windows; `injectionScores` backs the histogram drill-down).
- ~~Prompt decryption could reject a correct key~~ — the key is now accepted as base64 **or** hex
  (with or without `0x`). Every character of a 64-char hex key is legal base64, so it used to
  decode silently to 48 bytes and report "must be 32 bytes" against a perfectly good key. The
  live-payload check is still worth doing, but that failure mode is gone.
- ~~Gateway block classification unverified~~ — checked against Cloudflare's published policy
  vocabulary (2026-09-08): HTTP `action` is `allow`/`block`/`quarantine`/`isolate`/`off`, DNS
  `resolverDecision` is camelCase (`blockedOnBlockPolicy`, `allowedOnNoPolicyMatch`,
  `overrideForSafeSearch`). Only block and quarantine stop traffic and both are matched;
  `isolate` and the rewrite actions are correctly not blocks. `isBlockedVerdict` is exported and
  table-tested against that vocabulary, and the reading is written down in the README.
- ~~`waf-meta.ts` managed-`execute` and entrypoint paths uncovered~~ — four fixtures added: the
  managed ruleset indexed by its own id, child rules keyed by both id and ref, the custom
  firewall entrypoint keeping a disabled rule, and a 403 on the detail fetch costing the child
  names rather than the whole scope.
- ~~`.claude/launch.json` hardcoded the nvm `v24.16.0` path~~ — plain `npx` again.

- ~~Section snapshots leaked across accounts~~ — the cross-page WAF/Cache store was untagged module
  state that was never cleared, so after switching customers the Findings page showed the previous
  customer's rules *and* reported that section as "checked". Snapshots are now account-scoped
  (`8c2f04d`); verified end to end, and removing the guard fails two of the four new tests.

- ~~`engines.node` said `>=20.19.0` while Wrangler 4 requires `>=22`~~ — corrected to `>=22.0.0`. This mismatch already caused a real `Wrangler requires at least Node.js v22.0.0` failure; README repeated the wrong figure and is now fixed too.
- ~~Access Groups had no Sync button~~ — `showSync` now covers `access` and `groups`, the two routes that render the `/api/data` payload. *(Superseded 2026-09-13: every section now reloads from the top bar's Sync via `useSectionRefresh`; no section has an in-page Refresh.)*
- ~~`node_modules/` empty, `npm test`/`lint` failing with `Cannot find package 'vitest'`~~ — environment only, restored with `npm install`. Noted because the symptom looks like a code failure but isn't.

---

## Next tasks

| Task | Why | Size | Blocked by |
|---|---|---|---|
| **CD** — deploy from GitHub Actions (CI already runs `check` + `lint`) | Deploys are local only | S | A way to supply account/zone/Access ids without putting them in the public repo — the reason there is no deploy job today |
| **Per-user Access and Gateway breakdowns** | `userUuid`, `email`, `deviceId` are available and deliberately unqueried. (AI Gateway's per-user view, from its `user` tag, was decided separately on 2026-11-04 and does not extend to these) | S | **A privacy decision, not a technical one** — and under a shared bound token those reads are attributable to nobody |

---

## Conventions

- **Commits:** Conventional Commits, imperative subject ≤50 chars, body only when the *why* isn't obvious.
- **Gate:** CI must pass on a branch before `npm run deploy:live` will ship it, and before GitHub accepts it on `main` (ruleset "main needs green CI"). Locally, run the tests for what changed (`npm run test:changed`). `npm run lint` should show 0 errors and 0 warnings (the 5 TanStack warnings went away with Table 9).
- **Verification pattern:** for anything visual or layout-related, **measure, do not reason**. Two consecutive shell-scrolling fixes were shipped on plausible CSS reasoning before the cause was found by reading `html.scrollHeight` in the running app. The harness is described under Development in [README.md](README.md).
- **Layout invariants:** the shell is a fixed-height flex column and each section owns its scrolling. `<main>` must keep `relative` (containing block), `overflow-hidden` (clipping) and `min-h-0` (shrinkable), and every section renders inside [PageShell](web/src/components/PageShell.tsx), which owns the `h-full overflow-auto` that used to be copied into each page in two spellings. [tests/shell-layout.test.ts](tests/shell-layout.test.ts) pins all of it, including the one deliberate exception (Applications) — none of these fail loudly.
- **Data honesty (Cache section):** never redistribute unattributed traffic with synthetic weights, never present mock data unlabeled, and let a genuinely quiet zone show zeros. See the note at the end of [README.md](README.md).
