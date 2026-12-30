---
sidebar_position: 3
title: CI and Release
---

## Release train

Open development PRs against `control-room`. Each PR runs core checks, visual tests and human review.
The desktop retry scenario is informational when selected. Integration merges accumulate without publishing.

On Fridays at 19:00 UTC or on manual dispatch, **Promote Control Room** opens one
`release/control-room` → `main` PR for pending commits. New integration merges refresh an open PR.
Review the latest head again. Desktop acceptance is mandatory here. Use a merge commit.
After merge, semantic-release decides the version and updates the changelog, tag and assets when applicable.
Documentation and CI changes alone do not trigger a version bump.

## Main pipelines

- `.github/workflows/quality-checks.yml` runs on `pull_request`
- `.github/workflows/release.yml` runs on `push` to `main`
- `.github/workflows/docs.yml` builds and deploys the Docusaurus site

## Ticket delivery gates

Local validation does not conclude a ticket. Delivery stops in Review with the PR and its acceptance evidence until the maintainer reviews the current head and merges manually. In solo mode, a human `/reviewed` comment lets automation record the current head SHA in a persistent check; `/reviewed <sha>` explicitly selects the revision; bot approval is auxiliary. A new head requires a new review. Other comments, label changes and description edits do not invalidate an unchanged head.

For branches in this repository, post `/reviewed` after a GitHub Actions check starts for the current commit. The latest branch update must predate the comment, even if a force push restores an earlier commit.

For PRs from forks, use `/reviewed <full-current-head-sha>` after reviewing that revision. Use the same command if GitHub cannot confirm the check or branch activity.

Quality Checks compares production coverage with an isolated fixed-base measurement, builds changed EN/PT-BR docs before merge, and runs separate canonical GUI golden comparisons. For PRs targeting `control-room` or `main`, `ticket-validation` requires both `test` and `gui-visual` to pass. Promotions to `main` also require `desktop-pilot` to pass. Reports and image diagnostics are retained as CI artifacts; proposed baseline updates need human review.

Linear tracks project work. GitHub CI validates the tested revision independently of tracker credentials, links and state. Ticket Delivery uses trusted default-branch code to verify the maintainer’s decision on the current PR head. The canonical visual comparison runs on macOS 15. A runner migration produces candidate images for human inspection before any baseline update.

See the [testing playbook](https://github.com/chrystiamjr/git-forge-release-migrator/blob/main/docs/engineering/testing-playbook.md) and [delivery contract](https://github.com/chrystiamjr/git-forge-release-migrator/blob/main/docs/engineering/ticket-delivery.md).

## Automated review progress

Each PR has one bot-owned **Required tests** comment that also shows review progress: waiting for CI, preparing,
evaluation queued or running, publishing, and complete/failed/cancelled/skipped. Stage updates include a UTC timestamp
and a link to checks or the review workflow. The status describes workflow stages, not a percentage or live model activity.

Updates follow the current commit and workflow attempt, preserve test evidence, and do not replace human review.
Progress steps have one-minute deadlines; their errors remain visible in Actions without stopping the review.
The verdict publication job is not limited by that progress deadline.
The bot edits the same comment instead of posting a new comment for every stage. Reviewer changes activate after
merge into the default branch. If a status cannot be updated, follow its workflow link for the current state.

## Release behavior

- release assets are built for Linux, Windows, macOS Intel, and macOS Apple Silicon
- semantic-release publishes from `main`
- docs are built from `website/`
