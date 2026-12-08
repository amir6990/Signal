#!/usr/bin/env node
'use strict';
/* fw command line. Examples:
   node hub-lab/fw/cli.js backfill                      import existing lab / Model Lab / AMMIM records and grade them
   node hub-lab/fw/cli.js report > hub-lab/fw/BASELINE.md
   node hub-lab/fw/cli.js gate <expId>                   gate report (JSON) without changing any state
   node hub-lab/fw/cli.js submit <expId>                 grade against the current champion and record the state
   node hub-lab/fw/cli.js request <modelId>              validated/shadow → awaiting-approval (re-checks the gate)
   node hub-lab/fw/cli.js approve <modelId> --by <name> --evidence <link to the approver's message>
   node hub-lab/fw/cli.js rollback <cell> --by <name> --reason <text>
   node hub-lab/fw/cli.js demote <modelId> --reason <text>
   node hub-lab/fw/cli.js export [path]                  write the public registry (default hub/data/model-registry.json)
   node hub-lab/fw/cli.js state | hypotheses | gaps      list */
const path = require('path'), C = require('./core'), R = require('./registry'), G = require('./gate'), X = require('./experiments');
const [cmd, a1] = process.argv.slice(2), flag = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const out = o => console.log(typeof o === 'string' ? o : JSON.stringify(o, null, 1));
const DEF_EXPORT = path.join(__dirname, '..', '..', 'hub', 'data', 'model-registry.json');
switch (cmd) {
  case 'backfill': out(require('./backfill').run()); break;
  case 'report': out(require('./report').build()); break;
  case 'gate': out(G.evaluate(a1, { champion: R.championRec(X.cellOf(X.get(a1))), save: false })); break;
  case 'submit': out(R.submit(a1)); break;
  case 'shadow': out(R.startShadow(a1)); break;
  case 'request': out(R.requestApproval(a1)); break;
  case 'approve': out(R.approve(a1, { by: flag('by'), evidence: flag('evidence') })); break;
  case 'reject': out(R.reject(a1, flag('reason'), flag('by'))); break;
  case 'rollback': out(R.rollback(a1, { by: flag('by'), reason: flag('reason') })); break;
  case 'demote': out(R.demote(a1, flag('reason'), false)); break;
  case 'retire': out(R.retire(a1, flag('reason'))); break;
  case 'export': { const r = R.exportPublic(a1 || DEF_EXPORT); out({ path: r.path, summary: r.doc.summary }); break; }
  case 'state': out(R.state().cells); break;
  case 'hypotheses': out(require('./hypotheses').list().filter(h => h.source.type !== 'legacy')); break;
  case 'gaps': out(require('./gaps').list()); break;
  case 'live': { const L = require('./live'); const h = flag('git') ? L.harvestGit(flag('git')) : null; let n = 0; try { n = L.harvest(JSON.parse(require('fs').readFileSync(path.join(__dirname, '..', '..', 'hub', 'data', 'ammim.json'), 'utf8')), 'hub/data'); } catch (e) { console.error('harvest: ' + e.message); } const r = L.run(); C.writeJson('live-status.json', { at: C.now(), cells: r.map(x => ({ cell: x.cell, status: x.status, n: x.n || 0, liveMean: x.liveMean == null ? null : +x.liveMean.toFixed(4), expected: x.expectedSkill == null ? null : x.expectedSkill })) }); R.exportPublic(DEF_EXPORT); out({ gitHarvest: h, harvested: n, cells: r.map(x => ({ cell: x.cell, status: x.status, n: x.n, liveMean: x.liveMean, why: x.why })) }); break; }
  case 'seed-gaps': out(require('./seedgaps').run()); break;
  default: out(require('fs').readFileSync(__filename, 'utf8').split('\n').slice(2, 14).join('\n'));
}
