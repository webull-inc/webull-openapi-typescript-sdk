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
 * Endpoint resolution module for the Webull OpenAPI TypeScript SDK.
 *
 * This module maps (Region, ServiceType) pairs to their corresponding API hostnames.
 * Webull operates separate infrastructure in each supported region, with dedicated
 * hostnames for trade and market data REST calls (api), market data MQTT streaming
 * (quotes-api), and event streaming (events-api).
 *
 * ## Resolution Strategy
 *
 * 1. If the SDK configuration provides a custom endpoint override for the requested
 *    service type, that override takes precedence over the built-in mapping.
 * 2. Otherwise, the resolver looks up the hostname from the static ENDPOINT_MAP
 *    using the configured region and requested service type.
 * 3. If the service type is not recognized, a descriptive ValidationError is thrown
 *    listing all valid service types.
 *
 * ## Usage Example
 *
 * ```typescript
 * import { DefaultEndpointResolver } from './core/endpoint-resolver';
 *
 * const resolver = new DefaultEndpointResolver();
 * const host = resolver.resolve('us', 'api'); // => 'api.webull.com'
 *
 * // With custom overrides
 * const resolverWithOverrides = new DefaultEndpointResolver({
 *   'api': 'custom-api.example.com',
 * });
 * const customHost = resolverWithOverrides.resolve('us', 'api'); // => 'custom-api.example.com'
 * ```
 */

import type { IEndpointResolver, Region, ServiceType, SdkConfig } from '../types/common';
import { VALID_SERVICE_TYPES } from '../types/common';
import { ValidationError } from './errors';

// ─── Endpoint Map ────────────────────────────────────────────────────────────

/**
 * Static mapping of all supported regions to their service hostnames.
 *
 * Each region has three service endpoints:
 * - `api` — Trade, account and market data REST API
 * - `quotes-api` — Market data MQTT streaming endpoint
 * - `events-api` — gRPC trade event streaming endpoint
 *
 * The hostnames follow a consistent pattern per region:
 * - US: `*.webull.com`
 * - HK: `*.webull.hk`
 * - JP: `*.webull.co.jp`
 * - SG: `*.webull.com.sg`
 * - TH: `*.webull.co.th`
 * - AU: `*.webull.com.au`
 * - MY: `*.webull.com.my`
 * - UK: `*.webull-uk.com`
 * - EU: `*.webull.eu`
 * - BR, MX: served by US infrastructure (`*.webull.com`)
 * - ZA: served by AU infrastructure (`*.webull.com.au`)
 */
export const ENDPOINT_MAP: Record<Region, Record<ServiceType, string>> = {
  us: {
    'api': 'api.webull.com',
    'quotes-api': 'data-api.webull.com',
    'events-api': 'events-api.webull.com',
  },
  hk: {
    'api': 'api.webull.hk',
    'quotes-api': 'data-api.webull.hk',
    'events-api': 'events-api.webull.hk',
  },
  jp: {
    'api': 'api.webull.co.jp',
    'quotes-api': 'data-api.webull.co.jp',
    'events-api': 'events-api.webull.co.jp',
  },
  sg: {
    'api': 'api.webull.com.sg',
    'quotes-api': 'data-api.webull.com.sg',
    'events-api': 'events-api.webull.com.sg',
  },
  th: {
    'api': 'api.webull.co.th',
    'quotes-api': 'data-api.webull.co.th',
    'events-api': 'events-api.webull.co.th',
  },
  au: {
    'api': 'api.webull.com.au',
    'quotes-api': 'data-api.webull.com.au',
    'events-api': 'events-api.webull.com.au',
  },
  my: {
    'api': 'api.webull.com.my',
    'quotes-api': 'data-api.webull.com.my',
    'events-api': 'events-api.webull.com.my',
  },
  uk: {
    'api': 'api.webull-uk.com',
    'quotes-api': 'data-api.webull-uk.com',
    'events-api': 'events-api.webull-uk.com',
  },
  // BR and MX are served by the US infrastructure.
  br: {
    'api': 'api.webull.com',
    'quotes-api': 'data-api.webull.com',
    'events-api': 'events-api.webull.com',
  },
  mx: {
    'api': 'api.webull.com',
    'quotes-api': 'data-api.webull.com',
    'events-api': 'events-api.webull.com',
  },
  // ZA is served by the AU infrastructure.
  za: {
    'api': 'api.webull.com.au',
    'quotes-api': 'data-api.webull.com.au',
    'events-api': 'events-api.webull.com.au',
  },
  eu: {
    'api': 'api.webull.eu',
    'quotes-api': 'data-api.webull.eu',
    'events-api': 'events-api.webull.eu',
  },
};

