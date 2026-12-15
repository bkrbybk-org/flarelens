import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { pickCreator } from "../src/lib/tunnel-history";

/**
 * GET /api/tunnels/:tunnelId/history (src/routes/tunnels.ts, src/lib/tunnel-history.ts). Event
 * shapes as the v2 audit log returned them live on 2026-12-14: the create carries no tunnel id
 * and is logged just before `created_at`; changes carry the id.
 */

const ACCOUNT = "11111111111111111111111111111111";
const TUNNEL_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CREATED = "2026-11-15T08:40:40.202552Z";
const ENV = { ASSETS: { fetch: async () => new Response("", { status: 404 }) } };
const auth = { Authorization: "Bearer caller-token" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const create = (time: string, email: string, context = "api_token") => ({
	action: { type: "create", result: "success", time, description: "Create tunnel" },
	actor: { type: "user", context, email },
	resource: { product: "cfd_tunnel" },
	raw: { method: "POST", uri: `/accounts/${ACCOUNT}/cfd_tunnel` },
});
const update = (time: string, email: string, result = "success") => ({
	action: { type: "update", result, time, description: "Update Tunnel configuration" },
	actor: { type: "user", context: "dash", email },
	resource: { product: "cfd_tunnel", type: "configurations", id: TUNNEL_ID },
	raw: { method: "PUT" },
});

afterEach(() => vi.restoreAllMocks());

describe("pickCreator", () => {
	it("takes the tunnel create logged just before created_at", () => {
		expect(pickCreator([create("2026-11-15T08:40:40.046Z", "alice@example.com")], TUNNEL_ID, CREATED).createdBy).toEqual({
			label: "alice@example.com",
			type: "user",
			context: "api_token",
		});
	});

	it("ignores another resource's create, a failed create and one far from created_at", () => {
		const configCreate = { ...create("2026-11-15T08:40:40.1Z", "x@example.com"), resource: { product: "cfd_tunnel", type: "management", id: TUNNEL_ID } };
		const failed = { ...create("2026-11-15T08:40:40.1Z", "y@example.com"), action: { type: "create", result: "failure", time: "2026-11-15T08:40:40.1Z" } };
		const early = create("2026-11-15T08:30:00Z", "z@example.com");
		const result = pickCreator([configCreate, failed, early], TUNNEL_ID, CREATED);
		expect(result.createdBy).toBeNull();
		expect(result.createdByNote).toMatch(/No tunnel create was found/);
	});

	it("names one actor for several creates by the same actor, and none when actors differ", () => {
		const same = [create("2026-11-15T08:40:39Z", "bot@example.com"), create("2026-11-15T08:40:40Z", "bot@example.com")];
		expect(pickCreator(same, TUNNEL_ID, CREATED).createdBy?.label).toBe("bot@example.com");
		const mixed = [create("2026-11-15T08:40:39Z", "alice@example.com"), create("2026-11-15T08:40:40Z", "bob@example.com")];
		const result = pickCreator(mixed, TUNNEL_ID, CREATED);
		expect(result.createdBy).toBeNull();
		expect(result.createdByNote).toMatch(/different actors/);
	});

	it("labels a token-only actor by the token's name", () => {
		const event = { ...create("2026-11-15T08:40:40Z", ""), actor: { type: "account", context: "api_token", token: { name: "terraform" } } };
		expect(pickCreator([event], TUNNEL_ID, CREATED).createdBy?.label).toBe("terraform");
	});
});

describe("GET /api/tunnels/:tunnelId/history", () => {
	const call = (id = TUNNEL_ID) => app.request(`/api/tunnels/${id}/history?account_id=${ACCOUNT}`, { headers: auth }, ENV);

	it("returns the creator and the latest successful change, reading only the audit log's named fields", async () => {
		const audit: URL[] = [];
		globalThis.fetch = vi.fn(async (input) => {
			const url = new URL(String(input));
			if (url.pathname.endsWith(`/cfd_tunnel/${TUNNEL_ID}`)) return json({ success: true, result: { id: TUNNEL_ID, created_at: CREATED } });
			if (url.pathname.endsWith("/logs/audit")) {
				audit.push(url);
				if (url.searchParams.get("action_type") === "create") return json({ success: true, result: [{ ...create("2026-11-15T08:40:40.046Z", "alice@example.com"), actor: { type: "user", context: "api_token", email: "alice@example.com", ip_address: "203.0.113.9" } }] });
				return json({ success: true, result: [update("2026-12-01T00:00:00Z", "bob@example.com", "failure"), update("2026-11-26T03:10:07Z", "carol@example.com"), update("2026-11-20T00:00:00Z", "alice@example.com")], result_info: {} });
			}
			throw new Error(`unexpected ${url}`);
		}) as typeof fetch;
		const res = await call();
		expect(res.status).toBe(200);
		const text = await res.text();
		expect(text).not.toContain("203.0.113.9");
		const { result } = JSON.parse(text);
		expect(result.createdBy).toEqual({ label: "alice@example.com", type: "user", context: "api_token" });
		expect(result.lastChange).toEqual({ time: "2026-11-26T03:10:07Z", actor: { label: "carol@example.com", type: "user", context: "dash" }, description: "Update Tunnel configuration" });
		expect(result.changes).toBe(2);
		expect(result.changesTruncated).toBe(false);
		// Changes are filtered upstream to this tunnel's updates, newest first.
		const changes = audit.find((u) => u.searchParams.get("action_type") === "update")!;
		expect(changes.searchParams.get("resource_id")).toBe(TUNNEL_ID);
		expect(changes.searchParams.get("direction")).toBe("desc");
	});

	it("offers the first activity soon after creation as a lead when no create was logged", async () => {
		globalThis.fetch = vi.fn(async (input) => {
			const url = new URL(String(input));
			if (url.pathname.endsWith(`/cfd_tunnel/${TUNNEL_ID}`)) return json({ success: true, result: { id: TUNNEL_ID, created_at: CREATED } });
			if (url.searchParams.get("action_type") === "create") return json({ success: true, result: [] });
			if (url.searchParams.get("action_type.not") === "view") {
				expect(url.searchParams.get("direction")).toBe("asc");
				return json({
					success: true,
					result: [
						{ action: { type: "create", result: "success", time: "2026-11-15T08:41:40Z", description: "" }, actor: { type: "system" }, resource: { product: "cfd_tunnel", id: TUNNEL_ID } },
						{ action: { type: "create", result: "success", time: "2026-11-15T08:42:40Z", description: "" }, actor: { type: "user", context: "dash", email: "dana@example.com" }, resource: { product: "cfd_tunnel", type: "management", id: TUNNEL_ID } },
					],
				});
			}
			return json({ success: true, result: [] });
		}) as typeof fetch;
		const { result } = (await (await call()).json()) as { result: { createdBy: unknown; firstActivity: { actor: { label: string }; time: string } } };
		expect(result.createdBy).toBeNull();
		expect(result.firstActivity.actor.label).toBe("dana@example.com");
		expect(result.firstActivity.time).toBe("2026-11-15T08:42:40Z");
	});

	it("does not search for a creator past the audit log's 18 months", async () => {
		globalThis.fetch = vi.fn(async (input) => {
			const url = new URL(String(input));
			if (url.pathname.endsWith(`/cfd_tunnel/${TUNNEL_ID}`)) return json({ success: true, result: { id: TUNNEL_ID, created_at: "2023-01-01T00:00:00Z" } });
			if (url.searchParams.get("action_type") === "create") throw new Error("must not search before the log's reach");
			// The API refuses a since older than 18 months.
			expect(Date.now() - Date.parse(url.searchParams.get("since")!)).toBeLessThan(18 * 30 * 24 * 60 * 60 * 1000);
			return json({ success: true, result: [] });
		}) as typeof fetch;
		const { result } = (await (await call()).json()) as { result: { createdBy: unknown; createdByNote: string; lastChange: unknown } };
		expect(result.createdBy).toBeNull();
		expect(result.createdByNote).toMatch(/18-month/);
		expect(result.lastChange).toBeNull();
	});

	it("refuses a tunnel that is not this account's before reading the audit log", async () => {
		const fetchMock = vi.fn(async (input) => {
			if (String(input).includes("/logs/audit")) throw new Error("must not read the audit log");
			return json({ success: false, errors: [{ message: "Not found" }] }, 404);
		});
		globalThis.fetch = fetchMock as typeof fetch;
		expect((await call()).status).toBe(404);
		expect((await call("not-a-uuid")).status).toBe(400);
	});

	it("says why when the audit log cannot be read", async () => {
		globalThis.fetch = vi.fn(async (input) => {
			const url = new URL(String(input));
			if (url.pathname.endsWith(`/cfd_tunnel/${TUNNEL_ID}`)) return json({ success: true, result: { id: TUNNEL_ID, created_at: CREATED } });
			return json({ success: false, errors: [{ message: "Authentication error" }] }, 403);
		}) as typeof fetch;
		const res = await call();
		expect(res.status).toBe(502);
		expect(((await res.json()) as { errors: { message: string }[] }).errors[0].message).toMatch(/Account Settings: Read/);
	});
});

describe("GET /api/tunnels/history", () => {
	const OTHER_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
	const OTHER_CREATED = "2026-11-20T10:00:00Z";
	const call = () => app.request(`/api/tunnels/history?account_id=${ACCOUNT}`, { headers: auth }, ENV);

	it("reads every tunnel's history from two account-wide audit reads, grouped by tunnel", async () => {
		const audit: URL[] = [];
		globalThis.fetch = vi.fn(async (input) => {
			const url = new URL(String(input));
			if (url.pathname.endsWith("/cfd_tunnel"))
				return json({ success: true, result: [{ id: TUNNEL_ID, created_at: CREATED }, { id: OTHER_ID, created_at: OTHER_CREATED }], result_info: { total_pages: 1 } });
			if (url.pathname.endsWith("/logs/audit")) {
				audit.push(url);
				if (url.searchParams.get("action_type") === "create")
					return json({
						success: true,
						result: [
							// No create logged for OTHER_ID; its install-token fetch is the lead.
							{ action: { type: "create", result: "success", time: "2026-11-20T10:03:00Z", description: "Create Tunnel management token" }, actor: { type: "user", context: "dash", email: "dana@example.com", ip_address: "203.0.113.9" }, resource: { product: "cfd_tunnel", type: "management", id: OTHER_ID } },
							create("2026-11-15T08:40:40.046Z", "alice@example.com"),
						],
					});
				return json({ success: true, result: [update("2026-11-26T03:10:07Z", "carol@example.com"), update("2026-11-20T00:00:00Z", "alice@example.com")], result_info: {} });
			}
			throw new Error(`unexpected ${url}`);
		}) as typeof fetch;
		const res = await call();
		expect(res.status).toBe(200);
		const text = await res.text();
		expect(text).not.toContain("203.0.113.9");
		const { histories } = JSON.parse(text).result;
		expect(histories[TUNNEL_ID].createdBy.label).toBe("alice@example.com");
		expect(histories[TUNNEL_ID].lastChange.actor.label).toBe("carol@example.com");
		expect(histories[TUNNEL_ID].changes).toBe(2);
		expect(histories[OTHER_ID].createdBy).toBeNull();
		expect(histories[OTHER_ID].firstActivity.actor.label).toBe("dana@example.com");
		expect(histories[OTHER_ID].lastChange).toBeNull();
		expect(audit).toHaveLength(2);
		for (const url of audit) {
			expect(url.searchParams.get("resource_product")).toBe("cfd_tunnel");
			expect(url.searchParams.get("resource_id")).toBeNull();
			// Back to the oldest tunnel's creation, not the log's full reach.
			expect(url.searchParams.get("since")).toBe("2026-11-15T08:39:40Z");
		}
	});

	it("follows the audit cursor and says when the oldest events were left unread", async () => {
		let pages = 0;
		globalThis.fetch = vi.fn(async (input) => {
			const url = new URL(String(input));
			if (url.pathname.endsWith("/cfd_tunnel")) return json({ success: true, result: [{ id: TUNNEL_ID, created_at: CREATED }], result_info: { total_pages: 1 } });
			if (url.searchParams.get("action_type") === "create") return json({ success: true, result: [] });
			pages++;
			// Always another page: the read stops at its page cap.
			return json({ success: true, result: [update("2026-12-01T00:00:00Z", "carol@example.com")], result_info: { cursor: `c${pages}` } });
		}) as typeof fetch;
		const { result } = (await (await call()).json()) as { result: { histories: Record<string, { changes: number; changesTruncated: boolean }> } };
		expect(pages).toBe(5);
		expect(result.histories[TUNNEL_ID].changes).toBe(5);
		expect(result.histories[TUNNEL_ID].changesTruncated).toBe(true);
	});

	it("passes on a tunnel-list refusal and an audit log error", async () => {
		globalThis.fetch = vi.fn(async () => json({ success: false, errors: [{ message: "Authentication error" }] }, 403)) as typeof fetch;
		expect((await call()).status).toBe(403);
		globalThis.fetch = vi.fn(async (input) => {
			if (new URL(String(input)).pathname.endsWith("/cfd_tunnel")) return json({ success: true, result: [{ id: TUNNEL_ID, created_at: CREATED }], result_info: { total_pages: 1 } });
			return json({ success: false, errors: [{ message: "Authentication error" }] }, 403);
		}) as typeof fetch;
		const res = await call();
		expect(res.status).toBe(502);
		expect(((await res.json()) as { errors: { message: string }[] }).errors[0].message).toMatch(/Account Settings: Read/);
	});
});
