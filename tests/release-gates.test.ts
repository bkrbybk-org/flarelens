import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The two gates that run on an operator's machine, as the commands they are: the deploy gate
 * (scripts/deploy-gate.mjs) and the pre-push name scan (scripts/name-scan.mjs), each against a
 * throwaway repository with its own "GitHub".
 */
const ROOT = join(import.meta.dirname, "..");
// Each test starts a dozen git and node processes, which is slow on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

let dir: string;
let work: string;
const env = () => ({
	...process.env,
	PATH: `${join(dir, "bin")}${delimiter}${process.env.PATH}`,
	GIT_CONFIG_GLOBAL: "/dev/null",
	GIT_CONFIG_NOSYSTEM: "1",
	GIT_AUTHOR_NAME: "t",
	GIT_AUTHOR_EMAIL: "t@example.com",
	GIT_COMMITTER_NAME: "t",
	GIT_COMMITTER_EMAIL: "t@example.com",
	SKIP_CI_GATE: "",
	CI_GATE_POLL_MS: "20",
});
const git = (...args: string[]) => execFileSync("git", args, { cwd: work, env: env(), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const commit = (file: string, text: string, message = "change") => {
	writeFileSync(join(work, file), text);
	git("add", "-A");
	git("commit", "-q", "-m", message);
};

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "gates-"));
	work = join(dir, "work");
	mkdirSync(join(dir, "bin"));
	execFileSync("git", ["init", "-q", "--bare", "-b", "main", join(dir, "example", "app.git")]);
	execFileSync("git", ["init", "-q", "-b", "main", work]);
	git("remote", "add", "origin", join(dir, "example", "app.git"));
	cpSync(join(ROOT, "scripts"), join(work, "scripts"), { recursive: true });
	cpSync(join(ROOT, ".githooks"), join(work, ".githooks"), { recursive: true });
	writeFileSync(join(work, ".gitignore"), ".dev.vars\nwrangler.local.jsonc\n");
	commit("wrangler.jsonc", `{ "account_id": "${"1".repeat(32)}" }`, "start");
	git("push", "-q", "origin", "main");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("name scan, before every push", () => {
	beforeEach(() => {
		git("config", "core.hooksPath", ".githooks");
		mkdirSync(join(work, ".git", "info"), { recursive: true });
		writeFileSync(join(work, ".git", "info", "private-names"), "# customers\nAcme Bank\n");
		writeFileSync(join(work, "wrangler.local.jsonc"), `{ "account_id": "${"1".repeat(32)}", "zone": "${"d".repeat(32)}", "pattern": "app.internal.test" }`);
		writeFileSync(join(work, ".dev.vars"), "CF_API_TOKEN=super-secret-token-value\n");
	});
	const push = (ref = "HEAD:refs/heads/feature") => spawnSync("git", ["push", "origin", ref], { cwd: work, env: env(), encoding: "utf8" });
	const published = () => execFileSync("git", ["-C", join(dir, "example", "app.git"), "branch"], { encoding: "utf8" });

	it("lets an ordinary push through", () => {
		commit("a.txt", `placeholder ${"1".repeat(32)}`);
		expect(push().status).toBe(0);
		expect(published()).toContain("feature");
	});

	it.each([
		["a listed name, whatever its case", "for ACME bank", '"Acme Bank"'],
		["a real id", `zone ${"d".repeat(32)}`, "an id or hostname from wrangler.local.jsonc"],
		["the real hostname", "https://app.internal.test/x", "an id or hostname from wrangler.local.jsonc"],
		["a secret, without printing it", "Bearer super-secret-token-value", "the value of CF_API_TOKEN from .dev.vars"],
	])("stops %s", (_, text, label) => {
		commit("notes.txt", text);
		const result = push();
		expect(result.status).not.toBe(0);
		expect(result.stderr).toContain(`notes.txt: ${label}`);
		expect(result.stderr).not.toContain("super-secret");
		expect(published()).not.toContain("feature");
	});

	it("looks at every commit, its message, its file names and the branch name", () => {
		commit("a.txt", "Acme Bank");
		commit("a.txt", "removed again");
		expect(push().stderr).toContain("a.txt");
		git("reset", "-q", "--hard", "origin/main");
		commit("b.txt", "fine", "- fix for Acme Bank");
		expect(push().stderr).toContain("message");
		git("reset", "-q", "--hard", "origin/main");
		commit("acme bank.txt", "fine");
		expect(push().stderr).toContain("file name");
		git("reset", "-q", "--hard", "origin/main");
		writeFileSync(join(work, ".git", "info", "private-names"), "acme\n");
		expect(push("HEAD:refs/heads/acme-fix").stderr).toContain("branch name");
	});

	it("does not stop a push for what is already public", () => {
		commit("a.txt", "Acme Bank\n");
		git("push", "-q", "--no-verify", "origin", "main");
		commit("a.txt", "Acme Bank\nanother line\n");
		expect(push().status).toBe(0);
	});

	it("stops when there is no list, rather than passing unchecked", () => {
		rmSync(join(work, ".git", "info", "private-names"));
		commit("a.txt", "fine");
		expect(push().stderr).toContain("no list to check against");
	});
});

