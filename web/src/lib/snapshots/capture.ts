import { fetchPolicyConfig, fetchZeroTrustData, isSessionError } from "../../api/client";
import { redactSecrets } from "./redact";
import type { AccessConfig, PolicyConfig, SnapshotConfig } from "./types";

const reason = (err: unknown) => (err instanceof Error ? err.message : "The request failed");

/**
 * Reads the account's policies as they are now. One half failing leaves the other usable, with
 * the reason kept so the comparison skips that half; both failing, or a dead session, throws.
 */
export async function captureConfig(token: string, accountId: string): Promise<SnapshotConfig> {
	const [access, rules] = await Promise.allSettled([fetchZeroTrustData(token, accountId), fetchPolicyConfig<PolicyConfig>(token, accountId)]);
	for (const part of [access, rules]) {
		if (part.status === "rejected" && isSessionError(part.reason)) throw part.reason;
	}
	if (access.status === "rejected" && rules.status === "rejected") throw access.reason;

	const config: SnapshotConfig = { access: null, rules: null };
	if (access.status === "fulfilled") {
		const { apps, idps, groups, groups_error, reusable_policies, reusable_policies_error, lists } = access.value;
		config.access = (await redactSecrets({ apps, idps, groups, groups_error, reusable_policies, reusable_policies_error, lists })) as AccessConfig;
	} else config.accessError = reason(access.reason);
	if (rules.status === "fulfilled") config.rules = rules.value;
	else config.rulesError = reason(rules.reason);
	return config;
}

/** What a snapshot holds, for its row in the list. */
export function describeConfig(config: SnapshotConfig): { apps: number | null; rules: number | null; gateway: number | null; incomplete: boolean } {
	const { access, rules } = config;
	return {
		apps: access ? access.apps.length : null,
		rules: rules ? rules.scopes.reduce((n, s) => n + s.rulesets.reduce((m, r) => m + r.rules.length, 0), 0) : null,
		gateway: rules && !rules.gateway.error ? rules.gateway.rules.length : null,
		incomplete:
			!access ||
			access.groups_error ||
			access.reusable_policies_error ||
			access.apps.some((a) => a.policies_error) ||
			!rules ||
			!!rules.zonesError ||
			!!rules.gateway.error ||
			!!rules.lists.error ||
			rules.scopes.some((s) => s.error || s.rulesets.some((r) => r.error)),
	};
}
