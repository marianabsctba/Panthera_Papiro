# Da imagem ao vídeo

Imagem segue a mesma ideia: em vez de medir o ar no tempo, a câmera mede a luz no espaço. Cada medida é um **pixel**, guardado como três números, vermelho, verde e azul.

| O que é | Conta | Tamanho sem compressão |
| --- | --- | --- |
| 1 pixel | 3 cores x 1 byte | 3 bytes |
| 1 quadro Full HD | 1.920 x 1.080 x 3 bytes | 6,2 MB |
| 1 segundo a 30 quadros | 30 x 6,2 MB | 187 MB |

Ninguém envia 187 MB por segundo. O vídeo que chega até você guarda alguns quadros inteiros e, para os outros, só **o que mudou**.

:::atencao
Comprimir com perda joga informação fora de verdade. Guarde o original antes de exportar, porque recomprimir um vídeo já comprimido piora a imagem a cada vez.
:::

:::quiz Dois vídeos têm a mesma duração, a mesma resolução e a mesma qualidade visual. Qual costuma ocupar menos espaço?
- [ ] O de uma torcida pulando com papel picado no ar
- [x] O de uma aula com câmera parada
- [ ] O de uma viagem de carro filmada da janela
> Com a câmera parada quase nada muda de um quadro para o outro, então há pouco para guardar.
:::

## Para levar

1. Som e imagem viram listas de medidas.
2. Medir de menos cria informação falsa.
3. Compressão guarda diferenças e descarta o que se percebe menos.
