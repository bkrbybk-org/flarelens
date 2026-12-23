/**
 * OpenAPI 3.1 document for the Flarelens Worker's API.
 *
 * A plain, structurally-typed object — no schema-builder dependency. Built fresh per request in
 * src/routes/docs.ts so `info.version` can read the running deployment's version metadata.
 *
 * Every path below was written by reading its route in src/routes/*.ts, not guessed. Deep,
 * account-specific report shapes (PQC, Shields, DNS, Zone Health, Bots, tunnel map, AI Security,
 * Cache analysis) are described at the top level only; their nested detail is typed as a generic
 * object and the description says so, rather than implying full coverage that was never checked
 * field-by-field against a live account.
 */

// Minimal structural alias: this file builds a document, not a schema-validated one.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Schema = any;

const HEX_ID_SCHEMA: Schema = {
	type: "string",
	pattern: "^[a-f0-9]{32}$",
	description: "32-character lowercase hex Cloudflare identifier (account, zone, or app id).",
	example: "023e105f4ecef8ad9ca31a8372d0c353",
};

const errorEnvelope: Schema = {
	type: "object",
	required: ["success", "errors"],
	properties: {
		success: { type: "boolean", enum: [false] },
		errors: {
			type: "array",
			items: {
				type: "object",
				required: ["message"],
				properties: { message: { type: "string" } },
			},
		},
	},
};

function successEnvelope(resultSchema: Schema, extra: Record<string, Schema> = {}): Schema {
	return {
		type: "object",
		required: ["success", "result"],
		properties: {
			success: { type: "boolean", enum: [true] },
			result: resultSchema,
			...extra,
		},
	};
}

const genericObject: Schema = { type: "object", description: "Structure not fully pinned here — see the route's own module for the exact shape.", additionalProperties: true };

const cacheHeaders = {
	"X-Flarelens-Cache": {
		description: "HIT when served from the 60s edge cache, MISS when computed fresh.",
		schema: { type: "string", enum: ["HIT", "MISS"] },
	},
	"X-Flarelens-Cached-At": {
		description: "ISO-8601 instant the cached value was computed. Present only on a HIT.",
		schema: { type: "string", format: "date-time" },
	},
};

const freshHeaderParam: Schema = {
	name: "X-Flarelens-Fresh",
	in: "header",
	required: false,
	description: "Set to \"1\" to bypass the 60-second edge cache and force a live upstream read.",
	schema: { type: "string", enum: ["1"] },
};

const accountIdQuery: Schema = {
	name: "account_id",
	in: "query",
	required: true,
	description: "Cloudflare account id to scope the request to.",
	schema: HEX_ID_SCHEMA,
};

const zoneIdQuery: Schema = {
	name: "zone_id",
	in: "query",
	required: false,
	description: "Narrow the account-wide report to a single zone.",
	schema: HEX_ID_SCHEMA,
};

const response400: Schema = {
	description: "The request failed input validation (missing or malformed id, body, or parameter).",
	content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorEnvelope" } } },
};
const response401: Schema = {
	description: "No valid credential was presented — no Cloudflare Access session and no bearer token, or server mode is not configured on this deployment.",
	content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorEnvelope" } } },
};
const response403: Schema = {
	description: "The requested account or zone is outside this deployment's allowlist (server mode only), or the route refuses server mode entirely.",
	content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorEnvelope" } } },
};
const response404: Schema = {
	description: "The requested resource does not exist (e.g. no metrics target configured for this tunnel).",
	content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorEnvelope" } } },
};
const response502: Schema = {
	description: "The Cloudflare API (REST or GraphQL) failed or returned something this Worker could not parse.",
	content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorEnvelope" } } },
};

function jsonBody(schema: Schema, required = true): Schema {
	return { required, content: { "application/json": { schema } } };
}

function okJson(schema: Schema, headers?: Schema): Schema {
	const res: Schema = { description: "Success.", content: { "application/json": { schema } } };
	if (headers) res.headers = headers;
	return res;
}

export interface OpenApiOptions {
	/** Version string, preferring the running deployment's CF_VERSION_METADATA when present. */
	version: string;
	/**
	 * Absolute origin this deployment answers on, e.g. `https://flarelens.example.com`, taken
	 * from the request that asked for the document.
	 *
	 * Not a relative `/`: that is legal OpenAPI and Swagger UI resolves it fine, but tools that
	 * consume the document away from the server cannot. Cloudflare API Shield refuses a schema
	 * whose server URL has no host — `failed to construct endpoint URLs: server URL: host not
	 * present` — which is how this surfaced.
	 */
	serverUrl: string;
}

