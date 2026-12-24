# Panthera Papiro

Apostila com vídeo, áudio, imagem, legenda e quiz **dentro de um arquivo só**: o `.papiro`. Funciona sem internet, e o conteúdo não sai do seu computador.

**Powered by Mariana BS**

**No ar:** https://marianabsctba.github.io/Panthera_Papiro/

## Como abrir um .papiro

1. Abra https://marianabsctba.github.io/Panthera_Papiro/
2. Arraste o arquivo `.papiro` para a página, ou clique em **Ver um exemplo**.

Prefere não usar o site? Baixe este repositório (**Code > Download ZIP**), extraia e abra o `index.html` com dois cliques.

**Quem vai receber não tem o leitor?** Gere uma página única, com o leitor e a mídia dentro, que abre com dois cliques no navegador:

```
node cli/papiro.js html aula.papiro
```

**Dois cliques direto no .papiro:** o leitor do site pode ser instalado como aplicativo no Chrome ou no Edge do computador. Instalado, ele se registra para abrir arquivos `.papiro`.

## Como criar uma apostila

**No navegador.** Abra o `index.html`, clique em **Criar apostila**, escreva e arraste a mídia para a página. A prévia aparece ao lado. No fim, **Salvar .papiro**. O editor não salva sozinho.

**Em uma pasta.** Com Node 22 ou mais novo, sem instalar mais nada:

```
node cli/papiro.js novo minha-apostila
node cli/papiro.js criar minha-apostila
```

```
minha-apostila/
  apostila.json      título, autoria, descrição e capa
  capitulos/01.md    um arquivo por capítulo, em ordem de nome
  midia/             vídeo, áudio, imagem, PDF, planilha
```

O comando `criar` para e avisa quando falta uma mídia, um link aponta para capítulo inexistente ou um quiz está sem resposta certa.

## O que dá para escrever

Os capítulos são em Markdown. Toda mídia entra do mesmo jeito, e o tipo vem da extensão:

```
![Legenda](midia/aula.mp4)
![Legenda](midia/entrevista.mp3)
![Legenda](midia/lista.pdf)
```

| Recurso | Como escrever |
| --- | --- |
| Pular para um ponto do vídeo ou áudio | `[veja aos 2:15](midia/aula.mp4#t=2:15)` |
| Legenda sincronizada | ponha `aula.vtt` ao lado de `aula.mp4` |
| Link para outro capítulo | `[próximo](02-som.md)` |
| Caixa de destaque | `:::nota`, `:::dica`, `:::atencao` ou `:::exemplo`, e `:::` para fechar |

Quiz:

```
:::quiz Qual é a pergunta?
- [ ] Uma opção
- [x] A opção certa
- [ ] Outra opção
> Por que essa é a certa.
:::
```

O navegador é quem toca a mídia. MP4 (H.264 com AAC), WebM e MP3 são as escolhas mais seguras.

## Comandos

| Comando | O que faz |
| --- | --- |
| `novo <pasta>` | cria uma apostila em branco |
| `criar <pasta> [saida]` | junta tudo em um `.papiro` |
| `conferir <arquivo>` | confere cada arquivo pelo SHA-256 |
| `extrair <arquivo> <pasta>` | devolve o texto e a mídia originais |
| `html <arquivo> [saida]` | gera a página única, até 300 MB |
| `servir [porta]` | abre o leitor em `http://localhost:8130` |

Para testar o código: `npm run teste`.

## O formato

Um `.papiro` é um ZIP comum. Se este projeto sumir amanhã, renomeie para `.zip` e o conteúdo continua lá.

- `mimetype` é a primeira entrada, sem compactação, com `application/vnd.panthera.papiro+zip`. O tipo fica sempre no byte 38 do arquivo.
- `papiro.json` é o manifesto: `formato`, `versao` (hoje 1), `id`, `titulo`, `autoria`, `descricao`, `idioma`, `capa` (opcional), `capitulos` em ordem, e `arquivos` com tipo, tamanho e SHA-256 de cada um.
- Toda entrada precisa estar no manifesto, e todo item do manifesto precisa existir.
- Vídeo, áudio e foto ficam sem recompactar. O leitor toca uma fatia do arquivo, sem carregar tudo na memória.
- Sem senha, sem ZIP64, até 4 GB e 5.000 arquivos.

## Segurança

- O texto da apostila é sempre escapado. HTML e script escritos em um capítulo aparecem como texto.
- A Content-Security-Policy só deixa o leitor falar com o próprio endereço. Na página única, nenhuma conexão é permitida.
- Mídia de fora não é carregada, então abrir uma apostila não avisa ninguém. Links comuns para sites funcionam quando você clica.
- PDF, planilha e outros anexos são baixados, nunca abertos dentro do leitor. Trate como qualquer arquivo recebido.
- O SHA-256 mostra se um arquivo **estragou**. Ele não prova quem fez a apostila: quem altera o conteúdo pode recalcular o manifesto.
- As respostas do quiz estão no arquivo. Serve para estudar, não para aplicar prova.

O progresso de leitura fica guardado só no navegador de quem lê.

## Licença

Código e apostila de exemplo sob [MIT](LICENSE). A fonte Mr De Haviland usa a [SIL Open Font License](fontes/OFL-MrDeHaviland.txt).
