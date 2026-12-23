import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_SNAPSHOTS, snapshotStore } from "../web/src/lib/snapshots/store";
import type { Snapshot } from "../web/src/lib/snapshots/types";

const snap = (id: string, accountId: string, day: number): Snapshot => ({ id, schema: 1, accountId, accountName: accountId, takenAt: new Date(Date.UTC(2026, 0, day)).toISOString(), note: "", config: { access: null, rules: null } });

beforeEach(() => snapshotStore.clear());

describe("snapshotStore", () => {
	it("lists one account's snapshots, newest first, and never another's", async () => {
		await snapshotStore.save(snap("a1", "acc-a", 1));
		await snapshotStore.save(snap("b1", "acc-b", 2));
		await snapshotStore.save(snap("a2", "acc-a", 3));
		expect((await snapshotStore.list("acc-a")).map((s) => s.id)).toEqual(["a2", "a1"]);
		expect(await snapshotStore.countAll()).toBe(3);
	});

	it("drops only the same account's oldest past the cap", async () => {
		await snapshotStore.save(snap("other", "acc-b", 1));
		for (let i = 1; i <= MAX_SNAPSHOTS + 1; i++) await snapshotStore.save(snap(`a${i}`, "acc-a", i));
		const ids = (await snapshotStore.list("acc-a")).map((s) => s.id);
		expect(ids).toHaveLength(MAX_SNAPSHOTS);
		expect(ids).not.toContain("a1");
		expect(await snapshotStore.list("acc-b")).toHaveLength(1);
	});

	it("removes one, and clears every account", async () => {
		await snapshotStore.save(snap("a1", "acc-a", 1));
		await snapshotStore.save(snap("b1", "acc-b", 1));
		await snapshotStore.remove("a1");
		expect(await snapshotStore.list("acc-a")).toEqual([]);
		await snapshotStore.clear();
		expect(await snapshotStore.countAll()).toBe(0);
	});

	it("rejects when the record cannot be stored, rather than failing silently", async () => {
		await expect(snapshotStore.save({ ...snap("x", "acc-a", 1), note: (() => {}) as never })).rejects.toThrow();
	});
});
