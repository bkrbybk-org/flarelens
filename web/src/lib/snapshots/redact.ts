/**
 * Keeps secrets out of policy snapshots. Single source: the Worker runs it over rulesets and
 * Gateway rules before they are sent, the browser over the Access half before it is stored.
 */
const SECRET_KEY = /secret|password|passwd|private_key|api_?key|access_token|auth_token|credential/i;

async function fingerprint(value: unknown): Promise<string> {
	const text = typeof value === "string" ? value : JSON.stringify(value);
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
	// 32 bits: enough to see a change, too few to confirm a guess at the value.
	return `hidden:${[...digest.slice(0, 4)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** `value` with header values and anything named like a secret replaced by a fingerprint. */
export async function redactSecrets(value: unknown, key = ""): Promise<unknown> {
	if (value === null || value === undefined || typeof value === "boolean") return value;
	if (SECRET_KEY.test(key)) return fingerprint(value);
	if (Array.isArray(value)) return Promise.all(value.map((v) => redactSecrets(v, key)));
	if (typeof value !== "object") return value;
	const entries = Object.entries(value as Record<string, unknown>);
	// Ruleset rules: `headers: { name: { operation, value | expression } }`.
	// Gateway: `add_headers: { name: [value] }`.
	if (key === "headers" || key === "add_headers") {
		return Object.fromEntries(
			await Promise.all(
				entries.map(async ([name, header]): Promise<[string, unknown]> => {
					if (!header || typeof header !== "object" || Array.isArray(header)) return [name, await fingerprint(header)];
					const parts = await Promise.all(
						Object.entries(header).map(async ([k, v]): Promise<[string, unknown]> => [k, k === "operation" ? v : await fingerprint(v)]),
					);
					return [name, Object.fromEntries(parts)];
				}),
			),
		);
	}
	return Object.fromEntries(await Promise.all(entries.map(async ([k, v]): Promise<[string, unknown]> => [k, await redactSecrets(v, k)])));
}
