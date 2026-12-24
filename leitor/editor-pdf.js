// Põe áudio e vídeo nas páginas de um PDF: clique na página, escolha o arquivo, arraste o botão.
(function (raiz) {
  'use strict';
  const { el, tamanho } = raiz.PapiroLeitor;

  const dePdf = (arquivo) => ({
    meta: { id: crypto.randomUUID(), titulo: arquivo.name.replace(/\.pdf$/i, ''), autoria: '', descricao: '', idioma: 'pt-BR' },
    capitulos: [], midias: new Map(), paginas: { pdf: arquivo, pontos: [] },
  });

  function toca(blob, classe) {
    return new Promise((resolver) => {
      const teste = document.createElement(classe);
      const url = URL.createObjectURL(blob);
      const fim = (ok) => { clearTimeout(relogio); teste.removeAttribute('src'); URL.revokeObjectURL(url); resolver(ok); };
      const relogio = setTimeout(() => fim(true), 5000);
      teste.preload = 'metadata';
      teste.onloadedmetadata = () => fim(true);
      teste.onerror = () => fim(false);
      teste.src = url;
    });
  }

  function mostrarEditor(tela, projeto, { avisar, aoLer }) {
    const { midias, paginas } = projeto;
    let sujo = false;
    let destino = null; // onde entra o próximo arquivo: { pagina, x, y } ou { ponto } para trocar
    let escolhido = null;
    const mudou = () => { sujo = true; };

    const visor = PapiroPaginas.criarVisor({ pdf: paginas.pdf, pontos: paginas.pontos, tem: (n) => midias.has(n), midia: async (n) => new Blob([midias.get(n)], { type: Papiro.tipoDe(n) }) }, {
      edicao: {
        aoClicar(pagina, x, y) { destino = { pagina, x, y }; seletor.click(); },
        aoEscolher(ponto) { if (ponto !== escolhido) escolher(ponto); },
        aoMover: mudou,
      },
    });
    const seletor = el('input', { type: 'file', accept: 'audio/*,video/*', hidden: true, aoChange: () => { const f = seletor.files[0]; seletor.value = ''; if (f) incluir(f, destino); } });

    const campo = (rotulo, chave) => el('label', {}, rotulo, el('input', { type: 'text', value: projeto.meta[chave] || '', aoInput: (e) => { projeto.meta[chave] = e.target.value; mudou(); } }));
    const lista = el('ol', { classe: 'indice' });
    const painel = el('div', { classe: 'painel-ponto' });
    const nomeDo = (p) => p.rotulo || p.midia.replace('midia/', '');

    function listar() {
      const ordem = [...paginas.pontos].sort((a, b) => a.pagina - b.pagina || a.y - b.y);
      lista.replaceChildren(...ordem.map((p) => el('li', {}, el('button', { type: 'button', 'aria-current': p === escolhido && 'true', aoClick: () => { visor.irPara(p.pagina); escolher(p); } }, `Página ${p.pagina}: ${nomeDo(p)}`))));
    }

    function escolher(ponto) {
      escolhido = ponto;
      visor.escolher(ponto);
      listar();
      if (!ponto) return painel.replaceChildren(el('p', { classe: 'dica-editor' }, 'Clique em qualquer lugar da página para pôr um áudio ou vídeo ali. Também dá para arrastar o arquivo até o ponto.'));
      const video = Papiro.classeDe(ponto.midia) === 'video';
      painel.replaceChildren(
        el('h2', {}, video ? 'Vídeo escolhido' : 'Áudio escolhido'),
        el('label', {}, 'Nome que aparece', el('input', { type: 'text', value: ponto.rotulo, maxlength: 200, aoInput: (e) => { ponto.rotulo = e.target.value; mudou(); listar(); } })),
        video ? el('label', {}, 'Tamanho do vídeo na página', el('input', { type: 'range', min: 20, max: 96, value: Math.round(ponto.largura * 100), aoInput: (e) => { ponto.largura = e.target.value / 100; mudou(); } })) : '',
        el('p', { classe: 'dica-editor' }, `${ponto.midia.replace('midia/', '')}, ${tamanho(midias.get(ponto.midia).size)}. Arraste o botão na página para mudar de lugar.`),
        el('div', { classe: 'grupo' },
          el('button', { type: 'button', aoClick: () => visor.tocar(ponto) }, video ? 'Ver' : 'Ouvir'),
          el('button', { type: 'button', aoClick: () => { destino = { ponto }; seletor.click(); } }, 'Trocar arquivo'),
          el('button', { type: 'button', aoClick: () => remover(ponto) }, 'Remover')));
    }

    function soltarMidia(nome) { if (!paginas.pontos.some((p) => p.midia === nome)) midias.delete(nome); }

    function remover(ponto) {
      paginas.pontos.splice(paginas.pontos.indexOf(ponto), 1);
      soltarMidia(ponto.midia);
      visor.pararSom();
      visor.redesenhar(ponto.pagina);
      mudou();
      escolher(null);
    }

    async function incluir(arquivo, onde) {
      const classe = Papiro.classeDe(arquivo.name);
      if (classe !== 'audio' && classe !== 'video') return avisar('Aqui entram só áudio e vídeo, como MP3, M4A, WAV, MP4 e WebM.');
      if (!await toca(new Blob([arquivo], { type: Papiro.tipoDe(arquivo.name) }), classe)) return avisar(`${arquivo.name} não toca no navegador. Converta para ${classe === 'audio' ? 'MP3' : 'MP4 (H.264)'} e tente de novo.`);
      const limpo = Papiro.nomeLimpo(arquivo.name);
      const [, base, extensao] = /^(.*?)(\.[^.]+)?$/.exec(limpo);
      let nome = `midia/${limpo}`;
      for (let n = 2; midias.has(nome); n++) nome = `midia/${base}-${n}${extensao || ''}`;
      midias.set(nome, arquivo);
      const rotulo = arquivo.name.replace(/\.[^.]+$/, '');
      let ponto = onde.ponto;
      if (ponto) {
        const antiga = ponto.midia;
        visor.pararSom();
        Object.assign(ponto, { midia: nome, rotulo });
        soltarMidia(antiga);
      } else {
        ponto = { pagina: onde.pagina, x: onde.x, y: onde.y, midia: nome, rotulo };
        paginas.pontos.push(ponto);
      }
      if (classe === 'video') ponto.largura ??= 0.6;
      else delete ponto.largura;
      visor.redesenhar(ponto.pagina);
      mudou();
      escolher(ponto);
    }

    async function gerar() {
      const blob = await Papiro.montar(projeto);
      await Papiro.abrir(blob);
      return blob;
    }

    async function salvar() {
      try {
        const blob = await gerar();
        const link = el('a', { href: URL.createObjectURL(blob), download: `${Papiro.nomeLimpo(projeto.meta.titulo.replace(/\./g, ' '))}.papiro` });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        sujo = false;
        avisar(`Salvo, ${tamanho(blob.size)}.`, 'bom');
      } catch (erro) { avisar(erro.message); }
    }

    tela.replaceChildren(el('div', { classe: 'editor-pdf' },
      el('aside', { classe: 'lateral' }, campo('Título', 'titulo'), campo('Autoria', 'autoria'), painel, el('h2', {}, 'Áudios e vídeos'), lista, seletor), visor.raiz));
    document.title = 'Editor | Panthera Papiro';
    escolher(null);
    visor.pronto.catch((erro) => { sujo = false; tela.replaceChildren(el('p', { classe: 'falta carregando', role: 'alert' }, erro.message)); });

    const antesDeSair = (e) => { if (sujo) e.preventDefault(); };
    addEventListener('beforeunload', antesDeSair);
    return {
      async receber(arquivos, evento) {
        const onde = visor.soltou(evento);
        if (!onde) return avisar('Solte o arquivo em cima da página, no ponto onde quer o botão.');
        const [pagina, x, y] = onde;
        for (const [i, arquivo] of arquivos.entries()) await incluir(arquivo, { pagina, x, y: Math.min(1, y + i * 0.07) });
      },
      acoes: [['Ver como leitor', async () => { try { aoLer(await gerar(), projeto); } catch (erro) { avisar(erro.message); } }], ['Salvar .papiro', salvar, 'principal']],
      podeSair: () => !sujo || confirm('Sair sem salvar as mudanças?'),
      fechar: () => { visor.fechar(); removeEventListener('beforeunload', antesDeSair); },
    };
  }

  raiz.PapiroEditorPdf = { mostrarEditor, dePdf };
})(globalThis);
