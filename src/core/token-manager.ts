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
 * Automatic Token (2FA) management for the Webull OpenAPI TypeScript SDK.
 *
 * Mirrors the Python/Java SDK's token management behavior:
 * 1. On startup, load persisted token from disk (if exists)
 * 2. When an INVALID_TOKEN error occurs, check `GET /openapi/config` to
 *    confirm this app_key actually requires 2FA (`token_check_enabled`)
 * 3. If enabled, create a token via the API (always passing the locally
 *    cached token, if any, so the server can continue an existing 2FA session)
 * 4. If create_token does not return NORMAL, poll check_token until the status
 *    becomes NORMAL (user verifies in App)
 * 5. Persist the token to disk for reuse across restarts. A token that is
 *    still PENDING when polling times out is persisted too, so the next run
 *    continues the same 2FA session instead of starting a new one.
 *
 * Only a NORMAL token is ever attached to business requests.
 *
 * @module core/token-manager
 */

import type { ISigner, SignAlgorithm } from '../types/common';
import type { ResolvedConfig } from '../config';
import { AuthenticationError, parseApiError } from './errors';
import { resolveSignAlgorithm } from './sign-algorithm-resolver';
import axios from 'axios';
import * as fs from 'node:fs';
import * as path from 'node:path';

// ─── Constants ───────────────────────────────────────────────────────────────

const TOKEN_CREATE_PATH = '/auth/tokens/create';
const TOKEN_CHECK_PATH = '/auth/tokens/check';
const CONFIG_PATH = '/openapi/config';
const DEFAULT_TOKEN_CHECK_DURATION = 300;
const DEFAULT_TOKEN_CHECK_INTERVAL = 5;
const TOKEN_STATUS_NORMAL = 'NORMAL';
const TOKEN_STATUS_INVALID = 'INVALID';
const TOKEN_STATUS_EXPIRED = 'EXPIRED';

// ─── Configuration ───────────────────────────────────────────────────────────

export interface TokenManagerConfig {
  tokenCheckDurationSeconds?: number;
  tokenCheckIntervalSeconds?: number;
  autoToken?: boolean;
  tokenDir?: string;
}

// ─── Helper: mask sensitive values ───────────────────────────────────────────

function maskValue(value: string): string {
  if (!value || value.length <= 12) return '******';
  return `${value.slice(0, 6)}******${value.slice(-6)}`;
}

// ─── TokenManager Class ──────────────────────────────────────────────────────

export class TokenManager {
  /** Verified (NORMAL) token that is attached to business requests. */
  private token: string | null = null;
  /** Last known token (verified or pending); passed to create_token. */
  private localToken: string | null = null;
  /** In-flight acquisition shared by concurrent callers. */
  private inflight: Promise<string> | null = null;
  private readonly config: ResolvedConfig;
  private readonly signer: ISigner;
  private readonly checkDuration: number;
  private readonly checkInterval: number;
  private readonly autoToken: boolean;
  private readonly tokenFilePath: string;

  /** Per-host cache of the `token_check_enabled` flag from `GET /openapi/config`. */
  private readonly tokenCheckEnabledByHost = new Map<string, boolean>();

  constructor(config: ResolvedConfig, signer: ISigner, tokenConfig?: TokenManagerConfig) {
    this.config = config;
    this.signer = signer;
    this.checkDuration = tokenConfig?.tokenCheckDurationSeconds ?? DEFAULT_TOKEN_CHECK_DURATION;
    this.checkInterval = tokenConfig?.tokenCheckIntervalSeconds ?? DEFAULT_TOKEN_CHECK_INTERVAL;
    this.autoToken = tokenConfig?.autoToken ?? true;

    const tokenDir = tokenConfig?.tokenDir
      ?? process.env['WEBULL_OPENAPI_TOKEN_DIR']
      ?? path.join(process.cwd(), 'conf');
    this.tokenFilePath = path.join(tokenDir, 'token.txt');

    this.loadTokenFromDisk();
  }

  getToken(): string | null {
    if (this.config.accessToken) return this.config.accessToken;
    return this.token;
  }

  isAutoTokenEnabled(): boolean {
    return this.autoToken;
  }

