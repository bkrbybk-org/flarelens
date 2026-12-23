import { useCallback, useEffect, useMemo, useState } from "react";
import { SectionRefreshContext, type SectionRefresh } from "./hooks/useSectionRefresh";
import { fetchAccounts, fetchConfig } from "./api/client";
import type { CfAccount } from "./types";
import { ConnectPage } from "./components/connect/ConnectPage";
import { Dashboard } from "./features/access/Dashboard";
import { useAppLogins } from "./features/access/useAppLogins";
import { GroupsPage } from "./features/access/GroupsPage";
import { PolicyTesterPage } from "./features/access/PolicyTesterPage";
import { CachePage } from "./features/cache/CachePage";
import { FindingsPage } from "./features/findings/FindingsPage";
import { WafPage } from "./features/waf/WafPage";
import { WorkersPage } from "./features/workers/WorkersPage";
import { AccessUsagePage } from "./features/access-usage/AccessUsagePage";
import { WorkersAiPage } from "./features/workers-ai/WorkersAiPage";
import { AiGatewayPage } from "./features/ai-gateway/AiGatewayPage";
import { GatewayPage } from "./features/gateway/GatewayPage";
import { GatewayPoliciesPage } from "./features/gateway-policies/GatewayPoliciesPage";
import { TunnelMapPage } from "./features/tunnels/TunnelMapPage";
import { PqcPage } from "./features/pqc/PqcPage";
import { ZoneHealthPage } from "./features/zone-health/ZoneHealthPage";
import { DnsPage } from "./features/dns/DnsPage";
import { BotsPage } from "./features/bots/BotsPage";
import { RequestTracePage } from "./features/request/RequestTracePage";
import { CostPage } from "./features/cost/CostPage";
import { PolicyChangesPage } from "./features/changes/PolicyChangesPage";
import { AuditLogPage } from "./features/audit/AuditLogPage";
import { AiSecurityPage } from "./features/ai-security/AiSecurityPage";
import { ShieldsPage } from "./features/shields/ShieldsPage";
import { Sidebar, type AppVersion } from "./components/shell/Sidebar";
import { Topbar } from "./components/shell/Topbar";
import { PresentationBar } from "./components/shell/PresentationBar";
import { useAutoRefresh, usePresentation, usePresentationTextScale } from "./hooks/usePresentation";
import { HideNamesContext, useHideNamesPreference, useMaskEmails } from "./hooks/useHideNames";
import { loadRotation, saveRotation, usePageRotation, type RotationConfig } from "./hooks/usePageRotation";
import { CommandPalette } from "./components/shell/CommandPalette";
import { NameDialog } from "./components/shell/NameDialog";
import { AddAccountDialog } from "./components/shell/AddAccountDialog";
import { addExtraAccounts, clearExtraAccounts, listExtraAccounts, removeExtraAccount, type ExtraAccount } from "./lib/extraAccounts";
import { useHashSyncedState } from "./hooks/useHashParams";
import { usePrefs, type Theme } from "./hooks/usePrefs";
import { TIME_PRESETS, TIME_RANGE_ROUTES, useTimeRange } from "./hooks/useTimeRange";
import { useRoute, type Route } from "./hooks/useRoute";
import { useSession, type Session, type SessionMode } from "./hooks/useSession";
import { useZeroTrustData } from "./hooks/useZeroTrustData";
import { useZones } from "./hooks/useZones";
import type { RuleContext } from "./lib/rules";
import { clearSectionSnapshots } from "./lib/sectionSnapshot";
import { saveView } from "./lib/savedViews";

const THEME_CYCLE: Theme[] = ["dark", "light", "system"];

/** Default name offered in the "Save view" dialog: the page title plus its query params. */
function defaultViewName(title: string): string {
	const hash = window.location.hash;
	const q = hash.indexOf("?");
	if (q === -1) return title;
	const params = new URLSearchParams(hash.slice(q + 1));
	const parts = Array.from(params.entries()).map(([k, v]) => `${k}=${v}`);
	return parts.length ? `${title} (${parts.join(", ")})` : title;
}

