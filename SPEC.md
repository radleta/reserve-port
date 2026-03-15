# reserve-port

A cross-platform CLI tool that provides a centralized port reservation registry for development machines. Reserve, release, and query port assignments by name so every dev app gets a deterministic, conflict-free port.

## Problem

When working on multiple projects with dev servers, you constantly hit:

```
Error: Port 3000 is already in use
```

Existing workarounds:

- **Hardcoded ports**: Scattered across package.json scripts, docker-compose files, .env files — no single source of truth
- **Random ports**: Tools pick `0` (random), so URLs change every restart and bookmarks/configs break
- **Manual tracking**: Spreadsheets, READMEs, tribal knowledge — doesn't scale, goes stale
- **kill-port / lsof**: Reactive — kills whatever's on a port, doesn't prevent conflicts upfront

## Solution

`reserve-port` maintains a **machine-global JSON registry** that maps app names to port numbers. Reserve once, use everywhere.

1. Reserve a port for a named app (auto-assigned or explicit)
2. Query the registry from scripts, docker-compose, .env generators, etc.
3. Release when no longer needed
4. Optional project config declares what apps a repo needs — one command sets them all up

## Usage

### Config-aware commands (the happy path)

When a `.reserve-port/config.json` exists in the current directory (or any parent), commands automatically operate on all declared apps. No flags needed.

```bash
# Reserve all apps declared in config
reserve-port reserve

# Release all apps declared in config
reserve-port release

# Get all ports declared in config (key=value format)
reserve-port get

# Show status of all config apps vs global registry
reserve-port status
```

This is the intended daily workflow — declare your apps once, then forget about flags.

### Reserve a port

```bash
# With local config: reserves all declared apps in one shot
reserve-port reserve

# Single app by name (with or without config)
reserve-port reserve --name api

# Explicit port
reserve-port reserve --name api --port 3000

# With description
reserve-port reserve --name api --port 3000 --description "Backend API server"
```

### Get a port (pipe-friendly)

```bash
# Single app — prints just the port number
reserve-port get --name api
# Output: 3000

# All config apps — prints key=value pairs (sourceable)
reserve-port get
# Output:
# api=3000
# web=3001
# storybook=6006

# Source into current shell
eval $(reserve-port get)
echo $api   # 3000

# Use in scripts
PORT=$(reserve-port get -n api) node server.js
```

### Release a port

```bash
# Release all config apps
reserve-port release

# Single app
reserve-port release --name api
```

### List all reservations

```bash
reserve-port list
```

Output (TTY):

```
NAME         PORT   DESCRIPTION            RESERVED
api          3000   Backend API server     2026-03-15
web          3001   React frontend         2026-03-15
storybook    6006   Component explorer     2026-03-14
```

Output (piped/non-TTY or `--format json`):

```json
[
  { "name": "api", "port": 3000, "description": "Backend API server", "reserved": "2026-03-15T..." },
  { "name": "web", "port": 3001, "description": "React frontend", "reserved": "2026-03-15T..." }
]
```

### Check if a port is available

```bash
reserve-port check --port 3000
# Exit 0 = free, Exit 1 = taken

reserve-port check --port 3000 --quiet || echo "Port 3000 is taken"
```

### Project config workflow

```bash
# Initialize project config
reserve-port init

# Add an app to config
reserve-port add --name api --description "Backend API server"
reserve-port add --name web --description "React frontend"

# Remove an app from config
reserve-port remove --name storybook

# Reserve all config apps in global registry
reserve-port reserve

# Check what's reserved vs missing
reserve-port status

# Teardown — release all config apps from global registry
reserve-port release
```

### Status overview

```bash
reserve-port status
```

Output:

```
NAME         PORT   STATUS
api          3000   reserved
web          3001   reserved
storybook    -      missing

2 of 3 apps reserved. Run 'reserve-port reserve' to reserve missing apps.
```

## CLI Options

### Global Options

