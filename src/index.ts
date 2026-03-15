/**
 * reserve-port - Cross-platform CLI for reserving development port numbers
 *
 * This module exports main() as a pure library function with no side effects.
 * The CLI entry point (src/cli.ts) imports and calls main().
 */

import { createRequire } from 'module';
import { parseArgs, validateOptions, getHelpText, type CliOptions } from './lib/cli.js';
import { reservePort, releasePort, getPort, listReservations, checkPort } from './lib/registry.js';
import { findConfig, initConfig, addApp, removeApp, getConfigApps } from './lib/config.js';
import {
  detectFormat,
  formatTable,
  formatJson,
  formatPlain,
  formatKeyValue,
  formatStatusTable,
} from './lib/format.js';
import { join } from 'path';

// Read version from package.json at runtime
const require = createRequire(import.meta.url);
const { version: VERSION } = require('../package.json');

// --- Output helpers ---

function log(message: string, options: CliOptions): void {
  if (!options.quiet) {
    process.stderr.write(message + '\n');
  }
}

function logError(message: string): void {
  process.stderr.write(message + '\n');
}

// --- Command handlers ---

function handleReserve(options: CliOptions): number {
  const registryPath = options.registry;

  if (options.name) {
    // Single app reservation
    try {
      const result = reservePort({
        name: options.name,
        port: options.port,
        description: options.description,
        rangeStart: options.range?.start,
        rangeEnd: options.range?.end,
        registryPath,
      });

      if (result.created) {
        log(`Reserved '${result.name}' on port ${result.port}`, options);
      } else {
        log(`'${result.name}' already reserved on port ${result.port}`, options);
      }
      return 0;
    } catch (err) {
      logError(`Error: ${err instanceof Error ? err.message : String(err)}`);
      return 1;
    }
  }

  // Config-based reservation
  const configPath = findConfig();
  if (!configPath) {
    logError('Error: No --name specified and no .reserve-port/config.json found.');
    logError(
      'Use --name <name> to reserve a single app, or run "reserve-port init" to create a config.'
    );
    return 1;
  }

  const apps = getConfigApps(configPath);
  if (apps.length === 0) {
    log('No apps declared in config. Use "reserve-port add" to add apps.', options);
    return 0;
  }

  let created = 0;
  let existing = 0;
  let errors = 0;

  for (const app of apps) {
    try {
      const result = reservePort({
        name: app.name,
        description: app.description,
        rangeStart: options.range?.start,
        rangeEnd: options.range?.end,
        registryPath,
      });

      if (result.created) {
        log(`Reserved '${result.name}' on port ${result.port}`, options);
        created++;
      } else {
        log(`'${result.name}' already reserved on port ${result.port}`, options);
        existing++;
      }
    } catch (err) {
      logError(
        `Error reserving '${app.name}': ${err instanceof Error ? err.message : String(err)}`
      );
      errors++;
    }
  }

  log(
    `\n${created} reserved, ${existing} already existed${errors > 0 ? `, ${errors} errors` : ''}`,
    options
  );
  return errors > 0 ? 1 : 0;
}

function handleRelease(options: CliOptions): number {
  const registryPath = options.registry;

  if (options.name) {
    const released = releasePort(options.name, registryPath);
    if (released) {
      log(`Released '${options.name}'`, options);
      return 0;
    } else {
      logError(`Error: '${options.name}' is not reserved`);
      return 1;
    }
  }

  // Config-based release
  const configPath = findConfig();
  if (!configPath) {
    logError('Error: No --name specified and no .reserve-port/config.json found.');
    logError('Use --name <name> to release a single app.');
    return 1;
  }

  const apps = getConfigApps(configPath);
  let released = 0;
  let skipped = 0;

  for (const app of apps) {
    if (releasePort(app.name, registryPath)) {
      log(`Released '${app.name}'`, options);
      released++;
    } else {
      skipped++;
    }
  }

  log(`\n${released} released, ${skipped} were not reserved`, options);
  return 0;
}

function handleGet(options: CliOptions): number {
  const registryPath = options.registry;

  if (options.name) {
    const port = getPort(options.name, registryPath);
    if (port === null) {
      logError(`Error: '${options.name}' is not reserved`);
      return 1;
    }
    // Data to stdout — just the port number
    process.stdout.write(String(port) + '\n');
    return 0;
  }

  // Config-based get
  const configPath = findConfig();
  if (!configPath) {
    logError('Error: No --name specified and no .reserve-port/config.json found.');
    logError('Use --name <name> to get a single app port.');
    return 1;
  }

  const apps = getConfigApps(configPath);
  const entries: Array<{ key: string; value: string | number }> = [];

  for (const app of apps) {
    const port = getPort(app.name, registryPath);
    if (port !== null) {
      entries.push({ key: app.name, value: port });
    } else {
      // Warnings to stderr
      process.stderr.write(`Warning: '${app.name}' is not reserved\n`);
    }
  }

  if (entries.length > 0) {
    process.stdout.write(formatKeyValue(entries) + '\n');
  }
  return 0;
}

