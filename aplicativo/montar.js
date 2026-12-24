'use strict';
// Gera o PantheraPapiro.exe. Precisa do Go: node aplicativo/montar.js [saida.exe]
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const pagina = require('../cli/pagina.js');

const saida = path.resolve(process.argv[2] || path.join(__dirname, 'PantheraPapiro.exe'));
fs.writeFileSync(path.join(__dirname, 'leitor.html'), pagina({ titulo: 'Panthera Papiro', descricao: '', conteudo: '@@APOSTILA@@', aplicativo: true }));
const r = spawnSync('go', ['build', '-trimpath', '-ldflags', '-H windowsgui -s -w', '-o', saida, '.'],
  { cwd: __dirname, stdio: 'inherit', env: { ...process.env, GOOS: 'windows', GOARCH: 'amd64', CGO_ENABLED: '0' } });
if (r.error) console.error(r.error.message);
process.exitCode = r.status ?? 1;
if (r.status === 0) console.log(`${saida}, ${(fs.statSync(saida).size / 1048576).toFixed(1)} MB`);
