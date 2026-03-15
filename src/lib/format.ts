/**
 * Output formatting for reserve-port.
 *
 * Supports table (TTY), JSON (piped), plain (tab-separated), and key=value formats.
 * Respects NO_COLOR env var and TTY detection per cli-expert conventions.
 */

// --- Types ---

export type OutputFormat = 'table' | 'json' | 'plain';

// --- Color support ---

function isColorEnabled(): boolean {
  // NO_COLOR (https://no-color.org/) — any non-empty value disables
  if (process.env['NO_COLOR'] !== undefined && process.env['NO_COLOR'] !== '') {
    return false;
  }
  // TERM=dumb — no terminal capabilities
  if (process.env['TERM'] === 'dumb') {
    return false;
  }
  // TTY check on stderr (colors go to stderr per cli-expert)
  if (!process.stderr.isTTY) {
    return false;
  }
  return true;
}

function green(text: string): string {
  return isColorEnabled() ? `\x1b[32m${text}\x1b[0m` : text;
}

function red(text: string): string {
  return isColorEnabled() ? `\x1b[31m${text}\x1b[0m` : text;
}

// --- Format detection ---

export function detectFormat(explicit?: OutputFormat): OutputFormat {
  if (explicit) {
    return explicit;
  }
  // Default to table — human-readable by default, JSON only when explicitly requested.
  // Users piping output should use --format json explicitly.
  return 'table';
}

// --- Formatters ---

export function formatTable(
  rows: Array<Record<string, string | number | undefined>>,
  columns: string[]
): string {
  if (rows.length === 0) {
    return '';
  }

  // Calculate column widths (header vs data)
  const widths = columns.map(col => {
    const headerLen = col.length;
    const maxDataLen = rows.reduce((max, row) => {
      const val = String(row[col] ?? '');
      return Math.max(max, val.length);
    }, 0);
    return Math.max(headerLen, maxDataLen);
  });

  // Header row
  const header = columns.map((col, i) => col.toUpperCase().padEnd(widths[i]!)).join('   ');

  // Data rows
  const dataRows = rows.map(row =>
    columns.map((col, i) => String(row[col] ?? '').padEnd(widths[i]!)).join('   ')
  );

  return [header, ...dataRows].join('\n');
}

export function formatJson(data: unknown): string {
  return JSON.stringify(data, null, 2);
}

export function formatPlain(
  rows: Array<Record<string, string | number | undefined>>,
  columns: string[]
): string {
  return rows.map(row => columns.map(col => String(row[col] ?? '')).join('\t')).join('\n');
}

export function formatKeyValue(entries: Array<{ key: string; value: string | number }>): string {
  return entries.map(e => `${e.key}=${e.value}`).join('\n');
}

export function formatStatusTable(
  rows: Array<{ name: string; port: string | number; status: string }>
): string {
  // Calculate column widths
  const nameWidth = Math.max(4, ...rows.map(r => r.name.length));
  const portWidth = Math.max(4, ...rows.map(r => String(r.port).length));
  const statusWidth = Math.max(6, ...rows.map(r => r.status.length));

  const header = [
    'NAME'.padEnd(nameWidth),
    'PORT'.padEnd(portWidth),
    'STATUS'.padEnd(statusWidth),
  ].join('   ');

  const dataRows = rows.map(r => {
    const statusStr = r.status === 'reserved' ? green(r.status) : red(r.status);
    // Pad based on raw status length (not ANSI-escaped length)
    const statusPadded = statusStr + ' '.repeat(Math.max(0, statusWidth - r.status.length));
    return [r.name.padEnd(nameWidth), String(r.port).padEnd(portWidth), statusPadded].join('   ');
  });

  return [header, ...dataRows].join('\n');
}
