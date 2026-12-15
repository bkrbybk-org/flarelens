import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TunnelHistoryLine, TunnelHistorySection, actorText, type TunnelHistory } from "../../web/src/features/tunnels/TunnelHistory";

const TUNNEL_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const reply = (body: unknown, status = 200) =>
	vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

afterEach(() => vi.unstubAllGlobals());

describe("TunnelHistorySection", () => {
	it("names who created the tunnel and who last changed it, and how", async () => {
		const fetchMock = reply({
			success: true,
			result: {
				createdAt: "2026-11-15T08:40:40Z",
				createdBy: { label: "alice@example.com", type: "user", context: "api_token" },
				lastChange: { time: new Date(Date.now() - 3 * 86400_000).toISOString(), actor: { label: "carol@example.com", type: "user", context: "dash" }, description: "Update Tunnel configuration" },
				changes: 22,
				changesTruncated: false,
				searchedSince: "2026-11-15T08:39:40Z",
			},
		});
		vi.stubGlobal("fetch", fetchMock);
		render(<TunnelHistorySection tunnelId={TUNNEL_ID} token="t" accountId="11111111111111111111111111111111" />);
		await waitFor(() => expect(screen.getByText("alice@example.com (API token)")).toBeInTheDocument());
		expect(screen.getByText(/carol@example\.com \(dashboard\), 3d ago/)).toBeInTheDocument();
		expect(screen.getByText(/Update Tunnel configuration · 22 changes since/)).toBeInTheDocument();
		expect(String((fetchMock.mock.calls as unknown as unknown[][])[0][0])).toContain(`/api/tunnels/${TUNNEL_ID}/history?account_id=`);
	});

	it("says why the creator is unknown, and when nothing changed", async () => {
		vi.stubGlobal(
			"fetch",
			reply({
				success: true,
				result: { createdAt: "2023-01-01T00:00:00Z", createdBy: null, createdByNote: "Created before the audit log's 18-month reach.", lastChange: null, changes: 0, changesTruncated: false, searchedSince: "2025-06-20T00:00:00Z" },
			}),
		);
		render(<TunnelHistorySection tunnelId={TUNNEL_ID} token="t" accountId="11111111111111111111111111111111" />);
		await waitFor(() => expect(screen.getByText(/Unknown\. Created before the audit log's 18-month reach\./)).toBeInTheDocument());
		expect(screen.getByText(/No change since/)).toBeInTheDocument();
	});

	it("shows a first activity as a lead, not as the creator", async () => {
		vi.stubGlobal(
			"fetch",
			reply({
				success: true,
				result: {
					createdAt: "2026-08-25T10:08:47Z",
					createdBy: null,
					createdByNote: "No tunnel create was found in the audit log around its creation time.",
					firstActivity: { time: "2026-08-25T10:09:41Z", actor: { label: "dana@example.com", type: "user", context: "dash" }, description: "Create Tunnel management token" },
					lastChange: null,
					changes: 0,
					changesTruncated: false,
					searchedSince: "2026-08-25T10:07:47Z",
				},
			}),
		);
		render(<TunnelHistorySection tunnelId={TUNNEL_ID} token="t" accountId="11111111111111111111111111111111" />);
		await waitFor(() => expect(screen.getByText(/First activity: dana@example\.com \(dashboard\), 1 minute after creation/)).toBeInTheDocument());
		expect(screen.getByText(/^Unknown\./)).toBeInTheDocument();
	});

	it("shows the stated reason when the audit log cannot be read", async () => {
		vi.stubGlobal("fetch", reply({ success: false, errors: [{ message: "The API token cannot read the audit log (Account Settings: Read)" }] }, 502));
		render(<TunnelHistorySection tunnelId={TUNNEL_ID} token="t" accountId="11111111111111111111111111111111" />);
		await waitFor(() => expect(screen.getByText(/cannot read the audit log \(Account Settings: Read\)/)).toBeInTheDocument());
	});

	it("labels the way a change arrived", () => {
		expect(actorText({ label: "terraform", type: "account", context: "api_token" })).toBe("terraform (API token)");
		expect(actorText({ label: "system", type: "system", context: "" })).toBe("system");
	});
});

const LEAD: TunnelHistory = {
	createdAt: "2026-08-25T10:08:47Z",
	createdBy: null,
	createdByNote: "No tunnel create was found in the audit log around its creation time.",
	firstActivity: { time: "2026-08-25T10:09:41Z", actor: { label: "dana@example.com", type: "user", context: "dash" }, description: "Create Tunnel management token" },
	lastChange: null,
	changes: 0,
	changesTruncated: false,
	searchedSince: "2026-08-25T10:07:47Z",
};

describe("TunnelHistoryLine", () => {
	it("marks a first activity as a lead and says when nothing changed", () => {
		render(<TunnelHistoryLine history={LEAD} />);
		const line = screen.getByText(/^Created by unknown \(first activity: dana@example\.com\) · no change since /);
		expect(line).toHaveAttribute("title", LEAD.createdByNote);
	});
});

describe("TunnelHistorySection with the list's read", () => {
	it("shows the history it is given without reading the audit log again", () => {
		const fetchMock = vi.fn();
		vi.stubGlobal("fetch", fetchMock);
		render(<TunnelHistorySection tunnelId={TUNNEL_ID} token="t" accountId="11111111111111111111111111111111" history={LEAD} />);
		expect(screen.getByText(/First activity: dana@example\.com \(dashboard\)/)).toBeInTheDocument();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("waits on the list's read rather than starting its own", () => {
		const fetchMock = vi.fn();
		vi.stubGlobal("fetch", fetchMock);
		render(<TunnelHistorySection tunnelId={TUNNEL_ID} token="t" accountId="11111111111111111111111111111111" pending />);
		expect(screen.getByText(/Reading the audit log/)).toBeInTheDocument();
		expect(fetchMock).not.toHaveBeenCalled();
	});
});