| Option              | Alias | Description                                                        |
| ------------------- | ----- | ------------------------------------------------------------------ |
| `--quiet`           | `-q`  | Suppress informational output                                      |
| `--format <fmt>`    |       | Output format: `table`, `json`, `plain` (default: auto-detect TTY) |
| `--registry <path>` |       | Override registry file path                                        |
| `--help`            | `-h`  | Show help                                                          |
| `--version`         | `-v`  | Show version                                                       |

### Commands

#### `reserve`

Reserve ports. Reads local config when no `--name` is given.

| Option              | Alias | Description                                       |
| ------------------- | ----- | ------------------------------------------------- |
| `--name <name>`     | `-n`  | App name (omit to reserve all config apps)        |
| `--port <port>`     | `-p`  | Explicit port number (default: auto-assign)       |
| `--description <d>` | `-d`  | Human-readable description                        |
| `--range <from-to>` | `-r`  | Auto-assign range override (default: `3000-9999`) |

**Behavior:**
- **No `--name`, config exists**: Reserves all apps from config. Idempotent — skips already-reserved apps. Prints summary.
- **No `--name`, no config**: Error with hint to use `--name` or `reserve-port init`.
- **With `--name`**: Reserves that single app. If already reserved, prints existing port (idempotent). Use `--port` to change.
- **`--port` conflict**: Errors if port is taken by another name.
- **`--port` omitted**: Auto-assigns lowest available in range.

#### `release`

Release port reservations. Reads local config when no `--name` is given.

| Option          | Alias | Description                                      |
| --------------- | ----- | ------------------------------------------------ |
| `--name <name>` | `-n`  | App name (omit to release all config apps)       |

**Behavior:**
- **No `--name`, config exists**: Releases all config apps from global registry. Skips apps not currently reserved.
- **No `--name`, no config**: Error with hint.
- **With `--name`**: Releases that single app. Error if not reserved.

#### `get`

Print reserved ports. Reads local config when no `--name` is given.

| Option          | Alias | Description                                    |
| --------------- | ----- | ---------------------------------------------- |
| `--name <name>` | `-n`  | App name (omit to get all config app ports)    |

**Behavior:**
- **No `--name`, config exists**: Prints all config apps as `name=port` pairs (one per line). Apps without reservations are omitted with a stderr warning.
- **With `--name`**: Prints just the port number. Exit 1 if not reserved.
- Output goes to stdout for piping; warnings to stderr.

#### `list`

List all reservations in the global registry. No required options.

- Shows every reservation on the machine, not just current project.
- Respects `--format` and `--quiet`.
- Default: `table` when TTY, `json` when piped.

#### `check`

Check if a port number is available in the registry.

| Option          | Alias | Description             |
| --------------- | ----- | ----------------------- |
| `--port <port>` | `-p`  | Required. Port to check |

- Exit 0 if port is free (not in registry).
- Exit 1 if port is reserved. Prints the reservation name unless `--quiet`.

#### `init`

Create a `.reserve-port/config.json` scaffold in the current directory.

- Errors if config already exists (use `--force` to overwrite).
- Creates `.reserve-port/` directory if needed.
- Adds `.reserve-port/` to `.gitignore` suggestions if not present... actually no — the config is meant to be committed. Only the global registry is machine-specific.

#### `add`

Add an app to the local project config.

| Option              | Alias | Description                                  |
| ------------------- | ----- | -------------------------------------------- |
| `--name <name>`     | `-n`  | Required. App name to add                    |
| `--description <d>` | `-d`  | Human-readable description                   |

**Behavior:**
- Appends to `.reserve-port/config.json`. Creates config if it doesn't exist (like implicit init).
- Errors if name already exists in config (use `remove` then `add` to update).

#### `remove`

Remove an app from the local project config.

| Option          | Alias | Description                    |
| --------------- | ----- | ------------------------------ |
| `--name <name>` | `-n`  | Required. App name to remove   |

**Behavior:**
- Removes from `.reserve-port/config.json`. Does NOT release the port from the global registry (use `release --name` for that).
- Errors if name not found in config.

#### `status`

Show reservation status for all apps in local config against the global registry.

- Exit 0 if all config apps have reservations.
- Exit 1 if any app is missing a reservation.
- Prints actionable hint when apps are missing.

