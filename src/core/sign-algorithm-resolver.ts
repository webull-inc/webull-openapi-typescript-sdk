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
 * Signature algorithm resolver for the Webull OpenAPI TypeScript SDK.
 *
 * The v3 API signs every request with HMAC-SHA256 (SHA-256 body hash),
 * regardless of region or host. This mirrors the Java and Python `main_v2`
 * SDKs, where `DefaultSignatureComposer` forces the SHA-256 signer for all
 * hosts before computing the signature.
 *
 * @module core/sign-algorithm-resolver
 */

import type { SignAlgorithm } from '../types/common';

// ─── Resolver Function ───────────────────────────────────────────────────────

/**
 * Resolves the signature algorithm for a request.
 *
 * All v3 endpoints use HMAC-SHA256, so the host is not consulted. The parameter
 * is retained for call-site compatibility and potential future host-specific
 * behavior.
 *
 * @param _host - The target API hostname. Currently unused.
 * @returns Always `'HMAC-SHA256'`.
 *
 * @example
 * ```typescript
 * resolveSignAlgorithm('api.webull.com');   // 'HMAC-SHA256'
 * resolveSignAlgorithm('api.webull.co.jp'); // 'HMAC-SHA256'
 * ```
 */
export function resolveSignAlgorithm(_host: string): SignAlgorithm {
  return 'HMAC-SHA256';
}
