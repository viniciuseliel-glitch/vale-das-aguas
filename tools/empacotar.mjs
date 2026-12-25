// Junta tudo em represa/jogar.html (um arquivo só, abre com dois cliques, sem internet). node tools/empacotar.mjs
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
execSync('npx --yes esbuild@0.25.0 js/main.js --bundle --minify --format=esm --target=es2022 --charset=utf8 --legal-comments=inline --alias:three=./vendor/three.module.min.js --alias:three/addons=./vendor/addons --outfile=.pacote.js', { stdio: 'inherit' });
const js = readFileSync('.pacote.js', 'utf8').replaceAll('</script', '<\\/script'); rmSync('.pacote.js');
const html = readFileSync('index.html', 'utf8')
  .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${readFileSync('css/estilo.css', 'utf8')}</style>`)
  .replace(/<script src="vendor\/peerjs.min.js"><\/script>/, () => `<script>${readFileSync('vendor/peerjs.min.js', 'utf8').replaceAll('</script', '<\\/script').replace(/\/\/# sourceMappingURL.*$/m, '')}</script>`)
  .replace(/<script type="importmap">.*?<\/script>\n?/s, '')
  .replace(/<script type="module" src="js\/main.js"><\/script>/, () => `<script type="module">${js}</script>`);
writeFileSync('jogar.html', html); console.log(`jogar.html ${(html.length / 1024).toFixed(0)} KB`);
