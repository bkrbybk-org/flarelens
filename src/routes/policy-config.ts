// ---------------------------------------------------------------------------
// Rule configuration for Policy Changes (snapshots and their comparison)

import { assertAllowedScope, resolveAuth } from "../lib/auth";
import { fetchPolicyConfig } from "../lib/policy-config";
import { validHexId } from "../http";
import type { App } from "../env";

export function registerPolicyConfigRoutes(app: App): void {
	/**
	 * The Access half of a snapshot comes from /api/data; this is the rest. Nothing is stored
	 * here, and it is not edge-cached: a snapshot must hold what was live when it was taken. A part
	 * that could not be read carries its own error in a 200, so the comparison can skip that part.
	 */
	app.get("/api/policy-config", async (c) => {
		const auth = await resolveAuth(c.req.raw, c.env);
		if (!auth.ok) {
			return c.json({ success: false, errors: [{ message: auth.message }] }, auth.status);
		}
		const accountId = validHexId(c.req.query("account_id"));
		if (!accountId) {
			return c.json({ success: false, errors: [{ message: "Invalid account_id" }] }, 400);
		}
		const scope = assertAllowedScope(auth.auth, c.env, { accountId });
		if (scope) {
			return c.json({ success: false, errors: [{ message: scope.message }] }, scope.status);
		}
		return c.json({ success: true, result: await fetchPolicyConfig(accountId, auth.auth.token) });
	});
}