Output:

```
NAME         PORT   STATUS
api          3000   reserved
web          3001   reserved
storybook    -      missing

2 of 3 apps reserved. Run 'reserve-port reserve' to reserve missing apps.
```

#### `clean`

Remove reservations that match a filter or cleanup pattern.

- Future-proofing for stale entry management.

## Config Discovery

The CLI searches for `.reserve-port/config.json` starting from the current working directory and walking up to the filesystem root (like `.git`, `.npmrc`, etc.). This means you can run commands from any subdirectory of your project.

```
/home/user/projects/my-app/src/components/  ← run command here
/home/user/projects/my-app/.reserve-port/config.json  ← found here
```

If no config is found, commands that require config (`status`, `add`, `remove`) error. Commands that optionally use config (`reserve`, `release`, `get`) fall back to requiring `--name`.

## How It Works

### Registry

Single JSON file at a platform-specific location:

```json
{
  "version": 1,
  "reservations": {
    "api": {
      "port": 3000,
      "description": "Backend API server",
      "reserved": "2026-03-15T10:30:00.000Z"
    },
    "web": {
      "port": 3001,
      "description": "React frontend",
      "reserved": "2026-03-15T10:30:05.000Z"
    }
  }
}
```

#### Platform-specific registry location

| Platform | Path                                                                                     |
| -------- | ---------------------------------------------------------------------------------------- |
| Linux    | `$XDG_DATA_HOME/reserve-port/registry.json` (default: `~/.local/share/reserve-port/`)   |
| macOS    | `~/Library/Application Support/reserve-port/registry.json`                               |
| Windows  | `%LOCALAPPDATA%\reserve-port\registry.json`                                              |

Overridable with `--registry <path>` or `RESERVE_PORT_REGISTRY` env var.

### Project Config

Optional `.reserve-port/config.json` in any project directory:

```json
{
  "apps": {
    "api": {
      "description": "Backend API server"
    },
    "web": {
      "description": "React frontend"
    },
    "storybook": {
      "description": "Component explorer"
    }
  }
}
```

- No ports — ports are machine-specific and live only in the global registry.
- Committed to git so team members can run `reserve-port reserve` after clone.
- Managed via `init`, `add`, `remove` commands or edited by hand.

### File Locking

All registry writes use advisory file locking:

```
~/.reserve-port/registry.lock
```

**Lock protocol:**
1. Attempt to create `.lock` file exclusively (O_CREAT | O_EXCL)
2. Write PID + timestamp to lock file
3. Read registry, modify, write registry
4. Delete lock file

**Stale lock detection:**
- Read PID from lock file
- If process is dead (ESRCH), break the lock
- If lock is older than 30 seconds, break the lock (safety net)

**Retry:**
- On lock contention, retry up to 5 times with 100ms backoff
- Fail with clear error if lock cannot be acquired

### Auto-assign Algorithm

When `--port` is omitted:

1. Load all currently reserved ports from registry
2. Starting from range minimum (default: 3000), find the first port not in the reserved set
3. If range exhausted, error with clear message

### Input Validation

- **Names**: Alphanumeric, hyphens, underscores. No path separators, no `..`, max 255 chars.
- **Ports**: Integer 1-65535. Warn if < 1024 (privileged).
- **Descriptions**: Max 255 chars, trimmed.
- **Range**: Two integers separated by `-`, start < end, both valid ports.
- **Registry path**: No `..` sequences, max 1024 chars.

## Examples

### The 30-second setup

```bash
cd my-project
reserve-port init
reserve-port add -n api -d "Backend API server"
reserve-port add -n web -d "React frontend"
reserve-port reserve
# Done. Ports assigned globally, config committed to git.
```

### Team onboarding

```bash
git clone https://github.com/team/project.git
cd project
npm install
reserve-port reserve    # reads .reserve-port/config.json, reserves all apps
npm run dev             # everything uses the right ports
```

### package.json scripts

