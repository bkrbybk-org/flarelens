import { createServer, type Server } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { extname, join, normalize } from "node:path";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import app from "../../src/index";
import { ctx } from "../helpers/execution-context";
import { answerRest, ZONE } from "./fake-cloudflare";
import { answerGraphql } from "./fake-graphql";

/**
 * The real Worker and the built SPA on a local port, as deployed: server mode behind Cloudflare
 * Access. Only what is outside the Worker is fake: Cloudflare's API, the Access login and the
 * asset store.
 */

const ACCOUNT = "11111111111111111111111111111111";
const TEAM = "team.example.com";
const AUD = "smoke-test-audience";
const DIST = join(import.meta.dirname, "..", "..", "web", "dist");
const MIME: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript",
	".css": "text/css",
	".svg": "image/svg+xml",
	".woff2": "font/woff2",
};

const assets = {
	fetch: async (req: Request) => {
		const path = new URL(req.url).pathname;
		const file = normalize(join(DIST, path === "/" ? "index.html" : path));
		if (!file.startsWith(DIST) || !existsSync(file) || !extname(file)) return new Response("", { status: 404 });
		return new Response(readFileSync(file), { headers: { "Content-Type": MIME[extname(file)] ?? "application/octet-stream" } });
	},
};

export interface SmokeServer {
	url: string;
	/** Requests the fake could not answer. A page asking for something new shows up here. */
	unanswered: string[];
	close(): Promise<void>;
}

export async function startServer(): Promise<SmokeServer> {
	if (!existsSync(join(DIST, "index.html"))) throw new Error("web/dist is missing: run `npm run build` first");
	const unanswered: string[] = [];
	const { publicKey, privateKey } = await generateKeyPair("RS256");
	const jwk = { ...(await exportJWK(publicKey)), kid: "smoke", alg: "RS256" };
	const jwt = await new SignJWT({ email: "operator@example.com" })
		.setProtectedHeader({ alg: "RS256", kid: "smoke" })
		.setIssuer(`https://${TEAM}`)
		.setAudience(AUD)
		.setExpirationTime("1h")
		.sign(privateKey);

	const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
	(globalThis as { caches?: unknown }).caches = { default: { match: async () => undefined, put: async () => {} } };
	const realFetch = globalThis.fetch;
	globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = new URL(input instanceof Request ? input.url : String(input));
		if (url.host === TEAM) return json({ keys: [jwk] });
		try {
			if (url.pathname.endsWith("/graphql")) {
				const { query, variables } = JSON.parse(String(init?.body)) as { query: string; variables?: Record<string, unknown> };
				return json({ data: answerGraphql(query, variables) });
			}
			const answer = answerRest(url);
			if (answer) return json(answer.body, answer.status);
			unanswered.push(`${init?.method ?? "GET"} ${url.host}${url.pathname}`);
		} catch (err) {
			unanswered.push(err instanceof Error ? err.message : String(err));
		}
		return json({ success: false, errors: [{ message: "not in the fake Cloudflare" }] }, 404);
	}) as typeof fetch;

	const env = {
		ASSETS: assets as unknown as Fetcher,
		CF_API_TOKEN: "fake-token",
		CF_ACCESS_TEAM_DOMAIN: TEAM,
		CF_ACCESS_AUD: AUD,
		ALLOWED_ACCOUNT_IDS: ACCOUNT,
		ALLOWED_ZONE_IDS: ZONE,
		AI_REQUIRES_BYOT: "0",
		CF_VERSION_METADATA: { id: "50000000-0000-0000-0000-000000000000", tag: "", timestamp: "2026-01-01T00:00:00Z" },
	};
	const server: Server = createServer(async (req, res) => {
		const chunks: Buffer[] = [];
		for await (const chunk of req) chunks.push(chunk as Buffer);
		const headers = new Headers();
		for (const [key, value] of Object.entries(req.headers)) if (typeof value === "string") headers.set(key, value);
		// What Access adds once the operator has signed in.
		headers.set("Cf-Access-Jwt-Assertion", jwt);
		const response = await app.fetch(
			new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined }),
			env,
			ctx(),
		);
		res.writeHead(response.status, Object.fromEntries(response.headers));
		res.end(Buffer.from(await response.arrayBuffer()));
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return {
		url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
		unanswered,
		close: () => {
			globalThis.fetch = realFetch;
			server.closeAllConnections();
			return new Promise((resolve) => server.close(() => resolve()));
		},
	};
}
