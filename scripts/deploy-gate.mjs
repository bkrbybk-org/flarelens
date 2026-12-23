// Refuses a production deploy of anything CI has not passed. Runs first in `npm run deploy:live`.
//
// The commit has to be clean, on GitHub, not behind main (deploying an older branch would roll
// production back), and green on every job below. Waits while CI is still running.
//
// SKIP_CI_GATE=1 deploys anyway, for a GitHub outage or an urgent rollback.
import { execFileSync } from "node:child_process";

const REQUIRED = ["check", "browser", "audit"];
const WAIT_MS = 10 * 60_000;
const POLL_MS = Number(process.env.CI_GATE_POLL_MS || 10_000);
/** How long a pushed commit may have no runs before that counts as an answer. */
const START_MS = POLL_MS * 9;

const run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const refuse = (why) => {
	console.error(`deploy-gate: not deploying. ${why}`);
	process.exit(1);
};

if (process.env.SKIP_CI_GATE === "1") {
	console.warn("deploy-gate: SKIPPED by SKIP_CI_GATE=1. This commit may not have passed CI.");
	process.exit(0);
}

if (run("git", ["status", "--porcelain"])) refuse("There are uncommitted changes, which CI has not seen.");
run("git", ["fetch", "--quiet", "origin", "main"]);
try {
	run("git", ["merge-base", "--is-ancestor", "FETCH_HEAD", "HEAD"]);
} catch {
	refuse("This commit does not contain the latest main, so deploying it would roll production back. Rebase first.");
}

const sha = run("git", ["rev-parse", "HEAD"]);
const repo = run("git", ["remote", "get-url", "origin"]).replace(/\.git$/, "").match(/[^/:]+\/[^/:]+$/)?.[0];
const started = Date.now();
let announced = "";

for (;;) {
	let runs;
	try {
		runs = JSON.parse(run("gh", ["api", `repos/${repo}/commits/${sha}/check-runs?per_page=100`])).check_runs;
	} catch (err) {
		refuse(`GitHub has no answer for ${sha.slice(0, 7)}. Is it pushed? ${String(err.stderr || err.message).trim().split("\n")[0]}`);
	}
	// Newest first, so a re-run replaces the failure it was started for. Skipped is not passed.
	const latest = (name) => runs.filter((r) => r.name === name && r.conclusion !== "skipped").sort((a, b) => b.id - a.id)[0];
	const failed = REQUIRED.filter((name) => latest(name)?.status === "completed" && latest(name).conclusion !== "success");
	if (failed.length) refuse(`CI failed on ${sha.slice(0, 7)}: ${failed.map((name) => `${name} (${latest(name).html_url})`).join(", ")}`);
	const waiting = REQUIRED.filter((name) => latest(name)?.status !== "completed");
	if (!waiting.length) break;
	const absent = waiting.filter((name) => !latest(name));
	if (absent.length && Date.now() - started > START_MS) refuse(`CI never started ${absent.join(", ")} for ${sha.slice(0, 7)}.`);
	if (Date.now() - started > WAIT_MS) refuse(`Still waiting for ${waiting.join(", ")} after ${WAIT_MS / 60_000} minutes.`);
	const message = `deploy-gate: waiting for ${waiting.join(", ")} on ${sha.slice(0, 7)}`;
	if (message !== announced) console.log((announced = message));
	await new Promise((resolve) => setTimeout(resolve, POLL_MS));
}
console.log(`deploy-gate: ${sha.slice(0, 7)} passed ${REQUIRED.join(", ")}`);
