import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Only human Markdown is cheap to validate; every uncertainty keeps the full pipeline.
export function docsOnly(event, env, cwd = process.cwd()) {
  try {
    const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    let base, head;
    if (env.GITHUB_EVENT_NAME === 'pull_request') {
      if (!['opened', 'synchronize', 'reopened', 'ready_for_review', 'edited'].includes(event.action)
        || env.GITHUB_REF !== `refs/pull/${event.number}/merge`
        || !env.GITHUB_REPOSITORY
        || event.pull_request.base.repo.full_name !== env.GITHUB_REPOSITORY
        || event.pull_request.head.repo.full_name !== env.GITHUB_REPOSITORY) return false;
      base = event.pull_request.base.sha;
      head = event.pull_request.head.sha;
    } else if (env.GITHUB_EVENT_NAME === 'push') {
      if (env.GITHUB_REF !== 'refs/heads/main' || event.ref !== env.GITHUB_REF
        || event.deleted !== false || event.forced !== false || event.after !== env.GITHUB_SHA) return false;
      base = event.before;
      head = event.after;
    } else return false;
    if (![base, head, env.GITHUB_SHA].every(sha => typeof sha === 'string' && /^[a-f0-9]{40}$/.test(sha) && !/^0+$/.test(sha))
      || git('rev-parse', 'HEAD').trim() !== env.GITHUB_SHA) return false;
    const records = git('diff', '--raw', '--no-abbrev', '-z', '--find-renames', base, head, '--').split('\0');
    if (records.pop() !== '' || records.length === 0 || records.length % 2 !== 0) return false;
    for (let i = 0; i < records.length; i += 2) {
      const metadata = /^:(100644|000000) (100644|000000) [a-f0-9]{40} [a-f0-9]{40} ([AMD])$/.exec(records[i]);
      const path = records[i + 1];
      if (!metadata || (path !== 'README.md' && !/^docs\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.md$/.test(path))
        || /(?:^|[/_.-])(?:generated|fixtures?|contracts?|schemas?|snapshots?|tests?)(?:[/_.-]|$)/i.test(path)) return false;
    }
    return true;
  } catch { return false; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let result = false;
  try { result = docsOnly(JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')), process.env); } catch { /* Full validation on malformed or missing events. */ }
  const output = `docs_only=${result}\n`;
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
  process.stdout.write(output);
}
