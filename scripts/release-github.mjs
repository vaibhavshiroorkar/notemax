// Publishes the Android APK as a GitHub Release, so Obtainium and other
// release trackers can follow Notemax. Usage: pnpm github:release [--check]
//
// It runs here, not in CI, because the signed APK exists only on this
// machine: the signing key and apps/app/.env never leave it. It uploads the
// APK that android:release put in apps/app/public/android, the same file the
// website serves, so both carry identical bytes. Only that one file is sent.
//
// --check only tests that a release can be made (the tag is on GitHub and
// has no release yet), so pnpm release can stop before building anything.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { changelogSection } from "./changelog.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const tag = `v${version}`;
// Fixed commands; the arguments are built here, never from outside.
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, encoding: "utf8" }).trim();

const repo = run("gh", ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]);

// The release must point at the tagged commit. Without the tag on GitHub, gh
// would make one from the default branch instead.
if (!run("git", ["ls-remote", "--tags", "origin", `refs/tags/${tag}`])) {
  throw new Error(`${tag} is not on GitHub: push the commit and the tag first (git push && git push origin ${tag})`);
}
try {
  execFileSync("gh", ["release", "view", tag, "--repo", repo], { cwd: root, stdio: "pipe" });
  throw new Error(`${repo} already has a release ${tag}`);
} catch (err) {
  // gh answers "release not found" when there is none; anything else is a real failure.
  if (!/release not found/i.test(String(err.stderr ?? ""))) throw err;
}
// Checked now, so a missing entry stops pnpm release before any build.
const notes = changelogSection(readFileSync(join(root, "CHANGELOG.md"), "utf8"), version);

if (process.argv.includes("--check")) {
  console.log(`a GitHub release ${tag} can be made in ${repo}`);
  process.exit(0);
}

const apk = join(root, "apps/app/public/android", `Notemax_${version}.apk`);
if (!existsSync(apk)) throw new Error(`no ${apk}: run pnpm android:release first`);
const notesFile = join(mkdtempSync(join(tmpdir(), "notemax-release-")), "notes.md");
writeFileSync(notesFile, `${notes}\n`, "utf8");

run("gh", ["release", "create", tag, apk, "--repo", repo, "--title", `Notemax ${version}`, "--notes-file", notesFile, "--latest", "--verify-tag"]);
console.log(`published ${tag} to https://github.com/${repo}/releases/tag/${tag} with Notemax_${version}.apk`);
