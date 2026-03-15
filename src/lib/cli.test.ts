import { describe, it, expect } from 'vitest';
import { parseArgs, validateOptions, getHelpText, type Command } from './cli.js';

describe('parseArgs', () => {
  describe('commands', () => {
    const commands: Command[] = [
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

    for (const cmd of commands) {
      it(`parses "${cmd}" command`, () => {
        const result = parseArgs([cmd]);
        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.options.command).toBe(cmd);
        }
      });
    }

    it('errors on unknown command', () => {
      const result = parseArgs(['unknown']);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toContain('Unknown command');
      }
    });
  });

  describe('flags', () => {
    it('parses --name / -n', () => {
      const result = parseArgs(['reserve', '-n', 'api']);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.options.name).toBe('api');
      }
    });

    it('parses --port / -p', () => {
      const result = parseArgs(['reserve', '-p', '3000']);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.options.port).toBe(3000);
      }
    });

    it('parses --description / -d', () => {
      const result = parseArgs(['reserve', '-d', 'Backend API']);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.options.description).toBe('Backend API');
      }
    });

    it('parses --range / -r', () => {
      const result = parseArgs(['reserve', '-r', '8000-8999']);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.options.range).toEqual({ start: 8000, end: 8999 });
      }
    });

    it('parses --format', () => {
      const result = parseArgs(['list', '--format', 'json']);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.options.format).toBe('json');
      }
    });

    it('parses --registry', () => {
      const result = parseArgs(['list', '--registry', '/tmp/registry.json']);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.options.registry).toBe('/tmp/registry.json');
      }
    });

    it('parses --quiet / -q', () => {
      const result = parseArgs(['list', '-q']);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.options.quiet).toBe(true);
      }
    });

    it('parses --force', () => {
      const result = parseArgs(['init', '--force']);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.options.force).toBe(true);
      }
    });

    it('parses --help / -h', () => {
      const result = parseArgs(['-h']);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.options.help).toBe(true);
      }
    });

    it('parses --version / -v', () => {
      const result = parseArgs(['-v']);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.options.version).toBe(true);
      }
    });

    it('parses help with command', () => {
      const result = parseArgs(['reserve', '--help']);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.options.command).toBe('reserve');
        expect(result.options.help).toBe(true);
      }
    });
  });

  describe('validation errors', () => {
    it('rejects --name without value', () => {
      const result = parseArgs(['reserve', '--name']);
      expect(result.success).toBe(false);
    });

    it('rejects invalid name (path separator)', () => {
      const result = parseArgs(['reserve', '-n', '../evil']);
      expect(result.success).toBe(false);
    });

    it('rejects invalid name (special chars)', () => {
      const result = parseArgs(['reserve', '-n', 'foo bar']);
      expect(result.success).toBe(false);
    });

    it('rejects invalid port (not a number)', () => {
      const result = parseArgs(['reserve', '-p', 'abc']);
      expect(result.success).toBe(false);
    });

    it('rejects invalid port (out of range)', () => {
      const result = parseArgs(['reserve', '-p', '70000']);
      expect(result.success).toBe(false);
    });

    it('rejects invalid range format', () => {
      const result = parseArgs(['reserve', '-r', 'abc']);
      expect(result.success).toBe(false);
    });

    it('rejects invalid range (start >= end)', () => {
      const result = parseArgs(['reserve', '-r', '5000-3000']);
      expect(result.success).toBe(false);
    });

    it('rejects invalid format option', () => {
      const result = parseArgs(['list', '--format', 'xml']);
      expect(result.success).toBe(false);
    });

    it('rejects registry path with traversal', () => {
      const result = parseArgs(['list', '--registry', '/tmp/../etc/registry.json']);
      expect(result.success).toBe(false);
    });

    it('rejects unknown option', () => {
      const result = parseArgs(['reserve', '--unknown']);
      expect(result.success).toBe(false);
    });

    it('rejects description over max length', () => {
      const result = parseArgs(['reserve', '-d', 'x'.repeat(256)]);
      expect(result.success).toBe(false);
    });
  });
});

