/**
 * CLI argument parsing for reserve-port.
 *
 * Subcommand-first pattern: first positional arg is the command,
 * followed by command-specific flags.
 */

// --- Types ---

export type Command =
  | 'reserve'
  | 'release'
  | 'get'
  | 'list'
  | 'check'
  | 'init'
  | 'add'
  | 'remove'
  | 'status'
  | 'clean';

export interface CliOptions {
  command?: Command;
  name?: string;
  port?: number;
  description?: string;
  range?: { start: number; end: number };
  format?: 'table' | 'json' | 'plain';
  registry?: string;
  force: boolean;
  quiet: boolean;
  help: boolean;
  version: boolean;
}

export interface ParseResult {
  success: true;
  options: CliOptions;
}

export interface ParseError {
  success: false;
  error: string;
}

export type ParseOutput = ParseResult | ParseError;

// --- Constants ---

const VALID_COMMANDS: Command[] = [
  'reserve',
  'release',
  'get',
  'list',
  'check',
  'init',
  'add',
  'remove',
  'status',
  'clean',
];
const MAX_NAME_LENGTH = 255;
const MAX_DESCRIPTION_LENGTH = 255;
const MAX_PATH_LENGTH = 1024;

// --- Validation ---

function isValidName(name: string): boolean {
  if (!name || name.length > MAX_NAME_LENGTH) {
    return false;
  }
  // Reject path separators and traversal sequences
  if (name.includes('/') || name.includes('\\') || name.includes('..')) {
    return false;
  }
  // Reject names that are only dots or whitespace
  if (/^[\s.]*$/.test(name)) {
    return false;
  }
  // Allow alphanumeric, hyphens, underscores
  if (!/^[a-zA-Z0-9_-]+$/.test(name)) {
    return false;
  }
  return true;
}

function isValidPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

function isValidRegistryPath(path: string): boolean {
  if (!path || path.length > MAX_PATH_LENGTH) {
    return false;
  }
  if (path.includes('..')) {
    return false;
  }
  return true;
}

function parseRange(value: string): { start: number; end: number } | null {
  const match = value.match(/^(\d+)-(\d+)$/);
  if (!match || !match[1] || !match[2]) {
    return null;
  }
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (!isValidPort(start) || !isValidPort(end) || start >= end) {
    return null;
  }
  return { start, end };
}

// --- Parser ---

