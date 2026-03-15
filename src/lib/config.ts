/**
 * Project config management for reserve-port.
 *
 * Handles .reserve-port/config.json — discovery (walk up directory tree),
 * read, write, and app management (add/remove).
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join, dirname, resolve } from 'path';

// --- Types ---

export interface AppEntry {
  description?: string;
}

export interface ConfigFile {
  apps: Record<string, AppEntry>;
}

// --- Constants ---

const CONFIG_DIR = '.reserve-port';
const CONFIG_FILENAME = 'config.json';

// --- Config discovery ---

/**
 * Walk up from startDir looking for .reserve-port/config.json.
 * Returns full path to config.json, or null if not found.
 */
export function findConfig(startDir?: string): string | null {
  let dir = resolve(startDir ?? process.cwd());

  while (true) {
    const configPath = join(dir, CONFIG_DIR, CONFIG_FILENAME);
    if (existsSync(configPath)) {
      return configPath;
    }

    const parent = dirname(dir);
    if (parent === dir) {
      // Reached filesystem root
      return null;
    }
    dir = parent;
  }
}

// --- Config CRUD ---

export function readConfig(configPath: string): ConfigFile {
  const content = readFileSync(configPath, 'utf-8');
  const data = JSON.parse(content) as ConfigFile;

  if (typeof data.apps !== 'object' || data.apps === null) {
    throw new Error(`Invalid config file: missing or invalid "apps" field in ${configPath}`);
  }

  return data;
}

export function writeConfig(configPath: string, config: ConfigFile): void {
  const dir = dirname(configPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n');
}

export function initConfig(dir: string, force?: boolean): string {
  const configDir = join(dir, CONFIG_DIR);
  const configPath = join(configDir, CONFIG_FILENAME);

  if (existsSync(configPath) && !force) {
    throw new Error(`Config already exists at ${configPath}. Use --force to overwrite.`);
  }

  const emptyConfig: ConfigFile = { apps: {} };
  writeConfig(configPath, emptyConfig);
  return configPath;
}

// --- App management ---

export function addApp(configPath: string, name: string, description?: string): void {
  const config = readConfig(configPath);

  if (name in config.apps) {
    throw new Error(`App '${name}' already exists in config. Use 'remove' then 'add' to update.`);
  }

  const entry: AppEntry = {};
  if (description) {
    entry.description = description;
  }
  config.apps[name] = entry;
  writeConfig(configPath, config);
}

export function removeApp(configPath: string, name: string): void {
  const config = readConfig(configPath);

  if (!(name in config.apps)) {
    throw new Error(`App '${name}' not found in config.`);
  }

  delete config.apps[name];
  writeConfig(configPath, config);
}

export function getConfigApps(configPath: string): Array<{ name: string; description?: string }> {
  const config = readConfig(configPath);
  return Object.entries(config.apps).map(([name, entry]) => ({
    name,
    description: entry.description,
  }));
}