describe("deploy gate", () => {
	type Run = { id: number; name: string; status: string; conclusion: string | null; html_url: string };
	const job = (name: string, conclusion: string | null = "success", id = 1): Run => ({ id, name, status: conclusion ? "completed" : "in_progress", conclusion, html_url: `https://example.com/${name}` });
	const GREEN = [job("check"), job("browser"), job("audit")];
	/** Stands in for `gh`: each call answers with the next list, and the last one repeats. */
	const github = (...answers: Run[][]) => {
		answers.forEach((check_runs, i) => writeFileSync(join(dir, `answer-${i}`), JSON.stringify({ check_runs })));
		writeFileSync(join(dir, "calls"), "");
		writeFileSync(
			join(dir, "bin", "gh"),
			`#!/bin/sh\nn=$(wc -c < "${dir}/calls" | tr -d ' ')\nprintf x >> "${dir}/calls"\n[ "$n" -gt ${answers.length - 1} ] && n=${answers.length - 1}\ncat "${dir}/answer-$n"\n`,
		);
		chmodSync(join(dir, "bin", "gh"), 0o755);
	};
	const gate = (extra: Record<string, string> = {}) => spawnSync(process.execPath, ["scripts/deploy-gate.mjs"], { cwd: work, env: { ...env(), ...extra }, encoding: "utf8" });

	it("allows a commit that passed every job, and waits for one still running", () => {
		github([job("check"), job("browser", null), job("audit")], GREEN);
		const result = gate();
		expect(result.stderr).toBe("");
		expect(result.stdout).toContain("waiting for browser");
		expect(result.status).toBe(0);
	});

	it.each([
		["a failed job", [job("check"), job("browser", "failure"), job("audit")], "CI failed"],
		["a cancelled job", [job("check", "cancelled"), job("browser"), job("audit")], "CI failed"],
		["a job that never ran", [job("check"), job("audit")], "never started browser"],
		["a job that was only skipped", [job("check"), job("browser", "skipped"), job("audit")], "never started browser"],
	])("refuses %s", (_, runs, why) => {
		github(runs);
		const result = gate();
		expect(result.status).toBe(1);
		expect(result.stderr).toContain(why);
	});

	it("goes by the newest run of a job", () => {
		github([...GREEN, job("check", "failure", 0)]);
		expect(gate().status).toBe(0);
		github([...GREEN, job("check", "failure", 2)]);
		expect(gate().status).toBe(1);
	});

	it("refuses uncommitted changes, and a commit behind main", () => {
		github(GREEN);
		writeFileSync(join(work, "new.txt"), "x");
		expect(gate().stderr).toContain("uncommitted");
		rmSync(join(work, "new.txt"));
		const old = git("rev-parse", "HEAD").trim();
		commit("b.txt", "newer");
		git("push", "-q", "origin", "main");
		git("checkout", "-q", old);
		expect(gate().stderr).toContain("roll production back");
	});

	it("can be skipped on purpose, and says so", () => {
		const result = gate({ SKIP_CI_GATE: "1" });
		expect(result.status).toBe(0);
		expect(result.stderr).toContain("SKIPPED");
	});

	it("waits for jobs the workflows really have, and is what deploy:live runs first", () => {
		const workflows = ["ci.yml", "security.yml"].map((f) => readFileSync(join(ROOT, ".github", "workflows", f), "utf8")).join("\n");
		const required = /REQUIRED = \[(.+?)\]/.exec(readFileSync(join(ROOT, "scripts", "deploy-gate.mjs"), "utf8"))![1].match(/\w+/g)!;
		for (const name of required) expect(workflows).toMatch(new RegExp(`^  ${name}:$`, "m"));
		const { scripts } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> };
		expect(scripts["deploy:live"]).toMatch(/^node scripts\/deploy-gate\.mjs && /);
	});
});
