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
import { describe, it, expect } from 'vitest';
import { DefaultEndpointResolver } from './endpoint-resolver';
import { ValidationError } from './errors';
import type { Region, ServiceType } from '../types/common';

describe('DefaultEndpointResolver', () => {
  it.each([
    ['us', 'api', 'api.webull.com'],
    ['us', 'quotes-api', 'data-api.webull.com'],
    ['us', 'events-api', 'events-api.webull.com'],
    ['hk', 'api', 'api.webull.hk'],
    ['jp', 'quotes-api', 'data-api.webull.co.jp'],
  ])('resolves %s %s to %s', (region, service, host) => {
    expect(new DefaultEndpointResolver().resolve(region as Region, service as ServiceType)).toBe(host);
  });

  it('gives every region a host for every service type', () => {
    const regions = ['us', 'hk', 'jp', 'sg', 'th', 'au', 'my', 'uk'] as Region[];
    const services: ServiceType[] = ['api', 'quotes-api', 'events-api'];
    const resolver = new DefaultEndpointResolver();
    for (const region of regions) {
      for (const service of services) {
        expect(resolver.resolve(region, service), `${region} ${service}`).toMatch(/\./);
      }
    }
  });

  it('prefers a custom override for the matching service only', () => {
    const resolver = new DefaultEndpointResolver({ api: 'custom.example.com' });
    expect(resolver.resolve('us', 'api')).toBe('custom.example.com');
    expect(resolver.resolve('us', 'quotes-api')).toBe('data-api.webull.com');
  });

  it('rejects an unknown service type', () => {
    expect(() => new DefaultEndpointResolver().resolve('us', 'bogus' as ServiceType)).toThrow(ValidationError);
  });
});
