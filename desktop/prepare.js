/* Copies the web app into desktop/app. Set STUDYQB_SERVER to bake in your server address. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(__dirname, 'app');
fs.rmSync(out, { recursive: true, force: true });
const copy = (rel) => fs.cpSync(path.join(root, rel), path.join(out, rel), { recursive: true, filter: s => !s.includes('logo-options') && !s.endsWith('logo-preview.png') });
['index.html', 'styles.css', 'config.js', 'js', 'assets'].forEach(copy);
const srv = (process.env.STUDYQB_SERVER || '').trim().replace(/\/+$/, '');
if (srv) {
  const f = path.join(out, 'config.js');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/server:\s*'[^']*'/, `server: '${srv}'`));
  console.log('Server baked into desktop app:', srv);
} else console.log('No STUDYQB_SERVER set: the app will ask students for the server address on first launch.');
