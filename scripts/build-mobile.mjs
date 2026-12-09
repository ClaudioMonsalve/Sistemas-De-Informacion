import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const outDir = join(root, 'www');

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

cpSync(join(root, 'index.html'), join(outDir, 'index.html'));
cpSync(join(root, 'app.js'), join(outDir, 'app.js'));

const apiUrl = (
  process.env.MOBILE_API_URL ||
  process.env.API_URL ||
  'https://sistemas-de-informacion-pr1r.onrender.com'
)
  .trim()
  .replace(/\/$/, '');

writeFileSync(
  join(outDir, 'config.js'),
  `window.APP_API_URL = ${JSON.stringify(apiUrl)};\n`,
  'utf8',
);

console.log(
  `[cap-build] Assets web copiados a www/ (APP_API_URL=${apiUrl})`,
);
