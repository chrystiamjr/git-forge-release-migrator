# Ticket delivery

Linear is the project tracker. Contributors can include a Linear issue link in a PR for context.
CI runs from GitHub revision and artifact evidence without tracker credentials, ticket-link checks or issue transitions.

## Lifecycle

- Before implementation, follow the [testing playbook](testing-playbook.md) and record a comparable baseline.
- Validate the head against a fixed base and record the PR, tested SHA, checks and applicable native or live evidence.
- Leave the change in Review. A maintainer inspects the diff, acceptance evidence, visual changes and unresolved conversations before a manual merge.
- The maintainer manages Linear state independently. Opening or merging a PR does not update Linear.

## Solo maintainer review

A maintainer records a decision with `/reviewed` or `/reviewed <full-head-sha>` on the PR. Automation
checks the live, unedited comment, its author and revision. The human decision and GitHub's required PR
approvals are separate. Only the maintainer can approve or merge.

## Deployment

Ticket Delivery runs trusted default-branch code on PR issue comments and completed pull-request Quality Checks runs.
It publishes only the human-review check for the current PR head targeting `control-room` or `main`. A run without an associated PR
does not create a decision. A maintainer comment can still initiate verification.
Branch protection and rulesets are configured separately by repository owners. The delivery checks are
`test`, `ticket-validation` and `human-review`, alongside the repository's conversation and approval rules.
When retiring the former tracker integration, remove `ticket-link` from any administrative required-check list
that still contains it. Old checks on historical SHAs remain historical. The pre-merge PR that introduces
this change still receives the trusted workflow version on main.

## Optional SHA and automatic review binding

`/reviewed` records the human decision without requiring a copied SHA. On the original `issue_comment: created` event, trusted automation verifies the live unedited authorized comment and captures the open PR head in a persistent `human-review-record-<comment-id>` check. Its title and JSON output show the SHA, original comment ID and recording time. The human comment stays unchanged; automation records metadata, not a human approval command.

The binding is immutable: event retries reuse it; edits/deletions invalidate the source; a new head cannot reuse it. A bare comment without exactly one trusted matching record stays pending. Comments, label changes and description edits do not invalidate an unchanged head. Automatic capture requires a GitHub Actions check for this PR and SHA that started before the comment, even if the check is still running. The latest GitHub activity on the source branch must point to that SHA and strictly predate the comment. This prevents a force push back to a previously checked commit from inheriting a delayed review. The commit timestamp can be at most two seconds ahead of the comment. Fork PRs require `/reviewed <full-current-head-sha>` because the base repository cannot verify activity on the fork branch. If the head changes during capture or evidence is missing, review the current revision and post a fresh comment or use `/reviewed <full-current-head-sha>`. Capture happens when the event is processed; no claim is made that the webhook contains a historical head snapshot. Both the human decision and its automatic recording must precede merge. Never create an automatic binding for a closed/merged PR.

`/reviewed <full-current-head-sha>` retains existing explicit revision behavior and needs no automatic record. `/revoke-review` invalidates the latest human decision; `/revoke-review <sha>` retains revision-specific revocation. In either mode, publish a new comment after a new commit. The agent must not submit these human commands.
