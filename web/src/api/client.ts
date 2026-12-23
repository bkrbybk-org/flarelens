import type { ApiEnvelope, CfAccount, CfZone, ZeroTrustData } from "../types";

export class ApiError extends Error {
	constructor(message: string, public readonly status: number) {
		super(message);
		this.name = "ApiError";
	}
}

/**
 * Whether a failed request means the session itself is no longer valid, so the app should go
 * back to the connect screen.
 *
 * Only a 401 means that: the worker refused the credential or the Access session. A 403 is a
 * permission answer about one piece of data — the token lacks an optional scope, or Cloudflare
 * refused one read — and routes pass Cloudflare's 403 through. Treating it as a dead session
 * used to log the operator out for opening a section their token could not read.
 */
export function isSessionError(err: unknown): boolean {
	return err instanceof ApiError && err.status === 401;
}

/**
 * In server mode the worker holds the credential and Cloudflare Access authenticates the
 * operator, so the browser has no token to send. Omit the header entirely rather than sending
 * an empty or placeholder Bearer, which the worker would treat as a caller-supplied token.
 */
export function authHeaders(token: string, extra?: Record<string, string>): Record<string, string> {
	return token ? { Authorization: `Bearer ${token}`, ...extra } : { ...extra };
}

export async function apiFetch<T>(path: string, token: string): Promise<T> {
	const response = await fetch(path, {
		headers: authHeaders(token),
	});

	let data: ApiEnvelope<T>;
	try {
		data = await response.json();
	} catch {
		throw new ApiError("Invalid response from server", response.status);
	}

	if (!response.ok || !data.success) {
		throw new ApiError(data.errors?.[0]?.message || "Request failed", response.status);
	}
	return data.result as T;
}

export interface CachedResult<T> {
	result: T;
	/** ISO timestamp from `X-Flarelens-Cached-At`. Null on a live (MISS) response. */
	cachedAt: string | null;
}

/**
 * Same contract as `apiFetch`, but for the edge-cached GET routes: also reads back the
 * `X-Flarelens-Cache`/`X-Flarelens-Cached-At` response headers so the caller can tell a cached
 * read from a live one, and optionally sends `X-Flarelens-Fresh: 1` to bypass the cache.
 */
async function apiFetchCached<T>(path: string, token: string, fresh?: boolean): Promise<CachedResult<T>> {
	const response = await fetch(path, {
		headers: authHeaders(token, fresh ? { "X-Flarelens-Fresh": "1" } : undefined),
	});

	let data: ApiEnvelope<T>;
	try {
		data = await response.json();
	} catch {
		throw new ApiError("Invalid response from server", response.status);
	}

	if (!response.ok || !data.success) {
		throw new ApiError(data.errors?.[0]?.message || "Request failed", response.status);
	}
	const isHit = response.headers.get("X-Flarelens-Cache") === "HIT";
	const cachedAt = isHit ? response.headers.get("X-Flarelens-Cached-At") : null;
	return { result: data.result as T, cachedAt };
}

export function fetchAccounts(token: string): Promise<CfAccount[]> {
	return apiFetch<CfAccount[]>("/api/accounts", token);
}

export function fetchZeroTrustData(token: string, accountId: string): Promise<ZeroTrustData> {
	return apiFetch<ZeroTrustData>(`/api/data?account_id=${encodeURIComponent(accountId)}`, token);
}

export function fetchZones(token: string, accountId: string, opts?: { fresh?: boolean }): Promise<CachedResult<CfZone[]>> {
	return apiFetchCached<CfZone[]>(`/api/zones?account_id=${encodeURIComponent(accountId)}`, token, opts?.fresh);
}

interface WafEventsEnvelope<T, D> extends ApiEnvelope<T> {
	diagnostics?: D;
	aggregates?: unknown;
	aggregatesError?: string;
}

export async function fetchWafEvents<E, D>(
	token: string,
	accountId: string,
	zoneId: string,
	minutes: number,
): Promise<{ events: E[]; diagnostics?: D; aggregates?: unknown; aggregatesError?: string }> {
	const response = await fetch("/api/waf/events", {
		method: "POST",
		headers: authHeaders(token, { "Content-Type": "application/json" }),
		body: JSON.stringify({ accountId, zoneId: zoneId || undefined, minutes }),
	});
	let data: WafEventsEnvelope<E[], D>;
	try {
		data = await response.json();
	} catch {
		throw new ApiError("Invalid response from server", response.status);
	}
	if (!response.ok || !data.success) {
		throw new ApiError(data.errors?.[0]?.message || "Request failed", response.status);
	}
	return { events: data.result || [], diagnostics: data.diagnostics, aggregates: data.aggregates, aggregatesError: data.aggregatesError };
}

