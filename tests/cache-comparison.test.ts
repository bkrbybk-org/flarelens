import { afterEach, describe, expect, it, vi } from "vitest";
import { assembleAnalytics, computeInsights, type RuleShell } from "../src/lib/cache-analysis";

/** The whole-zone comparison on Cache Rules, and the request counts it depends on. */
const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const CREDS = { token: "t", zoneId: "4".repeat(32) };
const RULE: RuleShell = { id: "r1", description: "assets", expression: 'starts_with(http.request.uri.path, "/a/")', enabled: true, action: "set_cache_settings", settings: { cache: true } };
interface Asked {
	query: string;
	variables: { since: string; until: string };
}
type Group = { count: number; avg?: { sampleInterval: number }; dimensions: Record<string, string> };

/** Answers each query by what it groups by; `null` is a refusal. Returns what was asked. */
function cloudflare(answers: { now: Group[] | null; before: Group[] | null; paths?: Group[] | null }) {
	const asked: Asked[] = [];
	globalThis.fetch = vi.fn(async (_url, init) => {
		const request = JSON.parse(String((init as RequestInit).body)) as Asked;
		asked.push(request);
		const totals = /dimensions \{ cacheStatus \}/.test(request.query);
		const recent = Date.now() - Date.parse(request.variables.until) < 60_000;
		const groups = totals ? (recent ? answers.now : answers.before) : /clientRequestPath/.test(request.query) ? (answers.paths === undefined ? [] : answers.paths) : [];
		return new Response(JSON.stringify(groups ? { data: { viewer: { zones: [{ httpRequestsAdaptiveGroups: groups }] } } } : { data: null, errors: [{ message: "cannot request data older than 8d" }] }), {
			headers: { "Content-Type": "application/json" },
		});
	}) as typeof fetch;
	return asked;
}
const by = (cacheStatus: string, count: number, extra: Record<string, string> = {}): Group => ({ count, avg: { sampleInterval: 10 }, dimensions: { cacheStatus, ...extra } });

describe("cache comparison", () => {
	it("compares the window with the equally long one that ends where it starts", async () => {
		const asked = cloudflare({ now: [by("hit", 80), by("miss", 20)], before: [by("hit", 30), by("dynamic", 20)] });
		const { comparison } = await assembleAnalytics([RULE], CREDS, 168);
		expect(comparison).toMatchObject({ current: { hits: 80, misses: 20, bypass: 0, hitRatio: 80 }, previous: { hits: 30, misses: 0, bypass: 20, hitRatio: 60 } });
		expect(comparison!.previousWindow.until).toBe(comparison!.window.since);
		const hours = ({ since, until }: { since: string; until: string }) => (Date.parse(until) - Date.parse(since)) / 3_600_000;
		expect([hours(comparison!.window), hours(comparison!.previousWindow)]).toEqual([168, 168]);
		// A request on the boundary belongs to one window, so the end is exclusive.
		for (const { query } of asked.filter((a) => /dimensions \{ cacheStatus \}/.test(a.query))) expect(query).toContain("datetime_lt: $until");
	});

	it("takes Cloudflare's counts as they come, already scaled up from the sample", async () => {
		// Multiplying by sampleInterval again showed 4.1M requests for a zone that had 357K.
		cloudflare({ now: [by("hit", 100)], before: [], paths: [by("hit", 40, { clientRequestPath: "/a/x", clientRequestHTTPHost: "example.com" })] });
		const { rules, zoneTotals, comparison } = await assembleAnalytics([RULE], CREDS, 720);
		expect(rules[0].analytics.hits).toBe(40);
		expect(comparison!.current.hits).toBe(100);
		expect(zoneTotals).toEqual({ requests: 100, sampledRequests: 40, coveragePct: 40 });
	});

	it("keeps an unreadable earlier window apart from a quiet one", async () => {
		cloudflare({ now: [by("hit", 5)], before: null });
		const refused = (await assembleAnalytics([RULE], CREDS, 720)).comparison!;
		expect(refused.previous).toBeNull();
		expect(refused.previousReason).toContain("retention");
		cloudflare({ now: [by("hit", 5)], before: [] });
		const quiet = (await assembleAnalytics([RULE], CREDS, 720)).comparison!;
		expect(quiet.previous).toMatchObject({ hits: 0, misses: 0, bypass: 0 });
	});

	it("has no comparison without this window, or beside simulated figures", async () => {
		cloudflare({ now: null, before: [by("hit", 5)] });
		expect((await assembleAnalytics([RULE], CREDS, 24)).comparison).toBeNull();
		cloudflare({ now: [by("hit", 5)], before: [], paths: null });
		expect(await assembleAnalytics([RULE], CREDS, 24)).toMatchObject({ analyticsSource: "mock", comparison: null });
	});

	it("compares a zone that has no cache rules", async () => {
		cloudflare({ now: [by("dynamic", 9)], before: [by("dynamic", 3)] });
		expect((await assembleAnalytics([], CREDS, 24)).comparison).toMatchObject({ current: { bypass: 9 }, previous: { bypass: 3 } });
	});

	it("grades the whole zone, not only the busiest paths", () => {
		const analytics = { statuses: {}, hits: 95, misses: 5, bypass: 0, hitRatio: 95 };
		const zone = { statuses: {}, hits: 50, misses: 50, bypass: 0, hitRatio: 50 };
		const rule = { ...RULE, attribution: "measured" as const, analytics };
		expect(computeInsights([rule], "path-graphql", null).health?.grade).toBe("A");
		expect(computeInsights([rule], "path-graphql", null, zone).health).toEqual({ ratio: 50, grade: "D" });
	});
});
