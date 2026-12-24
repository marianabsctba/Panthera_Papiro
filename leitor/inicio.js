// Liga as telas: início, leitura e edição.
(function () {
  'use strict';
  const { el, mostrarApostila } = PapiroLeitor;
  const tela = document.getElementById('tela');
  const acoes = document.getElementById('acoes');
  const aviso = document.getElementById('aviso');
  const entrada = document.getElementById('arquivo');
  const embutida = document.getElementById('apostila-embutida')?.textContent.trim();
  // Na página única só existe aquela apostila. No aplicativo dá para abrir outras.
  const fixa = embutida && !('aplicativo' in document.documentElement.dataset);
  const temEditor = 'PapiroEditor' in globalThis;
  const EXEMPLO = 'exemplos/como-o-computador-ouve-e-ve.papiro';

  let fechar = () => {};
  let editor = null;
  let relogio;

  function avisar(mensagem, tipo = 'erro') {
    clearTimeout(relogio);
    aviso.textContent = mensagem;
    aviso.className = tipo;
    aviso.hidden = false;
    relogio = setTimeout(() => { aviso.hidden = true; }, 8000);
  }

  const botoes = (lista) => acoes.replaceChildren(...lista.map(([rotulo, aoClick, classe]) => el('button', { type: 'button', aoClick, classe }, rotulo)));
  const trocar = () => { fechar(); fechar = () => {}; editor = null; aviso.hidden = true; scrollTo(0, 0); };

  async function ler(blob, projeto) {
    try {
      const apostila = await Papiro.abrir(blob);
      trocar();
      fechar = mostrarApostila(tela, apostila);
      botoes([
        temEditor && !projeto && ['Editar', async () => editar(await PapiroEditor.deApostila(apostila))],
        projeto && ['Voltar ao editor', () => editar(projeto)],
        !projeto && apostila.manifesto.paginas && ['Baixar PDF sem som', async () => baixar(await apostila.midia(Papiro.PDF), apostila.manifesto.titulo, 'pdf')],
        !projeto && ['Baixar .papiro', () => baixar(blob, apostila.manifesto.titulo)],
        !fixa && !projeto && ['Abrir outra', () => entrada.click()],
      ].filter(Boolean));
    } catch (erro) {
      avisar(erro instanceof Papiro.ErroPapiro ? erro.message : `Não deu para abrir: ${erro.message}`);
    }
  }

  function baixar(blob, titulo, extensao = 'papiro') {
    const link = el('a', { href: URL.createObjectURL(blob), download: `${Papiro.nomeLimpo(titulo.replace(/\./g, ' '))}.${extensao}` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  function editar(projeto) {
    trocar();
    editor = (projeto.paginas ? PapiroEditorPdf : PapiroEditor).mostrarEditor(tela, projeto, { avisar, aoLer: ler });
    fechar = editor.fechar;
    botoes(editor.acoes);
  }

  const ehPdf = (a) => /\.pdf$/i.test(a.name);
  const abrirArquivo = (a) => (ehPdf(a) && temEditor ? editar(PapiroEditorPdf.dePdf(a)) : ler(a));

  function inicio() {
    trocar();
    botoes([]);
    document.title = 'Panthera Papiro';
    const web = location.protocol.startsWith('http');
    tela.replaceChildren(el('div', { classe: 'inicio' },
      el('h1', {}, 'A apostila que ', el('em', {}, 'toca'), '.'),
      el('p', { classe: 'chamada' }, 'Pegue um PDF seu e ponha áudio e vídeo nas páginas. Tudo vira um arquivo só, funciona sem internet e nada sai do seu computador.'),
      el('button', { type: 'button', classe: 'soltar', aoClick: () => entrada.click() }, el('strong', {}, 'Abrir PDF ou .papiro'), el('span', {}, 'PDF: ponha som e vídeo. Papiro: leia e ouça. Clique ou arraste para cá.')),
      el('div', { classe: 'grupo' },
        el('button', { type: 'button', aoClick: () => editar(PapiroEditor.nova()) }, 'Escrever do zero'),
        web && el('button', { type: 'button', aoClick: async () => {
          try {
            const r = await fetch(EXEMPLO);
            if (!r.ok) throw new Error(`erro ${r.status}`);
            ler(await r.blob());
          } catch (erro) { avisar(`Não deu para buscar o exemplo: ${erro.message}`); }
        } }, 'Ver um exemplo'))));
  }

  document.getElementById('ir-inicio').addEventListener('click', () => { if (!fixa && (!editor || editor.podeSair())) inicio(); });
  entrada.addEventListener('change', () => { if (entrada.files[0]) abrirArquivo(entrada.files[0]); entrada.value = ''; });

  addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('arrastando'); });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('arrastando'); });
  addEventListener('drop', (e) => {
    e.preventDefault();
    document.body.classList.remove('arrastando');
    const arquivos = [...e.dataTransfer.files];
    if (!arquivos.length) return;
    const pronta = arquivos.find((a) => /\.papiro$/i.test(a.name));
    const pdf = !editor && temEditor && arquivos.find(ehPdf);
    if (pdf) abrirArquivo(pdf);
    else if (pronta) { if (!editor || editor.podeSair()) ler(pronta); }
    else if (editor) editor.receber(arquivos, e);
    else avisar('Solte um PDF ou um arquivo .papiro.');
  });

  if (embutida) {
    // Apostila exportada como HTML: o .papiro inteiro está em base64 dentro da própria página.
    const cru = atob(embutida);
    const bytes = new Uint8Array(cru.length);
    for (let i = 0; i < cru.length; i++) bytes[i] = cru.charCodeAt(i);
    ler(new Blob([bytes], { type: Papiro.MIME }));
    return;
  }
  inicio();
  // Instalado como aplicativo, o Chrome e o Edge abrem .papiro com dois cliques.
  if ('launchQueue' in globalThis) launchQueue.setConsumer(async ({ files }) => { if (files?.[0]) ler(await files[0].getFile()); });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
