'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Papiro = require('../nucleo/formato.js');

const base = (extra = {}) => ({
  meta: { id: 'x', titulo: 'Teste' },
  capitulos: [{ arquivo: 'capitulos/01.md', texto: '# Olá\n\n' + 'texto '.repeat(200) }],
  midias: new Map([['midia/a.mp4', new Blob([new Uint8Array(5000).map((_, i) => (i * 7919) >> 3)])]]),
  ...extra,
});
const bytes = async (b) => new Uint8Array(await b.arrayBuffer());
const trocar = (b, de, para) => {
  const copia = Buffer.from(b);
  let i = copia.indexOf(de);
  assert.ok(i >= 0, 'trecho a trocar existe');
  for (; i >= 0; i = copia.indexOf(de, i + 1)) copia.write(para, i, 'latin1');
  return new Blob([copia]);
};

test('monta e abre com o mesmo conteúdo', async () => {
  const p = base();
  const a = await Papiro.abrir(await Papiro.montar(p));
  assert.equal(a.manifesto.capitulos[0].titulo, 'Olá');
  assert.equal(await a.texto('capitulos/01.md'), p.capitulos[0].texto);
  assert.deepEqual(await bytes(await a.midia('midia/a.mp4')), await bytes(p.midias.get('midia/a.mp4')));
  assert.equal((await a.midia('midia/a.mp4')).type, 'video/mp4');
  assert.deepEqual(await a.conferir(), []);
});

test('a mesma entrada gera o mesmo arquivo, com o tipo no byte 38', async () => {
  const um = await bytes(await Papiro.montar(base()));
  assert.deepEqual(um, await bytes(await Papiro.montar(base())));
  assert.equal(Buffer.from(um).subarray(38, 38 + Papiro.MIME.length).toString(), Papiro.MIME);
});

test('mídia alterada é apontada', async () => {
  const b = await bytes(await Papiro.montar(base({ midias: new Map([['midia/a.mp3', new Blob(['CONTEUDO-ORIGINAL'])]]) })));
  const a = await Papiro.abrir(trocar(b, 'CONTEUDO-ORIGINAL', 'CONTEUDO-TROCADO!'));
  assert.deepEqual(await a.conferir(), ['midia/a.mp3']);
});

test('recusa arquivo que não é papiro, cortado ou com nome perigoso', async () => {
  await assert.rejects(Papiro.abrir(new Blob(['oi'])), Papiro.ErroPapiro);
  await assert.rejects(Papiro.abrir(new Blob([])), Papiro.ErroPapiro);
  await assert.rejects(Papiro.abrir(await Papiro.escreverZip([{ nome: 'a.txt', blob: new Blob(['a']) }])), /ZIP comum/);
  const b = await bytes(await Papiro.montar(base()));
  for (const n of [10, 100, b.length - 1]) await assert.rejects(Papiro.abrir(new Blob([b.slice(0, n)])), Papiro.ErroPapiro);
  await assert.rejects(Papiro.abrir(trocar(b, 'midia/a.mp4', '../../a.mp4')), /Nome de arquivo recusado/);
});

test('descompactar além do declarado é barrado', async () => {
  const b = Buffer.from(await bytes(await Papiro.montar(base())));
  const nome = b.lastIndexOf('capitulos/01.md');
  const declarado = b.readUInt32LE(nome - 46 + 24);
  b.writeUInt32LE(declarado - 100, nome - 46 + 24);
  const zip = await Papiro.lerZip(new Blob([b]));
  await assert.rejects(zip.ler('capitulos/01.md'), /mais bytes do que declara/);
  await assert.rejects(Papiro.abrir(new Blob([b])), /Registro inválido/);
});

test('bytes trocados ao acaso nunca escapam do erro previsto', async () => {
  const b = await bytes(await Papiro.montar(base({ midias: new Map() })));
  let semente = 42;
  const sorteio = (n) => (semente = (semente * 1103515245 + 12345) & 0x7fffffff) % n;
  for (let i = 0; i < 600; i++) {
    const c = b.slice();
    for (let k = 0; k <= sorteio(4); k++) c[sorteio(c.length)] = sorteio(256);
    try { await (await Papiro.abrir(new Blob([c]))).conferir(); } catch (e) { assert.ok(e instanceof Papiro.ErroPapiro, `${i}: ${e.stack}`); }
  }
});

test('nomes', () => {
  for (const n of ['midia/a.mp4', 'midia/ação 1.png']) assert.ok(Papiro.nomeSeguro(n), n);
  for (const n of ['', '/a', 'a/', '../a', 'a/../b', 'a\\b', 'C:/a', 'con', 'midia/NUL.txt', 'a.', 'a\0b', 'a//b']) assert.ok(!Papiro.nomeSeguro(n), n);
  assert.equal(Papiro.nomeLimpo('Aula 1 – Introdução (final).MP4'), 'aula-1-introducao-final.mp4');
  assert.equal(Papiro.nomeLimpo('con.txt'), 'a-con.txt');
});

test('páginas: guarda o PDF e os pontos, e recusa ponto inválido', async () => {
  const pdf = new Blob(['%PDF-1.7 teste']);
  const midias = new Map([['midia/a.mp3', new Blob(['a'])], ['midia/v.mp4', new Blob(['v'])], ['midia/f.png', new Blob(['f'])]]);
  const montar = (pontos) => Papiro.montar({ meta: { id: 'x', titulo: 'T' }, midias, paginas: { pdf, pontos } });
  const bom = { pagina: 1, x: 0.5, y: 0.25, midia: 'midia/a.mp3', rotulo: 'Som' };
  const a = await Papiro.abrir(await montar([bom, { pagina: 2, x: 0, y: 1, midia: 'midia/v.mp4', largura: 9 }]));
  assert.equal(a.manifesto.versao, 2);
  assert.deepEqual(a.manifesto.paginas.pontos, [bom, { pagina: 2, x: 0, y: 1, midia: 'midia/v.mp4', rotulo: '', largura: 0.6 }]);
  assert.equal(await (await a.midia(Papiro.PDF)).text(), '%PDF-1.7 teste');
  for (const ruim of [{ pagina: 0 }, { pagina: 1.5 }, { x: -0.1 }, { y: 2 }, { x: NaN }, { x: '0' }, { midia: 'midia/f.png' }, { midia: 'midia/nada.mp3' }]) {
    await assert.rejects(montar([{ ...bom, ...ruim }]), Papiro.ErroPapiro, JSON.stringify(ruim));
  }
  await assert.rejects(Papiro.montar({ ...base(), paginas: { pdf, pontos: [] } }), /não leva capítulos/);
  assert.equal((await Papiro.abrir(await Papiro.montar(base()))).manifesto.versao, 1, 'apostila sem PDF continua abrindo em leitor antigo');
});

test('exige título, capítulo e capa existente', async () => {
  await assert.rejects(Papiro.montar(base({ meta: {} })), /título/);
  await assert.rejects(Papiro.montar(base({ capitulos: [] })), /capítulo/);
  await assert.rejects(Papiro.montar(base({ meta: { titulo: 'a', capa: 'midia/z.png' } })), /capa/);
});
