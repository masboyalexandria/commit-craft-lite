# Example run — Commit Craft Lite on examples/demo.diff

The demo diff is a realistic mixed change to a small cart library:

- `src/cart/coupon.ts` — new file exporting `validateCoupon` / `isCouponExpired`
- `src/cart/pricing.ts` — renames the export `calcTotal` to `calculateTotal`,
  adds a negative-quantity guard, adds `applyCoupon`
- `test/cart/pricing.test.ts` — updated imports + new tests
- `package.json` — bumps `zod` ^3.22.0 -> ^3.23.8
- `README.md` — documents the coupon API

Command: `node scripts/commit.mjs examples/demo.diff`

## Output (verbatim)

```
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

--- Candidate 2 ---
fix(cart): fix cart handling

- add src/cart/coupon.ts (+13)
- update src/cart/pricing.ts (+14/-2)
- cover with tests (test/cart/pricing.test.ts)
- document in README.md
- bump zod ^3.22.0 -> ^3.23.8
Why: fix(cart) because fix signals in the diff (guard/error-handling lines, e.g. "if (item.qty < 0) {").

--- Candidate 3 ---
refactor(cart): refactor cart

- add src/cart/coupon.ts (+13)
- update src/cart/pricing.ts (+14/-2)
- cover with tests (test/cart/pricing.test.ts)
- document in README.md
- bump zod ^3.22.0 -> ^3.23.8
Why: refactor(cart) because alternative if behavior is unchanged and only structure moved.

Split suggestion — this diff mixes concerns. Consider separate commits:
  feat(cart): cart changes  [src/cart/pricing.ts, src/cart/coupon.ts]
  test: add/update tests  [test/cart/pricing.test.ts]
  build(deps): update dependencies  [package.json]
  docs: update documentation  [README.md]

Wrote: examples/run-output/commit.json
```

## What to notice

- **Candidate 1 is `feat(cart)!`** — the new coupon module is the headline
  change, and the `!` plus `BREAKING CHANGE:` footer come from the
  `calcTotal` -> `calculateTotal` export rename the script detected by
  pairing the removed export with the similar added one in the same file.
- **Candidate 2 is `fix(cart)`** — the negative-quantity guard is a real
  fix signal; if the author's intent was the guard rather than the coupon
  feature, this is the pick. The reasoning line says why.
- **The split suggestion** separates the zod bump (`build(deps)`) and the
  README update (`docs`) from the feature commit — three reviewable
  commits instead of one mixed one.
- Every bullet names a real file and its churn; nothing in the message
  describes a change the diff does not contain.
