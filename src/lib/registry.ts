/**
 * Global port reservation registry with advisory file locking.
 *
 * Registry file: platform-specific location (XDG, ~/Library, %LOCALAPPDATA%)
 * Lock file: adjacent .lock file with PID + timestamp for stale detection
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  writeSync,
  unlinkSync,
  openSync,
  closeSync,
  constants,
} from 'fs';
import { join, dirname } from 'path';
import { homedir, platform } from 'os';

// --- Types ---

export interface Reservation {
  port: number;
  description?: string;
  reserved: string; // ISO 8601 timestamp
}

export interface Registry {
  version: 1;
  reservations: Record<string, Reservation>;
}

export interface ReserveOptions {
  name: string;
  port?: number;
  description?: string;
  rangeStart?: number;
  rangeEnd?: number;
  registryPath?: string;
}

interface LockData {
  pid: number;
  timestamp: number;
}

// --- Constants ---

const REGISTRY_FILENAME = 'registry.json';
const LOCK_FILENAME = 'registry.lock';
const LOCK_STALE_MS = 30_000;
const LOCK_RETRY_COUNT = 5;
const LOCK_RETRY_DELAY_MS = 100;
const DEFAULT_RANGE_START = 3000;
const DEFAULT_RANGE_END = 9999;

// --- Platform-specific paths ---

export function getRegistryDir(overridePath?: string): string {
  if (overridePath) {
    return dirname(overridePath);
  }

  const envPath = process.env['RESERVE_PORT_REGISTRY'];
  if (envPath) {
    return dirname(envPath);
  }

  const p = platform();
  const home = homedir();

  if (p === 'darwin') {
    return join(home, 'Library', 'Application Support', 'reserve-port');
  }
  if (p === 'win32') {
    const localAppData = process.env['LOCALAPPDATA'];
    if (localAppData) {
      return join(localAppData, 'reserve-port');
    }
    return join(home, 'AppData', 'Local', 'reserve-port');
  }
  // Linux and others: XDG
  const xdgDataHome = process.env['XDG_DATA_HOME'] || join(home, '.local', 'share');
  return join(xdgDataHome, 'reserve-port');
}

export function getRegistryPath(overridePath?: string): string {
  if (overridePath) {
    return overridePath;
  }

  const envPath = process.env['RESERVE_PORT_REGISTRY'];
  if (envPath) {
    return envPath;
  }

  return join(getRegistryDir(), REGISTRY_FILENAME);
}

export function getLockPath(registryPath: string): string {
  return join(dirname(registryPath), LOCK_FILENAME);
}

// --- Lock management ---

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readLockData(lockPath: string): LockData | null {
  try {
    const content = readFileSync(lockPath, 'utf-8');
    const data = JSON.parse(content) as LockData;
    if (typeof data.pid === 'number' && typeof data.timestamp === 'number') {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

function isLockStale(lockPath: string): boolean {
  const data = readLockData(lockPath);
  if (!data) {
    // Can't read lock data — treat as stale
    return true;
  }

  // Check if the owning process is dead
  if (!isProcessAlive(data.pid)) {
    return true;
  }

  // Check if the lock is older than the stale threshold
  if (Date.now() - data.timestamp > LOCK_STALE_MS) {
    return true;
  }

  return false;
}

function breakLock(lockPath: string): void {
  try {
    unlinkSync(lockPath);
  } catch {
    // Lock file may already be gone
  }
}

export function acquireLock(lockPath: string): void {
  const dir = dirname(lockPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  for (let attempt = 0; attempt < LOCK_RETRY_COUNT; attempt++) {
    try {
      // O_CREAT | O_EXCL = atomic create-if-not-exists
      // Write lock data through the same fd to avoid TOCTOU race
      const fd = openSync(lockPath, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY);
      const lockData: LockData = { pid: process.pid, timestamp: Date.now() };
      writeSync(fd, JSON.stringify(lockData));
      closeSync(fd);
      return;
    } catch (err) {
      const error = err as NodeJS.ErrnoException;
      if (error.code === 'EEXIST') {
        // Lock file exists — check if stale
        if (isLockStale(lockPath)) {
          process.stderr.write('Warning: Breaking stale lock file\n');
          breakLock(lockPath);
          // Retry immediately after breaking
          continue;
        }
        // Lock is held by a live process — wait and retry
        if (attempt < LOCK_RETRY_COUNT - 1) {
          // Synchronous sleep for simplicity in a CLI tool
          const start = Date.now();
          while (Date.now() - start < LOCK_RETRY_DELAY_MS) {
            // busy wait — acceptable for short duration in CLI
          }
          continue;
        }
        throw new Error(
          `Failed to acquire lock after ${LOCK_RETRY_COUNT} attempts. ` +
            `Lock held by PID ${readLockData(lockPath)?.pid ?? 'unknown'}. ` +
            `If this persists, delete ${lockPath} manually.`
        );
      }
      throw err;
    }
  }
}

export function releaseLock(lockPath: string): void {
  try {
    unlinkSync(lockPath);
  } catch {
    // Lock file may already be gone — that's fine
  }
}

// --- Registry CRUD ---

function createEmptyRegistry(): Registry {
  return { version: 1, reservations: {} };
}

export function readRegistry(registryPath: string): Registry {
  if (!existsSync(registryPath)) {
    return createEmptyRegistry();
  }

  try {
    const content = readFileSync(registryPath, 'utf-8');
    const data = JSON.parse(content) as Registry;

    // Basic structural validation
    if (data.version !== 1 || typeof data.reservations !== 'object' || data.reservations === null) {
      throw new Error('Invalid registry structure');
    }

    return data;
  } catch {
    // Corrupt registry — back up and start fresh
    const corruptPath = registryPath + '.corrupt';
    try {
      const content = readFileSync(registryPath, 'utf-8');
      writeFileSync(corruptPath, content);
    } catch {
      // Can't back up — just proceed
    }
    process.stderr.write(
      `Warning: Registry file was corrupt. Backed up to ${corruptPath} and starting fresh.\n`
    );
    return createEmptyRegistry();
  }
}

export function writeRegistry(registryPath: string, registry: Registry): void {
  const dir = dirname(registryPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(registryPath, JSON.stringify(registry, null, 2) + '\n');
}

export function withLock<T>(
  registryPath: string,
  fn: (registry: Registry) => { result: T; registry: Registry }
): T {
  const lockPath = getLockPath(registryPath);
  acquireLock(lockPath);
  try {
    const registry = readRegistry(registryPath);
    const { result, registry: updatedRegistry } = fn(registry);
    writeRegistry(registryPath, updatedRegistry);
    return result;
  } finally {
    releaseLock(lockPath);
  }
}

// --- Auto-assign ---

export function autoAssignPort(registry: Registry, rangeStart: number, rangeEnd: number): number {
  const usedPorts = new Set(Object.values(registry.reservations).map(r => r.port));

  for (let port = rangeStart; port <= rangeEnd; port++) {
    if (!usedPorts.has(port)) {
      return port;
    }
  }

  throw new Error(
    `No available ports in range ${rangeStart}-${rangeEnd}. ` +
      `${usedPorts.size} ports are reserved. ` +
      `Use --range to expand or 'reserve-port list' to review.`
  );
}

// --- High-level operations ---

export interface ReserveResult {
  name: string;
  port: number;
  created: boolean; // false if already existed
}

export function reservePort(options: ReserveOptions): ReserveResult {
  const registryPath = getRegistryPath(options.registryPath);
  const lockPath = getLockPath(registryPath);

  acquireLock(lockPath);
  try {
    const registry = readRegistry(registryPath);
    const existing = registry.reservations[options.name];

    // Idempotent: if name already reserved and no explicit port change, return existing
    if (existing) {
      if (options.port !== undefined && options.port !== existing.port) {
        // User wants to change the port — check for conflict
        const conflictName = Object.entries(registry.reservations).find(
          ([name, r]) => r.port === options.port && name !== options.name
        )?.[0];
        if (conflictName) {
          throw new Error(`Port ${options.port} is already reserved by '${conflictName}'`);
        }
        existing.port = options.port;
        if (options.description !== undefined) {
          existing.description = options.description;
        }
        existing.reserved = new Date().toISOString();
        writeRegistry(registryPath, registry);
        return { name: options.name, port: existing.port, created: false };
      }
      return { name: options.name, port: existing.port, created: false };
    }

    // New reservation
    let port: number;
    if (options.port !== undefined) {
      // Explicit port — check conflict
      const conflictName = Object.entries(registry.reservations).find(
        ([, r]) => r.port === options.port
      )?.[0];
      if (conflictName) {
        throw new Error(`Port ${options.port} is already reserved by '${conflictName}'`);
      }
      port = options.port;
    } else {
      // Auto-assign
      const rangeStart = options.rangeStart ?? DEFAULT_RANGE_START;
      const rangeEnd = options.rangeEnd ?? DEFAULT_RANGE_END;
      port = autoAssignPort(registry, rangeStart, rangeEnd);
    }

    const reservation: Reservation = {
      port,
      reserved: new Date().toISOString(),
    };
    if (options.description) {
      reservation.description = options.description;
    }

    registry.reservations[options.name] = reservation;
    writeRegistry(registryPath, registry);

    return { name: options.name, port, created: true };
  } finally {
    releaseLock(lockPath);
  }
}

export function releasePort(name: string, registryPath?: string): boolean {
  const path = getRegistryPath(registryPath);
  const lockPath = getLockPath(path);

  acquireLock(lockPath);
  try {
    const registry = readRegistry(path);
    if (!(name in registry.reservations)) {
      return false;
    }
    delete registry.reservations[name];
    writeRegistry(path, registry);
    return true;
  } finally {
    releaseLock(lockPath);
  }
}

export function getPort(name: string, registryPath?: string): number | null {
  const path = getRegistryPath(registryPath);
  const registry = readRegistry(path);
  return registry.reservations[name]?.port ?? null;
}

export function listReservations(registryPath?: string): Array<{ name: string } & Reservation> {
  const path = getRegistryPath(registryPath);
  const registry = readRegistry(path);
  return Object.entries(registry.reservations)
    .map(([name, r]) => ({ name, ...r }))
    .sort((a, b) => a.port - b.port);
}

export function checkPort(port: number, registryPath?: string): string | null {
  const path = getRegistryPath(registryPath);
  const registry = readRegistry(path);
  const entry = Object.entries(registry.reservations).find(([, r]) => r.port === port);
  return entry ? entry[0] : null;
}
