/**
 * The Cloudflare REST answers behind the browser smoke test: one small made-up account with a
 * little of everything, so every page has something to draw. Not a contract for Cloudflare's API;
 * tests/compat-upstream-shapes.test.ts covers drift. A path missing here fails the smoke test by
 * name (see `unanswered` in server.ts).
 */
export const ZONE = "22222222222222222222222222222222";
const BLOCK_RULE = "a".repeat(32);
const LIST = "55555555-5555-4555-8555-555555555555";
const TUNNEL = "66666666-6666-4666-8666-666666666666";
const WAF = "77777777777777777777777777777777";
const LIMIT = "88888888888888888888888888888888";
const CACHE = "99999999999999999999999999999999";
const THEN = "2026-01-05T03:00:00Z";
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

const staff = {
	id: "pol-staff",
	name: "Staff only",
	decision: "allow",
	reusable: true,
	include: [{ email_list: { id: LIST } }],
	require: [{ group: { id: "grp-eng" } }],
	exclude: [],
	created_at: THEN,
	updated_at: THEN,
};
const ruleset = (id: string, kind: string, phase: string, name: string, rules: unknown[]) => ({ id, kind, phase, name, version: "3", last_updated: THEN, rules });
const RULESETS = [
	ruleset(WAF, "zone", "http_request_firewall_custom", "Custom rules", [
		{ id: BLOCK_RULE, ref: BLOCK_RULE, version: "1", action: "block", enabled: true, description: "Block bad logins", expression: '(http.request.uri.path eq "/login" and ip.src.country eq "XX")', last_updated: THEN },
	]),
	ruleset(LIMIT, "zone", "http_ratelimit", "Rate limits", [
		{
			id: "b".repeat(32),
			ref: "b".repeat(32),
			version: "1",
			action: "block",
			enabled: true,
			description: "Limit logins",
			expression: '(http.request.uri.path eq "/login")',
			ratelimit: { characteristics: ["ip.src", "cf.colo.id"], period: 60, requests_per_period: 20, mitigation_timeout: 600 },
			last_updated: THEN,
		},
	]),
	ruleset(CACHE, "zone", "http_request_cache_settings", "Cache rules", [
		{
			id: "c".repeat(32),
			ref: "c".repeat(32),
			version: "1",
			action: "set_cache_settings",
			enabled: true,
			description: "Cache assets",
			expression: '(starts_with(http.request.uri.path, "/assets/"))',
			action_parameters: { cache: true, edge_ttl: { mode: "override_origin", default: 86400 } },
			last_updated: THEN,
		},
	]),
];
const auditEvent = {
	id: "audit-1",
	action: { type: "update", description: "Update Access policy", result: "success", time: new Date(Date.now() - 3_600_000).toISOString() },
	actor: { type: "user", context: "dash", email: "admin@example.com" },
	resource: { product: "access", type: "policy", id: "pol-staff" },
	zone: null,
	raw: { method: "PUT", status_code: 200, uri: "/accounts/x/access/policies/pol-staff" },
};
const dnsRecords = [
	{ id: "dns-1", name: "www.example.com", type: "A", content: "192.0.2.20", proxied: true, ttl: 1, modified_on: THEN },
	{ id: "dns-2", name: "wiki.example.com", type: "CNAME", content: `${TUNNEL}.cfargotunnel.com`, proxied: true, ttl: 1, modified_on: THEN },
	{ id: "dns-3", name: "old.example.com", type: "CNAME", content: "gone.example.net", proxied: false, ttl: 300, modified_on: THEN },
];

