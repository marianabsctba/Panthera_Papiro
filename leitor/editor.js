// Cria e edita apostilas no navegador. Tudo fica na memória da página até salvar.
(function (raiz) {
  'use strict';
  const { el, tamanho, criarMostrador } = raiz.PapiroLeitor;

  const MODELO = '# Primeiro capítulo\n\nEscreva aqui. Arraste um vídeo, áudio, imagem ou PDF para esta página e ele entra no ponto do cursor.\n';
  const TRECHOS = [
    ['Título', '\n## Título\n'],
    ['Negrito', '**texto**'],
    ['Lista', '\n- primeiro\n- segundo\n'],
    ['Tabela', '\n| Coluna | Coluna |\n| --- | --- |\n| a | b |\n'],
    ['Dica', '\n:::dica\nTexto da dica.\n:::\n'],
    ['Quiz', '\n:::quiz Qual é a pergunta?\n- [ ] Uma opção\n- [x] A opção certa\n- [ ] Outra opção\n> Por que essa é a certa.\n:::\n'],
  ];

  async function deApostila(apostila) {
    const m = apostila.manifesto;
    const nomesDeCapitulo = new Set(m.capitulos.map((c) => c.arquivo));
    const midias = new Map();
    for (const nome of apostila.nomes) if (!nomesDeCapitulo.has(nome) && nome !== Papiro.PDF) midias.set(nome, await apostila.midia(nome));
    return {
      meta: { id: m.id, titulo: m.titulo, autoria: m.autoria, descricao: m.descricao, idioma: m.idioma, capa: m.capa },
      capitulos: await Promise.all(m.capitulos.map(async (c) => ({ arquivo: c.arquivo, texto: await apostila.texto(c.arquivo) }))),
      midias,
      ...(m.paginas ? { paginas: { pdf: await apostila.midia(Papiro.PDF), pontos: structuredClone(m.paginas.pontos) } } : {}),
    };
  }

  const nova = () => ({
    meta: { id: crypto.randomUUID(), titulo: '', autoria: '', descricao: '', idioma: 'pt-BR' },
    capitulos: [{ arquivo: 'capitulos/01.md', texto: MODELO }],
    midias: new Map(),
  });

  function mostrarEditor(tela, projeto, { avisar, aoLer }) {
    let atual = 0;
    let sujo = false;
    let espera;
    const mostrador = criarMostrador({ tem: (n) => projeto.midias.has(n), midia: async (n) => new Blob([projeto.midias.get(n)], { type: Papiro.tipoDe(n) }) });

    const campo = (rotulo, chave, extra = {}) => el('label', {}, rotulo,
      el('input', { type: 'text', value: projeto.meta[chave] || '', ...extra, aoInput: (e) => { projeto.meta[chave] = e.target.value; sujo = true; } }));
    const texto = el('textarea', { spellcheck: 'true', 'aria-label': 'Texto do capítulo', aoInput: () => {
      projeto.capitulos[atual].texto = texto.value;
      sujo = true;
      clearTimeout(espera);
      espera = setTimeout(() => { previa(); listar(); }, 300);
    } });
    const visao = el('article', { classe: 'conteudo previa', 'aria-label': 'Prévia' });
    const lista = el('ol', { classe: 'indice' });
    const midias = el('ul', { classe: 'midias' });
    const problemas = el('ul', { classe: 'problemas' });
    const escolher = el('input', { type: 'file', multiple: true, hidden: true, aoChange: () => { receber([...escolher.files]); escolher.value = ''; } });

    const previa = () => mostrador.mostrar(visao, projeto.capitulos[atual].texto, { aoCapitulo: (n) => { const k = projeto.capitulos.findIndex((c) => c.arquivo === n); if (k >= 0) abrir(k); } });

    function listar() {
      lista.replaceChildren(...projeto.capitulos.map((c, i) => el('li', {}, el('button', { type: 'button', 'aria-current': i === atual && 'true', aoClick: () => abrir(i) }, Papiro.tituloDo(c.texto, `Capítulo ${i + 1}`)))));
      const nomes = [...projeto.midias.keys()];
      const r = PapiroTexto.revisar(projeto.capitulos, nomes, projeto.meta.capa);
      midias.replaceChildren(...nomes.map((nome) => el('li', {},
        el('button', { type: 'button', classe: 'nome', title: 'Inserir no texto', aoClick: () => inserir(marcacao(nome)) }, nome.replace('midia/', '')),
        el('span', {}, tamanho(projeto.midias.get(nome).size) + (r.sobrando.includes(nome) ? ', sem uso' : '')),
        Papiro.classeDe(nome) === 'imagem' && el('button', { type: 'button', 'aria-pressed': String(projeto.meta.capa === nome), aoClick: () => { projeto.meta.capa = projeto.meta.capa === nome ? undefined : nome; sujo = true; listar(); } }, 'Capa'),
        el('button', { type: 'button', aoClick: () => { projeto.midias.delete(nome); if (projeto.meta.capa === nome) projeto.meta.capa = undefined; sujo = true; listar(); previa(); } }, 'Tirar'))));
      problemas.replaceChildren(...r.problemas.map((p) => el('li', {}, p)));
    }

    function abrir(i) {
      atual = i;
      texto.value = projeto.capitulos[i].texto;
      listar();
      previa();
    }

    const marcacao = (nome) => (nome.endsWith('.vtt') ? '' : `\n![${nome.replace(/^midia\/|\.[^.]+$/g, '').replace(/-/g, ' ')}](${nome})\n`);

    function inserir(trecho) {
      texto.setRangeText(trecho, texto.selectionStart, texto.selectionEnd, 'end');
      texto.dispatchEvent(new Event('input'));
      texto.focus();
    }

    async function receber(arquivos) {
      let trecho = '';
      for (const f of arquivos) {
        if (/\.md$/i.test(f.name)) {
          projeto.capitulos.push({ arquivo: nomeDeCapitulo(), texto: await f.text() });
          continue;
        }
        const limpo = Papiro.nomeLimpo(f.name);
        const [, base, extensao] = /^(.*?)(\.[^.]+)?$/.exec(limpo);
        let nome = `midia/${limpo}`;
        for (let n = 2; projeto.midias.has(nome); n++) nome = `midia/${base}-${n}${extensao || ''}`;
        projeto.midias.set(nome, f);
        trecho += marcacao(nome);
      }
      sujo = true;
      trecho ? inserir(trecho) : listar();
      listar();
    }

    function nomeDeCapitulo() {
      let n = projeto.capitulos.length + 1;
      const usado = (x) => projeto.capitulos.some((c) => c.arquivo === x);
      let nome;
      do nome = `capitulos/${String(n++).padStart(2, '0')}.md`; while (usado(nome));
      return nome;
    }

    function mover(passo) {
      const para = atual + passo;
      if (para < 0 || para >= projeto.capitulos.length) return;
      const c = projeto.capitulos;
      [c[atual], c[para]] = [c[para], c[atual]];
      sujo = true;
      abrir(para);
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
        const faltas = problemas.children.length;
        avisar(faltas ? `Salvo, mas há ${faltas} ${faltas > 1 ? 'problemas' : 'problema'} para rever no texto.` : `Salvo, ${tamanho(blob.size)}.`, faltas ? 'erro' : 'bom');
      } catch (erro) { avisar(erro.message); }
    }

    const botao = (rotulo, aoClick, classe) => el('button', { type: 'button', classe, aoClick }, rotulo);
    tela.replaceChildren(el('div', { classe: 'editor' },
      el('aside', { classe: 'lateral' },
        campo('Título', 'titulo', { placeholder: 'Nome da apostila' }), campo('Autoria', 'autoria'), campo('Descrição', 'descricao'),
        el('h2', {}, 'Capítulos'), lista,
        el('div', { classe: 'grupo' },
          botao('Novo', () => { projeto.capitulos.push({ arquivo: nomeDeCapitulo(), texto: '# Novo capítulo\n\n' }); sujo = true; abrir(projeto.capitulos.length - 1); }),
          botao('Subir', () => mover(-1)), botao('Descer', () => mover(1)),
          botao('Apagar', () => {
            if (projeto.capitulos.length === 1) return avisar('A apostila precisa de pelo menos um capítulo.');
            if (!confirm('Apagar este capítulo?')) return;
            projeto.capitulos.splice(atual, 1);
            sujo = true;
            abrir(Math.max(0, atual - 1));
          })),
        el('h2', {}, 'Mídia'), midias, el('div', { classe: 'grupo' }, botao('Adicionar arquivos', () => escolher.click())), escolher, problemas),
      el('section', { classe: 'escrita' },
        el('div', { classe: 'grupo' }, TRECHOS.map(([r, t]) => botao(r, () => inserir(t)))), texto),
      visao));
    document.title = 'Editor | Panthera Papiro';
    abrir(0);

    const antesDeSair = (e) => { if (sujo) e.preventDefault(); };
    addEventListener('beforeunload', antesDeSair);
    return {
      receber,
      acoes: [['Ver como leitor', async () => { try { aoLer(await gerar(), projeto); } catch (erro) { avisar(erro.message); } }], ['Salvar .papiro', salvar, 'principal']],
      podeSair: () => !sujo || confirm('Sair sem salvar as mudanças?'),
      fechar: () => { clearTimeout(espera); mostrador.soltar(); removeEventListener('beforeunload', antesDeSair); },
    };
  }

  raiz.PapiroEditor = { mostrarEditor, deApostila, nova };
})(globalThis);
