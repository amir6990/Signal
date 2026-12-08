// Economic Intelligence: writes hub/data/intel/feed.json, the small feed the Telegram bot (and any other reader without the app's store) reads.
// Same code as the app: Hub.intel.brief.feedFromSeries over the weekly bars in hub/data/tse.json (hub.longview.v1). Detectors are unvalidated: never severity 'alert', always tier 'C'.
import fs from 'node:fs'; import { createRequire } from 'node:module';
const B = createRequire(import.meta.url)('../../hub/js/core/intel/brief.js');
const lv = JSON.parse(fs.readFileSync('hub/data/tse.json', 'utf8')).stores['hub.longview.v1'];
const now = Date.now(), items = B.feedFromSeries((lv && lv.data) || {}, now);
fs.mkdirSync('hub/data/intel', { recursive: true });
fs.writeFileSync('hub/data/intel/feed.json', JSON.stringify({ version: 1, at: now, note: 'unvalidated detectors: watch/elevated only, tier C', items }, null, 1));
console.log('feed items', items.length, items.map(i => i.severity + ' ' + i.id).join(' | '));
