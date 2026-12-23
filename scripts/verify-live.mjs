// Checks the deployed site after `npm run deploy:live`: that it serves the build in web/dist, then
// the live E2E suite. Local only. It reads real account data, and this repository's CI logs are
// public.
//
//   npm run verify:live                 the bundle, then every read route
//   npm run verify:live -- 1a2b3c4d     also wait for that Worker version
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const fail = (why) => {
	console.error(`verify-live: ${why}`);
	process.exit(1);
};
for (const file of [".dev.vars", "wrangler.local.jsonc", "web/dist/index.html"]) if (!existsSync(join(ROOT, file))) fail(`${file} is missing`);

const vars = Object.fromEntries([...readFileSync(join(ROOT, ".dev.vars"), "utf8").matchAll(/^\s*(\w+)\s*=\s*["']?([^"'\n]*)/gm)].map((m) => [m[1], m[2].trim()]));
const config = readFileSync(join(ROOT, "wrangler.local.jsonc"), "utf8").replace(/^\s*\/\/.*$/gm, "");
const url = `https://${config.match(/"pattern":\s*"([^"]+)"/)?.[1]}`;
const account = config.match(/"ALLOWED_ACCOUNT_IDS":\s*"([0-9a-f]{32})/i)?.[1];
if (!vars.CF_ACCESS_CLIENT_ID || !vars.CF_ACCESS_CLIENT_SECRET || !account) fail("needs the Access service token in .dev.vars and ALLOWED_ACCOUNT_IDS in wrangler.local.jsonc");

const headers = { "CF-Access-Client-Id": vars.CF_ACCESS_CLIENT_ID, "CF-Access-Client-Secret": vars.CF_ACCESS_CLIENT_SECRET };
const get = (path) => fetch(url + path, { headers, redirect: "manual", signal: AbortSignal.timeout(30_000) });
const bundleOf = (html) => html.match(/\/assets\/index-[^"]+\.js/)?.[0];
const wanted = process.argv[2];
const bundle = bundleOf(readFileSync(join(ROOT, "web/dist/index.html"), "utf8"));

// The old version keeps answering some requests for a short while after a deploy.
let version = "";
let served = "";
for (let attempt = 0; attempt < 12; attempt++) {
	if (attempt) await new Promise((resolve) => setTimeout(resolve, 5_000));
	version = (await (await get("/api/config")).json()).result?.version?.id ?? "";
	served = bundleOf(await (await get("/")).text()) ?? "";
	if (served === bundle && (!wanted || version.startsWith(wanted))) break;
}
if (wanted && !version.startsWith(wanted)) fail(`version ${version.slice(0, 8)} is live, not ${wanted}`);
if (served !== bundle) fail(`the site serves ${served || "no bundle"}, but web/dist has ${bundle}`);
if (!Buffer.from(await (await get(bundle)).arrayBuffer()).equals(readFileSync(join(ROOT, "web/dist", bundle)))) fail(`${bundle} differs from the local build`);
console.log(`verify-live: version ${version.slice(0, 8)} is live and serves the local build`);

const { status } = spawnSync(process.execPath, [join(ROOT, "node_modules/vitest/vitest.mjs"), "run", "--project", "node", "tests/e2e-live.test.ts", "--maxConcurrency=4"], {
	cwd: ROOT,
	stdio: "inherit",
	env: {
		...process.env,
		// Trust the system's certificates: a network that inspects TLS signs with its own.
		NODE_OPTIONS: "--use-system-ca",
		FLARELENS_E2E: "1",
		FLARELENS_E2E_URL: url,
		FLARELENS_E2E_ACCOUNT: account,
		CF_ACCESS_CLIENT_ID: vars.CF_ACCESS_CLIENT_ID,
		CF_ACCESS_CLIENT_SECRET: vars.CF_ACCESS_CLIENT_SECRET,
	},
});
process.exit(status ?? 1);
