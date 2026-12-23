/**
 * The rule configuration a policy snapshot stores: every custom ruleset rule (account and zones,
 * all phases), every Gateway rule, and the account's lists.
 *
 * Separate from the WAF and Gateway pages' own reads because a snapshot is compared later, which
 * asks two things of a read that a page does not:
 *
 * - **Whole rules.** Those pages keep the fields they show. A rate limit's threshold, a cache
 *   rule's TTL or a Gateway rule's settings would change without the comparison noticing.
 * - **Every failure named.** The WAF read skips a ruleset whose detail is refused (4 of 27 on the
 *   live account, 2026-12-23). Compared against an earlier snapshot that did hold it, its rules
 *   would read as deleted. Here each unread account, zone and ruleset carries its error.
 *
 * Managed rulesets' own rules are left out: Cloudflare changes those, not the operator. What the
 * operator controls, the rule that deploys one and its overrides, is included.
 *
 * Header values can hold secrets (a transform rule adding an origin's shared key), and a snapshot
 * is kept in the browser. They are replaced by a short fingerprint before leaving the Worker, so
 * a change still shows without the value being sent or stored.
 */
import { mapWithConcurrency, restList, authHeaders, upstreamFetch, CF_API_BASE } from "./cf-rest";
import { redactSecrets } from "../../web/src/lib/snapshots/redact";
import type { CfZone } from "../cf-types";

/** How many scopes, and how many rulesets within one, are read at a time. */
const SCOPE_CONCURRENCY = 3;
const RULESET_CONCURRENCY = 2;
const MAX_RULESET_PAGES = 10;

export interface ConfigRuleset {
	id: string;
	name: string;
	phase: string;
	kind: string;
	rules: Record<string, unknown>[];
	/** Set when the rules could not be read; `rules` is then empty, which does not mean it has none. */
	error?: string;
}

export interface ConfigScope {
	/** "account", or the zone's id. */
	id: string;
	name: string;
	rulesets: ConfigRuleset[];
	error?: string;
}

export interface ConfigList {
	id: string;
	name: string;
	type: string;
	description: string;
	count: number;
	updatedAt: string;
}

export interface PolicyConfig {
	scopes: ConfigScope[];
	/** Set when the zones could not be listed: `scopes` then holds the account alone. */
	zonesError?: string;
	gateway: { rules: Record<string, unknown>[]; error?: string };
	lists: { items: ConfigList[]; error?: string };
}

interface RawRuleset {
	id: string;
	name?: string;
	kind?: string;
	phase?: string;
	rules?: Record<string, unknown>[];
}

async function readRuleset(path: string, listed: RawRuleset, token: string): Promise<ConfigRuleset> {
	const base = { id: listed.id, name: listed.name || listed.id, phase: listed.phase || "", kind: listed.kind || "" };
	const response = await upstreamFetch(`${CF_API_BASE}${path}/${encodeURIComponent(listed.id)}`, { headers: authHeaders(token) });
	let body: { success?: boolean; result?: RawRuleset; errors?: { message?: string }[] };
	try {
		body = await response.json();
	} catch {
		return { ...base, rules: [], error: `Cloudflare returned a non-JSON response (HTTP ${response.status})` };
	}
	if (!response.ok || !body.success || !body.result) {
		return { ...base, rules: [], error: body.errors?.[0]?.message || `HTTP ${response.status}` };
	}
	return { ...base, rules: (await redactSecrets(body.result.rules ?? [])) as Record<string, unknown>[] };
}

/**
 * Every ruleset of one account or zone. Not {@link restList}: this endpoint refuses more than 50
 * a page and continues by cursor. All pages or an error, never a partial list.
 */
async function listRulesets(path: string, token: string): Promise<{ result: RawRuleset[]; error?: string }> {
	const result: RawRuleset[] = [];
	let cursor = "";
	for (let page = 0; page < MAX_RULESET_PAGES; page++) {
		const query = new URLSearchParams({ per_page: "50", ...(cursor ? { cursor } : {}) });
		const response = await upstreamFetch(`${CF_API_BASE}${path}?${query}`, { headers: authHeaders(token) });
		let body: { success?: boolean; result?: RawRuleset[]; errors?: { message?: string }[]; result_info?: { cursors?: { after?: string } } };
		try {
			body = await response.json();
		} catch {
			return { result: [], error: `Cloudflare returned a non-JSON response (HTTP ${response.status})` };
		}
		if (!response.ok || !body.success) return { result: [], error: body.errors?.[0]?.message || `HTTP ${response.status}` };
		result.push(...(body.result ?? []));
		cursor = body.result_info?.cursors?.after ?? "";
		if (!cursor) return { result };
	}
	return { result: [], error: `More than ${MAX_RULESET_PAGES * 50} rulesets, too many to read` };
}

async function readScope(scope: { id: string; name: string; path: string }, token: string): Promise<ConfigScope> {
	const list = await listRulesets(scope.path, token);
	if (list.error) return { id: scope.id, name: scope.name, rulesets: [], error: list.error };
	const own = list.result.filter((r) => r.kind !== "managed");
	return { id: scope.id, name: scope.name, rulesets: await mapWithConcurrency(own, RULESET_CONCURRENCY, (r) => readRuleset(scope.path, r, token)) };
}

export async function fetchPolicyConfig(accountId: string, token: string): Promise<PolicyConfig> {
	const [zones, gateway, lists] = await Promise.all([
		restList<CfZone>(`/zones?account.id=${accountId}`, token),
		restList<Record<string, unknown>>(`/accounts/${accountId}/gateway/rules`, token),
		restList<{ id: string; name?: string; type?: string; description?: string; count?: number; updated_at?: string }>(`/accounts/${accountId}/gateway/lists`, token),
	]);
	const scopes = [
		{ id: "account", name: "Account", path: `/accounts/${accountId}/rulesets` },
		...zones.result.map((z) => ({ id: z.id, name: z.name || z.id, path: `/zones/${z.id}/rulesets` })),
	];
	return {
		scopes: await mapWithConcurrency(scopes, SCOPE_CONCURRENCY, (s) => readScope(s, token)),
		...(zones.error ? { zonesError: zones.error } : {}),
		gateway: {
			rules: (await redactSecrets(gateway.result.filter((r) => !r.deleted_at))) as Record<string, unknown>[],
			...(gateway.error ? { error: gateway.error } : {}),
		},
		lists: {
			items: lists.result.map((l) => ({ id: l.id, name: l.name || l.id, type: l.type || "", description: l.description || "", count: l.count ?? 0, updatedAt: l.updated_at || "" })),
			...(lists.error ? { error: lists.error } : {}),
		},
	};
}
