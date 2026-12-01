// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { exportedNames, stripExports } from "../scripts/exported-names.mjs";

test("every binding of a multi-name export is kept", () => {
  assert.deepEqual(exportedNames("export const W = 10, H = 20;\n"), ["W", "H"]);
  assert.deepEqual(
    exportedNames("export const START_STEP = 0.6, STEP_DECREMENT = 0.005, MIN_STEP = 0.1; // seconds per row\n"),
    ["START_STEP", "STEP_DECREMENT", "MIN_STEP"],
  );
});

test("commas inside calls, literals, strings and comments do not start a new binding", () => {
  assert.deepEqual(exportedNames("export const A = foo(1, 2), B = 3\n"), ["A", "B"]);
  assert.deepEqual(exportedNames("export const P = [1, 2], Q = { x: 1, y: 2 }, R = 'a, b', S = `c, ${d}`;\n"), ["P", "Q", "R", "S"]);
  assert.deepEqual(exportedNames("export const T = 1 /* , U */;\nexport let V = 2\n"), ["T", "V"]);
  assert.deepEqual(exportedNames("export const M = {\n  a: 1,\n  b: [2, 3],\n};\n"), ["M"]);
});

test("regex literals do not split or hide exported bindings", () => {
  assert.deepEqual(exportedNames("export const Q = /[\\x22\\x27]/, B = 2;\n"), ["Q", "B"]);
  assert.deepEqual(exportedNames("export const SEP = /,/, B = 2;\n"), ["SEP", "B"]);
  assert.deepEqual(exportedNames('export const A = "^" + /foo,bar/.source, B = 2;\n'), ["A", "B"]);
  assert.deepEqual(exportedNames("export const H = W / 2, D = 3;\n"), ["H", "D"]);
  assert.deepEqual(exportedNames("export const H = i++ / 2, D = 3;\n"), ["H", "D"]);
  assert.deepEqual(exportedNames("export const H = i-- / 2, D = /,/;\n"), ["H", "D"]);
});

test("regex detection uses the previous token across comments", () => {
  assert.deepEqual(exportedNames("export const A = typeof /* comment */ /,/, B = 2;"), ["A", "B"]);
  assert.deepEqual(exportedNames("export const A = typeof // comment\n  /,/, B = 2;"), ["A", "B"]);
  assert.deepEqual(exportedNames("export const A = i++ /* comment */ / 2, B = /,/;"), ["A", "B"]);
});

test("names ending in a keyword can be followed by division", () => {
  assert.deepEqual(exportedNames("export const A = αreturn / 2, B = 3;"), ["A", "B"]);
  assert.deepEqual(exportedNames("export const A = \\u{61}return / 2, B = 3;"), ["A", "B"]);
  assert.deepEqual(exportedNames("export const A = obj. /* comment */ return / 2, B = 3;"), ["A", "B"]);
});

test("functions and classes are listed in source order", () => {
  assert.deepEqual(
    exportedNames("export const K = 1;\nexport function f(a, b) {}\nexport async function g() {}\nexport class C {}\n"),
    ["K", "f", "g", "C"],
  );
});

test("the Blocks logic exports H, STEP_DECREMENT and MIN_STEP", () => {
  const names = exportedNames(fs.readFileSync(new URL("../games/blocks/ports/web/blocks.mjs", import.meta.url), "utf8"));
  for (const n of ["W", "H", "KINDS", "SHAPES", "START_STEP", "STEP_DECREMENT", "MIN_STEP", "T0", "cellsOf", "Blocks"]) assert.ok(names.includes(n), n);
});

test("a local export list adds its names, a renamed one as `exported: local`", () => {
  assert.deepEqual(exportedNames("const B = 2, C = 3;\nexport { B, C };\n"), ["B", "C"]);
  assert.deepEqual(exportedNames("const B = 2;\nexport { B as D };\n"), ["D: B"]);
  assert.deepEqual(exportedNames("const A = 1, B = 2;\nexport {\n  B as D,\n  A\n};\n"), ["D: B", "A"]);
});

test("a list that re-exports from another module adds no name", () => {
  assert.deepEqual(exportedNames('export { A } from "./x.mjs";\n'), []);
  assert.deepEqual(exportedNames('export { A }\n  from "./x.mjs";\n'), []);
});

test("comments inside an export list are not part of a name", () => {
  assert.deepEqual(exportedNames("const B = 2;\nexport { B/* note */as D };\n"), ["D: B"]);
  assert.deepEqual(exportedNames("const A = 1, B = 2;\nexport {\n  A // first\n  , B\n};\n"), ["A", "B"]);
});

test("a value continued on a line that starts with an operator keeps the names after it (#80)", () => {
  assert.deepEqual(exportedNames("export const A = 1\n  + 10, B = 2;\n"), ["A", "B"]);
  assert.deepEqual(exportedNames("export const A = obj\n  .field, B = 2\n"), ["A", "B"]);
  assert.deepEqual(exportedNames("export const A = ok\n  ? 1\n  : 2, B = 3\n"), ["A", "B"]);
  assert.deepEqual(exportedNames("export const A = 1\n\n  , B = 2\n"), ["A", "B"]);
  assert.deepEqual(exportedNames("export const W = 640\n  // border\n  + 10, H = 480;\n"), ["W", "H"]);
  assert.deepEqual(exportedNames("export const W = 640\n  /* border */\n  + 10, H = 480;\n"), ["W", "H"]);
  assert.deepEqual(exportedNames("export const A = 1\n  !== 2, B = 3;\n"), ["A", "B"]);
  assert.deepEqual(exportedNames("export const A = x\n  instanceof Y, B = 3;\n"), ["A", "B"]);
  assert.deepEqual(exportedNames("export const A = \"k\"\n  in o, B = 3;\n"), ["A", "B"]);
  assert.deepEqual(exportedNames("export let A\n  = 5, B = 3;\n"), ["A", "B"]);
});

