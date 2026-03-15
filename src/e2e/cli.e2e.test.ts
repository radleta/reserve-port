/**
 * End-to-end tests for reserve-port CLI
 * These tests run the actual CLI binary and verify full workflows
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

const CLI = join(process.cwd(), 'bin', 'reserve-port.js');

function run(
  args: string[],
  options?: { cwd?: string; env?: Record<string, string> }
): { stdout: string; stderr: string; exitCode: number } {
  const env = {
    ...process.env,
    ...options?.env,
    NO_COLOR: '1',
  };

  const result = spawnSync('node', [CLI, ...args], {
    encoding: 'utf-8',
    cwd: options?.cwd ?? process.cwd(),
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  return {
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    exitCode: result.status ?? 1,
  };
}

let tempDir: string;
let registryPath: string;
let registryEnv: Record<string, string>;

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), 'reserve-port-e2e-'));
  registryPath = join(tempDir, 'registry.json');
  registryEnv = { RESERVE_PORT_REGISTRY: registryPath };
});

afterEach(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe('help and version', () => {
  it('--help prints usage', () => {
    const { stdout, exitCode } = run(['--help'], { env: registryEnv });
    expect(exitCode).toBe(0);
    expect(stdout).toContain('reserve-port');
    expect(stdout).toContain('Commands:');
  });

  it('--version prints version', () => {
    const { stdout, exitCode } = run(['--version'], { env: registryEnv });
    expect(exitCode).toBe(0);
    expect(stdout).toContain('reserve-port v');
  });

  it('command --help prints command help', () => {
    const { stdout, exitCode } = run(['reserve', '--help'], { env: registryEnv });
    expect(exitCode).toBe(0);
    expect(stdout).toContain('--name');
  });
});

describe('reserve command', () => {
  it('reserves with auto-assign', () => {
    const { stderr, exitCode } = run(['reserve', '-n', 'test-app'], { env: registryEnv });
    expect(exitCode).toBe(0);
    expect(stderr).toContain('Reserved');
    expect(stderr).toContain('test-app');
  });

  it('reserves with explicit port', () => {
    const { stderr, exitCode } = run(['reserve', '-n', 'test-app', '-p', '4567'], {
      env: registryEnv,
    });
    expect(exitCode).toBe(0);
    expect(stderr).toContain('4567');
  });

  it('is idempotent', () => {
    run(['reserve', '-n', 'test-app', '-p', '4000'], { env: registryEnv });
    const { stderr, exitCode } = run(['reserve', '-n', 'test-app'], { env: registryEnv });
    expect(exitCode).toBe(0);
    expect(stderr).toContain('already reserved');
    expect(stderr).toContain('4000');
  });

  it('errors on port conflict', () => {
    run(['reserve', '-n', 'app1', '-p', '4000'], { env: registryEnv });
    const { stderr, exitCode } = run(['reserve', '-n', 'app2', '-p', '4000'], { env: registryEnv });
    expect(exitCode).toBe(1);
    expect(stderr).toContain('already reserved');
  });

  it('errors without name or config', () => {
    const { stderr, exitCode } = run(['reserve'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(1);
    expect(stderr).toContain('No --name');
  });

  it('reserves all config apps', () => {
    // Create config
    const configDir = join(tempDir, '.reserve-port');
    mkdirSync(configDir, { recursive: true });
    writeFileSync(
      join(configDir, 'config.json'),
      JSON.stringify({
        apps: { api: { description: 'Backend' }, web: {} },
      })
    );

    const { stderr, exitCode } = run(['reserve'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(0);
    expect(stderr).toContain('api');
    expect(stderr).toContain('web');
    expect(stderr).toContain('2 reserved');
  });
});

describe('get command', () => {
  it('prints port to stdout', () => {
    run(['reserve', '-n', 'test-app', '-p', '5555'], { env: registryEnv });
    const { stdout, exitCode } = run(['get', '-n', 'test-app'], { env: registryEnv });
    expect(exitCode).toBe(0);
    expect(stdout.trim()).toBe('5555');
  });

  it('exits 1 for unknown name', () => {
    const { exitCode } = run(['get', '-n', 'nonexistent'], { env: registryEnv });
    expect(exitCode).toBe(1);
  });

  it('prints key=value for config apps', () => {
    // Reserve apps
    run(['reserve', '-n', 'api', '-p', '3000'], { env: registryEnv });
    run(['reserve', '-n', 'web', '-p', '3001'], { env: registryEnv });

    // Create config
    const configDir = join(tempDir, '.reserve-port');
    mkdirSync(configDir, { recursive: true });
    writeFileSync(
      join(configDir, 'config.json'),
      JSON.stringify({
        apps: { api: {}, web: {} },
      })
    );

    const { stdout, exitCode } = run(['get'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(0);
    expect(stdout).toContain('api=3000');
    expect(stdout).toContain('web=3001');
  });
});

describe('release command', () => {
  it('releases a reservation', () => {
    run(['reserve', '-n', 'test-app'], { env: registryEnv });
    const { stderr, exitCode } = run(['release', '-n', 'test-app'], { env: registryEnv });
    expect(exitCode).toBe(0);
    expect(stderr).toContain('Released');
  });

  it('errors for non-existent reservation', () => {
    const { exitCode } = run(['release', '-n', 'nonexistent'], { env: registryEnv });
    expect(exitCode).toBe(1);
  });
});

describe('list command', () => {
  it('lists reservations', () => {
    run(['reserve', '-n', 'api', '-p', '3000', '-d', 'Backend'], { env: registryEnv });
    const { stdout, exitCode } = run(['list', '--format', 'json'], { env: registryEnv });
    expect(exitCode).toBe(0);
    const data = JSON.parse(stdout);
    expect(data).toHaveLength(1);
    expect(data[0].name).toBe('api');
    expect(data[0].port).toBe(3000);
  });

  it('defaults to table format', () => {
    run(['reserve', '-n', 'api', '-p', '3000', '-d', 'Backend'], { env: registryEnv });
    const { stdout, exitCode } = run(['list'], { env: registryEnv });
    expect(exitCode).toBe(0);
    expect(stdout).toContain('NAME');
    expect(stdout).toContain('PORT');
    expect(stdout).toContain('api');
    expect(stdout).toContain('3000');
    // Should NOT be JSON
    expect(stdout).not.toMatch(/^\s*\[/);
  });

  it('shows empty message for no reservations', () => {
    const { stderr, exitCode } = run(['list'], { env: registryEnv });
    expect(exitCode).toBe(0);
    expect(stderr).toContain('No reservations');
  });
});

describe('check command', () => {
  it('exits 0 for free port', () => {
    const { exitCode } = run(['check', '-p', '9999'], { env: registryEnv });
    expect(exitCode).toBe(0);
  });

  it('exits 1 for taken port', () => {
    run(['reserve', '-n', 'api', '-p', '3000'], { env: registryEnv });
    const { stderr, exitCode } = run(['check', '-p', '3000'], { env: registryEnv });
    expect(exitCode).toBe(1);
    expect(stderr).toContain('api');
  });

  it('suppresses output with --quiet', () => {
    run(['reserve', '-n', 'api', '-p', '3000'], { env: registryEnv });
    const { stderr, exitCode } = run(['check', '-p', '3000', '-q'], { env: registryEnv });
    expect(exitCode).toBe(1);
    expect(stderr).toBe('');
  });
});

describe('init command', () => {
  it('creates config scaffold', () => {
    const { stderr, exitCode } = run(['init'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(0);
    expect(stderr).toContain('Created');
  });

  it('errors if config exists', () => {
    run(['init'], { env: registryEnv, cwd: tempDir });
    const { exitCode } = run(['init'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(1);
  });

  it('overwrites with --force', () => {
    run(['init'], { env: registryEnv, cwd: tempDir });
    const { exitCode } = run(['init', '--force'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(0);
  });
});

describe('add command', () => {
  it('adds app to config', () => {
    run(['init'], { env: registryEnv, cwd: tempDir });
    const { stderr, exitCode } = run(['add', '-n', 'api', '-d', 'Backend API'], {
      env: registryEnv,
      cwd: tempDir,
    });
    expect(exitCode).toBe(0);
    expect(stderr).toContain('Added');
  });

  it('creates config implicitly', () => {
    const { stderr, exitCode } = run(['add', '-n', 'api'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(0);
    expect(stderr).toContain('Added');
  });

  it('errors on duplicate', () => {
    run(['add', '-n', 'api'], { env: registryEnv, cwd: tempDir });
    const { exitCode } = run(['add', '-n', 'api'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(1);
  });
});

describe('remove command', () => {
  it('removes app from config', () => {
    run(['add', '-n', 'api'], { env: registryEnv, cwd: tempDir });
    const { stderr, exitCode } = run(['remove', '-n', 'api'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(0);
    expect(stderr).toContain('Removed');
  });

  it('errors for non-existent app', () => {
    run(['init'], { env: registryEnv, cwd: tempDir });
    const { exitCode } = run(['remove', '-n', 'nonexistent'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(1);
  });
});

describe('status command', () => {
  it('shows all reserved (exit 0)', () => {
    // Create config and reserve
    const configDir = join(tempDir, '.reserve-port');
    mkdirSync(configDir, { recursive: true });
    writeFileSync(
      join(configDir, 'config.json'),
      JSON.stringify({
        apps: { api: {} },
      })
    );
    run(['reserve', '-n', 'api', '-p', '3000'], { env: registryEnv });

    const { stdout, exitCode } = run(['status'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(0);
    expect(stdout).toContain('api');
    expect(stdout).toContain('reserved');
  });

  it('shows missing apps (exit 1)', () => {
    const configDir = join(tempDir, '.reserve-port');
    mkdirSync(configDir, { recursive: true });
    writeFileSync(
      join(configDir, 'config.json'),
      JSON.stringify({
        apps: { api: {}, web: {} },
      })
    );
    run(['reserve', '-n', 'api', '-p', '3000'], { env: registryEnv });

    const { stdout, stderr, exitCode } = run(['status'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(1);
    expect(stdout).toContain('missing');
    expect(stderr).toContain('reserve-port reserve');
  });

  it('errors without config', () => {
    const { exitCode } = run(['status'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(1);
  });
});

describe('clean command', () => {
  it('reports no entries for empty registry', () => {
    const { stderr, exitCode } = run(['clean'], { env: registryEnv });
    expect(exitCode).toBe(0);
    expect(stderr).toContain('No entries');
  });

  it('reports entries for review when registry has data', () => {
    run(['reserve', '-n', 'api', '-p', '3000'], { env: registryEnv });
    const { stderr, exitCode } = run(['clean'], { env: registryEnv });
    expect(exitCode).toBe(0);
    expect(stderr).toContain('1 reservation');
  });
});

describe('release with config', () => {
  it('releases all config apps from registry', () => {
    // Reserve apps
    run(['reserve', '-n', 'api', '-p', '3000'], { env: registryEnv });
    run(['reserve', '-n', 'web', '-p', '3001'], { env: registryEnv });

    // Create config
    const configDir = join(tempDir, '.reserve-port');
    mkdirSync(configDir, { recursive: true });
    writeFileSync(join(configDir, 'config.json'), JSON.stringify({ apps: { api: {}, web: {} } }));

    const { stderr, exitCode } = run(['release'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(0);
    expect(stderr).toContain('2 released');

    // Verify they're gone
    const { exitCode: checkApi } = run(['get', '-n', 'api'], { env: registryEnv });
    expect(checkApi).toBe(1);
  });
});

describe('global flags', () => {
  it('--quiet suppresses informational output', () => {
    const { stderr } = run(['reserve', '-n', 'test-app', '-q'], { env: registryEnv });
    expect(stderr).toBe('');
  });

  it('errors print even with --quiet', () => {
    const { stderr, exitCode } = run(['reserve', '-q'], { env: registryEnv, cwd: tempDir });
    expect(exitCode).toBe(1);
    expect(stderr.length).toBeGreaterThan(0);
  });
});