export function buildOpenApiDocument({ version, serverUrl }: OpenApiOptions): Record<string, unknown> {
	return {
		// 3.0.3, not 3.1: Cloudflare API Shield's schema validation states plainly that it relies
		// on OAS v3.0 and does not support v3.1, and this document is meant to be uploadable
		// there. Nothing here needs a 3.1-only construct — `const` is written as a one-value
		// `enum`, which 3.0 understands and every tool renders the same way.
		openapi: "3.0.3",
		info: {
			title: "Flarelens API",
			version,
			description: [
				"Cloudflare ops dashboard, read-only against the Cloudflare API.",
				"",
				"**Auth.** Two credential modes, resolved per request (see `securitySchemes` below): " +
					"`cloudflareToken` — an `Authorization: Bearer <token>` the caller supplies; Cloudflare enforces that " +
					"token's own scope, and it always wins when present. `accessSession` — no bearer header, so the request " +
					"must instead carry a Cloudflare Access session (the `Cf-Access-Jwt-Assertion` header, or the " +
					"`CF_Authorization` cookie a browser carries after an Access login); the Worker then acts under its own " +
					"bound `CF_API_TOKEN`, restricted to the deployment's account/zone allowlist. This 'server mode' is only " +
					"available on deployments that bind a token, and some routes (AI Security, unless `AI_REQUIRES_BYOT=0`) " +
					"refuse it outright because their data is too sensitive to read under a shared credential.",
				"",
				"**Caching.** Several report-shaped GET routes are cached at the edge for 60 seconds, keyed by the " +
					"resolved token's fingerprint, auth mode and query parameters. A HIT is marked with " +
					"`X-Flarelens-Cache: HIT` and `X-Flarelens-Cached-At`; send `X-Flarelens-Fresh: 1` to force a live read.",
				"",
				"**No caching of responses by the browser.** Every `/api/*` response carries `Cache-Control: no-store` — " +
					"payloads are token-derived and must never be cached by an intermediary.",
				"",
				"**Quota.** Nearly every route calls the real Cloudflare API (REST and/or GraphQL Analytics) on your " +
					"behalf. Calling these endpoints, including from this page's \"Try it out\", spends real Cloudflare API " +
					"quota against the connected account.",
			].join("\n"),
		},
		servers: [{ url: serverUrl, description: "This deployment." }],
		security: [{ accessSession: [] }, { cloudflareToken: [] }],
		tags: [
			{ name: "Core", description: "Bootstrap: health, accounts, deployment config, zones." },
			{ name: "Access", description: "Zero Trust Access applications, policies, identity providers." },
			{ name: "Access Usage", description: "Access login telemetry." },
			{ name: "Policy Changes", description: "Rule configuration, read for snapshots the browser keeps and compares." },
			{ name: "Audit Log", description: "Who changed what in the account, and when." },
			{ name: "AI Gateway", description: "AI Gateway request volume, tokens, spend." },
			{ name: "AI Security", description: "AI Security for Apps detections." },
			{ name: "Rate Limits & Bots", description: "Rate-limit rules and bot management posture." },
			{ name: "Cache", description: "Cache rules analysis." },
			{ name: "DNS", description: "Account-wide DNS record inventory." },
			{ name: "Gateway", description: "Zero Trust Gateway (DNS resolver + HTTP) usage and policies." },
			{ name: "PQC", description: "Post-quantum TLS readiness." },
			{ name: "Request Trace", description: "Per-request forensics by Ray ID." },
			{ name: "Shields", description: "Page Shield + API Shield posture." },
			{ name: "Tunnels", description: "Access-application-to-Tunnel mapping and connector metrics." },
			{ name: "WAF", description: "WAF firewall events and ruleset metadata." },
			{ name: "Workers AI", description: "Workers AI inference usage." },
			{ name: "Workers", description: "Workers script analytics." },
			{ name: "Zone Health", description: "Certificate expiry and DNS hygiene." },
			{ name: "Docs", description: "This documentation itself." },
		],
		paths: {
			"/health": {
				get: {
					tags: ["Core"],
					summary: "Liveness check",
					description: "Unauthenticated. Used by uptime checks; carries no account data.",
					security: [],
					responses: {
						200: okJson({ type: "object", properties: { status: { type: "string", enum: ["ok"] } } }),
					},
				},
			},
			"/api/accounts": {
				get: {
					tags: ["Core"],
					summary: "List accounts the caller may use",
					description: "In server mode the response is narrowed to the deployment's account allowlist, so an account the allowlist would refuse is never offered.",
					responses: {
						200: okJson(successEnvelope({ type: "array", items: { type: "object", properties: { id: HEX_ID_SCHEMA, name: { type: "string" } } } })),
						401: response401,
					},
				},
			},
			"/api/config": {
				get: {
					tags: ["Core"],
					summary: "SPA bootstrap: credential mode and available accounts",
					description:
						"Both security schemes apply, but neither is enforced here the way other routes enforce them: a request with no credential at all, or one whose Access session does not verify, still gets 200 with `mode: \"byot\"` rather than a 401 — deliberately, so an unauthenticated caller learns nothing about whether this deployment binds a server token. The bound token itself is never included in the response.",
					responses: {
						200: okJson(
							successEnvelope({
								type: "object",
								properties: {
									mode: { type: "string", enum: ["byot", "server"] },
									accounts: { type: "array", items: { type: "object", properties: { id: HEX_ID_SCHEMA, name: { type: "string" } } } },
									accountsError: { type: "string" },
									version: {
										type: "object",
										properties: { id: { type: "string" }, tag: { type: "string" }, timestamp: { type: "string" } },
									},
								},
							}),
						),
					},
				},
			},
			"/api/zones": {
				get: {
					tags: ["Core"],
					summary: "Zones in an account",
					description: "id and name only. Edge-cached for 60 seconds.",
					parameters: [accountIdQuery, freshHeaderParam],
					responses: {
						200: okJson(successEnvelope({ type: "array", items: { type: "object", properties: { id: HEX_ID_SCHEMA, name: { type: "string" } } } }), cacheHeaders),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/data": {
				get: {
					tags: ["Access"],
					summary: "Access applications, policies, identity providers, groups, and referenced lists",
					description:
						"The Access review page's primary payload: every application with its resolved policies (embedded or fetched), identity providers, groups, reusable policies, and the Zero Trust lists any of those policies reference (capped at 500 items per list). Enrichment fields (groups, reusable policies, lists) degrade to empty-with-`*_error: true` rather than failing the whole request when the token lacks that read scope.",
					parameters: [accountIdQuery],
					responses: {
						200: okJson(
							successEnvelope({
								type: "object",
								properties: {
									apps: { type: "array", items: genericObject },
									idps: { type: "array", items: genericObject },
									groups: { type: "array", items: genericObject },
									groups_error: { type: "boolean" },
									reusable_policies: { type: "array", items: genericObject },
									reusable_policies_error: { type: "boolean" },
									lists: { type: "array", items: genericObject },
									lists_error: { type: "boolean" },
								},
							}),
						),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/access/usage": {
				post: {
					tags: ["Access Usage"],
					summary: "Access login telemetry",
					description: "Aggregate-only: volume, success/failure split, and top apps/identity providers/countries for a window of at most 7 days. Never a per-identity access log.",
					requestBody: jsonBody({
						type: "object",
						required: ["accountId", "from", "to"],
						properties: {
							accountId: HEX_ID_SCHEMA,
							from: { type: "string", format: "date-time", description: "ISO-8601 UTC instant." },
							to: { type: "string", format: "date-time", description: "ISO-8601 UTC instant. Must be after `from`, and at most 7 days later." },
							granularity: { type: "string", default: "hourly" },
						},
					}),
					responses: {
						200: okJson(successEnvelope(genericObject)),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/policy-config": {
				get: {
					tags: ["Policy Changes"],
					summary: "Rule configuration for a policy snapshot",
					description:
						"Every custom ruleset rule (account and zones, all phases) with its full parameters, every Gateway rule, and the account's Zero Trust lists by name and size. Not cached and not stored. Each account, zone and ruleset that could not be read carries an `error`, as do `gateway` and `lists`, and `zonesError` is set when the zones could not be listed. Rules inside Cloudflare's managed rulesets are not included; the rules that deploy them, with their overrides, are. Header values and fields named like a secret are replaced by a short fingerprint (`hidden:…`).",
					parameters: [accountIdQuery],
					responses: {
						200: okJson(successEnvelope(genericObject)),
						400: response400,
						401: response401,
						403: response403,
					},
				},
			},
			"/api/audit/logs": {
				post: {
					tags: ["Audit Log"],
					summary: "Account configuration changes in a window",
					description:
						"Cloudflare's v2 account audit log, newest first: who (email, else token name), what (action type and description), which resource and zone, the result and the request line. Window of at most 30 days; reads stop after 5,000 events and set `truncated`. Actor IP addresses and request/response bodies are withheld. Dashboard analytics queries, which the log records as creates, are flagged `readOnly`. Needs Account Settings: Read. Not cached.",
					requestBody: jsonBody({
						type: "object",
						required: ["accountId", "from", "to"],
						properties: {
							accountId: HEX_ID_SCHEMA,
							from: { type: "string", format: "date-time", description: "ISO-8601 UTC instant." },
							to: { type: "string", format: "date-time", description: "ISO-8601 UTC instant. Must be after `from`, and at most 30 days later." },
						},
					}),
					responses: {
						200: okJson(successEnvelope(genericObject)),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/ai-gateway/usage": {
				post: {
					tags: ["AI Gateway"],
					summary: "AI Gateway overview and drill-down",
					description:
						"Window of at most 30 days. Requests, tokens, spend, errors, cache and p50/p95 latency for the window and for the same-length window before it; breakdowns by gateway, provider, model, client, user and status code; `flows`, one row per user → gateway → model path (with \"(not tagged)\" for requests no user tag covers); and the 50 most recent requests. `filter` narrows every figure to one gateway, provider, model and/or user (exact values). Users are the values of the `user` key in the `cf-aig-metadata` header, shown as sent (full email addresses). Field names are read from the account's live GraphQL schema; a filter the schema cannot apply is a 400.",
					requestBody: jsonBody({
						type: "object",
						required: ["accountId", "from", "to"],
						properties: {
							accountId: HEX_ID_SCHEMA,
							from: { type: "string", format: "date-time" },
							to: { type: "string", format: "date-time" },
							granularity: { type: "string", default: "hourly" },
							filter: {
								type: "object",
								properties: {
									gateway: { type: "string", maxLength: 256 },
									provider: { type: "string", maxLength: 256 },
									model: { type: "string", maxLength: 256 },
									user: { type: "string", maxLength: 320, description: "A value of the `user` metadata key, such as an email address." },
								},
							},
							tag: {
								type: "string",
								pattern: "^[\\w.:-]{1,64}$",
								description:
									"A custom metadata key (cf-aig-metadata) to break spend down by, such as a team or cost center. Keys naming people or single items (user, email, session, …id) are refused here — the `user` key has its own per-user breakdown — email-shaped values under any key are reduced to their domain.",
							},
						},
					}),
					responses: {
						200: okJson(successEnvelope(genericObject)),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/ai-gateway/config": {
				post: {
					tags: ["AI Gateway"],
					summary: "AI Gateway settings and dynamic routes",
					description:
						"Each gateway's settings, trimmed to what explains its traffic — Guardrails categories set to block or flag on prompts and responses, DLP policies (name, action, what they check), cache TTL, rate limit, authentication, logging, spend limits — and each dynamic route's active version as steps (conditions, rate and budget limits, models, fallbacks) with the models it can reach. Needs AI Gateway: Read on the token; without it `error` says so and the lists are empty.",
					requestBody: jsonBody({ type: "object", required: ["accountId"], properties: { accountId: HEX_ID_SCHEMA } }),
					responses: {
						200: okJson(successEnvelope(genericObject)),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/ai-gateway/refusals": {
				post: {
					tags: ["AI Gateway"],
					summary: "Failed and refused AI Gateway requests, with why",
					description:
						"Window of at most 30 days. The failed requests the AI Gateway Logs API holds for each gateway (up to 200 a gateway), grouped by why: the Guardrails categories that blocked them and on which side, a DLP block, a rate limit, a payment refusal, a failing guardrail check, or the status code; plus the 50 latest. Each log is reduced to time, gateway, model, provider, status, categories, DLP action and rejection reason in the Worker — prompts, answers and caller metadata are never returned. Needs AI Gateway: Read.",
					requestBody: jsonBody({
						type: "object",
						required: ["accountId", "from", "to"],
						properties: {
							accountId: HEX_ID_SCHEMA,
							from: { type: "string", format: "date-time" },
							to: { type: "string", format: "date-time" },
							filter: {
								type: "object",
								description: "The page's slice: exact gateway, provider, model and/or user. A user is matched on the `user` metadata key by Cloudflare.",
								properties: {
									gateway: { type: "string", maxLength: 256 },
									provider: { type: "string", maxLength: 256 },
									model: { type: "string", maxLength: 256 },
									user: { type: "string", maxLength: 320 },
								},
							},
						},
					}),
					responses: {
						200: okJson(successEnvelope(genericObject)),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/ai-gateway/flags": {
				post: {
					tags: ["AI Gateway"],
					summary: "What Guardrails and DLP flagged on requests they allowed",
					description:
						"Window of at most 30 days. A bounded scan of the successful logs (up to 250 a gateway, on up to 8 gateways with Guardrails or DLP), counting flags by Guardrails category and side and by DLP policy; `scanned`, `total` and `skipped` say how much was read. Each log is reduced to its verdicts in the Worker — prompts, answers and caller metadata are never returned. Needs AI Gateway: Read.",
					requestBody: jsonBody({
						type: "object",
						required: ["accountId", "from", "to"],
						properties: {
							accountId: HEX_ID_SCHEMA,
							from: { type: "string", format: "date-time" },
							to: { type: "string", format: "date-time" },
							filter: {
								type: "object",
								description: "The page's slice: exact gateway, provider, model and/or user. A user is matched on the `user` metadata key by Cloudflare.",
								properties: {
									gateway: { type: "string", maxLength: 256 },
									provider: { type: "string", maxLength: 256 },
									model: { type: "string", maxLength: 256 },
									user: { type: "string", maxLength: 320 },
								},
							},
						},
					}),
					responses: {
						200: okJson(successEnvelope(genericObject)),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/ai-security/analyze": {
				post: {
					tags: ["AI Security"],
					summary: "AI Security for Apps: KPIs, detections, flagged requests",
					description:
						"Refuses server mode by default (401, `\"This section requires your own Cloudflare API token\"`) because these rows carry client IPs and request payloads; set `AI_REQUIRES_BYOT=0` on the deployment to allow the bound token here too. A 401/403 from the upstream analytics call is passed through unchanged rather than folded into a 502, since the client treats those as an expired session.",
					requestBody: jsonBody({
						type: "object",
						required: ["accountId"],
						properties: {
							accountId: HEX_ID_SCHEMA,
							zoneId: HEX_ID_SCHEMA,
						},
						additionalProperties: true,
					}),
					responses: {
						200: okJson(successEnvelope(genericObject)),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/bots/report": {
				get: {
					tags: ["Rate Limits & Bots"],
					summary: "Rate-limit rules and bot management settings, per zone",
					description: "Account entrypoint plus every zone's entrypoint for rate limits, and bot management settings per zone. `zone_id` narrows to one zone. Edge-cached for 60 seconds.",
					parameters: [accountIdQuery, zoneIdQuery, freshHeaderParam],
					responses: {
						200: okJson(successEnvelope(genericObject), cacheHeaders),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/cache/analyze": {
				post: {
					tags: ["Cache"],
					summary: "Cache rules analysis for a zone",
					description: "Rule inventory, versioning info, and computed insights/health for a zone's cache rules over a chosen lookback (`rangeHours`, restricted to the allowed set; defaults to 24). `comparison` has the whole zone's requests by cache status for that window and the equally long one before it; its `previous` is null, with `previousReason`, when Cloudflare would not answer for the earlier window.",
					requestBody: jsonBody({
						type: "object",
						required: ["zoneId"],
						properties: {
							zoneId: HEX_ID_SCHEMA,
							rangeHours: { type: "number", description: "Must be one of the allowed lookback windows; falls back to 24 otherwise." },
						},
					}),
					responses: {
						200: okJson(
							successEnvelope({
								type: "object",
								properties: {
									zoneName: { type: "string" },
									zoneId: HEX_ID_SCHEMA,
									rangeHours: { type: "number" },
									insights: genericObject,
									health: genericObject,
									versioning: genericObject,
									comparison: genericObject,
								},
								additionalProperties: true,
							}),
						),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/dns/records": {
				get: {
					tags: ["DNS"],
					summary: "Every DNS record across the account's zones, flattened",
					description: "One table across all zones (or one zone with `zone_id`). A zone whose DNS read fails still appears, carrying its own error, rather than being silently dropped. Edge-cached for 60 seconds.",
					parameters: [accountIdQuery, zoneIdQuery, freshHeaderParam],
					responses: {
						200: okJson(successEnvelope(genericObject), cacheHeaders),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/gateway/policies": {
				get: {
					tags: ["Gateway"],
					summary: "Zero Trust Gateway rules, grouped and enforcement-ordered",
					description: "Account-wide. Edge-cached for 60 seconds.",
					parameters: [accountIdQuery, freshHeaderParam],
					responses: {
						200: okJson(successEnvelope(genericObject), cacheHeaders),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/gateway/usage": {
				post: {
					tags: ["Gateway"],
					summary: "Zero Trust Gateway usage (DNS resolver + Gateway HTTP)",
					description: "Window of at most 30 days.",
					requestBody: jsonBody({
						type: "object",
						required: ["accountId", "from", "to"],
						properties: {
							accountId: HEX_ID_SCHEMA,
							from: { type: "string", format: "date-time" },
							to: { type: "string", format: "date-time" },
							granularity: { type: "string", default: "hourly" },
						},
					}),
					responses: {
						200: okJson(successEnvelope(genericObject)),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/pqc/report": {
				get: {
					tags: ["PQC"],
					summary: "Post-quantum TLS readiness per hostname",
					description:
						"Zone-wide inventory (narrow with `zone_id`) of which proxiable hostnames are covered by post-quantum key exchange, plus a measured adoption figure for the last 24 hours where the account's analytics schema supports it. Needs Zone: DNS: Read for the record inventory; without it a zone reports its own error rather than an empty, clean-looking account. Edge-cached for 60 seconds — this route measured ~4.3s upstream.",
					parameters: [accountIdQuery, zoneIdQuery, freshHeaderParam],
					responses: {
						200: okJson(successEnvelope(genericObject), cacheHeaders),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/request/trace": {
				post: {
					tags: ["Request Trace"],
					summary: "Per-request forensics by Ray ID",
					description:
						"Looks a single request up by its 16-hex-character Ray ID within a lookback window (`minutes`, clamped to 30–43200; default 1440 = 24h). The window is searched in 7-day slices, newest first: a single wide query can miss a request a narrower one finds.",
					requestBody: jsonBody({
						type: "object",
						required: ["accountId", "rayId"],
						properties: {
							accountId: HEX_ID_SCHEMA,
							rayId: { type: "string", pattern: "^[0-9a-f]{16}$" },
							zoneId: HEX_ID_SCHEMA,
							minutes: { type: "number", minimum: 30, maximum: 43200, default: 1440 },
						},
					}),
					responses: {
						200: okJson(successEnvelope(genericObject)),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/request/context": {
				post: {
					tags: ["Request Trace"],
					summary: "A traced request's surroundings",
					description:
						"For one zone over a lookback window (`minutes`, clamped to 60–43200; default 10080 = 7 days): how many requests match `host` + `path` (plus `clientIP` when `impactIncludesIp`), their outcomes and distinct clients, and how many of `ruleId`'s events they cover; where `ruleId` fired (totals, this client, this path, top hosts/paths/countries/networks); and `clientIP`'s sampled requests an hour either side of `around`. Each part fails on its own and is named in `errors`.",
					requestBody: jsonBody({
						type: "object",
						required: ["accountId", "zoneId"],
						properties: {
							accountId: HEX_ID_SCHEMA,
							zoneId: HEX_ID_SCHEMA,
							minutes: { type: "number", minimum: 60, maximum: 43200, default: 10080 },
							around: { type: "string", format: "date-time" },
							ruleId: HEX_ID_SCHEMA,
							clientIP: { type: "string", maxLength: 45 },
							host: { type: "string", maxLength: 255 },
							path: { type: "string", maxLength: 2048 },
							impactIncludesIp: { type: "boolean", default: false },
						},
					}),
					responses: {
						200: okJson(successEnvelope(genericObject)),
						400: response400,
						401: response401,
						403: response403,
					},
				},
			},
			"/api/shields/report": {
				get: {
					tags: ["Shields"],
					summary: "Page Shield + API Shield posture, per zone",
					description: "Account-wide client & API protection posture (narrow with `zone_id`). Edge-cached for 60 seconds.",
					parameters: [accountIdQuery, zoneIdQuery, freshHeaderParam],
					responses: {
						200: okJson(successEnvelope(genericObject), cacheHeaders),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/access/tunnels": {
				get: {
					tags: ["Tunnels"],
					summary: "Access application → Tunnel → origin mapping",
					description:
						"Joins Access applications to the Tunnel ingress rules serving their hostnames, plus each tunnel's connectors, health notes (including whether a connector's cloudflared version is behind the latest release), and whether it has a configured metrics target. Edge-cached for 60 seconds — measured ~4.0s upstream.",
					parameters: [accountIdQuery, freshHeaderParam],
					responses: {
						200: okJson(successEnvelope(genericObject), cacheHeaders),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/tunnels/{tunnelId}/metrics": {
				get: {
					tags: ["Tunnels"],
					summary: "Connector CPU/memory/HA metrics for one tunnel",
					description:
						"Reads a Prometheus metrics document from an operator-published `cloudflared` endpoint — the target comes only from the deploy-time `TUNNEL_METRICS` secret, never from the client. Not edge-cached: an on-demand \"Load metrics\" action. The tunnel is verified to belong to the authenticated account before any metrics fetch.",
					parameters: [
						{ name: "tunnelId", in: "path", required: true, schema: { type: "string" }, description: "Cloudflare Tunnel id." },
						accountIdQuery,
					],
					responses: {
						200: okJson(successEnvelope({ type: "object", properties: { metrics: { type: "string" }, fetchedAt: { type: "string", format: "date-time" } } })),
						400: response400,
						401: response401,
						403: response403,
						404: response404,
						502: response502,
					},
				},
			},
			"/api/tunnels/history": {
				get: {
					tags: ["Tunnels"],
					summary: "Who created each tunnel and who last changed it",
					description:
						"The per-tunnel history below for every tunnel on the account, from two account-wide audit log reads (tunnel creates and tunnel updates, up to 5 pages of 1,000 each) rather than reads per tunnel. Tunnels are listed server-side, so only the account's own are reported. Returns `{ histories: { [tunnelId]: history } }`. A creator past what was read is reported in `createdByNote`.",
					parameters: [accountIdQuery],
					responses: {
						200: okJson(successEnvelope({ type: "object" })),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/tunnels/{tunnelId}/history": {
				get: {
					tags: ["Tunnels"],
					summary: "Who created a tunnel and who last changed it",
					description:
						"From the account's v2 audit log (Account Settings: Read). The tunnel is verified to belong to the account first. The creator is the successful tunnel create logged just before the tunnel's `created_at` (the create carries no tunnel id); several creates that close together by different actors are reported as ambiguous in `createdByNote`, as is a tunnel older than the log's 18-month reach. `lastChange` is the latest successful `update` filed under the tunnel's id, and `changes` counts them since `searchedSince` (`changesTruncated` past 1,000). Actor IPs and request bodies are never read.",
					parameters: [
						{ name: "tunnelId", in: "path", required: true, schema: { type: "string" }, description: "Cloudflare Tunnel id." },
						accountIdQuery,
					],
					responses: {
						200: okJson(successEnvelope({ type: "object" })),
						400: response400,
						401: response401,
						403: response403,
						404: response404,
						502: response502,
					},
				},
			},
			"/api/waf/events": {
				post: {
					tags: ["WAF"],
					summary: "WAF firewall events for an account or zone",
					description:
						"Cursor-paginates the GraphQL `firewallEventsAdaptive` dataset backwards from now over a lookback (`minutes`, clamped to 5–43200; default 360), deduped by ray+rule+action, up to 5 pages of 10,000 rows. `diagnostics.truncated` reports whether the page cap was hit before the window was exhausted. Those rows are adaptively sampled, so alongside them `aggregates` carries Cloudflare's full, sample-adjusted counts from `firewallEventsAdaptiveGroups`: `byAction` (every action, including skip and AI Labyrinth), `total` (block, challenge, managed/JS challenge, log), a `series` in 15-minute buckets up to 6 hours and hourly beyond, the top 10 `countries`, the average `sampleInterval`, and `byRule` (each rule's count per action and `source`, headline actions only). When those cannot be read, `aggregatesError` says why and the rows are still returned.",
					requestBody: jsonBody({
						type: "object",
						required: ["accountId"],
						properties: {
							accountId: HEX_ID_SCHEMA,
							zoneId: HEX_ID_SCHEMA,
							minutes: { type: "number", minimum: 5, maximum: 43200, default: 360 },
						},
					}),
					responses: {
						200: okJson({
							type: "object",
							properties: {
								success: { type: "boolean", enum: [true] },
								result: { type: "array", items: genericObject },
								diagnostics: {
									type: "object",
									properties: {
										scope: { type: "string", enum: ["account", "zone"] },
										since: { type: "string" },
										minutes: { type: "number" },
										pages: { type: "number" },
										eventCount: { type: "number" },
										truncated: { type: "boolean" },
									},
								},
							},
						}),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/waf/rulesets": {
				get: {
					tags: ["WAF"],
					summary: "WAF ruleset metadata (rule names, descriptions) for an account or zone",
					description: "Account-level by default; add `zone_id` for one zone, or `include_zones=1` to fan out across every zone in the account. Edge-cached for 60 seconds per scope. Includes each rule's position, what an `execute` rule runs and with which overrides, and each managed rule's categories.",
					parameters: [
						accountIdQuery,
						zoneIdQuery,
						{ name: "include_zones", in: "query", required: false, description: "Set to \"1\" to also collect ruleset metadata for every zone in the account.", schema: { type: "string", enum: ["1"] } },
						freshHeaderParam,
					],
					responses: {
						200: okJson(successEnvelope(genericObject), cacheHeaders),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/workers-ai/usage": {
				post: {
					tags: ["Workers AI"],
					summary: "Workers AI inference volume, neurons, tokens, models",
					description: "Window of at most 30 days.",
					requestBody: jsonBody({
						type: "object",
						required: ["accountId", "from", "to"],
						properties: {
							accountId: HEX_ID_SCHEMA,
							from: { type: "string", format: "date-time" },
							to: { type: "string", format: "date-time" },
							granularity: { type: "string", default: "hourly" },
						},
					}),
					responses: {
						200: okJson(successEnvelope(genericObject)),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/workers/scripts": {
				get: {
					tags: ["Workers"],
					summary: "Worker script names on the account",
					description: "Powers the Workers section's per-script filter.",
					parameters: [accountIdQuery],
					responses: {
						200: okJson(successEnvelope({ type: "array", items: { type: "string" } })),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/workers/metrics": {
				post: {
					tags: ["Workers"],
					summary: "Per-script Worker invocation metrics for a window",
					description: "Window of at most 30 days; both bounds must be full ISO-8601 UTC instants.",
					requestBody: jsonBody({
						type: "object",
						required: ["accountId", "from", "to"],
						properties: {
							accountId: HEX_ID_SCHEMA,
							from: { type: "string", format: "date-time" },
							to: { type: "string", format: "date-time" },
							granularity: { type: "string", default: "hourly" },
						},
					}),
					responses: {
						200: okJson(successEnvelope(genericObject)),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/zone-health/report": {
				get: {
					tags: ["Zone Health"],
					summary: "Certificate expiry and DNS hygiene for every zone",
					description: "Account-wide (narrow with `zone_id`). Edge-cached for 60 seconds.",
					parameters: [accountIdQuery, zoneIdQuery, freshHeaderParam],
					responses: {
						200: okJson(successEnvelope(genericObject), cacheHeaders),
						400: response400,
						401: response401,
						403: response403,
						502: response502,
					},
				},
			},
			"/api/openapi.json": {
				get: {
					tags: ["Docs"],
					summary: "This OpenAPI document",
					security: [{ accessSession: [] }, { cloudflareToken: [] }],
					responses: {
						200: okJson({ type: "object", description: "The OpenAPI 3.1 document itself." }),
						401: response401,
					},
				},
			},
			"/docs": {
				get: {
					tags: ["Docs"],
					summary: "Interactive API documentation (Swagger UI)",
					description: "Self-hosted Swagger UI over `/api/openapi.json`. \"Try it out\" sends real requests against the connected Cloudflare account.",
					security: [{ accessSession: [] }, { cloudflareToken: [] }],
					responses: {
						200: { description: "Swagger UI HTML page.", content: { "text/html": { schema: { type: "string" } } } },
						401: { description: "Unauthenticated — short HTML page explaining how to reach this page.", content: { "text/html": { schema: { type: "string" } } } },
					},
				},
			},
		},
		components: {
			schemas: {
				ErrorEnvelope: errorEnvelope,
			},
			securitySchemes: {
				accessSession: {
					type: "apiKey",
					in: "header",
					name: "Cf-Access-Jwt-Assertion",
					description:
						"Cloudflare Access session, handled by Access in front of the Worker. A browser presents this as the Cf-Access-Jwt-Assertion header or the CF_Authorization cookie after logging in through Access; only available on deployments that bind a server-mode Cloudflare API token, and refused outright by routes that opt out of server mode (e.g. AI Security, unless AI_REQUIRES_BYOT=0).",
				},
				cloudflareToken: {
					type: "http",
					scheme: "bearer",
					description: "The caller's own Cloudflare API token, sent as `Authorization: Bearer <token>`. Present, this always wins over an Access session — Cloudflare enforces the token's own scope.",
				},
			},
		},
	};
}
