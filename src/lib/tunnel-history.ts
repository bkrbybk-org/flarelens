/**
 * Who created a tunnel and who last changed it, from the account's v2 audit log.
 *
 * Cloudflare's tunnel API carries `created_at` but no creator and no last editor. The audit log
 * has both, with two quirks found on the live account (2026-12-14):
 *
 * - The create is logged as `POST /accounts/{id}/cfd_tunnel` with **no resource id** — the id does
 *   not exist until the response — and about 0.1–1 s *before* the tunnel's `created_at`. So the
 *   creator is matched by time: a successful tunnel create just before `created_at`. Several
 *   creates that close together by different people are reported as ambiguous, never guessed.
 * - Changes do carry the tunnel id, and the log filters on it and on `action_type` server-side, so
 *   the read skips the hundreds of `view` events a dashboard visit writes per tunnel.
 *
 * Some tunnels have no create in the log at all (2 of 13 live, both made in the dashboard, with
 * nothing in the tunnel record to tell them apart). For those the first thing anyone did to the
 * tunnel within {@link FIRST_ACTIVITY_MS} of its creation — typically fetching its install token —
 * is returned as `firstActivity`, labelled as a lead, never as the creator.
 *
 * Audit logs expire after 18 months (the API refuses an older `since`), so a tunnel older than
 * that has no creator to find. Needs Account Settings: Read, which the app already requires. As
 * with the Audit Log page, the actor's IP and the request and response bodies are never read.
 */
import { CF_API_BASE, authHeaders, upstreamFetch } from "./cf-rest";
import { toAuditEvent } from "./audit-log";

/** A day short of the API's 18 months, so a `since` at the edge is never refused. */
const REACH_MS = (18 * 30 - 1) * 24 * 60 * 60 * 1000;
/** How far before `created_at` the create may be logged, and after it. */
const CREATE_BEFORE_MS = 60_000;
const CREATE_AFTER_MS = 5_000;
/** How soon after creation a first activity still says something about who made the tunnel. */
const FIRST_ACTIVITY_MS = 15 * 60_000;
/** One page of changes: enough to count a tunnel's edits and find the latest. */
const CHANGE_LIMIT = 1000;
/** Account-wide reads: page size, and how many pages before the rest is left unread. */
const BULK_LIMIT = 1000;
const BULK_PAGES = 5;

export interface TunnelActor {
	/** Email, else token name, else the actor type. */
	label: string;
	/** user, account, system… */
	type: string;
	/** dash, api_token, oauth… — how the change arrived. */
	context: string;
}

export interface TunnelChange {
	time: string;
	actor: TunnelActor;
	/** Cloudflare's own words: "Update Tunnel configuration", … */
	description: string;
}

export interface TunnelHistory {
	createdAt: string | null;
	createdBy: TunnelActor | null;
	/** Why there is no creator: past the audit log's reach, not found, or ambiguous. */
	createdByNote?: string;
	/**
	 * With no creator found: the first non-view action on the tunnel soon after it was created.
	 * A lead, not proof — whoever fetched the install token is usually, not always, who made it.
	 */
	firstActivity?: TunnelChange;
	lastChange: TunnelChange | null;
	/** Successful updates found since the tunnel was created, or since the log's reach. */
	changes: number;
	/** More changes than one page holds. */
	changesTruncated: boolean;
	/** Where the search started: creation, or the log's reach for an older tunnel. */
	searchedSince: string;
}

interface RawEvent {
	action?: { type?: string; description?: string; result?: string; time?: string };
	actor?: { type?: string; context?: string; email?: string; token?: { name?: string } };
	resource?: { product?: string; type?: string; id?: string };
	raw?: { method?: string; uri?: string; status_code?: number };
}

async function readAudit(accountId: string, token: string, params: Record<string, string>): Promise<{ events: RawEvent[]; more: boolean }> {
	const response = await upstreamFetch(`${CF_API_BASE}/accounts/${accountId}/logs/audit?${new URLSearchParams(params)}`, { headers: authHeaders(token) });
	let body: { success?: boolean; result?: RawEvent[]; result_info?: { cursor?: string }; errors?: { message?: string }[] };
	try {
		body = await response.json();
	} catch {
		throw new Error(`Cloudflare returned a non-JSON audit log response (HTTP ${response.status})`);
	}
	if (!response.ok || body.success === false) {
		if (response.status === 401 || response.status === 403) throw new Error("The API token cannot read the audit log (Account Settings: Read)");
		throw new Error(body.errors?.[0]?.message || `HTTP ${response.status}`);
	}
	return { events: body.result ?? [], more: !!body.result_info?.cursor };
}

