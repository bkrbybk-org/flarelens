import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { redactSecrets } from "../web/src/lib/snapshots/redact";

const ACCOUNT = "11111111111111111111111111111111";
const ENV = { ASSETS: { fetch: async () => new Response("", { status: 404 }) } };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ok = (result: unknown) => json({ success: true, result, result_info: { total_pages: 1 } });
const refuse = () => json({ success: false, errors: [{ message: "request is not authorized" }] }, 403);

afterEach(() => vi.restoreAllMocks());

function upstream(routes: Record<string, () => Response>) {
	const seen: string[] = [];
	globalThis.fetch = vi.fn(async (input) => {
		const path = new URL(String(input)).pathname.replace("/client/v4", "");
		seen.push(path);
		return (routes[path] ?? (() => ok([])))();
	}) as typeof fetch;
	return seen;
}
const call = async () => {
	const res = await app.request(`/api/policy-config?account_id=${ACCOUNT}`, { headers: { Authorization: "Bearer t" } }, ENV);
	expect(res.status).toBe(200);
	const text = await res.text();
	return { text, result: JSON.parse(text).result };
};

describe("GET /api/policy-config", () => {
	it("returns whole rules, and names a ruleset it could not read instead of dropping it", async () => {
		const seen = upstream({
			"/zones": () => ok([{ id: "z1", name: "example.com" }]),
			[`/accounts/${ACCOUNT}/rulesets`]: () => ok([{ id: "mgd", kind: "managed", phase: "x" }]),
			"/zones/z1/rulesets": () => ok([{ id: "rl", name: "limits", kind: "zone", phase: "http_ratelimit" }, { id: "no", name: "hidden", kind: "zone", phase: "p" }]),
			"/zones/z1/rulesets/rl": () => ok({ id: "rl", rules: [{ id: "r", action: "block", ratelimit: { requests_per_period: 5 } }] }),
			"/zones/z1/rulesets/no": refuse,
		});
		const { result } = await call();
		expect(result.scopes).toEqual([
			{ id: "account", name: "Account", rulesets: [] },
			{
				id: "z1",
				name: "example.com",
				rulesets: [
					{ id: "rl", name: "limits", phase: "http_ratelimit", kind: "zone", rules: [{ id: "r", action: "block", ratelimit: { requests_per_period: 5 } }] },
					{ id: "no", name: "hidden", phase: "p", kind: "zone", rules: [], error: "request is not authorized" },
				],
			},
		]);
		// Cloudflare's own managed rules are not the operator's configuration.
		expect(seen).not.toContain(`/accounts/${ACCOUNT}/rulesets/mgd`);
	});

	it("follows the ruleset cursor 50 at a time, and reports a failed page as unread, not as a short list", async () => {
		let second = () => ok([{ id: "b", kind: "root", phase: "p" }]);
		globalThis.fetch = vi.fn(async (input) => {
			const url = new URL(String(input));
			if (!url.pathname.endsWith("/rulesets")) return url.pathname.includes("/rulesets/") ? ok({ id: "x", rules: [] }) : ok([]);
			// The live endpoint answers 400 above 50.
			expect(Number(url.searchParams.get("per_page"))).toBeLessThanOrEqual(50);
			if (url.searchParams.get("cursor") === "next") return second();
			return json({ success: true, result: [{ id: "a", kind: "root", phase: "p" }], result_info: { cursors: { after: "next" } } });
		}) as typeof fetch;
		expect((await call()).result.scopes[0].rulesets.map((r: { id: string }) => r.id)).toEqual(["a", "b"]);
		second = refuse;
		expect((await call()).result.scopes[0]).toEqual({ id: "account", name: "Account", rulesets: [], error: "request is not authorized" });
	});

	it("reports each failed part beside the parts that worked", async () => {
		upstream({ "/zones": refuse, [`/accounts/${ACCOUNT}/gateway/lists`]: refuse, [`/accounts/${ACCOUNT}/gateway/rules`]: () => ok([{ id: "g" }, { id: "old", deleted_at: "2026-01-01" }]) });
		const { result } = await call();
		expect(result.zonesError).toBe("request is not authorized");
		expect(result.lists).toEqual({ items: [], error: "request is not authorized" });
		expect(result.gateway).toEqual({ rules: [{ id: "g" }] });
	});

	it("never sends a header's value", async () => {
		upstream({
			[`/accounts/${ACCOUNT}/rulesets`]: () => ok([{ id: "t", kind: "root", phase: "http_request_late_transform" }]),
			[`/accounts/${ACCOUNT}/rulesets/t`]: () => ok({ id: "t", rules: [{ id: "r", action: "rewrite", action_parameters: { headers: { "X-Origin-Key": { operation: "set", value: "s3cret-value" } } } }] }),
			[`/accounts/${ACCOUNT}/gateway/rules`]: () => ok([{ id: "g", rule_settings: { add_headers: { "X-Tenant": ["s3cret-value"] } } }]),
		});
		const { text, result } = await call();
		expect(text).not.toContain("s3cret-value");
		expect(result.scopes[0].rulesets[0].rules[0].action_parameters.headers["X-Origin-Key"]).toEqual({ operation: "set", value: expect.stringMatching(/^hidden:[0-9a-f]{8}$/) });
	});
});

describe("redactSecrets", () => {
	it("gives a changed secret a changed fingerprint, and leaves other settings alone", async () => {
		const [a, b, same] = await Promise.all(["one", "two", "one"].map((client_secret) => redactSecrets({ saas_app: { client_secret, url: "https://x" }, allow_credentials: true })));
		expect(a).toEqual(same);
		expect(a).not.toEqual(b);
		expect(a).toMatchObject({ saas_app: { url: "https://x" }, allow_credentials: true });
	});
});
