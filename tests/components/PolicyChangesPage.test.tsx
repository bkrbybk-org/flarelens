import "fake-indexeddb/auto";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PolicyChangesPage } from "../../web/src/features/changes/PolicyChangesPage";
import { captureConfig } from "../../web/src/lib/snapshots/capture";
import { snapshotStore } from "../../web/src/lib/snapshots/store";
import type * as Capture from "../../web/src/lib/snapshots/capture";
import type { SnapshotConfig } from "../../web/src/lib/snapshots/types";
import type { Session } from "../../web/src/hooks/useSession";
import { ApiError } from "../../web/src/api/client";

vi.mock("../../web/src/lib/snapshots/capture", async (original) => ({ ...(await original<typeof Capture>()), captureConfig: vi.fn() }));

// Server mode: the token is empty by design, and must not stop anything loading.
const session: Session = { token: "", accountId: "acc1", accountName: "Acme", mode: "server" };
const config = (rules: Record<string, unknown>[], error?: string): SnapshotConfig => ({
	access: { apps: [], idps: [], groups: [], groups_error: false, reusable_policies: [], reusable_policies_error: false, lists: [] },
	rules: { scopes: [{ id: "z", name: "example.com", rulesets: [{ id: "rs", name: "default", phase: "http_request_firewall_custom", kind: "zone", rules, error }] }], gateway: { rules: [] }, lists: { items: [] } },
});
const block = { id: "r", ref: "r", description: "Block bots", action: "block", enabled: true, expression: "true" };
const save = (id: string, takenAt: string, c: SnapshotConfig, accountId = "acc1") => snapshotStore.save({ id, schema: 1, accountId, accountName: accountId, takenAt, note: id, config: c });
const show = (onAuthError = vi.fn()) => render(<PolicyChangesPage session={session} onAuthError={onAuthError} />);

beforeEach(async () => {
	await snapshotStore.clear();
	vi.mocked(captureConfig).mockReset().mockResolvedValue(config([block]));
});

describe("PolicyChangesPage", () => {
	it("takes a snapshot from a fresh read, then reports what changed since", async () => {
		const { unmount } = show();
		expect(await screen.findByText("No snapshots yet")).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText("Snapshot note"), { target: { value: "Q4 review" } });
		await waitFor(() => expect(screen.getByRole("button", { name: "Take snapshot" })).toBeEnabled());
		fireEvent.click(screen.getByRole("button", { name: "Take snapshot" }));
		expect(await screen.findByText("Nothing has changed")).toBeInTheDocument();
		expect(captureConfig).toHaveBeenCalledTimes(2);
		expect((await snapshotStore.list("acc1"))[0]).toMatchObject({ note: "Q4 review", accountId: "acc1" });
		unmount();

		vi.mocked(captureConfig).mockResolvedValue(config([{ ...block, enabled: false }]));
		show();
		expect(await screen.findByText("Block bots")).toBeInTheDocument();
		expect(screen.getByText(/May loosen protection: A block rule was disabled\./)).toBeInTheDocument();
	});

	it("puts the older snapshot first whichever way round they are picked", async () => {
		await save("old", "2026-01-01T00:00:00Z", config([]));
		await save("new", "2026-02-01T00:00:00Z", config([block]));
		show();
		fireEvent.change(await screen.findByLabelText("with"), { target: { value: "old" } });
		expect(await screen.findByText("Added", { selector: "li span" })).toBeInTheDocument();
	});

	it("names what could not be compared, and does not claim nothing changed", async () => {
		await save("old", "2026-01-01T00:00:00Z", config([block]));
		vi.mocked(captureConfig).mockResolvedValue(config([], "refused"));
		show();
		expect(await screen.findByText("No changes in what was compared")).toBeInTheDocument();
		expect(screen.getByText(/1 part was not compared/)).toBeInTheDocument();
	});

	it("asks before deleting, and shows no other account's snapshots", async () => {
		await save("mine", "2026-01-01T00:00:00Z", config([block]));
		await save("theirs", "2026-01-01T00:00:00Z", config([block]), "acc2");
		show();
		fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
		expect(await snapshotStore.countAll()).toBe(2);
		fireEvent.click(screen.getByRole("button", { name: "Delete this snapshot" }));
		expect(await screen.findByText("No snapshots yet")).toBeInTheDocument();
		expect(screen.queryByText(/theirs/)).not.toBeInTheDocument();
		expect(await snapshotStore.list("acc2")).toHaveLength(1);
	});

	it("saves nothing when the read fails, and signs out only on a dead session", async () => {
		const onAuthError = vi.fn();
		vi.mocked(captureConfig).mockRejectedValue(new ApiError("forbidden", 403));
		show(onAuthError);
		expect(await screen.findByText(/could not be read: forbidden/)).toBeInTheDocument();
		await waitFor(() => expect(screen.getByRole("button", { name: "Take snapshot" })).toBeEnabled());
		fireEvent.click(screen.getByRole("button", { name: "Take snapshot" }));
		await waitFor(() => expect(captureConfig).toHaveBeenCalledTimes(2));
		expect(await snapshotStore.countAll()).toBe(0);
		expect(onAuthError).not.toHaveBeenCalled();
	});

	it("says so when the browser will not store a snapshot", async () => {
		vi.spyOn(snapshotStore, "save").mockRejectedValueOnce(new Error("quota exceeded"));
		show();
		await waitFor(() => expect(screen.getByRole("button", { name: "Take snapshot" })).toBeEnabled());
		fireEvent.click(screen.getByRole("button", { name: "Take snapshot" }));
		expect(await screen.findByText("The snapshot was not saved: quota exceeded")).toBeInTheDocument();
	});
});