/** Path under /client/v4, with the account and zone prefixes written as `:account` and `:zone`. */
const ROUTES: Record<string, unknown> = {
	"/accounts": [{ id: "1".repeat(32), name: "Example Account" }],
	"/zones": [{ id: ZONE, name: "example.com", status: "active", plan: { legacy_id: "enterprise" } }],
	":zone": { id: ZONE, name: "example.com", status: "active", plan: { legacy_id: "enterprise" } },
	"/certificates": [{ id: "origin-1", hostnames: ["example.com"], expires_on: inDays(900) }],

	":account/access/apps": [
		{ id: "app-wiki", name: "Wiki", type: "self_hosted", domain: "wiki.example.com", destinations: [{ type: "public", uri: "wiki.example.com" }], session_duration: "24h", created_at: THEN, updated_at: THEN, policies: [staff] },
		{ id: "app-shop", name: "Shop admin", type: "self_hosted", domain: "shop.example.com", session_duration: "24h", created_at: THEN, updated_at: THEN, policies: [{ id: "pol-any", name: "Everyone", decision: "bypass", include: [{ everyone: {} }] }] },
	],
	":account/access/identity_providers": [{ id: "idp-okta", name: "Okta", type: "okta" }],
	":account/access/groups": [{ id: "grp-eng", name: "Engineering", include: [{ email_domain: { domain: "example.com" } }], created_at: THEN, updated_at: THEN }],
	":account/access/policies": [staff],
	":account/gateway/lists": [{ id: LIST, name: "Staff emails", type: "EMAIL", count: 1, updated_at: THEN }],
	[`:account/gateway/lists/${LIST}/items`]: [{ value: "person@example.com" }],
	":account/gateway/rules": [
		{ id: "gw-1", name: "Block malware", action: "block", enabled: true, precedence: 1000, filters: ["dns"], traffic: "any(dns.security_category[*] in {80})", identity: "", device_posture: "", created_at: THEN, updated_at: THEN },
		{ id: "gw-2", name: "Allow the rest", action: "allow", enabled: true, precedence: 2000, filters: ["http"], traffic: "", identity: "", device_posture: "", created_at: THEN, updated_at: THEN },
	],

	":account/cfd_tunnel": [{ id: TUNNEL, name: "office-tunnel", status: "healthy", created_at: THEN, deleted_at: null, connections: [] }],
	[`:account/cfd_tunnel/${TUNNEL}`]: { id: TUNNEL, name: "office-tunnel", created_at: THEN },
	[`:account/cfd_tunnel/${TUNNEL}/configurations`]: { config: { ingress: [{ hostname: "wiki.example.com", service: "http://10.0.0.5:8080" }, { service: "http_status:404" }] } },
	[`:account/cfd_tunnel/${TUNNEL}/connections`]: [{ id: "conn-1", version: "2026.1.0", arch: "linux_amd64", run_at: THEN, conns: [{ id: "c1", colo_name: "BKK", is_pending_reconnect: false, origin_ip: "192.0.2.30", opened_at: THEN }] }],
	":account/teamnet/routes": [{ id: "route-1", network: "10.0.0.0/24", tunnel_id: TUNNEL, tunnel_name: "office-tunnel", comment: "" }],
	":account/workers/domains": [{ id: "wd-1", hostname: "shop.example.com", service: "checkout-worker", zone_id: ZONE }],
	":account/workers/scripts": [{ id: "checkout-worker" }, { id: "image-worker" }],
	":account/logs/audit": [auditEvent],
	":account/rulesets": [],
	// No account-level rules: Cloudflare answers 404 for the entry point, which is not an error.
	":account/rulesets/phases/http_request_firewall_custom/entrypoint": null,
	":account/rulesets/phases/http_ratelimit/entrypoint": null,

	":account/ai-gateway/gateways": [
		{ id: "prod-gateway", cache_ttl: 300, rate_limiting_limit: 100, rate_limiting_interval: 60, rate_limiting_technique: "sliding", authentication: true, collect_logs: true, log_management: 10000, guardrails: { prompt: { S1: "BLOCK" }, response: {} }, dlp: { enabled: false }, spend_limits: { enabled: false } },
	],

	":account/ai-gateway/gateways/prod-gateway/routes": { routes: [{ id: "route-ai", name: "support" }] },
	":account/ai-gateway/gateways/prod-gateway/routes/route-ai": {
		id: "route-ai",
		name: "support",
		elements: [
			{ id: "START", type: "start", outputs: { next: { elementId: "m" } } },
			{ id: "m", type: "model", properties: { provider: "workers-ai", model: "example-large" }, outputs: { success: { elementId: "END" } } },
			{ id: "END", type: "end", outputs: {} },
		],
	},
	":account/ai-gateway/gateways/prod-gateway/logs": [],

	":zone/rulesets": RULESETS.map(({ rules: _, ...listed }) => listed),
	...Object.fromEntries(RULESETS.map((r) => [`:zone/rulesets/${r.id}`, r])),
	...Object.fromEntries(RULESETS.map((r) => [`:zone/rulesets/phases/${r.phase}/entrypoint`, r])),
	":zone/environments": { environments: [] },
	":zone/dns_records": dnsRecords,
	":zone/settings": [
		{ id: "min_tls_version", value: "1.2" },
		{ id: "tls_1_3", value: "on" },
		{ id: "ssl", value: "strict" },
	],
	":zone/ssl/certificate_packs": [{ id: "pack-1", hosts: ["example.com", "*.example.com"], status: "active", certificates: [{ id: "cert-1", status: "active", expires_on: inDays(10) }] }],
	":zone/custom_certificates": [],
	":zone/bot_management": { fight_mode: true, enable_js: true, using_latest_model: true },
	":zone/page_shield": { enabled: true, updated_at: THEN },
	":zone/page_shield/scripts": [{ id: "ps-1", url: "https://cdn.example.net/widget.js", host: "cdn.example.net", status: "active", first_seen_at: THEN, last_seen_at: THEN, page_urls: ["https://www.example.com/"], domain_reported_malicious: true }],
	":zone/page_shield/connections": [],
	":zone/page_shield/policies": [],
	":zone/api_gateway/operations": [{ operation_id: "op-1", method: "GET", host: "api.example.com", endpoint: "/orders" }],
	":zone/api_gateway/discovery/operations": [{ id: "disc-1", state: "review" }],
	":zone/api_gateway/settings/schema_validation": { validation_default_mitigation_action: "log" },
	":zone/api_gateway/user_schemas": [],
	":zone/api_gateway/configuration": { auth_id_characteristics: [{ name: "authorization", type: "header" }] },
};

/** The answer to a GET, or undefined when this file has none for it. */
export function answerRest(url: URL): { status: number; body: unknown } | undefined {
	if (url.host === "cloudflare-dns.com") {
		// The one dangling CNAME does not resolve; anything else does.
		const name = url.searchParams.get("name") ?? "";
		return { status: 200, body: name.startsWith("gone.") ? { Status: 3 } : { Status: 0, Answer: [{ name, type: 1, data: "192.0.2.20" }] } };
	}
	if (url.host === "api.github.com") return { status: 200, body: { tag_name: "2026.1.0", published_at: THEN, prerelease: false } };
	const path = url.pathname
		.replace(/^\/client\/v4/, "")
		.replace(/^\/accounts\/[0-9a-f]{32}(?=\/)/, ":account")
		.replace(/^\/zones\/[0-9a-f]{32}/, ":zone");
	if (!Object.hasOwn(ROUTES, path)) return undefined;
	const result = ROUTES[path];
	if (result === null) return { status: 404, body: { success: false, errors: [{ code: 10003, message: "could not find entrypoint ruleset" }], result: null } };
	const total = Array.isArray(result) ? { result_info: { page: 1, per_page: 50, total_pages: 1, count: result.length, total_count: result.length } } : {};
	return { status: 200, body: { success: true, errors: [], messages: [], result, ...total } };
}
