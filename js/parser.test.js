"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  detectDelimiter,
  parseCSV,
  escapeCSVField,
  buildCSV,
} = require("./parser.js");

/* ---------- detectDelimiter ---------- */

test("detectDelimiter: comma", () => {
  assert.equal(detectDelimiter("a,b,c\n1,2,3"), ",");
});

test("detectDelimiter: semicolon", () => {
  assert.equal(detectDelimiter("a;b;c\n1;2;3"), ";");
});

test("detectDelimiter: tab", () => {
  assert.equal(detectDelimiter("a\tb\tc\n1\t2\t3"), "\t");
});

test("detectDelimiter: ignores commas inside quotes", () => {
  assert.equal(detectDelimiter('id;"Название, полное";qty'), ";");
});

test("detectDelimiter: handles escaped quotes inside quotes", () => {
  assert.equal(detectDelimiter('id;"a""b;c";qty'), ";");
});

/* ---------- parseCSV ---------- */

test("parseCSV: simple comma", () => {
  assert.deepEqual(
    parseCSV("a,b,c\n1,2,3", ","),
    [["a", "b", "c"], ["1", "2", "3"]]
  );
});

test("parseCSV: semicolon with quoted comma", () => {
  assert.deepEqual(
    parseCSV('id;name;qty\n1;"a,b";10', ";"),
    [["id", "name", "qty"], ["1", "a,b", "10"]]
  );
});

test("parseCSV: escaped quotes", () => {
  assert.deepEqual(parseCSV('a\n"say ""hi"""', ","), [["a"], ['say "hi"']]);
});

test("parseCSV: CRLF", () => {
  assert.deepEqual(
    parseCSV("a,b\r\n1,2\r\n", ","),
    [["a", "b"], ["1", "2"]]
  );
});

test("parseCSV: drops empty rows", () => {
  assert.deepEqual(
    parseCSV("a,b\n\n1,2\n\n", ","),
    [["a", "b"], ["1", "2"]]
  );
});

test("parseCSV: throws UNCLOSED_QUOTE with line number", () => {
  assert.throws(
    () => parseCSV('a,b\n1,"abc', ","),
    (err) =>
      err.code === "UNCLOSED_QUOTE" &&
      /строке 2/.test(err.message)
  );
});

/* ---------- escapeCSVField ---------- */

test("escapeCSVField: plain", () => {
  assert.equal(escapeCSVField("abc"), "abc");
});

test("escapeCSVField: comma", () => {
  assert.equal(escapeCSVField("a,b"), '"a,b"');
});

test("escapeCSVField: quote", () => {
  assert.equal(escapeCSVField('a"b'), '"a""b"');
});

test("escapeCSVField: semicolon", () => {
  assert.equal(escapeCSVField("a;b"), '"a;b"');
});

test("escapeCSVField: newline", () => {
  assert.equal(escapeCSVField("a\nb"), '"a\nb"');
});

test("escapeCSVField: null/undefined", () => {
  assert.equal(escapeCSVField(null), "");
  assert.equal(escapeCSVField(undefined), "");
});

/* ---------- buildCSV ---------- */

test("buildCSV: BOM + CRLF", () => {
  assert.equal(
    buildCSV(["a", "b"], [["1", "2"]]),
    "\uFEFFa,b\r\n1,2\r\n"
  );
});

test("buildCSV: quotes fields with comma", () => {
  assert.equal(
    buildCSV(["a"], [["x,y"]]),
    '\uFEFFa\r\n"x,y"\r\n'
  );
});
