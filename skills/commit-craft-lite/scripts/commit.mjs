#!/usr/bin/env node
// Commit Craft Lite — conventional-commit candidates from a real diff.
// Zero dependencies. Node 22+.
//
// Usage:
//   node scripts/commit.mjs <diff-file> [--out <dir>]
//   node scripts/commit.mjs --repo <path> [--out <dir>]   (read-only git diff)
//   git diff | node scripts/commit.mjs -                   (stdin)
//
// Outputs (in --out dir, default ./commit-lite-out):
//   commit.json — deterministic diff analysis + 3 ranked commit candidates
//   (candidates are also printed to stdout)
//
// Honest by design: every claim in a candidate is derived from the diff
// itself — file areas, added/removed exports, test ratio, dependency
// changes. Nothing about the change is invented. An empty diff is
// reported as empty, not dressed up as a commit.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

// ---------- args ----------
const args = process.argv.slice(2);
let target = null;
let repoPath = null;
let outDir = "commit-lite-out";
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--repo") repoPath = args[++i];
  else if (a === "--out") outDir = args[++i] || outDir;
  else if (a === "--help" || a === "-h") {
    console.log("Usage: node scripts/commit.mjs <diff-file|--repo <path>|-> [--out <dir>]");
    process.exit(0);
  } else if (!target) target = a;
}
if (!target && !repoPath) {
  console.error("Usage: node scripts/commit.mjs <diff-file|--repo <path>|-> [--out <dir>]");
  process.exit(1);
}

// ---------- load diff ----------
let diffText = "";
let sourceLabel = "";
if (repoPath) {
  const cwd = resolve(repoPath);
  if (!existsSync(cwd)) {
    console.error(`Repo path not found: ${repoPath}`);
    process.exit(2);
  }
  const git = (gitArgs) => {
    try {
      return execFileSync("git", gitArgs, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    } catch (err) {
      console.error(`git ${gitArgs.join(" ")} failed in ${cwd}: ${err.message}`);
      process.exit(2);
    }
  };
  // Read-only inspection only — this script never stages, commits, or writes git state.
  const unstaged = git(["diff", "--no-color"]);
  const staged = git(["diff", "--cached", "--no-color"]);
  diffText = [staged, unstaged].filter(Boolean).join("\n");
  sourceLabel = `git diff in ${cwd} (staged + unstaged)`;
} else if (target === "-") {
  diffText = await new Promise((res, rej) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => res(data));
    process.stdin.on("error", rej);
  });
  sourceLabel = "stdin";
} else {
  const path = resolve(target);
  if (!existsSync(path)) {
    console.error(`Diff file not found: ${target}`);
    process.exit(2);
  }
  diffText = await readFile(path, "utf8");
  sourceLabel = target;
}

if (!diffText.trim()) {
  console.error(`No diff found from ${sourceLabel} — nothing to describe. Make a change first, then re-run.`);
  process.exit(2);
}
if (!/^diff --git /m.test(diffText) && !/^--- /m.test(diffText)) {
  console.error("The input does not look like a unified diff (no 'diff --git' or '---' headers). Aborting rather than guessing.");
  process.exit(2);
}

// ---------- parse diff ----------
const files = [];
let current = null;
for (const line of diffText.split("\n")) {
  const gitHeader = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
  if (gitHeader) {
    current = {
      oldPath: gitHeader[1],
      newPath: gitHeader[2],
      isNew: false,
      isDeleted: false,
      isRename: false,
      binary: false,
      additions: 0,
      deletions: 0,
      addedLines: [],
      removedLines: [],
    };
    files.push(current);
    continue;
  }
  if (!current) continue;
  if (line.startsWith("new file mode")) current.isNew = true;
  else if (line.startsWith("deleted file mode")) current.isDeleted = true;
  else if (line.startsWith("rename from") || line.startsWith("rename to")) current.isRename = true;
  else if (line.startsWith("Binary files")) current.binary = true;
  else if (line.startsWith("+") && !line.startsWith("+++")) {
    current.additions++;
    current.addedLines.push(line.slice(1));
  } else if (line.startsWith("-") && !line.startsWith("---")) {
    current.deletions++;
    current.removedLines.push(line.slice(1));
  }
}
if (!files.length) {
  console.error("No file changes could be parsed from the diff. Aborting rather than guessing.");
  process.exit(2);
}

