import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const script = resolve('scripts/publish-static-site.sh');
function publish(t, { assets = true, fail = false, stale = '', previous = true } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'admin-publish-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'bin')); mkdirSync(join(cwd, 'dist')); mkdirSync(join(cwd, 'runner'));
  writeFileSync(join(cwd, 'dist/index.html'), '<div id="root"></div>');
  writeFileSync(join(cwd, 'dist/robots.txt'), 'Disallow: /');
  mkdirSync(join(cwd, 'dist/.well-known')); writeFileSync(join(cwd, 'dist/.well-known/security.txt'), 'contact');
  if (assets) { mkdirSync(join(cwd, 'dist/assets')); writeFileSync(join(cwd, 'dist/assets/app-hash.js'), 'application'); writeFileSync(join(cwd, 'dist/assets/app-hash.css'), 'style'); }
  writeFileSync(join(cwd,'bin/gh'), `#!/bin/bash
set -eu
[[ "$*" == 'api repos/org/admin/git/ref/heads/main --jq .object.sha' ]] || exit 8
if [[ "$STALE" == before || ( "$STALE" == during && -e "$UPLOAD_LOG" ) ]]; then echo bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb; else echo "$GITHUB_SHA"; fi
`, {mode:0o755});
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
} else {
  if (process.env.PREVIOUS_INDEX_EXISTS === 'true' ? value('--if-match') !== '0xABC' : value('--if-none-match') !== '*') process.exit(7);
  if (process.env.FAIL_UPLOAD === 'conflict') process.exit(6);
  files.push(value('--name'));
  console.log('"0xDEF"');
}
for (const file of files) fs.appendFileSync(process.env.UPLOAD_LOG, JSON.stringify({file, cache: value('--content-cache-control')})+'\\n');
`, { mode: 0o755 });
  const log = join(cwd, 'uploads.jsonl');
  const result = spawnSync('bash', [script], { cwd, encoding: 'utf8', env: { GITHUB_SHA: 'a'.repeat(40), GITHUB_REPOSITORY:'org/admin', GITHUB_OUTPUT:join(cwd,'out'), PREVIOUS_INDEX_EXISTS:String(previous), PREVIOUS_ETAG:'0xABC', STALE:stale, PATH: `${join(cwd, 'bin')}:${process.env.PATH}`, RUNNER_TEMP: join(cwd, 'runner'), STORAGE_ACCOUNT: 'test-account', STORAGE_CONTAINER: 'site', UPLOAD_LOG: log, FAIL_UPLOAD: String(fail) } });
  let uploads = []; try { uploads = readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse); } catch { /* No uploads before a failed first batch. */ }
  if (!result.status) assert.equal(readFileSync(join(cwd,'out'),'utf8').trim(),'published_etag="0xDEF"');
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

test('rejects stale reruns, supersession during staging and conditional write conflicts', t => {
  for (const options of [{stale:'before'}, {stale:'during'}, {fail:'conflict'}]) {
    const {result,uploads}=publish(t,options);
    assert.notEqual(result.status,0);
    if (options.stale==='before') assert.equal(uploads.length,0);
    assert.ok(!uploads.some(x=>x.file==='index.html'));
  }
  assert.equal(publish(t,{previous:false}).result.status,0);
});

test('checks actual entry and JS bytes at both origin and public route', t => {
  const dir=mkdtempSync(join(tmpdir(),'site-read-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  mkdirSync(join(dir,'dist/assets'),{recursive:true});
  writeFileSync(join(dir,'dist/assets/new.js'),'js');
  const expected=join(dir,'index.html');
  writeFileSync(expected,'<div id="root"></div><script src="/assets/new.js"></script>');
  writeFileSync(join(dir,'sleep'),'#!/bin/sh\nexit 0\n',{mode:0o755});
  writeFileSync(join(dir,'curl'),`#!/bin/bash
set -eu
case "$4" in
 https://fixture.blob.core.windows.net/site/index.html) kind=origin ;;
 https://admin.alive.org.tw/) kind=public ;;
 */assets/new.js) kind=asset ;;
 *) exit 9 ;;
