'use strict';
/* tokens.json -> the token block of css/hub.css (between /* tokens:begin *\/ and /* tokens:end *\/). Usage: node design/sync-tokens.js [path/to/hub.css] [--check] */
const fs = require('fs'), path = require('path');
const T = JSON.parse(fs.readFileSync(path.join(__dirname, 'tokens.json'), 'utf8')), file = process.argv.find(a => /\.css$/.test(a)) || path.join(__dirname, '..', 'hub', 'css', 'hub.css'), check = process.argv.includes('--check');
const mode = m => Object.keys(T.color).map(k => `  --${k}: ${T.color[k][m]};`).join('\n');
const constants = Object.keys(T.const).map(k => `  --${k}: ${T.const[k]};`).join('\n');
const radius = Object.keys(T.radius).map(k => `  --radius-${k}: ${T.radius[k]};`).join('\n'), space = Object.keys(T.space).map(k => `  --space-${k}: ${T.space[k]};`).join('\n');
const light = mode('light').replace(/\n/g, '\n  ');
const block = `/* tokens:begin — generated from design/tokens.json (node design/sync-tokens.js); do not edit by hand */
:root {
${mode('dark')}
${constants}
${radius}
${space}
  color-scheme: dark;
}
@media (prefers-color-scheme: light) {
  :root:not([data-theme="dark"]) {
  ${light}
    color-scheme: light;
  }
}
:root[data-theme="light"] {
${mode('light')}
  color-scheme: light;
}
/* tokens:end */`;
let css = fs.readFileSync(file, 'utf8'), next;
if (css.includes('/* tokens:begin')) next = css.replace(/\/\* tokens:begin[\s\S]*?\/\* tokens:end \*\//, () => block);
else { const a = css.indexOf(':root {'), end = css.indexOf(':root[data-theme="light"] {'), e2 = css.indexOf('\n}\n', end) + 3; next = css.slice(0, a) + block + '\n' + css.slice(e2); }
if (check) { console.log(next === css ? 'tokens in sync' : 'OUT OF SYNC'); process.exit(next === css ? 0 : 1); }
fs.writeFileSync(file, next); console.log('written', file, Object.keys(T.color).length, 'colors');
