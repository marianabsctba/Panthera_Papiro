// Markdown da apostila para HTML. Todo texto é escapado: nada do que está no arquivo vira marcação por conta própria.
// Mídia sai como marcador (data-midia) e quem mostra é o leitor.
(function (raiz) {
  'use strict';

  const MAXIMO_EM_LINHA = 20000;
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const INLINE = /\\([\\`*_[\]()~#>|!-])|(`+)([^`]+)\2|(!?)\[((?:[^[\]\n]|\[[^[\]\n]*\])*)\]\((?:<([^<>\n]+)>|([^()\s]+))\)|\*\*([^\n]+?)\*\*|\*([^\s*][^*\n]*)\*|~~([^~\n]+)~~/g;

  const decodificar = (t) => { try { return decodeURIComponent(t); } catch { return t; } };

  // "1:02:03", "02:15" ou segundos.
  function segundos(t) {
    if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(t)) return null;
    return t.split(':').reduce((s, p) => s * 60 + Number(p), 0);
  }

  function destino(alvo) {
    if (/^(https?:\/\/|mailto:)/i.test(alvo)) return { externo: alvo };
    if (/^[a-z][a-z0-9+.-]*:/i.test(alvo) || alvo.startsWith('//')) return null;
    const [caminho, ancora = ''] = alvo.split('#');
    const nome = decodificar(caminho).replace(/^(\.\.?\/)+/, '');
    if (/\.md$/i.test(nome)) return { capitulo: nome.startsWith('capitulos/') ? nome : `capitulos/${nome}` };
    if (!nome) return null;
    const tempo = ancora.startsWith('t=') ? segundos(ancora.slice(2)) : null;
    return { midia: nome.startsWith('midia/') ? nome : `midia/${nome}`, tempo };
  }

  function emLinha(texto, refs) {
    if (texto.length > MAXIMO_EM_LINHA) return esc(texto);
    let saida = '';
    let ultimo = 0;
    for (const m of texto.matchAll(INLINE)) {
      saida += esc(texto.slice(ultimo, m.index));
      ultimo = m.index + m[0].length;
      const [tudo, escapado, , codigo, exclamacao, rotulo, comAspas, simples, forte, enfase, riscado] = m;
      if (escapado) saida += esc(escapado);
      else if (codigo !== undefined) saida += `<code>${esc(codigo.trim())}</code>`;
      else if (rotulo !== undefined) saida += ligar(tudo, exclamacao, rotulo, comAspas || simples, refs);
      else if (forte) saida += `<strong>${emLinha(forte, refs)}</strong>`;
      else if (enfase) saida += `<em>${emLinha(enfase, refs)}</em>`;
      else if (riscado) saida += `<del>${emLinha(riscado, refs)}</del>`;
    }
    return saida + esc(texto.slice(ultimo));
  }

  function ligar(tudo, exclamacao, rotulo, alvo, refs) {
    const d = destino(alvo);
    if (!d) return esc(tudo);
    if (exclamacao) {
      // Mídia de fora não entra: a apostila tem de funcionar sem internet.
      if (!d.midia) { refs.externas.push(alvo); return esc(tudo); }
      refs.midias.add(d.midia);
      return `<span class="midia" data-midia="${esc(d.midia)}" data-legenda="${esc(rotulo)}"></span>`;
    }
    const dentro = emLinha(rotulo, refs);
    if (d.externo) return `<a href="${esc(d.externo)}" target="_blank" rel="noopener noreferrer">${dentro}</a>`;
    if (d.capitulo) { refs.capitulos.add(d.capitulo); return `<a href="#" data-capitulo="${esc(d.capitulo)}">${dentro}</a>`; }
    refs.midias.add(d.midia);
    return `<a href="#" data-salto="${esc(d.midia)}"${d.tempo === null ? '' : ` data-tempo="${d.tempo}"`}>${dentro}</a>`;
  }

  const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
  const SOLTA = /^!\[((?:[^[\]]|\[[^[\]]*\])*)\]\((?:<([^<>]+)>|([^()\s]+))\)$/;
  const AVISOS = { nota: 'Nota', dica: 'Dica', atencao: 'Atenção', exemplo: 'Exemplo' };
  const abreBloco = (l) => /^(#{1,6}\s|\s*```|>|:::|\|)/.test(l) || ITEM.test(l) || SOLTA.test(l.trim()) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(l);

  function lista(linhas, i, refs) {
    const [, recuo, marca] = ITEM.exec(linhas[i]);
    const numerada = /\d/.test(marca);
    const itens = [];
    while (i < linhas.length) {
      const m = ITEM.exec(linhas[i]);
      if (m && m[1].length > recuo.length && itens.length) {
        const [html, proximo] = lista(linhas, i, refs);
        itens[itens.length - 1] += html;
        i = proximo;
      } else if (m && m[1].length === recuo.length && /\d/.test(m[2]) === numerada) {
        itens.push(emLinha(m[3], refs));
        i++;
      } else if (!m && linhas[i].trim() && /^\s+/.test(linhas[i]) && itens.length) {
        itens[itens.length - 1] += ` ${emLinha(linhas[i].trim(), refs)}`;
        i++;
      } else break;
    }
    const inicio = numerada && parseInt(marca, 10) !== 1 ? ` start="${parseInt(marca, 10)}"` : '';
    const etiqueta = numerada ? 'ol' : 'ul';
    return [`<${etiqueta}${inicio}>${itens.map((t) => `<li>${t}</li>`).join('')}</${etiqueta}>`, i];
  }

  const celulas = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());

  function quiz(pergunta, linhas, refs) {
    const opcoes = [];
    const explicacao = [];
    for (const l of linhas) {
      const o = /^\s*[-*]\s+\[([ xX])\]\s+(.+)$/.exec(l);
      if (o) opcoes.push({ certa: o[1] !== ' ', texto: o[2] });
      else if (/^>/.test(l)) explicacao.push(l.replace(/^>\s?/, ''));
    }
    const certas = opcoes.filter((o) => o.certa).length;
    if (certas !== 1 || opcoes.length < 2) refs.avisos.push(`O quiz "${pergunta}" precisa de duas ou mais opções e exatamente uma certa.`);
    return `<section class="quiz"><p class="quiz-pergunta">${emLinha(pergunta, refs)}</p><div class="quiz-opcoes">${
      opcoes.map((o) => `<button type="button" data-certa="${o.certa ? 1 : 0}">${emLinha(o.texto, refs)}</button>`).join('')
    }</div><div class="quiz-resposta" role="status" hidden><strong></strong> ${emLinha(explicacao.join(' '), refs)}</div></section>`;
  }

  function blocos(linhas, refs, nivel = 0) {
    let html = '';
    let i = 0;
    while (i < linhas.length) {
      const l = linhas[i];
      let m;
      if (!l.trim()) { i++; continue; }
      if ((m = /^\s*(`{3,})\s*([\w+#-]*)/.exec(l))) {
        const corpo = [];
        for (i++; i < linhas.length && !(linhas[i].trim().startsWith(m[1]) && /^`+$/.test(linhas[i].trim())); i++) corpo.push(linhas[i]);
        i++;
        html += `<pre${m[2] ? ` data-lingua="${esc(m[2])}"` : ''}><code>${esc(corpo.join('\n'))}</code></pre>`;
      } else if ((m = /^:::\s*([a-zç~ã]+)\s*(.*)$/i.exec(l))) {
        const corpo = [];
        for (i++; i < linhas.length && linhas[i].trim() !== ':::'; i++) corpo.push(linhas[i]);
        if (i >= linhas.length) refs.avisos.push(`Bloco ":::${m[1]}" sem o ":::" que fecha.`);
        i++;
        const tipo = m[1].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        if (tipo === 'quiz') html += quiz(m[2], corpo, refs);
        else {
          if (!AVISOS[tipo]) refs.avisos.push(`Bloco desconhecido: ":::${m[1]}".`);
          html += `<aside class="aviso ${AVISOS[tipo] ? tipo : 'nota'}"><p class="aviso-titulo">${esc(m[2] || AVISOS[tipo] || m[1])}</p>${nivel < 4 ? blocos(corpo, refs, nivel + 1) : esc(corpo.join('\n'))}</aside>`;
        }
      } else if ((m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(l))) {
        html += `<h${m[1].length}>${emLinha(m[2], refs)}</h${m[1].length}>`;
        i++;
      } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) {
        html += '<hr>';
        i++;
      } else if (/^>/.test(l)) {
        const corpo = [];
        for (; i < linhas.length && /^>/.test(linhas[i]); i++) corpo.push(linhas[i].replace(/^>\s?/, ''));
        html += `<blockquote>${nivel < 4 ? blocos(corpo, refs, nivel + 1) : esc(corpo.join('\n'))}</blockquote>`;
      } else if (/^\|/.test(l) && /^\|?[\s:|-]*-[\s:|-]*$/.test(linhas[i + 1] || '')) {
        const cabeca = celulas(l);
        const corpo = [];
        for (i += 2; i < linhas.length && /^\|/.test(linhas[i]); i++) corpo.push(celulas(linhas[i]));
        html += `<div class="tabela"><table><thead><tr>${cabeca.map((c) => `<th>${emLinha(c, refs)}</th>`).join('')}</tr></thead><tbody>${
          corpo.map((f) => `<tr>${cabeca.map((_, k) => `<td>${emLinha(f[k] || '', refs)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      } else if (ITEM.test(l)) {
        const [trecho, proximo] = lista(linhas, i, refs);
        html += trecho;
        i = proximo;
      } else if (SOLTA.test(l.trim())) {
        const inline = emLinha(l.trim(), refs);
        html += inline.startsWith('<span') ? inline.replace(/^<span/, '<figure').replace(/span>$/, 'figure>') : `<p>${inline}</p>`;
        i++;
      } else {
        const corpo = [l.trim()];
        for (i++; i < linhas.length && linhas[i].trim() && !abreBloco(linhas[i]); i++) corpo.push(linhas[i].trim());
        html += `<p>${emLinha(corpo.join(' '), refs)}</p>`;
      }
    }
    return html;
  }

  function renderizar(texto) {
    const refs = { midias: new Set(), capitulos: new Set(), externas: [], avisos: [] };
    const html = blocos(texto.replace(/\r\n?/g, '\n').split('\n'), refs);
    return { html, ...refs };
  }

  // O que quem escreve precisa corrigir antes de distribuir.
  function revisar(capitulos, nomesDeMidia, capa) {
    const problemas = [];
    const usadas = new Set(capa ? [capa] : []);
    const existentes = new Set(nomesDeMidia);
    const arquivos = new Set(capitulos.map((c) => c.arquivo));
    for (const c of capitulos) {
      const r = renderizar(c.texto);
      for (const nome of r.midias) existentes.has(nome) ? usadas.add(nome) : problemas.push(`${c.arquivo}: falta a mídia ${nome}`);
      for (const nome of r.capitulos) if (!arquivos.has(nome)) problemas.push(`${c.arquivo}: link para capítulo que não existe (${nome})`);
      for (const alvo of r.externas) problemas.push(`${c.arquivo}: mídia de fora não é embutida (${alvo})`);
      for (const aviso of r.avisos) problemas.push(`${c.arquivo}: ${aviso}`);
    }
    // A legenda conta como usada quando o vídeo ou o áudio de mesmo nome foi usado.
    const base = (n) => n.replace(/\.[^.]+$/, '');
    const bases = new Set([...usadas].map(base));
    const sobrando = nomesDeMidia.filter((n) => !usadas.has(n) && !(n.endsWith('.vtt') && bases.has(base(n))));
    return { problemas, sobrando };
  }

  raiz.PapiroTexto = { renderizar, revisar, segundos, esc };
  if (typeof module !== 'undefined') module.exports = raiz.PapiroTexto;
})(globalThis);
