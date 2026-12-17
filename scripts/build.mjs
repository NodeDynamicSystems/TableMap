// Builds the app into www/ for the iOS app (Capacitor) and for any static web host.
//   node scripts/build.mjs
// If the TM_FIREBASE_CONFIG environment variable holds the Firebase web config as JSON,
// it is written into www/config.js (handy in CI). Otherwise src/config.js is used.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

const out = 'www';
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

let html = readFileSync('src/app.html', 'utf8');
const i = html.indexOf('</style>') + '</style>'.length;
let head = html.slice(0, i), body = html.slice(i);
const mi = body.indexOf('\n<script>\n{');
if (mi < 0) throw new Error('main script not found in src/app.html');
body = body.slice(0, mi) + '\n<script src="config.js"></script>\n<script src="firebase.js"></script>\n<script src="net.js"></script>' + body.slice(mi);
const swaps = [
  ['Live sharing turns on when this page is opened from claude.ai.', 'Host a game to get an invite code for your players.'],
  ['Share this page with your players from its Share menu and give them permission to interact. When they open it, they get the player view', 'Players install Table Map and join with your invite code. They get the player view'],
  ['If nothing appears, ask them to share this page with you.', 'If nothing appears, check the invite code with your DM.'],
  ['The Claude helper works when this page is opened on claude.ai.', 'The Claude helper is only in the claude.ai version of Table Map.'],
  ['<button data-t="assist">Claude helper</button>', '']
];
for (const [a, b] of swaps) { if (!body.includes(a)) throw new Error('text not found: ' + a); body = body.split(a).join(b); }
const doc = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
  '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">\n' +
  '<link rel="manifest" href="manifest.webmanifest">\n<meta name="theme-color" content="#141118">\n' +
  '<link rel="icon" href="icon-192.png">\n<link rel="apple-touch-icon" href="icon-192.png">\n' +
  '<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n' +
  '<meta name="apple-mobile-web-app-title" content="Table Map">\n' +
  '<style>html{-webkit-text-size-adjust:100%}body{margin:0;padding-top:env(safe-area-inset-top)}</style>\n' +
  head + '\n</head>\n<body>' + body + '\n</body>\n</html>\n';
writeFileSync(out + '/index.html', doc);

for (const f of readdirSync('src/data')) copyFileSync('src/data/' + f, out + '/' + f);
for (const f of readdirSync('src/static')) copyFileSync('src/static/' + f, out + '/' + f);
copyFileSync('src/net.js', out + '/net.js');
const env = process.env.TM_FIREBASE_CONFIG;
if (env && env.trim()) {
  const cfg = JSON.parse(env);
  writeFileSync(out + '/config.js', 'window.FIREBASE_CONFIG = ' + JSON.stringify(cfg, null, 2) + ';\n');
} else copyFileSync('src/config.js', out + '/config.js');

await build({ entryPoints: ['src/firebase-entry.js'], bundle: true, minify: true, format: 'iife', target: ['safari15'], outfile: out + '/firebase.js', logLevel: 'warning' });
console.log('Built www/');
