// Formato .papiro: um ZIP com manifesto, capítulos em Markdown e mídia guardada sem recompressão.
// O mesmo arquivo roda no navegador e no Node (22 ou mais novo), sem dependências.
(function (raiz) {
  'use strict';

  const MIME = 'application/vnd.panthera.papiro+zip';
  // Versão 1: capítulos em Markdown. Versão 2: páginas de um PDF com pontos de áudio e vídeo.
  const VERSAO = 2;
  const PDF = 'documento.pdf';
  const MANIFESTO = 'papiro.json';
  const LIMITES = {
    entradas: 5000,
    pontos: 2000,
    texto: 8 * 1024 * 1024,
    inflado: 512 * 1024 * 1024,
    total: 0xfffffffe,
  };

  const TIPOS = {
    md: 'text/markdown', vtt: 'text/vtt', txt: 'text/plain', csv: 'text/csv', json: 'application/json',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml',
    mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac', weba: 'audio/webm',
    pdf: 'application/pdf', zip: 'application/zip',
  };

  class ErroPapiro extends Error {}
  const falhar = (mensagem) => { throw new ErroPapiro(mensagem); };

  function tipoDe(nome) {
    const extensao = /\.([a-z0-9]+)$/i.exec(nome);
    return (extensao && TIPOS[extensao[1].toLowerCase()]) || 'application/octet-stream';
  }

  function classeDe(nome) {
    const classe = tipoDe(nome).split('/')[0];
    return ['image', 'video', 'audio'].includes(classe) ? { image: 'imagem', video: 'video', audio: 'audio' }[classe] : 'anexo';
  }

  // Um nome só é aceito se puder virar arquivo em qualquer sistema sem sair da pasta de destino.
  function nomeSeguro(nome) {
    if (typeof nome !== 'string' || !nome || nome.length > 240) return false;
    return nome.split('/').every((parte) =>
      parte && !/^\.+$/.test(parte) && !/[. ]$/.test(parte)
      && !/[\\:*?"<>|\u0000-\u001f\u007f]/.test(parte)
      && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(parte));
  }

  function nomeLimpo(nome) {
    const ponto = nome.lastIndexOf('.');
    const limpar = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const base = limpar(ponto > 0 ? nome.slice(0, ponto) : nome).slice(0, 80) || 'arquivo';
    const extensao = ponto > 0 ? limpar(nome.slice(ponto + 1)) : '';
    const inteiro = extensao ? `${base}.${extensao}` : base;
    return nomeSeguro(inteiro) ? inteiro : `a-${inteiro}`;
  }

  // ---------- CRC-32 e SHA-256 ----------

  const TABELA = new Uint32Array(256).map((_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n;
  });

  async function crc32(blob) {
    let c = 0xffffffff;
    const leitor = blob.stream().getReader();
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) return (c ^ 0xffffffff) >>> 0;
      for (let i = 0; i < value.length; i++) c = TABELA[(c ^ value[i]) & 255] ^ (c >>> 8);
    }
  }

  async function sha256(blob) {
    const resumo = await raiz.crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return [...new Uint8Array(resumo)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // ---------- ZIP ----------

  async function comprimir(blob) {
    return new Response(blob.stream().pipeThrough(new CompressionStream('deflate-raw'))).blob();
  }

  async function inflar(blob, esperado) {
    const leitor = blob.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const partes = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        total += value.length;
        if (total > esperado) falhar('O arquivo descompacta em mais bytes do que declara.');
        partes.push(value);
      }
    } catch (erro) {
      leitor.cancel().catch(() => {});
      if (erro instanceof ErroPapiro) throw erro;
      falhar('Trecho compactado corrompido.');
    }
    if (total !== esperado) falhar('O arquivo descompacta em menos bytes do que declara.');
    return new Blob(partes);
  }

  function registro(assinatura, tamanho, campos) {
    const v = new DataView(new ArrayBuffer(tamanho));
    v.setUint32(0, assinatura, true);
    for (const [posicao, bytes, valor] of campos) bytes === 4 ? v.setUint32(posicao, valor, true) : v.setUint16(posicao, valor, true);
    return v.buffer;
  }

  // Data fixa: a mesma pasta gera sempre o mesmo arquivo, byte a byte.
  const DATA_FIXA = 0x21;
  const UTF8 = 0x0800;

  async function escreverZip(entradas) {
    const corpo = [];
    const indice = [];
    let posicao = 0;
    let tamanhoIndice = 0;
    for (const { nome, blob, compactar } of entradas) {
      const bytesNome = new TextEncoder().encode(nome);
      const crc = await crc32(blob);
      let dados = blob;
      let metodo = 0;
      if (compactar && blob.size) {
        const menor = await comprimir(blob);
        if (menor.size < blob.size) { dados = menor; metodo = 8; }
      }
      const comuns = (d) => [[d, 2, 20], [d + 2, 2, UTF8], [d + 4, 2, metodo], [d + 6, 2, 0], [d + 8, 2, DATA_FIXA],
        [d + 10, 4, crc], [d + 14, 4, dados.size], [d + 18, 4, blob.size], [d + 22, 2, bytesNome.length]];
      if (posicao + dados.size > LIMITES.total) falhar('A apostila passa de 4 GB, o limite do formato.');
      corpo.push(registro(0x04034b50, 30, comuns(4)), bytesNome, dados);
      indice.push(registro(0x02014b50, 46, [[4, 2, 20], ...comuns(6), [42, 4, posicao]]), bytesNome);
      posicao += 30 + bytesNome.length + dados.size;
      tamanhoIndice += 46 + bytesNome.length;
    }
    if (entradas.length > LIMITES.entradas) falhar(`A apostila passa de ${LIMITES.entradas} arquivos.`);
    if (posicao + tamanhoIndice > LIMITES.total) falhar('A apostila passa de 4 GB, o limite do formato.');
    const fim = registro(0x06054b50, 22, [[8, 2, entradas.length], [10, 2, entradas.length], [12, 4, tamanhoIndice], [16, 4, posicao]]);
    return new Blob([...corpo, ...indice, fim], { type: MIME });
  }

  const verBytes = async (blob, de, ate) => new DataView(await blob.slice(de, ate).arrayBuffer());

  async function lerZip(blob) {
    const inicioCauda = Math.max(0, blob.size - 65557);
    const cauda = await verBytes(blob, inicioCauda, blob.size);
    let fim = cauda.byteLength - 22;
    while (fim >= 0 && !(cauda.getUint32(fim, true) === 0x06054b50 && cauda.getUint16(fim + 20, true) === cauda.byteLength - fim - 22)) fim--;
    if (fim < 0) falhar('Isto não é um arquivo .papiro, ou ele chegou cortado.');
    const quantidade = cauda.getUint16(fim + 10, true);
    const tamanho = cauda.getUint32(fim + 12, true);
    const inicio = cauda.getUint32(fim + 16, true);
    if (quantidade > LIMITES.entradas) falhar('Arquivos demais dentro da apostila.');
    if (inicio + tamanho > inicioCauda + fim) falhar('Índice do arquivo corrompido.');

    const v = await verBytes(blob, inicio, inicio + tamanho);
    const entradas = new Map();
    const vistos = new Set();
    let p = 0;
    let soma = 0;
    for (let i = 0; i < quantidade; i++) {
      if (p + 46 > v.byteLength || v.getUint32(p, true) !== 0x02014b50) falhar('Índice do arquivo corrompido.');
      const bandeiras = v.getUint16(p + 8, true);
      const metodo = v.getUint16(p + 10, true);
      const e = { metodo, crc: v.getUint32(p + 16, true), compactado: v.getUint32(p + 20, true), bytes: v.getUint32(p + 24, true), posicao: v.getUint32(p + 42, true) };
      const nNome = v.getUint16(p + 28, true);
      const salto = 46 + nNome + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      if (p + salto > v.byteLength) falhar('Índice do arquivo corrompido.');
      const nome = new TextDecoder().decode(new Uint8Array(v.buffer, p + 46, nNome));
      p += salto;
      if (nome.endsWith('/')) continue;
      if (!nomeSeguro(nome)) falhar(`Nome de arquivo recusado: ${JSON.stringify(nome)}`);
      const chave = nome.normalize('NFC').toLowerCase();
      if (vistos.has(chave)) falhar(`Nome repetido dentro da apostila: ${nome}`);
      vistos.add(chave);
      if (bandeiras & 1) falhar('Apostila com senha não é aceita pelo formato.');
      if (metodo !== 0 && metodo !== 8) falhar(`Compactação desconhecida em ${nome}.`);
      if (metodo === 0 && e.compactado !== e.bytes) falhar(`Tamanho incoerente em ${nome}.`);
      soma += e.compactado;
      if (soma > blob.size || e.posicao >= inicio) falhar('Índice do arquivo corrompido.');
      entradas.set(nome, e);
    }

    async function ler(nome, limite = LIMITES.inflado) {
      const e = entradas.get(nome);
      if (!e) falhar(`Arquivo ausente na apostila: ${nome}`);
      if (e.metodo === 8 || limite < LIMITES.inflado) if (e.bytes > limite) falhar(`${nome} é grande demais para abrir.`);
      if (e.posicao + 30 > inicio) falhar(`Posição inválida em ${nome}.`);
      const local = await verBytes(blob, e.posicao, e.posicao + 30);
      if (local.getUint32(0, true) !== 0x04034b50) falhar(`Cabeçalho corrompido em ${nome}.`);
      const de = e.posicao + 30 + local.getUint16(26, true) + local.getUint16(28, true);
      if (de + e.compactado > inicio) falhar(`Posição inválida em ${nome}.`);
      // Mídia guardada sem compactação vira só uma fatia do arquivo: um vídeo de 1 GB não ocupa 1 GB de memória.
      const fatia = blob.slice(de, de + e.compactado, tipoDe(nome));
      return e.metodo === 0 ? fatia : new Blob([await inflar(fatia, e.bytes)], { type: tipoDe(nome) });
    }
    return { entradas, ler };
  }

  // ---------- Apostila ----------

  function tituloDo(texto, reserva) {
    let cerca = false;
    for (const linha of texto.split('\n')) {
      if (/^\s*```/.test(linha)) cerca = !cerca;
      const achado = !cerca && /^#\s+(.+?)\s*#*\s*$/.exec(linha);
      if (achado) return achado[1].replace(/[*`_~]/g, '');
    }
    return reserva;
  }

  // meta: { id, titulo, autoria, descricao, idioma, capa }
  // capitulos: [{ arquivo: 'capitulos/01.md', texto }]   midias: Map('midia/x.mp4' -> Blob)
  // paginas (opcional, no lugar dos capítulos): { pdf: Blob, pontos: [{ pagina, x, y, midia, rotulo, largura }] }
  // x e y vão de 0 a 1 e marcam o centro do botão na página. largura é a do vídeo aberto, em fração da página.
  function limparPontos(pontos, tem) {
    if (!Array.isArray(pontos) || pontos.length > LIMITES.pontos) falhar('Lista de pontos inválida.');
    return pontos.map((p) => {
      const fracao = (v) => typeof v === 'number' && v >= 0 && v <= 1;
      if (!p || !Number.isInteger(p.pagina) || p.pagina < 1 || !fracao(p.x) || !fracao(p.y)) falhar('Ponto de mídia em lugar inválido.');
      if (typeof p.midia !== 'string' || !tem(p.midia) || !['audio', 'video'].includes(classeDe(p.midia))) falhar(`Ponto sem áudio ou vídeo: ${p.midia}`);
      const ponto = { pagina: p.pagina, x: p.x, y: p.y, midia: p.midia, rotulo: String(p.rotulo ?? '').slice(0, 200) };
      if (classeDe(p.midia) === 'video') ponto.largura = fracao(p.largura) && p.largura >= 0.1 ? p.largura : 0.6;
      return ponto;
    });
  }

  async function montar({ meta, capitulos = [], midias, paginas }, ferramentas = {}) {
    const resumo = ferramentas.sha256 || sha256;
    if (!meta || !String(meta.titulo || '').trim()) falhar('A apostila precisa de um título.');
    if (!paginas && !capitulos.length) falhar('A apostila precisa de pelo menos um capítulo.');
    if (meta.capa && !midias.has(meta.capa)) falhar(`A capa ${meta.capa} não está na apostila.`);

    if (paginas && capitulos.length) falhar('Uma apostila em páginas não leva capítulos.');
    const pontos = paginas && limparPontos(paginas.pontos, (n) => midias.has(n));

    const arquivos = {};
    const entradas = [];
    const vistos = new Set();
    const incluir = async (nome, blob, compactar) => {
      if (!nomeSeguro(nome)) falhar(`Nome de arquivo inválido: ${JSON.stringify(nome)}`);
      const chave = nome.normalize('NFC').toLowerCase();
      if (vistos.has(chave)) falhar(`Nome repetido: ${nome}`);
      vistos.add(chave);
      arquivos[nome] = { tipo: tipoDe(nome), bytes: blob.size, sha256: await resumo(blob) };
      entradas.push({ nome, blob, compactar });
    };
    for (const c of capitulos) {
      const blob = new Blob([c.texto.replace(/\r\n?/g, '\n')]);
      if (blob.size > LIMITES.texto) falhar(`O capítulo ${c.arquivo} passa de 8 MB de texto.`);
      await incluir(c.arquivo, blob, true);
    }
    if (paginas) await incluir(PDF, paginas.pdf, false);
    for (const [nome, blob] of midias) await incluir(nome, blob, /^text\/|svg|json/.test(tipoDe(nome)));

    const manifesto = {
      formato: 'papiro',
      versao: paginas ? 2 : 1,
      id: meta.id || raiz.crypto.randomUUID(),
      titulo: String(meta.titulo).trim(),
      autoria: String(meta.autoria || '').trim(),
      descricao: String(meta.descricao || '').trim(),
      idioma: meta.idioma || 'pt-BR',
      ...(meta.capa ? { capa: meta.capa } : {}),
      capitulos: capitulos.map((c, i) => ({ titulo: tituloDo(c.texto, `Capítulo ${i + 1}`), arquivo: c.arquivo })),
      ...(paginas ? { paginas: { arquivo: PDF, pontos } } : {}),
      arquivos,
    };
    return escreverZip([
      // "mimetype" vem primeiro e sem compactação, então o tipo aparece sempre no byte 38 do arquivo.
      { nome: 'mimetype', blob: new Blob([MIME]) },
      { nome: MANIFESTO, blob: new Blob([JSON.stringify(manifesto, null, 2)]), compactar: true },
      ...entradas,
    ]);
  }

  function validarManifesto(m, entradas) {
    const texto = (v) => typeof v === 'string';
    if (!m || m.formato !== 'papiro' || !Number.isInteger(m.versao)) falhar('Manifesto inválido.');
    if (m.versao > VERSAO) falhar(`Esta apostila usa a versão ${m.versao} do formato. Atualize o leitor.`);
    if (![m.id, m.titulo, m.autoria, m.descricao, m.idioma].every(texto)) falhar('Manifesto incompleto.');
    if (!Array.isArray(m.capitulos) || !(m.capitulos.length || m.paginas) || !m.arquivos || typeof m.arquivos !== 'object') falhar('Manifesto incompleto.');
    const listados = new Set(Object.keys(m.arquivos));
    for (const nome of listados) {
      const a = m.arquivos[nome];
      if (!entradas.has(nome)) falhar(`Arquivo ausente na apostila: ${nome}`);
      if (!a || a.bytes !== entradas.get(nome).bytes || !/^[0-9a-f]{64}$/.test(a.sha256)) falhar(`Registro inválido para ${nome}.`);
    }
    for (const nome of entradas.keys()) if (nome !== 'mimetype' && nome !== MANIFESTO && !listados.has(nome)) falhar(`Arquivo fora do manifesto: ${nome}`);
    for (const c of m.capitulos) if (!c || !texto(c.titulo) || !listados.has(c.arquivo)) falhar('Capítulo sem arquivo no manifesto.');
    if (m.paginas !== undefined) {
      if (m.versao < 2 || !m.paginas || m.paginas.arquivo !== PDF || !listados.has(PDF)) falhar('Páginas inválidas no manifesto.');
      m.paginas.pontos = limparPontos(m.paginas.pontos, (n) => listados.has(n));
    }
    if (m.capa !== undefined && !listados.has(m.capa)) falhar('A capa indicada não existe.');
  }

  async function abrir(blob) {
    const { entradas, ler } = await lerZip(blob);
    if (!entradas.has('mimetype') || await (await ler('mimetype', 200)).text() !== MIME) falhar('Isto é um ZIP comum, não uma apostila .papiro.');
    let manifesto;
    try {
      manifesto = JSON.parse(await (await ler(MANIFESTO, LIMITES.texto)).text());
    } catch (erro) {
      if (erro instanceof ErroPapiro) throw erro;
      falhar('Manifesto ilegível.');
    }
    validarManifesto(manifesto, entradas);
    return {
      manifesto,
      nomes: Object.keys(manifesto.arquivos),
      tem: (nome) => Object.hasOwn(manifesto.arquivos, nome),
      midia: (nome) => ler(nome),
      texto: async (nome) => (await ler(nome, LIMITES.texto)).text(),
      // Devolve os nomes cujo conteúdo não bate com o SHA-256 do manifesto.
      async conferir(nomes = Object.keys(manifesto.arquivos), ferramentas = {}) {
        const ruins = [];
        for (const nome of nomes) {
          const certo = await ler(nome).then(ferramentas.sha256 || sha256).then((h) => h === manifesto.arquivos[nome].sha256, () => false);
          if (!certo) ruins.push(nome);
        }
        return ruins;
      },
    };
  }

  raiz.Papiro = { MIME, VERSAO, MANIFESTO, PDF, ErroPapiro, tipoDe, classeDe, nomeSeguro, nomeLimpo, tituloDo, montar, abrir, escreverZip, lerZip };
  if (typeof module !== 'undefined') module.exports = raiz.Papiro;
})(globalThis);
