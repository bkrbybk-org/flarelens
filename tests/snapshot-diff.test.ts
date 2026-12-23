import { describe, expect, it } from "vitest";
import { compareFields, diffConfigs, movedKeys } from "../web/src/lib/snapshots/diff";
import { describeConfig } from "../web/src/lib/snapshots/capture";
import type { ConfigScope, SnapshotConfig } from "../web/src/lib/snapshots/types";

const everyone = { everyone: {} };
const email = (e: string) => ({ email: { email: e } });
const policy = (id: string, over = {}) => ({ id, name: id, decision: "allow", include: [email("a@example.com")], require: [], exclude: [], ...over });
const app = (id: string, over = {}) => ({ id, name: id, policies: [], policies_error: false, ...over });
const rule = (id: string, over = {}) => ({ id, ref: id, description: id, action: "block", expression: "true", enabled: true, version: "1", last_updated: "x", ...over });
const scope = (rules: object[], over: Partial<ConfigScope> = {}): ConfigScope => ({ id: "z1", name: "example.com", rulesets: [{ id: "rs", name: "default", phase: "http_request_firewall_custom", kind: "zone", rules: rules as Record<string, unknown>[] }], ...over });

function config(over: { access?: object; rules?: object } = {}): SnapshotConfig {
	return {
		access: { apps: [], idps: [], groups: [], groups_error: false, reusable_policies: [], reusable_policies_error: false, lists: [], ...over.access },
		rules: { scopes: [], gateway: { rules: [] }, lists: { items: [] }, ...over.rules },
	};
}
const access = (o: object) => config({ access: o });
const zone = (rules: object[], over = {}) => config({ rules: { scopes: [scope(rules, over)] } });
const only = (a: SnapshotConfig, b: SnapshotConfig) => {
	const { changes } = diffConfigs(a, b);
	expect(changes).toHaveLength(1);
	return changes[0];
};

describe("compareFields", () => {
	it("ignores key order and treats absent, null and empty alike, but not false", () => {
		expect(compareFields({ a: { x: 1, y: 2 }, b: null, c: [] }, { a: { y: 2, x: 1 }, d: "", e: {} })).toEqual([]);
		expect(compareFields({}, { http_only: false })).toEqual([{ label: "http only", before: undefined, after: "no" }]);
	});

	it("names a nested setting by its path", () => {
		expect(compareFields({ ratelimit: { period: 60, requests_per_period: 5 } }, { ratelimit: { period: 60, requests_per_period: 500 } })).toEqual([{ label: "ratelimit › requests per period", before: "5", after: "500" }]);
	});
});

describe("movedKeys", () => {
	it("moves nothing when an entry is inserted or removed", () => {
		expect(movedKeys(["a", "b", "c"], ["new", "a", "c"]).size).toBe(0);
	});
	it("names only the entry that moved", () => {
		expect([...movedKeys(["a", "b", "c", "d"], ["d", "a", "b", "c"])]).toEqual(["d"]);
	});
});

