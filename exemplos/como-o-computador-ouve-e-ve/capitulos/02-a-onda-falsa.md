# A onda falsa

Se medir de menos, o computador não perde só qualidade. Ele registra **um som que nunca existiu**.

![As mesmas 20 medidas para três ondas diferentes](midia/onda-falsa.mp4)

Veja cada caso: [2 ondas](midia/onda-falsa.mp4#t=0:00), [8 ondas](midia/onda-falsa.mp4#t=0:05), [18 ondas](midia/onda-falsa.mp4#t=0:10).

Na terceira cena, os pontos estão certos, todos em cima da onda verdadeira. Mesmo assim, a curva mais simples que passa por eles é outra, bem mais lenta. O nome disso é *aliasing*.

## Ouça a diferença

Um tom de 1.400 Hz medido só 1.600 vezes por segundo volta como um tom de 200 Hz, que é a diferença entre os dois números.

![Primeiro o tom original, depois o que restaria dele](midia/dobra.mp3)

:::nota A regra
Para registrar um som, meça **mais de duas vezes** por vibração. É o teorema da amostragem, ligado aos nomes de Nyquist e Shannon.
:::

O ouvido humano vai até perto de 20.000 Hz. O dobro disso é 40.000, e os 44.100 do CD passam com folga.

:::quiz Qual é o som mais agudo que cabe em uma gravação com 8.000 medidas por segundo?
- [ ] Qualquer um até 8.000 Hz
- [ ] Qualquer um até 16.000 Hz
- [x] Pouco menos de 4.000 Hz
> São precisas mais de duas medidas por vibração, então o limite é a metade de 8.000. A telefonia clássica usa essa taxa, e é por isso que a voz soa abafada.
:::

![Medidas das duas ondas, para conferir na planilha](midia/medidas.csv)
