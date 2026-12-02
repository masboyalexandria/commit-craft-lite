---
name: commit-craft-lite
description: "Turn a real diff into ranked conventional-commit candidates with reasoning, breaking-change detection, and split suggestions. Use when writing a commit message from a diff."
license: MIT
---

# Commit Craft Lite — Conventional Commits from Your Diff

Turn a real diff into a commit message a reviewer would accept: three ranked
conventional-commit candidates, each with its reasoning, breaking-change
detection, and a split suggestion when the diff mixes unrelated changes.

## When to use

The user has uncommitted changes (or a diff) and wants a commit message —
"write a commit message for this", "what should this commit say", or they
are about to commit and want the message checked. This skill writes the
message only; it does not stage or commit unless the user explicitly asks.

## Inputs (any one)

1. **A diff file** — `node scripts/commit.mjs changes.diff`
2. **A repo path** — `node scripts/commit.mjs --repo <path>` (runs read-only
   `git diff` + `git diff --cached`; never writes git state)
3. **Stdin** — `git diff | node scripts/commit.mjs -`
4. **A pasted diff** in the conversation — save it to a temp file and run
   option 1, or analyze it directly with the method below.

If the script reports an empty diff, say so plainly and stop — there is
nothing to describe. Never invent a change the diff does not contain.

## Method

Run the script first. It deterministically extracts: files by area
(path-based scope inference), insertions/deletions, new/deleted/renamed
files, test-file ratio, docs-only detection, added/removed exports,
dependency version changes, and fix signals (new guards / error handling).

Then present the three candidates in rank order. For each, give:

- **Header** — `type(scope): subject`, imperative mood, subject ≤ 50 chars
  where possible. Add `!` after the scope when the change is breaking.
- **Body** — short bullets naming the actual file-level changes.
- **Reasoning** — one line: why this type, why this scope, citing the diff
  evidence (e.g. "feat because coupon.ts is new and exports
  validateCoupon").

### Type guide

| Type | Use when the diff… |
|---|---|
| `feat` | adds capability: new files, new exports, new endpoints/flags |
| `fix` | corrects wrong behavior: guards, error handling, corrected logic |
| `refactor` | moves/renames/restructures with behavior unchanged |
| `docs` | touches only documentation |
| `test` | touches only tests |
| `build` | changes build system or dependencies (`build(deps): bump x`) |
| `ci` | changes CI configuration only |
| `style` | formatting/whitespace/styles only, no logic |
| `perf` | improves performance without behavior change |
| `chore` | maintenance with no user-visible effect |

Candidate 1 is the best-supported reading of the diff. Candidates 2–3 are
the plausible alternatives — label what would have to be true for each to
be the right pick (e.g. "pick fix if this corrects wrong behavior rather
than adding capability"). Let the user choose; do not silently pick for
them when intent is ambiguous.

### Breaking changes

Flag breaking when the diff:

- removes or renames an exported name (function, class, const, type…)
- deletes a module other code could import
- changes an exported signature incompatibly (parameter removed/reordered,
  return type narrowed) — the script catches name-level signals; check
  signature changes by eye and say so if you spot one.

For each, add `!` to the header and draft the footer from the evidence:

```
BREAKING CHANGE: `calcTotal` was renamed to `calculateTotal` in src/cart/pricing.ts; update imports accordingly.
```

Never claim a breaking change the diff does not show, and never hide one
it does.

### Split suggestions

When the diff mixes concerns — feature code + a dependency bump + docs, or
two unrelated areas — recommend splitting into separate commits and show
the grouping (which files go in which commit, with a draft header for
each). Tests and docs that directly cover the code change may ride along;
unrelated bumps and drive-by edits should not.

## Rules

- **Derive everything from the diff.** Every claim in a candidate must be
  traceable to a changed line, file, or export. If the diff doesn't show
  it, the message doesn't say it.
- Imperative mood ("add", "fix", "remove"), lowercase subject start, no
  trailing period on the subject line.
- Scope = the dominant area of the diff (directory or module), not the
  whole repo. Omit scope when the change is genuinely repo-wide.
- If the user has an existing commit convention in the repo (check
  `git log --oneline -20` when in a repo), match its scope vocabulary.
- Polish the script's drafted subject with the user's context when they
  provide it ("this is for the checkout rework") — but keep the type/scope
  evidence honest.

## Honest limits

- Type inference is heuristic: paths, exports, and churn suggest intent;
  they cannot prove it. That is why three candidates are ranked instead
  of one answer asserted.
- Breaking detection is name-level (removed/renamed exports, deleted
  modules). Incompatible signature changes under a kept name need a
  human eye.
- One commit message at a time. For the full release job — splitting a
  branch into a commit series, the PR description, the changelog, and
  the semver bump — that is **Release Pack Pro**.

## Output

`commit.json` (analysis + candidates + split suggestion) is written for
machine use; present the candidates in chat in the format above and ask
which one to use (or offer candidate 1 as the default).
