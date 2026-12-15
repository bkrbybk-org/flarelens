import { useEffect, useState } from "react";
import { ApiError, fetchTunnelHistories, fetchTunnelHistory } from "../../api/client";
import { ALERT_WARN, MUTED } from "../../lib/ui";
import { relativeTime } from "../../lib/waf/format";

/** Mirrors src/lib/tunnel-history.ts. */
export interface TunnelActor {
	label: string;
	type: string;
	context: string;
}

export interface TunnelHistory {
	createdAt: string | null;
	createdBy: TunnelActor | null;
	createdByNote?: string;
	firstActivity?: { time: string; actor: TunnelActor; description: string };
	lastChange: { time: string; actor: TunnelActor; description: string } | null;
	changes: number;
	changesTruncated: boolean;
	searchedSince: string;
}

type State = { status: "loading" } | { status: "error"; message: string } | { status: "loaded"; history: TunnelHistory };

const VIA: Record<string, string> = { dash: "dashboard", api_token: "API token", api_key: "API key", oauth: "OAuth", oauth_client: "OAuth" };

/** "alice@example.com (dashboard)": who, and how the change arrived. */
export function actorText(actor: TunnelActor): string {
	const via = VIA[actor.context] ?? actor.context;
	return via ? `${actor.label} (${via})` : actor.label;
}

/** "2 minutes after creation", or the date when the creation time is unknown. */
function minutesAfter(createdAt: string | null, time: string): string {
	const gap = createdAt ? Math.round((Date.parse(time) - Date.parse(createdAt)) / 60_000) : NaN;
	if (!Number.isFinite(gap)) return day(time);
	if (gap <= 0) return "at creation";
	return `${gap} ${gap === 1 ? "minute" : "minutes"} after creation`;
}

function day(iso: string): string {
	const d = new Date(iso);
	return Number.isFinite(d.getTime()) ? d.toLocaleDateString() : iso;
}

export type HistoriesState = { status: "loading" } | { status: "error"; message: string } | { status: "loaded"; histories: Record<string, TunnelHistory> };

/**
 * Every tunnel's history in one read, for the tunnel list. `requestKey` names what is loaded —
 * null loads nothing — and a new key reloads; a result for an older key reads as loading.
 */
export function useTunnelHistories(token: string, accountId: string, requestKey: string | null): HistoriesState {
	const [state, setState] = useState<{ key: string; value: HistoriesState } | null>(null);
	useEffect(() => {
		if (!requestKey) return;
		let live = true;
		fetchTunnelHistories<{ histories: Record<string, TunnelHistory> }>(token, accountId).then(
			(result) => live && setState({ key: requestKey, value: { status: "loaded", histories: result.histories } }),
			(err: unknown) => live && setState({ key: requestKey, value: { status: "error", message: err instanceof ApiError ? err.message : "The audit log could not be read." } }),
		);
		return () => {
			live = false;
		};
	}, [token, accountId, requestKey]);
	return state && state.key === requestKey ? state.value : { status: "loading" };
}

/** One line for the tunnel list: who made it, and the latest change. */
export function TunnelHistoryLine({ history }: { history: TunnelHistory }) {
	const creator = history.createdBy ? history.createdBy.label : history.firstActivity ? `unknown (first activity: ${history.firstActivity.actor.label})` : "unknown";
	return (
		<span className={`block w-full truncate text-xs ${MUTED}`} title={history.createdByNote}>
			Created by {creator}
			{history.lastChange ? ` · changed ${relativeTime(history.lastChange.time)} by ${history.lastChange.actor.label}` : ` · no change since ${day(history.searchedSince)}`}
		</span>
	);
}

/**
 * Who created the tunnel and who last changed it. Cloudflare's tunnel API names neither, so this
 * reads the account audit log. The page's one read for all tunnels is passed in as `history`
 * (or `pending` while it runs); without either, this tunnel alone is read when the drawer opens.
 */
export function TunnelHistorySection({ tunnelId, token, accountId, history, pending }: { tunnelId: string; token: string; accountId: string; history?: TunnelHistory; pending?: boolean }) {
	const [state, setState] = useState<State>({ status: "loading" });
	const own = !history && !pending;

	useEffect(() => {
		if (!own) return;
		// Mounted per tunnel (keyed by id), so it starts in "loading" and needs no reset here.
		let live = true;
		fetchTunnelHistory<TunnelHistory>(token, accountId, tunnelId).then(
			(result) => live && setState({ status: "loaded", history: result }),
			(err: unknown) => live && setState({ status: "error", message: err instanceof ApiError ? err.message : "The audit log could not be read." }),
		);
		return () => {
			live = false;
		};
	}, [own, tunnelId, token, accountId]);

	if (history) return <TunnelHistoryView history={history} />;
	if (pending || state.status === "loading") return <p className={`text-xs ${MUTED}`}>Reading the audit log for who created and changed this tunnel…</p>;
	if (state.status === "error") return <p className={`${ALERT_WARN} !px-3 !py-2 text-xs`}>Who created and changed this tunnel is unknown: {state.message}.</p>;
	return <TunnelHistoryView history={state.history} />;
}

function TunnelHistoryView({ history }: { history: TunnelHistory }) {
	return (
		<dl className="space-y-1.5" aria-label="Tunnel history">
			<div className="flex justify-between gap-3 text-sm">
				<dt className={`shrink-0 ${MUTED}`}>Created by</dt>
				<dd className="min-w-0 break-words text-right">
					{history.createdBy ? (
						actorText(history.createdBy)
					) : (
						<>
							<span className={MUTED}>Unknown. {history.createdByNote}</span>
							{history.firstActivity && (
								<span className="block text-xs">
									First activity: {actorText(history.firstActivity.actor)}, {minutesAfter(history.createdAt, history.firstActivity.time)} ({history.firstActivity.description})
								</span>
							)}
						</>
					)}
				</dd>
			</div>
			<div className="flex justify-between gap-3 text-sm">
				<dt className={`shrink-0 ${MUTED}`}>Last changed</dt>
				<dd className="min-w-0 break-words text-right">
					{history.lastChange ? (
						<>
							{actorText(history.lastChange.actor)}, {relativeTime(history.lastChange.time)}
							<span className={`block text-xs ${MUTED}`}>
								{history.lastChange.description} · {history.changes.toLocaleString()}
								{history.changesTruncated ? "+" : ""} {history.changes === 1 ? "change" : "changes"} since {day(history.searchedSince)}
							</span>
						</>
					) : (
						<span className={MUTED}>No change since {day(history.searchedSince)}</span>
					)}
				</dd>
			</div>
		</dl>
	);
}
