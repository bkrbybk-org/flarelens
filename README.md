# Flarelens

Ops dashboard for Cloudflare: one pane of glass for reviewing an account's **Zero Trust** configuration and telemetry, **security** posture (WAF, AI Security, PQC readiness, request forensics, client & API protection), **cache rules**, and **developer-platform usage** — twenty-three sections served entirely from one Cloudflare Worker.

## Sections

| Route | Section | Scope | What it shows |
|---|---|---|---|
| `#/access` | Access Applications | account | Apps and their policies, with include/require/exclude rules rendered as readable sentences; filterable/sortable table, per-app detail drawer, and a **Logins (7d)** column showing how many times each application was actually signed into. Unknown and zero are distinct: a dash means the telemetry could not be read and says why, an amber 0 means nobody signed in this week |
| `#/groups` | Access Groups | account | Two tabs over the account-level configuration applications attach by reference. **Reusable policies** (default) is a sortable, filterable table — decision, rule counts, attached applications, created/updated — sorted by last update, with Excel-style column filters, a column selector with drag-to-reorder (Created hidden by default), search, CSV export and an expandable row showing the policy's rules; a policy attached to nothing is flagged, since it enforces nothing. A rule referencing a Zero Trust list resolves to the list's name and size, with its entries expandable inline. **Rule groups** lists Access Groups with their rules, cross-referenced to the applications whose policies use them. Deep-linkable as `#/groups?tab=groups` |
| `#/access-tester` | Access Policy Tester | account | "Would this person get into this application?" without anyone logging in. Pick an application and describe the request — email, identity provider and its groups, country, source IP, or a service token — and the app's own policies are evaluated the way Access does: Bypass and Service Auth first, then Allow and Block by precedence, first match wins, deny when nothing matches; Include/Require/Exclude as OR/AND/NOT, Access groups evaluated recursively, reusable policies resolved, email and IP lists checked against their entries. Three-valued: a rule it cannot decide (groups not entered, device posture, certificates, a list too long to have been read in full) is marked ?, and if one of those could change the outcome the verdict is **Depends** rather than a guess. Each policy shows which of its rules matched. See [web/src/lib/access-eval.ts](web/src/lib/access-eval.ts) |
| `#/access-usage` | Access Usage | account | Access login telemetry from `accessLoginRequestsAdaptiveGroups`: volume with a success/failure split, and top applications, identity providers and countries. Cloudflare caps this dataset at a 1-week window |
| `#/request` | Request Trace | account or zone | One request investigated by Ray ID — built for false-positive and false-negative reports. **Verdict:** the request's firewall matches laid over that zone's rules in evaluation order (custom, rate limiting, managed; account before zone; top-down), the deciding rule in red, later rules *not reached*; hits placed by evaluation order, not `matchIndex`. **Why it matched / didn't:** every rule's expression is evaluated against the request record condition by condition (`web/src/lib/waf/explain-expr.ts`, three-valued: a field the record lacks — headers, IP lists — is "can't tell" and only decides where nothing definite does; continent derived from country; zone name and plan from the zone). Every rule shows its action (the effective one — `*` where a deployment override sets it) and a collapsible condition: the expression, each condition's result and the request's value. Rules before the deciding one show why they did not match; rules after it flag "would also match" — what an exception would hand the request to; disabled rules say they never run; a deployment says whether it ran its ruleset. A ruleset deployed several times gets the match credited to one deployment — not one whose condition the request fails or that is disabled, preferring the one whose action equals the recorded one. **Review:** blocked → "false positive?" (deciding rule, `matched_vars`, scores for and against, verified bot, and drafts: the rule narrowed with `and not (<host and path>)`; for a managed rule a rule skip, a ruleset skip, a Log override or a category override, each saying what else it reaches; for an OWASP block the contributing rules from `score_rules` and the score against the deployment's threshold); let through → "false negative?" (skips, log-only rules and the override that set them, disabled rules, flagging scores with a rule on the score, a draft block rule). **Surroundings** (`POST /api/request/context`, sample-adjusted group counts): how many requests the draft would cover, their outcomes and distinct clients, and how many of the deciding rule's events an exception would release; the rule's events across the zone (this client, this path, top hosts, paths, countries, networks); and the client's sampled requests an hour either side. **Bot detection:** score and source, decision, verified-bot category, detection IDs and tags. **Record:** firewall events, scores, fingerprints, fields swept from the schema, a payload-logged body decrypted in the browser. **Case report:** download or copy as Markdown (request data escaped). The window is searched in 7-day slices, newest first — one wide query can miss a request a narrower one finds. If the WAF rules can't be read the record still shows. Deep link `#/request?ray=…` (old `#/why?ray=…` links redirect); offered from the command palette for a Ray ID |
| `#/tunnels` | Tunnel Map | account | The chain behind a self-hosted app: public hostname → Access application and its policy decisions → Cloudflare Tunnel → origin service. Opens with a flow diagram — Access → tunnel → origin, one ribbon row per destination — so the proportion of the estate that is gated, exposed or unidentified reads before any row does; clicking a tunnel filters the table. Flags both gaps — a tunnel ingress with no Access app in front of it, and an Access app whose hostname no tunnel serves. Several Access apps can share one hostname (path-scoped apps, or the Cloudflare-hosted apps on the team domain): each gets its own row, a tunnel rule serving that hostname counts for every one of them, and an app's path shows beside the hostname. Clicking a tunnel in the Tunnels list opens its details: status, config source, connected-since, and every `cloudflared` connector — version, architecture, start time, features, and each edge connection's data center, open time, source IP and reconnect state — plus the hostnames and private routes it serves, and who created the tunnel and who last changed it — also one line per tunnel in the Tunnels list (from the audit log, two account-wide reads for the whole list once the map has loaded, not reads per tunnel: the creator is the tunnel create logged just before `created_at`; where Cloudflare logged no create, the first person to act on the tunnel within 15 minutes is shown as a lead, not as the creator; nothing older than the log's 18 months). Health notes flag a single connector (no redundancy), connectors on different versions, connectors holding fewer than four connections or reconnecting, and a connector running an old `cloudflared` (compared against the latest GitHub release, shown next to each version badge and in the Tunnels list; info if a few releases behind, warn past ~6 months). CPU, memory and per-tunnel request/error counts are not reported by Cloudflare's API; where an operator has published `cloudflared`'s own metrics endpoint through the deploy-time `TUNNEL_METRICS` config, a "Load metrics" button in the drawer reads it on demand — see [Connector metrics](#connector-metrics) |
| `#/gateway` | Gateway Usage | account | Zero Trust Gateway: DNS resolver queries and Gateway HTTP requests over time, split allowed/blocked, with top categories, policies, hosts and actions |
| `#/gateway-policies` | Gateway Policies | account | The account's Gateway *rules* (not telemetry), laid out the way Cloudflare's documented [order of enforcement](https://developers.cloudflare.com/cloudflare-one/policies/gateway/order-of-enforcement/) actually runs them: DNS resolver, then DNS, then Network (L4), then HTTP, ascending precedence within each. DNS's own pre- vs post-resolution selector ordering is not modeled — the view says so rather than guessing. **Findings:** disabled rules, a rule sitting behind an earlier enabled terminating rule of the same type whose traffic/identity/device-posture are all empty or literally `true` (only this narrow case is claimed, as in WAF's evaluation order), an HTTP `allow` rule with no identity condition, `off` (Do Not Inspect) rules, and `rule_settings.untrusted_cert` set to `pass_through`. Type filter and search deep-link via `#/gateway-policies?gp_type=http&q=…`; CSV export. See [src/lib/gateway-policies.ts](src/lib/gateway-policies.ts) |
| `#/pqc` | PQC Readiness | account | Post-quantum coverage per hostname: every A/AAAA/CNAME record in the account's zones, split by the two TLS legs — visitor→Cloudflare (proxied and TLS 1.3 on, so X25519MLKEM768 is offered) and Cloudflare→origin (tunnel, Cloudflare-hosted, automatic key exchange, or plain HTTP). Ranked worst first, with per-zone TLS settings and CSV export. The zone table also grades each zone's allowed TLS 1.0–1.2 cipher suites — forward secrecy and AEAD judged separately, obsolete families called out. A separate "TLS posture" section grades zone hygiene (minimum TLS version, Full vs Full-strict, HSTS, Always Use HTTPS) — real gaps, but never a verdict input. Underscore-prefixed validation records (ACME, DKIM) are excluded from the verdicts and counted, not dropped |
| `#/zone-health` | Zone Health | account | **Certificates:** expiry across the three sources Cloudflare exposes separately — managed edge packs (flagged under 7 days, since they should have renewed; a pack that never issued is flagged too), uploaded custom certificates (14/30 days) and Origin CA (30 days) — each reported as *not checked, with the missing permission* when Cloudflare refuses it. **DNS hygiene:** CNAMEs to tunnels that no longer exist, external CNAME targets that return NXDOMAIN (subdomain takeover), DNS-only records publishing an origin IP, and exact duplicates. Every check that could not run is listed as unknown with its reason, and the clean state states how many records were checked |
| `#/dns` | DNS Records | account | Every DNS record across the account's zones in one sortable, filterable table — zone, type, name, content, proxy status, TTL (Cloudflare's TTL=1 sentinel rendered as "Auto", never "1s"), flags and last modified. Flags a DNS-only A/AAAA record that could be proxied as an exposed origin. Search, type and zone filters (deep-linkable via `#/dns?type=CNAME`), CSV export, and a per-zone error list for any zone whose DNS read failed — reported with its reason, not dropped |
| `#/waf` | WAF Analytics | account or zone | `firewallEventsAdaptive` telemetry correlated against ruleset metadata: KPIs, events-over-time, per-ruleset/rule tables, action-drift detection, per-rule drill-down. **Rules Review** groups every rule under its ruleset — collapsible, busiest first, with rule, disabled and drift counts per ruleset, the zone named on zone custom rulesets (their entrypoints are all called `default`), and rules missing from the ruleset metadata collected last as *Unattributed*. An **Evaluation order** toggle lays the same rules out the way Cloudflare runs them: custom rules → rate limiting → managed rules, account entrypoint before each zone's, each list top-down, with `execute` rules expanding into the ruleset they run. It marks rules that never run — behind a disabled deployment, or behind an enabled terminating rule whose expression is literally `true` — per zone, and lists rulesets nothing deploys. Managed rules are shown as each deployment runs them: its per-rule, per-category (the last matching category wins) and ruleset-wide overrides are applied and the rule is marked **Overridden** with its default — one managed ruleset is often deployed several times with different overrides. Overlap between narrower expressions is not analysed. Totals, the events-over-time chart, a top-countries card and each rule's count (per action, in the ruleset table, Rules Review, the drill-down and the WAF findings) use Cloudflare's full, sample-adjusted counts (`firewallEventsAdaptiveGroups`); hosts, paths, clients and timing come from sampled rows, and the page states the sample size, the average sample interval and any actions left out of the totals (skip, AI Labyrinth). A rule that fired but has no sampled row still gets its row, marked *not in the sample*, and the drill-down says how many sampled events its top lists hold. Past 7 days a note warns that hosts, paths and timing are a sparse sample |
| `#/bots` | Rate Limits & Bots | account or zone | Configuration review, not telemetry. **Rate limiting:** every rule on the `http_ratelimit` phase entrypoint ruleset, per zone and account-wide — description, action, expression, characteristics, threshold ("N req / period"), mitigation timeout. A 404 on the entrypoint is a real, checked zero; a 403 is reported as not checked, naming the missing permission, and never rendered as zero. **Bot management:** per-zone settings (Bot Fight Mode / Super Bot Fight Mode / Enterprise Bot Management fields), with the plan tier inferred from which keys Cloudflare's response carries and unknown keys passed through untouched. **Findings:** a zone with no rate-limit rules, a disabled rule, a rule that only logs, bot protection entirely off, JS detection disabled, and AI bots not blocked — each severity-ranked, and never raised from a check that came back unknown |
| `#/ai-security` | AI Security | account or zone | Prompt-injection, PII, unsafe-topic and custom-topic detections on LLM traffic: KPIs, detections over time, endpoint/country/session breakdowns, ranked mitigations, and a flagged-request table with per-row prompt decryption |
| `#/shields` | Page & API Shield | account, optional zone (`?sh_zone=<id>`) | **Page Shield** (verified live): per-zone enabled/disabled, scripts and connections observed on the page (host, first/last seen, page count, status, malicious-domain/URL flags, third-party detection against the zone's own domain), and content-security policies. Rendered as text, never as auto-navigating links — these hosts and URLs are third-party-controlled strings. **API Shield** (built from Cloudflare's documented API shapes, verified live on 2026-09-27): saved vs. discovered-but-unsaved endpoints, schema validation mode and uploaded schemas, session identifier configuration — a zone whose read fails shows "not checked" with its reason rather than a bare zero: a missing token scope names the scope, and a zone without API Shield (Cloudflare's 403 code 10403, "not entitled") says so, since no scope would change it. **Findings:** Page Shield disabled (low), malicious domain/URL flag (high), new third-party script within 7 days (info), zero policies with scripts present (low), discovered endpoints not saved (low), schema validation absent/log-only with schemas uploaded (medium), no session identifier (info) — API Shield findings only ever come from a read that actually succeeded. Scripts/connections CSV export, capped at 500 rows per zone with a truncation flag |
| `#/cache` | Cache Rules | zone | Whole-zone hit ratio, requests and cache statuses compared with the equally long window just before; cache rules with last-match traffic attribution (from the busiest 2,000 paths), hit-ratio health grade, insights, URL tester (client-side wirefilter evaluation) |
| `#/workers` | Workers Analytics | account | Per-script invocation telemetry from `workersInvocationsAdaptive`: requests, errors, subrequests and CPU P50, as summary cards, a line/bar chart by worker, and a per-worker table with error rates |
| `#/workers-ai` | Workers AI | account | Inference analytics from `aiInferenceAdaptiveGroups`: requests, neurons, input/output tokens, average latency and errors, with a per-model table plus request-source and error-code breakdowns |
| `#/ai-gateway` | AI Gateway | account | AI Gateway proxy traffic, overview first and drill-down after, laid out for a demo: **four headline cards** (spend with this month's forecast and budget status, requests, tokens, users — sessions on an account that tags no users), a one-line **health strip** (error rate, gateway cache, latency p50/p95, prompt cache), **At a glance** (three lines, the rest one click away), the **chart** (opens on spend, or on requests when nothing in the window is priced; Group by and measure in view; granularity, chart type, spend line and budget under *Chart options*), three **donuts** (user, model, provider by default; ring above a legend with value and share, side by side once the card is wide enough), a **Who uses what** Sankey (user → gateway → model → **action** by default — what AI Gateway did with the requests: *Passed*, *From cache*, *Blocked* (HTTP 422 or 424, how Guardrails refuse; a DLP block answers 400 and reads as *Failed*, as any bad request does), *Rate limited*, *Cancelled* (499) or *Failed*, told from each request's status and cache and rate-limit flags, as the dataset records no action as such, each in its own fixed colour; or without the action, with the provider between gateway and model, user → gateway → action, or starting from the model — *Columns*; with a tag key picked on the page, *team → user → model* or *team → gateway → model → action*, the tag column named after the key (not a drill filter); colour by **latency** too (p95 per path, request-weighted where groups fold: under 10 s, 10–60 s, 60 s+); **Tour** traces the first column's six busiest nodes in turn, 5 s each, until the presenter picks something; **Save PNG / Save SVG** writes the diagram with its column names, colours and figures for slides (page-only attributes stripped, so a hidden name stays hidden); a pinned trace through *Blocked* links to the AI Security events of the same window; pinned *Blocked* also says why, from the logs ("11 category not logged, 2 Prompt Injection (P1, prompt)"), and a pinned `dynamic/…` model names the models its route can send to; a column's *Other* names what it holds on its tooltip and when pinned; *Size by* requests, tokens, spend or errors — the chart's measure by default, but requests whenever the action column shows, since blocked and cached requests cost nothing and would not be drawn by spend; sized by spend, the diagram says how many requests it leaves out; bands sized by the chart's measure, errors included, untagged traffic as its own "(not tagged)" flow; *Colour by* any shown column — each band carries that column's key the whole way across — or by error rate or gateway cache hit rate in three steps; the three biggest bands carry their figure, and *Small paths* leaves out paths under 1% or 5% for a screen across a room; a *Table* view lists every path with requests, tokens, spend, errors and cache rate, a drill per row, and *Export CSV* for chargeback; pointing at a node or a band lights the exact paths through it, and a click, tap or Enter pins that trace with a *Drill into* button — one filter for a node, user + gateway or user + gateway + model at once for a band — Esc or *Clear* to let go; against the window before, new paths are outlined (when they are the exception) and *New this window* / *Gone quiet* list them), an *At a glance* line naming the gateway whose traffic most often carries no user tag (by spend, or by requests where the untagged traffic is cheap), on a wide screen *At a glance* beside the chart so the page down to the donuts fits a 1080p presentation screen, and under *More detail* three sections that start closed — **Breakdown**, **Session health** (with active days) and **Recent requests** — each with a one-line summary beside its heading. **Headline figures** — requests, tokens, spend (and per request), error rate (and rate-limited), gateway cache hit rate (with an estimate of what it saved: each model's average cost for a request that reached it, times its requests answered from cache), p50/p95 latency, prompt cache (share of input tokens the provider read from its cache, and of requests), sessions (distinct sessions; distinct users as a count only, or "no user ids sent"), active days (of the window, with spend and requests per active day) — each with its change against the same-length window just before (rates in points; neutral for volume, red/green where a direction is bad). **At a glance**: the few things worth reading first — a cache collapse, slower responses, spend multiplying, the model taking most of the spend, the slowest tail, where errors come from and their status codes — each with a *Drill in* link. **Timeframe** buttons on the page (1 h to 30 d, the same setting as the top bar). **Cost view** over the chart, modelled on a cloud cost-management page: actual spend, a forecast for the calendar month at the window's daily rate, and a monthly budget (per account, kept in this browser) with an on-track / over status; **Group by** (none, gateway, model, provider, client, user, tag, Workers AI vs third-party, or action — what AI Gateway did per bucket, in the action colours, opening on requests), **Granularity** (None — one column per group; Accumulated — running totals; Daily, Hourly or 15 minutes where the bucket suits the window) and **Chart** (column stacked or grouped, line, area); charting spend draws the budget pro-rated to each bar, or to the window when accumulated, with any overage in red. Three **donuts** below, each with its own dimension, show the charted measure's share with a legend; a slice of a gateway, model or provider drills in. The chart shows requests, tokens, spend or errors per bucket — by default 15 minutes up to 6 hours, hours for a day, days beyond — with a spend line on its own right-hand axis over requests, tokens or errors, stacked by gateway, model, provider, client, user, or Workers AI against third-party providers (top six plus "Other"; every bucket in the window drawn, so a quiet day shows as a gap rather than disappearing); a gateway or model in the legend drills into it. **Breakdown** tabs (gateways, providers by name, models, **users**, clients — named from the user agent with versions folded, not drillable — **tags**, and status codes) with requests and share, tokens in/out, spend, error and cache rates and p50/p95 per row; clicking a name drills into it, and every figure on the page — cards, chart, breakdowns, requests — then covers only that slice. A breadcrumb names the slice and steps back out; the slice is in the URL (`#/ai-gateway?gateway=…&provider=…&model=…&user=…`). **Users** (cost and tokens per person): the values of the `user` key applications send in the `cf-aig-metadata` header, shown **as sent — full email addresses — to anyone the deployment admits** (a decision taken on 2026-11-04 for chargeback), with requests, tokens in/out, spend, error and cache rates and p50/p95 per user and "(not tagged)" for requests that carry no user; the chart and the donuts can be grouped by user, a user drills in like a gateway (every figure, the chart and recent requests then cover that person; session analysis says it cannot be narrowed to one user rather than reporting everyone), and each recent request names its user. Cloudflare's own user-id field is not read. **Tags** (cost allocation): pick a custom-metadata key that applications send in the `cf-aig-metadata` header — a team, cost center or feature — and see requests, tokens and spend per value, plus "(not tagged)" for what nobody has allocated; the chart can split by the same key (`#/ai-gateway?tag=team`). Keys that name people or single items (email, name, session, chat, ip, …, anything ending in `id`) are listed but refused by the Worker, and email-shaped values under any key but `user` are reduced to their domain before they leave it; `user` itself points to the Users tab. **Session health**: sessions AI Gateway's session analysis flagged — unusually expensive or long, low prompt-cache reuse, very large first prompt, heavy MCP tool use, premium or thinking model — counted from the spend-sessions dataset's flag dimensions (a flag the schema lacks is left out, not shown as zero). **Why requests were refused** (AI Gateway: Read): the window's failed requests from the AI Gateway logs (up to 200 a gateway), for the slice drilled into, grouped by why — the Guardrails category and side that blocked them (S1–S14, P1 prompt injection, named as the docs name them), a block whose log names no category (422 through the Workers AI binding), a DLP block, a rate limit, a payment refusal, a failing guard-model call, or the status code — with the gateways involved and the latest 50; prompts, answers and metadata are never read past the Worker. **Gateway settings** (AI Gateway: Read): per gateway, the Guardrails categories it blocks and flags on prompts and responses, its DLP policies and their actions, cache TTL, rate limit, logging and spend limits, and each dynamic route as a tree — its conditions, budget and rate limits, the models it sends to and their fallbacks; the logs record a routed request under the route's name, not the model that answered; above the table, **coverage gaps** list the gateways carrying traffic with Guardrails off or only flagging, DLP off, no authentication or logs off, and the busiest one nothing blocks on leads *At a glance*. **Flagged but allowed** (AI Gateway: Read): what Guardrails (by category and side) and DLP (by policy) flagged on requests they let through, from a scan of the slice's latest successful logs — up to 250 a gateway on up to 8 gateways — that says how much it read, and how many hits are logged calls to the guard model itself. **Budgets**: a monthly budget per user, and per value of the tag key picked, kept per account in this browser and judged on spend forecast at the window's pace. **Recent requests**: the latest 50 in the slice (time, gateway, model, status, duration, tokens, spend; details: request id, provider, client, cache, rate limited), each name drillable. Dataset, dimension, aggregate and quantile names are resolved from the live GraphQL schema at runtime rather than hardcoded, and the response names the candidates each was chosen from; filter values travel as GraphQL variables, and a filter the schema cannot apply is refused. Each supplementary dataset (errors, cache, spend) degrades to a stated "unavailable" panel independently, rather than failing the whole page. See [src/lib/ai-gateway.ts](src/lib/ai-gateway.ts) |
| `#/cost` | Cost & Usage | account | Billable units across Workers and Workers AI for the window, priced with rates you enter. No Cloudflare list prices ship with the app |
| `#/findings` | Findings | account (+ loaded sections) | Severity-ranked audit view across every section. **Access/Groups:** publicly-reachable apps, apps with no policy, `bypass` decisions, unreferenced groups, sessions over 24h (medium from 7 days), session cookies without `HttpOnly`, CORS wildcards (medium with credentials), and allow policies admitted by email domain, login method or service token alone with no `require`. **WAF:** action drift, plus an evaluation-order pass — rules that never run, one finding per disabled deployment or upstream stopper rather than one per rule, and undeployed rulesets. **Cache:** insights and health grade. **Tunnels:** ungated hostnames (high), destinations with no route (medium), and health notes (medium for a warning, low for an info note such as version skew). **Zone Health:** its own certificate-expiry and DNS-hygiene findings, at their own severities — a check it could not run is never folded in as clean. **PQC:** hostnames not ready for post-quantum key exchange (medium) and zone-level TLS hygiene gaps (low). **DNS Records:** an exposed origin address (medium) or a published internal address (low) on an unproxied record. **Rate Limits & Bots**, **Gateway Policies** and **Page & API Shield:** their own findings as reported, `info` shown as low. Every source states, per source, whether it was checked (with a count), is still loading, could not be checked (with the reason — a failed fetch or a missing permission), or has not been opened yet (WAF, Cache). A source the token cannot read never ends the session: only a 401 does (see `isSessionError` in `web/src/api/client.ts`). Filterable by source; a **Report** action exports a self-contained, client-facing HTML posture summary — coverage, severity totals, a table per section, and a "what was not checked" list — safe to print to PDF, with no scripts or external resources |
| `#/changes` | Policy Changes | account | What changed since the last review. Take a snapshot, come back later, and compare it with what is live or with another snapshot: Access applications, reusable policies, groups and identity providers; every custom ruleset rule on the account and its zones (WAF, rate limiting, cache, redirects, transforms), with full parameters; Gateway policies; Zero Trust lists. A shared policy's edit is one change, not one per application, and inserting a rule does not report the rest as moved. Changes that may loosen protection are marked (a blocking rule removed, disabled or weakened, a new Bypass or Skip, everyone included, a Require dropped); edited expressions are not judged. **Anything Cloudflare did not return is listed as not compared, never as deleted.** Rules inside Cloudflare's managed rulesets are not compared, only their deployment and overrides. Entries are compared for lists an Access policy uses, up to 500; other lists by name, size and last edit. Snapshots stay in this browser's IndexedDB, unencrypted, 20 per account, and survive signing out until deleted; header values and secrets are kept as fingerprints. CSV export |
| `#/audit` | Audit Log | account | Cloudflare's v2 account audit log for the chosen window (up to 30 days), newest first: who (email, else token name), how (dashboard, API token, OAuth), what (create/update/delete and a description), which resource and zone, and whether it worked. Counts of changes, failures, deletions and actors; filters by action, result and product; search; CSV export. Dashboard analytics queries, which the log records as creates, are hidden unless asked for. Reads stop after 5,000 events and say so. **Withheld on purpose:** actor IP addresses and the request/response bodies of each change — the page answers "who and what", not "to what". Needs only Account Settings: Read, which the app already requires |

Sections carry deep-linkable state, e.g. `#/waf?zone=<id>&lookback=1440&tab=rules` or `#/cache?zone=<id>&range=168`.

Findings always covers Access and Groups. Tunnels, Zone Health, PQC, DNS Records and Rate Limits & Bots are fetched by the Findings page itself, concurrently, through the same edge-cached routes their own pages use — cheap, since a hit there is a 60s server-side cache hit, not a fresh Cloudflare fan-out. WAF and Cache are zone-scoped and fetched by their own pages instead, so their findings fold in only once you have opened those sections — the page says so explicitly per source rather than implying a clean bill of health it has not checked.

**Export:** the Access table and the Findings page export CSV (respecting the active filters and visible columns; UTF-8 with a byte-order mark, and any cell that would run as a spreadsheet formula starts with an apostrophe so it stays text). Findings also has a print stylesheet for Save-as-PDF, and a **Report** button that downloads a self-contained HTML file — inline CSS, no scripts, no external resources — built by [web/src/lib/report.ts](web/src/lib/report.ts)'s `buildReportHtml`, with every interpolated string passed through `escapeHtml` first since finding text originates upstream and must never become markup.

### Shell

**Full screen.** Every page has a full-screen button in the top bar (and "Full screen (presentation mode)" in ⌘K), for a booth or a presentation: the browser goes full screen, the sidebar and top bar give way to a slim bar naming the page, account and time window with "Updated hh:mm", and the page has the screen. The bar's controls — **text size** (Normal, Large, Extra large: 100, 125 or 150% of the root size, Large by default, remembered in this browser as `flarelens_present_text`; sizes and spacing are in rem, so the whole page scales like browser zoom, and leaving the mode puts the normal size back), **Hide names** (on by default, remembered as `flarelens_present_hide_names`: the AI Gateway page shows each person as a stable alias — User A the busiest, then down the users list — in the diagram, chart, donuts, users list, breadcrumb, recent requests, tooltips and accessible names; every other page's email-shaped text and tooltips, such as the audit log's actors or a policy's `identity.email == "…"`, show as Person A, B… until you leave; only email-shaped text is recognised, and CSV exports keep the real values), auto-refresh (off, every 1, 5 or 15 minutes, driving the same reload as Sync and never stacking on one still running), refresh now, exit — stay faint until the pointer reaches them. Esc leaves; where the browser refuses full screen the mode still works inside the window ([web/src/hooks/usePresentation.ts](web/src/hooks/usePresentation.ts)). **Rotate pages…** loops an unattended screen through two or more chosen pages (picked from the sidebar's groups, kept in sidebar order), 30 seconds to 5 minutes each; the bar shows "Rotating 2/4 · next: WAF Analytics in 0:45" with Pause and Stop. Clicking around restarts the countdown, each page reloads on arrival, leaving full screen stops the rotation, and the loop and interval are remembered in this browser (`flarelens_rotation`, [web/src/hooks/usePageRotation.ts](web/src/hooks/usePageRotation.ts)).

**Accounts.** The account switcher lists the accounts the sign-in reaches, plus any added in this tab with **+ Add account**: paste a read-only API token, see which accounts it can reach, pick the ones to add. An added account's token is kept only in this tab's session storage and sent as a Bearer header for that account's requests (the Worker always prefers a caller's Bearer over its own token, and Cloudflare enforces the token's scope); it is never written to disk or stored by the Worker, and disconnecting or closing the tab forgets it. Switching to an added account never replaces the sign-in a reload returns to. **Remove** forgets the account and its token.


**Command palette** (⌘K / Ctrl+K, or the search button in the top bar): a single ARIA combobox
over navigation to every section (grouped as in the sidebar), switching accounts, setting the
theme, collapsing the sidebar, refreshing the current section, saved views, disconnecting, and —
when the typed text looks like a Ray ID (16 hex characters, optionally with a `-XXX` colo suffix)
— tracing it. Matching is fuzzy/substring with matched characters highlighted, and recently used
commands sort first. Both the palette and the sidebar read navigation from one place,
[web/src/components/shell/nav.ts](web/src/components/shell/nav.ts), so a route can't be added to
one and forgotten in the other — enforced by
[tests/nav-groups.test.ts](tests/nav-groups.test.ts).

**Saved views** are a name plus the full hash you were standing on (route, zone, range, tab —
whatever that section put in the URL) and the account it was saved under. Save one from the
bookmark button in the top bar or the palette's "Save current view…" command; find them again in
the sidebar's collapsible **Saved views** group (rename and delete inline) or under "Saved views"
in the palette. Stored in `localStorage` under `flarelens_saved_views`
([web/src/lib/savedViews.ts](web/src/lib/savedViews.ts)), scoped per account, capped at 50 per
account, and validated on read so a malformed entry is dropped rather than breaking the list.
They are workspace preferences, not telemetry, so disconnecting does not clear them — only
listing does, per account.

**Theme** is dark, light, or system, cycled from the top bar's theme button (dark → light →
system) or set directly from the palette; "system" follows `prefers-color-scheme` live.
Existing users default to dark, not system. First paint reads the saved theme before React
mounts via a small blocking script,
[web/public/theme-init.js](web/public/theme-init.js) (the CSP is `script-src 'self'` with no
inline scripts, so it has to be a same-origin file rather than an inline `<script>`), which is
why `web/index.html` loads it in `<head>` ahead of the app bundle.

## API

The Worker's 26 `/api/*` endpoints are documented as an OpenAPI 3.0.3 spec at
[`GET /api/openapi.json`](src/openapi.ts), with a self-hosted Swagger UI at
[`GET /docs`](src/routes/docs.ts) (linked from the sidebar footer, opens in a new tab). Both
routes go through the same [`resolveAuth`](src/lib/auth.ts) as everything else, so both modes work:
browse `/docs` inside an active Cloudflare Access session, or fetch `/api/openapi.json` directly
with `Authorization: Bearer <your Cloudflare API token>`. `/docs`'s "Try it out" sends real
requests against the connected Cloudflare account and spends real Cloudflare API quota — it is not
a sandbox.

`/docs` is the one path with a relaxed CSP: Swagger UI injects inline `<style>` tags it does not
let you route around, so [`src/http.ts`](src/http.ts)'s `securityHeadersFor` adds `'unsafe-inline'`
to `style-src` — never `script-src` — only for paths on its small, explicit
`CSP_UNSAFE_INLINE_STYLE_PATHS` list. Every other path keeps the strict `'self'`-only policy.
[`tests/openapi.test.ts`](tests/openapi.test.ts) pins the exception to `/docs` alone and fails the
build if the spec and the app's real route table (Hono's own `app.routes`) drift apart.

Swagger UI's assets (`swagger-ui.css`, `swagger-ui-bundle.js`, `swagger-ui-standalone-preset.js`)
are copied from the `swagger-ui-dist` devDependency into `web/public/docs/` by
[`scripts/copy-swagger-ui.mjs`](scripts/copy-swagger-ui.mjs), wired into `npm run build` — they are
not committed to git (`web/public/docs/` is gitignored) or loaded from a CDN, which the CSP
would refuse anyway.

The page's bootstrap is `web/src/docs-init.js`, copied to `/docs/init.js` at build time with the vendor bundles. It is a file rather than an inline `<script>` on purpose: `/docs` relaxes `style-src` only, so an inline bootstrap is blocked and the page renders blank — [tests/openapi.test.ts](tests/openapi.test.ts) fails if one comes back.

The document is **OpenAPI 3.0.3**, not 3.1, and names an absolute server URL taken from the
request. Both are deliberate: Cloudflare API Shield's schema validation
([docs](https://developers.cloudflare.com/api-shield/security/schema-validation/)) relies on OAS
3.0 and rejects 3.1, and it refuses a relative server URL with
`failed to construct endpoint URLs: server URL: host not present`. So this document can be
uploaded there as-is to validate the app's own API. Nothing here needs a 3.1 construct — a fixed
value is written as a one-value `enum` rather than `const` — and
[tests/openapi.test.ts](tests/openapi.test.ts) fails if one creeps back in, if a parameter loses
its schema, or if an external `$ref` appears.

## Architecture

```
src/index.ts                 Hono worker entrypoint: creates the app, security-header middleware,
                             calls every routes/*.ts register*Routes() in order, asset fallback
src/env.ts                   Env bindings interface, App = Hono<{ Bindings: Env }> type
src/http.ts                  Route helpers shared by routes/*.ts: validHexId, cache headers,
                             filterAllowedAccounts, SECURITY_HEADERS, securityHeadersFor (the
                             /docs CSP exception)
src/openapi.ts                OpenAPI 3.0.3 document builder for GET /api/openapi.json
src/cf-types.ts              Cloudflare API shapes shared by more than one route module
src/routes/                  One module per /api area, each exporting register<Area>Routes(app);
                             see the file for the full list (core, access, waf, ai-security, …);
                             docs.ts serves the OpenAPI document and the Swagger UI page
scripts/deploy-gate.mjs      Refuses to deploy a commit CI has not passed
scripts/name-scan.mjs        Pre-push: stops private names and real ids reaching this public repository
scripts/verify-live.mjs      Checks the deployed site after a deploy
scripts/copy-swagger-ui.mjs  Copies Swagger UI's dist assets into web/public/docs/ at build time
src/lib/auth.ts              Credential resolution: Access JWT verification, account/zone allowlist
src/lib/waf-meta.ts          Ruleset metadata flattening (managed/custom, entrypoints)
src/lib/cache-analysis.ts    GraphQL analytics, last-match attribution, insights, grade
src/lib/access-usage.ts      Access login telemetry
src/lib/gateway-usage.ts     Zero Trust Gateway DNS + HTTP telemetry
src/lib/workers-analytics.ts Workers invocation metrics
src/lib/workers-ai.ts        Workers AI inference metrics
src/lib/ai-gateway.ts        AI Gateway overview and drill-down, field names resolved from the live schema
src/lib/ai-gateway-config.ts AI Gateway settings, dynamic routes and refusals (REST, AI Gateway: Read)
web/src/features/ai-gateway/insights.ts  The AI Gateway "At a glance" lines
web/src/features/ai-gateway/stack.ts     The AI Gateway chart data: window buckets, top keys + Other, Workers AI vs third-party,
                             accumulation, budget pro-rating, month forecast
web/src/features/ai-gateway/UsageChart.tsx  The AI Gateway usage chart: stacked/grouped columns, line, area; budget line, spend axis
web/src/features/ai-gateway/DonutPanel.tsx  The AI Gateway share donuts, top six slices plus Other
web/src/features/ai-gateway/FlowSankey.tsx  The AI Gateway user → gateway → model flow diagram
web/src/features/ai-gateway/GatewayConfig.tsx  Gateway settings, route trees, refusal reasons and flags on the AI Gateway page
web/src/features/ai-gateway/Budgets.tsx  Monthly budgets per user or tag value
src/lib/access-tunnels.ts    Tunnel Map: hostname → Access app → tunnel → origin join
src/lib/cloudflared-version.ts  Numeric YYYY.M.P version compare against the latest cloudflared
                             GitHub release (1h edge-cached); the Worker's first call to a
                             non-Cloudflare service — see below
src/lib/tunnel-history.ts    Tunnel Map: who created a tunnel and who last changed it, from the audit log
src/lib/tunnel-metrics.ts    Connector CPU/memory/HA metrics: TUNNEL_METRICS config parsing and
                             validation, a strict Prometheus text-format parser, and the secured
                             fetch (Access service token, no redirects, capped body, timeout)
src/lib/pqc.ts               PQC readiness verdicts, TLS posture, cipher grading
src/lib/pqc-adoption.ts      Measured post-quantum key-exchange adoption (schema-probed)
src/lib/request-trace.ts     Ray ID forensics with schema sweep and adaptive retry, searched in 7-day slices
src/lib/request-context.ts   A traced request's surroundings: a draft's reach, the rule across the zone, the client's timeline
src/lib/zone-health.ts       Zone Health: certificate expiry and DNS hygiene
src/lib/gateway-policies.ts  Gateway Policies: rules grouped/ordered by documented enforcement stage,
                             the narrow "never runs" claim, and findings — see the file for doc cites
src/lib/dns-records.ts       DNS Records: account-wide flattening, exposed-origin flag, per-zone errors
src/lib/ratelimit-bot.ts     Rate Limits & Bots: rate-limit rule review, bot management settings
src/lib/shields.ts           Page & API Shield: Page Shield scripts/connections/policies and API Shield
                             endpoints/schema validation/session id, both verified live
web/src/lib/access-eval.ts   Access policy evaluation for the Policy Tester, three-valued
web/src/features/tunnels/sankey.ts
                             Flow-diagram layout for the Tunnel Map (pure geometry, unit-tested)
src/lib/cf-rest.ts           Shared Cloudflare REST plumbing: base URL, authHeaders, fetchCloudflare(All),
                             paginated list read, bounded fan-out
src/lib/cache-cf-types.ts    Cloudflare REST/GraphQL response shapes for the Cache path
web/src/lib/waf/ray-verdict.ts One request's matches laid over the evaluation order, for Request Trace
web/src/lib/waf/ray-review.ts  The false-positive / false-negative review, draft changes, OWASP score breakdown, bot summary
web/src/lib/waf/explain-expr.ts Why an expression matched or not: condition-by-condition, three-valued, against one request
web/src/lib/waf/ray-report.ts  The Markdown case report for one investigated request
web/src/lib/extraAccounts.ts Accounts added in this tab with their own token (session storage only)
src/lib/waf-aggregates.ts    Full WAF counts from firewallEventsAdaptiveGroups: by action, time series, top countries
src/lib/policy-config.ts     Policy Changes: whole ruleset and Gateway rules, with every unread part named
web/src/lib/snapshots/       Policy Changes: capture, IndexedDB store, the comparison (diff.ts), and redact.ts,
                             which the worker imports too
src/lib/audit-log.ts         Account audit log (v2): paged read, IPs and bodies withheld, read-only activity flagged
src/lib/edge-cache.ts        60s per-credential Cache API layer for configuration reads
src/lib/ai-sec/              AI Security: zone fan-out, schema probing, domain aggregation
web/                         Vite + React 19 + Tailwind 4 + TanStack Table SPA
web/src/hooks/useTimeRange.ts   Shared analytics window, clamped per section
web/src/hooks/usePresentation.ts  Full-screen presentation mode and its auto-refresh
web/src/hooks/usePageRotation.ts  Presentation-mode page rotation (localStorage flarelens_rotation)
web/src/hooks/useHideNames.ts  Presentation-mode "Hide names": the context and the alias letters
web/src/components/shell/PresentationBar.tsx  The slim bar shown in presentation mode
web/src/components/chart/       Inline-SVG hover readout used by every chart
web/src/features/ai-security/matchedData.ts
                             HPKE decryption of logged prompts, browser-side only
web/src/lib/expr.ts          Wirefilter expression evaluator (single source; the
                             worker imports it for attribution, the client for the URL tester)
web/src/lib/ui.ts            Style tokens — the single definition of cards, alerts, buttons, focus rings
web/src/lib/savedViews.ts    Saved views: read/write/validate against localStorage, scoped per account
web/src/lib/findings.ts      Findings: Access/Groups/WAF/Cache mappers, sorting, severity counts
web/src/lib/findings-sources.ts
                             Findings: Tunnels/Zone Health/PQC/DNS Records/Bots mappers, WAF evaluation-order findings
web/src/lib/report.ts        Findings' "Report" export: buildReportHtml (pure) + escapeHtml + downloadHtml
web/src/components/          PageShell, StatCard, EmptyState, Tabs, LoadingVeil, ProgressBar, shell
web/src/components/shell/nav.ts
                             NAV_GROUPS — the one source the sidebar and command palette both read
web/src/components/shell/CommandPalette.tsx
                             ⌘K command palette: navigation, account switch, theme, saved views, Ray ID trace
web/public/theme-init.js     Blocking pre-mount script that sets the real theme before first paint
```

All time-windowed sections share one range picker in the top bar, stored in minutes and clamped
per section to what its upstream dataset allows — Access Usage to 7 days, Cache to 24h/7d/30d,
WAF to the worker's own bounds. The range is deep-linkable as `#/<route>?range=<preset>`.

Charts are inline SVG rather than a charting library: the CSP allows scripts from `'self'` only,
so a CDN-loaded chart library could not run here.

### Layout invariants

The shell is a fixed-height flex column: the sidebar and top bar stay put, and each section
scrolls inside `<main>`. Three classes on `<main>` hold that together, and all three are pinned by
[tests/shell-layout.test.ts](tests/shell-layout.test.ts) because none of them fail loudly:

| Class | Why |
|---|---|
| `min-h-0` | A flex item defaults to `min-height: auto`, so without it the column grows to fit its content instead of the viewport, and no section can become a scroll container |
| `overflow-hidden` | Nothing may spill past the region that owns the scrolling |
| `relative` | **`overflow` does not create a containing block.** Without it, every `sr-only` label and every icon absolutely positioned inside an input anchors to the initial containing block rather than the scroller. Deep in a long page those sit past the fold — one landed at 1444px against a 900px viewport — stretching `<html>` until the *document* scrolls, which drags the sidebar and top bar out of view |

Every section renders inside [PageShell](web/src/components/PageShell.tsx), which owns the
`h-full overflow-auto` that makes the section its own scroll container; a section outside it is
clipped by `<main>` with no way to reach the rest of its content. Applications is the one
deliberate exception — its table owns the scrolling so the header can stay put — and the test
pins the exception as well, so it stays a decision rather than drift.

### One of everything

Anything that appears on more than one page has exactly one definition:
[web/src/lib/ui.ts](web/src/lib/ui.ts) for style tokens (cards, alerts, buttons, inputs, badges,
focus rings) and `web/src/components/` for `PageShell`, `StatCard`, `EmptyState` and `Tabs`.
Refresh lives only in the top bar; a section registers what reloading means for it through
[useSectionRefresh](web/src/hooks/useSectionRefresh.ts).

This is enforced rather than documented. A second `StatCard`, an empty state with its own shape,
or a `Refresh` button inside a page fails
[tests/components/shared-ui.test.tsx](tests/components/shared-ui.test.tsx) or
[tests/refresh-affordance.test.ts](tests/refresh-affordance.test.ts) — because the previous drift
did not come from carelessness, it came from each new page copying whichever page its author
happened to open, and a style guide does not stop that.

### Loading

Every section loads behind [LoadingVeil](web/src/components/LoadingVeil.tsx): a progress bar with
a caption, above content dimmed while it goes stale. There are no server-side progress events, so
the bar is estimated from how long that section's last load actually took. The caption follows
one rule — never report a number the app cannot stand behind: a countdown appears only when the
estimate came from a measured load and is still ahead of the clock; the first load of a section
shows elapsed time, and a load that outruns its estimate says it is taking longer than usual
rather than sitting at "0s". Content is dimmed, not disabled, because what is on screen during a
reload is real data the reader may still want.

Credentials resolve at one choke point, [src/lib/auth.ts](src/lib/auth.ts). In BYOT mode the
browser keeps the API token in `sessionStorage` and sends it per request as `Authorization:
Bearer`, and the worker forwards it to `api.cloudflare.com` within the same invocation, holding
nothing. In server mode the worker uses its own bound `CF_API_TOKEN`, but only behind Cloudflare
Access and only for allowlisted accounts — see [Deployment modes](#deployment-modes). **This
deployment runs in server mode.** Strict CSP (`'self'` only, no inline), security headers on every response (`run_worker_first`), `Cache-Control: no-store` on all `/api/*`.

See [PROGRESS.md](PROGRESS.md) for the full route table, hook inventory, storage keys, open issues, and roadmap.

## API token scopes

**Required** — the connect screen checks these two live and reports which one failed:

| Scope | Unlocks |
|---|---|
| Account Settings: Read | Account discovery and the account switcher. Also all the Audit Log needs — Cloudflare's v2 audit log is readable under it — and who created and last changed a tunnel in the Tunnel Map |
| Access: Read | Applications, policies, identity providers |

**Optional** — each only narrows one section, which then shows its own error banner rather than failing the app:

| Scope | Unlocks |
|---|---|
| Access: Organizations, Identity Providers, and Groups | Group names inside policy rules; the Access Groups section |
| Zone: Read | Zone picker for WAF Analytics, Cache Rules and AI Security |
| Account WAF: Read · Zone WAF: Read | Ruleset metadata in WAF Analytics |
| Cache Rules: Read | Cache Rules section |
| Zone Analytics: Read | Traffic and hit-ratio data in Cache Rules, and the request/detection telemetry behind AI Security |
| Analytics: Read | Prompt injection, PII and topic detections in AI Security; Access Usage, Gateway Usage, Workers Analytics, Workers AI, AI Gateway and Cost & Usage all read account-scoped GraphQL datasets behind this, as does the Applications page's Logins (7d) column — which degrades to a dash and a stated reason without it |
| Cloudflare Tunnel: Read | Tunnel names, status and ingress rules in the Tunnel Map, and the private network routes. **Cloudflare returns an empty list rather than a 403 when this is missing**, so without it the page cannot tell an account with no tunnels from a token that cannot see them — it says so rather than showing a blank map |
| Zero Trust: Read | Resolves a policy rule referencing a Zero Trust list (`Email in list …`) to that list's name, size and entries — without it the rule still renders, carrying the bare list id. Also the account's Gateway rules (DNS, DNS resolver, network and HTTP policies) in Gateway Policies |
| Zone: DNS: Read | The hostname inventory behind PQC Readiness. Without it each zone is still listed, carrying its own error and no hostnames, rather than the page reporting a clean but empty account |
| Zone Settings: Read | TLS 1.3, minimum TLS version and SSL mode, which every PQC verdict depends on. Cloudflare answers a token without it with `Unauthorized to access requested resource`, and the page reports each zone's settings as unreadable rather than assuming a default |
| Workers Scripts: Read | Adds workers with no traffic in the window to the Workers Analytics filter, and lets the Tunnel Map identify an Access application served by a Worker on a custom domain instead of reporting it as having no route. Both degrade rather than fail without it |
| SSL and Certificates: Read | Certificate expiry in Zone Health (edge certificate packs and uploaded certificates). Cloudflare answers a token without it with error 9109, and each source is reported as not checked, naming this scope — never as a zone with no certificates |
| Zone: Bot Management: Read | Bot management settings in Rate Limits & Bots. Without it a zone's settings are reported as not checked, naming the missing scope. Verified live on 2026-09-27: all four zones read as Enterprise Bot Management, whose response carries no `fight_mode` or `sbfm_*` keys at all. The AI-crawler finding reads the per-behaviour settings (`ai_training`, `ai_search`, `ai_user`), treating a robots.txt `disallow` as a request, not a block; the legacy `ai_bots_protection` is read only when none of them is present |
| Account WAF: Read / Zone WAF: Read | Rate-limit rules in Rate Limits & Bots, read from the `http_ratelimit` phase entrypoint ruleset the same way WAF Analytics reads the custom-firewall entrypoint. Confirmed live: a token with the WAF read scopes gets 200 with the rules, or 404 where a zone has none — a real zero |
| Client-side Security: Read | Page Shield status, scripts, connections and policies in Page & API Shield. Named "Page Shield: Read" in older Cloudflare docs; Cloudflare answers a token without it with a 401/403 or code 10000, and each read is reported as not checked, naming this scope — never as a zone with nothing observed |
| AI Gateway: Read | Gateway settings (Guardrails categories, DLP policies, cache, rate limit, logging, spend limits), dynamic routes, and why requests were refused (from the AI Gateway logs) on the AI Gateway page. Without it both sections say so; the analytics need only Analytics: Read. Log entries carry prompts, answers and caller metadata; the Worker reduces each to time, gateway, model, status and verdicts before anything leaves it. Verified live on 2026-11-06. |
| API Gateway: Read | Saved/discovered endpoints, schema validation settings, uploaded schemas and session identifier configuration in Page & API Shield's API Shield tab. Verified live on 2026-09-27. A zone without API Shield answers 403 code 10403 ("not entitled") even with the scope, and is reported as unavailable rather than as a missing permission |

### Reading logged prompts

Enabling AI Security, labelling endpoints `cf-llm`, Log Mode vs Production Mode, and where the
payload-logging key pair comes from are covered in
[docs/ai-security-setup.md](docs/ai-security-setup.md).


AI Security can show the prompt behind a flagged request, which is usually what decides whether a
detection is a false positive. That is **not** an API token scope: Cloudflare encrypts logged
payloads to a public key you generate when enabling payload logging, and the matching private key
decrypts them.

Paste that key into the Events tab. It is used in the browser only — never sent to the Worker,
which only ever handles ciphertext, and never written to storage, so it has to be entered again
each session. Decryption is per row and on demand, because reading a prompt means reading whatever
the user typed, including the PII that flagged it.

The format is Cloudflare's "matched data" blob: HPKE base mode over DHKEM(X25519, HKDF-SHA256)
with AES-256-GCM, framed as `version || enc(32) || plaintext length (uint64 LE) || ciphertext`.
It is not published anywhere we control, so it was derived from live payloads and is pinned by a
round-trip test in [tests/matched-data.test.ts](tests/matched-data.test.ts).

## Deployment modes

The worker resolves credentials once, in [src/lib/auth.ts](src/lib/auth.ts). Two modes:

| Mode | Trigger | Token used | Audit trail |
|---|---|---|---|
| **BYOT** (default) | request carries `Authorization: Bearer <token>` | the caller's own | Cloudflare attributes each read to the operator's token |
| **Server** | no Bearer header, and the deployment is fully configured (below) | the bound `CF_API_TOKEN` | every read shows as one token |

A Bearer header always wins, so server mode can never silently substitute the bound token for a
caller's own. With none of the configuration below set, the worker behaves exactly as it always
has: no token, no data.

### Configuring a deployment

`wrangler.jsonc` ships **placeholder** account, zone and Access identifiers so this repository
carries no deployment's configuration. Fill them in, or keep your real values out of git entirely:

```bash
cp wrangler.jsonc wrangler.local.jsonc   # edit with your ids; the file is gitignored
npm run deploy:live                      # deploys with wrangler.local.jsonc
npm run verify:live                      # checks what is now being served
```

`deploy:live` first runs [scripts/deploy-gate.mjs](scripts/deploy-gate.mjs), which refuses a commit
that CI has not passed: see [Releasing a change](#releasing-a-change).

`npm run deploy` uses the committed `wrangler.jsonc`, which will not deploy anywhere real until
its placeholders are replaced. Secrets never belong in either file — `CF_API_TOKEN` is set with
`wrangler secret put CF_API_TOKEN`, and the E2E suite reads its Access service token from a
gitignored `.dev.vars`.

### Enabling server mode

Server mode is **off unless all three** are configured, and it will not turn itself on partially:

```bash
wrangler secret put CF_API_TOKEN
```

```jsonc
// wrangler.jsonc — vars, not secrets
"vars": {
  "CF_ACCESS_TEAM_DOMAIN": "<team>.cloudflareaccess.com",
  "CF_ACCESS_AUD": "<Access application AUD tag>",
  "ALLOWED_ACCOUNT_IDS": "<account id>[,<account id>]",
  "ALLOWED_ZONE_IDS": "<zone id>[,<zone id>]",
  "AI_REQUIRES_BYOT": "0"
}
```

```jsonc
// wrangler.jsonc — reports the running version and deploy time in the sidebar footer
"version_metadata": { "binding": "CF_VERSION_METADATA" }
```

`CF_API_TOKEN` goes in a **secret**, never in `vars` — `vars` is plaintext in this file and in the
dashboard. Give it the read-only scopes in the table above and nothing more.

**Cloudflare Access is not optional here.** The app has no login of its own: in BYOT mode the
Cloudflare token *is* the authentication, and binding a token removes that. Without the Access
gate, anyone who resolves the hostname reads the bound account. The worker therefore verifies the
`Cf-Access-Jwt-Assertion` JWT (signature, issuer, audience, expiry) against the team's JWKS before
using the secret, and ignores `Cf-Access-Authenticated-User-Email`, which is a plain forgeable
header. Put an Access application in front of the route and scope its policy to the right group.

`ALLOWED_ACCOUNT_IDS` / `ALLOWED_ZONE_IDS` bound what server mode can reach. Account and zone ids
still arrive from the client on every request; in BYOT mode Cloudflare bounds them to the caller's
own token, and in server mode there is no such per-user boundary, so the allowlist supplies it. An
empty account allowlist means server mode reaches nothing.

### Trade-offs to accept before enabling it

- **Shared rate limit.** Every user's queries count against one token's Cloudflare API budget.
  `/api/cache/analyze`, `/api/waf/events` and `/api/ai-security/analyze` are multi-page fan-outs.
- **Collapsed attribution.** Cloudflare's audit log names the bound token, not the person. Your own
  Access logs are then the only record of who read what.

### Comparing against the latest cloudflared release

The Tunnel Map's connector version comparison is this app's **first call to a non-Cloudflare
service**: the Worker fetches `https://api.github.com/repos/cloudflare/cloudflared/releases/latest`
with a `User-Agent: flarelens` header (GitHub requires one) and nothing else — no account data, no
credentials, no query parameters. The response (`tag_name`, `published_at`) is cached at the edge
for 1 hour under a fixed key, since it is public data with no per-caller scope
(`getLatestCloudflaredCached` in [src/lib/cloudflared-version.ts](src/lib/cloudflared-version.ts),
alongside but separate from the per-credential cache in
[src/lib/edge-cache.ts](src/lib/edge-cache.ts)). A failure — rate limiting, a network error, an
unparsable tag — degrades to `{ error: "…" }` and is shown as "latest version unknown, <reason>";
it never fails the tunnel map itself. Versions are compared numerically (`year`, `month`, `patch`),
not as strings or semver — cloudflared's `YYYY.M.P` scheme would otherwise sort `2026.9.1` after
`2026.10.1`. A connector more than ~6 months behind the latest release gets a `warn`-level health
note; anything older but within that window gets `info`.

### Connector metrics

Cloudflare's API does not report a `cloudflared` connector's CPU or memory — `cloudflared` only
exposes those (plus HA connection count, request/error totals and concurrent requests) on its own
Prometheus `/metrics` endpoint, on the connector's own host. To let Flarelens read it, publish that
endpoint through a Cloudflare Tunnel of its own, protected by Access:

1. On the connector host, run `cloudflared` with `--metrics 127.0.0.1:20241` (its default) or
   point `--metrics` at a different local address.
2. Add a **public hostname** to a tunnel (the same one or a different one) whose service is that
   local metrics address, e.g. `https://metrics-connector-a.example.com` → `http://127.0.0.1:20241`.
3. Put a Cloudflare **Access application** in front of that hostname, with a policy that admits
   only a **service token** (Access → Service Auth) — never a login policy, since nothing here can
   complete a browser login.
4. Configure the deployment with three secrets and one JSON blob of targets:

```bash
wrangler secret put METRICS_ACCESS_CLIENT_ID       # the service token's Client ID
wrangler secret put METRICS_ACCESS_CLIENT_SECRET   # the service token's Client Secret
wrangler secret put TUNNEL_METRICS
# when prompted, paste JSON like:
# [{"tunnelId":"<cfd_tunnel id>","url":"https://metrics-connector-a.example.com/metrics"}]
```

**Security properties, all enforced server-side, none client-influenceable:**

- Targets exist only in this deploy-time secret. A request names a tunnel id; the Worker looks up
  the URL — a client can never supply or discover a URL, host, or path. The map result exposes only
  a `hasMetricsTarget: boolean` per tunnel, never the configured URL.
- Each target is validated at use, not trusted from the secret: `https:` only, no userinfo
  (`user:pass@`) in the URL, hostname must not be `localhost` or an IP literal, and the path must
  end in `/metrics`. An invalid entry is reported as misconfigured rather than fetched.
- The requested tunnel id must belong to the caller's allowlisted/authenticated account, checked
  against Cloudflare directly before any metrics fetch.
- The fetch uses a 5s timeout, follows no redirects (`redirect: "manual"` — a redirect almost
  always means Access is rejecting the service token and returning its login page, which this app
  must never treat as a 200), and caps the response body at 2 MB before parsing.
- Only the parsed numbers are returned to the browser — never the upstream response body or
  headers, and never the configured URL.
- The route (`GET /api/tunnels/:tunnelId/metrics`) is not edge-cached; it is an on-demand "Load
  metrics" action in the tunnel drawer, not part of the polled/cached map.

CPU is reported as a **cumulative counter** (`process_cpu_seconds_total`); a true instantaneous
utilization needs two samples a few seconds apart, which this app does not take. Instead it shows
**average CPU utilization since process start** — `process_cpu_seconds_total` divided by uptime
(`process_start_time_seconds`) — labelled exactly that, not as a live reading.

### AI Security and the shared credential

`/api/ai-security/analyze` can opt out of server mode and require a Bearer token even where
server mode is enabled: its rows carry client IPs and encrypted request payloads, and reading them
under a shared credential is where collapsed attribution hurts most. Set `AI_REQUIRES_BYOT` to
`"1"` (or remove it) for that behaviour.

**This deployment sets `"0"`**, so AI Security runs under the bound token like every other
section. That is deliberate: the UI carries no token in server mode, so requiring one would make
the section unreachable, and the sensitive part — the prompt itself — is gated on holding the
zone's payload-logging private key rather than on the API token. The Worker only ever handles
ciphertext.

### Every upstream call has a time limit

All calls to Cloudflare go through `upstreamFetch` in [src/lib/cf-rest.ts](src/lib/cf-rest.ts), which
gives each request 25 seconds. A timeout comes back as a 504 in Cloudflare's own error shape, so each
section's usual "could not read this — here is why" path reports it and the rest of the page loads;
AI Security's retry loop does not retry it. The GitHub release lookup is bounded tighter, at 3
seconds, because the Tunnel Map waits on it. A source test fails if any module calls `fetch`
directly.

### Configuration reads are cached for 60 seconds

The configuration routes — `/api/zones`, `/api/access/tunnels`, `/api/pqc/report`,
`/api/zone-health/report`, `/api/dns/records`, `/api/bots/report`, `/api/gateway/policies`,
`/api/shields/report` and `/api/waf/rulesets` — take 0.5–20s upstream for configuration that
changes on the order of minutes, so the Worker holds each response in the Cache API for 60 seconds.
Measured against the live account: `/api/waf/rulesets` drops from ~20s to ~0.15s on a repeat load,
the others from ~4s to a few milliseconds. The audit log is deliberately not cached.

The key is `auth mode + SHA-256 fingerprint of the resolved credential + path + validated params`.
Two BYOT tokens never share an entry; in server mode every operator shares the bound token and the
same allowlist, so sharing is correct. The cache is consulted only after authentication, input
validation and the allowlist have all passed — `tests/routes-auth.test.ts` asserts a refused scope
triggers no cache lookup or write on every scoped route. Only `success: true` responses are stored.

The top bar's **Sync** sends `X-Flarelens-Fresh: 1`, which bypasses and refreshes the entry; opening
a page or switching accounts takes the cached read. A page showing cached data says so, with the
clock time it was cached. Browser responses remain `Cache-Control: no-store`.

### What AI Security caches at the edge

AI Security is the one section that caches upstream data, because a page load fans out a GraphQL
query per zone. The zone query is **split in two** so that caching costs nothing in exposure:

| Half | Contents | Cached |
|---|---|---|
| Aggregates | Request and detection counts, previous-period counts, bucketed series | Yes — `caches.default`, 60s, keyed by a SHA-256 fingerprint of the calling token so one operator's telemetry can never be served to another |
| Rows | One entry per flagged request: client IP, JA4, host, path, ray ID, and the encrypted prompt | **No.** Re-fetched on every load and discarded with the response |

So what sits at the edge for the TTL is counts and timestamps. Nothing that identifies a
requester, and no payload ciphertext, is written there. The cost is a second round trip per zone
on a cold cache; on a warm one only the row query runs.

Bump `RESULT_VERSION` in [queries.ts](src/lib/ai-sec/cf/queries.ts) whenever the cached shape
changes — it is part of the cache key, so a deploy that changes the shape misses rather than
reading back stale-shaped JSON.

## Cloudflare API constraints worth knowing

Behaviour of the upstream API that is not obvious, cost real debugging time, and is not
documented anywhere we control. Each is handled in code; this is why the handling exists.

**An empty list can mean "not permitted".** `/accounts/{id}/cfd_tunnel` answers a token without
**Cloudflare Tunnel: Read** with `200 success:true total_count:0`, not `403`. An empty tunnel map
is therefore ambiguous, and the Tunnel Map says so rather than rendering a blank table that reads
as a clean bill of health.

**Domain-verification CNAMEs point at names that do not exist, on purpose.** Google's
`*.dv.googlehosted.com`, AWS Certificate Manager's `*.acm-validations.aws`, and the equivalents
from GoDaddy, DigiCert and Sectigo are read as records by the verifier; the targets never resolve.
Measured 2026-09-14: one returned NXDOMAIN and was initially reported by Zone Health as a high
subdomain-takeover risk. Nothing can be taken over there, so those targets are skipped and counted.
A dangling CNAME is otherwise NXDOMAIN (DoH `Status: 3`) and nothing else — an existing name answers
`Status: 0` even with zero records.

**`http_only_cookie_attribute: false` is real.** 23 of 29 applications on this account return it,
which looked like a default rather than a setting. Checked against the live `CF_Authorization`
Set-Cookie header on 2026-09-14: the cookie indeed carries no `HttpOnly` flag, so the finding stands.

**The applications list already carries every application's policies.** `GET
/accounts/{id}/access/apps` embeds full policy objects — rules, decision, precedence, `reusable` —
identical field for field to `/access/apps/{app}/policies` (checked for all 29 apps on this
account, 2026-09-12). Fetching them again per application cost about six seconds per load on 29
apps. The one exception is the `private_ip` type, which omits the field entirely; its per-app
endpoint returns nothing either, but an absent field and an empty policy list are different
facts, so those apps are still asked about individually rather than assumed.

**A zone query may select at most 70 fields.** Exceeding it fails the whole query with
`number of fields can't be more than 70`. Request Trace budgets its schema sweep against that
ceiling, and parses the number out of the error to trim if the ceiling ever changes.

**A field can exist in the schema and still be refused for a zone.** Fraud detection fields
(`fraudAttack`, `fraudUserId`, `fraudEmailRisk`, `fraudEventType`) introspect fine and then fail
with `zone '…' does not have access to the field 'fraudattack'`, rejecting the entire query.
Cloudflare names the offender, so Request Trace drops it and retries rather than losing every
swept field to one of them.

**The `origin_post_quantum_encryption` zone API is a no-op.** Cloudflare documents requests to
it as having no effect on key agreement behaviour, and plans to deprecate it. What replaced it is
[automatic key exchange](https://developers.cloudflare.com/ssl/origin-configuration/automatic-key-exchange/):
Cloudflare scans active origins roughly every 24 hours and prefers `X25519MLKEM768` when the origin
supports it. **That scan result is not exposed per zone**, which is why PQC Readiness reports the
origin leg of a Full-mode zone as *eligible* rather than compliant — the only honest verdict the
API supports. To settle a specific origin:

```bash
bssl client -connect <origin>:443 -curves X25519MLKEM768
```

**Measured adoption is available through GraphQL** — verified 2026-09-08. Cloudflare documents
`ClientTLSKeyExchangeGroup` as a Logpush field, but `httpRequestsAdaptiveGroups` also exposes it
as the `clientTLSKeyExchangeGroup` dimension, so PQC Readiness reports observed adoption without
Log Explorer's stored-logs cost. The Worker still probes for it rather than hardcoding the name:
if the dimension is absent the section says so and names Log Explorer as the alternative, because
a zero and an absence must never look the same.

**A schema field can be real, well-named and still answer a different question.** AI Gateway's
requests dataset exposes `tokensIn` alongside `cachedTokensIn` and `uncachedTokensIn`, and `cost`
alongside `abnormalCostSessions`. A pattern match for the obvious shape picked the wrong field in
both cases and reported a confident zero rather than an error. Field resolution there names its
candidates in priority order for that reason, and the API response carries both the resolved
names and the lists they were chosen from.

**Cipher suites and key agreement are separate axes.** The zone `ciphers` setting selects
allowed suites for **TLS 1.0–1.2 only** — TLS 1.3 suites are fixed and cannot be configured — so
it never changes a PQC verdict. It is graded anyway because it carries the same exposure by
another route: a suite without an `ECDHE-`/`DHE-` prefix has no forward secrecy, so traffic
recorded today stays readable to whoever later obtains the certificate's private key, quantum
computer or not. An empty list means Cloudflare's defaults and is reported as such, not graded:
customising needs Advanced Certificate Manager, the defaults are not visible through the API, and
marking a zone down for a list it cannot see or edit would be noise.

**How far back each section can look, and why.** Measured against this account on 2026-09-12,
not assumed — the ceilings are Cloudflare's and vary by plan:

| Section | App's cap | Ceiling |
|---|---|---|
| Access Usage, and the Applications `Logins (7d)` column | 7 days | **The dataset's own cap.** `accessLoginRequestsAdaptiveGroups` refuses a wider range; nothing in configuration raises it |
| WAF Analytics | 30 days | `firewallEventsAdaptive` retention: 24h on Free/Pro, 3 days on Business, 30 days on Enterprise |
| Gateway, Workers, Workers AI, AI Gateway | 30 days | app-imposed; the datasets allow more on higher plans |
| Cache Rules | 24h / 7d / 30d | app-imposed |
| PQC measured adoption | 24 hours | app-imposed; `httpRequestsAdaptive` retention runs to 90 days on Enterprise |

So a question like "has anyone signed into this application this quarter" is **not answerable
through this API at all** — seven days is the wall, and the only way past it is Log Explorer with
`access_requests` stored, which is a stored-logs decision rather than a code change.

**WAF event rows are sampled — count from the groups dataset.** `firewallEventsAdaptive` returns
adaptively sampled rows, and the rows themselves carry no `sampleInterval`, which is why an earlier
reading here concluded the gap was not sampling. The aggregate dataset `firewallEventsAdaptiveGroups`
does report it: on this account the average ran from about 3 events per row over 6 hours to about 39
per row over 30 days (2026-09-28). Counting rows therefore undercounts, by more the wider the window —
24 hours: 1,406 blocks counted from rows against 5,739 in the groups dataset; 30 days: 8,477 rows,
fewer than 7 days' 16,690, while the full counts rise properly from 100,967 to 333,910. WAF
Analytics now takes its totals, its timeline and its top countries from the groups dataset, read
alongside the rows, and keeps the rows for what only they can give: which host, path and client.
Each rule's count comes from the same dataset grouped by `ruleId`, `action` and `source` (tens of rows:
26 rules over 24 hours, 59 over 30 days on 2026-11-11), and its sum equals the headline exactly; the
busiest rule's sampled rows had stood at 62% of its count over 24 hours and under 5% over 30 days.

**Gateway reports an outcome as free text, not a boolean.** Gateway HTTP rows carry the policy
`action` (`allow`, `block`, `quarantine`, `isolate`, `off`, …) and DNS rows carry a camelCase
`resolverDecision` (`blockedOnBlockPolicy`, `allowedOnNoPolicyMatch`, `overrideForSafeSearch`, …).
Gateway Usage counts anything naming a block or a quarantine as blocked and everything else as
allowed, so a verdict Cloudflare adds later is never silently counted as a block. `isolate` is
deliberately not a block — the request is served, through Browser Isolation — and the Override,
Safe Search and YouTube Restricted Mode actions rewrite the answer rather than refusing it, so
"allowed" here means "not blocked", not "unmodified".

**Recreating the Access application changes its AUD**, and server mode stops working the moment
it does: every gated route 401s and the SPA falls back to asking for a token. That happened on
2026-09-07. The live value is readable from the login redirect on the protected hostname:

```bash
curl -sS -o /dev/null -w "%{redirect_url}\n" https://<host>/health
```

The `kid` query parameter is the AUD, and the `meta` JWT's payload carries it too. Update
`CF_ACCESS_AUD` in [wrangler.jsonc](wrangler.jsonc) and redeploy.

Pinning the AUD in config rather than resolving it at runtime is deliberate: a swapped Access
application should stop the app, not be trusted silently.

## Tests

`npm test` runs everything except the live E2E suite, which is opt-in. No test touches the
network unless you ask it to. Vitest runs two `test.projects`: a `node` project for everything
below except Component, and a `jsdom` project (real DOM, `@testing-library/react`) for Component —
kept separate so the Worker route tests keep their Workers-shaped globals and the component tests
get a real browser-like environment, without either leaking into the other.

| Layer | Files | What it covers |
|---|---|---|
| Unit | `tests/{snapshot-diff,snapshot-store,ai-gateway-config,ai-gateway-insights,ai-gateway-stack,expr,rules,csv,findings,findings-sources,report,cache-analysis,waf-meta,waf-aggregate,waf-chart,hash-params,auth,chart-hover,pqc,tunnel-sankey,dns-records,ratelimit-bot,nav-groups,waf-evaluation,access-eval,ray-verdict,ray-review,explain-expr,ray-report,request-context,cloudflared-version,tunnel-metrics}.test.ts`, `tests/ai-sec-*.test.ts` | Pure logic: the AI Gateway "At a glance" lines and chart data (window buckets, top keys plus Other, Workers AI vs third-party, accumulation, budget pro-rating, month forecast, donut slices), wirefilter evaluation, rule rendering, findings, CSV, WAF aggregation and bucketing, hash deep-link helpers, Access JWT verification, chart hover placement, PQC verdicts, the Tunnel Map flow diagram's geometry (every column sums to the row count, no band overflows its node), the DNS Records builder (exposed-origin flag, TTL formatting, per-zone errors kept rather than dropped), the AI Security domain layer including `buildDashboard`, Rate Limits & Bots' 404-vs-403 distinction, plan-tier inference and findings, and that `NAV_GROUPS` covers every `Route` from `useRoute` exactly once. `findings-sources.test.ts` covers every Tunnels/Zone Health/PQC/DNS Records/Bots mapper plus the WAF evaluation-order grouping (one finding per disabled deployment, not per rule) and that an unavailable or unknown check never becomes a finding; `report.test.ts` covers `buildReportHtml`'s escaping (`<script>`, quotes, `&`), its severity totals, its coverage table and its "what was not checked" list; plus the numeric `YYYY.M.P` cloudflared version compare, the GitHub-release fetch's degrade-on-failure behaviour, and `TUNNEL_METRICS` config validation with the strict Prometheus text-format parser; plus Access policy evaluation (order, Include/Require/Exclude, groups, lists, service tokens, allowed identity providers, and "depends" whenever an undecidable rule could change the outcome), managed-rule override precedence, and the per-behaviour AI crawler finding; and the Ray verdict — the deciding rule placed by evaluation order rather than matchIndex, later rules not reached, a recorded match never hidden by the model; the Ray review — a narrowed custom rule, managed-rule skips and overrides (each with its reach) and an OWASP score breakdown drafted for a block, verified bots, outside-the-WAF actions not called rule actions, skip/log/disabled causes and score-based rules for a let-through, and string escaping in drafted expressions; the expression explainer (comparisons, IPv4/IPv6 ranges, sets and ranges, functions, unknown fields and lists losing to a definite answer, continent from country, zone plan, decisive conditions through `not`); the Markdown case report (escaping of request data); the context route (counts, a draft block narrowed by IP, request values sent as GraphQL variables and never in the query text, a failing part named while the rest stands, validation, auth); and the 7-day slicing of a trace (exact cover, newest first, found in an older slice and stopped there) |
| Component | `tests/components/{PolicyChangesPage,PqcPage,ConnectPage,AppsTable,GroupsPage,shared-ui,tabs,progress,estimated-progress,ZoneHealthPage,DnsPage,BotsPage,GatewayPoliciesPage,ShieldsPage,CommandPalette,savedViews,theme,RulesReview,TunnelDrawer,TunnelHistory,RuleDrawer,TunnelMapPage,storage,AuditLogPage,PolicyTesterPage,RequestTracePage,extraAccounts,FindingsPage,Sidebar,route-alias,AiGatewayPage,FlowSankey,presentation,page-rotation}.test.tsx` | Actually rendered React components (jsdom + Testing Library, `tests/components/setup.ts`): page behaviour for PQC, Connect, Applications, Groups, DNS Records, Rate Limits & Bots and Page & API Shield (Page Shield data rendered alongside API Shield's "not checked" state, and a malicious flag surfacing as a high-severity finding); the shared StatCard/EmptyState and the rule that no page redefines them; the ARIA tabs contract; the loading caption's honesty rules and estimate bookkeeping; the command palette's combobox keyboard contract, fuzzy filtering and Ray ID detection; saved views' per-account scoping, cap and malformed-entry handling against a real (and a throwing) `localStorage`; theme cycling plus "system" following `matchMedia` live; Findings' per-source status states — loading, checked with a count, not checked with a reason (including a 403 naming the missing permission and escalating to the shared disconnect handler), and not opened; the tunnel drawer's latest-version badge and all four connector-metrics states (no target, load, loaded, error); the Tunnels list's created-by / last-changed line from one read for the list, and the drawer reusing it rather than reading again; and the sidebar's `/docs` link (href, `target="_blank"`, safe `rel`, survives the collapsed state); the Audit Log hiding dashboard queries until asked; the Policy Tester's verdicts; Request Trace (verdict, why it matched and why the rule above did not, the surroundings panel and its request, the case-report button, highlighting, the false-positive draft, a logged request not called blocked, the record still shown when the WAF rules can't be read) and `#/why` links redirecting to it; added accounts (session storage only, the sign-in kept on switch, the dialog adding only chosen accounts); the AI Gateway page (cards, drill-down and breadcrumb, breakdown tabs including tags and clients, the cost view's budget, forecast, granularity and chart types, the donuts, the Users tab with its untagged row not a link, grouping and drilling by user, a recent request's user); full-screen presentation mode and page rotation |
| Integration | `tests/integration-ai-security.test.ts` | The AI route wired to the ported library, Cloudflare client and Cache API, with only the network mocked — including cache-key tenant isolation |
| System | `tests/system-routes.test.ts`, `tests/openapi.test.ts`, `tests/{policy-config,access-usage,gateway-usage,workers-analytics,workers-ai,ai-gateway,access-tunnels,request-trace,data-fanout,zone-health,gateway-policies,dns-records,ratelimit-bot,shields,audit-log,waf-aggregates,edge-cache,tunnel-metrics-route}.test.ts` | Every route through the real app against one mocked Cloudflare: response shapes, validation, upstream error mapping, and the cross-cutting header and `no-store` contract. `ai-gateway.test.ts` covers per-dataset degradation when a field does not resolve; `data-fanout.test.ts` pins the embedded-policy read and the concurrent tunnel fetches; `ratelimit-bot.test.ts` also carries `GET /api/bots/report`'s route tests alongside its lib unit tests; `gateway-policies.test.ts` carries both `GET /api/gateway/policies`'s route tests and the enforcement-stage/finding lib unit tests; `shields.test.ts` carries `GET /api/shields/report` alongside the Page Shield/API Shield lib unit tests — every reader's 401/403/code-10000-as-missing-permission and 404-as-unavailable degradation, findings raised only from readable data, the 500-item truncation cap, and the own-domain vs. third-party host check; `tunnel-metrics-route.test.ts` covers `GET /api/tunnels/:tunnelId/metrics` (unknown tunnel id → 404 with no fetch, non-owned account → 403 with no metrics fetch, a redirect and an oversize body both treated as errors, the happy path, and that the configured URL never reaches the response body) plus `hasMetricsTarget`/`latestCloudflared` on the tunnel map; `openapi.test.ts` proves the OpenAPI document and Hono's own route table describe exactly the same set of paths (and would fail if one drifted from the other), that only `/health` is unsecured, that the document parses and every `$ref` resolves, and `GET /api/openapi.json`/`GET /docs`'s auth gate, content type and the `/docs`-only CSP exception; `audit-log.test.ts` pins that actor IPs and request/response bodies never leave the Worker, cursor paging and the 5,000-event cap; `edge-cache.test.ts` also covers `/api/waf/rulesets`; `waf-aggregates.test.ts` covers the full-count fold, series-to-chart bucketing (points at bucket midpoints) and that the rows survive when the full counts cannot be read |
| Compatibility | `tests/compat-upstream-shapes.test.ts` | Upstream drift the app does not control: pagination, partial-scope tokens, unknown detection categories, non-JSON responses, and the Workers globals Node lacks |
| Security | `tests/security-boundaries.test.ts`, `tests/routes-auth.test.ts`, `tests/no-adhoc-auth.test.ts`, `tests/matched-data.test.ts` | The adversarial half: credential confinement, allowlist evasion, input handling, the guardrail keeping credential resolution in one module, and the prompt-decryption boundaries — key never stored, never sent, never exported. `routes-auth.test.ts` also requires every account- or zone-scoped route to refuse a non-allowlisted scope with no upstream call and no cache access — checked against a mutant with the check deleted from each route |
| Regression | `tests/shell-layout.test.ts`, `tests/refresh-affordance.test.ts`, `tests/apps-export.test.ts`, `tests/error-boundary.test.ts`, `tests/waf-wide-window.test.ts`, `tests/app-server-mode-accounts.test.ts`, `tests/tsconfig-references.test.ts`, `tests/session-errors.test.ts`, `tests/lint-ignores.test.ts`, `tests/upstream-timeout.test.ts` | Failures with no runtime error to catch them: the flex height chain and PageShell as the sole scroller, refresh living only in the top bar, CSV exporting rendered text rather than raw JSON, and the error-boundary message formatter; that only a 401 ever ends the session (every `onAuthError` call must sit under `isSessionError`), and that ESLint keeps ignoring the copied Swagger UI bundles; that every upstream call is bounded — a timeout becomes a 504 in Cloudflare's error shape, and no module calls `fetch` directly |
| Cache comparison | `tests/cache-comparison.test.ts`, `tests/components/CachePage.test.tsx` | The two windows meet without overlapping, counts are not scaled twice, an unreadable earlier window is not shown as zero |
| Release gates | `tests/release-gates.test.ts` | The deploy gate and the pre-push name scan, run as commands against throwaway repositories |
| Browser smoke | `tests/smoke/pages.smoke.ts` | Every page in Chromium on the real Worker with a made-up account; see [In CI](#in-ci) |
| E2E | `tests/e2e-live.test.ts` | The deployed Worker through real Cloudflare Access with the bound token. **Opt-in** |

Some suites assert against source text rather than behaviour — that a page has its own scroll
container, that no module outside `src/lib/auth.ts` reads the `Authorization` header, that the
decryption key never reaches storage.

Tests are type-checked by `tsc -b` like the source: `tests/tsconfig.json` (Workers types, no DOM)
and `tests/components/tsconfig.json` (DOM, JSX) reference the projects they import, so a fixture
that drifts from a real type fails the build rather than passing quietly. Those properties have no observable failure mode in a Node
test environment, and reviewing for them by eye has already proved unreliable.

The E2E suite needs an Access service token that the app's Access policy admits, read from the
gitignored `.dev.vars` (or `CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET` in the environment):

```bash
npm run verify:live
```

That finds the host and account in `wrangler.local.jsonc`. To run the suite alone, or against another
host, set `FLARELENS_E2E=1`, `FLARELENS_E2E_URL` and `FLARELENS_E2E_ACCOUNT`. It covers the Access
gate, the allowlist, and every read route except Request Trace. It spends real
Cloudflare API quota, which is why it never runs as part of `npm test`.

### In CI

| Job | Runs on | What it does |
|---|---|---|
| `check` | every push | `npm run check` and `npm run lint` |
| `browser` | every push | `npm run test:smoke`: all 23 pages and `/docs` in headless Chromium |
| `audit` | every push, and Mondays | `npm audit`, failing on high and critical advisories |

All three use the Node version in [.nvmrc](.nvmrc), the one production is built and deployed with.
Pull requests from forks run `check` and `browser`.

The smoke test ([tests/smoke/](tests/smoke/)) runs the real Worker and the built SPA in server mode, with a made-up
Cloudflare account behind them. Each page must show a value only that account's data can put there,
with no console error, no failed request and nothing blocked by the Content-Security-Policy. It is
the only test that runs under the real CSP and that joins a page to what the Worker really sends it.
A request the made-up account has no answer for fails the run and names what to add. To run it
locally: `npx playwright install --only-shell chromium` once, then `npm run build && npm run test:smoke`.

CI never touches the live site. This repository is public and so are its logs, and a failing
assertion would print real account data into them.

### Releasing a change

1. `npm run test:changed` and the type check while working; CI runs the rest.
2. Push a branch and let CI test it.
3. `npm run deploy:live` from that branch. It waits for the three jobs, and refuses if one failed, if
   there are uncommitted changes, or if the branch does not contain the latest `main` (deploying it
   would roll production back). `SKIP_CI_GATE=1` overrides it, for a GitHub outage or a rollback.
4. `npm run verify:live`: waits until the site serves the local build, then runs the live E2E suite.
5. Fast-forward `main` to the branch and push. GitHub refuses the push unless `check`, `browser` and
   `audit` have passed on that commit (repository ruleset "main needs green CI", no bypass).

**Before the first push from a clone,** run `npm run hooks`. It turns on
[scripts/name-scan.mjs](scripts/name-scan.mjs), which stops a push whose commits contain a name from
`.git/info/private-names` (one per line; customers, people, internal hosts), an id or hostname from
`wrangler.local.jsonc`, or a value from `.dev.vars`. It has to run before the push: once CI sees a
name, it is already public.

## Scripts

| Script | Purpose |
|---|---|
| `npm test` | Vitest suite — unit, integration, system, compatibility, security and regression layers (see [Tests](#tests)). Excludes the opt-in live E2E suite |
| `npm run check` | tsc project build + tests + vite build + wrangler dry-run |
| `npm run lint` | ESLint |
| `npm run test:changed` | Only the tests that import something changed since `origin/main`. Tests that read source as text are not found this way; CI runs them |
| `npm run test:smoke` | Every page in Chromium against a made-up account (needs `npm run build` first) |
| `npm run verify:live` | After a deploy: the served bundle, then the live E2E suite. Add `-- <version id>` to wait for that version |
| `npm run hooks` | Turns on the pre-push name scan for this clone |
| `npm run build` | Copies Swagger UI's assets into `web/public/docs/` ([scripts/copy-swagger-ui.mjs](scripts/copy-swagger-ui.mjs)), then Vite production build → `web/dist` |
| `npm run deploy` | Build then `wrangler deploy` with the placeholder `wrangler.jsonc` |
| `npm run deploy:live` | Wait for CI to pass on this commit, then build and deploy with the gitignored `wrangler.local.jsonc` — the real deployment |

## Debugging the UI against real data

The app is behind Cloudflare Access, so a browser cannot reach the deployed API without an
interactive login, and the local Worker has no credentials. To drive the real SPA against real
account data, point the dev server's proxy at the deployment and authenticate with the Access
service token from `.dev.vars`:

```ts
// vite.config.ts — temporary, revert when finished
server: {
  proxy: {
    "/api": {
      target: "https://flarelens.example.com",
      changeOrigin: true,
      headers: {
        "CF-Access-Client-Id": devVar("CF_ACCESS_CLIENT_ID"),
        "CF-Access-Client-Secret": devVar("CF_ACCESS_CLIENT_SECRET"),
      },
    },
  },
}
```

Seed a session so the shell renders rather than the connect screen, then measure:

```js
sessionStorage.setItem("cf_api_token", "probe");
sessionStorage.setItem("cf_account_id", "<account id>");
```

**Measure layout, do not reason about it.** Two consecutive fixes for the shell-scrolling bug were
shipped on plausible CSS reasoning and neither was the cause; reading `document.documentElement.scrollHeight`
against `window.innerHeight` in the running app found it in one step. Useful probes:
`html.scrollHeight` vs `innerHeight`, each container's `scrollHeight > clientHeight`, and the
computed `position` of every absolutely positioned node.

Behind TLS inspection the proxy fails with `self-signed certificate in certificate chain`, because
Node does not use the system trust store; add `secure: false` to the proxy entry for the session.

Never commit the proxy: it sends a live credential from a config file that is not gitignored.

## Data-honesty notes (Cache section)

Inherited from the original cf-cache-analyzer: hit ratio counts `hit + stale + updating + revalidated` as served (Cloudflare-consistent); traffic matching no path-evaluable rule is shown as an explicit *unattributed* block, never redistributed; analytics failures fall back to clearly-labeled simulated data; a genuinely quiet zone shows zeros, not mocks.