  /**
   * Checks whether 2FA token verification is enabled for this app_key by
   * calling `GET /openapi/config` and reading `token_check_enabled`.
   *
   * Mirrors the Python/Java SDK's `ClientInitializer._check_token_enable()`:
   * some app_keys never require the create/check token flow, so the SDK must
   * consult this config before reacting to an `INVALID_TOKEN` error — otherwise
   * it would attempt to start a 2FA flow that the account was never meant to use.
   *
   * The result is cached per host for the lifetime of this TokenManager.
   * Config lookup failures are treated as "disabled" so a transient config
   * outage does not block already-authenticated requests.
   *
   * @param host - The API hostname to query.
   * @returns `true` if the 2FA token flow should be used for this host.
   */
  async isTokenCheckEnabled(host: string): Promise<boolean> {
    const cached = this.tokenCheckEnabledByHost.get(host);
    if (cached !== undefined) return cached;

    try {
      const config = await this.callTokenApi('GET', host, CONFIG_PATH);
      const enabled = config?.['tokenCheckEnabled'] === true || config?.['token_check_enabled'] === true;
      this.tokenCheckEnabledByHost.set(host, enabled);
      return enabled;
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(`[Webull SDK] token_manager: Failed to fetch /openapi/config, assuming token check is disabled. ${error instanceof Error ? error.message : String(error)}`);
      this.tokenCheckEnabledByHost.set(host, false);
      return false;
    }
  }

  /**
   * Eagerly initializes the 2FA token for a host, mirroring the Python/Java
   * SDK's `ClientInitializer.init_token` invoked during client construction.
   *
   * Checks `GET /openapi/config`; if `token_check_enabled` is true, runs the
   * create/check token flow so the token is ready before the first business
   * request. Errors (e.g. a 417 2FA failure) propagate to the caller with
   * their real cause instead of being deferred to a later request.
   *
   * When auto-token is disabled or the config reports token check disabled,
   * this is a no-op.
   *
   * @param host - The API hostname to initialize the token for.
   */
  async initialize(host: string): Promise<void> {
    if (!this.autoToken) return;
    if (this.config.accessToken) return;

    const enabled = await this.isTokenCheckEnabled(host);
    if (!enabled) return;

    await this.acquireToken(host);
  }

  /**
   * Acquires a verified token, mirroring the Python SDK's `init_token`.
   *
   * Always calls `POST /auth/tokens/create` (passing the locally cached token,
   * if any). If the returned status is not NORMAL, polls
   * `POST /auth/tokens/check` until the user verifies in the Webull App.
   *
   * Concurrent callers share the same in-flight acquisition, including its
   * failure.
   */
  acquireToken(host: string): Promise<string> {
    if (this.inflight) return this.inflight;
    const run = this.fetchToken(host).finally(() => {
      this.inflight = null;
    });
    this.inflight = run;
    return run;
  }

  invalidate(): void {
    this.token = null;
    this.localToken = null;
    this.deleteTokenFromDisk();
  }

  // ─── Private: Token Flow ─────────────────────────────────────────────

  private async fetchToken(host: string): Promise<string> {
    // eslint-disable-next-line no-console
    console.log('[Webull SDK] token_manager: Creating token...');
    const createBody = this.localToken ? { token: this.localToken } : undefined;
    const createResult = await this.callTokenApi('POST', host, TOKEN_CREATE_PATH, createBody);
    const token = createResult?.token as string | undefined;
    const expires = createResult?.expires as string | number | undefined;
    const status = createResult?.status as string | undefined;

    // eslint-disable-next-line no-console
    console.log(`[Webull SDK] token_manager: create_token result. token:${maskValue(token ?? '')} expires:${expires ?? 0} status:${status ?? 'unknown'}`);

    if (!token || !expires || status === undefined) {
      throw new AuthenticationError(
        `Failed to create token. Response: ${JSON.stringify(createResult)}`,
      );
    }

    // Remember the token so it is sent to create_token next time, but do not
    // use it for business requests until it is verified.
    this.localToken = token;

    // If create_token already reports NORMAL, the token is immediately usable.
    if (status === TOKEN_STATUS_NORMAL) {
      // eslint-disable-next-line no-console
      console.log(`[Webull SDK] token_manager: New token is already verified! Saving to file.`);
      this.activateToken(token, expires, status);
      return token;
    }

    return this.waitForVerification(host, token, expires, status);
  }

