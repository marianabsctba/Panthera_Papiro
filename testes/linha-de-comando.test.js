'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const Papiro = require('../nucleo/formato.js');

const RAIZ = path.join(__dirname, '..');
const EXEMPLO = path.join(RAIZ, 'exemplos', 'como-o-computador-ouve-e-ve');
const papiro = (...a) => spawnSync(process.execPath, [path.join(RAIZ, 'cli', 'papiro.js'), ...a], { encoding: 'utf8' });

test('criar, conferir, extrair e criar de novo dá o mesmo arquivo', async (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'papiro-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const [um, dois, fora] = ['um.papiro', 'dois.papiro', 'fora'].map((n) => path.join(pasta, n));
  assert.equal(papiro('criar', EXEMPLO, um).status, 0);
  assert.match(papiro('conferir', um).stdout, /Tudo íntegro/);
  assert.equal(papiro('extrair', um, fora).status, 0);
  assert.equal(papiro('criar', fora, dois).status, 0);
  assert.ok(fs.readFileSync(um).equals(fs.readFileSync(dois)));
  // Compara o manifesto, e não os bytes: a compactação pode variar entre versões do Node.
  const manifesto = async (a) => (await Papiro.abrir(await fs.openAsBlob(a))).manifesto;
  assert.deepEqual(await manifesto(um), await manifesto(`${EXEMPLO}.papiro`), 'exemplo desatualizado, rode: npm run exemplo');
  assert.equal(papiro('extrair', um, fora).status, 1, 'não escreve em pasta com arquivos');

  const pagina = path.join(pasta, 'a.html');
  assert.equal(papiro('html', um, pagina).status, 0);
  const html = fs.readFileSync(pagina, 'utf8');
  assert.ok(html.includes('id="apostila-embutida"'));
  assert.doesNotMatch(html, /(src|href)="(?!data:)[^"]*\.(js|css|svg|webmanifest)"/);
  assert.doesNotMatch(html, /connect-src/);
});

test('novo cria uma pasta que já dá para montar, e erro sai com código 1', (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'papiro-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const nova = path.join(pasta, 'nova');
  assert.equal(papiro('novo', nova).status, 0);
  assert.equal(papiro('criar', nova).status, 0);
  fs.appendFileSync(path.join(nova, 'capitulos', '01.md'), '\n![x](midia/falta.mp4)\n');
  const r = papiro('criar', nova);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /falta a mídia midia\/falta\.mp4/);
  assert.equal(papiro('conferir', 'nao-existe.papiro').status, 1);
  assert.equal(papiro('inventado').status, 1);
});
