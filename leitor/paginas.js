// Apostila em páginas: desenha o PDF e põe por cima os botões de áudio e vídeo.
(function (raiz) {
  'use strict';
  const { el, progresso } = raiz.PapiroLeitor;
  const PIXELS = 16e6;
  const limitar = (v, a, b) => Math.min(Math.max(v, a), Math.max(a, b));

  async function abrirPdf(blob) {
    try {
      return await pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false, enableXfa: false, verbosity: 0 }).promise;
    } catch (erro) {
      throw new Papiro.ErroPapiro(erro?.name === 'PasswordException' ? 'Este PDF tem senha. Salve uma cópia sem senha e tente de novo.' : 'Não deu para ler este PDF. Ele pode estar danificado.');
    }
  }

  // fonte: { pdf: Blob, pontos: [], tem(nome), midia(nome) -> Blob }
  // edicao (só no editor): { aoClicar(pagina, x, y), aoEscolher(ponto), aoMover(ponto) }
  function criarVisor(fonte, { edicao, paginaInicial = 1, aoPagina } = {}) {
    let doc = null;
    let folhas = [];
    let zoom = 0; // 0 acompanha a largura da janela
    let escala = 1;
    let atual = paginaInicial;
    let fechado = false;
    let escolhido = null;
    const urls = new Map();

    const numero = el('input', { type: 'text', inputmode: 'numeric', 'aria-label': 'Página', aoChange: () => { irPara(parseInt(numero.value, 10) || atual); } });
    const total = el('span');
    const porcento = el('span', { classe: 'porcento' });
    const botao = (texto, rotulo, aoClick) => el('button', { type: 'button', 'aria-label': rotulo, title: rotulo, aoClick }, texto);
    const barra = el('div', { classe: 'barra-pdf', role: 'toolbar', 'aria-label': 'Páginas e zoom' },
      botao('‹', 'Página anterior', () => irPara(atual - 1)), numero, total, botao('›', 'Próxima página', () => irPara(atual + 1)),
      el('span', { classe: 'espaco' }),
      botao('−', 'Diminuir', () => ampliar(escala / 1.2)), porcento, botao('+', 'Aumentar', () => ampliar(escala * 1.2)), botao('Ajustar', 'Ajustar à largura', () => ampliar(0)));
    const pilha = el('div', { classe: 'pilha' }, el('p', { classe: 'carregando' }, 'Abrindo o PDF...'));
    const somNome = el('span', { classe: 'som-nome' });
    const som = el('audio', { controls: true });
    const tocador = el('div', { classe: 'tocador', role: 'region', 'aria-label': 'Áudio', hidden: true }, somNome, som, botao('✕', 'Fechar áudio', () => pararSom()));
    const raizDoVisor = el('div', { classe: `visor${edicao ? ' editando' : ''}` }, barra, pilha, tocador);
    let pontoDoSom = null;

    async function endereco(nome) {
      if (!urls.has(nome)) urls.set(nome, URL.createObjectURL(await fonte.midia(nome)));
      return urls.get(nome);
    }

    // ---------- Som e vídeo ----------

    function marcar() {
      for (const f of folhas) for (const b of f.camada.querySelectorAll('.ponto')) {
        const tocando = b.ponto === pontoDoSom && !som.paused;
        b.classList.toggle('tocando', tocando);
        b.classList.toggle('escolhido', b.ponto === escolhido);
        b.setAttribute('aria-label', `${tocando ? 'Pausar' : 'Tocar'}: ${nomeDo(b.ponto)}`);
      }
    }
    const nomeDo = (p) => p.rotulo || p.midia.replace(/^midia\/|\.[^.]+$/g, '').replace(/-/g, ' ');
    for (const evento of ['play', 'pause', 'ended']) som.addEventListener(evento, marcar);
    som.addEventListener('error', () => { if (pontoDoSom) somNome.textContent = 'Este navegador não toca este áudio.'; });

    function pararSom() {
      som.pause();
      pontoDoSom = null;
      som.removeAttribute('src');
      som.load();
      tocador.hidden = true;
      marcar();
    }

    async function tocar(ponto) {
      if (Papiro.classeDe(ponto.midia) === 'video') return abrirVideo(ponto);
      if (ponto === pontoDoSom) return som.paused ? som.play().catch(() => {}) : som.pause();
      const url = await endereco(ponto.midia);
      if (fechado) return;
      pontoDoSom = ponto;
      somNome.textContent = nomeDo(ponto);
      tocador.hidden = false;
      som.src = url;
      som.play().catch(() => {});
    }

    async function abrirVideo(ponto) {
      const folha = folhas[ponto.pagina - 1];
      const aberto = folha.camada.querySelector('.video-aberto');
      aberto?.remove();
      if (aberto?.ponto === ponto) return;
      const url = await endereco(ponto.midia);
      const legenda = ponto.midia.replace(/\.[^.]+$/, '.vtt');
      const video = el('video', { controls: true, playsinline: true, src: url, 'aria-label': nomeDo(ponto) });
      if (fonte.tem(legenda)) video.append(el('track', { kind: 'subtitles', srclang: 'pt', label: 'Português', src: await endereco(legenda), default: true }));
      if (fechado) return;
      const caixa = el('div', { classe: 'video-aberto' }, video, botao('✕', 'Fechar vídeo', () => { video.pause(); caixa.remove(); }));
      caixa.ponto = ponto;
      const encaixar = () => {
        const l = limitar(ponto.largura || 0.6, 0.1, 0.96);
        const a = l * (folha.largura / folha.altura) * ((video.videoHeight || 9) / (video.videoWidth || 16));
        caixa.style.width = `${l * 100}%`;
        caixa.style.left = `${limitar(ponto.x - l / 2, 0.02, 0.98 - l) * 100}%`;
        caixa.style.top = `${limitar(ponto.y - a / 2, 0.01, 0.99 - a) * 100}%`;
      };
      video.addEventListener('loadedmetadata', encaixar);
      video.addEventListener('error', () => caixa.append(el('p', { classe: 'falta' }, 'Este navegador não toca este vídeo.')));
      encaixar();
      folha.camada.append(caixa);
      video.play().catch(() => {});
    }

    // ---------- Botões sobre a página ----------

    function desenharPontos(n) {
      const folha = folhas[n - 1];
      folha.camada.querySelectorAll('.ponto, .video-aberto').forEach((b) => b.remove());
      for (const ponto of fonte.pontos.filter((p) => p.pagina === n)) {
        const b = el('button', { type: 'button', classe: `ponto ${Papiro.classeDe(ponto.midia)}`, title: nomeDo(ponto) });
        b.ponto = ponto;
        posicionar(b);
        if (edicao) arrastavel(b, folha);
        else b.addEventListener('click', () => tocar(ponto));
        folha.camada.append(b);
      }
      marcar();
    }
    const posicionar = (b) => { b.style.left = `${b.ponto.x * 100}%`; b.style.top = `${b.ponto.y * 100}%`; };

    function arrastavel(b, folha) {
      const mover = (x, y) => { b.ponto.x = limitar(x, 0, 1); b.ponto.y = limitar(y, 0, 1); posicionar(b); edicao.aoMover(b.ponto); };
      b.addEventListener('pointerdown', (e) => {
        if (e.button) return;
        b.setPointerCapture(e.pointerId);
        const inicio = [e.clientX, e.clientY];
        let andou = false;
        const aoMover = (m) => {
          andou ||= Math.hypot(m.clientX - inicio[0], m.clientY - inicio[1]) > 4;
          if (andou) mover(...posicaoEm(folha, m));
        };
        b.addEventListener('pointermove', aoMover);
        b.addEventListener('lostpointercapture', () => b.removeEventListener('pointermove', aoMover), { once: true });
        edicao.aoEscolher(b.ponto);
      });
      b.addEventListener('click', () => edicao.aoEscolher(b.ponto));
      b.addEventListener('keydown', (e) => {
        const passo = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (!passo) return;
        e.preventDefault();
        mover(b.ponto.x + passo[0] * 0.005, b.ponto.y + passo[1] * 0.005);
      });
    }

    function posicaoEm(folha, evento) {
      const r = folha.camada.getBoundingClientRect();
      return [limitar((evento.clientX - r.left) / r.width, 0, 1), limitar((evento.clientY - r.top) / r.height, 0, 1)];
    }

    // ---------- Páginas ----------

    async function desenhar(folha) {
      const minha = ++folha.geracao;
      folha.tarefa?.cancel();
      const vista = folha.pagina.getViewport({ scale: escala * (96 / 72) });
      const densidade = Math.min(raiz.devicePixelRatio || 1, Math.sqrt(PIXELS / (vista.width * vista.height)));
      const quadro = el('canvas');
      quadro.width = Math.max(1, Math.floor(vista.width * densidade));
      quadro.height = Math.max(1, Math.floor(vista.height * densidade));
      folha.tarefa = folha.pagina.render({ canvasContext: quadro.getContext('2d'), viewport: vista, transform: densidade === 1 ? null : [densidade, 0, 0, densidade, 0, 0] });
      try {
        await folha.tarefa.promise;
        if (minha !== folha.geracao) return;
        folha.quadro.replaceWith(quadro);
        folha.quadro = quadro;
        folha.desenhada = escala;
        if (edicao) return;
        const texto = el('div', { classe: 'textLayer' });
        texto.style.setProperty('--scale-factor', vista.scale);
        folha.texto.replaceWith(texto);
        folha.texto = texto;
        await new pdfjsLib.TextLayer({ textContentSource: folha.pagina.streamTextContent(), container: texto, viewport: vista }).render();
        if (!folha.ligada) { folha.ligada = true; await ligar(folha); }
      } catch (erro) {
        if (erro?.name !== 'RenderingCancelledException' && minha === folha.geracao) folha.caixa.classList.add('com-erro');
      }
    }

    // Links do próprio PDF: sites abrem em outra aba, links internos vão para a página.
    async function ligar(folha) {
      const vista = folha.pagina.getViewport({ scale: 1 });
      for (const a of await folha.pagina.getAnnotations()) {
        const externo = a.subtype === 'Link' && /^(https?:\/\/|mailto:)/i.test(a.url || '') ? a.url : null;
        if (a.subtype !== 'Link' || !(externo || a.dest)) continue;
        const [x1, y1, x2, y2] = vista.convertToViewportRectangle(a.rect);
        const link = el('a', { classe: 'link-pdf', href: externo || '#', 'aria-label': externo || 'Ir para outra página', ...(externo ? { target: '_blank', rel: 'noopener noreferrer', title: externo } : {}) });
        Object.assign(link.style, { left: `${Math.min(x1, x2) / vista.width * 100}%`, top: `${Math.min(y1, y2) / vista.height * 100}%`, width: `${Math.abs(x2 - x1) / vista.width * 100}%`, height: `${Math.abs(y2 - y1) / vista.height * 100}%` });
        if (!externo) link.addEventListener('click', async (e) => {
          e.preventDefault();
          try {
            const destino = typeof a.dest === 'string' ? await doc.getDestination(a.dest) : a.dest;
            irPara((typeof destino[0] === 'number' ? destino[0] : await doc.getPageIndex(destino[0])) + 1);
          } catch { /* destino quebrado no próprio PDF */ }
        });
        folha.camada.prepend(link);
      }
    }

    const observador = new IntersectionObserver((itens) => {
      for (const item of itens) {
        const folha = folhas[item.target.dataset.pagina - 1];
        folha.visivel = item.isIntersecting;
        if (folha.visivel) { if (folha.desenhada !== escala) desenhar(folha); }
        else { // Página longe da tela devolve a memória.
          folha.geracao++;
          folha.tarefa?.cancel();
          folha.quadro.width = folha.quadro.height = 0;
          folha.texto.replaceChildren();
          folha.desenhada = 0;
        }
      }
    }, { rootMargin: '900px 0px' });

    function calcular() {
      const maior = Math.max(...folhas.map((f) => f.largura)) * (96 / 72);
      return zoom || Math.max(0.1, Math.min(pilha.clientWidth - (pilha.clientWidth < 600 ? 16 : 48), 960) / maior);
    }

    function dimensionar() {
      escala = calcular();
      porcento.textContent = `${Math.round(escala * 100)}%`;
      for (const f of folhas) {
        f.caixa.style.width = `${f.largura * escala * (96 / 72)}px`;
        f.caixa.style.height = `${f.altura * escala * (96 / 72)}px`;
        f.caixa.style.setProperty('--botao', `${limitar(f.largura * escala * 0.075, 30, 84)}px`);
      }
    }

    function ampliar(valor) {
      const f = folhas[atual - 1];
      if (!f) return;
      const antes = f.caixa.getBoundingClientRect();
      const fracao = (barra.offsetHeight - antes.top) / antes.height;
      zoom = valor && limitar(valor, 0.25, 5);
      dimensionar();
      const depois = f.caixa.getBoundingClientRect();
      scrollBy(0, depois.top + fracao * depois.height - barra.offsetHeight);
      for (const x of folhas) if (x.visivel) desenhar(x);
    }

    function irPara(n) {
      n = limitar(n, 1, folhas.length);
      if (folhas[n - 1]) scrollTo(0, folhas[n - 1].caixa.getBoundingClientRect().top + scrollY - barra.offsetHeight - 12);
      acompanhar();
      numero.value = atual;
    }

    function acompanhar() {
      const meio = innerHeight * 0.4;
      let n = folhas.findIndex((f) => f.caixa.getBoundingClientRect().bottom > meio) + 1;
      if (!n) n = folhas.length;
      if (document.activeElement !== numero || n !== atual) numero.value = n;
      if (n !== atual) { atual = n; aoPagina?.(n); }
    }

    let larguraDaJanela = 0;
    const aoRedimensionar = () => { if (!zoom && folhas.length && pilha.clientWidth !== larguraDaJanela) { larguraDaJanela = pilha.clientWidth; ampliar(0); } };
    const aoTeclar = (e) => {
      if (/^(INPUT|TEXTAREA|SELECT|AUDIO|VIDEO)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'PageDown' || (!edicao && e.key === 'ArrowRight')) { e.preventDefault(); irPara(atual + 1); }
      if (e.key === 'PageUp' || (!edicao && e.key === 'ArrowLeft')) { e.preventDefault(); irPara(atual - 1); }
    };

    const pronto = (async () => {
      doc = await abrirPdf(fonte.pdf);
      const paginas = [];
      for (let i = 1; i <= doc.numPages; i++) { paginas.push(await doc.getPage(i)); if (fechado) return; }
      folhas = paginas.map((pagina, i) => {
        const vista = pagina.getViewport({ scale: 1 });
        const f = { pagina, largura: vista.width, altura: vista.height, geracao: 0, desenhada: 0, visivel: false, quadro: el('canvas'), texto: el('div', { classe: 'textLayer' }), camada: el('div', { classe: 'camada' }) };
        f.caixa = el('section', { classe: 'folha', 'data-pagina': i + 1, 'aria-label': `Página ${i + 1}` }, f.quadro, f.texto, f.camada);
        if (edicao) f.camada.addEventListener('click', (e) => { if (e.target === f.camada) edicao.aoClicar(i + 1, ...posicaoEm(f, e)); });
        return f;
      });
      pilha.replaceChildren(...folhas.map((f) => f.caixa));
      total.textContent = `de ${folhas.length}`;
      larguraDaJanela = pilha.clientWidth;
      dimensionar();
      folhas.forEach((f, i) => { desenharPontos(i + 1); observador.observe(f.caixa); });
      addEventListener('scroll', acompanhar, { passive: true });
      addEventListener('resize', aoRedimensionar);
      addEventListener('keydown', aoTeclar);
      irPara(paginaInicial);
    })();

    return {
      raiz: raizDoVisor,
      pronto,
      tocar,
      irPara,
      pararSom,
      paginas: () => folhas.length,
      redesenhar: (n) => { if (folhas[n - 1]) desenharPontos(n); },
      escolher(ponto) { escolhido = ponto; marcar(); },
      soltou(evento) {
        const folha = folhas.find((f) => f.caixa.contains(evento.target));
        return folha ? [folhas.indexOf(folha) + 1, ...posicaoEm(folha, evento)] : null;
      },
      fechar() {
        fechado = true;
        observador.disconnect();
        removeEventListener('scroll', acompanhar);
        removeEventListener('resize', aoRedimensionar);
        removeEventListener('keydown', aoTeclar);
        som.pause();
        urls.forEach((u) => URL.revokeObjectURL(u));
        doc?.destroy();
      },
    };
  }

  function mostrarPaginas(tela, apostila) {
    const { manifesto } = apostila;
    const guardado = progresso.ler(manifesto.id);
    let visor;
    let fechado = false;
    document.title = `${manifesto.titulo} | Panthera Papiro`;
    const falha = (erro) => { if (!fechado) tela.replaceChildren(el('p', { classe: 'falta carregando', role: 'alert' }, erro.message)); };
    apostila.midia(Papiro.PDF).then((pdf) => {
      if (fechado) return;
      visor = criarVisor({ pdf, pontos: manifesto.paginas.pontos, tem: apostila.tem, midia: apostila.midia },
        { paginaInicial: Number.isInteger(guardado.pagina) ? guardado.pagina : 1, aoPagina: (pagina) => progresso.gravar(manifesto.id, { pagina }) });
      tela.replaceChildren(visor.raiz);
      return visor.pronto;
    }).catch(falha);
    return () => { fechado = true; visor?.fechar(); };
  }

  raiz.PapiroPaginas = { criarVisor, mostrarPaginas };
})(globalThis);
