import assert from "node:assert/strict";
import { test } from "node:test";
import { isRenderableMediaUrl } from "../lib/media-search.ts";
import { parseSharedStrings } from "../lib/xlsx-text.ts";

// Note: lib/render-jobs.ts (validateProjectPayload) cannot be imported by
// the plain-node test runner because it uses "@/" alias imports; its
// mediaFilter/flip/push/tiktok sanitization is covered by tsc, the
// production build, and live render checks instead.

test("renderable media URL accepts Flickr hosts but rejects credentials and ports", () => {
  assert.equal(isRenderableMediaUrl("https://live.staticflickr.com/65535/12345_abcd.jpg"), true);
  assert.equal(isRenderableMediaUrl("https://farm.staticflickr.com/1/2_3.jpg"), true);
  assert.equal(isRenderableMediaUrl("https://user:pass@live.staticflickr.com/1/2.jpg"), false);
  assert.equal(isRenderableMediaUrl("https://live.staticflickr.com:8443/1/2.jpg"), false);
  assert.equal(isRenderableMediaUrl("http://live.staticflickr.com/1/2.jpg"), false);
});

test("parseSharedStrings decodes decimal and hex numeric entities", () => {
  const xml = `<sst><si><t>a&#8212;b&#x263A;c</t></si></sst>`;
  assert.deepEqual(parseSharedStrings(xml), ["a—b☺c"]);
});
