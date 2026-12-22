import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBeautifyHtmlDocument, markdownToHtmlBody } from "../lib/beautify-html.ts";

test("beautify HTML escapes raw markup and renders headings/lists", () => {
  const body = markdownToHtmlBody("# Title\n\n<script>alert(1)</script> and **bold** text.\n\n- one\n- two");
  assert.ok(body.includes("<h1>Title</h1>"), body);
  assert.ok(body.includes("&lt;script&gt;"), body);
  assert.ok(!body.includes("<script>alert"), body);
  assert.ok(body.includes("<strong>bold</strong>"), body);
  assert.ok(body.includes("<li>one</li>"), body);
});

test("beautify HTML sanitizes unsafe link schemes", () => {
  const body = markdownToHtmlBody("See [bad](javascript:alert(1)) and [ok](https://example.com/page).");
  assert.ok(!body.includes('href="javascript:'), body);
  assert.ok(body.includes('<a href="https://example.com/page"'), body);
});

test("beautify HTML renders numeric tables with proportional bar charts", () => {
  const body = markdownToHtmlBody("| Item | Score |\n| --- | --- |\n| Alpha | 80 |\n| Beta | 40 |");
  assert.ok(body.includes("<table>"), body);
  assert.ok(body.includes("width:100.0%"), body);
  assert.ok(body.includes("width:50.0%"), body);
});

test("beautify HTML document detects RTL and uses first heading as title", () => {
  const html = buildBeautifyHtmlDocument("# البناء الضوئي\n\nفقرة عربية طويلة للاختبار هنا.");
  assert.ok(html.startsWith("<!doctype html>"), html.slice(0, 60));
  assert.ok(html.includes('lang="ar" dir="rtl"'), html.slice(0, 200));
  assert.ok(html.includes("<title>البناء الضوئي</title>"), html.slice(0, 400));
  const en = buildBeautifyHtmlDocument("Hello **world**.");
  assert.ok(en.includes('lang="en" dir="ltr"'), en.slice(0, 200));
});

test("beautify HTML marks mermaid fences as styled source blocks", () => {
  const body = markdownToHtmlBody("```mermaid\ngraph TD\nA-->B\n```");
  assert.ok(body.includes('class="code mermaid-source"'), body);
  assert.ok(body.includes("A--&gt;B"), body);
});
