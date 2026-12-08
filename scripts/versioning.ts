// Shared version helpers for lockstep package bumps and npm dist-tags.
import { isStableVersion } from "./changelog.ts";

export { isStableVersion };

export type NpmDistTag = "latest" | "dev";

export function nextVersion(current: string, inc: string): string {
	const match = current.match(/^(\d+)\.(\d+)\.(\d+)(?:-dev\.(\d+))?$/);
	if (!match) throw new Error(`bad current version ${current}`);
	const maj = Number(match[1]);
	const min = Number(match[2]);
	const pat = Number(match[3]);
	const dev = match[4] === undefined ? Number.NaN : Number(match[4]);
	if (inc === "dev") return Number.isNaN(dev) ? `${maj}.${min}.${pat + 1}-dev.0` : `${maj}.${min}.${pat}-dev.${dev + 1}`;
	if (inc === "patch") return Number.isNaN(dev) ? `${maj}.${min}.${pat + 1}` : `${maj}.${min}.${pat}`;
	if (inc === "minor") return `${maj}.${min + 1}.0`;
	if (inc === "major") return `${maj + 1}.0.0`;
	if (/^\d+\.\d+\.\d+(-dev\.\d+)?$/.test(inc)) return inc;
	throw new Error(`bad increment ${inc}`);
}

export function npmDistTag(version: string): NpmDistTag {
	return isStableVersion(version) ? "latest" : "dev";
}

export function isVersionString(value: string): boolean {
	return /^\d+\.\d+\.\d+(-dev\.\d+)?$/.test(value);
}