describe('validateOptions', () => {
  it('passes for help without command', () => {
    const result = parseArgs(['-h']);
    expect(result.success).toBe(true);
    if (result.success) {
      const validation = validateOptions(result.options);
      expect(validation.success).toBe(true);
    }
  });

  it('passes for version without command', () => {
    const result = parseArgs(['-v']);
    expect(result.success).toBe(true);
    if (result.success) {
      const validation = validateOptions(result.options);
      expect(validation.success).toBe(true);
    }
  });

  it('errors when no command specified', () => {
    const result = parseArgs(['-q']);
    expect(result.success).toBe(true);
    if (result.success) {
      const validation = validateOptions(result.options);
      expect(validation.success).toBe(false);
    }
  });

  it('errors on check without --port', () => {
    const result = parseArgs(['check']);
    expect(result.success).toBe(true);
    if (result.success) {
      const validation = validateOptions(result.options);
      expect(validation.success).toBe(false);
      if (!validation.success) {
        expect(validation.error).toContain('requires --port');
      }
    }
  });

  it('errors on add without --name', () => {
    const result = parseArgs(['add']);
    expect(result.success).toBe(true);
    if (result.success) {
      const validation = validateOptions(result.options);
      expect(validation.success).toBe(false);
      if (!validation.success) {
        expect(validation.error).toContain('requires --name');
      }
    }
  });

  it('errors on remove without --name', () => {
    const result = parseArgs(['remove']);
    expect(result.success).toBe(true);
    if (result.success) {
      const validation = validateOptions(result.options);
      expect(validation.success).toBe(false);
    }
  });

  it('errors on --range with non-reserve command', () => {
    const result = parseArgs(['list', '-r', '3000-4000']);
    expect(result.success).toBe(true);
    if (result.success) {
      const validation = validateOptions(result.options);
      expect(validation.success).toBe(false);
    }
  });

  it('errors on --force with non-init command', () => {
    const result = parseArgs(['reserve', '--force']);
    expect(result.success).toBe(true);
    if (result.success) {
      const validation = validateOptions(result.options);
      expect(validation.success).toBe(false);
    }
  });

  it('errors on --description with list command', () => {
    const result = parseArgs(['list', '-d', 'test']);
    expect(result.success).toBe(true);
    if (result.success) {
      const validation = validateOptions(result.options);
      expect(validation.success).toBe(false);
    }
  });
});

describe('getHelpText', () => {
  it('returns general help without command', () => {
    const help = getHelpText();
    expect(help).toContain('reserve-port');
    expect(help).toContain('reserve');
    expect(help).toContain('release');
    expect(help).toContain('get');
    expect(help).toContain('list');
  });

  it('returns command-specific help', () => {
    const help = getHelpText('reserve');
    expect(help).toContain('reserve');
    expect(help).toContain('--name');
    expect(help).toContain('--port');
  });

  it('returns help for all commands containing the command name', () => {
    const commands: Command[] = [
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
    for (const cmd of commands) {
      const help = getHelpText(cmd);
      expect(help).toContain(cmd);
      expect(help).toContain('reserve-port');
    }
  });
});

describe('port boundary validation', () => {
  it('accepts port 1 (minimum valid)', () => {
    const result = parseArgs(['reserve', '-p', '1']);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.options.port).toBe(1);
    }
  });

  it('accepts port 65535 (maximum valid)', () => {
    const result = parseArgs(['reserve', '-p', '65535']);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.options.port).toBe(65535);
    }
  });

  it('rejects port 0', () => {
    const result = parseArgs(['reserve', '-p', '0']);
    expect(result.success).toBe(false);
  });

  it('rejects port 65536', () => {
    const result = parseArgs(['reserve', '-p', '65536']);
    expect(result.success).toBe(false);
  });

  it('rejects negative port', () => {
    const result = parseArgs(['reserve', '-p', '-1']);
    expect(result.success).toBe(false);
  });

  it('rejects decimal port', () => {
    const result = parseArgs(['reserve', '-p', '3000.5']);
    expect(result.success).toBe(false);
  });
});

describe('validateOptions — pass-through commands', () => {
  it('passes status command without options', () => {
    const result = parseArgs(['status']);
    expect(result.success).toBe(true);
    if (result.success) {
      const validation = validateOptions(result.options);
      expect(validation.success).toBe(true);
    }
  });

  it('passes clean command without options', () => {
    const result = parseArgs(['clean']);
    expect(result.success).toBe(true);
    if (result.success) {
      const validation = validateOptions(result.options);
      expect(validation.success).toBe(true);
    }
  });

  it('passes list command without options', () => {
    const result = parseArgs(['list']);
    expect(result.success).toBe(true);
    if (result.success) {
      const validation = validateOptions(result.options);
      expect(validation.success).toBe(true);
    }
  });

  it('passes reserve command without name (config fallback)', () => {
    const result = parseArgs(['reserve']);
    expect(result.success).toBe(true);
    if (result.success) {
      const validation = validateOptions(result.options);
      expect(validation.success).toBe(true);
    }
  });
});
