// Mostra uma apostila aberta: sumário, capítulos, mídia, marcas de tempo, quiz e progresso.
(function (raiz) {
  'use strict';

  // Cria elementos sem innerHTML. O único HTML inserido no app é o que sai de PapiroTexto, já escapado.
  function el(nome, atributos = {}, ...filhos) {
    const e = document.createElement(nome);
    for (const [k, v] of Object.entries(atributos)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('ao')) e.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'classe') e.className = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    e.append(...filhos.flat().filter((f) => f !== null && f !== undefined && f !== false));
    return e;
  }

  const tamanho = (b) => {
    const unidades = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    while (b >= 1024 && i < 3) { b /= 1024; i++; }
    return `${b.toLocaleString('pt-BR', { maximumFractionDigits: i ? 1 : 0 })} ${unidades[i]}`;
  };

  const NOME_DA_CLASSE = { video: 'Vídeo', audio: 'Áudio', imagem: 'Imagem', anexo: 'Anexo' };

  // fonte: { tem(nome), midia(nome) -> Blob }. Serve para a apostila aberta e para a prévia do editor.
  function criarMostrador(fonte) {
    let urls = [];
    let geracao = 0;
    const url = (blob) => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
    const soltar = () => { geracao++; urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; };

    async function preencher(alvo, minha) {
      const nome = alvo.dataset.midia;
      const legenda = alvo.dataset.legenda;
      const classe = Papiro.classeDe(nome);
      if (!fonte.tem(nome)) {
        alvo.classList.add('falta');
        alvo.textContent = `Mídia ausente: ${nome}`;
        return;
      }
      try {
        const blob = await fonte.midia(nome);
        const nomeLegenda = nome.replace(/\.[^.]+$/, '.vtt');
        const vtt = (classe === 'video' || classe === 'audio') && fonte.tem(nomeLegenda) ? await fonte.midia(nomeLegenda) : null;
        if (minha !== geracao) return;
        alvo.classList.add(classe);
        if (classe === 'imagem') alvo.append(el('img', { src: url(blob), alt: legenda }));
        else if (classe === 'anexo') {
          // Anexo só é baixado, nunca aberto dentro do leitor.
          alvo.append(el('a', { classe: 'cartao-anexo', href: url(new Blob([blob], { type: 'application/octet-stream' })), download: nome.split('/').pop() },
            el('strong', {}, legenda || nome.split('/').pop()), el('span', {}, `Baixar, ${tamanho(blob.size)}`)));
          return;
        } else {
          const tocador = el(classe, { controls: true, preload: 'metadata', src: url(blob), 'aria-label': legenda || NOME_DA_CLASSE[classe], playsinline: classe === 'video' });
          tocador.addEventListener('error', () => alvo.append(el('p', { classe: 'falta' }, 'Este navegador não toca este tipo de arquivo.')));
          alvo.append(tocador);
          if (vtt) {
            tocador.append(el('track', { kind: 'subtitles', srclang: 'pt', label: 'Português', src: url(vtt), default: classe === 'video' }));
            if (classe === 'audio') legendaDoAudio(alvo, tocador);
          }
        }
        if (legenda && alvo.tagName === 'FIGURE') alvo.append(el('figcaption', {}, legenda));
      } catch (erro) {
        if (minha !== geracao) return;
        alvo.classList.add('falta');
        alvo.textContent = `${nome}: ${erro.message}`;
      }
    }

    // <audio> não desenha legenda, então o texto da fala aparece embaixo do tocador.
    function legendaDoAudio(alvo, tocador) {
      const linha = el('p', { classe: 'fala', 'aria-live': 'off' });
      alvo.append(linha);
      const trilha = tocador.textTracks[0];
      trilha.mode = 'hidden';
      trilha.addEventListener('cuechange', () => { linha.textContent = [...(trilha.activeCues || [])].map((c) => c.text).join(' '); });
    }

    function mostrar(destino, texto, { aoCapitulo } = {}) {
      soltar();
      const minha = geracao;
      destino.innerHTML = PapiroTexto.renderizar(texto).html;
      const prontas = [...destino.querySelectorAll('[data-midia]')].map((a) => preencher(a, minha));
      destino.onclick = (evento) => {
        const opcao = evento.target.closest('.quiz-opcoes button');
        if (opcao) return responder(opcao);
        const link = evento.target.closest('a[data-capitulo], a[data-salto]');
        if (!link) return;
        evento.preventDefault();
        if (link.dataset.capitulo) aoCapitulo?.(link.dataset.capitulo);
        else saltar(destino, link.dataset.salto, link.dataset.tempo);
      };
      return Promise.all(prontas);
    }

    async function saltar(destino, nome, tempo) {
      const figura = [...destino.querySelectorAll('[data-midia]')].find((f) => f.dataset.midia === nome);
      const tocador = figura?.querySelector('video, audio');
      if (figura) figura.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      if (tocador) {
        if (tempo !== undefined) tocador.currentTime = Number(tempo);
        tocador.play().catch(() => {});
      } else if (!figura && fonte.tem(nome)) {
        const blob = await fonte.midia(nome);
        el('a', { href: url(new Blob([blob], { type: 'application/octet-stream' })), download: nome.split('/').pop() }).click();
      }
    }

    function responder(opcao) {
      const quiz = opcao.closest('.quiz');
      if (quiz.dataset.feito) return;
      quiz.dataset.feito = '1';
      const acertou = opcao.dataset.certa === '1';
      for (const b of quiz.querySelectorAll('button')) {
        b.disabled = true;
        if (b.dataset.certa === '1') b.classList.add('certa');
      }
      if (!acertou) opcao.classList.add('errada');
      const resposta = quiz.querySelector('.quiz-resposta');
      resposta.querySelector('strong').textContent = acertou ? 'Certo.' : 'Não é essa.';
      resposta.hidden = false;
    }

    return { mostrar, soltar, url };
  }

  // Um tocador por vez.
  document.addEventListener('play', (evento) => {
    for (const m of document.querySelectorAll('video, audio')) if (m !== evento.target) m.pause();
  }, true);

  const progresso = {
    ler(id) { try { return JSON.parse(localStorage.getItem(`papiro:${id}`)) || {}; } catch { return {}; } },
    gravar(id, dados) { try { localStorage.setItem(`papiro:${id}`, JSON.stringify(dados)); } catch { /* sem armazenamento, só não lembra */ } },
  };

  function mostrarApostila(tela, apostila) {
    const { manifesto } = apostila;
    if (manifesto.paginas) return raiz.PapiroPaginas.mostrarPaginas(tela, apostila);
    const total = manifesto.capitulos.length;
    const mostrador = criarMostrador(apostila);
    const capa = criarMostrador(apostila);
    const guardado = progresso.ler(manifesto.id);
    const lidos = new Set((Array.isArray(guardado.lidos) ? guardado.lidos : []).filter((n) => manifesto.capitulos.some((c) => c.arquivo === n)));
    let atual = Math.max(0, manifesto.capitulos.findIndex((c) => c.arquivo === guardado.atual));

    const barra = el('progress', { max: total, value: 0, 'aria-label': 'Capítulos lidos' });
    const contagem = el('span');
    const selo = el('p', { classe: 'selo' }, 'Conferindo os arquivos...');
    const indice = el('ol', { classe: 'indice' }, manifesto.capitulos.map((c, i) =>
      el('li', {}, el('button', { type: 'button', aoClick: () => ir(i) }, c.titulo))));
    const conteudo = el('article', { classe: 'conteudo', lang: manifesto.idioma, tabindex: '-1' });
    const pe = el('nav', { classe: 'pe', 'aria-label': 'Capítulos' });
    const imagemDaCapa = manifesto.capa ? el('img', { classe: 'capa', alt: '' }) : null;
    if (imagemDaCapa) apostila.midia(manifesto.capa).then((b) => { imagemDaCapa.src = capa.url(b); }, () => imagemDaCapa.remove());
    const sumario = el('details', { classe: 'sumario', open: matchMedia('(min-width: 861px)').matches },
      el('summary', {}, 'Sumário'), imagemDaCapa, el('h2', {}, manifesto.titulo),
      manifesto.autoria && el('p', { classe: 'autoria' }, manifesto.autoria),
      el('div', { classe: 'andamento' }, barra, contagem), indice, selo);

    function gravar() {
      progresso.gravar(manifesto.id, { atual: manifesto.capitulos[atual].arquivo, lidos: [...lidos] });
      barra.value = lidos.size;
      contagem.textContent = `${lidos.size} de ${total}`;
      [...indice.children].forEach((li, i) => {
        li.classList.toggle('lido', lidos.has(manifesto.capitulos[i].arquivo));
        i === atual ? li.firstChild.setAttribute('aria-current', 'true') : li.firstChild.removeAttribute('aria-current');
      });
    }

    async function ir(i, rolar = true) {
      atual = i;
      const c = manifesto.capitulos[i];
      let texto;
      try { texto = await apostila.texto(c.arquivo); } catch (erro) { texto = `# ${c.titulo}\n\nNão deu para abrir este capítulo: ${erro.message}`; }
      if (atual !== i) return;
      mostrador.mostrar(conteudo, texto, { aoCapitulo: (nome) => { const k = manifesto.capitulos.findIndex((x) => x.arquivo === nome); if (k >= 0) ir(k); } });
      const ultimo = i === total - 1;
      pe.replaceChildren(
        i > 0 ? el('button', { type: 'button', aoClick: () => ir(i - 1) }, 'Anterior') : el('span'),
        el('button', { type: 'button', classe: 'principal', aoClick: () => {
          lidos.add(c.arquivo);
          ultimo ? gravar() : ir(i + 1);
          if (ultimo) pe.lastChild.textContent = 'Lido';
        } }, ultimo ? (lidos.has(c.arquivo) ? 'Lido' : 'Marcar como lido') : 'Lido, próximo'));
      gravar();
      if (rolar) {
        if (matchMedia('(max-width: 860px)').matches) sumario.open = false;
        conteudo.focus({ preventScroll: true });
        scrollTo(0, 0);
      }
    }

    tela.replaceChildren(el('div', { classe: 'leitura' }, sumario, el('div', { classe: 'coluna' }, conteudo, pe)));
    document.title = `${manifesto.titulo} | Panthera Papiro`;
    ir(atual, false);

    // Arquivo muito grande fica para o comando "conferir", que lê do disco aos poucos.
    const LIMITE = 64 * 1024 * 1024;
    const pequenos = apostila.nomes.filter((n) => manifesto.arquivos[n].bytes <= LIMITE);
    const grandes = apostila.nomes.length - pequenos.length;
    if (raiz.crypto?.subtle) {
      apostila.conferir(pequenos).then((ruins) => {
        selo.classList.add(ruins.length ? 'ruim' : 'bom');
        selo.textContent = ruins.length ? `Arquivos danificados: ${ruins.join(', ')}`
          : `${pequenos.length} arquivos íntegros${grandes ? `, ${grandes} grandes demais para conferir aqui` : ''}`;
      });
    } else selo.remove();

    return () => { mostrador.soltar(); capa.soltar(); };
  }

  raiz.PapiroLeitor = { el, tamanho, progresso, criarMostrador, mostrarApostila };
})(globalThis);