  /**
   * Polls check_token until the token status becomes NORMAL.
   *
   * The first check runs immediately. If the token is still not verified when
   * the polling window ends, the pending token is persisted so the next run can
   * continue the same 2FA session, and an error is thrown.
   */
  private async waitForVerification(
    host: string,
    token: string,
    expires: string | number | undefined,
    status: string,
  ): Promise<string> {
    // eslint-disable-next-line no-console
    console.log(`[Webull SDK] token_manager: started check_token loop. token:${maskValue(token)} duration_seconds:${this.checkDuration} interval_seconds:${this.checkInterval}`);

    const startTime = Date.now();

    for (;;) {
      const loopStart = Date.now();

      const checkResult = await this.callTokenApi('POST', host, TOKEN_CHECK_PATH, { token });
      const checkToken = checkResult?.token as string | undefined;
      const checkStatus = checkResult?.status as string | undefined;
      const checkExpires = checkResult?.expires as string | number | undefined;

      // eslint-disable-next-line no-console
      console.log(`[Webull SDK] token_manager: check_token result. token:${maskValue(checkToken ?? '')} expires:${checkExpires ?? 'N/A'} status:${checkStatus ?? 'unknown'}`);

      if (!checkToken || !checkExpires || checkStatus === undefined) {
        throw new AuthenticationError(
          `Failed to check token. Response: ${JSON.stringify(checkResult)}`,
        );
      }

      if (checkStatus === TOKEN_STATUS_INVALID || checkStatus === TOKEN_STATUS_EXPIRED) {
        throw new AuthenticationError(
          `Token verification failed. Status: ${checkStatus}`,
        );
      }

      if (checkStatus === TOKEN_STATUS_NORMAL) {
        // eslint-disable-next-line no-console
        console.log(`[Webull SDK] token_manager: Token verified! Saving to file.`);
        this.activateToken(checkToken, checkExpires, checkStatus);
        return checkToken;
      }

      const elapsedMs = Date.now() - startTime;
      if (elapsedMs >= this.checkDuration * 1000) break;

      // eslint-disable-next-line no-console
      console.log(`[Webull SDK] token_manager: status not verified, waiting ${this.checkInterval}s... (elapsed ${Math.round(elapsedMs / 1000)}s / ${this.checkDuration}s). Please verify in Webull App.`);

      const sleepMs = this.checkInterval * 1000 - (Date.now() - loopStart);
      if (sleepMs > 0) await this.sleep(sleepMs);
    }

    this.saveTokenToDisk(token, expires, status);
    throw new AuthenticationError(
      `Token verification timed out after ${this.checkDuration}s. Please verify in Webull App within 5 minutes.`,
    );
  }

  /** Marks a verified token as active and persists it. */
  private activateToken(token: string, expires: string | number | undefined, status: string): void {
    this.token = token;
    this.localToken = token;
    this.saveTokenToDisk(token, expires, status);
  }

  // ─── File Persistence ────────────────────────────────────────────────

  private loadTokenFromDisk(): void {
    try {
      if (fs.existsSync(this.tokenFilePath)) {
        const content = fs.readFileSync(this.tokenFilePath, 'utf8').trim();
        if (content) {
          // Format: "token\nexpires\nstatus" (newline-separated, matching Python SDK)
          const lines = content.split('\n').map(l => l.trim());
          if (lines[0]) {
            const token = lines[0];
            const expires = lines[1] && /^\d+$/.test(lines[1]) ? Number(lines[1]) : 0;
            const status = lines[2] ?? '';

            this.token = token;
            this.localToken = token;
            // eslint-disable-next-line no-console
            console.log(`[Webull SDK] token_manager: Loaded token from ${this.tokenFilePath}. token:${maskValue(token)} expires:${expires} status:${status}`);
          }
        }
      }
    } catch {
      // Silently ignore
    }
  }

