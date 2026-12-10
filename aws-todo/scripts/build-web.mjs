import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

await mkdir('dist/web', { recursive: true });
const result = await build({ entryPoints: ['web/app.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'none' });
const js = result.outputFiles[0].contents;
const css = await readFile('web/style.css');
const fingerprint = data => createHash('sha256').update(data).digest('hex').slice(0, 10);
const jsName = `app.${fingerprint(js)}.js`, cssName = `style.${fingerprint(css)}.css`;
const html = (await readFile('web/index.html', 'utf8')).replace('__JS__', '/' + jsName).replace('__CSS__', '/' + cssName);
await writeFile('dist/web/' + jsName, js);
await writeFile('dist/web/' + cssName, css);
await writeFile('dist/web/index.html', html);
await writeFile('dist/web/favicon.svg', await readFile('web/favicon.svg'));
await writeFile('dist/web-manifest.json', JSON.stringify(['index.html', jsName, cssName, 'favicon.svg']));
console.log(`Frontend built: ${js.length} bytes JavaScript, ${css.length} bytes CSS`);
