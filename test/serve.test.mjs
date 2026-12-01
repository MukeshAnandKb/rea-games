// Run with: npm test
// lib/serve.mjs: the static server the demo scripts use serves one folder, to this machine only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serveDir } from "../lib/serve.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// a raw request, so that nothing normalizes the path on the way
function raw(port, target) {
  return new Promise((resolve, reject) => {
    const s = net.connect(port, "127.0.0.1", () => s.write(`GET ${target} HTTP/1.0\r\nHost: localhost\r\n\r\n`));
    let data = "";
    s.on("data", (d) => { data += d; });
    s.on("end", () => {
      const [head, ...body] = data.split("\r\n\r\n");
      const lines = head.split("\r\n");
      resolve({ status: Number(lines[0].split(" ")[1]), type: (lines.find((l) => /^content-type:/i.test(l)) ?? "").split(": ")[1], body: body.join("\r\n\r\n") });
    });
    s.on("error", reject);
  });
}

function tree() {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), "rea-games-serve-"));
  const dir = path.join(top, "site");
  fs.mkdirSync(path.join(dir, "sub"), { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), "<p>home</p>");
  fs.writeFileSync(path.join(dir, "game.mjs"), "export {};");
  fs.writeFileSync(path.join(dir, "style.css"), "p{}");
  fs.writeFileSync(path.join(dir, "sub", "index.html"), "<p>sub</p>");
  fs.writeFileSync(path.join(top, "site-secret.txt"), "secret");
  fs.writeFileSync(path.join(top, "secret.txt"), "secret");
  return { top, dir };
}

test("serves the folder on 127.0.0.1 only, with the right content types", async () => {
  const t = tree();
  const s = await serveDir(t.dir);
  try {
    assert.equal(s.url, `http://127.0.0.1:${s.port}`);
    assert.equal(s.server.address().address, "127.0.0.1");
    const home = await raw(s.port, "/");
    assert.deepEqual([home.status, home.type, home.body], [200, "text/html", "<p>home</p>"]);
    assert.equal((await raw(s.port, "/index.html?x=1")).body, "<p>home</p>");
    assert.equal((await raw(s.port, "/game.mjs")).type, "text/javascript");
    assert.equal((await raw(s.port, "/style.css")).type, "text/css");
    assert.equal((await raw(s.port, "/sub/")).body, "<p>sub</p>");
    assert.equal((await raw(s.port, "/nope.js")).status, 404);
    assert.equal((await raw(s.port, "/sub")).status, 404);
  } finally { await s.close(); fs.rmSync(t.top, { recursive: true, force: true }); }
});

test("nothing outside the folder is served: dot segments, encoded dot segments, a sibling with the same prefix", async () => {
  const t = tree();
  const s = await serveDir(t.dir);
  try {
    for (const target of ["/../secret.txt", "/%2e%2e/secret.txt", "/..%2fsecret.txt", "/sub/../../secret.txt", "/../site-secret.txt", "/../site/../secret.txt", `/..${t.top}/secret.txt`]) {
      const r = await raw(s.port, target);
      assert.ok([403, 404].includes(r.status), `${target} -> ${r.status}`);
      assert.doesNotMatch(r.body, /secret/, target);
    }
    assert.equal((await raw(s.port, "/%zz")).status, 400);
    assert.equal((await raw(s.port, "/%00")).status, 400);
  } finally { await s.close(); fs.rmSync(t.top, { recursive: true, force: true }); }
});

test("close() stops the server even with a connection left open", async () => {
  const t = tree();
  const s = await serveDir(t.dir);
  const idle = net.connect(s.port, "127.0.0.1");
  await new Promise((r) => idle.once("connect", r));
  await s.close();
  await assert.rejects(new Promise((resolve, reject) => { const c = net.connect(s.port, "127.0.0.1", () => { c.destroy(); resolve(); }); c.on("error", reject); }), /ECONNREFUSED/);
  idle.destroy();
  fs.rmSync(t.top, { recursive: true, force: true });
});

const demos = fs.readdirSync(path.join(root, "scripts")).filter((f) => /^demo-.*\.mjs$/.test(f));

test("every demo script serves its pages through lib/serve.mjs, not a server of its own", () => {
  assert.ok(demos.length > 0);
  for (const f of demos) {
    const src = fs.readFileSync(path.join(root, "scripts", f), "utf8");
    assert.match(src, /from "\.\.\/lib\/serve\.mjs"/, f);
    assert.doesNotMatch(src, /createServer|\.listen\(/, f);
  }
});

test("every demo script reads a case that is not packed yet, and removes its temp folder", () => {
  for (const f of demos) {
    const src = fs.readFileSync(path.join(root, "scripts", f), "utf8");
    if (src.includes("/cases")) assert.match(src, /existsSync\(\w+( \+ "\.gz")?\) \?/, `${f} must read an unpacked .json as well as a .json.gz`);
    assert.match(src, /finally \{[\s\S]*fs\.rmSync\(tmp, \{ recursive: true, force: true \}\)/, `${f} must remove its temp folder`);
    assert.match(src, /finally \{\s*await Promise\.allSettled\(\[/, `${f} must close everything even when closing the browser fails`);
  }
});
