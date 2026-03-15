# Changelog

All notable changes to this project will be documented in this file. See [standard-version](https://github.com/conventional-changelog/standard-version) for commit conventions.

## 0.1.0 (Unreleased)

### Features

- Initial release
- Global port reservation registry with advisory file locking
- Commands: reserve, release, get, list, check, init, add, remove, status, clean
- Project config support (`.reserve-port/config.json`) with walk-up discovery
- Config-aware commands: `reserve`, `release`, `get` read local config when no `--name`
- Auto-assign ports from configurable range (default: 3000-9999)
- Multiple output formats: table (TTY), JSON (piped), plain
- Cross-platform registry paths (XDG, ~/Library, %LOCALAPPDATA%)
- Zero runtime dependencies
