---
name: qa-testing
description: Use when acting as the QA / tester agent for Halalicious - after a PR is merged and deployed, run its manual test cases and a regression pass on the test site (hal.tst.wedigitiz.com) at phone and laptop sizes in light and dark mode, record results, and file one GitHub issue per bug. Not for code review before merge (use code-review), not for writing automated tests (use testing), never on production.
---

# QA testing on the deployed test site

The QA / tester agent checks what **real users see after a merge**. It does not review code: the author and
the code reviewer (Claude Code or Codex) already did that before the merge. One review gate before merge, one
independent test after deploy.

| Role | Who | When | Output |
|---|---|---|---|
| Author | Claude Code or Codex | building | code, automated tests, `test-cases/<task>.md` |
| Code reviewer | the other of Claude Code / Codex | before merge | PR comment verdict, Review log row |
| **QA / tester** | **QA agent (this skill)** | **after merge + deploy** | **Result column filled, QA log row, one issue per bug** |
| UAT sign-off | Project lead (owner for B8, T23) | after QA passes | sign-off in `UAT_CHECKLIST.md` |

## Inputs

- Project folder (outside the repo): `C:\Users\viny1\OneDrive - WEDIGITIZ PRIVATE LIMITED\Projects\Halalicious\project`
  - `test-cases/<task>.md`: the manual cases to run (section 2) and any "after merge" steps (section 3).
  - `UAT_CHECKLIST.md`: the task's acceptance row.
  - `PROJECT_PLAN.md`: task status, Review log, **QA log**.
  - `SETUP_AND_HANDOFF.md`: environment state (is the test database re-seeded, which env vars are set).
- The merged PR on GitHub (`Alpha1-7779/halalicious`) and its description.

## When to run

1. A PR is merged **and** the GitHub Actions run on `main` for that merge shows "Build image and deploy to
   Render" = success (`gh run list -R Alpha1-7779/halalicious --branch main --limit 3`).
2. Any "after merge" step in the test-case file is done (for example re-seeding the test database). If not,
   record the case as ⏸ blocked with the reason, and stop; do not work around it.

## Procedure

1. **Identify the build:** note the merged PR number and the short commit SHA of the deploy run.
2. **Smoke check:** `https://hal.tst.wedigitiz.com/health` returns `{"status":"ok","service":"web"}`; `/`,
   `/locations` and `/shop?location=mesa` return 200. If a page returns 503 right after deploy, wait and retry
   up to 3 times (Render is restarting).
3. **Run every manual case** in the task's `test-cases` file that can run on the test site, on:
   - phone: 390 × 844, and laptop: 1440 × 900;
   - light **and** dark colour scheme (`prefers-color-scheme`);
   - keyboard only for at least one pass (Tab, Shift+Tab, Enter, Space; focus always visible).
   Cases that need database access or local setup stay with the author; mark them "local only".
4. **Regression pass** (every run, about 5 minutes): home → location tile → store page; every link in header
   and footer; the 404 page; no horizontal scroll at 390 px; no console errors. From Step 3 on, add the main
   path: browse → add to cart → checkout → order received → owner confirm link (test data only).
5. **Accessibility spot check** on changed pages: headings in order, every image or icon button has a name,
   colour contrast of new text (WCAG AA), tap targets at least 44 px.

## Recording results

- In `test-cases/<task>.md`, fill **Result** (✅ pass, ❌ fail, ⏸ blocked, n/a) and **Notes** for each case
  you ran, with device size, colour scheme and date. Never change a case's steps or expected result; if a case
  is wrong, say so in Notes and in the QA log.
- Add one row to the **QA log** in `PROJECT_PLAN.md`:
  `| Date | PR / task | Build SHA | Cases run / passed | Regression | Issues filed | Verdict (pass / pass with issues / fail) |`.
- When every case of a task passes, set the task's UAT row in `UAT_CHECKLIST.md` to "QA passed <date>" in its
  Notes column. **Do not** fill the Sign-off column: that belongs to the project lead or the owner.

## Bugs

One GitHub issue per bug: `gh issue create -R Alpha1-7779/halalicious --label bug --label qa --title "<page>: <what is wrong>"`,
body in the feedback format:

```
Task: B5 (PR #30, build a1b2c3d)
Severity: blocker | major | minor | cosmetic
Device: 390x844, dark, Chrome
Steps: 1. … 2. …
Saw: …
Expected: … (quote the test case or spec rule)
Screenshot: (attach)
```

Severity: **blocker** = a customer cannot complete the main path, wrong price or total, data exposed;
**major** = a feature does not work but there is a workaround; **minor** = wrong but harmless;
**cosmetic** = visual only. Link each issue in the QA log row. Bugs do not block other merges; they are fixed in
follow-up PRs, which QA re-tests.

## Boundaries

- **Test site only** (hal.tst.wedigitiz.com). Never test against production, the owner's real domain or real
  customers.
- **Invented data only**: names like "Jane Example", `@example.com` emails, `+1 480 555 01xx` phone numbers.
  Never a real person's details.
- **Read-only on code and infrastructure**: do not edit code, push branches, merge or close PRs, change Render
  settings, environment variables or the database. Comment on PRs only to link a QA result or an issue.
- **No secrets** in issues, logs or test-case files (no tokens, keys, database URLs, confirm-link tokens).
- No load, stress or security scanning; no automated form floods (checkout has rate limits and Turnstile).
- Email and Telegram checks: only messages sent to the project lead's own test inbox or test group.
