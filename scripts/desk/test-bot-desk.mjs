// Daily desk job: the Telegram bot must read and show the new desk. Checks the display path only (no network, no Telegram):
// the desk loads, the bot keeps the file's ranking, every list page and item renders under Telegram's 4096-character limit,
// and «عدم اقدام» never appears as an opportunity. It does not judge how many items there are: an empty list is a valid day.
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), R = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const F = require(R + '/hub-telegram/hubfeed.js'), M = require(R + '/hub-telegram/messages.js');
// the bot shows the newer of the Finance Hub desk and the Altis engine desk (hubfeed.js pickDesk), so the check is against that one
const rd = f => { try { return JSON.parse(fs.readFileSync(R + f, 'utf8')).stores['hub.actiondesk.v1']; } catch (e) { return null; } };
const DH = rd('/hub/data/actiondesk.json'), DA = rd('/market/data/engine/actiondesk.json');
const D = DA && DA.meta && DA.meta.asOf > ((DH && DH.meta && DH.meta.asOf) || '') ? DA : DH;
let fail = 0; const ok = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c || x === undefined ? '' : ' ' + x)); if (!c) fail++; };
const H = await F.refresh({ hubCore: R + '/hub/js/core', dataSource: { type: 'dir', dir: R + '/hub/data', noRaw: true } }), S = F.snapshot(H), K = S.desk;
ok('bot loads the desk', !!K);
if (K) {
  ok('desk date matches the file', K.asOf === D.meta.asOf, K.asOf + ' vs ' + D.meta.asOf);
  const want = L => D.items.filter(i => i.list === L && i.kind !== 'alloc').sort((a, b) => a.rank - b.rank).map(i => i.sym + '|' + i.kind);
  ok('strict list keeps the file ranking', JSON.stringify(K.strict.filter(i => i.kind !== 'alloc').map(i => i.sym + '|' + i.kind)) === JSON.stringify(want('strict')));
  const pages = []; for (const which of ['strict', 'buy']) { const n = Math.max(1, Math.ceil((which === 'strict' ? K.strict : K.buy).length / 8)); for (let p = 1; p <= Math.min(n, 40); p++) pages.push(M.deskList(S, [String(p)], which)); }
  const items = [...K.strict, ...K.buy].slice(0, 400).map(i => M.deskItem(S, [i.sym]));
  const all = [M.market(S), M.status(S), ...pages, ...items];
  ok('every message renders', all.every(t => typeof t === 'string' && t.length > 0));
  ok('every message fits Telegram (4096)', all.every(t => t.length <= 4096), Math.max(...all.map(t => t.length)));
  ok('no «عدم اقدام» shown as an opportunity', pages.every(t => !/عدم اقدام/.test(t)));
}
console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