esac
if [[ "$kind" == asset && "$BROKEN" == fallback ]]; then echo '<!doctype html>' >"$6"
elif [[ "$kind" == asset && "$BROKEN" == mismatch && "$4" == https://admin.alive.org.tw/* ]]; then echo 'other' >"$6"
elif [[ "$kind" == "$BROKEN" ]]; then echo '<div id="root"></div>old' >"$6"
elif [[ "$kind" == asset ]]; then cp dist/assets/new.js "$6"
else cp index.html "$6"; fi
`,{mode:0o755});
  const previous=join(dir,'previous-index.html');
  writeFileSync(previous,readFileSync(expected));
  for(const broken of ['origin','public','asset','none','fallback','mismatch']){
    const target=['fallback','mismatch'].includes(broken)?previous:expected;
    const r=spawnSync('bash',[resolve('scripts/verify-static-site.sh'),target],{cwd:dir,env:{PATH:dir+':/usr/bin:/bin',BROKEN:broken,RUNNER_TEMP:dir,STORAGE_ACCOUNT:'fixture',STORAGE_CONTAINER:'site'}});
    assert.equal(r.status,broken==='none'?0:1,String(r.stderr));
  }
});

test('capture fails closed and rollback only mutates the candidate ETag', t => {
  const workflow=readFileSync('.github/workflows/release.yml','utf8');
  const run = name => workflow.split('      - name: '+name+'\n')[1].split('\n      - name:')[0]
    .split('\n  upload_sourcemaps:')[0].split('        run: |\n')[1];
  const dir=mkdtempSync(join(tmpdir(),'admin-rollback-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  mkdirSync(join(dir,'scripts'));
  writeFileSync(join(dir,'scripts/verify-static-site.sh'),'#!/bin/sh\necho verified\n',{mode:0o755});
  writeFileSync(join(dir,'scripts/static-version.sh'),`#!/bin/sh
set -eu
[ "$1" = restore ] && [ "$2" = "$RUNNER_TEMP/previous-index.html" ] && [ "$3" = https://admin.alive.org.tw ] || exit 8
echo restored-version
`,{mode:0o755});
  writeFileSync(join(dir,'az'),`#!/bin/bash
set -eu
case "$3" in
  exists) [[ "$SCENARIO" != unavailable ]] || exit 7; echo true ;;
  show) echo '"0xAAA"' ;;
  download) [[ "$*" == *'--if-match "0xAAA"'* ]] ;;
  upload|delete)
    [[ "$*" == *'--if-match "0xBBB"'* && "$SCENARIO" != conflict ]] || exit 9
    echo "$3" ;;
  *) exit 8 ;;
esac
`,{mode:0o755});
  const fixture=(step,scenario,previous='true',versionOutcome='failure')=>spawnSync('bash',['-eo','pipefail','-c',run(step)],{
    cwd:dir,encoding:'utf8',env:{PATH:dir+':/usr/bin:/bin',RUNNER_TEMP:dir,STORAGE_ACCOUNT:'fixture',
      STORAGE_CONTAINER:'site',GITHUB_ENV:join(dir,'env'),SCENARIO:scenario,
      PREVIOUS_INDEX_EXISTS:previous,PUBLISHED_ETAG:'"0xBBB"',PUBLISH_VERSION_OUTCOME:versionOutcome}
  });
  const capture='Capture current index', restore='Restore previous index and version';
  assert.equal(fixture(capture,'unavailable').status,7);
  assert.equal(fixture(capture,'ok').status,0);
  assert.match(readFileSync(join(dir,'env'),'utf8'),/PREVIOUS_ETAG="0xAAA"/);
  for(const previous of ['true','false']) {
    const result=fixture(restore,'conflict',previous);
    assert.equal(result.status,9);
    assert.equal(result.stdout,'');
  }
  assert.equal(fixture(restore,'ok').stdout,'upload\nrestored-version\nverified\n');
  assert.equal(fixture(restore,'ok','false').stdout,'delete\nrestored-version\n');
  assert.equal(fixture(restore,'ok','true','skipped').stdout,'upload\nverified\n');
  assert.match(workflow,/failure\(\) && steps\.publish\.outputs\.published_etag != ''/);
  assert.match(workflow,/PUBLISH_VERSION_OUTCOME: \$\{\{ steps\.publish_version\.outcome \}\}/);
});
