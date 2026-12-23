import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState } from "../../components/EmptyState";
import { PageShell } from "../../components/PageShell";
import { StatCard, StatGrid } from "../../components/StatCard";
import { useSectionRefresh } from "../../hooks/useSectionRefresh";
import type { Session } from "../../hooks/useSession";
import { downloadCsv, toCsv } from "../../lib/csv";
import { formatLocalDateTime } from "../../lib/rules";
import { describeConfig } from "../../lib/snapshots/capture";
import { diffConfigs, SECTIONS, type ItemChange } from "../../lib/snapshots/diff";
import { MAX_SNAPSHOTS, snapshotStore } from "../../lib/snapshots/store";
import type { Snapshot } from "../../lib/snapshots/types";
import { ALERT_ERROR, BADGE, BTN_SECONDARY, BTN_SECONDARY_SM, CARD, INPUT, MUTED, SECTION_TITLE, SELECT } from "../../lib/ui";
import { ChangeSections, NotComparedNote } from "./ChangeList";
import { usePolicyConfig } from "./usePolicyConfig";

const LIVE = "live";

const message = (err: unknown) => (err instanceof Error ? err.message : "unknown error");
const count = (n: number | null, noun: string) => (n === null ? `${noun}s not read` : `${n.toLocaleString()} ${noun}${n === 1 ? "" : "s"}`);

/** Deleting cannot be undone, so the first click only asks. */
function ConfirmButton({ label, confirm, onConfirm }: { label: string; confirm: string; onConfirm: () => void }) {
	const [asking, setAsking] = useState(false);
	if (!asking) {
		return (
			<button type="button" className={BTN_SECONDARY_SM} onClick={() => setAsking(true)}>
				{label}
			</button>
		);
	}
	return (
		<span className="flex flex-wrap items-center gap-2">
			<button
				type="button"
				className={`${BTN_SECONDARY_SM} text-red-600 dark:text-red-400`}
				onClick={() => {
					setAsking(false);
					onConfirm();
				}}
			>
				{confirm}
			</button>
			<button type="button" className={BTN_SECONDARY_SM} onClick={() => setAsking(false)}>
				Keep
			</button>
		</span>
	);
}

function exportCsv(changes: ItemChange[]) {
	const sections = new Map(SECTIONS.map((s) => [s.id, s.label]));
	const rows = changes.flatMap((c) => (c.fields.length ? c.fields : [null]).map((f) => ({ c, f })));
	const csv = toCsv(rows, [
		{ header: "section", value: ({ c }) => sections.get(c.section) },
		{ header: "change", value: ({ c }) => c.kind },
		{ header: "name", value: ({ c }) => c.name },
		{ header: "where", value: ({ c }) => c.where ?? "" },
		{ header: "setting", value: ({ f }) => f?.label ?? "" },
		{ header: "before", value: ({ f }) => f?.before ?? f?.removed?.join("\n") ?? "" },
		{ header: "after", value: ({ f }) => f?.after ?? f?.added?.join("\n") ?? "" },
		{ header: "may_loosen_protection", value: ({ c }) => c.loosens.join(". ") },
	]);
	downloadCsv(`policy-changes-${new Date().toISOString().slice(0, 10)}.csv`, csv);
}

/**
 * What changed in the account's policies since they were last reviewed: take a snapshot after a
 * review, come back later, compare it with what is live. The comparison is lib/snapshots/diff.ts.
 */
