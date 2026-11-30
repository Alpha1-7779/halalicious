# Working with several agents: git worktrees

Claude Code and Codex often work on Halalicious at the same time. If they share one folder, one agent
switching branches moves the other's files and commits onto the wrong branch. This happened in Step 2:
a T4 commit landed on the T3 branch. The fix is simple: **one agent per worktree, one branch per task.**

A worktree is an extra folder linked to the same repository, with its own checked-out branch. All
worktrees share history, so commits and fetches are visible everywhere.

```
Halalicious_Webapp/
  halalicious/          main checkout: humans pull, review, merge. No agent works here.
  halalicious-t4/       Claude: feature/step2-catalog-api
  halalicious-t5/       Codex:  feature/step2-customer-pages
```

## Start a task

From the main checkout:

```bash
git fetch origin
git worktree add ../halalicious-<task> -b <feature/…|fix/…> origin/main
cd ../halalicious-<task>
git branch --unset-upstream          # otherwise a plain `git push` targets origin/main
cp ../halalicious/.env .env          # .env is git-ignored, so it is not copied (PowerShell: Copy-Item)
pnpm install                         # fast: pnpm reuses its shared store
```

Then start the agent **in that folder**:

- Claude Code: run `claude` inside `../halalicious-<task>`.
- Codex: set its workspace to that folder and say so in the prompt:
  "Work only in `<path>` on branch `<branch>`."

First push: `git push -u origin <branch>`.

## Rules

1. **No agent works in the main checkout.** Keep it on `main` for pulling, reviewing and merging.
2. **One branch lives in one worktree.** Git refuses to check out a branch that is open elsewhere; keep it that way.
3. **Split parallel tasks by folder** (as in `docs/specs/step-2-tasks.md`) so PRs don't conflict.
4. **Separate ports** when two worktrees run the apps at once: in the second worktree's `.env` use
   e.g. `PORT=3100` and `API_INTERNAL_URL=http://localhost:4100`, and start the api with `PORT=4100`.
5. **Separate test databases**: one shared Postgres container is fine, but give each worktree its own
   `TEST_DATABASE_URL`, e.g. `…/halalicious_test_t5`. The test helper creates it automatically.
6. **Branch from `origin/main`**, never from a stale local `main` or another agent's branch.

## Review another agent's PR

Don't check its branch out in your working folder. Review the diff on GitHub, or use a throwaway worktree:

```bash
git worktree add --detach ../halalicious-review origin/<branch>
cd ../halalicious-review && pnpm install && pnpm typecheck && pnpm test
cd ../halalicious && git worktree remove ../halalicious-review
```

## After the PR merges

```bash
cd ../halalicious
git checkout main && git pull
git worktree remove ../halalicious-<task>
git branch -d <branch>
git worktree prune                   # clears entries for folders deleted by hand
```

`git worktree list` shows every open worktree and its branch.

## If a commit lands on the wrong branch

1. Don't reset yet. Look first: `git reflog`, `git branch -vv`, `git log --oneline origin/main..<branch>`.
2. Copy the commit to the right branch in a clean worktree: `git cherry-pick <sha>`.
3. Remove it from the wrong branch with `git reset --keep <sha-before-it>`, only once no agent is using that folder,
   and only if the commit was never pushed.