  private saveTokenToDisk(token: string, expires?: string | number, status?: string): void {
    try {
      const dir = path.dirname(this.tokenFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      // Format: "token\nexpires\nstatus" (newline-separated, matching Python SDK)
      const data = `${token}\n${expires ?? 0}\n${status ?? 'NORMAL'}`;
      fs.writeFileSync(this.tokenFilePath, data, 'utf8');
      // eslint-disable-next-line no-console
      console.log(`[Webull SDK] token_manager: Saved token to ${this.tokenFilePath}. token:${maskValue(token)} expires:${expires ?? 'N/A'} status:${status ?? 'NORMAL'}`);
    } catch {
      // Silently ignore
    }
  }

  private deleteTokenFromDisk(): void {
    try {
      if (fs.existsSync(this.tokenFilePath)) {
        fs.unlinkSync(this.tokenFilePath);
      }
    } catch {
      // Silently ignore
    }
  }

  // ─── HTTP Helpers ────────────────────────────────────────────────────

  private async callTokenApi(
    method: 'GET' | 'POST',
    host: string,
    apiPath: string,
    body?: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const algorithm: SignAlgorithm = resolveSignAlgorithm(host);
    // For POST requests, always send a JSON body (empty object if none provided)
    // This ensures Content-Type: application/json is respected by the server
    const requestBody = method === 'POST' ? (body ?? {}) : undefined;
    const serializedBody = requestBody !== undefined ? JSON.stringify(requestBody) : undefined;

    const signResult = this.signer.sign({
      method,
      uri: apiPath,
      host,
      algorithm,
      body: serializedBody,
    });

    const headers: Record<string, string> = {
      ...signResult.headers,
      'x-version': 'v3',
      'Content-Type': 'application/json',
    };

    const url = `https://${host}${apiPath}`;

    // eslint-disable-next-line no-console
    console.log(`[Webull SDK] token_manager: ${method} ${apiPath} (host:${host}, algo:${algorithm})`);
    // eslint-disable-next-line no-console
    console.log(`[Webull SDK] token_manager:   app_key: ${maskValue(this.config.appKey)}`);
    // eslint-disable-next-line no-console
    console.log(`[Webull SDK] token_manager:   timestamp: ${signResult.headers['x-timestamp']}`);
    // eslint-disable-next-line no-console
    console.log(`[Webull SDK] token_manager:   nonce: ${signResult.headers['x-signature-nonce']}`);
    // eslint-disable-next-line no-console
    console.log(`[Webull SDK] token_manager:   signature: ${maskValue(signResult.headers['x-signature'] ?? '')}`);
    // NOTE: the request body is deliberately NOT logged. For check_token and
    // create_token (with a cached token) it contains the full token.

    try {
      const response = await axios.request({
        method,
        url,
        headers,
        data: serializedBody,
        timeout: this.config.timeout,
      });
      // eslint-disable-next-line no-console
      console.log(`[Webull SDK] token_manager: ${method} ${apiPath} → ${response.status}`);
      return (response.data ?? {}) as Record<string, unknown>;
    } catch (error) {
      // Non-2xx responses (e.g. 417 2FA_VERIFY_FAILED) are surfaced as a
      // structured ApiError carrying the HTTP status, server error_code /
      // message, and request id — matching the Python SDK, which raises a
      // ServerException instead of swallowing the failure.
      if (error && typeof error === 'object' && 'response' in error) {
        const axiosErr = error as {
          response?: { data?: unknown; status?: number; headers?: Record<string, string> };
        };
        const status = axiosErr.response?.status;
        const data = axiosErr.response?.data;
        const requestId = axiosErr.response?.headers?.['x-request-id'];

        // eslint-disable-next-line no-console
        console.error(`[Webull SDK] token_manager: ${method} ${apiPath} → ${status}`);
        // eslint-disable-next-line no-console
        console.error(`[Webull SDK] token_manager:   body: ${JSON.stringify(data)}`);
        // eslint-disable-next-line no-console
        console.error(`[Webull SDK] token_manager:   request-id: ${requestId ?? 'N/A'}`);

        if (status !== undefined) {
          throw parseApiError(status, data, requestId);
        }
      }
      throw new AuthenticationError(
        `Token API ${method} ${apiPath} failed: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error : undefined,
      );
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
