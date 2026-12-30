<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="website/static/img/logo-dark.svg">
    <img alt="gfrm logo" src="website/static/img/logo.svg" height="150">
  </picture>
</p>

# Git Forge Release Migrator (gfrm)

[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Release](https://img.shields.io/badge/release-semantic--release-informational)](./release.config.cjs)
[![Flutter SDK](https://img.shields.io/badge/Flutter%20SDK-3.41.0-02569B?logo=flutter&logoColor=white)](https://flutter.dev/)
[![Dart SDK](https://img.shields.io/badge/Dart%20SDK-3.11.0-0175C2?logo=dart&logoColor=white)](https://dart.dev/)

`gfrm` is a resilient cross-forge CLI that migrates **tags, releases, notes, and assets** across GitHub, GitLab, and
Bitbucket with idempotent retries.

Tag creation uses the commit verified during that run. See [resume and retry](https://gfrm.envolvosystems.com.br/docs/guides/resume-and-retry#missing-target-history).

The desktop migration wizard previews eligible release tags from the selected source. See the [desktop guide](https://gfrm.envolvosystems.com.br/docs/configuration/runtime-events#desktop-release-tag-preview).

## Documentation

Full documentation is available at **[gfrm.envolvosystems.com.br](https://gfrm.envolvosystems.com.br/)**.

- Use Node.js 24.24.0 for development tooling. See the [development guide](dart_cli/README.md).
- Send development PRs to `control-room`. See the [release train](docs/engineering/release-train.md).
- CI and review progress: [pipeline guide](https://gfrm.envolvosystems.com.br/docs/project/ci-and-release)

## Workspace

- `dart_cli/` holds shared Dart runtime used by CLI and desktop GUI flows.
- `gui/` holds the Flutter desktop app foundation for macOS, Windows, and Linux.

Run Progress and Results observe typed runtime state, including final outcomes, artifact paths, and retry guidance.
Results offers [Retry Failed Tags](https://gfrm.envolvosystems.com.br/docs/guides/resume-and-retry) for retryable runs with preserved context and retry files.
See [runtime events](https://gfrm.envolvosystems.com.br/docs/configuration/runtime-events).

GUI quick start:

```bash
cd gui
fvm flutter pub get
fvm flutter run -d macos
```

## License

This project is licensed under the [MIT License](LICENSE).

The source code license does not grant rights to use the `gfrm`, Git Forge Release Migrator, or Envolvo Systems
names, logos, or other brand assets beyond truthful referential use. See [TRADEMARKS.md](TRADEMARKS.md).

## Quick Start

1. Download the artifact for your OS
   from [GitHub Releases](https://github.com/chrystiamjr/git-forge-release-migrator/releases).
2. Extract the archive and run `./gfrm --help` (or `./gfrm.exe --help` on Windows).
   Use `./gfrm <command> --help` for command-specific flags such as `migrate`, `resume`, or `smoke`.
3. Configure tokens once with `./gfrm setup`.
4. Run a migration with explicit source and target URLs.
5. Use `./gfrm resume` if the run is interrupted.

Full install, configuration, command reference, and troubleshooting live in the public docs site.
