// Stops a push that would publish a private name: this repository is public, and CI could only
// find one after it was already out. Run by .githooks/pre-push; `npm run hooks` turns that on.
//
// Looks for:
//   - every line of .git/info/private-names (customer names, people, internal hosts; `#` comments).
//     It lives inside .git so that it can never be committed itself.
//   - the real ids and hostnames in wrangler.local.jsonc, and the values in .dev.vars.
//
// In: the added lines, file names and messages of every commit the remote does not have yet, since
// a name added in one commit and removed in the next is still published.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 30 });
const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const gitDir = resolve(git("rev-parse", "--git-common-dir").trim());
// The ignored config files exist only in the main checkout, not in linked worktrees.
const checkout = dirname(gitDir);
const listFile = join(gitDir, "info", "private-names");

if (!existsSync(listFile)) {
	console.error(`name-scan: push stopped, because there is no list to check against. Create ${listFile} with one private name per line.`);
	process.exit(1);
}

/** @type {{ text: string, label: string }[]} `label` is what gets printed, so secrets are described rather than shown. */
const terms = read(listFile)
	.split("\n")
	.map((line) => line.trim())
	.filter((line) => line && !line.startsWith("#"))
	.map((line) => ({ text: line.toLowerCase(), label: `"${line}"` }));

const published = read(join(checkout, "wrangler.jsonc")).toLowerCase();
const local = read(join(checkout, "wrangler.local.jsonc")).replace(/^\s*\/\/.*$/gm, "");
for (const [value] of local.matchAll(/\b[0-9a-f]{64}\b|\b[0-9a-f]{32}\b|[\w-]+\.cloudflareaccess\.com|(?<="pattern":\s*")[^"]+/gi)) {
	if (!published.includes(value.toLowerCase())) terms.push({ text: value.toLowerCase(), label: "an id or hostname from wrangler.local.jsonc" });
}
for (const [, key, value] of read(join(checkout, ".dev.vars")).matchAll(/^\s*(\w+)\s*=\s*["']?([^"'\n]+)/gm)) {
	if (value.trim().length >= 12) terms.push({ text: value.trim().toLowerCase(), label: `the value of ${key} from .dev.vars` });
}

const found = new Set();
const look = (text, where) => {
	const lower = text.toLowerCase();
	for (const term of terms) if (lower.includes(term.text)) found.add(`${where}: ${term.label}`);
};

const remote = process.argv[2] || "origin";
for (const line of readFileSync(0, "utf8").split("\n").filter(Boolean)) {
	const [, sha, remoteRef] = line.split(" ");
	if (/^0+$/.test(sha)) continue; // deleting a branch publishes nothing
	look(remoteRef, "branch name");
	const range = [sha, "--not", `--remotes=${remote}`];
	for (const entry of git("log", "--format=%h%n%B%x00", ...range).split("\0")) {
		const [commit, ...message] = entry.trim().split("\n");
		look(message.join("\n"), `${commit} message`);
	}
	let commit = "";
	let file = "";
	// --cc adds what a merge commit itself changed; those lines carry one marker per parent.
	for (const row of git("log", "-p", "--cc", "-U0", "--text", "--no-color", "--no-ext-diff", "--no-renames", "--format=commit %h", ...range).split("\n")) {
		if (row.startsWith("commit ")) commit = row.slice(7);
		else if (row.startsWith("+++ ")) look((file = row.slice(4).replace(/^b\//, "")), `${commit} file name`);
		else if (/^ ?\+/.test(row)) look(row, `${commit} ${file}`);
	}
}

if (found.size) {
	console.error(`name-scan: push stopped. These would become public:\n${[...found].map((f) => `  ${f}`).join("\n")}`);
	console.error("Remove them from the commits themselves (amend or rebase); a later commit does not hide them.");
	process.exit(1);
}
console.log(`name-scan: nothing private in what is being pushed (${terms.length} terms)`);
