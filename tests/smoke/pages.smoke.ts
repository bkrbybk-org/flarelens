import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROUTES, type Route } from "../../web/src/hooks/useRoute";
import { ZONE } from "./fake-cloudflare";
import { startServer, type SmokeServer } from "./server";

/**
 * Every page, in a real browser, served by the real Worker with its real security headers.
 *
 * What only this can see: a page that crashes on the data the Worker really sends it, an API
 * response a page cannot read, and anything the Content-Security-Policy blocks. Page behaviour
 * belongs in tests/components, which is faster and says more when it fails.
 */
interface Visit {
	/** Added to the hash, for a page that waits for a choice. */
	query?: string;
	/** Something to do before looking, for a page that waits for a click. */
	act?: (page: Page) => Promise<void>;
	/** Text only the fake account's data can put there: an empty or failed page does not have it. */
	shows: string;
}

// A Record, so adding a route without saying what proves it works fails the type check.
const PAGES: Record<Route, Visit> = {
	access: { shows: "Shop admin" },
	groups: { shows: "Staff only" },
	"access-tester": { act: async (page) => void (await page.getByLabel("Application").selectOption({ label: "Wiki — wiki.example.com" })), shows: "Staff only" },
	"access-usage": { shows: "Okta" },
	tunnels: { shows: "http://10.0.0.5:8080" },
	gateway: { shows: "example.net" },
	"gateway-policies": { shows: "Block malware" },
	// The rulesets table: counts from GraphQL joined to rules from the REST API.
	waf: { shows: "1 rule triggered" },
	"ai-security": { shows: "Violent crimes" },
	request: { query: "ray=9a00000000000000", shows: "Block bad logins" },
	pqc: { shows: "www.example.com" },
	"zone-health": { shows: "Dangling external CNAME" },
	dns: { shows: "old.example.com" },
	bots: { shows: "Limit logins" },
	shields: { shows: "cdn.example.net" },
	cache: { query: `zone=${ZONE}`, shows: "Cache assets" },
	workers: { shows: "checkout-worker" },
	"workers-ai": { shows: "example-model" },
	"ai-gateway": { shows: "lab-gateway" },
	// The Workers request total, summed over the window.
	cost: { shows: "18.6K" },
	findings: { shows: "allows everyone" },
	// Writes to the browser's real IndexedDB, then reads it back to compare.
	changes: { act: (page) => page.getByRole("button", { name: "Take snapshot" }).click(), shows: "2 applications" },
	audit: { shows: "Update Access policy" },
};

let server: SmokeServer;
let browser: Browser;

beforeAll(async () => {
	server = await startServer();
	browser = await chromium.launch();
});
afterAll(async () => {
	await browser?.close();
	await server?.close();
});

/** Open a page in its own browser profile and collect everything that went wrong on it. */
async function visit(path: string, check: (page: Page) => Promise<void>): Promise<string[]> {
	const context = await browser.newContext();
	const problems: string[] = [];
	try {
		const page = await context.newPage();
		// Includes what the Content-Security-Policy refused, which the browser reports as an error.
		page.on("console", (message) => {
			if (message.type() === "error") problems.push(`console: ${message.text()}`);
		});
		page.on("pageerror", (error) => problems.push(`uncaught: ${error.message}`));
		page.on("response", (response) => {
			if (response.status() >= 400) problems.push(`HTTP ${response.status()} ${new URL(response.url()).pathname}`);
		});
		await page.goto(server.url + path);
		try {
			await check(page);
			await page.waitForLoadState("networkidle");
		} catch (error) {
			problems.push(`${(error as Error).message.split("\n")[0]} The page says: ${(await page.locator("body").innerText()).replace(/\s+/g, " ").slice(-600)}`);
		}
	} finally {
		await context.close();
	}
	return problems;
}

describe.concurrent("every page opens and shows its data", () => {
	it.each(ROUTES)("%s", async (route) => {
		const { query, act, shows } = PAGES[route];
		const problems = await visit(`/#/${route}${query ? `?${query}` : ""}`, async (page) => {
			await act?.(page);
			await page.getByText(shows).filter({ visible: true }).first().waitFor({ timeout: 15_000 });
		});
		expect(problems).toEqual([]);
	});

	it("/docs", async () => {
		const problems = await visit("/docs", (page) => page.getByText("/api/policy-config").first().waitFor({ timeout: 15_000 }));
		expect(problems).toEqual([]);
	});
});

// Runs after the concurrent block. Without it, a page that shows its data but lost a panel to a
// request the fake cannot answer would still pass.
it("asked the fake Cloudflare for nothing it does not have", () => {
	expect([...new Set(server.unanswered)]).toEqual([]);
});