function actorOf(event: RawEvent): TunnelActor {
	const { actor } = toAuditEvent(event);
	return { label: actor.label, type: actor.type, context: actor.context };
}

const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

/** Pure: the tunnel creates around `createdAt`, reduced to one creator or a reason there is none. */
export function pickCreator(events: RawEvent[], tunnelId: string, createdAt: string): { createdBy: TunnelActor | null; createdByNote?: string } {
	const created = Date.parse(createdAt);
	const candidates = events.filter((e) => {
		const time = Date.parse(e.action?.time ?? "");
		return (
			e.action?.type === "create" &&
			e.action.result === "success" &&
			e.resource?.product === "cfd_tunnel" &&
			// The create of the tunnel itself: no id yet, or this tunnel's. Not a child (a config, a token).
			(!e.resource.id || e.resource.id === tunnelId) &&
			(!e.resource.type || e.resource.type === "cfd_tunnel") &&
			(!e.raw?.method || e.raw.method === "POST") &&
			Number.isFinite(time) &&
			time >= created - CREATE_BEFORE_MS &&
			time <= created + CREATE_AFTER_MS
		);
	});
	if (!candidates.length) return { createdBy: null, createdByNote: "No tunnel create was found in the audit log around its creation time." };
	const actors = candidates.map(actorOf);
	const labels = new Set(actors.map((a) => `${a.label}|${a.type}|${a.context}`));
	if (labels.size > 1) return { createdBy: null, createdByNote: `${candidates.length} tunnels were created within a minute of it by different actors, so which one made this tunnel cannot be told.` };
	return { createdBy: actors[0] };
}

export async function fetchTunnelHistory(accountId: string, token: string, tunnelId: string, createdAt: string | null, now = Date.now()): Promise<TunnelHistory> {
	const reach = now - REACH_MS;
	const created = createdAt ? Date.parse(createdAt) : NaN;
	const searchedSince = iso(Number.isFinite(created) ? Math.max(created - CREATE_BEFORE_MS, reach) : reach);

	const creatorPromise: Promise<{ createdBy: TunnelActor | null; createdByNote?: string }> =
		!createdAt || !Number.isFinite(created)
			? Promise.resolve({ createdBy: null, createdByNote: "Cloudflare does not report when this tunnel was created." })
			: created - CREATE_BEFORE_MS < reach
				? Promise.resolve({ createdBy: null, createdByNote: "Created before the audit log's 18-month reach." })
				: readAudit(accountId, token, {
						since: iso(created - CREATE_BEFORE_MS),
						before: iso(Math.min(created + CREATE_AFTER_MS + 1000, now)),
						action_type: "create",
						resource_product: "cfd_tunnel",
						limit: "100",
					}).then(({ events }) => pickCreator(events, tunnelId, createdAt));

	const withLead = creatorPromise.then(async (found) => {
		if (found.createdBy || !createdAt || !Number.isFinite(created) || created - CREATE_BEFORE_MS < reach) return found;
		const { events } = await readAudit(accountId, token, {
			since: iso(created - CREATE_BEFORE_MS),
			before: iso(Math.min(created + FIRST_ACTIVITY_MS, now)),
			resource_id: tunnelId,
			"action_type.not": "view",
			direction: "asc",
			limit: "10",
		});
		const first = events.find((e) => e.action?.result === "success" && e.actor?.type !== "system");
		return first ? { ...found, firstActivity: { time: first.action?.time ?? "", actor: actorOf(first), description: first.action?.description || first.action?.type || "" } } : found;
	});

	const [creator, changes] = await Promise.all([
		withLead,
		readAudit(accountId, token, {
			since: searchedSince,
			before: iso(now),
			resource_id: tunnelId,
			action_type: "update",
			direction: "desc",
			limit: String(CHANGE_LIMIT),
		}),
	]);
	return { createdAt, ...creator, ...summarizeChanges(changes.events, changes.more), searchedSince };
}

/** Pure: the latest successful change and how many there were, from updates newest first. */
function summarizeChanges(updates: RawEvent[], more: boolean): Pick<TunnelHistory, "lastChange" | "changes" | "changesTruncated"> {
	const done = updates.filter((e) => e.action?.result === "success");
	const latest = done[0];
	return {
		lastChange: latest ? { time: latest.action?.time ?? "", actor: actorOf(latest), description: latest.action?.description || "Update" } : null,
		changes: done.length,
		changesTruncated: more,
	};
}

