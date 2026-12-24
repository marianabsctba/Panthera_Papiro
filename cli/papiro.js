#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const Papiro = require('../nucleo/formato.js');
const PapiroTexto = require('../nucleo/texto.js');

const RAIZ = path.join(__dirname, '..');
const AJUDA = `Panthera Papiro

  papiro novo <pasta>                      cria uma apostila em branco para você editar
  papiro criar <pasta> [saida.papiro]      junta texto e mídia em um arquivo só
  papiro conferir <arquivo.papiro>         confere cada arquivo pelo SHA-256
  papiro extrair <arquivo.papiro> <pasta>  devolve o texto e a mídia originais
  papiro html <arquivo.papiro> [saida]     gera uma página que abre em qualquer navegador
  papiro servir [porta]                    abre o leitor em http://localhost:8130

Powered by Mariana BS`;

const falhar = (m) => { throw new Papiro.ErroPapiro(m); };
const abrirBlob = (arquivo) => fs.openAsBlob(arquivo);
const ferramentas = {
  // Lê aos poucos: vídeo grande não precisa caber na memória.
  async sha256(blob) {
    const h = crypto.createHash('sha256');
    for await (const pedaco of blob.stream()) h.update(pedaco);
    return h.digest('hex');
  },
};
// Grava ao lado e renomeia no fim, para uma falha no meio não estragar o arquivo que já existia.
async function gravar(blob, destino) {
  const provisorio = `${destino}.${process.pid}.parcial`;
  try {
    await pipeline(Readable.fromWeb(blob.stream()), fs.createWriteStream(provisorio));
    fs.renameSync(provisorio, destino);
  } catch (erro) {
    fs.rmSync(provisorio, { force: true });
    throw erro;
  }
}
const mega = (b) => `${(b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} MB`;

function pastaVazia(pasta) {
  if (fs.existsSync(pasta) && fs.readdirSync(pasta).length) falhar(`A pasta ${pasta} já existe e não está vazia.`);
  fs.mkdirSync(pasta, { recursive: true });
}

function novo(pasta) {
  if (!pasta) falhar('Diga o nome da pasta: papiro novo minha-apostila');
  pastaVazia(pasta);
  fs.mkdirSync(path.join(pasta, 'capitulos'));
  fs.mkdirSync(path.join(pasta, 'midia'));
  const meta = { id: crypto.randomUUID(), titulo: 'Minha apostila', autoria: '', descricao: '', idioma: 'pt-BR' };
  fs.writeFileSync(path.join(pasta, 'apostila.json'), `${JSON.stringify(meta, null, 2)}\n`);
  fs.writeFileSync(path.join(pasta, 'capitulos', '01.md'), '# Primeiro capítulo\n\nEscreva aqui. Ponha vídeo, áudio e imagem na pasta `midia` e chame assim:\n\n```\n![Legenda](midia/aula.mp4)\n```\n');
  console.log(`Pronto. Edite os arquivos em ${pasta} e depois rode: papiro criar ${pasta}`);
}

function listar(pasta, prefixo) {
  const base = path.join(pasta, prefixo);
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base, { withFileTypes: true, recursive: true })
    .filter((d) => d.isFile() && !/^(\.|thumbs\.db$)/i.test(d.name))
    .map((d) => path.relative(pasta, path.join(d.parentPath, d.name)).split(path.sep).join('/'))
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
}

async function criar(pasta, saida) {
  if (!pasta) falhar('Diga a pasta da apostila: papiro criar minha-apostila');
  const config = path.join(pasta, 'apostila.json');
  if (!fs.existsSync(config)) falhar(`Não achei ${config}.`);
  let meta;
  try { meta = JSON.parse(fs.readFileSync(config, 'utf8').replace(/^\uFEFF/, '')); } catch (erro) { falhar(`apostila.json inválido: ${erro.message}`); }
  const capitulos = listar(pasta, 'capitulos').filter((n) => /\.md$/i.test(n))
    .map((arquivo) => ({ arquivo, texto: fs.readFileSync(path.join(pasta, arquivo), 'utf8').replace(/^\uFEFF/, '') }));
  const midias = new Map();
  for (const nome of listar(pasta, 'midia')) midias.set(nome, await abrirBlob(path.join(pasta, nome)));

  const { problemas, sobrando } = PapiroTexto.revisar(capitulos, [...midias.keys()], meta.capa);
  for (const nome of sobrando) console.warn(`Aviso: ${nome} não aparece em nenhum capítulo.`);
  if (problemas.length) falhar(`Corrija antes de criar:\n  ${problemas.join('\n  ')}`);

  const destino = saida || `${path.resolve(pasta)}.papiro`;
  const blob = await Papiro.montar({ meta, capitulos, midias }, ferramentas);
  await gravar(blob, destino);
  console.log(`${destino}\nCapítulos: ${capitulos.length}. Mídias: ${midias.size}. Tamanho: ${mega(blob.size)}`);
}

async function abrir(arquivo) {
  if (!arquivo) falhar('Diga o arquivo .papiro.');
  if (!fs.existsSync(arquivo)) falhar(`Não achei ${arquivo}.`);
  return Papiro.abrir(await abrirBlob(arquivo));
}

