import assert from "node:assert/strict";
import { test } from "node:test";
import { focalPointFromGrid } from "../lib/focal-point.ts";

test("focalPointFromGrid falls back to center for uniform grids", () => {
  const uniform = new Array(64 * 64).fill(128);
  assert.deepEqual(focalPointFromGrid(uniform, 64, 64), { x: 50, y: 50 });
  assert.deepEqual(focalPointFromGrid([], 0, 0), { x: 50, y: 50 });
});

test("focalPointFromGrid tracks a vertical edge at one third", () => {
  const w = 64;
  const h = 64;
  const grid = new Array(w * h).fill(0);
  for (let y = 0; y < h; y++) {
    for (let x = 21; x < w; x++) grid[y * w + x] = 255;
  }
  const p = focalPointFromGrid(grid, w, h);
  assert.ok(p.x > 24 && p.x < 40, `x=${p.x}`);
  assert.ok(p.y > 44 && p.y < 56, `y=${p.y}`);
});

test("focalPointFromGrid tracks a bright square in the bottom-right", () => {
  const w = 32;
  const h = 32;
  const grid = new Array(w * h).fill(0);
  for (let y = 20; y < 32; y++) {
    for (let x = 20; x < 32; x++) grid[y * w + x] = 255;
  }
  const p = focalPointFromGrid(grid, w, h);
  assert.ok(p.x > 62 && p.y > 62, JSON.stringify(p));
});
