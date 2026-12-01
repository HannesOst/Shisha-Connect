// Turns the exported web build (dist/) into an installable web app:
// adds manifest, icons, iOS home screen tags and full-screen viewport to index.html.
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.argv[2] ?? 'dist');
const indexPath = path.join(dist, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');

for (const file of ['manifest.webmanifest', 'sw.js', 'icons/icon-192.png']) {
  if (!fs.existsSync(path.join(dist, file))) {
    throw new Error(`${file} missing in ${dist} – is the public/ folder copied by "expo export"?`);
  }
}

const tags = [
  '<link rel="manifest" href="/manifest.webmanifest">',
  '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">',
  '<link rel="icon" type="image/png" href="/icons/favicon-64.png">',
  '<meta name="theme-color" content="#141517">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
  '<meta name="apple-mobile-web-app-title" content="Shisha">',
  '<meta name="description" content="Gemeinsam zur Shisha – Treffen in deiner Freundesgruppe organisieren.">',
  // Dark background before the app has loaded (no white flash).
  '<style>html,body{background:#141517;}</style>',
].join('\n    ');

if (!html.includes('rel="manifest"')) {
  html = html.replace('</head>', `    ${tags}\n  </head>`);
}
// Edge-to-edge on iPhone (safe areas are handled by react-native-safe-area-context).
html = html.replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">');
html = html.replace(/<html lang="[^"]*">/, '<html lang="de">');

fs.writeFileSync(indexPath, html);
console.log('PWA tags added to', indexPath);