// ---------- helpers ----------
const isTestPath = (p) =>
  /(^|\/)(__tests__|tests?|spec|fixtures?)(\/|$)/i.test(p) ||
  /\.(test|spec)\.[a-z]+$/i.test(p) ||
  /_test\.[a-z]+$/i.test(p);
const isDocsPath = (p) =>
  /(^|\/)(docs?|documentation)(\/|$)/i.test(p) || /\.(md|mdx|rst|adoc|txt)$/i.test(p);
const isCiPath = (p) =>
  /(^|\/)(\.github|\.gitlab|\.circleci)(\/|$)/i.test(p) ||
  /(^|\/)(Jenkinsfile|\.gitlab-ci\.yml|azure-pipelines\.yml)$/i.test(p);
const isDepsPath = (p) =>
  /(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|Cargo\.toml|Cargo\.lock|go\.mod|go\.sum|requirements\.txt|Pipfile|Gemfile|Gemfile\.lock|composer\.json|composer\.lock)$/i.test(p);
const isConfigPath = (p) =>
  /(^|\/)(\.eslintrc.*|tsconfig.*\.json|vite\.config\..*|webpack\.config\..*|rollup\.config\..*|\.prettierrc.*|babel\.config\..*|Dockerfile|docker-compose\.ya?ml|\.editorconfig|\.gitignore)$/i.test(p) ||
  /\.(ya?ml|toml|ini|cfg)$/i.test(p);
const isStylePath = (p) => /\.(css|scss|sass|less)$/i.test(p);
const isCodePath = (p) =>
  /\.(js|mjs|cjs|ts|tsx|jsx|py|go|rs|java|kt|rb|php|c|h|cpp|hpp|cs|swift|sol|sh)$/i.test(p);

// Area = the most specific stable path segment, skipping generic roots.
function areaOf(p) {
  const parts = p.split("/").filter(Boolean);
  const generic = new Set(["src", "lib", "app", "source", "code", "packages", "crates", "internal", "pkg"]);
  const segs = parts.slice(0, -1).filter((s) => !generic.has(s.toLowerCase()));
  if (segs.length) return segs[segs.length - 1].toLowerCase();
  const stem = basename(p).replace(/\.[^.]+$/, "");
  return stem.toLowerCase() || "root";
}
function humanize(s) {
  return s.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
}
function trimSubject(s, max = 50) {
  s = s.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return (at > max * 0.55 ? cut.slice(0, at) : cut).replace(/[\s,;:—–-]+$/, "").trim();
}

