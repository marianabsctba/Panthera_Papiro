'use strict';
// Junta o leitor inteiro em uma página só. Usado pelo comando "html" e pelo aplicativo do Windows.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { esc } = require('../nucleo/texto.js');

const RAIZ = path.join(__dirname, '..');
const ler = (n) => fs.readFileSync(path.join(RAIZ, n), 'utf8').replace(/\r\n/g, '\n');
const base64 = (n) => fs.readFileSync(path.join(RAIZ, n)).toString('base64');
const hash = (t) => `'sha256-${crypto.createHash('sha256').update(t).digest('base64')}'`;

module.exports = function pagina({ titulo, descricao, conteudo, aplicativo = false, comPdf = aplicativo }) {
  const fonte = 'fontes/MrDeHaviland-Regular.woff2';
  const estilo = ler('estilo.css').replace(fonte, `data:font/woff2;base64,${base64(fonte)}`);
  const programas = ['nucleo/formato.js', 'nucleo/texto.js', ...(comPdf ? ['externo/pdf.js'] : []), 'leitor/leitor.js', ...(comPdf ? ['leitor/paginas.js'] : []),
    ...(aplicativo ? ['leitor/editor.js', 'leitor/editor-pdf.js'] : []), 'leitor/inicio.js'].map(ler);
  if (programas.some((p) => /<\/script/i.test(p))) throw new Error('O código do leitor não pode conter a marca de fim de script.');
  // Só roda o código deste leitor, pelo hash. A página não consegue abrir conexão nenhuma.
  const politica = `default-src 'none'; script-src ${programas.map(hash).join(' ')}${comPdf ? " 'wasm-unsafe-eval'" : ''}; style-src ${hash(estilo)}; font-src data:; img-src blob: data:; media-src blob:; base-uri 'none'; form-action 'none'`;
  return ler('index.html')
    .replace('<html lang="pt-BR">', aplicativo ? '<html lang="pt-BR" data-aplicativo>' : '<html lang="pt-BR">')
    .replace(/(Content-Security-Policy" content=")[^"]*/, (_, a) => a + politica)
    .replace(/(name="description" content=")[^"]*/, (_, a) => a + esc(descricao))
    .replace(/<title>[^<]*/, () => `<title>${esc(titulo)}`)
    .replace(/<link rel="manifest"[^>]*>\n/, '')
    .replace('img/icone.svg', () => `data:image/svg+xml;base64,${base64('img/icone.svg')}`)
    .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${estilo}</style>`)
    .replace(/<script src[\s\S]*<\/script>/, () =>
      `<script type="application/octet-stream" id="apostila-embutida">${conteudo}</script>\n${programas.map((p) => `<script>${p}</script>`).join('\n')}`);
};
