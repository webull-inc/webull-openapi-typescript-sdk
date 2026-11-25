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
 * Copies the `.proto` definition files into the build output.
 *
 * `tsc` only emits compiled `.ts` files, so the `.proto` files that are loaded
 * at runtime (relative to `__dirname`) would otherwise be missing from the
 * published package. Each target mirrors the location of the compiled module
 * that loads it:
 *
 * - `dist/cjs/trade/events/grpc-event-client.js` -> `events.proto`
 * - `dist/cjs/data/quote-message-decoder.js`     -> `proto/quote_message.proto`
 *
 * The script fails (non-zero exit) if a source file is missing, so a broken
 * package cannot be built silently.
 */

import { cp, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

const assets = [
  {
    source: 'src/trade/events/events.proto',
    target: 'dist/cjs/trade/events/events.proto',
  },
  {
    source: 'src/data/proto/quote_message.proto',
    target: 'dist/cjs/data/proto/quote_message.proto',
  },
];

for (const { source, target } of assets) {
  await mkdir(dirname(target), { recursive: true });
  await cp(source, target);
}

console.log(`[build] Copied ${assets.length} proto asset(s) into dist/cjs.`);
