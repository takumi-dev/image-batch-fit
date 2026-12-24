import {readFile, writeFile, mkdir} from 'node:fs/promises';

const html = await readFile('tool/demo.html', 'utf-8');
const code = await readFile('dist/index.js', 'utf-8');
await mkdir('docs', {recursive:true});
await writeFile('docs/index.html', html.replace('/* IMAGE-BATCH-FIT */', () => code));
