import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const script = resolve('scripts/publish-static-site.sh');
function publish(t, { assets = true, fail = false } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'admin-publish-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'bin')); mkdirSync(join(cwd, 'dist')); mkdirSync(join(cwd, 'runner'));
  writeFileSync(join(cwd, 'dist/index.html'), '<div id="root"></div>');
  writeFileSync(join(cwd, 'dist/robots.txt'), 'Disallow: /');
  mkdirSync(join(cwd, 'dist/.well-known')); writeFileSync(join(cwd, 'dist/.well-known/security.txt'), 'contact');
  if (assets) { mkdirSync(join(cwd, 'dist/assets')); writeFileSync(join(cwd, 'dist/assets/app-hash.js'), 'application'); writeFileSync(join(cwd, 'dist/assets/app-hash.css'), 'style'); }
  // Replace only the external cloud boundary; enumerate the actual selected files.
  writeFileSync(join(cwd, 'bin/az'), `#!/usr/bin/env node
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2);
const value = flag => args[args.indexOf(flag) + 1];
if (args[0] !== 'storage' || args[1] !== 'blob' || !['upload','upload-batch'].includes(args[2]) || value('--auth-mode') !== 'login' || value('--account-name') !== 'test-account') process.exit(9);
if (args[2] === 'upload-batch' && (process.env.FAIL_UPLOAD === 'true' || (process.env.FAIL_UPLOAD === 'assets' && args.includes('--destination-path')))) process.exit(8);
const files = [];
if (args[2] === 'upload-batch') {
  const source = value('--source');
  const visit = dir => { for (const e of fs.readdirSync(dir, {withFileTypes:true})) { const file = path.join(dir,e.name); if (e.isDirectory()) visit(file); else files.push(path.posix.join(args.includes('--destination-path') ? value('--destination-path') : '', path.relative(source,file))); } };
  visit(source);
} else files.push(value('--name'));
for (const file of files) fs.appendFileSync(process.env.UPLOAD_LOG, JSON.stringify({file, cache: value('--content-cache-control')})+'\\n');
`, { mode: 0o755 });
  const log = join(cwd, 'uploads.jsonl');
  const result = spawnSync('bash', [script], { cwd, encoding: 'utf8', env: { ...process.env, PATH: `${join(cwd, 'bin')}:${process.env.PATH}`, RUNNER_TEMP: join(cwd, 'runner'), STORAGE_ACCOUNT: 'test-account', STORAGE_CONTAINER: 'site', UPLOAD_LOG: log, FAIL_UPLOAD: String(fail) } });
  let uploads = []; try { uploads = readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse); } catch { /* No uploads before a failed first batch. */ }
  return { result, uploads };
}

test('uploads each file once with immutable assets and the uncached index last', (t) => {
  const { result, uploads } = publish(t);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(uploads, [
    { file: '.well-known/security.txt', cache: 'no-cache, no-store, must-revalidate' },
    { file: 'robots.txt', cache: 'no-cache, no-store, must-revalidate' },
    { file: 'assets/app-hash.css', cache: 'public, max-age=31536000, immutable' },
    { file: 'assets/app-hash.js', cache: 'public, max-age=31536000, immutable' },
    { file: 'index.html', cache: 'no-cache, no-store, must-revalidate' },
  ]);
});

test('handles a build without assets and never publishes index after an upload failure', (t) => {
  const success = publish(t, { assets: false });
  assert.equal(success.result.status, 0, success.result.stderr);
  assert.deepEqual(success.uploads.map(x => x.file), ['.well-known/security.txt', 'robots.txt', 'index.html']);
  const failed = publish(t, { fail: true });
  assert.notEqual(failed.result.status, 0);
  assert.deepEqual(failed.uploads, []);
  const failedAssets = publish(t, { fail: 'assets' });
  assert.notEqual(failedAssets.result.status, 0);
  assert.deepEqual(failedAssets.uploads.map(x => x.file), ['.well-known/security.txt', 'robots.txt']);
});