export function parseArgs(args: string[]): ParseOutput {
  const options: CliOptions = {
    command: undefined,
    name: undefined,
    port: undefined,
    description: undefined,
    range: undefined,
    format: undefined,
    registry: undefined,
    force: false,
    quiet: false,
    help: false,
    version: false,
  };

  let i = 0;
  while (i < args.length) {
    const arg = args[i]!;

    // Help
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      i++;
      continue;
    }

    // Version
    if (arg === '--version' || arg === '-v') {
      options.version = true;
      i++;
      continue;
    }

    // Quiet
    if (arg === '--quiet' || arg === '-q') {
      options.quiet = true;
      i++;
      continue;
    }

    // Force
    if (arg === '--force') {
      options.force = true;
      i++;
      continue;
    }

    // Name
    if (arg === '--name' || arg === '-n') {
      const value = args[i + 1];
      if (!value || value.startsWith('-')) {
        return { success: false, error: 'Option --name requires a value' };
      }
      if (!isValidName(value)) {
        return {
          success: false,
          error:
            'Invalid name: must be alphanumeric with hyphens/underscores, max 255 chars, no path separators',
        };
      }
      options.name = value;
      i += 2;
      continue;
    }

    // Port
    if (arg === '--port' || arg === '-p') {
      const value = args[i + 1];
      if (!value || value.startsWith('-')) {
        return { success: false, error: 'Option --port requires a value' };
      }
      const port = Number(value);
      if (!isValidPort(port)) {
        return { success: false, error: 'Invalid port: must be integer 1-65535' };
      }
      options.port = port;
      i += 2;
      continue;
    }

    // Description
    if (arg === '--description' || arg === '-d') {
      const value = args[i + 1];
      if (value === undefined) {
        return { success: false, error: 'Option --description requires a value' };
      }
      if (value.length > MAX_DESCRIPTION_LENGTH) {
        return {
          success: false,
          error: `Description too long (max ${MAX_DESCRIPTION_LENGTH} chars)`,
        };
      }
      options.description = value.trim();
      i += 2;
      continue;
    }

    // Range
    if (arg === '--range' || arg === '-r') {
      const value = args[i + 1];
      if (!value || value.startsWith('-')) {
        return { success: false, error: 'Option --range requires a value (e.g., 3000-9999)' };
      }
      const range = parseRange(value);
      if (!range) {
        return {
          success: false,
          error: 'Invalid range: must be start-end where both are valid ports and start < end',
        };
      }
      options.range = range;
      i += 2;
      continue;
    }

    // Format
    if (arg === '--format') {
      const value = args[i + 1];
      if (value !== 'table' && value !== 'json' && value !== 'plain') {
        return { success: false, error: 'Option --format must be table, json, or plain' };
      }
      options.format = value;
      i += 2;
      continue;
    }

    // Registry
    if (arg === '--registry') {
      const value = args[i + 1];
      if (!value || value.startsWith('-')) {
        return { success: false, error: 'Option --registry requires a value' };
      }
      if (!isValidRegistryPath(value)) {
        return {
          success: false,
          error: 'Invalid registry path: must not contain ".." and must be under 1024 chars',
        };
      }
      options.registry = value;
      i += 2;
      continue;
    }

    // Unknown option
    if (arg.startsWith('-')) {
      return { success: false, error: `Unknown option: ${arg}` };
    }

    // Positional argument = command
    if (!options.command) {
      if (VALID_COMMANDS.includes(arg as Command)) {
        options.command = arg as Command;
        i++;
        continue;
      }
      return {
        success: false,
        error: `Unknown command: ${arg}. Valid commands: ${VALID_COMMANDS.join(', ')}`,
      };
    }

    // Extra positional
    return { success: false, error: `Unexpected argument: ${arg}` };
  }

  return { success: true, options };
}

// --- Validation ---

export function validateOptions(options: CliOptions): ParseOutput {
  // Help and version bypass all validation
  if (options.help || options.version) {
    return { success: true, options };
  }

  // Must have a command (unless help/version)
  if (!options.command) {
    return { success: false, error: 'No command specified. Use --help for usage information' };
  }

  // Per-command validation
  switch (options.command) {
    case 'reserve':
      // --name is optional (config fallback)
      // --port, --description, --range are optional
      if (options.port !== undefined && options.port < 1024) {
        process.stderr.write(`Warning: Port ${options.port} is in the privileged range (< 1024)\n`);
      }
      break;

    case 'release':
      // --name is optional (config fallback)
      break;

    case 'get':
      // --name is optional (config fallback)
      break;

    case 'list':
      // No required options
      break;

    case 'check':
      if (options.port === undefined) {
        return { success: false, error: 'Command "check" requires --port' };
      }
      break;

    case 'init':
      // No required options (--force optional)
      break;

    case 'add':
      if (!options.name) {
        return { success: false, error: 'Command "add" requires --name' };
      }
      break;

    case 'remove':
      if (!options.name) {
        return { success: false, error: 'Command "remove" requires --name' };
      }
      break;

    case 'status':
      // No required options (requires config, but that's checked at handler level)
      break;

    case 'clean':
      // No required options
      break;
  }

  // Cross-option validation
  if (options.range && options.command !== 'reserve') {
    return { success: false, error: 'Option --range can only be used with "reserve" command' };
  }
  if (options.force && options.command !== 'init') {
    return { success: false, error: 'Option --force can only be used with "init" command' };
  }
  if (options.description && options.command !== 'reserve' && options.command !== 'add') {
    return {
      success: false,
      error: 'Option --description can only be used with "reserve" or "add" commands',
    };
  }

  return { success: true, options };
}

// --- Help text ---

