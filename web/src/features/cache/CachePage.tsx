import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSectionRefresh } from "../../hooks/useSectionRefresh";
import { EmptyState } from "../../components/EmptyState";
import { Delta, RateDelta } from "../../components/Delta";
import { StatCard, StatGrid } from "../../components/StatCard";
import { PageShell } from "../../components/PageShell";
import { ALERT_ERROR, ALERT_WARN, CARD, SECTION_TITLE } from "../../lib/ui";
import type { Session } from "../../hooks/useSession";
import type { TimeRange } from "../../hooks/useTimeRange";
import { AlertIcon, AppsIcon, GlobeIcon, KeyIcon, RefreshIcon } from "../../components/Icons";
import { publishCacheSnapshot } from "../../lib/sectionSnapshot";
import { change, ComparisonCard, previousLabel, totalOf } from "./ComparisonCard";
import { CountsLine, RatioBar, RuleCard } from "./RuleCard";
import { TrendChart } from "./TrendChart";
import { UrlTester, type TestResults } from "./UrlTester";
import { useCacheData } from "./useCacheData";

interface CachePageProps {
	session: Session;
	zoneId: string;
	timeRange: TimeRange;
	onAuthError: () => void;
}

/** Mirrors ALLOWED_RANGES in src/lib/cache-analysis.ts; anything else is rejected upstream. */
const ALLOWED_CACHE_HOURS = [24, 168, 720];

const RANGE_OPTIONS: [number, string][] = [
	[24, "Last 24 hours"],
	[168, "Last 7 days"],
	[720, "Last 30 days"],
];

const GRADE_COLORS: Record<string, string> = {
	A: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
	B: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
	C: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
	D: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
	F: "bg-red-500/15 text-red-600 dark:text-red-400",
};

