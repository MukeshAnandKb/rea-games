// Names a module exports with `export const|let|var|function|class` or a local `export { a, b as c }` list,
// for scripts/bundle.mjs. A renamed export is given as `c: b`, ready for the bundler's `return { … }`.
// A declaration may bind several names (`export const W = 10, H = 20;`): every binding is kept.
// A comma only separates bindings at depth zero, not inside a string, regex, comment, (), [] or {}.
// Everything is read from a copy of the source where comments, strings, template literals (holes included) and
// regex bodies are blanked (blank()), so an `export` line inside one of them is neither a name nor stripped.
// Any other export (`export default`, `export *`, `export { … } from`) is left for the bundler to refuse.
// A local export list, possibly over several lines; a list followed by `from` re-exports and is not matched.
export const EXPORT_LIST = /^export\s*\{([^}]*)\}(?!\s*from\b)[ \t]*;?[ \t]*$/gm;
// The `export` word before a declaration exportedNames understands.
export const EXPORT_DECL = /^export\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)/gm;
const ESCAPE = String.raw`\\u(?:[\da-fA-F]{4}|\{[\da-fA-F]+\})`;
const IDENT = String.raw`(?:[\p{ID_Start}$_]|${ESCAPE})(?:[\p{ID_Continue}$‌‍]|${ESCAPE})*`;
const DECL = new RegExp(String.raw`^export\s+(?:async\s+)?(?:function(?:\s*\*\s*|\s+)|class\s+)(${IDENT})`, "gmu");
const VARS = /^export\s+(?:const|let|var)\s+/gm;
const NAME = new RegExp(`^${IDENT}`, "u");
const CONTINUES = /[,=+\-*/%?:|&!<>(\[{.]$/;
// A value also goes on when the next line starts with a binary operator (`!=`, `in` and `instanceof` included),
// `.`, `,`, `?` or `:` (`export const A = 1\n  + 10, B = 2`). Blank and comment lines before it are skipped, as
// JavaScript does. `++` / `--` there starts something new, so the declaration ends. A name with no `=` yet only
// goes on with `=` or `,`: `export let A\n/re/.test(s)` is two statements.
const CONTINUES_NEXT = /^(?:(?!\+\+|--)[-+*/%=<>&|^?:.,]|!=|in(?:stanceof)?(?![\w$]))/;
const CONTINUES_NAME = /^(?:=(?![=>])|,)/;
const SKIP = /^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/;
const WORD = /(?:[\p{ID_Continue}$\u200C\u200D]|\\u(?:[\da-fA-F]{4}|\{[\da-fA-F]+\}))+/uy;
const REGEX_AFTER_KEYWORD = new Set(["typeof", "void", "delete", "in", "instanceof", "return", "throw", "case", "yield", "await", "else", "do"]);
const CONTROL_PAREN = new Set(["if", "while", "for", "with"]);
const LINE_END = /[\n\r\u2028\u2029]/g;

const REGEX_AFTER = /[=(:,?+\-*%&|!~^<>\[{;]/;

// The same text with comments turned into spaces (newlines kept) and the inside of strings, template literals and
// regexes turned into 0 (quotes and slashes kept), so nothing in them looks like code and every offset holds.
export function blank(src) {
  const out = src.split("");
  const fill = (from, to, ch, keepNewline) => {
    for (let k = from; k < to; k++) if (!(keepNewline && src[k] === "\n")) out[k] = ch;
  };
  const template = (i) => {
    while (i < src.length) {
      if (src[i] === "\\") i += 2;
      else if (src[i] === "`") return i + 1;
      else if (src[i] === "$" && src[i + 1] === "{") i = scan(i + 2, true);
      else i++;
    }
    return src.length;
  };
  function scan(i, inHole) {
    let depth = 0;
    let last = "";
    let beforeLast = "";
    let afterKeyword = false;
    let lastWord = "";
    let closesControl = false;
    const parens = [];
    const token = (ch, keyword = false, word = "") => {
      beforeLast = last;
      last = ch;
      afterKeyword = keyword;
      lastWord = word;
      closesControl = false;
    };
    while (i < src.length) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === "/" && src[i + 1] === "/") {
        LINE_END.lastIndex = i;
        const end = LINE_END.exec(src);
        const to = end ? end.index : src.length;
        fill(i, to, " ");
        i = to;
        continue;
      }
      if (c === "/" && src[i + 1] === "*") {
        const end = src.indexOf("*/", i + 2);
        const to = end < 0 ? src.length : end + 2;
        fill(i, to, " ", true);
        i = to;
        continue;
      }
      if (c === '"' || c === "'") {
        let j = i + 1;
        while (j < src.length && src[j] !== c && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
        fill(i + 1, Math.min(j, src.length), "0");
        i = j + 1;
        token(c);
        continue;
      }
      if (c === "`") {
        const end = template(i + 1);
        fill(i + 1, end - 1, "0");
        i = end;
        token(c);
        continue;
      }
      if (c === "/" && (last === "" || REGEX_AFTER.test(last) || afterKeyword || closesControl) && !(beforeLast === last && /[+-]/.test(last))) {
        let j = i + 1;
        let inClass = false;
        while (j < src.length && src[j] !== "\n") {
          if (src[j] === "\\") { j += 2; continue; }
          if (src[j] === "[") inClass = true;
          else if (src[j] === "]") inClass = false;
          else if (src[j] === "/" && !inClass) break;
          j++;
        }
        if (src[j] === "/") {
          fill(i + 1, j, "0");
          i = j + 1;
          while (/[A-Za-z]/.test(src[i] ?? "")) i++;
          token("x");
          continue;
        }
      }
      WORD.lastIndex = i;
      const word = WORD.exec(src);
      if (word) {
        const keyword = last !== "." && last !== "#" && REGEX_AFTER_KEYWORD.has(word[0]);
        i = WORD.lastIndex;
        token(word[0].at(-1), keyword, last === "." ? "" : word[0]);
        continue;
      }
      if (c === "{") depth++;
      else if (c === "}") {
        if (inHole && depth === 0) return i + 1;
        depth--;
      }
      const control = c === ")" ? parens.pop() === true : false;
      if (c === "(") parens.push(CONTROL_PAREN.has(lastWord));
      token(c);
      closesControl = control;
      i++;
    }
    return src.length;
  }
  scan(0, false);
  return out.join("");
}

// The source with the `export` of every declaration and the whole of every local export list taken out.
export function stripExports(src) {
  const code = blank(src);
  const cut = [];
  for (const m of code.matchAll(EXPORT_LIST)) cut.push([m.index, m.index + m[0].length]);
  for (const m of code.matchAll(EXPORT_DECL)) cut.push([m.index, m.index + m[0].length]);
  cut.sort((a, b) => a[0] - b[0]);
  let out = "";
  let at = 0;
  for (const [from, to] of cut) {
    if (from < at) continue;
    out += src.slice(at, from);
    at = to;
  }
  return out + src.slice(at);
}

export function exportedNames(text) {
  const src = blank(text);
  const found = [];
  for (const m of src.matchAll(DECL)) found.push([m.index, m[1]]);
  for (const m of src.matchAll(VARS)) {
    for (const [at, name] of bindings(src, m.index + m[0].length)) found.push([at, name]);
  }
  for (const m of src.matchAll(EXPORT_LIST)) {
    let at = m.index + m[0].indexOf("{") + 1;
    for (const raw of m[1].split(",")) {
      const start = at;
      at += raw.length + 1;
      const item = raw.trim();
      if (!item) continue;
      const [local, , blanked = local] = item.split(/\s+(as)\s+/);
      let exported = blanked;
      if (/^(["'])0*\1$/.test(blanked)) {
        const from = start + raw.lastIndexOf(blanked);
        const value = text.slice(from + 1, from + blanked.length - 1);
        if (value.includes("\\")) {
          const err = new Error(`unsupported export name ${text.slice(from, from + blanked.length)} (escape in a quoted name)`);
          err.offset = from;
          throw err;
        }
        exported = JSON.stringify(value);
      }
      found.push([m.index, exported === local ? local : `${exported}: ${local}`]);
    }
  }
  return found.sort((a, b) => a[0] - b[0]).map(([, name]) => name);
}

function bindings(src, i) {
  const out = [];
  let expectName = true;
  let depth = 0;
  let last = "";
  let lastEnd = i;
  let afterKeyword = false;
  let value = false;
  while (i < src.length) {
    if (expectName) {
      while (/\s/.test(src[i])) i++;
      const name = NAME.exec(src.slice(i));
      if (!name) {
        const err = new Error(`exported-names: unsupported export at offset ${i} (destructuring?)`);
        err.offset = i;
        throw err;
      }
      out.push([i, name[0]]);
      i += name[0].length;
      last = name[0].at(-1);
      lastEnd = i;
      afterKeyword = false;
      expectName = false;
      value = false;
      continue;
    }
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "*") { const end = src.indexOf("*/", i + 2); i = end < 0 ? src.length : end + 2; continue; }
    if (c === "/" && value && (/[=(:,?+\-*%&|!~^<>\[]/.test(last) || afterKeyword) && !/^(?:\+\+|--)$/.test(src.slice(lastEnd - 2, lastEnd))) {
      i++;
      let inClass = false;
      while (i < src.length) {
        if (src[i] === "\\") { i += 2; continue; }
        if (src[i] === "[") inClass = true;
        else if (src[i] === "]") inClass = false;
        else if (src[i] === "/" && !inClass) { i++; break; }
        i++;
      }
      while (/[A-Za-z]/.test(src[i] ?? "")) i++;
      last = "x";
      lastEnd = i;
      afterKeyword = false;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      i++;
      while (i < src.length && src[i] !== c) i += src[i] === "\\" ? 2 : 1;
      i++;
      last = c;
      lastEnd = i;
      afterKeyword = false;
      continue;
    }
    WORD.lastIndex = i;
    const word = WORD.exec(src);
    if (word) {
      afterKeyword = last !== "." && last !== "#" && REGEX_AFTER_KEYWORD.has(word[0]);
      i = WORD.lastIndex;
      last = word[0].at(-1);
      lastEnd = i;
      continue;
    }
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    else if (depth === 0 && c === ",") { expectName = true; i++; continue; }
    else if (depth === 0 && c === ";") break;
    else if (depth === 0 && c === "=") value = true;
    else if (depth === 0 && c === "\n" && !CONTINUES.test(last) && !(value ? CONTINUES_NEXT : CONTINUES_NAME).test(src.slice(i + 1).replace(SKIP, ""))) break;
    if (!/\s/.test(c)) {
      last = c;
      lastEnd = i + 1;
      afterKeyword = false;
    }
    i++;
  }
  return out;
}
