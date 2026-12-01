// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const text = (name) => fs.readFileSync(path.join(root, ".github/workflows", name), "utf8");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const hasBash = spawnSync("bash", ["-c", "true"]).status === 0;

// The workflows are plain: a `jobs:` map, each job with `needs`, `permissions` and `steps` of `name` + `run`.
const parse = (src) => {
  const jobs = {};
  const body = src.slice(src.indexOf("\njobs:") + 6);
  for (const chunk of body.split(/\n(?=  [\w-]+:\s*$)/m)) {
    const id = chunk.match(/^\n?  ([\w-]+):\s*$/m)?.[1];
    if (!id) continue;
    const [head, steps = ""] = chunk.split(/\n    steps:\s*\n/);
    jobs[id] = {
      head,
      needs: head.match(/^    needs:\s*\[?([\w, -]+)\]?\s*$/m)?.[1].split(/[,\s]+/).filter(Boolean) ?? [],
      steps: steps.split(/\n(?=      - )/).map((s) => {
        const run = s.match(/^\s+run: \|\n((?:\s{10,}.*\n?|\n)+)/m)?.[1] ?? s.match(/^\s+(?:- )?run: (.+)$/m)?.[1] ?? "";
        const indent = run.match(/^\s*/)[0].length;
        return { name: s.match(/name: (.+)/)?.[1], run: run.split("\n").map((l) => l.slice(indent)).join("\n"), src: s };
      }),
    };
  }
  return jobs;
};
const release = parse(text("release.yml"));
const stepNamed = (name) => Object.entries(release).flatMap(([job, j]) => j.steps.map((s) => ({ job, ...s }))).find((s) => s.name === name);

test("release: the repository's own checks run before anything is published", () => {
  const pub = stepNamed("Publish to npm");
  assert.ok(pub);
  const before = (job, seen = new Set()) => [job, ...release[job].needs.flatMap((n) => (seen.has(n) ? [] : before(n, seen.add(n))))];
  const runs = before(pub.job).flatMap((j) => release[j].steps.map((s) => s.run)).join("\n");
  assert.match(runs, /^npm test$/m);
  assert.match(runs, /^node scripts\/bundle\.mjs --check$/m);
  assert.match(runs, /verify all --port web/);
});

test("release: only the publishing job can mint an OIDC token, and it installs nothing floating", () => {
  const withToken = Object.entries(release).filter(([, j]) => /id-token:\s*write/.test(j.head)).map(([id]) => id);
  assert.deepEqual(withToken, [stepNamed("Publish to npm").job]);
  assert.doesNotMatch(text("release.yml"), /npm install -g npm@latest/);
  assert.match(text("release.yml").split("\njobs:")[0], /^permissions:\s*\n\s+contents: read\s*$/m);
});

test("release: a second run for the same tag cannot overlap the first", () => {
  assert.match(text("release.yml"), /^concurrency:\s*\n\s+group: .*\n\s+cancel-in-progress: false/m);
});

test("verify: read-only token, one run per ref", () => {
  const src = text("verify.yml");
  assert.match(src.split("\njobs:")[0], /^permissions:\s*\n\s+contents: read\s*$/m);
  assert.match(src.split("\njobs:")[0], /^concurrency:\s*\n\s+group: .*\n\s+cancel-in-progress: /m);
});

const sha = "a".repeat(40);
const run = (script, env, stubs) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rea-wf-"));
  try {
    for (const [name, body] of Object.entries(stubs)) fs.writeFileSync(path.join(dir, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    const r = spawnSync("bash", ["-eo", "pipefail", "-c", script], { cwd: root, encoding: "utf8", env: { ...process.env, ...env, PATH: `${dir}:${process.env.PATH}`, STUB_LOG: path.join(dir, "log") } });
    const log = fs.existsSync(path.join(dir, "log")) ? fs.readFileSync(path.join(dir, "log"), "utf8") : "";
    return { status: r.status, out: r.stdout + r.stderr, log };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
const npmStub = `echo "npm $*" >> "$STUB_LOG"
case "$1 $3" in
  "view version") [ -n "$STUB_PUBLISHED" ] && echo "$STUB_VERSION" || exit 1 ;;
  "view gitHead") echo "$STUB_GITHEAD" ;;
esac`;
const publish = (env) => run(stepNamed("Publish to npm").run, { GITHUB_SHA: sha, STUB_VERSION: pkg.version, ...env }, { npm: npmStub });

test("release: publish when the version is new", { skip: !hasBash }, () => {
  const r = publish({});
  assert.equal(r.status, 0, r.out);
  assert.match(r.log, /npm publish --access public/);
});

test("release: a re-run skips publish only when npm has the tagged commit", { skip: !hasBash }, () => {
  const r = publish({ STUB_PUBLISHED: "1", STUB_GITHEAD: sha });
  assert.equal(r.status, 0, r.out);
  assert.doesNotMatch(r.log, /npm publish/);
});

test("release: a moved tag fails loudly instead of shipping the old tree", { skip: !hasBash }, () => {
  for (const gitHead of ["b".repeat(40), ""]) {
    const r = publish({ STUB_PUBLISHED: "1", STUB_GITHEAD: gitHead });
    assert.notEqual(r.status, 0, r.out);
    assert.doesNotMatch(r.log, /npm publish/);
    assert.match(r.out, new RegExp(`rea-games@${pkg.version.replace(/\./g, "\\.")}`));
  }
});

const ghStub = `echo "gh $*" >> "$STUB_LOG"
if [ "$1 $2" = "release view" ]; then [ -n "$STUB_RELEASE" ] || exit 1; fi`;
const gh = (env) => run(stepNamed("Create the GitHub release").run, { GITHUB_REF_NAME: `v${pkg.version}`, GH_TOKEN: "x", ...env }, { gh: ghStub });

test("release: the GitHub release is created once", { skip: !hasBash }, () => {
  const r = gh({});
  assert.equal(r.status, 0, r.out);
  assert.match(r.log, /gh release create v[\d.]+ .*--notes-file docs\/releases\/v[\d.]+\.md --verify-tag/);
});

test("release: a re-run after the release was created updates it instead of failing", { skip: !hasBash }, () => {
  const r = gh({ STUB_RELEASE: "1" });
  assert.equal(r.status, 0, r.out);
  assert.doesNotMatch(r.log, /gh release create/);
  assert.match(r.log, /gh release edit v[\d.]+ .*--notes-file docs\/releases\/v[\d.]+\.md/);
});

const npmVersion = (version) =>
  run(stepNamed("Check npm can publish with trusted publishing").run, {}, { npm: `echo "npm $*" >> "$STUB_LOG"\n[ "$1" = "--version" ] && echo ${version} || true` });

test("release: npm is replaced only when it is too old for trusted publishing", { skip: !hasBash }, () => {
  for (const version of ["11.5.1", "11.6.0", "12.0.0"]) assert.doesNotMatch(npmVersion(version).log, /install/, version);
  for (const version of ["10.9.9", "11.4.9", "11.5.0"]) assert.match(npmVersion(version).log, /npm install -g npm@\^11\.5\.1/, version);
});
