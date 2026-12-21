// The owner's GitHub handle, as this copy's config/owner.json gives it: the one place the server reads it from, so sign-in.ts and
// settings.ts read the same owner. A test that stands in for another copy's file names that copy's owner by standInOwnerFile.
import config from "../../../config/owner.json" with { type: "json" };

const fromFile = (): string | null => (typeof config.github === "string" && config.github !== "" ? config.github : null);
let github: string | null = fromFile();

/** config/owner.json's GitHub handle, or null. */
export const ownerGitHub = (): string | null => github;
/** For the tests: this copy's owner.json names `handle`. With none given, the real file again. */
export const standInOwnerFile = (handle: string | null = fromFile()): void => void (github = handle);
