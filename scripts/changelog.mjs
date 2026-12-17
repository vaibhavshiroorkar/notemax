/**
 * The body of `## <version> (...)` in CHANGELOG.md, up to the next `## `
 * heading. Throws when the version has no entry, so a release never goes out
 * with empty notes.
 * @param {string} changelog
 * @param {string} version
 * @returns {string}
 */
export function changelogSection(changelog, version) {
  const lines = changelog.replaceAll("\r\n", "\n").split("\n");
  const start = lines.findIndex((line) => line === `## ${version}` || line.startsWith(`## ${version} `));
  if (start < 0) throw new Error(`CHANGELOG.md has no "## ${version}" entry`);
  const end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
  const body = lines.slice(start + 1, end < 0 ? undefined : end).join("\n").trim();
  if (!body) throw new Error(`CHANGELOG.md's "## ${version}" entry is empty`);
  return body;
}