async function conferir(arquivo) {
  const apostila = await abrir(arquivo);
  const ruins = await apostila.conferir(undefined, ferramentas);
  const m = apostila.manifesto;
  console.log(`${m.titulo}${m.autoria ? `, de ${m.autoria}` : ''}\nCapítulos: ${m.capitulos.length}. Arquivos: ${apostila.nomes.length}.`);
  if (ruins.length) falhar(`Danificados:\n  ${ruins.join('\n  ')}`);
  console.log('Tudo íntegro.');
}

async function extrair(arquivo, pasta) {
  if (!pasta) falhar('Diga a pasta de destino: papiro extrair aula.papiro minha-pasta');
  const apostila = await abrir(arquivo);
  const ruins = await apostila.conferir(undefined, ferramentas);
  if (ruins.length) falhar(`Danificados:\n  ${ruins.join('\n  ')}`);
  pastaVazia(pasta);
  for (const nome of apostila.nomes) {
    const destino = path.join(pasta, ...nome.split('/'));
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    await gravar(await apostila.midia(nome), destino);
  }
  const { id, titulo, autoria, descricao, idioma, capa } = apostila.manifesto;
  fs.writeFileSync(path.join(pasta, 'apostila.json'), `${JSON.stringify({ id, titulo, autoria, descricao, idioma, capa }, null, 2)}\n`);
  console.log(`${apostila.nomes.length} arquivos em ${pasta}`);
}

async function html(arquivo, saida) {
  const apostila = await abrir(arquivo);
  if (fs.statSync(arquivo).size > 300 * 1048576) falhar('A versão em HTML vai até 300 MB. Para apostila maior, distribua o .papiro.');
  const ler = (n) => fs.readFileSync(path.join(RAIZ, n), 'utf8').replace(/\r\n/g, '\n');
  const base64 = (n) => fs.readFileSync(path.join(RAIZ, n)).toString('base64');
  const hash = (t) => `'sha256-${crypto.createHash('sha256').update(t).digest('base64')}'`;
  const fonte = 'fontes/MrDeHaviland-Regular.woff2';
  const estilo = ler('estilo.css').replace(fonte, `data:font/woff2;base64,${base64(fonte)}`);
  const programas = ['nucleo/formato.js', 'nucleo/texto.js', 'leitor/leitor.js', 'leitor/inicio.js'].map(ler);
  if (programas.some((p) => /<\/script/i.test(p))) falhar('O código do leitor não pode conter a marca de fim de script.');
  // Só roda o código deste leitor, pelo hash. A página não consegue abrir conexão nenhuma.
  const politica = `default-src 'none'; script-src ${programas.map(hash).join(' ')}; style-src ${hash(estilo)}; font-src data:; img-src blob: data:; media-src blob:; base-uri 'none'; form-action 'none'`;
  const m = apostila.manifesto;
  const pagina = ler('index.html')
    .replace(/(Content-Security-Policy" content=")[^"]*/, (_, a) => a + politica)
    .replace(/(name="description" content=")[^"]*/, (_, a) => a + PapiroTexto.esc(m.descricao))
    .replace(/<title>[^<]*/, () => `<title>${PapiroTexto.esc(m.titulo)}`)
    .replace(/<link rel="manifest"[^>]*>\n/, '')
    .replace('img/icone.svg', () => `data:image/svg+xml;base64,${base64('img/icone.svg')}`)
    .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${estilo}</style>`)
    .replace(/<script src[\s\S]*<\/script>/, () =>
      `<script type="application/octet-stream" id="apostila-embutida">${fs.readFileSync(arquivo).toString('base64')}</script>\n${programas.map((p) => `<script>${p}</script>`).join('\n')}`);
  const destino = saida || `${arquivo}.html`;
  await gravar(new Blob([pagina]), destino);
  console.log(`${destino}\n${mega(Buffer.byteLength(pagina))}`);
}

function servir(porta = '8130') {
  const http = require('node:http');
  const tipos = { ...Object.fromEntries(['html', 'css', 'js'].map((e) => [`.${e}`, `text/${e === 'js' ? 'javascript' : e}; charset=utf-8`])), '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.papiro': Papiro.MIME };
  // Só o que o leitor usa, e só para este computador.
  const permitido = /^\/(index\.html|estilo\.css|sw\.js|manifesto\.webmanifest|(nucleo|leitor|img|fontes)\/[\w.-]+|exemplos\/[\w.-]+\.papiro)$/;
  http.createServer((req, res) => {
    const caminho = req.url.split('?')[0].replace(/^\/$/, '/index.html');
    const arquivo = path.join(RAIZ, caminho);
    if (req.method !== 'GET' || !permitido.test(caminho) || !fs.existsSync(arquivo)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': tipos[path.extname(arquivo)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(arquivo).pipe(res);
  }).on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `A porta ${porta} está ocupada. Tente: papiro servir 8131` : e.message); process.exitCode = 1; })
    .listen(Number(porta), '127.0.0.1', () => console.log(`Leitor em http://localhost:${porta} (Ctrl+C para parar)`));
}

const comandos = { novo, criar, conferir, extrair, html, servir };
const [, , comando, ...resto] = process.argv;
if (!Object.hasOwn(comandos, comando || '')) {
  console.log(AJUDA);
  process.exitCode = comando && !/^(-h|--help|ajuda)$/.test(comando) ? 1 : 0;
} else {
  Promise.resolve().then(() => comandos[comando](...resto)).catch((erro) => {
    console.error(erro instanceof Papiro.ErroPapiro ? erro.message : erro);
    process.exitCode = 1;
  });
}