```json
{
  "scripts": {
    "predev": "reserve-port reserve",
    "dev:api": "PORT=$(reserve-port get -n api) node server.js",
    "dev:web": "VITE_PORT=$(reserve-port get -n web) vite --port $VITE_PORT",
    "dev:storybook": "storybook dev -p $(reserve-port get -n storybook)"
  }
}
```

### Shell environment sourcing

```bash
# Load all project ports as environment variables
eval $(reserve-port get)
echo "API running on port $api"
echo "Web running on port $web"
```

### docker-compose integration

```bash
# Generate .env for docker-compose from config
reserve-port get > .env
docker-compose up
```

### CI — verify all apps are reserved

```bash
reserve-port status --quiet || {
  echo "Missing port reservations. Run: reserve-port reserve"
  exit 1
}
```

### Teardown — leaving a project

```bash
cd my-project
reserve-port release    # frees all config app ports from global registry
```

## Comparison with Alternatives

| Feature                  | reserve-port           | Hardcoded ports | Random (port 0)  | kill-port    |
| ------------------------ | ---------------------- | --------------- | ----------------- | ------------ |
| Central source of truth  | Yes (global registry)  | No (scattered)  | No                | No           |
| Deterministic ports      | Yes                    | Yes             | No                | N/A          |
| Conflict prevention      | Yes (registry check)   | No              | Yes (OS assigns)  | No (reactive)|
| Cross-project awareness  | Yes                    | No              | No                | No           |
| Team setup workflow      | Yes (config + reserve) | Manual          | N/A               | N/A          |
| Scriptable               | Yes (exit codes, pipe) | N/A             | Partial           | Partial      |
| Cross-platform           | Yes                    | N/A             | Yes               | Yes          |
| Zero config              | Yes                    | Yes             | Yes               | Yes          |

## Technical Details

### Dependencies

Zero runtime dependencies — uses only Node.js built-ins:

- `fs` (readFileSync, writeFileSync, mkdirSync, unlinkSync, openSync with O_CREAT|O_EXCL)
- `path` (join, dirname)
- `os` (homedir, platform)
- `process` (env, platform, pid)

### Node.js Version

Requires Node.js >= 20.0.0 (for stable ES modules)

### Exit Codes

| Code | Meaning                                        |
| ---- | ---------------------------------------------- |
| 0    | Success                                        |
| 1    | Error (invalid args, conflict, not found, etc) |

### Edge Cases

#### Concurrent reservations

Two `reserve-port reserve` calls at the same time: the advisory lock file ensures only one writes at a time. Second caller retries after short backoff.

#### Registry corruption

If the registry JSON is malformed (e.g., machine crash mid-write):
- Attempt to parse; if invalid, back up the corrupt file as `registry.json.corrupt`
- Start fresh with empty registry
- Print warning to stderr

#### Orphaned lock files

If the process dies while holding the lock:
- Next caller detects stale PID (process dead) or stale timestamp (> 30s)
- Breaks the lock and proceeds
- Prints warning to stderr

#### Port range exhaustion

If all ports in the range are reserved:
- Clear error message listing the range and how many ports are taken
- Suggest using `--range` to expand or `reserve-port list` to review

## File Structure

```
reserve-port/
  src/
    index.ts              # Main handler logic (command dispatch)
    cli.ts                # CLI entry point (shebang wrapper)
    lib/
      cli.ts              # Argument parsing and validation
      registry.ts         # Registry file CRUD + locking
      config.ts           # Project config file operations + discovery
      format.ts           # Output formatting (table/json/plain)
  bin/
    reserve-port.js       # Shebang wrapper
  dist/
    cli.js                # Compiled ESM bundle
    index.js              # Library export
    index.d.ts            # TypeScript declarations
  package.json
  README.md
  LICENSE
```

## Prior Art

- [portfinder](https://www.npmjs.com/package/portfinder) - Finds available ports (no reservation)
- [get-port](https://www.npmjs.com/package/get-port) - Gets available port (no persistence)
- [kill-port](https://www.npmjs.com/package/kill-port) - Kills process on port (reactive, no registry)
- [@radleta/just-one](https://www.npmjs.com/package/@radleta/just-one) - Sibling tool for single-instance process management

## License

MIT
