'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { renderizar, revisar, segundos } = require('../nucleo/texto.js');
const html = (t) => renderizar(t).html;

test('formatação básica', () => {
  assert.equal(html('# Oi **você**'), '<h1>Oi <strong>você</strong></h1>');
  assert.equal(html('a\nb\n\nc'), '<p>a b</p><p>c</p>');
  assert.equal(html('- a\n  - b\n- c'), '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
  assert.equal(html('3. a\n4. b'), '<ol start="3"><li>a</li><li>b</li></ol>');
  assert.equal(html('```js\n<b>*x*\n```'), '<pre data-lingua="js"><code>&lt;b&gt;*x*</code></pre>');
  assert.match(html('| a | b |\n| --- | --- |\n| 1 | 2 |'), /<th>a<\/th>.*<td>2<\/td>/);
  assert.equal(html('2 * 3 * 4 e snake_case_aqui'), '<p>2 * 3 * 4 e snake_case_aqui</p>');
});

test('mídia, marca de tempo e link de capítulo', () => {
  const r = renderizar('![Aula "1"](midia/a.mp4)\n\n[aqui](midia/a.mp4#t=1:05) [cap](02.md) [fora](https://exemplo.org/?a=1&b=2)');
  assert.match(r.html, /<figure class="midia" data-midia="midia\/a.mp4" data-legenda="Aula &quot;1&quot;"><\/figure>/);
  assert.match(r.html, /data-salto="midia\/a.mp4" data-tempo="65"/);
  assert.match(r.html, /data-capitulo="capitulos\/02.md"/);
  assert.match(r.html, /href="https:\/\/exemplo.org\/\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer"/);
  assert.equal(segundos('1:02:03'), 3723);
  assert.equal(segundos('abc'), null);
});

test('nada do texto vira marcação ativa', () => {
  const ataques = ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '[a](javascript:alert(1))', '[a](JaVaScRiPt:alert(1))', '[a](data:text/html,x)',
    '[a](//mal.example)', '![x" onerror="alert(1)](midia/a.png)', '![a](https://mal.example/p.png)', '[a](https://x.org/"onclick="alert(1))', '`<b>`', ':::nota <img src=x onerror=1>\n<script>\n:::',
    ':::quiz <script>\n- [x] <img onerror=1>\n- [ ] b\n:::', '# <svg onload=1>', '| <b> |\n| --- |\n| <i onclick=1> |', '```"><script>\n</code><script>\n```'];
  for (const a of ataques) {
    const h = html(a);
    const etiquetas = h.match(/<[^>]*>/g) || [];
    for (const e of etiquetas) {
      assert.doesNotMatch(e, /^<(script|img|svg|iframe|b|i)\b/i, `${a} => ${h}`);
      assert.doesNotMatch(e.replace(/"[^"]*"/g, ''), /\son\w+\s*=/i, `${a} => ${h}`);
      assert.doesNotMatch(e, /href="(?!https?:|mailto:|#)/i, `${a} => ${h}`);
    }
  }
});

test('texto hostil não trava', () => {
  const inicio = Date.now();
  for (const t of ['['.repeat(19000), '**'.repeat(9000), '![['.repeat(6000), '`'.repeat(19000), '*a'.repeat(9000), '>'.repeat(5000), ' '.repeat(5000) + '- a', '# ' + ' '.repeat(15000) + 'x', '[a]('.repeat(4500), '- '.repeat(8000), '|'.repeat(15000) + '\n|-|']) html(t);
  const ms = Date.now() - inicio;
  assert.ok(ms < 5000, `levou ${ms} ms`);
});

test('revisão aponta o que falta e o que sobra', () => {
  const r = revisar([{ arquivo: 'capitulos/01.md', texto: '![a](midia/a.mp4) [x](09.md)\n\n:::quiz P?\n- [ ] a\n:::\n\n![f](midia/falta.png)' }], ['midia/a.mp4', 'midia/a.vtt', 'midia/solta.png']);
  assert.equal(r.problemas.length, 3);
  assert.deepEqual(r.sobrando, ['midia/solta.png']);
});
