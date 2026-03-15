# reserve-port - Developer Guide for Claude

## CLAUDE.md Documentation Standards

**Critical: Token-Conscious Documentation**

- Be concise and instructional, not exhaustive
- No duplicate content across sections
- CLAUDE.md is for instructions, not code dumps

**This file is for developers working ON the CLI tool, not users.**

## Project Purpose

**CLI tool** that provides a centralized port reservation registry for development machines. Maps app names to port numbers in a global JSON registry with advisory file locking. Supports project-local config files for team workflows.

## Architecture Quick Reference

**Source files** (`src/`):

- `index.ts` - Main handler logic and pure library export (handleReserve, handleRelease, handleGet, handleList, handleCheck, handleInit, handleAdd, handleRemove, handleStatus, handleClean)
- `cli.ts` - CLI entry point (imports `main()` from index.ts, calls it, handles process exit)
- `lib/cli.ts` - Subcommand-first argument parsing and validation
- `lib/registry.ts` - Global registry CRUD + advisory file locking (O_CREAT|O_EXCL)
- `lib/config.ts` - Project config discovery (walk-up), read/write, app management
- `lib/format.ts` - Output formatting (table/json/plain/key-value), TTY detection, color

**Test files:**

- `lib/cli.test.ts` - Unit tests for CLI parsing
- `lib/registry.test.ts` - Unit tests for registry operations + locking
- `lib/config.test.ts` - Unit tests for config discovery + CRUD
- `lib/format.test.ts` - Unit tests for output formatting
- `e2e/cli.e2e.test.ts` - End-to-end integration tests

**Key patterns:**

- **Subcommand dispatch** - First positional arg is command (reserve, release, get, etc.)
- **Config-aware commands** - reserve, release, get read `.reserve-port/config.json` when no `--name`
- **Advisory file locking** - O_CREAT|O_EXCL for atomic lock creation, stale detection via PID + 30s timeout
- **Platform-specific paths** - XDG on Linux, ~/Library on macOS, %LOCALAPPDATA% on Windows
- **Walk-up config discovery** - Like .git, searches parent dirs for `.reserve-port/config.json`
- **Data to stdout, diagnostics to stderr** - Per Unix CLI conventions

**Build output:**

- `dist/cli.js` - CLI entry point (calls `main()`, handles exit)
- `dist/index.js` - Library export (pure, no side effects)
- `dist/index.d.ts` - TypeScript declarations
- `bin/reserve-port.js` - Shebang wrapper (imports `dist/cli.js`)

## Development Workflow

**Setup:**

```bash
git clone → npm install → npm run build
```

**Change cycle:**

```bash
# Edit src/ files
npm run validate  # lint + typecheck + test
npm run build     # build bundle
```

**Test the CLI locally:**

```bash
npm run build
node bin/reserve-port.js reserve -n test -p 4000
node bin/reserve-port.js list
node bin/reserve-port.js get -n test
node bin/reserve-port.js release -n test
```

## Testing Strategy

**Unit tests** - Pure function testing

- `cli.test.ts` - Argument parsing, validation, security (path traversal)
- `registry.test.ts` - Registry CRUD, locking, stale detection, corrupt recovery
- `config.test.ts` - Config discovery, walk-up, add/remove apps
- `format.test.ts` - Output formatting, TTY detection

**E2E tests** (`e2e/cli.e2e.test.ts`) - Real CLI execution via `spawnSync`

- Full command workflows (reserve → get → list → release)
- Config-aware batch operations
- Exit code verification
- Uses `RESERVE_PORT_REGISTRY` env var for test isolation

**Key commands:**

```bash
npm test           # Run tests once
npm run test:watch # Watch mode
npm run test:coverage # With coverage report (80% threshold)
```

## npm Scripts Reference

| Script                    | Purpose                                        |
| ------------------------- | ---------------------------------------------- |
| `npm run dev`             | Watch mode (tsup)                              |
| `npm run build`           | Production build                               |
| `npm test`                | Run tests                                      |
| `npm run validate`        | lint + typecheck + test                        |
| `npm run release:prepare` | Full pre-release validation                    |
| `npm run release`         | Bump version + update CHANGELOG + commit + tag |

## Key Metadata

- **Repo:** github.com/radleta/reserve-port
- **Package:** `@radleta/reserve-port`
- **Author:** Richard Adleta
- **License:** MIT
- **Engines:** Node 20+
- **Dependencies:** None (zero runtime dependencies)

## Registry File Locking

**Lock protocol:**

1. `openSync(lockPath, O_CREAT | O_EXCL | O_WRONLY)` - atomic create-if-not-exists
2. Write `{ pid, timestamp }` to lock file
3. Read registry → modify → write registry
4. `unlinkSync(lockPath)` - release lock

**Stale detection:** If lock file exists, check if owning PID is alive (`process.kill(pid, 0)`) and if timestamp is < 30 seconds old. Break stale locks automatically.

**Retry:** 5 attempts with 100ms busy-wait between retries.

## Cross-Platform Notes

| Platform | Registry Path                                                    |
| -------- | ---------------------------------------------------------------- |
| Linux    | `$XDG_DATA_HOME/reserve-port/` or `~/.local/share/reserve-port/` |
| macOS    | `~/Library/Application Support/reserve-port/`                    |
| Windows  | `%LOCALAPPDATA%/reserve-port/`                                   |

Override with `RESERVE_PORT_REGISTRY` env var or `--registry` flag.

## Security Considerations

**Input validation in `cli.ts`:**

- Names: alphanumeric + hyphens + underscores only, no `/`, `\`, or `..` (path traversal prevention)
- Registry path: No `..` sequences
- Max lengths enforced (255 for names/descriptions, 1024 for paths)
- Port range: integer 1-65535

## Common Issues

- **Lock contention** - Two concurrent reserve calls: lock retry handles this. If lock is stale (process dead), it's broken automatically.
- **Corrupt registry** - Backed up as `.corrupt`, fresh registry started, warning printed to stderr.
- **Config not found** - Walk-up discovery searches parent directories. Commands that need config will error with a hint to run `reserve-port init`.
- **Port conflict** - Explicit `--port` that's already taken by another name errors with the owner's name.

---

**Remember:** This is developer context for building the CLI tool. For usage docs, see README.md.
