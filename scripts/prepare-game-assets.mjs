import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss3';

const output = new URL('../public/vendor/', import.meta.url);
const { dependencies } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const fontPackages = Object.keys(dependencies).filter((name) => name.startsWith('@fontsource/'));
const apex = await readFile(new URL('../games/apex-formula.html', import.meta.url), 'utf8');
const { css } = await postcss(tailwindcss({
  content: [{ raw: apex, extension: 'html' }],
})).process('@tailwind base; @tailwind components; @tailwind utilities;', { from: undefined });

await mkdir(output, { recursive: true });
await Promise.all([
  writeFile(new URL('apex-formula.css', output), css),
  copyFile(new URL('../node_modules/three/build/three.min.js', import.meta.url), new URL('three.min.js', output)),
  copyFile(new URL('../node_modules/three/LICENSE', import.meta.url), new URL('three.LICENSE', output)),
  copyFile(new URL('../node_modules/tone/build/Tone.js', import.meta.url), new URL('Tone.js', output)),
  copyFile(new URL('../node_modules/tone/build/Tone.js.LICENSE.txt', import.meta.url), new URL('Tone.js.LICENSE.txt', output)),
  ...fontPackages.map((name) => copyFile(
    new URL(`../node_modules/${name}/LICENSE`, import.meta.url),
    new URL(`${name.split('/')[1]}.LICENSE`, output),
  )),
]);
