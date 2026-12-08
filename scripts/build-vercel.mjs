import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const outDir = join(root, 'public');

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

cpSync(join(root, 'index.html'), join(outDir, 'index.html'));
cpSync(join(root, 'app.js'), join(outDir, 'app.js'));

const apiUrl = (
  process.env.API_URL ||
  process.env.VITE_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  ''
)
  .trim()
  .replace(/\/$/, '');

writeFileSync(
  join(outDir, 'config.js'),
  `window.APP_API_URL = ${JSON.stringify(apiUrl)};\n`,
  'utf8',
);

console.log(
  `[vercel-build] Frontend compilado en public/ (APP_API_URL=${apiUrl || '(same-origin)'})`,
);
