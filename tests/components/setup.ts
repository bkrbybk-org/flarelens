import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

/**
 * React's list-key warnings fail the test that caused them. Without a usable key React matches rows
 * by position, so after a sort a row's focus or open panel is lost or lands on another row: a real
 * bug that otherwise only prints. Recorded here and thrown after the test, because an error thrown
 * from console.error would surface inside React's render instead.
 *
 * React prints each one once per test file, so the first test to render the list is the one that
 * fails. A test that replaces console.error itself is not covered while its replacement is in place.
 */
const KEY_WARNING = /unique "key" prop|two children with the same key/;
let keyWarnings: string[] = [];
const printError = console.error;
console.error = (...args: unknown[]) => {
	if (KEY_WARNING.test(String(args[0]))) keyWarnings.push(args.map(String).join(" ").trim());
	printError(...args);
};

// Unmount whatever the previous test rendered so assertions never see a stale tree,
// and so React doesn't warn about updating an unmounted component from a later test.
afterEach(() => {
	cleanup();
	const found = keyWarnings;
	keyWarnings = [];
	if (found.length) throw new Error(`React list-key warning:\n${found.join("\n")}`);
});