// Exported names on a line of code (JS/TS, Python, Go, Rust — simple regexes).
function exportsOnLine(line) {
  const names = [];
  let m;
  if ((m = line.match(/^\s*export\s+(?:async\s+)?(?:function|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/))) names.push(m[1]);
  if ((m = line.match(/^\s*export\s+default\s+(?:function|class)\s+([A-Za-z_$][\w$]*)/))) names.push(m[1]);
  if (/^\s*export\s+default\b/.test(line) && !names.length) names.push("default");
  if ((m = line.match(/^\s*exports\.([A-Za-z_$][\w$]*)\s*=/))) names.push(m[1]);
  if ((m = line.match(/^\s*module\.exports\s*=/))) names.push("module.exports");
  if ((m = line.match(/^\s*def\s+([a-zA-Z_]\w*)\s*\(/)) && !m[1].startsWith("_")) names.push(m[1]);
  if ((m = line.match(/^\s*func\s+(?:\([^)]*\)\s*)?([A-Z]\w*)\s*\(/))) names.push(m[1]);
  if ((m = line.match(/^\s*pub\s+(?:fn|struct|enum|trait|const)\s+([A-Za-z_]\w*)/))) names.push(m[1]);
  return names;
}

// ---------- analysis ----------
const totalAdd = files.reduce((n, f) => n + f.additions, 0);
const totalDel = files.reduce((n, f) => n + f.deletions, 0);
const newFiles = files.filter((f) => f.isNew);
const deletedFiles = files.filter((f) => f.isDeleted);
const renamedFiles = files.filter((f) => f.isRename);
const codeFiles = files.filter((f) => isCodePath(f.newPath) && !isTestPath(f.newPath));
const testFiles = files.filter((f) => isTestPath(f.newPath));
const docsFiles = files.filter((f) => isDocsPath(f.newPath));
const ciFiles = files.filter((f) => isCiPath(f.newPath));
const depsFiles = files.filter((f) => isDepsPath(f.newPath));
const configFiles = files.filter((f) => isConfigPath(f.newPath) && !isCiPath(f.newPath) && !isDepsPath(f.newPath));
const styleFiles = files.filter((f) => isStylePath(f.newPath));

const docsOnly = docsFiles.length === files.length;
const testsOnly = testFiles.length === files.length;
const ciOnly = ciFiles.length === files.length;
const depsOnly = depsFiles.length === files.length;
const styleOnly = styleFiles.length === files.length;

// Areas weighted by churn.
const areaChurn = new Map();
for (const f of files) {
  const a = isTestPath(f.newPath) ? "tests" : isDocsPath(f.newPath) ? "docs" : isDepsPath(f.newPath) ? "deps" : areaOf(f.newPath);
  areaChurn.set(a, (areaChurn.get(a) || 0) + f.additions + f.deletions);
}
const areasSorted = [...areaChurn.entries()].sort((a, b) => b[1] - a[1]);
const primaryArea = areasSorted[0]?.[0] || "core";

// Added / removed exports (breaking detection).
const addedExports = new Set();
const removedExports = new Set();
for (const f of files) {
  if (!isCodePath(f.newPath) && !isCodePath(f.oldPath)) continue;
  for (const l of f.addedLines) for (const n of exportsOnLine(l)) addedExports.add(n);
  for (const l of f.removedLines) for (const n of exportsOnLine(l)) removedExports.add(n);
}
const lostExports = [...removedExports].filter((n) => !addedExports.has(n));
const newExports = [...addedExports].filter((n) => !removedExports.has(n));

// Renamed export = a lost name paired with a similar gained name in the same file.
function nameSimilarity(a, b) {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x === y) return 1;
  let prefix = 0;
  while (prefix < Math.min(x.length, y.length) && x[prefix] === y[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < Math.min(x.length, y.length) - prefix &&
    x[x.length - 1 - suffix] === y[y.length - 1 - suffix]
  ) suffix++;
  const shared = prefix + suffix;
  return shared / Math.max(x.length, y.length);
}
const exportRenames = [];
for (const f of files) {
  const removedHere = new Set();
  const addedHere = new Set();
  for (const l of f.removedLines) for (const n of exportsOnLine(l)) removedHere.add(n);
  for (const l of f.addedLines) for (const n of exportsOnLine(l)) addedHere.add(n);
  const lost = [...removedHere].filter((n) => !addedHere.has(n));
  const gained = [...addedHere].filter((n) => !removedHere.has(n));
  for (const from of lost) {
    let best = null;
    let bestScore = 0;
    for (const to of gained) {
      const s = nameSimilarity(from, to);
      if (s > bestScore) { bestScore = s; best = to; }
    }
    if (best && bestScore >= 0.45) exportRenames.push({ file: f.newPath, from, to: best });
  }
}

const deletedCodeFiles = deletedFiles.filter((f) => isCodePath(f.oldPath));
const breaking =
  lostExports.length > 0 || deletedCodeFiles.length > 0 || exportRenames.length > 0;

// Dependency changes (package.json version lines).
const depChanges = [];
for (const f of depsFiles) {
  if (!/package\.json$/i.test(f.newPath)) continue;
  const removed = new Map();
  const added = new Map();
  for (const l of f.removedLines) {
    const m = l.match(/"([^"]+)"\s*:\s*"([^"]+)"/);
    if (m) removed.set(m[1], m[2]);
  }
  for (const l of f.addedLines) {
    const m = l.match(/"([^"]+)"\s*:\s*"([^"]+)"/);
    if (m) added.set(m[1], m[2]);
  }
  for (const [name, to] of added) {
    if (removed.has(name) && removed.get(name) !== to) depChanges.push({ name, from: removed.get(name), to });
    else if (!removed.has(name)) depChanges.push({ name, from: null, to });
  }
  for (const name of removed.keys()) {
    if (!added.has(name)) depChanges.push({ name, from: removed.get(name), to: null });
  }
}

// Fix signals: error-handling / guard additions, fix keywords in removed lines.
const fixSignalLines = [];
for (const f of codeFiles) {
  for (const l of f.addedLines) {
    if (/\b(fix|bug|hotfix|regression|crash|leak|race|deadlock|off-by-one|edge case)\b/i.test(l)) fixSignalLines.push(l.trim());
    else if (/^\s*(if\s*\(.*(===?\s*(null|undefined)|!|<=?|>=?)|throw new|catch\s*\()/.test(l) && totalDel > 0) fixSignalLines.push(l.trim());
  }
}
const hasFixSignal = fixSignalLines.length > 0;

// Feature signals: brand-new code files or new exports with net additions.
const newCodeFiles = newFiles.filter((f) => isCodePath(f.newPath) && !isTestPath(f.newPath));
const hasFeatureSignal = newCodeFiles.length > 0 || newExports.length > 0;
const refactorSignal =
  (renamedFiles.length > 0 || totalDel > totalAdd * 1.2) && !hasFeatureSignal && !hasFixSignal;

// ---------- type + subject inference ----------
function featureSubject() {
  // Prefer an export introduced by a brand-new file — it names the new capability.
  const fromNewFiles = [];
  for (const f of newCodeFiles) for (const l of f.addedLines) for (const n of exportsOnLine(l)) fromNewFiles.push(n);
  const pick = fromNewFiles.find((n) => newExports.includes(n)) || newExports.find((n) => !exportRenames.some((r) => r.to === n)) || newExports[0];
  if (pick) return `add ${humanize(pick.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase())}`;
  if (newCodeFiles.length) return `add ${humanize(basename(newCodeFiles[0].newPath).replace(/\.[^.]+$/, ""))}`;
  return `add ${humanize(primaryArea)} support`;
}
function fixSubject() {
  return `fix ${humanize(primaryArea)} handling`;
}

const typeRanking = [];
if (docsOnly) {
  typeRanking.push({ type: "docs", why: "every changed file is documentation", subject: `update ${humanize(primaryArea === "docs" ? basename(files[0].newPath).replace(/\.[^.]+$/, "") : primaryArea)} docs` });
} else if (testsOnly) {
  typeRanking.push({ type: "test", why: "every changed file is a test", subject: `add tests for ${humanize(primaryArea)}` });
} else if (ciOnly) {
  typeRanking.push({ type: "ci", why: "only CI configuration changed", subject: "update CI pipeline" });
} else if (depsOnly) {
  const d = depChanges[0];
  typeRanking.push({
    type: "build",
    scope: "deps",
    why: "only dependency manifests/lockfiles changed",
    subject: d ? (d.to === null ? `remove ${d.name}` : d.from === null ? `add ${d.name} ${d.to}` : `bump ${d.name} to ${d.to}`) : "update dependencies",
  });
} else if (styleOnly) {
  typeRanking.push({ type: "style", why: "only stylesheets changed", subject: `restyle ${humanize(primaryArea)}` });
} else {
  if (hasFeatureSignal)
    typeRanking.push({
      type: "feat",
      why: newCodeFiles.length
        ? `${newCodeFiles.length} new code file(s)${newExports.length ? ` exporting ${newExports.slice(0, 3).join(", ")}` : ""}`
        : `new exported API: ${newExports.slice(0, 3).join(", ")}`,
      subject: featureSubject(),
    });
  if (hasFixSignal)
    typeRanking.push({
      type: "fix",
      why: `fix signals in the diff (guard/error-handling lines, e.g. "${fixSignalLines[0].slice(0, 60)}")`,
      subject: fixSubject(),
    });
  if (refactorSignal)
    typeRanking.push({
      type: "refactor",
      why: renamedFiles.length ? `${renamedFiles.length} renamed file(s), no new exports` : `net deletions (${totalDel} removed vs ${totalAdd} added) with no new exports`,
      subject: `refactor ${humanize(primaryArea)}`,
    });
  if (!typeRanking.length)
    typeRanking.push({
      type: totalAdd >= totalDel ? "feat" : "refactor",
      why: "mixed code changes with no stronger signal; ranked by net churn",
      subject: totalAdd >= totalDel ? `extend ${humanize(primaryArea)}` : `refactor ${humanize(primaryArea)}`,
    });
  // Always offer the two most plausible alternatives.
  const fallbacks = [
    { type: "fix", why: "alternative if this change corrects wrong behavior rather than adding capability", subject: fixSubject() },
    { type: "refactor", why: "alternative if behavior is unchanged and only structure moved", subject: `refactor ${humanize(primaryArea)}` },
    { type: "feat", why: "alternative if this adds user-visible capability", subject: featureSubject() },
    { type: "chore", why: "alternative if this is maintenance with no user-visible effect", subject: `update ${humanize(primaryArea)}` },
  ];
  for (const fb of fallbacks) {
    if (typeRanking.length >= 3) break;
    if (!typeRanking.some((t) => t.type === fb.type)) typeRanking.push(fb);
  }
}

// Scope: primary area unless the type carries its own (deps) or the diff is single-file root-level.
function scopeFor(t) {
  if (t.scope) return t.scope;
  if (primaryArea === "root") return null;
  return primaryArea.replace(/[^a-z0-9-]/g, "-");
}

// Body: deterministic bullets from the analysis.
function bodyBullets() {
  const bullets = [];
  for (const f of newCodeFiles.slice(0, 3)) bullets.push(`add ${f.newPath} (+${f.additions})`);
  for (const f of deletedFiles.slice(0, 2)) bullets.push(`remove ${f.oldPath} (-${f.deletions})`);
  for (const f of renamedFiles.slice(0, 2)) bullets.push(`rename ${f.oldPath} -> ${f.newPath}`);
  const changed = codeFiles.filter((f) => !f.isNew && !f.isDeleted);
  for (const f of changed.slice(0, 4)) bullets.push(`update ${f.newPath} (+${f.additions}/-${f.deletions})`);
  if (testFiles.length) bullets.push(`cover with tests (${testFiles.map((f) => f.newPath).join(", ")})`);
  if (docsFiles.length && !docsOnly) bullets.push(`document in ${docsFiles.map((f) => f.newPath).join(", ")}`);
  for (const d of depChanges.slice(0, 3))
    bullets.push(d.to === null ? `drop dependency ${d.name}` : d.from === null ? `add dependency ${d.name} ${d.to}` : `bump ${d.name} ${d.from} -> ${d.to}`);
  return bullets.slice(0, 8);
}

const breakingFooter = breaking
  ? [
      ...exportRenames.map((r) => `BREAKING CHANGE: \`${r.from}\` was renamed to \`${r.to}\` in ${r.file}; update imports accordingly.`),
      ...lostExports
        .filter((n) => !exportRenames.some((r) => r.from === n))
        .map((n) => `BREAKING CHANGE: exported \`${n}\` was removed; callers must migrate.`),
      ...deletedCodeFiles.map((f) => `BREAKING CHANGE: module ${f.oldPath} was deleted.`),
    ]
  : [];

const candidates = typeRanking.slice(0, 3).map((t, i) => {
  const scope = scopeFor(t);
  const bang = breaking && i === 0 ? "!" : "";
  const subject = trimSubject(t.subject);
  const header = `${t.type}${scope ? `(${scope})` : ""}${bang}: ${subject}`;
  const body = bodyBullets();
  const full = [header, "", ...body.map((b) => `- ${b}`), ...(i === 0 && breakingFooter.length ? ["", ...breakingFooter] : [])].join("\n");
  return {
    rank: i + 1,
    type: t.type,
    scope,
    breaking: breaking && i === 0,
    header,
    body,
    breakingFooter: i === 0 ? breakingFooter : [],
    reasoning: `${t.type}${scope ? `(${scope})` : ""} because ${t.why}.`,
    full,
  };
});

// ---------- split suggestion ----------
const splitGroups = [];
{
  const groups = new Map();
  for (const f of files) {
    let g;
    if (isDepsPath(f.newPath)) g = { label: "build(deps): update dependencies", files: [] };
    else if (isDocsPath(f.newPath)) g = { label: "docs: update documentation", files: [] };
    else if (isCiPath(f.newPath)) g = { label: "ci: update pipeline", files: [] };
    else if (isTestPath(f.newPath)) g = { label: "test: add/update tests", files: [] };
    else {
      const a = areaOf(f.newPath);
      g = { label: `${candidates[0].type}(${a}): ${humanize(a)} changes`, files: [] };
    }
    const key = g.label;
    if (!groups.has(key)) groups.set(key, g);
    groups.get(key).files.push(f.newPath);
  }
  const substantive = [...groups.values()].filter((g) => g.files.length > 0);
  // Suggest a split only when the diff genuinely mixes concerns:
  // >=2 groups, and at least one is not tests/docs riding along with code.
  const codeGroups = substantive.filter((g) => !/^(test|docs):/.test(g.label));
  if (substantive.length >= 3 || codeGroups.length >= 2) {
    splitGroups.push(...substantive);
  }
}

// ---------- outputs ----------
await mkdir(outDir, { recursive: true });
const result = {
  tool: "Commit Craft Lite",
  source: sourceLabel,
  analysis: {
    filesChanged: files.length,
    additions: totalAdd,
    deletions: totalDel,
    newFiles: newFiles.map((f) => f.newPath),
    deletedFiles: deletedFiles.map((f) => f.oldPath),
    renamedFiles: renamedFiles.map((f) => `${f.oldPath} -> ${f.newPath}`),
    areas: areasSorted.map(([area, churn]) => ({ area, churn })),
    primaryArea,
    testFiles: testFiles.map((f) => f.newPath),
    testRatio: files.length ? Number((testFiles.length / files.length).toFixed(2)) : 0,
    docsOnly,
    newExports,
    lostExports,
    exportRenames,
    dependencyChanges: depChanges,
    breaking,
    fixSignals: fixSignalLines.slice(0, 5),
    perFile: files.map((f) => ({
      path: f.newPath,
      additions: f.additions,
      deletions: f.deletions,
      isNew: f.isNew,
      isDeleted: f.isDeleted,
      isRename: f.isRename,
      area: areaOf(f.newPath),
    })),
  },
  candidates,
  splitSuggestion: splitGroups.length
    ? {
        recommended: true,
        reason: "the diff mixes distinct concerns; smaller commits review faster and revert cleanly",
        groups: splitGroups,
      }
    : { recommended: false, reason: "the diff reads as one coherent change", groups: [] },
  honestLimits: [
    "Type/scope inference is heuristic: it reads paths, exports, and churn — it cannot know intent. Candidate 1 is the best-supported reading; the alternatives are labeled as such.",
    "Breaking detection covers removed/renamed exports and deleted modules; signature changes inside a kept export name need a human eye.",
    "Subjects are drafted from file/export names — polish the wording before committing.",
  ],
};
await writeFile(join(outDir, "commit.json"), JSON.stringify(result, null, 2) + "\n");

console.log(`Commit Craft Lite — ${sourceLabel}`);
console.log(
  `${files.length} file(s), +${totalAdd}/-${totalDel}, primary area: ${primaryArea}${breaking ? ", BREAKING signals found" : ""}`
);
console.log("");
for (const c of candidates) {
  console.log(`--- Candidate ${c.rank} ---`);
  console.log(c.full);
  console.log(`Why: ${c.reasoning}`);
  console.log("");
}
if (splitGroups.length) {
  console.log("Split suggestion — this diff mixes concerns. Consider separate commits:");
  for (const g of splitGroups) console.log(`  ${g.label}  [${g.files.join(", ")}]`);
  console.log("");
}
console.log(`Wrote: ${join(outDir, "commit.json")}`);
