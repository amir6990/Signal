// The branch altis-relay-data: where the Altis page (market/relay.js, on an iPhone or any browser in Iran) sends the sessions
// it reads. A page can reach only api.github.com, not the release uploads the Windows app uses, so its files go to relay/ on
// this branch through the contents API. The branch has no parent and holds only data (codes.json and relay/), so no workflow
// file is ever on it and its commits start nothing.
// Usage (GH_TOKEN and GITHUB_REPOSITORY from the job):
//   node relay-branch.mjs setup <codes.json>   create the branch if missing; write codes.json there when it changed
//   node relay-branch.mjs get <dir> [kind]     download the newest relay/<kind>-*.json.gz (default kind: relay) into <dir>; print its path ('' if none)
// Never fails the job: every problem is printed and the exit code is 0.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

export const BRANCH = 'altis-relay-data';
const NAME = (kind) => new RegExp('^' + kind + '-\\d{8}-\\d{8}T\\d{6}\\.json\\.gz$');
// relay = a full read, relayw = the quick read a phone sends (market/phonecore.js), funds = shareholder lists for the fund watch
export const KINDS = ['relay', 'relayw', 'funds'];

export function api(fetchFn, repo, token) {
  const base = 'https://api.github.com/repos/' + repo + '/';
  return async (method, p, body, accept) => {
    const h = { Authorization: 'Bearer ' + token, Accept: accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (body != null) h['Content-Type'] = 'application/json';
    return fetchFn(base + p, { method, headers: h, body: body == null ? undefined : JSON.stringify(body) });
  };
}

// → 'created' | 'updated' | 'unchanged'
export async function setup(gh, codesText) {
  const ref = await gh('GET', 'git/ref/heads/' + BRANCH);
  if (ref.status === 404) {
    const readme = 'Data only. Market sessions read in Iran by the Altis page (market/relay.js) and sent through the GitHub API;\n' +
      'market-engine.yml uses them only when TSETMC does not answer the runner. codes.json is the list of names the engine follows.\n';
    const blob = async (text) => { const r = await gh('POST', 'git/blobs', { content: Buffer.from(text).toString('base64'), encoding: 'base64' }); if (!r.ok) throw new Error('blob HTTP ' + r.status); return (await r.json()).sha; };
    const tree = await gh('POST', 'git/trees', { tree: [{ path: 'codes.json', mode: '100644', type: 'blob', sha: await blob(codesText) }, { path: 'README.md', mode: '100644', type: 'blob', sha: await blob(readme) }] });
    if (!tree.ok) throw new Error('tree HTTP ' + tree.status);
    const commit = await gh('POST', 'git/commits', { message: 'data: start the Altis relay branch [skip ci]', tree: (await tree.json()).sha, parents: [] });
    if (!commit.ok) throw new Error('commit HTTP ' + commit.status);
    const mk = await gh('POST', 'git/refs', { ref: 'refs/heads/' + BRANCH, sha: (await commit.json()).sha });
    if (!mk.ok) throw new Error('ref HTTP ' + mk.status);
    return 'created';
  }
  if (!ref.ok) throw new Error('ref HTTP ' + ref.status);
  const cur = await gh('GET', 'contents/codes.json?ref=' + BRANCH);
  let sha;
  if (cur.ok) { const j = await cur.json(); sha = j.sha; if (Buffer.from(j.content || '', 'base64').toString() === codesText) return 'unchanged'; }
  else if (cur.status !== 404) throw new Error('codes.json HTTP ' + cur.status);
  for (let i = 0; i < 2; i++) {
    const put = await gh('PUT', 'contents/codes.json', { message: 'data: names the Altis engine follows [skip ci]', content: Buffer.from(codesText).toString('base64'), branch: BRANCH, ...(sha ? { sha } : {}) });
    if (put.ok) return 'updated';
    if (put.status !== 409 || i) throw new Error('codes.json PUT HTTP ' + put.status);
    const again = await gh('GET', 'contents/codes.json?ref=' + BRANCH); if (again.ok) sha = (await again.json()).sha;   // a page wrote meanwhile
  }
  return 'unchanged';
}

// → path of the downloaded file, or ''
export async function getNewest(gh, dir, kind = 'relay') {
  const r = await gh('GET', 'contents/relay?ref=' + BRANCH);
  if (r.status === 404) return '';
  if (!r.ok) throw new Error('relay/ HTTP ' + r.status);
  const files = (await r.json()).filter((f) => f && f.type === 'file' && NAME(kind).test(f.name)).sort((a, b) => (a.name < b.name ? 1 : -1));
  if (!files.length) return '';
  const f = files[0];
  const raw = await gh('GET', 'contents/relay/' + f.name + '?ref=' + BRANCH, null, 'application/vnd.github.raw+json');
  if (!raw.ok) throw new Error(f.name + ' HTTP ' + raw.status);
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, f.name);
  fs.writeFileSync(out, Buffer.from(await raw.arrayBuffer()));
  return out;
}

async function main() {
  const [, , mode, arg, kind] = process.argv;
  const gh = api(fetch, process.env.GITHUB_REPOSITORY || 'amir6990/Signal', process.env.GH_TOKEN || '');
  try {
    if (mode === 'setup') console.error('altis-relay-data: ' + await setup(gh, fs.readFileSync(arg, 'utf8')));
    else if (mode === 'get') { const f = await getNewest(gh, arg, KINDS.includes(kind) ? kind : 'relay'); console.error(f ? 'from the Altis page: ' + path.basename(f) : 'no file from the Altis page'); process.stdout.write(f); }
    else console.error('usage: relay-branch.mjs setup <codes.json> | get <dir>');
  } catch (e) { console.error('altis-relay-data: ' + (e && e.message || e)); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
