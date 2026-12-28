import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = resolve(root, 'dist-release');
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(resolve(root, 'dist'), target, { recursive: true });
const msa = resolve(target, 'assets/msaexpor');
mkdirSync(msa, { recursive: true });
cpSync(resolve(root, 'dist-msaexpor/pdf.js'), resolve(msa, 'pdf.js'));
cpSync(resolve(root, 'src/msaexpor/index.js'), resolve(msa, 'index.js'));
cpSync(resolve(root, 'src/msaexpor/style.css'), resolve(msa, 'style.css'));

function normalizeGeneratedText(directory) {
  for (const name of readdirSync(directory)) {
    const path = resolve(directory, name);
    if (statSync(path).isDirectory()) {
      normalizeGeneratedText(path);
      continue;
    }
    if (!/\.(?:css|html|js)$/i.test(name)) continue;
    const source = readFileSync(path, 'utf8');
    const normalized = source.replace(/[ \t]+$/gm, '');
    if (normalized !== source) writeFileSync(path, normalized, 'utf8');
  }
}

normalizeGeneratedText(target);
console.log(`Release assets assembled at ${target}`);