test("a next line that is a comment or starts with ++ / -- still ends the declaration", () => {
  assert.deepEqual(exportedNames("export const A = 1\n// the next one\nexport const C = 3;\n"), ["A", "C"]);
  assert.deepEqual(exportedNames("export const A = 1\n/* the next one */\nexport const C = 3;\n"), ["A", "C"]);
  assert.deepEqual(exportedNames("export let A = 1\n++count\nexport let D = 4\n"), ["A", "D"]);
  assert.deepEqual(exportedNames("export let A = 1\n--count\nexport let D = 4\n"), ["A", "D"]);
  assert.deepEqual(exportedNames("export const A = 1\nindex();\nexport const C = 3;\n"), ["A", "C"]);
  assert.deepEqual(exportedNames("export let A\n/foo,bar/.test(\"foo,bar\");\n"), ["A"]);
});

// The names a real ES module namespace holds, the way the page's own module script would see them.
async function realNames(src) {
  return Object.keys(await import("data:text/javascript;base64," + Buffer.from(src).toString("base64"))).sort();
}

test("the names found are the names an ES module really exports", async () => {
  const cases = {
    "generator with a space before the star": "export function *gen() {}\nexport const B = 1;\n",
    "generator with no space": "export function*gen() {}\n",
    "async generator with a space": "export async function *agen() {}\n",
    "non-ASCII const": "export const café = 1;\n",
    "non-ASCII function": "export function é() {}\n",
    "non-ASCII class": "export class Ünit {}\n",
    "export line inside a block comment": "/*\nexport const OLD = 1;\n*/\nexport const NEW = 2;\n",
    "export function line inside a block comment": "/*\nexport function OLD() {}\nexport { OLD2 };\n*/\nexport const NEW = 2;\n",
    "export line inside a template literal": "const doc = `\nexport const FAKE = 1;\n`;\nexport const REAL = 2;\n",
    "export line inside a nested template": "const doc = `a${`\nexport const FAKE = 1;\n`}b`;\nexport const REAL = 2;\n",
    "nested template in a value": "export const A = `a${`b;`}c`, B = 2;\n",
    "template with an object in its hole": "export const A = `a${{ x: 1 }.x}c`, B = 2;\n",
    "line comment after a comma": "export const A = 1, // note\n  B = 2;\n",
    "block comment after a comma": "export const A = 1, /* note */\n  B = 2;\n",
    "comment between the words": "export const /* a, b */ A = 1, B = 2;\n",
    "regex holding a quote": "export const R = /'/, S = 2;\n",
    "string holding a semicolon": "export const A = 'x;y', B = 2;\n",
  };
  for (const [label, src] of Object.entries(cases)) {
    assert.deepEqual(exportedNames(src).sort(), await realNames(src), label);
  }
});

test("an export inside a comment or a template is neither a name nor stripped", () => {
  const src = "/*\nexport const OLD = 1;\n*/\nconst doc = `\nexport const FAKE = 1;\n`;\nexport const REAL = 2;\n";
  const out = stripExports(src);
  assert.equal(out, "/*\nexport const OLD = 1;\n*/\nconst doc = `\nexport const FAKE = 1;\n`;\nconst REAL = 2;\n");
});

test("a line comment ends at any ECMAScript line terminator, not only LF", () => {
  for (const nl of ["\r", "\u2028", "\u2029"]) {
    const src = `// note${nl}export const A = 1;\n`;
    assert.deepEqual(exportedNames(src), ["A"], JSON.stringify(nl));
    assert.equal(stripExports(src), `// note${nl}const A = 1;\n`, JSON.stringify(nl));
  }
});

test("a regex literal after the parenthesis of if, while, for or with is not a division", () => {
  assert.deepEqual(exportedNames("if (true) /`/.test('x');\nexport const A = 1;\n"), ["A"]);
  assert.deepEqual(exportedNames("while (x) /`/.test(y);\nexport const A = 1;\n"), ["A"]);
  assert.deepEqual(exportedNames("for (;;) /`/.test(y);\nexport const A = 1;\n"), ["A"]);
  assert.deepEqual(exportedNames("if (a) b; else /`/.test(y);\nexport const A = 1;\n"), ["A"]);
  assert.deepEqual(exportedNames("const q = f(a) / 2 / 3;\nexport const A = `x`;\n"), ["A"], "division after a call stays a division");
  assert.deepEqual(exportedNames("const k = a.with(0, 1) / 'a/`';\nexport const B = 2;\n"), ["B"], "a method named with, if, while or for is a call");
});

test("a quoted export name is kept, as the exported name of a local", () => {
  assert.deepEqual(exportedNames('const A = 1;\nexport { A as "B" };\n'), ['"B": A']);
  assert.deepEqual(exportedNames("const A = 1, C = 2;\nexport { A as 'B c', C /* note */ };\n"), ['"B c": A', "C"]);
});

test("an escape in a quoted export name is refused with the offset of the name", () => {
  const src = 'const A = 1;\nexport { A as "B\\u0041" };\n';
  assert.throws(() => exportedNames(src), (e) => typeof e.offset === "number" && src.slice(e.offset).startsWith('"B'));
});
