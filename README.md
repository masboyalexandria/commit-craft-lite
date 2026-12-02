<img src="logo.png" width="120" alt="Commit Craft Lite logo">

# Git Commit Writer — Conventional Commits from Your Diff

**Paste a diff, get three ranked conventional-commit messages with reasoning — plus breaking-change detection and a split suggestion when one diff is really three commits. Free, one command, no API key.**

**Free · Zero dependencies · Node 22+ · Deterministic**

## Run it free on Agensi

**Run it free on Agensi: https://www.agensi.io/skills/git-commit-writer-conventional-commits-from-your-diff**

Git Commit Writer is a free agent skill on Agensi. Connect your AI agent to Agensi once via MCP, then ask your agent to run Git Commit Writer — no local install needed.

Affiliate link to the same listing: https://www.agensi.io/r/MASBOY?to=/skills/git-commit-writer-conventional-commits-from-your-diff
Affiliate link — I earn a share if you buy through it. Links to Agensi on this page are affiliate links — if you join through them, I earn a commission on purchases for 6 months at no extra cost to you.

*(This repo is the public demo/showcase. To run the skill with your agent, use the Agensi listing above; the tool below also runs standalone from this repo.)*

## What it does

Staring at a diff wondering what to write after `git commit -m`? Git Commit Writer reads the actual change and drafts the message a reviewer would accept: three ranked conventional-commit candidates (`type(scope): subject` + body), each with a one-line reason citing the diff evidence behind it.

It works from the diff itself, not vibes: files grouped by area for the scope, new files and exports signal `feat`, new guards and error handling signal `fix`, dependency manifests become `build(deps): bump zod ^3.22.0 -> ^3.23.8`, docs-only diffs become `docs`. Candidate 1 is the best-supported reading; candidates 2–3 are the plausible alternatives, labeled with what would make each the right pick — because intent can't be proven from a diff, and this skill says so instead of pretending.

Two things most commit helpers skip:

- **Breaking-change detection** — removed or renamed exports and deleted modules are caught (a `calcTotal` → `calculateTotal` rename is paired by name similarity), the header gets its `!`, and the `BREAKING CHANGE:` footer is drafted from the evidence.
- **Split suggestions** — when one diff mixes a feature, a dependency bump, and docs, you get the commit grouping with draft headers, so each commit reviews and reverts cleanly.

Every bullet names a real file and its churn; nothing describes a change the diff doesn't contain. An empty diff is reported as empty.

## Install as an agent skill

```sh
npx skills add masboyalexandria/commit-craft-lite
```

Or with the GitHub CLI:

```sh
gh skill install masboyalexandria/commit-craft-lite
```

Prefer zero setup? Run it free on Agensi instead — see the link at the top.

## Quick start

```sh
git clone https://github.com/masboyalexandria/commit-craft-lite.git
cd commit-craft-lite

node skills/commit-craft-lite/scripts/commit.mjs changes.diff          # from a diff file
node skills/commit-craft-lite/scripts/commit.mjs --repo /path/to/repo  # read-only git diff of a repo
git diff | node skills/commit-craft-lite/scripts/commit.mjs -          # from stdin
```

Writes `commit.json` for tooling. Same diff in, same candidates out.

To use it as an agent skill, load `skills/commit-craft-lite/SKILL.md` into your agent (Claude Code and other `SKILL.md`-compatible agents).

## Real example results

The bundled demo diff is a realistic mixed change to a small cart library: a new coupon module, a negative-quantity guard, a renamed export, tests, a zod bump, README. Verbatim output of `node skills/commit-craft-lite/scripts/commit.mjs skills/commit-craft-lite/examples/demo.diff`:

```text
Commit Craft Lite — examples/demo.diff
5 file(s), +53/-5, primary area: cart, BREAKING signals found

--- Candidate 1 ---
feat(cart)!: add validate coupon

- add src/cart/coupon.ts (+13)
- update src/cart/pricing.ts (+14/-2)
- cover with tests (test/cart/pricing.test.ts)
- document in README.md
- bump zod ^3.22.0 -> ^3.23.8

BREAKING CHANGE: `calcTotal` was renamed to `calculateTotal` in src/cart/pricing.ts; update imports accordingly.
Why: feat(cart) because 1 new code file(s) exporting calculateTotal, applyCoupon, validateCoupon.
```

Candidate 2 is a `fix(cart)` reading (the negative-quantity guard), candidate 3 a `refactor(cart)` alternative — each labeled with the evidence that would make it the right pick. The run also produces a four-way split suggestion (feat / test / build(deps) / docs). Full output: [`skills/commit-craft-lite/examples/example-output.md`](skills/commit-craft-lite/examples/example-output.md).

## Honest limits

Type inference is heuristic (paths, exports, and churn suggest intent; they can't prove it), and breaking detection is name-level — an incompatible signature change under a kept name needs your eye. Subjects are drafted from file/export names; polish the wording before committing.

## Pro version: Release Pack ($12.99)

One commit message is the start of a release, not the whole job. When you need the full pack — splitting a branch into a clean commit series, the PR description, the changelog entry, and the semver bump computed from your breaking changes — that's **Release Pack**, the paid companion to this skill. Get it on Agensi: https://www.agensi.io/r/MASBOY?to=/skills/release-pack-changelog-version-bump-and-notes-in-one-go

## License

MIT — see [LICENSE](LICENSE). Free to use, fork, and ship.
