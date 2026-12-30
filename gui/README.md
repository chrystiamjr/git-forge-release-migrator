# gfrm GUI

Flutter desktop workspace for `gfrm`.

## Scope

This package currently provides the desktop scaffold for:

- macOS
- Windows
- Linux

The GUI reuses shared Dart runtime contracts from `../dart_cli` instead of
shelling out to the CLI binary.

Run Progress renders current controller state and live snapshots, including phase, lifecycle,
tag/release counters, and item outcomes. Results displays final outcomes, failure details, reported artifact paths,
and the runtime-provided resume command. Retry Failed Tags uses `DesktopRunController` to resume retryable failures
with retained context and existing retry/checkpoint files. Wizard start and artifact opening remain unavailable.
See [resume and retry](https://gfrm.envolvosystems.com.br/docs/guides/resume-and-retry).
See [runtime events](https://gfrm.envolvosystems.com.br/docs/configuration/runtime-events).

Step 2 loads eligible releases from the source using the wizard credentials. Editing the tag range filters the loaded list. A failed preview can be retried in place.

## Quick Start

From the repository root:

```bash
yarn get:flutter
yarn run:flutter:macos
```

Useful commands:

- `yarn lint:flutter`
- `yarn test:flutter`
- `yarn build:flutter:macos`
- `yarn build:flutter:windows`
- `yarn build:flutter:linux`

## Testing

The GUI has two test suites:

**Unit tests** — controllers, mappers, and business logic:
```bash
yarn test:flutter test/unit
```

**Widget flow tests** — simulated flows and user interactions across shell, dashboard, settings, and wizard:
```bash
yarn test:flutter test/e2e
```

Run all tests:
```bash
yarn test:flutter
```

Test structure:
- `test/unit/` — isolated logic without widget rendering
- `test/e2e/` — simulated widget workflows (shell navigation, wizard steps, preflight review)

Ticket validation: see [testing playbook](../docs/engineering/testing-playbook.md). Widget tests do not replace native desktop or live-forge tests.

### Native desktop retry pilot

On a configured macOS development machine run `yarn e2e:local` from the repository root.
The driver fills the wizard and clicks **Retry Failed Tags** in the running app. This revision
starts the first run through the controller after reviewing preflight. The fixture checks both
runs against the GitLab destination and saves screenshots, HTTP writes and runtime artifacts.
See the [local pilot guide](../docs/engineering/desktop-retry-pilot.md) for setup and evidence.
