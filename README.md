# reserve-port

Cross-platform CLI for reserving development port numbers. A global registry gives every dev app a deterministic, conflict-free port.

## Install

```bash
npm install -g @radleta/reserve-port
```

Or use with npx:

```bash
npx @radleta/reserve-port reserve -n api
```

## Quick Start

```bash
# Reserve a port for an app
reserve-port reserve -n api -p 3000 -d "Backend API"

# Get the port in scripts
PORT=$(reserve-port get -n api) node server.js

# List all reservations
reserve-port list

# Release when done
reserve-port release -n api
```

## Project Config

Declare what apps your project needs in `.reserve-port/config.json`:

```bash
# Initialize config
reserve-port init

# Add apps
reserve-port add -n api -d "Backend API"
reserve-port add -n web -d "React frontend"

# Reserve all apps in one command
reserve-port reserve

# Check status
reserve-port status
```

Team members clone and run `reserve-port reserve` — ports are auto-assigned from the global registry.

### package.json integration

```json
{
  "scripts": {
    "predev": "reserve-port reserve",
    "dev:api": "PORT=$(reserve-port get -n api) node server.js",
    "dev:web": "VITE_PORT=$(reserve-port get -n web) vite --port $VITE_PORT"
  }
}
```

### Shell environment sourcing

```bash
eval $(reserve-port get)
echo "API on port $api, web on port $web"
```

## Commands

| Command   | Description                                   |
| --------- | --------------------------------------------- |
| `reserve` | Reserve ports (reads config when no `--name`) |
| `release` | Release port reservations                     |
| `get`     | Print reserved port(s) to stdout              |
| `list`    | List all reservations in global registry      |
| `check`   | Check if a port is available                  |
| `init`    | Create `.reserve-port/config.json` scaffold   |
| `add`     | Add an app to local project config            |
| `remove`  | Remove an app from local project config       |
| `status`  | Show reservation status for config apps       |
| `clean`   | Review stale entries                          |

Run `reserve-port <command> --help` for command-specific options.

## Global Options

| Option              | Alias | Description                             |
| ------------------- | ----- | --------------------------------------- |
| `--quiet`           | `-q`  | Suppress informational output           |
| `--format <fmt>`    |       | Output format: `table`, `json`, `plain` |
| `--registry <path>` |       | Override registry file path             |
| `--help`            | `-h`  | Show help                               |
| `--version`         | `-v`  | Show version                            |

## Registry Location

| Platform | Path                                                                                  |
| -------- | ------------------------------------------------------------------------------------- |
| Linux    | `$XDG_DATA_HOME/reserve-port/registry.json` (default: `~/.local/share/reserve-port/`) |
| macOS    | `~/Library/Application Support/reserve-port/registry.json`                            |
| Windows  | `%LOCALAPPDATA%\reserve-port\registry.json`                                           |

Override with `--registry <path>` or `RESERVE_PORT_REGISTRY` env var.

## Exit Codes

| Code | Meaning                                   |
| ---- | ----------------------------------------- |
| 0    | Success                                   |
| 1    | Error (invalid args, conflict, not found) |

## Requirements

Node.js >= 20.0.0

## License

MIT