/**
 * AI Security for Apps: one POST returns every section for the window.
 *
 * Deliberately not split per panel — the worker builds all of them from a single fan-out across
 * zones, so four endpoints would mean four times the GraphQL work for the same screen.
 */
export async function fetchAiSecurity<T>(
	token: string,
	body: { accountId: string; zoneId?: string; range: string; detection?: string; compare?: boolean; sessionKey?: string },
): Promise<T> {
	const response = await fetch("/api/ai-security/analyze", {
		method: "POST",
		headers: authHeaders(token, { "Content-Type": "application/json" }),
		body: JSON.stringify(body),
	});
	let data: ApiEnvelope<T>;
	try {
		data = await response.json();
	} catch {
		throw new ApiError("Invalid response from server", response.status);
	}
	if (!response.ok || !data.success) {
		throw new ApiError(data.errors?.[0]?.message || "Request failed", response.status);
	}
	return data.result as T;
}

async function postJson<T>(path: string, token: string, body: unknown): Promise<T> {
	const response = await fetch(path, {
		method: "POST",
		headers: authHeaders(token, { "Content-Type": "application/json" }),
		body: JSON.stringify(body),
	});
	let data: ApiEnvelope<T>;
	try {
		data = await response.json();
	} catch {
		throw new ApiError("Invalid response from server", response.status);
	}
	if (!response.ok || !data.success) {
		throw new ApiError(data.errors?.[0]?.message || "Request failed", response.status);
	}
	return data.result as T;
}

export function fetchCacheAnalysis<T>(token: string, zoneId: string, rangeHours: number): Promise<T> {
	return postJson<T>("/api/cache/analyze", token, { zoneId, rangeHours });
}

export function fetchWafRulesets<M>(token: string, accountId: string, zoneId: string, opts?: { fresh?: boolean }): Promise<CachedResult<M>> {
	const params = new URLSearchParams({ account_id: accountId });
	if (zoneId) {
		params.set("zone_id", zoneId);
	} else {
		params.set("include_zones", "1");
	}
	return apiFetchCached<M>(`/api/waf/rulesets?${params.toString()}`, token, opts?.fresh);
}

export interface AppConfig {
	mode: "byot" | "server";
	accounts?: { id: string; name: string }[];
	accountsError?: string;
	/** Running Worker version and when it was deployed, for the sidebar footer. */
	version?: { id: string; tag?: string; timestamp?: string };
}

/**
 * Asks the worker which credential model this deployment uses. Called before anything else and
 * without a token — in server mode the Access cookie is the only credential involved.
 */
export function fetchConfig(): Promise<AppConfig> {
	return apiFetch<AppConfig>("/api/config", "");
}

/** Script names deployed on the account. Needs Workers Scripts: Read. */
export function fetchWorkerScripts(token: string, accountId: string): Promise<string[]> {
	return apiFetch<string[]>(`/api/workers/scripts?account_id=${encodeURIComponent(accountId)}`, token);
}

export function fetchWorkerMetrics<T>(
	token: string,
	body: { accountId: string; from: string; to: string; granularity: string },
): Promise<T> {
	return postJson<T>("/api/workers/metrics", token, body);
}

export function fetchAccessUsage<T>(
	token: string,
	body: { accountId: string; from: string; to: string; granularity: string },
): Promise<T> {
	return postJson<T>("/api/access/usage", token, body);
}

export function fetchAuditLog<T>(token: string, body: { accountId: string; from: string; to: string }): Promise<T> {
	return postJson<T>("/api/audit/logs", token, body);
}

export function fetchWorkersAiUsage<T>(
	token: string,
	body: { accountId: string; from: string; to: string; granularity: string },
): Promise<T> {
	return postJson<T>("/api/workers-ai/usage", token, body);
}

export function fetchGatewayUsage<T>(
	token: string,
	body: { accountId: string; from: string; to: string; granularity: string },
): Promise<T> {
	return postJson<T>("/api/gateway/usage", token, body);
}

export function fetchAiGatewayUsage<T>(
	token: string,
	body: { accountId: string; from: string; to: string; granularity: string; filter?: { gateway?: string; provider?: string; model?: string; user?: string }; tag?: string },
): Promise<T> {
	return postJson<T>("/api/ai-gateway/usage", token, body);
}

interface AiGatewayLogRequest {
	accountId: string;
	from: string;
	to: string;
	filter?: { gateway?: string; provider?: string; model?: string; user?: string };
}

/** Gateway settings and dynamic routes (needs AI Gateway: Read on the token). */
export function fetchAiGatewayConfig<T>(token: string, body: { accountId: string }): Promise<T> {
	return postJson<T>("/api/ai-gateway/config", token, body);
}