describe("Access", () => {
	it("finds nothing between two identical readings, whatever the timestamps say", () => {
		const a = access({ apps: [app("wiki", { updated_at: "1", policies: [policy("p", { updated_at: "1" })] })] });
		const b = access({ apps: [app("wiki", { updated_at: "2", policies: [policy("p", { updated_at: "2" })] })] });
		expect(diffConfigs(a, b)).toEqual({ changes: [], notCompared: [] });
	});

	it("reports one edit to a reusable policy once, not on every application using it", () => {
		const make = (p: object) => access({ apps: ["a", "b", "c"].map((id) => app(id, { policies: [p] })), reusable_policies: [p] });
		const before = policy("staff", { reusable: true });
		const change = only(make(before), make({ ...before, include: [email("a@example.com"), email("b@example.com")] }));
		expect(change).toMatchObject({ section: "policies", kind: "changed", fields: [{ label: "include", added: ["Email is b@example.com"], removed: [] }] });
	});

	it("reports an application-only policy's edit on the application", () => {
		const change = only(access({ apps: [app("wiki", { policies: [policy("p")] })] }), access({ apps: [app("wiki", { policies: [policy("p", { decision: "bypass" })] })] }));
		expect(change.fields).toEqual([{ label: 'policy "p" › decision', before: "allow", after: "bypass" }]);
		expect(change.loosens).toEqual(["Lets matching requests in with no login (Bypass)"]);
	});

	it("shows a renamed group as one change, not one per policy referring to it", () => {
		const make = (name: string) => access({ groups: [{ id: "g", name, include: [] }], reusable_policies: [policy("p", { include: [{ group: { id: "g" } }] })] });
		expect(only(make("Old"), make("New"))).toMatchObject({ section: "groups", name: "New" });
	});

	it("flags everyone, a dropped Require and a detached block policy", () => {
		const p = policy("p", { require: [{ geo: { country_code: "TH" } }] });
		expect(only(access({ reusable_policies: [p] }), access({ reusable_policies: [{ ...p, require: [], include: [everyone] }] })).loosens).toEqual(["Now includes everyone", "A Require rule was removed"]);
		const deny = policy("deny", { decision: "deny", reusable: true });
		expect(only(access({ apps: [app("x", { policies: [deny, p] })] }), access({ apps: [app("x", { policies: [p] })] })).loosens).toEqual(["A block policy was removed"]);
	});

	it("reports a policy order change, and one hostname edit once", () => {
		const [p, q] = [policy("p", { precedence: 1 }), policy("q", { precedence: 2 })];
		const change = only(
			access({ apps: [app("x", { policies: [p, q], destinations: [{ uri: "a.example.com" }], self_hosted_domains: ["a.example.com"] })] }),
			access({ apps: [app("x", { policies: [{ ...p, precedence: 3 }, q], destinations: [{ uri: "b.example.com" }], self_hosted_domains: ["b.example.com"] })] }),
		);
		expect(change.fields.map((f) => f.label)).toEqual(["destinations", "policy order"]);
	});
});

describe("rules", () => {
	it("reports a rate-limit threshold, and a rule re-created under the same ref as edited", () => {
		const a = rule("r1", { ratelimit: { requests_per_period: 5 } });
		expect(only(zone([a]), zone([{ ...a, id: "new-id", version: "2", ratelimit: { requests_per_period: 50 } }]))).toMatchObject({ kind: "changed", where: "example.com › custom rules", fields: [{ label: "ratelimit › requests per period", before: "5", after: "50" }] });
	});

	it("pairs a rule whose ref changed by its id", () => {
		expect(diffConfigs(zone([rule("r1")]), zone([rule("r1", { ref: "named" })])).changes).toEqual([]);
	});

	it("reports an inserted rule alone, and a moved one by position", () => {
		const [a, b, c] = [rule("a"), rule("b"), rule("c")];
		expect(only(zone([a, b]), zone([c, a, b]))).toMatchObject({ kind: "added", name: "c" });
		expect(only(zone([a, b, c]), zone([c, a, b]))).toMatchObject({ kind: "changed", name: "c", fields: [{ label: "position", before: "#3", after: "#1" }] });
	});

	it("sees the order of overrides, where the last match wins", () => {
		const make = (categories: object[]) => zone([rule("m", { action: "execute", action_parameters: { overrides: { categories } } })]);
		const [x, y] = [{ category: "x", action: "log" }, { category: "y", action: "block" }];
		expect(only(make([x, y]), make([y, x])).fields[0].label).toBe("action parameters › overrides › categories order");
	});

	it.each([
		["removed", [], "A block rule was removed"],
		["disabled", [rule("r", { enabled: false })], "A block rule was disabled"],
		["weakened", [rule("r", { action: "log" })], "Action went from block to log"],
		["turned into skip", [rule("r", { action: "skip" })], "Action went from block to skip"],
	])("flags a blocking rule %s", (_name, after, reason) => {
		expect(only(zone([rule("r")]), zone(after)).loosens[0]).toBe(reason);
	});

	it("does not flag tightening, or removing a rule that was off", () => {
		expect(only(zone([rule("r", { action: "log" })]), zone([rule("r")])).loosens).toEqual([]);
		expect(only(zone([rule("r", { enabled: false })]), zone([])).loosens).toEqual([]);
	});

	it("compares Gateway order within a type, not raw precedence", () => {
		const gw = (id: string, precedence: number, type = "dns") => ({ id, name: id, precedence, filters: [type], action: "block", enabled: true });
		const make = (rules: object[]) => config({ rules: { gateway: { rules } } });
		expect(diffConfigs(make([gw("a", 1), gw("b", 2)]), make([gw("a", 10), gw("h", 11, "http"), gw("b", 20)])).changes.map((c) => c.name)).toEqual(["h"]);
	});
});

