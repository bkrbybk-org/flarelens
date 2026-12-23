/**
 * What changed between two readings of an account's policies.
 *
 * Three rules keep the answer trustworthy:
 *
 * - **Unread is not deleted.** Anything either side could not read is left out of the comparison
 *   and named in `notCompared`.
 * - **One edit, one change.** Applications carry copies of reusable policies, so a reusable
 *   policy's contents are compared once, on the policy; an application reports only attaching or
 *   detaching it. Inserting a rule does not report every rule after it as moved.
 * - **Compared by id, shown by name.** A renamed group is a change to the group, not to every
 *   policy that refers to it.
 */
import { describeRule, type RuleContext } from "../rules";
import type { CfApp, CfGroup, CfPolicy } from "../../types";
import type { ConfigScope, SnapshotConfig } from "./types";

export type ChangeKind = "added" | "removed" | "changed";
export type SectionId = "apps" | "policies" | "groups" | "idps" | "lists" | "rules" | "gateway";

export const SECTIONS: { id: SectionId; label: string }[] = [
	{ id: "apps", label: "Access applications" },
	{ id: "policies", label: "Reusable Access policies" },
	{ id: "groups", label: "Access groups" },
	{ id: "idps", label: "Identity providers" },
	{ id: "rules", label: "WAF and other zone rules" },
	{ id: "gateway", label: "Gateway policies" },
	{ id: "lists", label: "Zero Trust lists" },
];

export interface FieldChange {
	label: string;
	before?: string;
	after?: string;
	/** For a set of values: what joined and what left. */
	added?: string[];
	removed?: string[];
}

export interface ItemChange {
	key: string;
	section: SectionId;
	kind: ChangeKind;
	name: string;
	/** Which zone and phase a rule is in, or a Gateway rule's type. */
	where?: string;
	fields: FieldChange[];
	/** Why this may let more through than before. A prompt to look, not a verdict. */
	loosens: string[];
}

export interface NotCompared {
	what: string;
	reason: string;
	side: "before" | "after" | "both";
}

export interface SnapshotDiff {
	changes: ItemChange[];
	notCompared: NotCompared[];
}

type Obj = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Values

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Absent, null and empty are the same setting; `false` and 0 are settings of their own. */
function isEmpty(v: unknown): boolean {
	if (v === null || v === undefined || v === "") return true;
	if (Array.isArray(v)) return v.length === 0;
	return isObj(v) && Object.values(v).every(isEmpty);
}

/** JSON with sorted keys, so key order never reads as a change. */
export function canonical(v: unknown): string {
	if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
	if (isObj(v)) {
		return `{${Object.keys(v)
			.filter((k) => v[k] !== undefined)
			.sort()
			.map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)
			.join(",")}}`;
	}
	return JSON.stringify(v) ?? "null";
}

function show(v: unknown): string {
	if (typeof v === "string") return v.startsWith("hidden:") ? `hidden value (fingerprint ${v.slice(7)})` : v;
	if (typeof v === "boolean") return v ? "yes" : "no";
	return typeof v === "number" ? String(v) : canonical(v);
}

const label = (path: string[]) => path.map((p) => p.replaceAll("_", " ")).join(" › ");

interface CompareOptions {
	ignore?: Set<string>;
	/** How to show the members of a top-level array, e.g. an identity provider id by its name. */
	render?: Record<string, (v: unknown, side: "before" | "after") => string>;
	/** Whether the order of a list of objects matters, as with managed-rule overrides. */
	ordered?: boolean;
}

function setChange(name: string, a: unknown[], b: unknown[], renderA: (v: unknown) => string, renderB: (v: unknown) => string): FieldChange | null {
	const inA = new Map(a.map((v) => [canonical(v), v]));
	const inB = new Map(b.map((v) => [canonical(v), v]));
	const added = [...inB].filter(([k]) => !inA.has(k)).map(([, v]) => renderB(v));
	const removed = [...inA].filter(([k]) => !inB.has(k)).map(([, v]) => renderA(v));
	return added.length || removed.length ? { label: name, added, removed } : null;
}