export function getHelpText(command?: Command): string {
  if (command) {
    return getCommandHelp(command);
  }

  return `reserve-port - Cross-platform CLI for reserving development port numbers

Usage:
  reserve-port <command> [options]

Commands:
  reserve     Reserve ports (reads local config when no --name given)
  release     Release port reservations
  get         Print reserved port(s) to stdout
  list        List all reservations in global registry
  check       Check if a port is available
  init        Create .reserve-port/config.json scaffold
  add         Add an app to local project config
  remove      Remove an app from local project config
  status      Show reservation status for config apps
  clean       Remove stale entries

Global Options:
  -q, --quiet            Suppress informational output
  --format <fmt>         Output format: table, json, plain (default: auto-detect TTY)
  --registry <path>      Override registry file path
  -h, --help             Show this help message
  -v, --version          Show version number

Examples:
  # Reserve all apps from project config
  reserve-port reserve

  # Reserve a specific app
  reserve-port reserve -n api -p 3000 -d "Backend API"

  # Get port for scripting
  PORT=$(reserve-port get -n api) node server.js

  # Source all config app ports
  eval $(reserve-port get)

  # Project setup
  reserve-port init
  reserve-port add -n api -d "Backend API"
  reserve-port reserve

Run 'reserve-port <command> --help' for command-specific help.
`;
}

function getCommandHelp(command: Command): string {
  switch (command) {
    case 'reserve':
      return `reserve-port reserve - Reserve ports

Usage:
  reserve-port reserve [options]

Options:
  -n, --name <name>        App name (omit to reserve all config apps)
  -p, --port <port>        Explicit port number (default: auto-assign)
  -d, --description <desc> Human-readable description
  -r, --range <from-to>    Auto-assign range (default: 3000-9999)

Behavior:
  Without --name: reads .reserve-port/config.json, reserves all apps
  With --name: reserves a single app (idempotent if already reserved)
`;

    case 'release':
      return `reserve-port release - Release port reservations

Usage:
  reserve-port release [options]

Options:
  -n, --name <name>    App name (omit to release all config apps)

Behavior:
  Without --name: reads config, releases all config apps from registry
  With --name: releases a single app
`;

    case 'get':
      return `reserve-port get - Print reserved ports

Usage:
  reserve-port get [options]

Options:
  -n, --name <name>    App name (omit to get all config app ports)

Output:
  With --name: prints just the port number (pipe-friendly)
  Without --name: prints name=port pairs (one per line, sourceable)
`;

    case 'list':
      return `reserve-port list - List all reservations

Usage:
  reserve-port list [options]

Shows every reservation in the global registry.
Default: table format when TTY, JSON when piped.
`;

    case 'check':
      return `reserve-port check - Check if a port is available

Usage:
  reserve-port check --port <port>

Options:
  -p, --port <port>    Required. Port to check

Exit codes:
  0 = port is free
  1 = port is reserved (prints owner name unless --quiet)
`;

    case 'init':
      return `reserve-port init - Create project config

Usage:
  reserve-port init [--force]

Options:
  --force    Overwrite existing config

Creates .reserve-port/config.json in the current directory.
`;

    case 'add':
      return `reserve-port add - Add app to project config

Usage:
  reserve-port add --name <name> [--description <desc>]

Options:
  -n, --name <name>        Required. App name
  -d, --description <desc> Human-readable description

Creates config if it doesn't exist (implicit init).
`;

    case 'remove':
      return `reserve-port remove - Remove app from project config

Usage:
  reserve-port remove --name <name>

Options:
  -n, --name <name>    Required. App name to remove

Does NOT release the port from the global registry.
`;

    case 'status':
      return `reserve-port status - Show config app reservation status

Usage:
  reserve-port status

Shows which config apps have reservations and which are missing.
Exit 0 if all reserved, exit 1 if any missing.
`;

    case 'clean':
      return `reserve-port clean - Remove stale entries

Usage:
  reserve-port clean

Removes stale or orphaned entries from the global registry.
`;
  }
}
