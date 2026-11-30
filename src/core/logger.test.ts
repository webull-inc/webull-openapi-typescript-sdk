/**
 * Copyright 2024 Webull
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createConsoleLogger, DEFAULT_LOGGER, maskKey, maskToken } from './logger';
import { resolveConfig } from '../config';

const METHODS = ['debug', 'info', 'warn', 'error'] as const;

describe('createConsoleLogger', () => {
  beforeEach(() => {
    for (const m of METHODS) vi.spyOn(console, m).mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  function written(logger: ReturnType<typeof createConsoleLogger>): string[] {
    for (const m of METHODS) logger[m](`${m}-message`);
    return METHODS.filter((m) => vi.mocked(console[m]).mock.calls.length > 0);
  }

  it('defaults to warn and above', () => {
    expect(written(createConsoleLogger())).toEqual(['warn', 'error']);
  });

  it('writes everything at debug level, with the SDK prefix', () => {
    expect(written(createConsoleLogger('debug'))).toEqual(['debug', 'info', 'warn', 'error']);
    expect(vi.mocked(console.debug)).toHaveBeenCalledWith('[Webull SDK] debug-message');
  });

  it('writes nothing when silent', () => {
    expect(written(createConsoleLogger('silent'))).toEqual([]);
  });

  it('is the default logger of a resolved config', () => {
    expect(resolveConfig({ appKey: 'k', appSecret: 's', region: 'us' }).logger).toBe(DEFAULT_LOGGER);
  });

  it('uses the logger passed in the config', () => {
    const logger = createConsoleLogger('silent');
    expect(resolveConfig({ appKey: 'k', appSecret: 's', region: 'us', logger }).logger).toBe(logger);
  });
});

describe('maskToken', () => {
  it('keeps only the first 6 characters', () => {
    expect(maskToken('abcdef123456789')).toBe('abcdef***');
  });

  it('fully masks empty values', () => {
    expect(maskToken('')).toBe('***');
    expect(maskToken(undefined)).toBe('***');
  });
});

describe('maskKey', () => {
  it('keeps the first 4 and last 4 characters', () => {
    expect(maskKey('776da210ab4a452795d74e726ebd74b6')).toBe('776d***74b6');
  });

  it('fully masks values shorter than 12 characters', () => {
    expect(maskKey('12345678901')).toBe('***');
    expect(maskKey('123456789012')).toBe('1234***9012');
    expect(maskKey(undefined)).toBe('***');
  });
});
