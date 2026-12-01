import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8"));
const pkg = read("package.json");

test("every plugin manifest has the package.json version", () => {
  for (const f of [".claude-plugin/plugin.json", ".codex-plugin/plugin.json"]) {
    assert.equal(read(f).version, pkg.version, f);
  }
});

test("both marketplaces list rea-games from the repository root", () => {
  const claude = read(".claude-plugin/marketplace.json").plugins.find((p) => p.name === "rea-games");
  assert.equal(claude.source, "./");
  const agents = read(".agents/plugins/marketplace.json").plugins.find((p) => p.name === "rea-games");
  assert.deepEqual(agents.source, { source: "local", path: "./" });
});

const packed = () => {
  const out = execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: root, encoding: "utf8", shell: process.platform === "win32", stdio: ["ignore", "pipe", "ignore"] });
  return new Set(JSON.parse(out)[0].files.map((f) => f.path));
};

test("the Codex manifest points at files that exist and that npm ships", () => {
  const codex = read(".codex-plugin/plugin.json");
  const shipped = packed();
  for (const p of [codex.skills, codex.interface.logo]) assert.ok(fs.existsSync(path.join(root, p)), p);
  assert.ok(shipped.has(codex.interface.logo.replace(/^\.\//, "")), `npm does not ship ${codex.interface.logo}`);
  assert.ok([...shipped].some((f) => f.startsWith(codex.skills.replace(/^\.\//, ""))), `npm does not ship ${codex.skills}`);
  for (const dir of [".claude-plugin/", ".codex-plugin/", ".agents/", "skills/"]) assert.ok(pkg.files.includes(dir), dir);
});

test("npm ships every repository file the skill links to", () => {
  const shipped = packed();
  const skill = "skills/rea-games/SKILL.md";
  const text = fs.readFileSync(path.join(root, skill), "utf8");
  const links = [...text.matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)].map((m) => path.posix.normalize(path.posix.join(path.posix.dirname(skill), m[1])));
  assert.ok(links.length > 0);
  for (const l of links) {
    assert.ok(fs.existsSync(path.join(root, l)), `${l} does not exist`);
    assert.ok(shipped.has(l), `npm does not ship ${l}`);
  }
});

test("package.json files has no exclusion for a folder that does not exist", () => {
  for (const f of pkg.files.filter((f) => /^!games\/\*\/ports\/[\w-]+\//.test(f))) {
    const sub = f.split("/")[3];
    const exists = fs.readdirSync(path.join(root, "games")).some((g) => fs.existsSync(path.join(root, "games", g, "ports", sub)));
    assert.ok(exists, `${f} matches no game's ports/${sub}`);
  }
});