/** Sections backed by the shared /api/data payload rather than their own loader. */
const DATA_ROUTES = new Set<Route>(["access", "groups", "access-tester", "findings"]);

const PAGE_TITLES: Record<Route, string> = {
	access: "Access Applications",
	groups: "Access Groups",
	waf: "WAF Analytics",
	cache: "Cache Rules",
	"ai-security": "AI Security",
	workers: "Workers Analytics",
	"access-usage": "Access Usage",
	"workers-ai": "Workers AI",
	"ai-gateway": "AI Gateway",
	request: "Investigate a Request",
	tunnels: "Tunnel Map",
	gateway: "Gateway Usage",
	"gateway-policies": "Gateway Policies",
	pqc: "PQC Readiness",
	"zone-health": "Zone Health",
	dns: "DNS Records",
	bots: "Rate Limits & Bots",
	cost: "Cost & Usage",
	findings: "Findings",
	audit: "Audit Log",
	changes: "Policy Changes",
	"access-tester": "Access Policy Tester",
	shields: "Page & API Shield",
};

export default function App() {
	const { session, connect, disconnect } = useSession();
	const { prefs, updatePrefs } = usePrefs();
	const [route, navigate] = useRoute();
	const timeRange = useTimeRange(prefs, updatePrefs, route);
	const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
	const [paletteOpen, setPaletteOpen] = useState(false);
	const [saveViewOpen, setSaveViewOpen] = useState(false);
	// Bumped after every save so the sidebar's own copy of the list (read once, on mount) picks
	// up a view saved from the top bar or the palette without a page reload.
	const [savedViewsVersion, setSavedViewsVersion] = useState(0);

	const onCycleTheme = useCallback(() => {
		updatePrefs({ theme: THEME_CYCLE[(THEME_CYCLE.indexOf(prefs.theme) + 1) % THEME_CYCLE.length] });
	}, [prefs.theme, updatePrefs]);

	// The mounted section registers what reloading means for it, so the top bar's Sync can
	// drive any section without App knowing how each one fetches. Exactly one section is
	// mounted at a time, so this is a single slot rather than a list.
	const [sectionRefresh, setSectionRefresh] = useState<SectionRefresh | null>(null);
	const registerRefresh = useCallback((next: SectionRefresh | null) => {
		setSectionRefresh((prev) => (next === null && prev === null ? prev : next));
	}, []);

	// The credential the operator signed in with — the deployment's own (server mode) or the
	// token pasted on the connect screen. Accounts added later carry their own token; switching to
	// one changes the session, never this, so switching back always has the original to return to.
	const [primary, setPrimary] = useState<{ token: string; mode: SessionMode } | null>(() =>
		session ? { token: session.token, mode: session.mode } : null,
	);
	const [extraAccounts, setExtraAccounts] = useState<ExtraAccount[]>(listExtraAccounts);
	const [addingAccount, setAddingAccount] = useState(false);

	// Disconnecting must not leave one customer's telemetry — or any added account's token — in
	// memory for whoever connects next on this browser.
	const handleDisconnect = useCallback(() => {
		clearSectionSnapshots();
		clearExtraAccounts();
		setExtraAccounts([]);
		setPrimary(null);
		disconnect();
	}, [disconnect]);

	const handleAuthError = handleDisconnect;

	const handleConfirmSaveView = useCallback(
		(name: string) => {
			if (session) saveView(session.accountId, name, window.location.hash || "#/");
			setSavedViewsVersion((v) => v + 1);
			setSaveViewOpen(false);
		},
		[session],
	);

	// Which credential model this deployment uses. Resolved once, before anything renders: in
	// server mode the worker holds the token and Cloudflare Access has already authenticated the
	// operator, so there is nothing to ask them for. A server-mode session is deliberately not
	// persisted — it is re-derived here on every load, and cannot outlive the Access session.
	const [bootstrapped, setBootstrapped] = useState(false);
	const [serverAccounts, setServerAccounts] = useState<{ id: string; name: string }[]>([]);
	const [appVersion, setAppVersion] = useState<AppVersion | undefined>(undefined);
	const [bootstrapError, setBootstrapError] = useState("");

	useEffect(() => {
		let cancelled = false;
		fetchConfig()
			.then((config) => {
				if (cancelled) return;
				setAppVersion(config.version);
				if (config.mode === "server") {
					const allowed = config.accounts || [];
					setServerAccounts(allowed);
					if (allowed.length === 1) {
						setPrimary({ token: "", mode: "server" });
						connect({ token: "", accountId: allowed[0].id, accountName: allowed[0].name, mode: "server" });
					} else if (allowed.length === 0) {
						setBootstrapError(
							config.accountsError ||
								"This deployment is configured for automatic sign-in, but no account is available to it.",
						);
					}
				}
			})
			.catch(() => {
				// A failed probe is not fatal: fall back to asking for a token.
			})
			.finally(() => !cancelled && setBootstrapped(true));
		return () => {
			cancelled = true;
		};
	}, [connect]);

	const data = useZeroTrustData(handleAuthError);
	const { load } = data;
	const zones = useZones();

	const sessionToken = session?.token;
	const sessionAccountId = session?.accountId;

	useEffect(() => {
		// `sessionToken` is empty in server mode, so the account id is what says "connected".
		if (sessionAccountId) {
			load(sessionToken || "", sessionAccountId);
		}
	}, [sessionToken, sessionAccountId, load]);

	// Zone list is only needed by zone-scoped features; fetch on first visit
	const ensureZones = zones.ensureLoaded;
	useEffect(() => {
		if (sessionAccountId && (route === "waf" || route === "cache" || route === "ai-security" || route === "request" || route === "bots")) {
			ensureZones(sessionToken || "", sessionAccountId);
		}
	}, [route, sessionToken, sessionAccountId, ensureZones]);

	// Accounts list powers the sidebar switcher (best-effort; single-account tokens skip it).
	// Server mode already has this list from fetchConfig() (config.accounts, held in
	// serverAccounts above) — calling fetchAccounts there too would be a second, redundant
	// upstream round trip for data the bootstrap call already returned. Only BYOT needs to ask.
	const [accounts, setAccounts] = useState<CfAccount[]>([]);
	// Listed with the primary credential, not the session's: while an added account is open the
	// session carries that account's token, and the list must not shrink to what it can see.
	const primaryToken = primary?.token;
	const primaryMode = primary?.mode;
	useEffect(() => {
		if (!primaryMode || primaryMode === "server") return;
		let cancelled = false;
		fetchAccounts(primaryToken || "")
			.then((result) => !cancelled && setAccounts(result))
			.catch(() => !cancelled && setAccounts([]));
		return () => {
			cancelled = true;
		};
	}, [primaryToken, primaryMode]);

	const baseAccounts: CfAccount[] = primaryMode === "server" ? serverAccounts : accounts;
	const sidebarAccounts = useMemo<CfAccount[]>(() => {
		const known = new Set(baseAccounts.map((a) => a.id));
		return [...baseAccounts, ...extraAccounts.filter((a) => !known.has(a.id)).map((a) => ({ id: a.id, name: a.name, added: true }))];
	}, [baseAccounts, extraAccounts]);

	/** One switch for the sidebar and the palette: an added account uses its own token. */
	const switchAccount = useCallback(
		(account: CfAccount) => {
			const extra = extraAccounts.find((a) => a.id === account.id);
			const isBase = baseAccounts.some((a) => a.id === account.id);
			if (extra && !isBase) {
				connect({ token: extra.token, accountId: extra.id, accountName: extra.name, mode: "byot" }, { persist: false });
			} else if (primary) {
				connect({ token: primary.token, accountId: account.id, accountName: account.name || account.id, mode: primary.mode });
			}
			zones.reset();
			updatePrefs({ wafZone: "", cacheZone: "", aiSecZone: "", botsZone: "" });
		},
		[extraAccounts, baseAccounts, primary, connect, zones, updatePrefs],
	);

	const removeAccount = useCallback(
		(id: string) => {
			setExtraAccounts(removeExtraAccount(id));
			// Leaving the account being viewed: go back to the first one the operator signed in with.
			if (session?.accountId === id && baseAccounts[0]) switchAccount(baseAccounts[0]);
		},
		[session?.accountId, baseAccounts, switchAccount],
	);

	// Deep-linkable zone for zone-scoped routes: #/waf?zone=… / #/cache?zone=…
	const activeZone =
		route === "waf"
			? prefs.wafZone
			: route === "cache"
				? prefs.cacheZone
				: route === "ai-security"
					? prefs.aiSecZone
					: route === "bots"
						? prefs.botsZone
						: "";
	useHashSyncedState(
		"zone",
		activeZone,
		(zoneId) => {
			if (route === "waf") updatePrefs({ wafZone: zoneId });
			else if (route === "cache") updatePrefs({ cacheZone: zoneId });
			else if (route === "ai-security") updatePrefs({ aiSecZone: zoneId });
			else if (route === "bots") updatePrefs({ botsZone: zoneId });
		},
		route,
	);

	// Referenced Zero Trust lists, by id. Every rule renderer reads them through ctx, so a rule
	// saying "Email in list …" resolves to a name and its entries wherever it is shown.
	const listMap = useMemo(
		() => Object.fromEntries((data.data?.lists || []).map((list) => [list.id, list])),
		[data.data?.lists],
	);

	// Login activity for the Applications table. Loaded only on that route: it is a separate
	// GraphQL dataset behind a different permission, and no other section reads it.
	const appLogins = useAppLogins();
	const loadAppLogins = appLogins.load;
	useEffect(() => {
		// Guard on the session, never on the token: in server mode the browser holds no
		// credential and `session.token` is deliberately the empty string, so a truthiness
		// check on it silently skips the fetch on exactly the deployment this app runs in.
		if (route !== "access" || !session) return;
		loadAppLogins(session.token, session.accountId);
	}, [route, session, loadAppLogins]);

	/**
	 * Applications carrying their 7-day login count.
	 *
	 * null, not 0, while the telemetry is unread or unreadable: a table full of zeros would
	 * claim nobody uses any of these applications, which is a different statement entirely.
	 */
	const appsWithLogins = useMemo(() => {
		const apps = data.data?.apps || [];
		if (!appLogins.loaded || appLogins.error) {
			return apps.map((app) => ({ ...app, logins_7d: null }));
		}
		return apps.map((app) => ({ ...app, logins_7d: appLogins.byApp[app.id] ?? 0 }));
	}, [data.data?.apps, appLogins.loaded, appLogins.error, appLogins.byApp]);

	const ctx = useMemo<RuleContext>(
		() => ({
			groupName: (id) => data.groupMap[id] || id,
			idpName: (id) => data.idpMap[id] || id,
			list: (id) => listMap[id],
		}),
		[data.groupMap, data.idpMap, listMap],
	);

	// Presentation mode (full screen, no sidebar or top bar) and the auto-refresh a booth screen
	// needs. The refresh is whatever the mounted section registered — the same thing Sync does.
	const presentation = usePresentation();
	const currentRefresh = session && DATA_ROUTES.has(route) ? () => load(session.token, session.accountId) : sectionRefresh?.reload;
	const refreshing = DATA_ROUTES.has(route) ? data.loading : (sectionRefresh?.loading ?? false);
	const [autoRefreshMs, setAutoRefreshMs] = useState(0);
	useAutoRefresh(presentation.active ? autoRefreshMs : 0, currentRefresh, refreshing);
	const [textScale, setTextScale] = usePresentationTextScale(presentation.active);
	const [hideNames, setHideNames] = useHideNamesPreference();
	useMaskEmails(presentation.active && hideNames);
	// Page rotation: an unattended screen loops through chosen pages. Only while presenting —
	// leaving full screen, by any means, stops it.
	const [rotationConfig, setRotationConfig] = useState<RotationConfig>(loadRotation);
	const [rotating, setRotating] = useState(false);
	const [rotationPaused, setRotationPaused] = useState(false);
	if (!presentation.active && rotating) setRotating(false);
	const rotation = usePageRotation({ running: presentation.active && rotating, paused: rotationPaused, config: rotationConfig, route, navigate });
	const startRotation = (config: RotationConfig) => {
		saveRotation(config);
		setRotationConfig(config);
		setRotationPaused(false);
		setRotating(true);
		if (!config.routes.includes(route)) navigate(config.routes[0]);
	};

	// "Updated hh:mm" on the presentation bar: stamped each time a load finishes.
	const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
	const [wasRefreshing, setWasRefreshing] = useState(refreshing);
	if (wasRefreshing !== refreshing) {
		setWasRefreshing(refreshing);
		if (!refreshing) setUpdatedAt(new Date());
	}

	const handleConnect = useCallback((next: Session) => {
		setPrimary({ token: next.token, mode: next.mode });
		connect(next);
	}, [connect]);

	if (!bootstrapped) {
		return (
			<div className="flex min-h-dvh items-center justify-center p-4 text-sm text-zinc-500 dark:text-zinc-400">
				Connecting…
			</div>
		);
	}

	if (!session) {
		return (
			<ConnectPage
				onConnect={handleConnect}
				serverAccounts={serverAccounts}
				serverError={bootstrapError}
				onPickServerAccount={(account) => {
					setPrimary({ token: "", mode: "server" });
					connect({ token: "", accountId: account.id, accountName: account.name, mode: "server" });
				}}
			/>
		);
	}

	return (
		<HideNamesContext value={presentation.active && hideNames}>
		<SectionRefreshContext value={registerRefresh}>
		<div className="flex h-dvh overflow-hidden">
			{!presentation.active && (
			<Sidebar
				accountId={session.accountId}
				accounts={sidebarAccounts}
				onSwitchAccount={switchAccount}
				onAddAccount={() => setAddingAccount(true)}
				onRemoveAccount={removeAccount}
				route={route}
				onNavigate={navigate}
				collapsed={prefs.sidebarCollapsed}
				onToggleCollapsed={() => updatePrefs({ sidebarCollapsed: !prefs.sidebarCollapsed })}
				version={appVersion}
				mobileOpen={mobileMenuOpen}
				onMobileClose={() => setMobileMenuOpen(false)}
				savedViewsVersion={savedViewsVersion}
			/>
			)}
			{/* min-h-0 is load-bearing: a flex item defaults to min-height:auto, so without it this
			    column grows to fit its content instead of being bounded by the h-dvh shell. The
			    page inside then never becomes the scroll container — the shell's overflow-hidden
			    box scrolls instead, which drags the sidebar and top bar out of view. */}
			<div className="flex min-h-0 min-w-0 flex-1 flex-col">
				{presentation.active ? (
					<PresentationBar
						title={PAGE_TITLES[route]}
						accountName={session.accountName || session.accountId}
						windowLabel={TIME_RANGE_ROUTES.has(route) ? TIME_PRESETS.find((p) => p.key === timeRange.preset)?.label : undefined}
						updatedAt={updatedAt}
						refreshing={refreshing}
						autoRefreshMs={autoRefreshMs}
						onAutoRefresh={setAutoRefreshMs}
						textScale={textScale}
						onTextScale={setTextScale}
						hideNames={hideNames}
						onHideNames={setHideNames}
						onRefresh={currentRefresh}
						onExit={presentation.exit}
						rotation={{
							config: rotationConfig,
							running: rotating,
							paused: rotationPaused,
							next: rotation.next,
							secondsLeft: rotation.secondsLeft,
							position: rotationConfig.routes.indexOf(route) + 1,
							onStart: startRotation,
							onPause: () => setRotationPaused(true),
							onResume: () => setRotationPaused(false),
							onStop: () => setRotating(false),
						}}
					/>
				) : (
				<Topbar
					title={PAGE_TITLES[route]}
					theme={prefs.theme}
					onCycleTheme={onCycleTheme}
					onOpenPalette={() => setPaletteOpen(true)}
					onSaveView={() => setSaveViewOpen(true)}
					// Applications, Groups and Findings all read the same /api/data payload, so they
					// share App's loader; every other section registers its own.
					onSync={
						DATA_ROUTES.has(route)
							? () => load(session.token, session.accountId)
							: sectionRefresh?.reload
					}
					syncing={DATA_ROUTES.has(route) ? data.loading : (sectionRefresh?.loading ?? false)}
					showSync={DATA_ROUTES.has(route) || sectionRefresh !== null}
					zonePicker={
						route === "waf"
							? {
								zones: zones.zones,
								value: prefs.wafZone,
								onChange: (zoneId) => updatePrefs({ wafZone: zoneId }),
								loading: zones.loading,
								accountWideLabel: "Account (all zones)",
							}
							: route === "cache"
								? {
									zones: zones.zones,
									value: prefs.cacheZone,
									onChange: (zoneId) => updatePrefs({ cacheZone: zoneId }),
									loading: zones.loading,
								}
								: route === "ai-security"
									? {
										zones: zones.zones,
										value: prefs.aiSecZone,
										onChange: (zoneId) => updatePrefs({ aiSecZone: zoneId }),
										loading: zones.loading,
										// The aggregation fans out across every visible zone when none is
										// picked, which is the useful default for "is anything wrong".
										accountWideLabel: "Account (all zones)",
									}
									: route === "bots"
										? {
											zones: zones.zones,
											value: prefs.botsZone,
											onChange: (zoneId) => updatePrefs({ botsZone: zoneId }),
											loading: zones.loading,
											accountWideLabel: "Account (all zones)",
										}
										: undefined
					}
					rangePicker={
						TIME_RANGE_ROUTES.has(route) ? { value: timeRange.preset, onChange: timeRange.setPreset } : undefined
					}
					onDisconnect={handleDisconnect}
					mode={session.mode}
					onMobileMenu={() => setMobileMenuOpen(true)}
					onPresent={() => void presentation.enter()}
				/>
				)}
				{/* `relative` is load-bearing. `overflow` does not create a containing block, so an
				    absolutely positioned descendant with no positioned ancestor — every `sr-only`
				    label, and icons inside inputs — anchors to the initial containing block instead
				    of the scroller. Deep in a long page those sit thousands of pixels down, which
				    stretches <html> and makes the whole document scrollable: the sidebar and top bar
				    then slide away with the content. */}
				<main className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
					{route === "access" && (
						<Dashboard
							apps={appsWithLogins}
							loginsError={appLogins.error}
							idpCount={data.data?.idps.length || 0}
							loading={data.loading}
							error={data.error}
							progress={data.progress}
							ctx={ctx}
							reusableMap={data.reusableMap}
							prefs={prefs}
							updatePrefs={updatePrefs}
						/>
					)}
					{route === "groups" && (
						<GroupsPage
							groups={data.data?.groups || []}
							groupsError={data.data?.groups_error || false}
							apps={data.data?.apps || []}
							reusableMap={data.reusableMap}
							reusablePolicies={data.data?.reusable_policies || []}
							reusablePoliciesError={data.data?.reusable_policies_error || false}
							policyColumnVisibility={prefs.policyColumnVisibility}
							policyColumnOrder={prefs.policyColumnOrder}
							onPrefsChange={updatePrefs}
							loading={data.loading}
							error={data.error}
							progress={data.progress}
							ctx={ctx}
						/>
					)}
					{route === "access-tester" && (
						<PolicyTesterPage
							apps={data.data?.apps || []}
							groups={data.data?.groups || []}
							lists={data.data?.lists || []}
							idps={data.data?.idps || []}
							reusableMap={data.reusableMap}
							ctx={ctx}
							loading={data.loading}
							error={data.error}
							progress={data.progress}
						/>
					)}
					{route === "waf" && <WafPage session={session} zoneId={prefs.wafZone} timeRange={timeRange} onAuthError={handleDisconnect} />}
					{route === "cache" && <CachePage session={session} zoneId={prefs.cacheZone} timeRange={timeRange} onAuthError={handleDisconnect} />}
					{route === "ai-security" && (
						<AiSecurityPage session={session} zoneId={prefs.aiSecZone} timeRange={timeRange} onAuthError={handleDisconnect} />
					)}
					{route === "workers" && <WorkersPage session={session} timeRange={timeRange} onAuthError={handleDisconnect} />}
					{route === "access-usage" && <AccessUsagePage session={session} timeRange={timeRange} onAuthError={handleDisconnect} />}
					{route === "workers-ai" && <WorkersAiPage session={session} timeRange={timeRange} onAuthError={handleDisconnect} />}
					{route === "ai-gateway" && <AiGatewayPage session={session} timeRange={timeRange} onAuthError={handleDisconnect} />}
					{route === "request" && <RequestTracePage session={session} zones={zones.zones} onAuthError={handleDisconnect} />}
					{route === "changes" && <PolicyChangesPage key={session.accountId} session={session} onAuthError={handleDisconnect} />}
					{route === "tunnels" && <TunnelMapPage session={session} onAuthError={handleDisconnect} />}
					{route === "gateway" && <GatewayPage session={session} timeRange={timeRange} onAuthError={handleDisconnect} />}
					{route === "gateway-policies" && <GatewayPoliciesPage session={session} onAuthError={handleDisconnect} />}
					{route === "pqc" && <PqcPage session={session} onAuthError={handleDisconnect} />}
					{route === "zone-health" && <ZoneHealthPage session={session} onAuthError={handleDisconnect} />}
					{route === "dns" && <DnsPage session={session} onAuthError={handleDisconnect} />}
					{route === "bots" && <BotsPage session={session} zoneId={prefs.botsZone} onAuthError={handleDisconnect} />}
					{route === "shields" && <ShieldsPage session={session} onAuthError={handleDisconnect} />}
					{route === "cost" && (
						<CostPage
							session={session}
							timeRange={timeRange}
							prefs={prefs}
							updatePrefs={updatePrefs}
							onAuthError={handleDisconnect}
						/>
					)}
					{route === "audit" && <AuditLogPage session={session} timeRange={timeRange} onAuthError={handleDisconnect} />}
					{route === "findings" && (
						<FindingsPage
							session={session}
							apps={data.data?.apps || []}
							groups={data.data?.groups || []}
							reusableMap={data.reusableMap}
							loading={data.loading}
							error={data.error}
							progress={data.progress}
							onNavigate={(href) => {
								window.location.hash = href.replace(/^#/, "");
							}}
							onAuthError={handleDisconnect}
						/>
					)}
				</main>
			</div>
		</div>
		{addingAccount && (
			<AddAccountDialog
				knownIds={new Set(sidebarAccounts.map((a) => a.id))}
				onCancel={() => setAddingAccount(false)}
				onAdd={(added) => {
					setExtraAccounts(addExtraAccounts(added));
					setAddingAccount(false);
					// Opened straight from what was just added: switchAccount reads the list from state,
					// which has not caught up yet, and would fall back to the primary token.
					const first = added.find((a) => !baseAccounts.some((b) => b.id === a.id));
					if (first) {
						connect({ token: first.token, accountId: first.id, accountName: first.name, mode: "byot" }, { persist: false });
						zones.reset();
						updatePrefs({ wafZone: "", cacheZone: "", aiSecZone: "", botsZone: "" });
					}
				}}
			/>
		)}
		<CommandPalette
			open={paletteOpen}
			onOpenChange={setPaletteOpen}
			route={route}
			onNavigate={navigate}
			accounts={sidebarAccounts}
			accountId={session.accountId}
			onSwitchAccount={switchAccount}
			theme={prefs.theme}
			onSetTheme={(theme) => updatePrefs({ theme })}
			collapsed={prefs.sidebarCollapsed}
			onToggleCollapsed={() => updatePrefs({ sidebarCollapsed: !prefs.sidebarCollapsed })}
			onRefresh={
				DATA_ROUTES.has(route) ? () => load(session.token, session.accountId) : sectionRefresh?.reload
			}
			refreshing={DATA_ROUTES.has(route) ? data.loading : (sectionRefresh?.loading ?? false)}
			showRefresh={DATA_ROUTES.has(route) || sectionRefresh !== null}
			onDisconnect={handleDisconnect}
			onSaveView={() => setSaveViewOpen(true)}
			onPresent={() => void presentation.enter()}
		/>
		{saveViewOpen && (
			<NameDialog
				title="Save view"
				initialValue={defaultViewName(PAGE_TITLES[route])}
				confirmLabel="Save"
				onCancel={() => setSaveViewOpen(false)}
				onConfirm={handleConfirmSaveView}
			/>
		)}
		</SectionRefreshContext>
		</HideNamesContext>
	);
}
