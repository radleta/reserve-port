import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import {
  getRegistryDir,
  getRegistryPath,
  getLockPath,
  acquireLock,
  releaseLock,
  readRegistry,
  writeRegistry,
  withLock,
  autoAssignPort,
  reservePort,
  releasePort,
  getPort,
  listReservations,
  checkPort,
} from './registry.js';

let tempDir: string;
let registryPath: string;

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), 'reserve-port-test-'));
  registryPath = join(tempDir, 'registry.json');
});

afterEach(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe('getRegistryDir', () => {
  it('returns dirname of override path', () => {
    const dir = getRegistryDir('/custom/path/registry.json');
    expect(dir).toBe('/custom/path');
  });

  it('returns dirname of RESERVE_PORT_REGISTRY env var', () => {
    const orig = process.env['RESERVE_PORT_REGISTRY'];
    process.env['RESERVE_PORT_REGISTRY'] = '/env/path/registry.json';
    try {
      const dir = getRegistryDir();
      expect(dir).toBe('/env/path');
    } finally {
      if (orig === undefined) {
        delete process.env['RESERVE_PORT_REGISTRY'];
      } else {
        process.env['RESERVE_PORT_REGISTRY'] = orig;
      }
    }
  });

  it('returns platform-specific path when no override', () => {
    const orig = process.env['RESERVE_PORT_REGISTRY'];
    delete process.env['RESERVE_PORT_REGISTRY'];
    try {
      const dir = getRegistryDir();
      // Should contain 'reserve-port' regardless of platform
      expect(dir).toContain('reserve-port');
    } finally {
      if (orig !== undefined) {
        process.env['RESERVE_PORT_REGISTRY'] = orig;
      }
    }
  });
});

describe('getRegistryPath', () => {
  it('returns override path directly', () => {
    const path = getRegistryPath('/custom/registry.json');
    expect(path).toBe('/custom/registry.json');
  });

  it('returns RESERVE_PORT_REGISTRY env var when set', () => {
    const orig = process.env['RESERVE_PORT_REGISTRY'];
    process.env['RESERVE_PORT_REGISTRY'] = '/env/registry.json';
    try {
      const path = getRegistryPath();
      expect(path).toBe('/env/registry.json');
    } finally {
      if (orig === undefined) {
        delete process.env['RESERVE_PORT_REGISTRY'];
      } else {
        process.env['RESERVE_PORT_REGISTRY'] = orig;
      }
    }
  });

  it('returns platform-specific path with registry.json when no override', () => {
    const orig = process.env['RESERVE_PORT_REGISTRY'];
    delete process.env['RESERVE_PORT_REGISTRY'];
    try {
      const path = getRegistryPath();
      expect(path).toContain('reserve-port');
      expect(path).toMatch(/registry\.json$/);
    } finally {
      if (orig !== undefined) {
        process.env['RESERVE_PORT_REGISTRY'] = orig;
      }
    }
  });
});

describe('getLockPath', () => {
  it('returns lock path adjacent to registry', () => {
    const lockPath = getLockPath('/some/dir/registry.json');
    expect(lockPath).toBe(join('/some/dir', 'registry.lock'));
  });
});

describe('acquireLock / releaseLock', () => {
  it('acquires and releases a lock', () => {
    const lockPath = join(tempDir, 'registry.lock');
    acquireLock(lockPath);
    expect(existsSync(lockPath)).toBe(true);
    releaseLock(lockPath);
    expect(existsSync(lockPath)).toBe(false);
  });

  it('detects and breaks stale lock (dead PID)', () => {
    const lockPath = join(tempDir, 'registry.lock');
    // Write lock with a PID that definitely doesn't exist
    writeFileSync(lockPath, JSON.stringify({ pid: 999999999, timestamp: Date.now() }));
    // Should break the stale lock and acquire
    acquireLock(lockPath);
    expect(existsSync(lockPath)).toBe(true);
    releaseLock(lockPath);
  });

  it('detects and breaks stale lock (old timestamp)', () => {
    const lockPath = join(tempDir, 'registry.lock');
    // Write lock with current PID but very old timestamp
    writeFileSync(lockPath, JSON.stringify({ pid: process.pid, timestamp: Date.now() - 60_000 }));
    acquireLock(lockPath);
    expect(existsSync(lockPath)).toBe(true);
    releaseLock(lockPath);
  });
});

describe('readRegistry', () => {
  it('returns empty registry for missing file', () => {
    const registry = readRegistry(registryPath);
    expect(registry).toEqual({ version: 1, reservations: {} });
  });

  it('reads valid registry', () => {
    const data = {
      version: 1,
      reservations: { api: { port: 3000, reserved: '2026-01-01T00:00:00.000Z' } },
    };
    writeFileSync(registryPath, JSON.stringify(data));
    const registry = readRegistry(registryPath);
    expect(registry.reservations['api']?.port).toBe(3000);
  });

  it('handles corrupt registry (backs up and returns empty)', () => {
    writeFileSync(registryPath, 'not valid json{{{');
    const registry = readRegistry(registryPath);
    expect(registry).toEqual({ version: 1, reservations: {} });
    expect(existsSync(registryPath + '.corrupt')).toBe(true);
  });

  it('handles invalid structure (missing reservations)', () => {
    writeFileSync(registryPath, JSON.stringify({ version: 1 }));
    const registry = readRegistry(registryPath);
    expect(registry).toEqual({ version: 1, reservations: {} });
  });
});

describe('writeRegistry', () => {
  it('writes registry with proper JSON formatting', () => {
    const registry = {
      version: 1 as const,
      reservations: { test: { port: 3000, reserved: '2026-01-01' } },
    };
    writeRegistry(registryPath, registry);
    const content = readFileSync(registryPath, 'utf-8');
    expect(JSON.parse(content)).toEqual(registry);
    expect(content).toContain('\n'); // formatted with newlines
  });

  it('creates directory if needed', () => {
    const nestedPath = join(tempDir, 'nested', 'dir', 'registry.json');
    const registry = { version: 1 as const, reservations: {} };
    writeRegistry(nestedPath, registry);
    expect(existsSync(nestedPath)).toBe(true);
  });
});

describe('autoAssignPort', () => {
  it('assigns first port in range when empty', () => {
    const registry = { version: 1 as const, reservations: {} };
    const port = autoAssignPort(registry, 3000, 3010);
    expect(port).toBe(3000);
  });

  it('skips taken ports', () => {
    const registry = {
      version: 1 as const,
      reservations: {
        a: { port: 3000, reserved: '' },
        b: { port: 3001, reserved: '' },
      },
    };
    const port = autoAssignPort(registry, 3000, 3010);
    expect(port).toBe(3002);
  });

  it('throws on range exhaustion', () => {
    const registry = {
      version: 1 as const,
      reservations: {
        a: { port: 3000, reserved: '' },
        b: { port: 3001, reserved: '' },
        c: { port: 3002, reserved: '' },
      },
    };
    expect(() => autoAssignPort(registry, 3000, 3002)).toThrow('No available ports');
  });
});

describe('reservePort', () => {
  it('reserves a new port with auto-assign', () => {
    const result = reservePort({ name: 'api', registryPath });
    expect(result.created).toBe(true);
    expect(result.port).toBeGreaterThanOrEqual(3000);
    expect(result.name).toBe('api');
  });

  it('reserves with explicit port', () => {
    const result = reservePort({ name: 'api', port: 4000, registryPath });
    expect(result.port).toBe(4000);
    expect(result.created).toBe(true);
  });

  it('is idempotent for same name', () => {
    const r1 = reservePort({ name: 'api', registryPath });
    const r2 = reservePort({ name: 'api', registryPath });
    expect(r2.created).toBe(false);
    expect(r2.port).toBe(r1.port);
  });

  it('errors on port conflict', () => {
    reservePort({ name: 'api', port: 4000, registryPath });
    expect(() => reservePort({ name: 'web', port: 4000, registryPath })).toThrow(
      "Port 4000 is already reserved by 'api'"
    );
  });

  it('saves description', () => {
    reservePort({ name: 'api', description: 'Backend API', registryPath });
    const registry = readRegistry(registryPath);
    expect(registry.reservations['api']?.description).toBe('Backend API');
  });

  it('uses custom range', () => {
    const result = reservePort({ name: 'api', rangeStart: 8000, rangeEnd: 8010, registryPath });
    expect(result.port).toBeGreaterThanOrEqual(8000);
    expect(result.port).toBeLessThanOrEqual(8010);
  });
});

describe('releasePort', () => {
  it('releases existing reservation', () => {
    reservePort({ name: 'api', registryPath });
    const result = releasePort('api', registryPath);
    expect(result).toBe(true);
    expect(getPort('api', registryPath)).toBeNull();
  });

  it('returns false for non-existent reservation', () => {
    const result = releasePort('nonexistent', registryPath);
    expect(result).toBe(false);
  });
});

describe('getPort', () => {
  it('returns port for reserved name', () => {
    reservePort({ name: 'api', port: 5000, registryPath });
    expect(getPort('api', registryPath)).toBe(5000);
  });

  it('returns null for unknown name', () => {
    expect(getPort('unknown', registryPath)).toBeNull();
  });
});

describe('listReservations', () => {
  it('returns empty array for empty registry', () => {
    expect(listReservations(registryPath)).toEqual([]);
  });

  it('returns all reservations sorted by port', () => {
    reservePort({ name: 'web', port: 5000, registryPath });
    reservePort({ name: 'api', port: 3000, registryPath });
    const list = listReservations(registryPath);
    expect(list).toHaveLength(2);
    expect(list[0]?.name).toBe('api');
    expect(list[1]?.name).toBe('web');
  });
});

describe('checkPort', () => {
  it('returns null for free port', () => {
    expect(checkPort(3000, registryPath)).toBeNull();
  });

  it('returns owner name for taken port', () => {
    reservePort({ name: 'api', port: 3000, registryPath });
    expect(checkPort(3000, registryPath)).toBe('api');
  });
});

describe('withLock', () => {
  it('reads, modifies, and writes registry atomically', () => {
    // Seed the registry
    reservePort({ name: 'existing', port: 5000, registryPath });

    const result = withLock(registryPath, registry => {
      registry.reservations['new-app'] = { port: 5001, reserved: new Date().toISOString() };
      return { result: 'added', registry };
    });

    expect(result).toBe('added');
    expect(getPort('new-app', registryPath)).toBe(5001);
    expect(getPort('existing', registryPath)).toBe(5000);
  });

  it('releases lock even on error', () => {
    const lockPath = join(tempDir, 'registry.lock');

    expect(() =>
      withLock(registryPath, () => {
        throw new Error('intentional test error');
      })
    ).toThrow('intentional test error');

    // Lock should be released — acquiring again should work
    expect(existsSync(lockPath)).toBe(false);
  });
});

describe('reservePort — port change', () => {
  it('changes port for existing reservation', () => {
    reservePort({ name: 'api', port: 3000, registryPath });
    const result = reservePort({ name: 'api', port: 4000, registryPath });
    expect(result.created).toBe(false);
    expect(result.port).toBe(4000);
    expect(getPort('api', registryPath)).toBe(4000);
  });

  it('errors on port change conflict with another name', () => {
    reservePort({ name: 'api', port: 3000, registryPath });
    reservePort({ name: 'web', port: 4000, registryPath });
    expect(() => reservePort({ name: 'api', port: 4000, registryPath })).toThrow(
      "Port 4000 is already reserved by 'web'"
    );
  });

  it('updates description on port change', () => {
    reservePort({ name: 'api', port: 3000, registryPath });
    reservePort({ name: 'api', port: 4000, description: 'Updated API', registryPath });
    const registry = readRegistry(registryPath);
    expect(registry.reservations['api']?.description).toBe('Updated API');
  });
});

describe('acquireLock — lock data integrity', () => {
  it('writes valid lock data through the exclusively-opened fd', () => {
    const lockPath = join(tempDir, 'registry.lock');
    acquireLock(lockPath);
    const content = readFileSync(lockPath, 'utf-8');
    const data = JSON.parse(content);
    expect(data.pid).toBe(process.pid);
    expect(typeof data.timestamp).toBe('number');
    expect(data.timestamp).toBeLessThanOrEqual(Date.now());
    expect(data.timestamp).toBeGreaterThan(Date.now() - 5000);
    releaseLock(lockPath);
  });

  it('breaks lock with invalid/empty data', () => {
    const lockPath = join(tempDir, 'registry.lock');
    // Write empty lock file (simulates crash between create and write)
    writeFileSync(lockPath, '');
    // Should treat as stale and break
    acquireLock(lockPath);
    expect(existsSync(lockPath)).toBe(true);
    releaseLock(lockPath);
  });
});