export function compareFields(a: Obj, b: Obj, options: CompareOptions = {}, path: string[] = []): FieldChange[] {
	const out: FieldChange[] = [];
	for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
		if (path.length === 0 && options.ignore?.has(key)) continue;
		const [x, y] = [a[key], b[key]];
		if ((isEmpty(x) && isEmpty(y)) || canonical(x) === canonical(y)) continue;
		const at = [...path, key];
		if ((isObj(x) || isEmpty(x)) && (isObj(y) || isEmpty(y))) {
			out.push(...compareFields(isObj(x) ? x : {}, isObj(y) ? y : {}, options, at));
		} else if ((Array.isArray(x) || isEmpty(x)) && (Array.isArray(y) || isEmpty(y))) {
			const [listA, listB] = [Array.isArray(x) ? x : [], Array.isArray(y) ? y : []];
			const render = path.length === 0 ? options.render?.[key] : undefined;
			const change = setChange(label(at), listA, listB, (v) => render?.(v, "before") ?? show(v), (v) => render?.(v, "after") ?? show(v));
			if (change) out.push(change);
			else if (options.ordered && listA.some(isObj)) out.push({ label: `${label(at)} order`, before: listA.map(show).join("\n"), after: listB.map(show).join("\n") });
		} else {
			out.push({ label: label(at), before: isEmpty(x) ? undefined : show(x), after: isEmpty(y) ? undefined : show(y) });
		}
	}
	return out;
}

/**
 * Of the keys in both lists, those that changed place relative to the others: everything outside
 * the longest run that kept its order. Inserting or deleting an entry moves nothing.
 */
export function movedKeys(before: string[], after: string[]): Set<string> {
	const place = new Map(after.map((k, i) => [k, i]));
	const common = before.filter((k) => place.has(k));
	const seq = common.map((k) => place.get(k)!);
	const best = seq.map(() => 1);
	const previous = seq.map(() => -1);
	let end = -1;
	for (let i = 0; i < seq.length; i++) {
		for (let j = 0; j < i; j++) {
			if (seq[j] < seq[i] && best[j] + 1 > best[i]) {
				best[i] = best[j] + 1;
				previous[i] = j;
			}
		}
		if (end < 0 || best[i] > best[end]) end = i;
	}
	const kept = new Set<string>();
	for (let i = end; i >= 0; i = previous[i]) kept.add(common[i]);
	return new Set(common.filter((k) => !kept.has(k)));
}

// ---------------------------------------------------------------------------
// One reading, indexed

interface Side {
	config: SnapshotConfig;
	ctx: RuleContext;
	/** Part key → what it is and why it could not be read. */
	unread: Map<string, { what: string; reason: string }>;
}

function indexSide(config: SnapshotConfig): Side {
	const { access, rules } = config;
	const groups = new Map((access?.groups ?? []).map((g) => [g.id, g.name || g.id]));
	const idps = new Map((access?.idps ?? []).map((i) => [i.id, i.name || i.type || i.id]));
	const lists = new Map((access?.lists ?? []).map((l) => [l.id, l]));
	const unread: Side["unread"] = new Map();
	if (!access) unread.set("access", { what: "Access applications, policies, groups and identity providers", reason: config.accessError ?? "not read" });
	if (access?.groups_error) unread.set("groups", { what: "Access groups", reason: "the token could not read them" });
	if (access?.reusable_policies_error) unread.set("policies", { what: "Reusable Access policies", reason: "the token could not read them" });
	for (const app of access?.apps ?? []) {
		if (app.policies_error) unread.set(`app:${app.id}`, { what: `Policies of ${app.name || app.id}`, reason: "the token could not read them" });
	}
	if (!rules) unread.set("rules", { what: "WAF rules, Gateway policies and lists", reason: config.rulesError ?? "not read" });
	if (rules?.zonesError) unread.set("zones", { what: "Rules of every zone", reason: rules.zonesError });
	if (rules?.gateway.error) unread.set("gateway", { what: "Gateway policies", reason: rules.gateway.error });
	if (rules?.lists.error) unread.set("lists", { what: "Zero Trust lists", reason: rules.lists.error });
	for (const scope of rules?.scopes ?? []) {
		if (scope.error) unread.set(`scope:${scope.id}`, { what: `Rules of ${scope.name}`, reason: scope.error });
		for (const set of scope.rulesets) {
			if (set.error) unread.set(`ruleset:${scope.id}:${set.id}`, { what: `Ruleset "${set.name}" (${scope.name}, ${phaseLabel(set.phase)})`, reason: set.error });
		}
	}
	return {
		config,
		unread,
		ctx: { groupName: (id) => groups.get(id) ?? id, idpName: (id) => idps.get(id) ?? id, list: (id) => lists.get(id) },
	};
}

// ---------------------------------------------------------------------------
// Access policies

