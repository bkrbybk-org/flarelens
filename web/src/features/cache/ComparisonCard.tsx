import { Delta } from "../../components/Delta";
import { CARD_HEADER, CARD_FLUSH, MUTED } from "../../lib/ui";
import type { CacheComparison, RuleAnalytics } from "./types";

export const totalOf = (a: Pick<RuleAnalytics, "hits" | "misses" | "bypass">): number => a.hits + a.misses + a.bypass;

/** Fractional change, or null where there is nothing to divide by. */
export const change = (now: number, before: number | null): number | null => (before ? (now - before) / before : null);

export const previousLabel = (rangeHours: number): string => (rangeHours === 24 ? "previous 24 hours" : `previous ${rangeHours / 24} days`);

/** Same grouping as `summarize` in src/lib/cache-analysis.ts. Anything unlisted lands in the last group. */
const GROUPS: { key: "hits" | "misses" | "bypass"; label: string; statuses: [string, string][] }[] = [
	{ key: "hits", label: "Served from cache", statuses: [["hit", "Hit"], ["stale", "Stale"], ["updating", "Updating"], ["revalidated", "Revalidated"]] },
	{ key: "misses", label: "Fetched from origin", statuses: [["miss", "Miss"], ["expired", "Expired"]] },
	{ key: "bypass", label: "Not cached", statuses: [["dynamic", "Dynamic"], ["bypass", "Bypass"], ["other", "Other or none"]] },
];

const share = (n: number, total: number) => (total ? `${((n / total) * 100).toFixed(1)}%` : "—");
const day = (iso: string) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

function Row({ label, now, before, total, totalBefore, sub }: { label: string; now: number; before: number | null; total: number; totalBefore: number; sub?: boolean }) {
	const cell = `px-4 py-2 text-right tabular-nums ${sub ? MUTED : ""}`;
	return (
		<tr className="border-b border-zinc-100 last:border-0 dark:border-zinc-800/60">
			<th scope="row" className={`py-2 pr-4 text-left ${sub ? `pl-8 font-normal ${MUTED}` : "pl-4 font-medium"}`}>{label}</th>
			<td className={cell}>{now.toLocaleString()}</td>
			<td className={cell}>{share(now, total)}</td>
			<td className={cell}>{before === null ? "—" : before.toLocaleString()}</td>
			<td className={cell}>{before === null ? "—" : share(before, totalBefore)}</td>
			<td className={cell}>{before === null ? "—" : before === 0 && now > 0 ? "new" : before === 0 ? "—" : <Delta value={change(now, before)} />}</td>
		</tr>
	);
}

/** Where the zone's requests were answered, now and in the equally long window just before. */
export function ComparisonCard({ comparison, rangeHours }: { comparison: CacheComparison; rangeHours: number }) {
	const { current, previous } = comparison;
	const total = totalOf(current);
	const totalBefore = previous ? totalOf(previous) : 0;
	if (!total && !totalBefore && previous) return null;
	return (
		<section className={CARD_FLUSH}>
			<h2 className={CARD_HEADER}>Compared with the {previousLabel(rangeHours)}</h2>
			{!previous && (
				<p className="px-4 pt-3 text-xs text-amber-600 dark:text-amber-400">The earlier window could not be read: {comparison.previousReason}.</p>
			)}
			<div className="overflow-x-auto">
				<table className="w-full text-sm">
					<thead className={`border-b border-zinc-200 text-xs uppercase tracking-wide dark:border-zinc-800 ${MUTED}`}>
						<tr>
							<th className="px-4 py-2.5 text-left font-medium">Requests</th>
							<th className="px-4 py-2.5 text-right font-medium">Now</th>
							<th className="px-4 py-2.5 text-right font-medium">Share</th>
							<th className="px-4 py-2.5 text-right font-medium">Before</th>
							<th className="px-4 py-2.5 text-right font-medium">Share</th>
							<th className="px-4 py-2.5 text-right font-medium">Change</th>
						</tr>
					</thead>
					<tbody>
						<Row label="All" now={total} before={previous && totalBefore} total={total} totalBefore={totalBefore} />
						{GROUPS.flatMap(({ key, label, statuses }) => [
							<Row key={key} label={label} now={current[key]} before={previous && previous[key]} total={total} totalBefore={totalBefore} />,
							...statuses
								.filter(([status]) => current.statuses[status] || previous?.statuses[status])
								.map(([status, name]) => (
									<Row key={status} sub label={name} now={current.statuses[status] ?? 0} before={previous && (previous.statuses[status] ?? 0)} total={total} totalBefore={totalBefore} />
								)),
						])}
					</tbody>
				</table>
			</div>
			<p className={`px-4 py-3 text-xs ${MUTED}`}>
				Every request to the zone, from Cloudflare's sampled analytics. Before: {day(comparison.previousWindow.since)} to {day(comparison.previousWindow.until)}.
			</p>
		</section>
	);
}
