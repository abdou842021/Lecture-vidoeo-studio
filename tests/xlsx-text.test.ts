import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSharedStrings, sheetXmlToText } from "../lib/xlsx-text.ts";

test("parseSharedStrings concatenates rich-text runs", () => {
  const xml = `<sst><si><t>مرحبا</t></si><si><r><t>Hel</t></r><r><t>lo</t></r></si><si><t>a &amp; b</t></si></sst>`;
  assert.deepEqual(parseSharedStrings(xml), ["مرحبا", "Hello", "a & b"]);
});

test("sheetXmlToText resolves shared, inline and numeric cells in column order", () => {
  const shared = parseSharedStrings(`<sst><si><t>Name</t></si><si><t>Score</t></si></sst>`);
  const xml = `<worksheet><sheetData>` +
    `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>` +
    `<row r="2"><c r="A2" t="inlineStr"><is><t>أحمد</t></is></c><c r="B2"><v>42</v></c></row>` +
    `<row r="3"><c r="C3"><v>7</v></c></row>` +
    `</sheetData></worksheet>`;
  assert.equal(sheetXmlToText(xml, shared), "Name\tScore\nأحمد\t42\n\t\t7");
});
