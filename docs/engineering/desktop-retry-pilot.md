# Run Retry Failed Tags locally

From the repository root on macOS:

```sh
yarn e2e:local
```

For a fresh checkout, install Node from `.nvmrc`, Yarn from `package.json`, Flutter
from `.fvmrc`, Xcode and CocoaPods. Run `yarn install --immutable` and
`(cd gui && fvm flutter pub get)` once. With the packages and macOS engine cached,
the journey uses loopback only. The test supplies its own repository data, settings
and dummy tokens. A logged-in macOS desktop session is required.

1. Flutter opens the debug app. The driver uses the wizard's GitHub and GitLab defaults,
   enters the endpoints and dummy tokens, turns off dry run and reviews preflight.
   **Start Migration** is disabled on the GFRM-26 revision. The test passes the reviewed
   request to the production controller. End-to-end coverage of the Start button is pending.
2. The fixture seeds two commits and two corresponding semver releases. The runtime selects
   migration tags from source releases. Only the second release has an attachment. The
   first tag succeeds and every attempt to create the second receives HTTP 503. After
   the driver observes the partial result, the fixture saves the first snapshot, checks
   the log and destination and lifts the fault.
3. The driver clicks **Retry Failed Tags**. The fixture checks the retry write sequence,
   both final commit references, release names and notes, asset link and exact binary bytes.
   Each invocation starts with a fresh port, empty destination and temporary app workdir.
   The test-only transport restricts connections to that port and disables redirects.

Open the evidence directory printed by the command. Use `--out <directory>` to select its
parent. Each run creates a new subdirectory. `partial/` and `resumed/` contain captures
of the Flutter window content, destination snapshots and copies of the runtime's
`migration-log.jsonl`, `summary.json` and `failed-tags.txt`. Paths inside the summaries refer
to the original temporary workdir. The root `destination.json` records tag attempts, release
writes, attachment bytes (hex) and unexpected HTTP operations. `report.json` identifies the
scenario, local HEAD, dirty state, timings, status and artifact paths.

The single-case run records its artifact hashes in `native.json` on a clean checkout. Ticket acceptance uses the two-case package below.

Run `yarn e2e:local --keep-failure` for the negative control. The second attempt also
receives 503. The command must exit nonzero. Run the normal command twice and compare the
independent initial writes to check isolation. Reverse direction, the six-pair matrix,
native Windows/Linux and the distributed build have pending coverage. Unsupported directions
and `--matrix` exit nonzero. Real-forge smoke is a separate operation.

## CI and review

The [policy](../../.github/desktop-e2e.json) declares the runner, affected paths,
command and expected evidence. Quality Checks runs it on macOS at the PR head, cancels
superseded runs and retains artifacts for 14 days. The pilot is informational on integration PRs and required on promotions to `main`. Build time
covers the Flutter command through its built-app message. Journey time starts at the native
test handshake and includes teardown. GitHub Actions records job queue and attempt times.

The review checklist shows passed, failed, pending or waived by the path policy.
It reads the artifact for the selected run attempt and verifies the scenario, clean head,
run ID, attempt and presence of required files. A green job alone cannot certify the pilot.
Wizard start, human review, platform acceptance and external service compatibility have their own evidence.

For full ticket acceptance, run `yarn e2e:acceptance` on a clean checkout. It executes the
two contracted scenarios and prints the path to the HTML/ZIP package. Pass the ZIP's parent
as the ticket validator's evidence directory. The single-journey command remains available
for debugging. See the [project playbook](testing-playbook.md#journey-catalog-and-ticket-acceptance).