function handleList(options: CliOptions): number {
  const registryPath = options.registry;
  const reservations = listReservations(registryPath);

  if (reservations.length === 0) {
    log('No reservations', options);
    return 0;
  }

  const format = detectFormat(options.format);

  if (format === 'json') {
    process.stdout.write(formatJson(reservations) + '\n');
    return 0;
  }

  const rows = reservations.map(r => ({
    name: r.name,
    port: r.port,
    description: r.description ?? '',
    reserved: r.reserved.split('T')[0] ?? r.reserved,
  }));

  if (format === 'plain') {
    process.stdout.write(formatPlain(rows, ['name', 'port', 'description', 'reserved']) + '\n');
  } else {
    process.stdout.write(formatTable(rows, ['name', 'port', 'description', 'reserved']) + '\n');
  }
  return 0;
}

function handleCheck(options: CliOptions): number {
  const registryPath = options.registry;
  const port = options.port!;
  const owner = checkPort(port, registryPath);

  if (owner === null) {
    log(`Port ${port} is free`, options);
    return 0;
  }

  if (!options.quiet) {
    process.stderr.write(`Port ${port} is reserved by '${owner}'\n`);
  }
  return 1;
}

function handleInit(options: CliOptions): number {
  try {
    const configPath = initConfig(process.cwd(), options.force);
    log(`Created ${configPath}`, options);
    return 0;
  } catch (err) {
    logError(`Error: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}

function handleAdd(options: CliOptions): number {
  const name = options.name!;

  // Find config, or create implicitly
  let configPath = findConfig();
  if (!configPath) {
    configPath = join(process.cwd(), '.reserve-port', 'config.json');
    try {
      initConfig(process.cwd());
      log(`Created ${configPath}`, options);
    } catch {
      // Config may have been created by another process — try to proceed
    }
  }

  try {
    addApp(configPath, name, options.description);
    log(`Added '${name}' to config`, options);
    return 0;
  } catch (err) {
    logError(`Error: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}

function handleRemove(options: CliOptions): number {
  const name = options.name!;
  const configPath = findConfig();

  if (!configPath) {
    logError('Error: No .reserve-port/config.json found.');
    return 1;
  }

  try {
    removeApp(configPath, name);
    log(`Removed '${name}' from config`, options);
    return 0;
  } catch (err) {
    logError(`Error: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}

function handleStatus(options: CliOptions): number {
  const configPath = findConfig();
  if (!configPath) {
    logError('Error: No .reserve-port/config.json found. Run "reserve-port init" first.');
    return 1;
  }

  const registryPath = options.registry;
  const apps = getConfigApps(configPath);

  if (apps.length === 0) {
    log('No apps declared in config.', options);
    return 0;
  }

  const format = detectFormat(options.format);
  const rows: Array<{ name: string; port: string | number; status: string }> = [];
  let missing = 0;

  for (const app of apps) {
    const port = getPort(app.name, registryPath);
    if (port !== null) {
      rows.push({ name: app.name, port, status: 'reserved' });
    } else {
      rows.push({ name: app.name, port: '-', status: 'missing' });
      missing++;
    }
  }

  if (format === 'json') {
    process.stdout.write(formatJson(rows) + '\n');
  } else {
    process.stdout.write(formatStatusTable(rows) + '\n');
  }

  if (missing > 0) {
    const reserved = apps.length - missing;
    log(
      `\n${reserved} of ${apps.length} apps reserved. Run 'reserve-port reserve' to reserve missing apps.`,
      options
    );
    return 1;
  }

  return 0;
}

function handleClean(options: CliOptions): number {
  const reservations = listReservations(options.registry);

  if (reservations.length === 0) {
    log('No entries to clean', options);
    return 0;
  }

  // For v1, clean is a no-op since we don't have liveness checks.
  // The registry only contains explicit reservations, not auto-detected processes.
  // Stale entries are those the user forgot to release — list them for review.
  log(
    `Registry contains ${reservations.length} reservation(s). Use 'reserve-port list' to review.`,
    options
  );
  log(`Use 'reserve-port release -n <name>' to release specific entries.`, options);
  return 0;
}

// --- Main ---

async function main(): Promise<number> {
  const args = process.argv.slice(2);

  const parseResult = parseArgs(args);
  if (!parseResult.success) {
    logError(`Error: ${parseResult.error}`);
    logError('Use --help for usage information');
    return 1;
  }

  const options = parseResult.options;

  const validateResult = validateOptions(options);
  if (!validateResult.success) {
    logError(`Error: ${validateResult.error}`);
    logError('Use --help for usage information');
    return 1;
  }

  // Help
  if (options.help) {
    process.stdout.write(getHelpText(options.command));
    return 0;
  }

  // Version
  if (options.version) {
    process.stdout.write(`reserve-port v${VERSION}\n`);
    return 0;
  }

  // Dispatch to handler
  switch (options.command) {
    case 'reserve':
      return handleReserve(options);
    case 'release':
      return handleRelease(options);
    case 'get':
      return handleGet(options);
    case 'list':
      return handleList(options);
    case 'check':
      return handleCheck(options);
    case 'init':
      return handleInit(options);
    case 'add':
      return handleAdd(options);
    case 'remove':
      return handleRemove(options);
    case 'status':
      return handleStatus(options);
    case 'clean':
      return handleClean(options);
    default:
      logError('Error: No command specified. Use --help for usage information');
      return 1;
  }
}

export { main };
