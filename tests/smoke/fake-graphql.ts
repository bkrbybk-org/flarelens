/**
 * A small stand-in for Cloudflare's GraphQL analytics API.
 *
 * It answers any query by its shape: whatever fields are selected come back, with a value chosen
 * by field name. A page can add a panel without a fixture being written for it, and a field this
 * file has no value for is an error naming it, rather than a silent `null`.
 */
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
interface Field {
	name: string;
	alias: string;
	args: string;
	children: Field[];
}

function parse(query: string): Field[] {
	const tokens: string[] = query.match(/"[^"]*"|[A-Za-z_$][\w$]*|[{}():]|[^\s{}():"A-Za-z_$]+/g) ?? [];
	let i = tokens.indexOf("{");
	const args = (): string => {
		if (tokens[i] !== "(") return "";
		const start = i;
		let depth = 0;
		do {
			if (tokens[i] === "(") depth++;
			if (tokens[i] === ")") depth--;
			i++;
		} while (depth > 0);
		return tokens.slice(start + 1, i - 1).join(" ");
	};
	const selection = (): Field[] => {
		const fields: Field[] = [];
		i++; // {
		while (tokens[i] !== "}") {
			if (i >= tokens.length) throw new Error("unbalanced query");
			let name = tokens[i++];
			const alias = name;
			if (tokens[i] === ":") {
				name = tokens[i + 1];
				i += 2;
			}
			const fieldArgs = args();
			fields.push({ name, alias, args: fieldArgs, children: tokens[i] === "{" ? selection() : [] });
		}
		i++; // }
		return fields;
	};
	return selection();
}

const HOUR = 3_600_000;
const at = (i: number, step: number) => new Date(Math.floor(Date.now() / step - i) * step).toISOString().replace(".000Z", "Z");
const cycle = (...values: Json[]) => (i: number) => values[i % values.length];

/** By field name. `i` is the row number; row 0 is the newest. */
const SCALARS: Record<string, (i: number) => Json> = {
	count: (i) => 400 - i * 7,
	sampleInterval: () => 1,
	datetime: (i) => at(i, HOUR),
	datetimeHour: (i) => at(i, HOUR),
	datetimeSixHours: (i) => at(i, 6 * HOUR),
	datetimeFifteenMinutes: (i) => at(i, HOUR / 4),
	datetimeFiveMinutes: (i) => at(i, HOUR / 12),
	datetimeMinute: (i) => at(i, HOUR / 60),
	date: (i) => at(i, 24 * HOUR).slice(0, 10),
	// WAF and HTTP requests
	action: cycle("block", "managed_challenge", "log"),
	securityAction: cycle("block", "unknown"),
	clientCountryName: cycle("TH", "SG", "US"),
	clientIP: cycle("192.0.2.10", "198.51.100.7"),
	clientAsn: cycle("64496", "64497"),
	clientASNDescription: cycle("EXAMPLE-NET", "EXAMPLE-ISP"),
	clientRequestHTTPHost: cycle("www.example.com", "api.example.com"),
	clientRequestPath: cycle("/login", "/assets/app.js", "/api/orders"),
	clientRequestHTTPMethodName: cycle("POST", "GET"),
	edgeResponseStatus: cycle(403, 200),
	securitySource: cycle("firewallCustom", ""),
	rayName: (i) => `9a0000000000${String(i).padStart(4, "0")}`,
	ruleId: cycle("a".repeat(32), "b".repeat(32)),
	source: cycle("firewallCustom", "firewallManaged"),
	cacheStatus: cycle("hit", "miss", "dynamic"),
	requests: (i) => 900 - i * 11,
	cachedRequests: (i) => 300 - i * 5,
	clientSSLKeyExchangeGroup: cycle("X25519MLKEM768", "X25519"),
	// AI Security
	description: cycle("Log prompts"),
	key: cycle("ruleset_version"),
	value: cycle("1"),
	// Access, Gateway
	appId: cycle("app-wiki", "app-shop"),
	identityProvider: cycle("idp-okta"),
	isSuccessfulLogin: cycle(1, 1, 0),
	country: cycle("TH", "SG"),
	resolverDecision: cycle("allowedOnNoPolicyMatch", "blockedByCategory"),
	categoryNames: cycle("Technology", "Malware"),
	policyName: cycle("Block malware", ""),
	httpHost: cycle("example.net", "example.org"),
	// Workers, Workers AI
	scriptName: cycle("checkout-worker", "image-worker"),
	errors: (i) => i % 4,
	subrequests: (i) => 50 + i,
	cpuTimeP50: (i) => 1200 + i * 10,
	modelId: cycle("@cf/meta/example-model", "@cf/example/embedder"),
	requestSource: cycle("binding", "rest"),
	errorCode: cycle(0, 0, 3040),
	totalNeurons: (i) => 120 + i,
	totalInputTokens: (i) => 5000 + i,
	totalOutputTokens: (i) => 900 + i,
	totalInferenceTimeMs: (i) => 3000 + i,
	// AI Gateway
	gateway: cycle("prod-gateway", "lab-gateway"),
	provider: cycle("workers-ai", "openai"),
	model: cycle("example-large", "example-small"),
	userAgent: cycle("example-sdk/1.0"),
	statusCode: cycle(200, 200, 424, 429),
	cached: cycle(0, 1),
	rateLimited: cycle(0),
	requestId: (i) => `req-${i}`,
	durationMs: (i) => 800 + i * 20,
	durationMsP50: () => 700,
	durationMsP95: () => 2100,
	tokensIn: (i) => 4000 + i,
	tokensOut: (i) => 800 + i,
	erroredRequests: (i) => i % 3,
	cost: (i) => 0.4 + i / 100,
	users: () => 5,
	sessions: () => 9,
	cacheReadTokens: () => 500,
	contextTokens: () => 5000,
	requestsWithCacheRead: () => 12,
	metadataKey: cycle("team", "user"),
	metadataValue: cycle("platform", "support"),
	metadataKeys: () => ["team", "user"],
	metadataValues: () => ["platform"],
};

