/**
 * Where policy snapshots live: this browser's IndexedDB, never the Worker. They hold a customer's
 * Access and firewall configuration, and the Worker keeps nothing at rest.
 *
 * Unlike lib/storage.ts, failures here are thrown: a snapshot that silently did not save is
 * discovered weeks later, when it is needed.
 */
import type { Snapshot } from "./types";

/** Per account. Saving one more removes the oldest; the page says so beforehand. */
export const MAX_SNAPSHOTS = 20;

export interface SnapshotStore {
	/** One account's snapshots, newest first. */
	list(accountId: string): Promise<Snapshot[]>;
	/** Snapshots kept for every account in this browser. */
	countAll(): Promise<number>;
	save(snapshot: Snapshot): Promise<void>;
	remove(id: string): Promise<void>;
	/** Every account's snapshots. */
	clear(): Promise<void>;
}

const DB_NAME = "flarelens";
const STORE = "snapshots";
const BY_ACCOUNT = "accountId";

function open(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, 1);
		request.onupgradeneeded = () => {
			request.result.createObjectStore(STORE, { keyPath: "id" }).createIndex(BY_ACCOUNT, "accountId");
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error ?? new Error("This browser's storage could not be opened"));
		request.onblocked = () => reject(new Error("Another tab is holding an older version of this storage open"));
	});
}

/** Runs `work` in one transaction and resolves once it has committed, not merely been queued. */
async function transact<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
	const db = await open();
	try {
		return await new Promise<T>((resolve, reject) => {
			const tx = db.transaction(STORE, mode);
			const request = work(tx.objectStore(STORE));
			tx.oncomplete = () => resolve(request ? request.result : (undefined as T));
			tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("The snapshot could not be stored"));
		});
	} finally {
		db.close();
	}
}

const newestFirst = (a: Snapshot, b: Snapshot) => b.takenAt.localeCompare(a.takenAt);

export const snapshotStore: SnapshotStore = {
	async list(accountId) {
		return (await transact<Snapshot[]>("readonly", (store) => store.index(BY_ACCOUNT).getAll(accountId))).sort(newestFirst);
	},
	countAll: () => transact("readonly", (store) => store.count()),
	async save(snapshot) {
		await transact<void>("readwrite", (store) => {
			store.put(snapshot);
			// Same transaction: the oldest goes only if the new one is really stored.
			const all = store.index(BY_ACCOUNT).getAll(snapshot.accountId) as IDBRequest<Snapshot[]>;
			all.onsuccess = () => {
				for (const old of all.result.sort(newestFirst).slice(MAX_SNAPSHOTS)) store.delete(old.id);
			};
		});
	},
	async remove(id) {
		await transact("readwrite", (store) => store.delete(id));
	},
	async clear() {
		await transact("readwrite", (store) => store.clear());
	},
};