export function CachePage({ session, zoneId, timeRange, onAuthError }: CachePageProps) {
	const cache = useCacheData(onAuthError);
	const { load } = cache;
	/**
	 * The analyzer only accepts 24h, 7d or 30d, so the shared window snaps to the largest of
	 * those it covers rather than being rejected server-side.
	 */
	const rangeHours = ALLOWED_CACHE_HOURS.reduce(
		(best, hours) => (timeRange.minutes >= hours * 60 ? hours : best),
		ALLOWED_CACHE_HOURS[0],
	);

	// Deep-linkable: #/cache?range=168

	// Results are stamped with the scope they were computed for; a scope change
	// invalidates them implicitly (no reset-in-effect needed).
	const scopeKey = `${zoneId}:${rangeHours}`;
	const [testRun, setTestRun] = useState<{ key: string; results: TestResults } | null>(null);
	const testResults = testRun && testRun.key === scopeKey ? testRun.results : null;

	useEffect(() => {
		if (zoneId) {
			load(session.token, zoneId, rangeHours);
		}
	}, [session.token, zoneId, rangeHours, load]);

	const data = cache.data;

	// Registered before the no-zone early return, so the hook order is stable; it no-ops
	// until a zone is picked, because the fetch is zone-scoped and has nothing to ask for.
	const refresh = useCallback(
		() => { if (zoneId) void load(session.token, zoneId, rangeHours); },
		[load, session.token, zoneId, rangeHours],
	);
	useSectionRefresh(refresh, cache.loading);

	// Publish the latest load for the Findings page, which reads a snapshot
	// rather than duplicating this fetch (see lib/sectionSnapshot.ts).
	useEffect(() => {
		if (data) publishCacheSnapshot(session.accountId, data);
	}, [data, session.accountId]);

	const stats = useMemo(() => {
		if (!data) return null;
		const active = data.rules.filter((r) => r.enabled).length;
		let hits = 0;
		let total = 0;
		const add = (a: { hits: number; misses: number; bypass: number }) => {
			hits += a.hits;
			total += a.hits + a.misses + a.bypass;
		};
		for (const r of data.rules) add(r.analytics);
		if (data.unattributed) add(data.unattributed.analytics);
		// The whole zone where it could be read; else what the busiest paths add up to.
		const { current, previous } = data.comparison ?? { current: null, previous: null };
		const requests = current ? totalOf(current) : total;
		const before = previous ? totalOf(previous) : null;
		return {
			comparison: data.comparison,
			before,
			previousRatio: previous && before ? previous.hitRatio / 100 : null,
			rules: data.rules.length,
			active,
			hitRatio: current ? current.hitRatio : total ? Math.round((hits / total) * 1000) / 10 : 0,
			requests,
		};
	}, [data]);

	if (!zoneId) {
		return (
			<div className="flex h-full items-center justify-center p-6">
				<EmptyState
					icon={GlobeIcon}
					title="Select a zone"
					hint="Cache rules are zone-scoped — pick a zone from the selector in the top bar."
				/>
			</div>
		);
	}

	const versus = data ? `vs ${previousLabel(data.rangeHours)}` : "";
	const statCards: { label: string; value: string; icon: typeof AppsIcon; cls: string; hint?: ReactNode }[] = stats
		? [
			{ label: "Cache rules", value: String(stats.rules), icon: AppsIcon, cls: "bg-cf/15 text-cf" },
			{ label: "Active rules", value: String(stats.active), icon: KeyIcon, cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" },
			{ label: "Overall hit ratio", value: `${stats.hitRatio.toFixed(1)}%`, icon: GlobeIcon, cls: "bg-sky-500/15 text-sky-600 dark:text-sky-400", hint: stats.comparison && <><RateDelta current={stats.requests ? stats.hitRatio / 100 : null} previous={stats.previousRatio} upIs="good" /> {versus}</> },
			{ label: "Requests", value: stats.requests.toLocaleString(), icon: RefreshIcon, cls: "bg-violet-500/15 text-violet-600 dark:text-violet-400", hint: stats.comparison && <><Delta value={change(stats.requests, stats.before)} /> {versus}</> },
		]
		: [];

	return (
		<PageShell progress={cache.progress}>

			{cache.error && (
				<div role="alert" className={ALERT_ERROR}>
					{cache.error}
				</div>
			)}

			{/* Controls */}
			<div className="flex flex-wrap items-center gap-2">
				{/* Cloudflare's cache analytics only answers for 24h, 7d or 30d, so the shared
				    window snaps to one of those and the page says which. */}
				<span className="rounded-lg border border-zinc-200 px-2.5 py-2 text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
					{RANGE_OPTIONS.find(([value]) => value === rangeHours)?.[1] ?? `Last ${rangeHours}h`}
				</span>
				{data && (
					<span className="text-xs text-zinc-500 dark:text-zinc-400">
						Zone: <span className="font-medium">{data.zoneName}</span>
					</span>
				)}
			</div>

			{data && (
				<>
					{data.analyticsSource !== "path-graphql" && (
						<div className={`flex items-center gap-2 ${ALERT_WARN}`}>
							<AlertIcon size={16} className="shrink-0" />
							<span>
								{data.analyticsSource === "mock"
									? `Showing simulated data — real analytics unavailable: ${data.analyticsReason}.`
									: `No per-rule traffic: ${data.analyticsReason}.`}
							</span>
						</div>
					)}

					{/* Stats + health */}
					<StatGrid cols={5}>
						{statCards.map(({ label, value, icon, cls, hint }) => (
							<StatCard key={label} label={label} value={value} icon={icon} iconClass={cls} hint={hint} />
						))}
						{data.health && (
							<StatCard
								label="Cache health"
								value={`${data.health.ratio.toFixed(1)}%`}
								// The grade is a letter, not a glyph, so it takes the icon slot directly.
								icon={() => <span className="text-sm font-bold">{data.health?.grade}</span>}
								iconClass={GRADE_COLORS[data.health.grade] || "bg-zinc-500/10 text-zinc-500 dark:text-zinc-400"}
							/>
						)}
					</StatGrid>

					{data.zoneTotals && (
						<p className="text-xs text-zinc-500 dark:text-zinc-400">
							The rules, URL and unattributed figures below cover {data.zoneTotals.coveragePct.toFixed(1)}% of these requests: they come from the busiest 2,000 paths.
						</p>
					)}

					{data.comparison && <ComparisonCard comparison={data.comparison} rangeHours={data.rangeHours} />}

					{data.versioning.enabled && (
						<div className={CARD}>
							<h2 className={`mb-3 ${SECTION_TITLE}`}>Version Management</h2>
							<div className="flex flex-wrap gap-2 text-xs">
								{data.versioning.environments.map((env) => (
									<span key={env.name} className="rounded-md bg-zinc-200/70 px-2 py-1 font-medium text-zinc-700 dark:bg-zinc-700/50 dark:text-zinc-300">
										{env.name}{env.version !== null ? ` → v${env.version}` : ""}
									</span>
								))}
							</div>
							{data.versioning.versionZones.length > 0 && (
								<p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
									{data.versioning.versionZones.length} sibling version zone{data.versioning.versionZones.length === 1 ? "" : "s"} share this zone name — switch zones in the top bar to inspect a specific version.
								</p>
							)}
						</div>
					)}

					{data.timeseries && data.timeseries.length > 0 && (
						<TrendChart buckets={data.timeseries} rangeHours={data.rangeHours} />
					)}

					{data.insights.length > 0 && (
						<div className={CARD}>
							<h2 className={`mb-3 ${SECTION_TITLE}`}>Insights</h2>
							<ul className="space-y-1.5">
								{data.insights.map((insight, i) => (
									<li key={i} className="flex items-start gap-2 text-sm">
										<span className={insight.severity === "warn" ? "mt-0.5 shrink-0 text-amber-500" : "mt-0.5 shrink-0 text-sky-500"}>
											<AlertIcon size={14} />
										</span>
										<span className="text-zinc-700 dark:text-zinc-300">{insight.message}</span>
									</li>
								))}
							</ul>
						</div>
					)}

					{data.rules.length > 0 && (
						<UrlTester
							rules={data.rules}
							hosts={data.hosts}
							onResults={(results) => setTestRun(results ? { key: scopeKey, results } : null)}
						/>
					)}

					<div className="space-y-3">
						{data.rules.length === 0 ? (
							<EmptyState title="No cache rules" hint="This zone has none configured." />
						) : (
							data.rules.map((rule, i) => (
								<RuleCard
									key={rule.id || i}
									rule={rule}
									index={i}
									highlight={
										!testResults
											? null
											: testResults.winnerId === rule.id
												? "winner"
												: testResults.outcomes[rule.id] === "matched"
													? "matched"
													: testResults.outcomes[rule.id] === "unknown"
														? "unknown"
														: null
									}
								/>
							))
						)}
					</div>

					{data.unattributed && (
						<div className="rounded-xl border border-dashed border-zinc-300 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
							<div className="mb-2 flex items-center gap-2">
								<span className="font-medium">Unattributed traffic</span>
								<span className="text-xs text-zinc-500 dark:text-zinc-400">
									{data.unattributed.mixed
										? "no path-evaluable rule matched (includes traffic from unattributable rules)"
										: "matched no cache rule — zone default behavior applies"}
								</span>
							</div>
							<div className="space-y-1.5">
								<RatioBar analytics={data.unattributed.analytics} />
								<CountsLine analytics={data.unattributed.analytics} />
							</div>
						</div>
					)}
				</>
			)}
		</PageShell>
	);
}