/** Pages of one account-wide audit query; more than {@link BULK_PAGES} pages is reported, not read. */
async function readAuditAll(accountId: string, token: string, params: Record<string, string>): Promise<{ events: RawEvent[]; more: boolean }> {
	const events: RawEvent[] = [];
	let cursor = "";
	for (let page = 0; page < BULK_PAGES; page++) {
		const response = await upstreamFetch(`${CF_API_BASE}/accounts/${accountId}/logs/audit?${new URLSearchParams(cursor ? { ...params, cursor } : params)}`, { headers: authHeaders(token) });
		let body: { success?: boolean; result?: RawEvent[]; result_info?: { cursor?: string }; errors?: { message?: string }[] };
		try {
			body = await response.json();
		} catch {
			throw new Error(`Cloudflare returned a non-JSON audit log response (HTTP ${response.status})`);
		}
		if (!response.ok || body.success === false) {
			if (response.status === 401 || response.status === 403) throw new Error("The API token cannot read the audit log (Account Settings: Read)");
			throw new Error(body.errors?.[0]?.message || `HTTP ${response.status}`);
		}
		events.push(...(body.result ?? []));
		cursor = body.result_info?.cursor ?? "";
		if (!cursor) return { events, more: false };
	}
	return { events, more: true };
}

/**
 * Every tunnel's history from two account-wide audit reads — tunnel creates and tunnel updates,
 * newest first — instead of two or three reads per tunnel. Grouped here by the tunnel id the
 * update (and the install-token fetch) carries; the create has none and is matched by time as in
 * {@link pickCreator}. Live, a year of an account's tunnel creates and updates was under 200
 * events, one page each.
 */
export async function fetchTunnelHistories(
	accountId: string,
	token: string,
	tunnels: { id: string; created_at?: string | null }[],
	now = Date.now(),
): Promise<Record<string, TunnelHistory>> {
	const reach = now - REACH_MS;
	const createdMs = tunnels.map((t) => (t.created_at ? Date.parse(t.created_at) : NaN)).filter(Number.isFinite);
	// Back to the oldest tunnel's creation, or the log's reach: whichever is later.
	const since = Math.max(reach, createdMs.length ? Math.min(...createdMs) - CREATE_BEFORE_MS : reach);
	const window = { since: iso(since), before: iso(now), resource_product: "cfd_tunnel", direction: "desc", limit: String(BULK_LIMIT) };
	const [creates, updates] = tunnels.length
		? await Promise.all([readAuditAll(accountId, token, { ...window, action_type: "create" }), readAuditAll(accountId, token, { ...window, action_type: "update" })])
		: [{ events: [], more: false }, { events: [], more: false }];
	// Newest first, so a truncated read lost the oldest: anything before this is unknown.
	const createsFrom = creates.more ? Date.parse(creates.events.at(-1)?.action?.time ?? "") : since;
	const updatesFrom = updates.more ? Date.parse(updates.events.at(-1)?.action?.time ?? "") : since;

	const out: Record<string, TunnelHistory> = {};
	for (const tunnel of tunnels) {
		const createdAt = tunnel.created_at || null;
		const created = createdAt ? Date.parse(createdAt) : NaN;
		const searchedSince = iso(Number.isFinite(created) ? Math.max(created - CREATE_BEFORE_MS, reach) : reach);

		let creator: { createdBy: TunnelActor | null; createdByNote?: string; firstActivity?: TunnelChange };
		if (!createdAt || !Number.isFinite(created)) creator = { createdBy: null, createdByNote: "Cloudflare does not report when this tunnel was created." };
		else if (created - CREATE_BEFORE_MS < reach) creator = { createdBy: null, createdByNote: "Created before the audit log's 18-month reach." };
		else if (created - CREATE_BEFORE_MS < createsFrom) creator = { createdBy: null, createdByNote: "The audit log holds too many tunnel events to search back to its creation here; open the tunnel to look it up." };
		else {
			creator = pickCreator(creates.events, tunnel.id, createdAt);
			if (!creator.createdBy) {
				// As fetchTunnelHistory's lead: the first thing anyone did to it soon after creation.
				const first = [...creates.events, ...updates.events]
					.filter((e) => {
						const time = Date.parse(e.action?.time ?? "");
						return e.resource?.id === tunnel.id && e.action?.result === "success" && e.actor?.type !== "system" && time >= created - CREATE_BEFORE_MS && time <= created + FIRST_ACTIVITY_MS;
					})
					.sort((a, b) => Date.parse(a.action?.time ?? "") - Date.parse(b.action?.time ?? ""))[0];
				if (first) creator.firstActivity = { time: first.action?.time ?? "", actor: actorOf(first), description: first.action?.description || first.action?.type || "" };
			}
		}
		const own = updates.events.filter((e) => e.resource?.id === tunnel.id);
		out[tunnel.id] = {
			createdAt,
			...creator,
			...summarizeChanges(own, updates.more && Date.parse(searchedSince) < updatesFrom),
			searchedSince,
		};
	}
	return out;
}