const RULE_FIELDS = [
	["include", "include"],
	["require", "require"],
	["exclude", "exclude"],
] as const;

const POLICY_IGNORE = new Set(["id", "uid", "created_at", "updated_at", "precedence", "app_count", "reusable", "include", "require", "exclude"]);

const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function comparePolicy(a: Obj, b: Obj, ctxA: RuleContext, ctxB: RuleContext): FieldChange[] {
	const out = compareFields(a, b, { ignore: POLICY_IGNORE });
	for (const [field, name] of RULE_FIELDS) {
		const change = setChange(name, asList(a[field]), asList(b[field]), (r) => describeRule(r, ctxA), (r) => describeRule(r, ctxB));
		if (change) out.push(change);
	}
	return out;
}

const hasEveryone = (p: Obj | null) => asList(p?.include).some((r) => isObj(r) && "everyone" in r);
const dropped = (a: Obj, b: Obj, field: string) => {
	const kept = new Set(asList(b[field]).map(canonical));
	return asList(a[field]).some((r) => !kept.has(canonical(r)));
};

/** `isGroup`: a group has no decision; it matters through the policies that use it. */
function policyLoosens(a: Obj | null, b: Obj | null, isGroup = false): string[] {
	const out: string[] = [];
	if (!b) {
		if (a?.decision === "deny") out.push("A block policy was removed");
		return out;
	}
	if (b.decision === "bypass" && a?.decision !== "bypass") out.push("Lets matching requests in with no login (Bypass)");
	if (a?.decision === "deny" && b.decision !== "deny") out.push("No longer a block policy");
	if (b.decision !== "deny" && hasEveryone(b) && !hasEveryone(a)) out.push("Now includes everyone");
	if (a) {
		if (b.decision === "deny" && a.decision === "deny") {
			if (dropped(a, b, "include")) out.push("Blocks fewer people than before");
		} else if (b.decision !== "deny" && (isGroup || a.decision !== "deny")) {
			if (dropped(a, b, "require")) out.push("A Require rule was removed");
			if (dropped(a, b, "exclude")) out.push("An Exclude rule was removed");
		}
	}
	return out;
}

const DECISIONS: Record<string, string> = { allow: "Allow", deny: "Block", bypass: "Bypass", non_identity: "Service Auth" };
const policyLabel = (p: CfPolicy) => `${p.name || p.id} (${DECISIONS[p.decision ?? ""] ?? p.decision ?? "no decision"})`;

const APP_IGNORE = ["id", "uid", "aud", "created_at", "updated_at", "policies", "policies_error", "logins_7d"];

function compareApp(a: CfApp | null, b: CfApp | null, before: Side, after: Side, comparePolicies: boolean): { fields: FieldChange[]; loosens: string[] } {
	const ignore = new Set(APP_IGNORE);
	// The API derives it from `destinations`; reporting both would show one edit twice.
	if (!isEmpty(a?.destinations) || !isEmpty(b?.destinations)) ignore.add("self_hosted_domains");
	const fields = compareFields(a ?? {}, b ?? {}, {
		ignore,
		render: { allowed_idps: (id, side) => (side === "before" ? before : after).ctx.idpName(String(id)) },
	});
	const loosens: string[] = [];
	if (!comparePolicies) return { fields, loosens };

	const [inA, inB] = [new Map((a?.policies ?? []).map((p) => [p.id, p])), new Map((b?.policies ?? []).map((p) => [p.id, p]))];
	const added = [...inB.values()].filter((p) => !inA.has(p.id));
	const removed = [...inA.values()].filter((p) => !inB.has(p.id));
	if (added.length || removed.length) fields.push({ label: "policies", added: added.map(policyLabel), removed: removed.map(policyLabel) });
	for (const p of added) loosens.push(...policyLoosens(null, p));
	// The whole application going away exposes nothing through Access by itself.
	if (b) for (const p of removed) loosens.push(...policyLoosens(p, null));
	if (a && b && !b.policies.length && a.policies.length) loosens.push("No policies are left on this application");

	for (const [id, p] of inB) {
		const old = inA.get(id);
		// A reusable policy's own contents are compared once, under Reusable Access policies.
		if (!old || (old.reusable && p.reusable)) continue;
		fields.push(...comparePolicy(old, p, before.ctx, after.ctx).map((f) => ({ ...f, label: `policy "${p.name || p.id}" › ${f.label}` })));
		loosens.push(...policyLoosens(old, p));
	}
	const byPrecedence = (app: CfApp) => [...app.policies].sort((x, y) => Number(x.precedence ?? 0) - Number(y.precedence ?? 0));
	if (a && b) {
		const [orderA, orderB] = [byPrecedence(a), byPrecedence(b)];
		if (movedKeys(orderA.map((p) => p.id), orderB.map((p) => p.id)).size) {
			fields.push({ label: "policy order", before: orderA.map((p) => p.name || p.id).join(" → "), after: orderB.map((p) => p.name || p.id).join(" → ") });
		}
	}
	return { fields, loosens };
}

