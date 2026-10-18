import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { docsOnly } from './docs-only.mjs';

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'admin-docs-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'Test');
  const put = (path, content = 'human documentation\n') => {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  };
  put('README.md'); put('docs/guide.md'); put('src/app.ts', 'export const value = 1;\n');
  const commit = () => { git('add', '-A'); git('commit', '-qm', 'fixture'); return git('rev-parse', 'HEAD'); };
  const base = commit();
  const classify = (edit = () => {}, mutate = () => {}, eventName = 'pull_request') => {
    edit();
    const head = commit();
    const event = eventName === 'push'
      ? { ref: 'refs/heads/main', before: base, after: head, deleted: false, forced: false }
      : { action: 'synchronize', number: 7, pull_request: { base: { sha: base, repo: { full_name: 'org/admin-fe' } }, head: { sha: head, repo: { full_name: 'org/admin-fe' } } } };
    const env = { GITHUB_EVENT_NAME: eventName, GITHUB_REPOSITORY: 'org/admin-fe', GITHUB_SHA: head, GITHUB_REF: eventName === 'push' ? 'refs/heads/main' : 'refs/pull/7/merge' };
    mutate(event, env);
    return docsOnly(event, env, cwd);
  };
  return { cwd, git, put, classify };
}

test('allow human Markdown edits, additions and deletions for PR and main push', (t) => {
  for (const eventName of ['pull_request', 'push']) {
    const f = fixture(t);
    assert.equal(f.classify(() => { f.put('README.md', 'updated\n'); f.put('docs/new-guide.md', 'a distinct new guide\n'); rmSync(join(f.cwd, 'docs/guide.md')); }, undefined, eventName), true);
  }
});

test('full validation for source, mixed, workflow, configuration and unknown paths', (t) => {
  for (const path of ['src/app.ts', '.github/workflows/ci.yml', 'package.json', 'AGENTS.md', 'notes.md', 'docs/data.json', 'docs/generated/api.md', 'docs/fixtures/case.md', 'docs/contracts/api.md', 'docs/schema.md', 'docs/.hidden.md', 'docs/bad\nname.md', 'docs/../unknown.md']) {
    const f = fixture(t);
    assert.equal(f.classify(() => { f.put('README.md', 'updated'); f.put(path, 'changed'); }), false, path);
  }
});

test('full validation for renames, source renamed into docs, symlinks and executable docs', (t) => {
  for (const change of ['rename', 'source-rename', 'symlink', 'executable']) {
    const f = fixture(t);
    assert.equal(f.classify(() => {
      if (change === 'rename') f.git('mv', 'docs/guide.md', 'docs/moved.md');
      if (change === 'source-rename') f.git('mv', 'src/app.ts', 'docs/source.md');
      if (change === 'symlink') { rmSync(join(f.cwd, 'docs/guide.md')); symlinkSync('../src/app.ts', join(f.cwd, 'docs/guide.md')); }
      if (change === 'executable') chmodSync(join(f.cwd, 'docs/guide.md'), 0o755);
    }), false, change);
  }
});

test('full validation for manual, malformed, untrusted, missing and mismatched event data', (t) => {
  const mutations = [
    (_, env) => { env.GITHUB_EVENT_NAME = 'workflow_dispatch'; },
    (event) => { event.action = 'unknown'; },
    (event) => { event.pull_request.head.repo.full_name = 'fork/admin-fe'; },
    (event) => { event.pull_request.base.repo.full_name = 'other/admin-fe'; },
    (event) => { event.pull_request.base.sha = '0'.repeat(40); },
    (event) => { event.pull_request.base.sha = 'a'.repeat(40); },
    (event) => { event.pull_request.base.sha = '--help'; },
    (event) => { delete event.pull_request.head; },
    (_, env) => { env.GITHUB_SHA = 'a'.repeat(40); },
    (_, env) => { env.GITHUB_REF = 'refs/heads/topic'; },
  ];
  for (const mutate of mutations) {
    const f = fixture(t);
    assert.equal(f.classify(() => f.put('README.md', 'updated'), mutate), false);
  }
  const f = fixture(t);
  assert.equal(docsOnly(null, {}, f.cwd), false);
  assert.equal(docsOnly({}, {}, '/not/a/repository'), false);
});

test('full validation for forced or deleted pushes and wrong ref or SHA', (t) => {
  for (const mutate of [e => { e.forced = true; }, e => { e.deleted = true; }, e => { e.ref = 'refs/heads/topic'; }, e => { e.after = 'a'.repeat(40); }]) {
    const f = fixture(t);
    assert.equal(f.classify(() => f.put('README.md', 'updated'), mutate, 'push'), false);
  }
});

test('full validation for an empty diff', (t) => {
  const f = fixture(t);
  f.git('commit', '--allow-empty', '-qm', 'empty');
  const head = f.git('rev-parse', 'HEAD');
  assert.equal(docsOnly({ ref: 'refs/heads/main', before: head, after: head, deleted: false, forced: false }, { GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main', GITHUB_SHA: head }, f.cwd), false);
});

test('malformed event files write the full-validation output without failing the step', (t) => {
  const f = fixture(t);
  const event = join(f.cwd, 'event.json'), output = join(f.cwd, 'output');
  writeFileSync(event, '{malformed');
  const result = spawnSync(process.execPath, [resolve('scripts/docs-only.mjs')], {
    cwd: f.cwd, encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_PATH: event, GITHUB_OUTPUT: output },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(output, 'utf8'), 'docs_only=false\n');
});