// ─── DefaultEndpointResolver ─────────────────────────────────────────────────

/**
 * Default implementation of the endpoint resolver.
 *
 * Resolves (Region, ServiceType) pairs to API hostnames using the built-in
 * ENDPOINT_MAP. Supports optional custom endpoint overrides that take precedence
 * over the static mapping.
 *
 * This class is stateless and safe to share across multiple client instances.
 *
 * @example
 * ```typescript
 * // Basic usage with no overrides
 * const resolver = new DefaultEndpointResolver();
 * resolver.resolve('hk', 'quotes-api'); // => 'data-api.webull.hk'
 *
 * // With overrides from SdkConfig
 * const config: SdkConfig = {
 *   appKey: 'key',
 *   appSecret: 'secret',
 *   region: 'us',
 *   endpoints: { 'api': 'staging-api.webull.com' },
 * };
 * const resolver = new DefaultEndpointResolver(config.endpoints);
 * resolver.resolve('us', 'api'); // => 'staging-api.webull.com'
 * ```
 */
export class DefaultEndpointResolver implements IEndpointResolver {
  /**
   * Custom endpoint overrides that take precedence over the built-in map.
   * When a service type has an override, the override hostname is returned
   * regardless of the requested region.
   */
  private readonly overrides: Partial<Record<ServiceType, string>>;

  /**
   * Creates a new DefaultEndpointResolver.
   *
   * @param endpointOverrides - Optional custom endpoint overrides per service type.
   *   When provided, these hostnames take precedence over the built-in ENDPOINT_MAP
   *   for the specified service types. Typically sourced from `SdkConfig.endpoints`.
   */
  constructor(endpointOverrides?: SdkConfig['endpoints']) {
    this.overrides = endpointOverrides ?? {};
  }

  /**
   * Resolves the hostname for a given region and service type.
   *
   * Resolution order:
   * 1. Check custom endpoint overrides — if an override exists for the service type, return it.
   * 2. Look up the hostname from the static ENDPOINT_MAP using region and service type.
   *
   * @param region - The deployment region (us, hk, jp, sg, th, au).
   * @param serviceType - The type of service to resolve (api, quotes-api, events-api).
   * @returns The resolved hostname string (e.g., "api.webull.com").
   * @throws {ValidationError} If the service type is not one of the recognized values.
   *
   * @example
   * ```typescript
   * const resolver = new DefaultEndpointResolver();
   * resolver.resolve('jp', 'events-api'); // => 'events-api.webull.co.jp'
   * resolver.resolve('us', 'unknown' as any); // throws ValidationError
   * ```
   */
  resolve(region: Region, serviceType: ServiceType): string {
    // Check custom overrides first — they take precedence over the built-in map
    const override = this.overrides[serviceType];
    if (override) {
      return override;
    }

    // Validate service type before lookup
    if (!VALID_SERVICE_TYPES.includes(serviceType)) {
      throw new ValidationError(
        `Unrecognized service type: "${serviceType}". ` +
        `Valid service types are: ${VALID_SERVICE_TYPES.join(', ')}`,
      );
    }

    // Look up from the static endpoint map
    const regionEndpoints = ENDPOINT_MAP[region];
    return regionEndpoints[serviceType];
  }
}