// ---------------------------------------------------------------------------
// Ruleset and Gateway rules

const PHASES: Record<string, string> = {
	http_request_firewall_custom: "custom rules",
	http_request_firewall_managed: "managed rules",
	http_ratelimit: "rate limiting",
	http_request_cache_settings: "cache rules",
	http_request_transform: "URL rewrites",
	http_request_late_transform: "request header changes",
	http_response_headers_transform: "response header changes",
	http_request_dynamic_redirect: "redirects",
	http_request_redirect: "bulk redirects",
	http_request_origin: "origin rules",
	http_config_settings: "configuration rules",
	http_custom_errors: "custom errors",
	http_response_compression: "compression",
	http_request_sbfm: "bot rules",
	http_response_firewall_custom: "response custom rules",
	http_response_firewall_managed: "response managed rules",
	ddos_l7: "HTTP DDoS",
	ddos_l4: "network DDoS",
};
export const phaseLabel = (phase: string) => PHASES[phase] ?? phase.replaceAll("_", " ");

const GATEWAY_TYPES: Record<string, string> = { dns: "DNS", http: "HTTP", l4: "Network", dns_resolver: "DNS resolver", egress: "Egress" };

const STOPS = new Set(["block", "challenge", "managed_challenge", "js_challenge", "isolate"]);
const WAVES_THROUGH: Record<string, string> = { skip: "Skips other protections for matching requests", allow: "Allows matching requests past later rules", off: "Turns off inspection for matching traffic" };

function ruleLoosens(a: Obj | null, b: Obj | null): string[] {
	const on = (r: Obj | null) => !!r && r.enabled !== false;
	const [was, is] = [on(a) ? String(a!.action) : null, on(b) ? String(b!.action) : null];
	const out: string[] = [];
	const how = b ? "disabled" : "removed";
	if (was && STOPS.has(was)) {
		if (!is) out.push(`A ${was.replaceAll("_", " ")} rule was ${how}`);
		else if (!STOPS.has(is)) out.push(`Action went from ${was.replaceAll("_", " ")} to ${is.replaceAll("_", " ")}`);
	}
	if (was === "execute" && !is) out.push(`A managed or custom ruleset's deployment was ${how}`);
	if (is && is !== was && WAVES_THROUGH[is]) out.push(WAVES_THROUGH[is]);
	return out;
}

const RULE_IGNORE = new Set(["id", "ref", "uid", "version", "last_updated", "created_at", "updated_at", "deleted_at", "precedence", "source_account", "read_only"]);

interface Rule {
	key: string;
	/** Matches a rule whose `ref` was changed but which is still the same rule. */
	id: string;
	/** Rules sharing a sequence are ordered against each other. */
	sequence: string;
	position: number;
	name: string;
	where: string;
	/** Parts that must have been read on the other side for its absence to mean anything. */
	parts: string[];
	raw: Obj;
}

function rulesetRules(side: Side): Rule[] {
	const out: Rule[] = [];
	for (const scope of side.config.rules?.scopes ?? []) {
		for (const set of scope.rulesets) {
			const sequence = `${scope.id}:${set.id}`;
			set.rules.forEach((raw, i) => {
				const id = String(raw.id ?? raw.ref ?? i);
				out.push({
					key: `rule:${sequence}:${String(raw.ref ?? id)}`,
					id: `rule:${sequence}:${id}`,
					sequence,
					position: i + 1,
					name: String(raw.description || "") || `Unnamed ${String(raw.action ?? "").replaceAll("_", " ")} rule`,
					where: [scope.name, phaseLabel(set.phase), ...(set.kind === "custom" ? [set.name] : [])].join(" › "),
					parts: ["rules", ...(scope.id === "account" ? [] : ["zones"]), `scope:${scope.id}`, `ruleset:${sequence}`],
					raw,
				});
			});
		}
	}
	return out;
}

