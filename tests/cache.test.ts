import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  cacheKey,
  cacheRoot,
  canonicalJson,
  clearCacheEntry,
  readBufferCache,
  readJsonCache,
  writeBufferCache,
  writeJsonCache
} from "../lib/cache.ts";

test("canonicalJson and cacheKey are stable regardless of key order", () => {
  assert.equal(canonicalJson({ b: 1, a: [2, { y: 3, x: undefined, z: 4 }] }), '{"a":[2,{"y":3,"z":4}],"b":1}');
  const first = cacheKey({ namespace: "tts", text: "Hello", voice: "auto", options: { rate: "+0%", pitch: "+0Hz" } });
  const second = cacheKey({ options: { pitch: "+0Hz", rate: "+0%" }, voice: "auto", text: "Hello", namespace: "tts" });
  assert.equal(first, second);
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.notEqual(first, cacheKey({ namespace: "tts", text: "Hello!", voice: "auto", options: { rate: "+0%", pitch: "+0Hz" } }));
});

test("disk cache round-trips JSON and buffers and can be cleared", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lecture-cache-test-"));
  const previous = process.env.RENDER_CACHE_DIR;
  process.env.RENDER_CACHE_DIR = dir;
  try {
    assert.equal(cacheRoot(), dir);
    const key = cacheKey({ namespace: "test", id: 1 });
    assert.equal(await readJsonCache("tts-meta", key), null);
    assert.equal(await readBufferCache("tts-audio", key), null);

    await writeJsonCache("tts-meta", key, { voice: "en-US-AriaNeural", durationSeconds: 2.5, captions: [] });
    const audio = Buffer.from([1, 2, 3, 4, 255]);
    await writeBufferCache("tts-audio", key, audio);

    assert.deepEqual(await readJsonCache("tts-meta", key), { voice: "en-US-AriaNeural", durationSeconds: 2.5, captions: [] });
    const readBack = await readBufferCache("tts-audio", key);
    assert.ok(readBack);
    assert.deepEqual([...readBack], [1, 2, 3, 4, 255]);

    await clearCacheEntry("tts-meta", key);
    await clearCacheEntry("tts-audio", key);
    assert.equal(await readJsonCache("tts-meta", key), null);
    assert.equal(await readBufferCache("tts-audio", key), null);
  } finally {
    if (previous === undefined) delete process.env.RENDER_CACHE_DIR;
    else process.env.RENDER_CACHE_DIR = previous;
    await fs.rm(dir, { recursive: true, force: true });
  }
});
