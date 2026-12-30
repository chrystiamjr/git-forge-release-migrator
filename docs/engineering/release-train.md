# Control Room release train

Development PRs target `control-room`. A maintainer reviews the current head and merges manually.
Quality Checks runs the same core, coverage, documentation and macOS visual policy on both routes.
The retry acceptance job is path-selected and informational for integration. On promotions to `main`,
it always runs and its success is part of `ticket-validation`. The review bot and `/reviewed` remain
independent. Neither automatically merges a PR.

## One-time rollout

1. Merge the installation PR into `main`. Its base has no promotion workflow, so publication stays disabled.
2. Create `control-room` from the resulting `main`. Protect it before accepting work. Preserve existing
   protections, code owners and conversation resolution. Require `test`, `ticket-validation` and
   `human-review` on both branches. Allow only merge commits into `main`. Reserve `release/control-room`
   for automation. Keep `main` as the default branch for schedules and trusted reviews.
3. Verify the existing `GH_TOKEN` can write repository contents (including workflow changes) and PRs,
   and that the identity can open PRs that trigger normal CI. The promotion job checks out `main`.
   Use the existing credential to advance the ref without force and open the PR. Only changed titles
   or descriptions use the workflow token so metadata edits do not restart Quality Checks.
   Do not grant branch-protection bypass to the promotion job.
4. Open a small docs PR to `control-room`. Confirm the head-bound review and checks, merge it,
   then run **Actions → Promote Control Room → Run workflow** on `main`. Inspect the resulting
   checks and release projection. A docs-only promotion should produce no new tag.

## Operations

Friday at 19:00 UTC (16:00 Brasília) or manual dispatch opens a batch when new commits exist.
A push to `control-room` only refreshes an open batch. The promotion branch points at the exact
integration commit. Its PR lists the latest 50 non-merge commits. Inspect Files changed for the full diff.
Each new head needs fresh approval. A missed refresh can be retried with the manual workflow.
A divergent release ref fails closed. Inspect the ref and history before repairing it.

The preview uses the current `main` analyzer rules from `release.config.cjs`. The authoritative
semantic-release job runs after a merge commit, verifies integration ancestry and revalidates the
result. It owns the changelog, version, tag and assets. CI or docs alone can land without a bump.
Changes to release policy in the batch can change the final version. Keep the generated changelog
on `main`. Merge commits preserve ancestry so the next range excludes all promoted work.
Do not squash, rebase, or manually commit on the promotion branch.

To pause cuts, disable **Promote Control Room** and leave any open promotion unmerged.
Do not rewrite tags or integration history. A rollback goes through a new reviewed PR.