function gatewayRules(side: Side): Rule[] {
	const counts = new Map<string, number>();
	return [...(side.config.rules?.gateway.rules ?? [])]
		.sort((a, b) => Number(a.precedence ?? 0) - Number(b.precedence ?? 0))
		.map((raw) => {
			const type = String(asList(raw.filters)[0] ?? "");
			const position = (counts.get(type) ?? 0) + 1;
			counts.set(type, position);
			const key = `gateway:${String(raw.id)}`;
			return { key, id: key, sequence: type, position, name: String(raw.name || raw.id), where: `${GATEWAY_TYPES[type] ?? type} policy`, parts: ["rules", "gateway"], raw };
		});
}

/** The zone or account as a whole, so losing one is one change, not one per rule in it. */
function compareScopes(before: Side, after: Side, blocked: (parts: string[]) => boolean): { changes: ItemChange[]; skip: Set<string> } {
	const byId = (side: Side) => new Map((side.config.rules?.scopes ?? []).map((s) => [s.id, s]));
	const [inA, inB] = [byId(before), byId(after)];
	const changes: ItemChange[] = [];
	const skip = new Set<string>();
	const report = (scope: ConfigScope, kind: "added" | "removed") => {
		skip.add(scope.id);
		if (blocked(["rules", "zones"])) return;
		const count = scope.rulesets.reduce((n, r) => n + r.rules.length, 0);
		const text = `${count.toLocaleString()} ${count === 1 ? "rule" : "rules"}`;
		changes.push({
			key: `scope:${scope.id}`,
			section: "rules",
			kind,
			name: `Zone ${scope.name}`,
			where: kind === "removed" ? "Deleted, moved to another account, or no longer visible to the token" : undefined,
			fields: [kind === "added" ? { label: "rules", after: text } : { label: "rules", before: text }],
			loosens: [],
		});
	};
	for (const [id, scope] of inA) if (!inB.has(id)) report(scope, "removed");
	for (const [id, scope] of inB) if (!inA.has(id)) report(scope, "added");
	return { changes, skip };
}

function compareRules(section: "rules" | "gateway", listA: Rule[], listB: Rule[], blocked: (parts: string[]) => boolean): ItemChange[] {
	const inA = new Map(listA.map((r) => [r.key, r]));
	const inB = new Map(listB.map((r) => [r.key, r]));
	// Same rule under a new ref: pair it by id instead of reporting a removal and an addition.
	const looseB = new Map(listB.filter((r) => !inA.has(r.key)).map((r) => [r.id, r]));
	for (const a of listA) {
		const b = inB.has(a.key) ? undefined : looseB.get(a.id);
		if (!b) continue;
		inB.delete(b.key);
		inB.set(a.key, b);
	}
	const keyOf = new Map([...inB].map(([key, r]) => [r, key]));

	const moved = new Set<string>();
	for (const sequence of new Set(listA.map((r) => r.sequence))) {
		const keysA = listA.filter((r) => r.sequence === sequence).map((r) => r.key);
		const keysB = listB.filter((r) => r.sequence === sequence).map((r) => keyOf.get(r)!);
		for (const key of movedKeys(keysA, keysB)) moved.add(key);
	}

	const out: ItemChange[] = [];
	for (const key of new Set([...inA.keys(), ...inB.keys()])) {
		const [a, b] = [inA.get(key) ?? null, inB.get(key) ?? null];
		const rule = (b ?? a)!;
		if (blocked(rule.parts)) continue;
		const fields = compareFields(a?.raw ?? {}, b?.raw ?? {}, { ignore: RULE_IGNORE, ordered: true });
		if (a && b && moved.has(key)) fields.push({ label: "position", before: `#${a.position}`, after: `#${b.position}` });
		if (a && b && !fields.length) continue;
		out.push({ key, section, kind: !a ? "added" : !b ? "removed" : "changed", name: rule.name, where: rule.where, fields, loosens: ruleLoosens(a?.raw ?? null, b?.raw ?? null) });
	}
	return out;
}

// ---------------------------------------------------------------------------
// Lists

interface ListView {
	id: string;
	name: string;
	settings: Obj;
	updatedAt: string;
	/** Every entry, or null when they were not read in full. */
	entries: string[] | null;
}

