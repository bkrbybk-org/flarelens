/**
 * The change since the previous window, coloured by whether up is good. Requests, tokens and
 * spend have no good direction — more may be the point — so they stay neutral.
 */
export function Delta({ value, upIs }: { value: number | null; upIs?: "good" | "bad" }) {
	if (value === null) return <span>no earlier data to compare</span>;
	if (Math.abs(value) < 0.005) return <span>unchanged</span>;
	const up = value > 0;
	// Past doubling, a multiple reads better than "▲ 1,240%".
	const amount = value >= 1 ? `${(value + 1).toFixed(value >= 9 ? 0 : 1)}×` : `${Math.round(Math.abs(value) * 100)}%`;
	const tone = !upIs ? "" : (up ? upIs === "good" : upIs === "bad") ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400";
	return (
		<span className={tone}>
			{up ? "▲" : "▼"} {amount}
		</span>
	);
}

/** Percentage-point change for a rate, which reads better than a percentage of a percentage. */
export function RateDelta({ current, previous, upIs }: { current: number | null; previous: number | null | undefined; upIs: "good" | "bad" }) {
	if (current === null || previous === null || previous === undefined) return <span>no earlier data to compare</span>;
	const points = (current - previous) * 100;
	if (Math.abs(points) < 0.05) return <span>unchanged</span>;
	const good = points > 0 ? upIs === "good" : upIs === "bad";
	return (
		<span className={good ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>
			{points > 0 ? "▲" : "▼"} {Math.abs(points).toFixed(1)} pts
		</span>
	);
}