export function PolicyChangesPage({ session, onAuthError }: { session: Session; onAuthError: () => void }) {
	const { token, accountId, accountName } = session;
	const { live, loading, error, progress, read } = usePolicyConfig(token, accountId, onAuthError);
	const [saved, setSaved] = useState<{ snapshots: Snapshot[]; total: number } | null>(null);
	const [storeError, setStoreError] = useState<string | null>(null);
	const [note, setNote] = useState("");
	const [picked, setPicked] = useState<{ a: string | null; b: string }>({ a: null, b: LIVE });
	const [search, setSearch] = useState("");
	const [loosensOnly, setLoosensOnly] = useState(false);

	const reload = useCallback(() => void read(), [read]);
	useSectionRefresh(reload, loading);

	const refreshSaved = useCallback(
		() =>
			Promise.all([snapshotStore.list(accountId), snapshotStore.countAll()]).then(
				([snapshots, total]) => setSaved({ snapshots, total }),
				(err: unknown) => {
					setSaved({ snapshots: [], total: 0 });
					setStoreError(`Snapshots cannot be kept in this browser: ${message(err)}`);
				},
			),
		[accountId],
	);
	useEffect(() => {
		reload();
		void refreshSaved();
	}, [reload, refreshSaved]);

	const snapshots = useMemo(() => saved?.snapshots ?? [], [saved]);
	const full = snapshots.length >= MAX_SNAPSHOTS;

	async function change(work: () => Promise<void>, failed: string) {
		setStoreError(null);
		try {
			await work();
		} catch (err) {
			setStoreError(`${failed}: ${message(err)}`);
			return;
		}
		await refreshSaved();
	}

	async function take() {
		// Read again rather than saving what is on screen, which may be hours old.
		const now = await read();
		if (!now) return;
		await change(async () => {
			await snapshotStore.save({ id: crypto.randomUUID(), schema: 1, accountId, accountName, takenAt: now.takenAt, note: note.trim(), config: now.config });
			setNote("");
		}, "The snapshot was not saved");
	}

	// Whatever was picked may since have been deleted; fall back to the newest snapshot.
	const find = (id: string | null) => snapshots.find((s) => s.id === id);
	const a = find(picked.a) ?? snapshots[0];
	const b = picked.b === LIVE ? null : (find(picked.b) ?? null);
	const other = b ?? live;
	const [older, newer] = a && other && other.takenAt < a.takenAt ? [other, a] : [a, other];
	const diff = useMemo(() => (older && newer && older !== newer ? diffConfigs(older.config, newer.config) : null), [older, newer]);

	const shown = useMemo(() => {
		const q = search.trim().toLowerCase();
		return (diff?.changes ?? []).filter(
			(c) => (!loosensOnly || c.loosens.length > 0) && (!q || [c.name, c.where, ...c.fields.flatMap((f) => [f.label, f.before, f.after, ...(f.added ?? []), ...(f.removed ?? [])])].some((t) => t?.toLowerCase().includes(q))),
		);
	}, [diff, search, loosensOnly]);

	const by = (kind: ItemChange["kind"]) => diff?.changes.filter((c) => c.kind === kind).length ?? 0;
	const loosening = diff?.changes.filter((c) => c.loosens.length > 0).length ?? 0;
	const title = (s: Snapshot) => `${formatLocalDateTime(s.takenAt)}${s.note ? ` — ${s.note}` : ""}`;

	return (
		<PageShell progress={progress}>
			<p className={`text-xs ${MUTED}`}>
				Take a snapshot when you finish a review, then come back to see what has changed since. Snapshots cover Access, WAF and other
				zone rules, Gateway policies and Zero Trust lists. They are kept only in this browser, unencrypted, and include rule
				expressions and the email addresses in Access policies and lists. Header values are stored as fingerprints.
			</p>

			{error && (
				<div role="alert" className={ALERT_ERROR}>
					The live policies could not be read: {error}
				</div>
			)}
			{storeError && (
				<div role="alert" className={ALERT_ERROR}>
					{storeError}
				</div>
			)}

			<section className={CARD}>
				<h2 className={`mb-3 ${SECTION_TITLE}`}>Snapshots</h2>
				<form
					className="flex flex-wrap items-center gap-2"
					onSubmit={(e) => {
						e.preventDefault();
						void take();
					}}
				>
					<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="Note, e.g. after the Q4 review" aria-label="Snapshot note" className={`${INPUT} min-w-0 flex-1 basis-60`} />
					<button type="submit" disabled={loading || !saved} className={BTN_SECONDARY}>
						Take snapshot
					</button>
				</form>
				{full && (
					<p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
						{MAX_SNAPSHOTS} snapshots are kept per account. The next one replaces the oldest, from {formatLocalDateTime(snapshots[snapshots.length - 1].takenAt)}.
					</p>
				)}
				{snapshots.length > 0 && (
					<ul className="mt-3 divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
						{snapshots.map((s) => {
							const d = describeConfig(s.config);
							return (
								<li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
									<span className="min-w-0">
										<span className="break-words font-medium">{title(s)}</span>
										<span className={`block text-xs ${MUTED}`}>
											{count(d.apps, "application")} · {count(d.rules, "zone and account rule")} · {count(d.gateway, "Gateway rule")}
											{d.incomplete && " · some parts not read"}
										</span>
									</span>
									<ConfirmButton label="Delete" confirm="Delete this snapshot" onConfirm={() => void change(() => snapshotStore.remove(s.id), "The snapshot was not deleted")} />
								</li>
							);
						})}
					</ul>
				)}
				{!!saved?.total && (
					<div className="mt-3">
						<ConfirmButton
							label="Delete all snapshots in this browser"
							confirm={`Delete all ${saved.total.toLocaleString()}, for every account`}
							onConfirm={() => void change(() => snapshotStore.clear(), "The snapshots were not deleted")}
						/>
					</div>
				)}
			</section>

			{saved && !a && !storeError && <EmptyState title="No snapshots yet" hint="Take one now. Changes made from then on show here." />}

			{a && (
				<section className={`${CARD} flex flex-wrap items-center gap-3 text-sm`}>
					<label className="flex min-w-0 items-center gap-2">
						Compare
						<select value={a.id} onChange={(e) => setPicked((p) => ({ ...p, a: e.target.value }))} className={`${SELECT} min-w-0 max-w-full`}>
							{snapshots.map((s) => (
								<option key={s.id} value={s.id}>
									{title(s)}
								</option>
							))}
						</select>
					</label>
					<label className="flex min-w-0 items-center gap-2">
						with
						<select value={b?.id ?? LIVE} onChange={(e) => setPicked((p) => ({ ...p, b: e.target.value }))} className={`${SELECT} min-w-0 max-w-full`}>
							<option value={LIVE}>What is live now</option>
							{snapshots.map((s) => (
								<option key={s.id} value={s.id} disabled={s.id === a.id}>
									{title(s)}
								</option>
							))}
						</select>
					</label>
				</section>
			)}

			{a && b?.id === a.id && <EmptyState title="Choose two different snapshots" />}

			{diff && older && newer && (
				<>
					<p className={`text-xs ${MUTED}`}>
						From {formatLocalDateTime(older.takenAt)} to {formatLocalDateTime(newer.takenAt)}
						{newer === live && " (live)"}
					</p>
					<NotComparedNote items={diff.notCompared} />
					<StatGrid cols={4}>
						<StatCard label="Added" value={by("added")} />
						<StatCard label="Removed" value={by("removed")} />
						<StatCard label="Changed" value={by("changed")} />
						<StatCard label="May loosen" value={loosening} tone={loosening ? "text-amber-700 dark:text-amber-400" : undefined} hint="edited expressions are not judged" />
					</StatGrid>
					{diff.changes.length === 0 ? (
						<EmptyState title={diff.notCompared.length ? "No changes in what was compared" : "Nothing has changed"} />
					) : (
						<>
							<div className="flex flex-wrap items-center gap-3">
								<input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, zone, setting, value…" aria-label="Search the changes" className={`${INPUT} min-w-0 flex-1 basis-60`} />
								<label className="flex items-center gap-1.5 text-sm">
									<input type="checkbox" checked={loosensOnly} onChange={(e) => setLoosensOnly(e.target.checked)} />
									May loosen protection
								</label>
								<span className={`${BADGE} ${MUTED}`}>
									{shown.length.toLocaleString()} of {diff.changes.length.toLocaleString()}
								</span>
								<button type="button" className={BTN_SECONDARY} disabled={!shown.length} onClick={() => exportCsv(shown)}>
									Export CSV
								</button>
							</div>
							{shown.length ? <ChangeSections changes={shown} /> : <EmptyState title="No changes match" />}
						</>
					)}
				</>
			)}
		</PageShell>
	);
}
