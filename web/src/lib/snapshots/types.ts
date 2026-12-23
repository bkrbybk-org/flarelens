import type { CfApp, CfGroup, CfIdp, CfList, CfPolicy } from "../../types";

/** Mirrors src/lib/policy-config.ts. */
export interface ConfigRuleset {
	id: string;
	name: string;
	phase: string;
	kind: string;
	rules: Record<string, unknown>[];
	error?: string;
}

export interface ConfigScope {
	id: string;
	name: string;
	rulesets: ConfigRuleset[];
	error?: string;
}

export interface ConfigList {
	id: string;
	name: string;
	type: string;
	description: string;
	count: number;
	updatedAt: string;
}

export interface PolicyConfig {
	scopes: ConfigScope[];
	zonesError?: string;
	gateway: { rules: Record<string, unknown>[]; error?: string };
	lists: { items: ConfigList[]; error?: string };
}

/** The part of /api/data a snapshot keeps. */
export interface AccessConfig {
	apps: CfApp[];
	idps: CfIdp[];
	groups: CfGroup[];
	groups_error: boolean;
	reusable_policies: CfPolicy[];
	reusable_policies_error: boolean;
	/** Lists an Access policy refers to, with their entries. */
	lists: CfList[];
}

/** One reading of the account's policies. A half that could not be read says why. */
export interface SnapshotConfig {
	access: AccessConfig | null;
	accessError?: string;
	rules: PolicyConfig | null;
	rulesError?: string;
}

export interface Snapshot {
	id: string;
	/** Shape of `config`, so a later version can tell old records apart. */
	schema: 1;
	accountId: string;
	accountName: string;
	/** ISO instant the configuration was read. */
	takenAt: string;
	note: string;
	config: SnapshotConfig;
}