/** The window's failed and refused requests, with why, from the AI Gateway logs. */
export function fetchAiGatewayRefusals<T>(token: string, body: AiGatewayLogRequest): Promise<T> {
	return postJson<T>("/api/ai-gateway/refusals", token, body);
}

/** What Guardrails and DLP flagged on requests they let through, from a bounded scan of the logs. */
export function fetchAiGatewayFlags<T>(token: string, body: AiGatewayLogRequest): Promise<T> {
	return postJson<T>("/api/ai-gateway/flags", token, body);
}

export function fetchTunnelMap<T>(token: string, accountId: string, opts?: { fresh?: boolean }): Promise<CachedResult<T>> {
	return apiFetchCached<T>(`/api/access/tunnels?account_id=${encodeURIComponent(accountId)}`, token, opts?.fresh);
}

/** Rulesets, Gateway rules and lists for a policy snapshot. Not cached. */
export function fetchPolicyConfig<T>(token: string, accountId: string): Promise<T> {
	return apiFetch<T>(`/api/policy-config?account_id=${encodeURIComponent(accountId)}`, token);
}

/** Every tunnel's creator and last change, for the tunnel list. Not cached. */
export function fetchTunnelHistories<T>(token: string, accountId: string): Promise<T> {
	return apiFetch<T>(`/api/tunnels/history?account_id=${encodeURIComponent(accountId)}`, token);
}

/** One tunnel's creator and last change, from the audit log. Not cached. */
export function fetchTunnelHistory<T>(token: string, accountId: string, tunnelId: string): Promise<T> {
	return apiFetch<T>(`/api/tunnels/${encodeURIComponent(tunnelId)}/history?account_id=${encodeURIComponent(accountId)}`, token);
}

export function fetchTunnelMetrics<T>(token: string, accountId: string, tunnelId: string): Promise<T> {
	return apiFetch<T>(`/api/tunnels/${encodeURIComponent(tunnelId)}/metrics?account_id=${encodeURIComponent(accountId)}`, token);
}

export function fetchPqcReport<T>(token: string, accountId: string, opts?: { fresh?: boolean }): Promise<CachedResult<T>> {
	return apiFetchCached<T>(`/api/pqc/report?account_id=${encodeURIComponent(accountId)}`, token, opts?.fresh);
}

export function fetchZoneHealthReport<T>(token: string, accountId: string, opts?: { fresh?: boolean }): Promise<CachedResult<T>> {
	return apiFetchCached<T>(`/api/zone-health/report?account_id=${encodeURIComponent(accountId)}`, token, opts?.fresh);
}

export function fetchDnsRecords<T>(token: string, accountId: string, opts?: { fresh?: boolean }): Promise<CachedResult<T>> {
	return apiFetchCached<T>(`/api/dns/records?account_id=${encodeURIComponent(accountId)}`, token, opts?.fresh);
}

export function fetchGatewayPoliciesReport<T>(token: string, accountId: string, opts?: { fresh?: boolean }): Promise<CachedResult<T>> {
	return apiFetchCached<T>(`/api/gateway/policies?account_id=${encodeURIComponent(accountId)}`, token, opts?.fresh);
}

export function fetchShieldsReport<T>(
	token: string,
	accountId: string,
	zoneId?: string,
	opts?: { fresh?: boolean },
): Promise<CachedResult<T>> {
	const params = new URLSearchParams({ account_id: accountId });
	if (zoneId) params.set("zone_id", zoneId);
	return apiFetchCached<T>(`/api/shields/report?${params.toString()}`, token, opts?.fresh);
}

export function fetchBotsReport<T>(
	token: string,
	accountId: string,
	zoneId: string,
	opts?: { fresh?: boolean },
): Promise<CachedResult<T>> {
	const params = new URLSearchParams({ account_id: accountId });
	if (zoneId) params.set("zone_id", zoneId);
	return apiFetchCached<T>(`/api/bots/report?${params.toString()}`, token, opts?.fresh);
}

export function fetchRequestContext<T>(
	token: string,
	body: {
		accountId: string;
		zoneId: string;
		minutes: number;
		around?: string;
		ruleId?: string;
		clientIP?: string;
		host?: string;
		path?: string;
		impactIncludesIp?: boolean;
	},
): Promise<T> {
	return postJson<T>("/api/request/context", token, body);
}

export function traceRequest<T>(
	token: string,
	body: { accountId: string; rayId: string; zoneId?: string; minutes: number },
): Promise<T> {
	return postJson<T>("/api/request/trace", token, body);
}
