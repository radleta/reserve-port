import { describe, it, expect } from 'vitest';
import {
  detectFormat,
  formatTable,
  formatJson,
  formatPlain,
  formatKeyValue,
  formatStatusTable,
} from './format.js';

// Helpers for safe env var manipulation
function setEnv(key: string, value: string): string | undefined {
  const orig = process.env[key];
  process.env[key] = value;
  return orig;
}

function restoreEnv(key: string, orig: string | undefined): void {
  if (orig === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = orig;
  }
}

describe('detectFormat', () => {
  it('returns explicit format when provided', () => {
    expect(detectFormat('json')).toBe('json');
    expect(detectFormat('table')).toBe('table');
    expect(detectFormat('plain')).toBe('plain');
  });

  it('defaults to table when no format specified', () => {
    expect(detectFormat()).toBe('table');
  });
});

describe('formatTable', () => {
  it('formats rows with aligned columns', () => {
    const rows = [
      { name: 'api', port: 3000, desc: 'Backend' },
      { name: 'web', port: 3001, desc: 'Frontend app' },
    ];
    const output = formatTable(rows, ['name', 'port', 'desc']);
    const lines = output.split('\n');
    expect(lines).toHaveLength(3); // header + 2 data rows
    expect(lines[0]).toContain('NAME');
    expect(lines[0]).toContain('PORT');
    expect(lines[0]).toContain('DESC');
  });

  it('pads columns to consistent widths', () => {
    const rows = [
      { name: 'a', value: '1' },
      { name: 'longer-name', value: '2' },
    ];
    const output = formatTable(rows, ['name', 'value']);
    const lines = output.split('\n');
    // Header and data rows should have same total length
    expect(lines[0]!.length).toBe(lines[1]!.length);
    expect(lines[0]!.length).toBe(lines[2]!.length);
  });

  it('returns empty string for empty rows', () => {
    expect(formatTable([], ['name'])).toBe('');
  });

  it('handles undefined values gracefully', () => {
    const rows = [{ name: 'api', desc: undefined }];
    const output = formatTable(rows, ['name', 'desc']);
    expect(output).toContain('api');
  });
});

describe('formatJson', () => {
  it('produces valid JSON', () => {
    const data = [{ name: 'api', port: 3000 }];
    const output = formatJson(data);
    expect(JSON.parse(output)).toEqual(data);
  });

  it('formats with 2-space indent', () => {
    const output = formatJson({ a: 1 });
    expect(output).toContain('  "a"');
  });
});

describe('formatPlain', () => {
  it('produces tab-separated output without header', () => {
    const rows = [
      { name: 'api', port: 3000 },
      { name: 'web', port: 3001 },
    ];
    const output = formatPlain(rows, ['name', 'port']);
    const lines = output.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe('api\t3000');
    expect(lines[1]).toBe('web\t3001');
  });
});

describe('formatKeyValue', () => {
  it('produces name=value pairs', () => {
    const entries = [
      { key: 'api', value: 3000 },
      { key: 'web', value: 3001 },
    ];
    const output = formatKeyValue(entries);
    const lines = output.split('\n');
    expect(lines[0]).toBe('api=3000');
    expect(lines[1]).toBe('web=3001');
  });

  it('handles string values', () => {
    const entries = [{ key: 'host', value: 'localhost' }];
    const output = formatKeyValue(entries);
    expect(output).toBe('host=localhost');
  });
});

describe('formatStatusTable', () => {
  it('formats status with column alignment', () => {
    const rows = [
      { name: 'api', port: 3000 as string | number, status: 'reserved' },
      { name: 'web', port: '-' as string | number, status: 'missing' },
    ];

    const origNoColor = setEnv('NO_COLOR', '1');

    const output = formatStatusTable(rows);
    const lines = output.split('\n');
    expect(lines).toHaveLength(3); // header + 2 rows
    expect(lines[0]).toContain('NAME');
    expect(lines[0]).toContain('PORT');
    expect(lines[0]).toContain('STATUS');
    // Verify data content
    expect(lines[1]).toContain('api');
    expect(lines[1]).toContain('3000');
    expect(lines[1]).toContain('reserved');
    expect(lines[2]).toContain('web');
    expect(lines[2]).toContain('missing');

    restoreEnv('NO_COLOR', origNoColor);
  });
});

describe('color handling', () => {
  it('NO_COLOR disables ANSI codes in status table', () => {
    const rows = [{ name: 'api', port: 3000 as string | number, status: 'reserved' }];
    const origNoColor = setEnv('NO_COLOR', '1');

    const output = formatStatusTable(rows);
    expect(output).not.toContain('\x1b[');

    restoreEnv('NO_COLOR', origNoColor);
  });

  it('TERM=dumb disables ANSI codes', () => {
    const rows = [{ name: 'api', port: 3000 as string | number, status: 'reserved' }];
    const origNoColor = process.env['NO_COLOR'];
    const origTerm = process.env['TERM'];
    delete process.env['NO_COLOR'];
    process.env['TERM'] = 'dumb';

    const output = formatStatusTable(rows);
    expect(output).not.toContain('\x1b[');

    restoreEnv('NO_COLOR', origNoColor);
    restoreEnv('TERM', origTerm);
  });

  it('non-TTY stderr disables ANSI codes', () => {
    const rows = [{ name: 'api', port: 3000 as string | number, status: 'reserved' }];
    const origNoColor = process.env['NO_COLOR'];
    const origTerm = process.env['TERM'];
    delete process.env['NO_COLOR'];
    delete process.env['TERM'];

    const origTTY = process.stderr.isTTY;
    Object.defineProperty(process.stderr, 'isTTY', { value: false, configurable: true });

    const output = formatStatusTable(rows);
    expect(output).not.toContain('\x1b[');

    Object.defineProperty(process.stderr, 'isTTY', { value: origTTY, configurable: true });
    restoreEnv('NO_COLOR', origNoColor);
    restoreEnv('TERM', origTerm);
  });
});