function listViews(side: Side): ListView[] {
	return (side.config.rules?.lists.items ?? []).map((l) => {
		const read = side.ctx.list?.(l.id);
		return {
			id: l.id,
			name: l.name,
			settings: { name: l.name, type: l.type, description: l.description, "number of entries": l.count },
			updatedAt: l.updatedAt,
			entries: read && !read.error && !read.items_truncated ? read.items : null,
		};
	});
}

function compareList(a: ListView | null, b: ListView | null): FieldChange[] {
	const fields = compareFields(a?.settings ?? {}, b?.settings ?? {});
	if (a && b && a.entries && b.entries) {
		const change = setChange("entries", a.entries, b.entries, String, String);
		if (change) fields.push(change);
	} else if (a && b && a.updatedAt !== b.updatedAt && !fields.length) {
		// Edited, with the same name and size: entries may have been swapped, and they were not read.
		fields.push({ label: "last edited (entries not read, so what changed is unknown)", before: a.updatedAt, after: b.updatedAt });
	}
	return fields;
}

// ---------------------------------------------------------------------------

function compareById<T extends { id: string; name?: string }>(
	section: SectionId,
	listA: T[],
	listB: T[],
	compare: (a: T | null, b: T | null) => { fields: FieldChange[]; loosens?: string[] },
): ItemChange[] {
	const [inA, inB] = [new Map(listA.map((x) => [x.id, x])), new Map(listB.map((x) => [x.id, x]))];
	const out: ItemChange[] = [];
	for (const id of new Set([...inA.keys(), ...inB.keys()])) {
		const [a, b] = [inA.get(id) ?? null, inB.get(id) ?? null];
		const { fields, loosens = [] } = compare(a, b);
		if (a && b && !fields.length) continue;
		out.push({ key: `${section}:${id}`, section, kind: !a ? "added" : !b ? "removed" : "changed", name: (b ?? a)!.name || id, fields, loosens: [...new Set(loosens)] });
	}
	return out;
}

export function diffConfigs(beforeConfig: SnapshotConfig, afterConfig: SnapshotConfig): SnapshotDiff {
	const before = indexSide(beforeConfig);
	const after = indexSide(afterConfig);
	const blocked = (parts: string[]) => parts.some((p) => before.unread.has(p) || after.unread.has(p));
	const changes: ItemChange[] = [];

	const [accessA, accessB] = [beforeConfig.access, afterConfig.access];
	if (accessA && accessB) {
		changes.push(...compareById<CfApp>("apps", accessA.apps, accessB.apps, (a, b) => compareApp(a, b, before, after, !blocked([`app:${(b ?? a)!.id}`]))));
		if (!blocked(["policies"])) {
			changes.push(
				...compareById<CfPolicy>("policies", accessA.reusable_policies, accessB.reusable_policies, (a, b) => ({ fields: comparePolicy(a ?? {}, b ?? {}, before.ctx, after.ctx), loosens: policyLoosens(a, b) })),
			);
		}
		if (!blocked(["groups"])) {
			changes.push(
				...compareById<CfGroup>("groups", accessA.groups, accessB.groups, (a, b) => ({
					fields: comparePolicy((a ?? {}) as Obj, (b ?? {}) as Obj, before.ctx, after.ctx),
					loosens: b ? policyLoosens(a as Obj | null, b as unknown as Obj, true) : [],
				})),
			);
		}
		const idp = (i: { name?: string; type?: string } | null): Obj => (i ? { name: i.name, type: i.type } : {});
		changes.push(...compareById("idps", accessA.idps, accessB.idps, (a, b) => ({ fields: compareFields(idp(a), idp(b)) })));
	}

	const scopes = compareScopes(before, after, blocked);
	changes.push(...scopes.changes);
	const inSharedScope = (r: Rule) => !scopes.skip.has(r.sequence.split(":")[0]);
	changes.push(...compareRules("rules", rulesetRules(before).filter(inSharedScope), rulesetRules(after).filter(inSharedScope), blocked));
	changes.push(...compareRules("gateway", gatewayRules(before), gatewayRules(after), blocked));
	if (!blocked(["rules", "lists"])) changes.push(...compareById("lists", listViews(before), listViews(after), (a, b) => ({ fields: compareList(a, b) })));

	const notCompared: NotCompared[] = [];
	for (const key of new Set([...before.unread.keys(), ...after.unread.keys()])) {
		const [a, b] = [before.unread.get(key), after.unread.get(key)];
		notCompared.push({ ...(b ?? a)!, side: a && b ? "both" : a ? "before" : "after" });
	}
	return { changes, notCompared };
}
