import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { CachePage } from "../../web/src/features/cache/CachePage";
import type { CacheAnalysis, CacheComparison, RuleAnalytics } from "../../web/src/features/cache/types";
import type { Session } from "../../web/src/hooks/useSession";
import type { TimeRange } from "../../web/src/hooks/useTimeRange";
import type * as ApiClientModule from "../../web/src/api/client";

vi.mock("../../web/src/api/client", async (importOriginal) => {
	const actual = await importOriginal<typeof ApiClientModule>();
	return { ...actual, fetchCacheAnalysis: vi.fn() };
});
import { fetchCacheAnalysis } from "../../web/src/api/client";

const session: Session = { token: "", accountId: "a", accountName: "Acme", mode: "server" };
const timeRange = { minutes: 7 * 24 * 60 } as TimeRange;
const totals = (hit: number, miss: number, dynamic: number): RuleAnalytics => {
	const total = hit + miss + dynamic;
	return { statuses: { hit, miss, dynamic }, hits: hit, misses: miss, bypass: dynamic, hitRatio: total ? Math.round((hit / total) * 1000) / 10 : 0 };
};
const comparison: CacheComparison = {
	current: totals(600, 300, 100),
	previous: totals(400, 50, 50),
	window: { since: "2026-12-08T00:00:00Z", until: "2026-12-15T00:00:00Z" },
	previousWindow: { since: "2026-12-01T00:00:00Z", until: "2026-12-08T00:00:00Z" },
};

async function show(over: Partial<CacheAnalysis>) {
	vi.mocked(fetchCacheAnalysis).mockResolvedValue({
		zoneName: "example.com", zoneId: "z", rangeHours: 168, insights: [], health: null,
		versioning: { enabled: false, environments: [], versionZones: [] },
		analyticsSource: "path-graphql", rules: [], unattributed: null, timeseries: null, zoneTotals: null, comparison, hosts: [],
		...over,
	} satisfies CacheAnalysis);
	render(<CachePage session={session} zoneId="z" timeRange={timeRange} onAuthError={() => {}} />);
	await screen.findByText("example.com");
}
const card = (label: string) => screen.getByText(label, { selector: "div" }).closest(".rounded-xl") as HTMLElement;
const row = (name: string) => within(screen.getByRole("rowheader", { name }).closest("tr")!).getAllByRole("cell").map((c) => c.textContent);

describe("CachePage comparison", () => {
	it("puts the change under the headline figures, in points for the ratio", async () => {
		await show({});
		expect(card("Overall hit ratio")).toHaveTextContent("60.0%▼ 20.0 pts vs previous 7 days");
		expect(card("Requests")).toHaveTextContent("1,000▲ 2.0× vs previous 7 days");
	});

	it("shows which cache status moved, with its share of each window", async () => {
		await show({});
		expect(row("All")).toEqual(["1,000", "100.0%", "500", "100.0%", "▲ 2.0×"]);
		expect(row("Fetched from origin")).toEqual(["300", "30.0%", "50", "10.0%", "▲ 6.0×"]);
		expect(row("Hit")).toEqual(["600", "60.0%", "400", "80.0%", "▲ 50%"]);
		expect(screen.queryByRole("rowheader", { name: "Expired" })).not.toBeInTheDocument();
	});

	it("says why the earlier window is missing instead of showing zeros", async () => {
		await show({ comparison: { ...comparison, previous: null, previousReason: "requested window exceeds this plan's analytics retention" } });
		expect(screen.getByText(/earlier window could not be read: requested window exceeds/)).toBeInTheDocument();
		expect(row("All")).toEqual(["1,000", "100.0%", "—", "—", "—"]);
		expect(card("Overall hit ratio")).toHaveTextContent("no earlier data to compare");
	});

	it("gives no percentage against an earlier window with no traffic", async () => {
		await show({ comparison: { ...comparison, previous: totals(0, 0, 0) } });
		expect(row("All")).toEqual(["1,000", "100.0%", "0", "—", "new"]);
		expect(card("Requests")).toHaveTextContent("no earlier data to compare");
	});

	it("shows no comparison beside simulated figures", async () => {
		await show({ analyticsSource: "mock", analyticsReason: "no access", comparison: null });
		expect(screen.queryByText(/Compared with/)).not.toBeInTheDocument();
	});
});
