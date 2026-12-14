import { expect, test } from "vite-plus/test";
import { isVersionString, nextVersion, npmDistTag } from "../../../scripts/versioning.ts";

test("nextVersion advances stable and dev channels", () => {
	expect(nextVersion("0.1.8", "dev")).toBe("0.1.9-dev.0");
	expect(nextVersion("0.1.9-dev.0", "dev")).toBe("0.1.9-dev.1");
	expect(nextVersion("0.1.9-dev.3", "patch")).toBe("0.1.9");
	expect(nextVersion("0.1.8", "patch")).toBe("0.1.9");
	expect(nextVersion("0.1.8", "minor")).toBe("0.2.0");
	expect(nextVersion("0.1.8", "major")).toBe("1.0.0");
	expect(nextVersion("0.1.8", "0.1.10")).toBe("0.1.10");
	expect(nextVersion("0.1.8", "0.2.0-dev.0")).toBe("0.2.0-dev.0");
});

test("nextVersion rejects bad inputs", () => {
	expect(() => nextVersion("1.0", "patch")).toThrow(/bad current version/);
	expect(() => nextVersion("0.1.8", "beta")).toThrow(/bad increment/);
});

test("npmDistTag maps stable to latest and prerelease to dev", () => {
	expect(npmDistTag("0.1.9")).toBe("latest");
	expect(npmDistTag("0.1.9-dev.2")).toBe("dev");
});

test("isVersionString accepts lockstep release forms only", () => {
	expect(isVersionString("0.1.9")).toBe(true);
	expect(isVersionString("0.1.9-dev.0")).toBe(true);
	expect(isVersionString("0.1.9-beta.1")).toBe(false);
	expect(isVersionString("v0.1.9")).toBe(false);
});