describe("what was not read", () => {
	it("never reports an unread ruleset's rules as removed or added", () => {
		const read = zone([rule("r")]);
		const unread = config({ rules: { scopes: [{ ...scope([]), rulesets: [{ id: "rs", name: "default", phase: "http_request_firewall_custom", kind: "zone", rules: [], error: "refused" }] }] } });
		for (const [a, b, side] of [[read, unread, "after"], [unread, read, "before"], [unread, unread, "both"]] as const) {
			expect(diffConfigs(a, b)).toEqual({ changes: [], notCompared: [{ what: 'Ruleset "default" (example.com, custom rules)', reason: "refused", side }] });
		}
		expect(describeConfig(unread).incomplete).toBe(true);
		expect(describeConfig(read).incomplete).toBe(false);
	});

	it("does not call zones removed when they could not be listed, and reports a gone zone once", () => {
		const a = zone([rule("r"), rule("s")]);
		expect(diffConfigs(a, config({ rules: { zonesError: "refused" } })).changes).toEqual([]);
		expect(only(a, config())).toMatchObject({ kind: "removed", name: "Zone example.com", fields: [{ label: "rules", before: "2 rules" }] });
	});

	it("skips a whole half, an application's policies, groups and Gateway when unread", () => {
		const full = config({ access: { apps: [app("x", { policies: [policy("p")] })], groups: [{ id: "g", name: "g" }] }, rules: { gateway: { rules: [{ id: "a", name: "a", filters: ["dns"] }] } } });
		const partial = config({ access: { apps: [app("x", { policies_error: true })], groups_error: true }, rules: { gateway: { rules: [], error: "refused" } } });
		const result = diffConfigs(full, partial);
		expect(result.changes).toEqual([]);
		expect(result.notCompared).toHaveLength(3);
		expect(diffConfigs(full, { access: null, accessError: "down", rules: null, rulesError: "down" }).changes).toEqual([]);
	});
});

describe("lists", () => {
	const list = (count: number, updatedAt: string, items?: string[], truncated = false) =>
		config({
			access: { lists: items ? [{ id: "l", name: "Staff", type: "EMAIL", count, items, items_truncated: truncated }] : [] },
			rules: { lists: { items: [{ id: "l", name: "Staff", type: "EMAIL", description: "", count, updatedAt }] } },
		});
	it("names entries that joined and left when both readings hold them all", () => {
		expect(only(list(2, "1", ["a", "b"]), list(2, "2", ["b", "c"])).fields).toEqual([{ label: "entries", added: ["c"], removed: ["a"] }]);
	});
	it("says a same-size edit happened when the entries were not read in full", () => {
		for (const items of [undefined, ["a"]]) expect(only(list(900, "1", items, true), list(900, "2", items, true)).fields[0].label).toMatch(/^last edited/);
	});
});
