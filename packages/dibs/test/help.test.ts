import { expect, test } from "vite-plus/test";
import { commandHelp, commands, rootHelp } from "../src/cli/help.ts";

test("root and command help lines fit in 100 columns", () => {
	const texts = [rootHelp(), ...commands.map((c) => commandHelp(c) ?? "")];
	for (const text of texts) for (const line of text.split("\n")) expect(Array.from(line).length, line).toBeLessThanOrEqual(100);
});
