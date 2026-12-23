import { ALERT_WARN, BADGE, CARD, MUTED, SECTION_TITLE } from "../../lib/ui";
import { SECTIONS, type ChangeKind, type FieldChange, type ItemChange, type NotCompared } from "../../lib/snapshots/diff";

const KIND: Record<ChangeKind, { label: string; tone: string }> = {
	added: { label: "Added", tone: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" },
	removed: { label: "Removed", tone: "bg-red-500/15 text-red-600 dark:text-red-400" },
	changed: { label: "Changed", tone: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
};

const VALUE = "whitespace-pre-wrap break-words font-mono text-xs";
/** A list that gained thousands of entries is summarised, not printed. The CSV has them all. */
const SHOWN_VALUES = 20;

function Values({ sign, values }: { sign: "+" | "−"; values: string[] }) {
	const tone = sign === "+" ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400";
	return (
		<>
			{values.slice(0, SHOWN_VALUES).map((v) => (
				<div key={v} className={`${VALUE} ${tone}`}>
					<span aria-label={sign === "+" ? "added" : "removed"}>{sign}</span> {v}
				</div>
			))}
			{values.length > SHOWN_VALUES && <div className={`text-xs ${MUTED}`}>{sign} {(values.length - SHOWN_VALUES).toLocaleString()} more, all in the CSV</div>}
		</>
	);
}

function Field({ field }: { field: FieldChange }) {
	return (
		<div className="grid gap-x-4 gap-y-0.5 sm:grid-cols-[12rem_1fr]">
			<dt className={`break-words text-xs ${MUTED}`}>{field.label}</dt>
			<dd className="min-w-0 space-y-0.5">
				{field.removed && <Values sign="−" values={field.removed} />}
				{field.added && <Values sign="+" values={field.added} />}
				{field.before !== undefined && <Values sign="−" values={[field.before]} />}
				{field.after !== undefined && <Values sign="+" values={[field.after]} />}
			</dd>
		</div>
	);
}

function Change({ change }: { change: ItemChange }) {
	const fields = (
		<dl className="mt-2 space-y-2">
			{change.fields.map((f, i) => (
				<Field key={`${f.label}|${i}`} field={f} />
			))}
		</dl>
	);
	return (
		<li className="rounded-lg border border-zinc-200 px-3 py-2.5 dark:border-zinc-800">
			<div className="flex flex-wrap items-center gap-2 text-sm">
				<span className={`${BADGE} ${KIND[change.kind].tone}`}>{KIND[change.kind].label}</span>
				<span className="min-w-0 break-words font-medium">{change.name}</span>
				{change.where && <span className={`text-xs ${MUTED}`}>{change.where}</span>}
			</div>
			{change.loosens.length > 0 && <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">May loosen protection: {change.loosens.join(". ")}.</p>}
			{change.fields.length > 0 &&
				(change.kind === "changed" ? (
					fields
				) : (
					<details className="mt-1.5">
						<summary className={`cursor-pointer text-xs ${MUTED}`}>{change.kind === "added" ? "What it is set to" : "What it was set to"}</summary>
						{fields}
					</details>
				))}
		</li>
	);
}

export function ChangeSections({ changes }: { changes: ItemChange[] }) {
	return SECTIONS.map(({ id, label }) => {
		const own = changes.filter((c) => c.section === id);
		if (!own.length) return null;
		return (
			<section key={id} className={CARD}>
				<h2 className={`mb-3 ${SECTION_TITLE}`}>
					{label} <span className={`font-normal ${MUTED}`}>{own.length.toLocaleString()}</span>
				</h2>
				<ul className="space-y-2">
					{own.map((c) => (
						<Change key={c.key} change={c} />
					))}
				</ul>
			</section>
		);
	});
}

const SIDE = { before: "in the earlier one", after: "in the later one", both: "in either" };

export function NotComparedNote({ items }: { items: NotCompared[] }) {
	if (!items.length) return null;
	return (
		<details role="status" className={ALERT_WARN}>
			<summary className="cursor-pointer">
				{items.length === 1 ? "1 part was" : `${items.length} parts were`} not compared, because Cloudflare did not return {items.length === 1 ? "it" : "them"}. Changes there are not shown.
			</summary>
			<ul className="mt-2 space-y-1 text-xs">
				{items.map((n) => (
					<li key={`${n.what}|${n.side}`}>
						{n.what}: not read {SIDE[n.side]} ({n.reason})
					</li>
				))}
			</ul>
		</details>
	);
}