const names = (list: string) => list.split(" ");
/** What schema introspection reports. Types not listed here do not exist. */
const TYPES: Record<string, string[]> = {
	account: names("aiGatewayRequestsAdaptiveGroups aiGatewayErrorsAdaptiveGroups aiGatewayCacheAdaptiveGroups"),
	aiGatewayRequestsAdaptiveGroups: names("count dimensions sum quantiles uniq"),
	"aiGatewayRequestsAdaptiveGroups.dimensions": names(
		"datetime datetimeFifteenMinutes datetimeHour date gateway model provider statusCode rateLimited requestId durationMs cached userAgent metadataKey metadataValue metadataKeys metadataValues",
	),
	"aiGatewayRequestsAdaptiveGroups.sum": names("tokensIn tokensOut cachedRequests erroredRequests cost cacheReadTokens contextTokens requestsWithCacheRead"),
	"aiGatewayRequestsAdaptiveGroups.quantiles": names("durationMsP50 durationMsP95"),
	"aiGatewayRequestsAdaptiveGroups.uniq": names("users sessions"),
	aiGatewayErrorsAdaptiveGroups: names("count dimensions"),
	aiGatewayCacheAdaptiveGroups: names("count dimensions"),
	"aiGatewayCacheAdaptiveGroups.dimensions": names("cacheStatus"),
	zone: names("httpRequestsAdaptiveGroups httpRequestsAdaptive firewallEventsAdaptive"),
	httpRequestsAdaptiveGroups: names("count dimensions"),
	"httpRequestsAdaptiveGroups.dimensions": names(
		"datetimeFifteenMinutes datetimeHour date clientRequestHTTPHost clientSSLKeyExchangeGroup webAssetsLabelsManaged firewallForAiInjectionScore firewallForAiPiiCategories firewallForAiUnsafeTopicCategories",
	),
	httpRequestsAdaptive: names(
		"datetime rayName clientIP clientCountryName clientRequestHTTPHost clientRequestPath userAgent webAssetsLabelsManaged firewallForAiInjectionScore firewallForAiPiiCategories firewallForAiUnsafeTopicCategories",
	),
	firewallEventsAdaptive: names("datetime rayName ruleId action source description metadata"),
};
const AI_FILTERS = names(
	"datetime_geq datetime_leq rayName webAssetsLabelsManaged webAssetsLabelsManaged_has webAssetsLabelsManaged_hasany firewallForAiInjectionScore_geq firewallForAiInjectionScore_leq firewallForAiInjectionScore_lt firewallForAiInjectionScore_gt firewallForAiPiiCategories_neq firewallForAiPiiCategories_hasany firewallForAiPiiCategories_notEmpty firewallForAiUnsafeTopicCategories_neq firewallForAiUnsafeTopicCategories_hasany",
);
Object.assign(SCALARS, {
	webAssetsLabelsManaged: () => ["cf-llm"],
	firewallForAiInjectionScore: cycle(12, 80),
	firewallForAiPiiCategories: cycle(["EMAIL_ADDRESS"], []),
	firewallForAiUnsafeTopicCategories: cycle([], ["S1"]),
} satisfies Record<string, (i: number) => Json>);

function introspect(type: string): Json {
	if (type.endsWith("Filter")) return { inputFields: AI_FILTERS.map((name) => ({ name })) };
	const fields = TYPES[type];
	if (!fields) return null;
	return {
		fields: fields.map((name) => ({
			name,
			type: { kind: TYPES[name] || TYPES[`${type}.${name}`] ? "OBJECT" : "SCALAR", name: TYPES[`${type}.${name}`] ? `${type}.${name}` : name, ofType: null },
			args: [{ name: "filter", type: { kind: "INPUT_OBJECT", name: `${name}Filter`, ofType: null } }],
		})),
	};
}

const isTime = (f: Field) => f.children.some((c) => c.name === "dimensions" && c.children.some((d) => /^date/.test(d.name)));

function row(fields: Field[], i: number): Json {
	return Object.fromEntries(
		fields.map((f): [string, Json] => {
			if (f.name === "metadata" && f.children.length) return [f.alias, [row(f.children, i)]];
			if (f.children.length) return [f.alias, row(f.children, i)];
			const value = SCALARS[f.name];
			if (!value) throw new Error(`fake-graphql has no value for the field "${f.name}"; add it to SCALARS`);
			return [f.alias, value(i)];
		}),
	);
}

function dataset(f: Field): Json {
	const rows = /limit\s*:\s*1$/.test(f.args.trim()) ? 1 : isTime(f) ? 24 : 6;
	const list = Array.from({ length: rows }, (_, i) => row(f.children, i));
	return /_ASC/.test(f.args) ? list.reverse() : list;
}

export function answerGraphql(query: string, variables: Record<string, unknown> = {}): Json {
	return Object.fromEntries(
		parse(query).map((root): [string, Json] => {
			if (root.name === "__type") return ["__type", introspect(/"([^"]+)"/.exec(root.args)?.[1] ?? String(variables.name))];
			if (root.name !== "viewer") throw new Error(`fake-graphql does not know the root field "${root.name}"`);
			// viewer { zones|accounts { <datasets> } }
			return ["viewer", Object.fromEntries(root.children.map((scope): [string, Json] => [scope.alias, [Object.fromEntries(scope.children.map((d) => [d.alias, dataset(d)]))]]))];
		}),
	);
}
