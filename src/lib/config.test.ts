import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import {
  findConfig,
  readConfig,
  writeConfig,
  initConfig,
  addApp,
  removeApp,
  getConfigApps,
} from './config.js';

let tempDir: string;

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), 'reserve-port-config-test-'));
});

afterEach(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe('findConfig', () => {
  it('finds config in current directory', () => {
    const configDir = join(tempDir, '.reserve-port');
    mkdirSync(configDir, { recursive: true });
    writeFileSync(join(configDir, 'config.json'), JSON.stringify({ apps: {} }));
    const result = findConfig(tempDir);
    expect(result).toBe(join(configDir, 'config.json'));
  });

  it('finds config in parent directory', () => {
    const configDir = join(tempDir, '.reserve-port');
    mkdirSync(configDir, { recursive: true });
    writeFileSync(join(configDir, 'config.json'), JSON.stringify({ apps: {} }));
    const childDir = join(tempDir, 'src', 'components');
    mkdirSync(childDir, { recursive: true });
    const result = findConfig(childDir);
    expect(result).toBe(join(configDir, 'config.json'));
  });

  it('returns null when no config found', () => {
    const result = findConfig(tempDir);
    expect(result).toBeNull();
  });
});

describe('readConfig', () => {
  it('reads valid config', () => {
    const configPath = join(tempDir, 'config.json');
    writeFileSync(configPath, JSON.stringify({ apps: { api: { description: 'Backend' } } }));
    const config = readConfig(configPath);
    expect(config.apps['api']?.description).toBe('Backend');
  });

  it('throws on invalid JSON', () => {
    const configPath = join(tempDir, 'config.json');
    writeFileSync(configPath, 'not json');
    expect(() => readConfig(configPath)).toThrow();
  });

  it('throws on missing apps field', () => {
    const configPath = join(tempDir, 'config.json');
    writeFileSync(configPath, JSON.stringify({ version: 1 }));
    expect(() => readConfig(configPath)).toThrow('Invalid config file');
  });
});

describe('writeConfig', () => {
  it('writes config with proper formatting', () => {
    const configPath = join(tempDir, 'config.json');
    writeConfig(configPath, { apps: { api: {} } });
    const content = readFileSync(configPath, 'utf-8');
    expect(JSON.parse(content)).toEqual({ apps: { api: {} } });
  });

  it('creates directory if needed', () => {
    const configPath = join(tempDir, 'nested', '.reserve-port', 'config.json');
    writeConfig(configPath, { apps: {} });
    expect(existsSync(configPath)).toBe(true);
  });
});

describe('initConfig', () => {
  it('creates empty config scaffold', () => {
    const configPath = initConfig(tempDir);
    expect(existsSync(configPath)).toBe(true);
    const config = readConfig(configPath);
    expect(config).toEqual({ apps: {} });
  });

  it('errors if config exists', () => {
    initConfig(tempDir);
    expect(() => initConfig(tempDir)).toThrow('Config already exists');
  });

  it('overwrites with force', () => {
    const configPath = initConfig(tempDir);
    addApp(configPath, 'api');
    initConfig(tempDir, true);
    const config = readConfig(configPath);
    expect(config).toEqual({ apps: {} });
  });
});

describe('addApp', () => {
  it('adds app with description', () => {
    const configPath = initConfig(tempDir);
    addApp(configPath, 'api', 'Backend API');
    const config = readConfig(configPath);
    expect(config.apps['api']?.description).toBe('Backend API');
  });

  it('adds app without description', () => {
    const configPath = initConfig(tempDir);
    addApp(configPath, 'api');
    const config = readConfig(configPath);
    expect(config.apps['api']).toEqual({});
  });

  it('errors on duplicate name', () => {
    const configPath = initConfig(tempDir);
    addApp(configPath, 'api');
    expect(() => addApp(configPath, 'api')).toThrow("App 'api' already exists");
  });
});

describe('removeApp', () => {
  it('removes existing app', () => {
    const configPath = initConfig(tempDir);
    addApp(configPath, 'api');
    removeApp(configPath, 'api');
    const config = readConfig(configPath);
    expect(config.apps['api']).toBeUndefined();
  });

  it('errors on missing app', () => {
    const configPath = initConfig(tempDir);
    expect(() => removeApp(configPath, 'nonexistent')).toThrow("App 'nonexistent' not found");
  });
});

describe('getConfigApps', () => {
  it('returns list of apps with descriptions', () => {
    const configPath = initConfig(tempDir);
    addApp(configPath, 'api', 'Backend');
    addApp(configPath, 'web', 'Frontend');
    const apps = getConfigApps(configPath);
    expect(apps).toHaveLength(2);
    expect(apps.find(a => a.name === 'api')?.description).toBe('Backend');
  });

  it('returns empty array for empty config', () => {
    const configPath = initConfig(tempDir);
    const apps = getConfigApps(configPath);
    expect(apps).toEqual([]);
  });
});
