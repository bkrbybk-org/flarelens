import { useCallback, useEffect, useRef, useState } from "react";
import { isSessionError } from "../../api/client";
import { useEstimatedProgress } from "../../hooks/useEstimatedProgress";
import { captureConfig } from "../../lib/snapshots/capture";
import type { SnapshotConfig } from "../../lib/snapshots/types";

export interface LiveConfig {
	config: SnapshotConfig;
	/** When the read began: anything changed during it may or may not be in it. */
	takenAt: string;
}

/** The account's policies as they are now. `read` also returns what it read, for saving. */
export function usePolicyConfig(token: string, accountId: string, onAuthError: () => void) {
	const [state, setState] = useState<{ live: LiveConfig | null; loading: boolean; error: string | null }>({ live: null, loading: false, error: null });
	const { start, stop, ...progress } = useEstimatedProgress("cf_policy_config_last_load_ms");
	const requestRef = useRef(0);
	const onAuthErrorRef = useRef(onAuthError);
	useEffect(() => {
		onAuthErrorRef.current = onAuthError;
	}, [onAuthError]);
	// A read that lands after the page is gone must not sign anyone out of the next account.
	useEffect(() => () => void requestRef.current++, []);

	const read = useCallback(async (): Promise<LiveConfig | null> => {
		const request = ++requestRef.current;
		setState((prev) => ({ ...prev, loading: true, error: null }));
		start();
		const takenAt = new Date().toISOString();
		try {
			const live = { config: await captureConfig(token, accountId), takenAt };
			if (request !== requestRef.current) return null;
			stop(true);
			setState({ live, loading: false, error: null });
			return live;
		} catch (err) {
			if (request !== requestRef.current) return null;
			stop(false);
			if (isSessionError(err)) {
				onAuthErrorRef.current();
				return null;
			}
			setState((prev) => ({ ...prev, loading: false, error: err instanceof Error ? err.message : "The account's policies could not be read" }));
			return null;
		}
	}, [token, accountId, start, stop]);

	return { ...state, progress: { ...progress, start, stop }, read };
}
