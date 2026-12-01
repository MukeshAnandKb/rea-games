// Deep comparison that ignores object key order and reports the first difference.
export function firstDiff(a, b, at = "") {
  if (a === b) return null;
  if (typeof a === "number" && typeof b === "number") {
    return Object.is(a, b) || a === b ? null : `${label(at)}: ${a} != ${b}`;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const d = firstDiff(a[i], b[i], `${at}[${i}]`);
      if (d) return d;
    }
    return a.length !== b.length ? `${label(at)}: length ${a.length} != ${b.length}` : null;
  }
  if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of [...keys].sort()) {
      if (!Object.hasOwn(a, k)) return `${at}.${k}: missing in expected`;
      if (!Object.hasOwn(b, k)) return `${at}.${k}: missing in port`;
      const d = firstDiff(a[k], b[k], `${at}.${k}`);
      if (d) return d;
    }
    return null;
  }
  return `${label(at)}: ${value(a)} != ${value(b)}`;
}

function label(at) {
  return at || "(root)";
}

function value(v) {
  const text = JSON.stringify(v) ?? String(v);
  return text.length <= 200 ? text : text.slice(0, 197) + "...";
}
