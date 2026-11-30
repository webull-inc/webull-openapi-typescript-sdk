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

/**
 * Pluggable logging for the SDK, plus helpers to mask credentials.
 *
 * All SDK diagnostics go through a {@link Logger}. By default the SDK only
 * writes warnings and errors to the console (see {@link DEFAULT_LOGGER}); pass
 * a custom logger or {@link createConsoleLogger} with a lower level to see more.
 *
 * @example
 * ```typescript
 * import { WebullClient, createConsoleLogger } from '@webull/openapi-sdk';
 *
 * // Show every SDK log line while troubleshooting
 * const client = new WebullClient({ appKey, appSecret, region: 'us', logger: createConsoleLogger('debug') });
 *
 * // Or forward to your own logger (pino, winston, ...)
 * const client2 = new WebullClient({ appKey, appSecret, region: 'us', logger: myLogger });
 * ```
 *
 * @module core/logger
 */

/* eslint-disable no-console -- the console logger is the only place that writes to the console. */

// ─── Logger ──────────────────────────────────────────────────────────────────

/**
 * Logger used by the SDK. Compatible with `console` and common logging
 * libraries (pino, winston, bunyan), which expose the same four methods.
 */
export interface Logger {
  debug(message: string): void;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

/** Minimum level written by {@link createConsoleLogger}. `'silent'` writes nothing. */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

const PREFIX = '[Webull SDK]';

/**
 * Creates a logger that writes to the console, dropping messages below `level`.
 *
 * @param level - Minimum level to write. Defaults to `'warn'`.
 * @returns A logger backed by `console`.
 */
export function createConsoleLogger(level: LogLevel = 'warn'): Logger {
  const min = LEVEL_ORDER[level];
  const enabled = (l: LogLevel): boolean => LEVEL_ORDER[l] >= min;
  return {
    debug: (message) => { if (enabled('debug')) console.debug(`${PREFIX} ${message}`); },
    info: (message) => { if (enabled('info')) console.info(`${PREFIX} ${message}`); },
    warn: (message) => { if (enabled('warn')) console.warn(`${PREFIX} ${message}`); },
    error: (message) => { if (enabled('error')) console.error(`${PREFIX} ${message}`); },
  };
}

/** Logger used when none is configured: warnings and errors only. */
export const DEFAULT_LOGGER: Logger = createConsoleLogger('warn');

// ─── Masking ─────────────────────────────────────────────────────────────────

const MASK = '***';

/**
 * Masks a token (access token / 2FA token): keeps only the first 6 characters.
 *
 * @example maskToken('abcdef123456789') // 'abcdef***'
 */
export function maskToken(value: string | null | undefined): string {
  if (!value) return MASK;
  return `${value.slice(0, 6)}${MASK}`;
}

/**
 * Masks a key or secret (app key, signature): keeps the first 4 and last 4
 * characters. Values shorter than 12 characters are fully masked.
 *
 * @example maskKey('776da210ab4a452795d74e726ebd74b6') // '776d***74b6'
 */
export function maskKey(value: string | null | undefined): string {
  if (!value || value.length < 12) return MASK;
  return `${value.slice(0, 4)}${MASK}${value.slice(-4)}`;
}
