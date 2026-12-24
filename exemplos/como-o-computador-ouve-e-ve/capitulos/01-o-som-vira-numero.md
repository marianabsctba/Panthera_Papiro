# O som vira número

Som é ar vibrando. Quanto mais rápido vibra, mais agudo você ouve. A medida disso é o **hertz** (Hz): quantas vibrações acontecem em um segundo.

![Três tons, cada um com o dobro da frequência do anterior](midia/tons.mp3)

Pule direto para cada um: [220 Hz](midia/tons.mp3#t=0:00), [440 Hz](midia/tons.mp3#t=0:03) ou [880 Hz](midia/tons.mp3#t=0:06).

## Medir muitas vezes

O computador não guarda a onda. Ele mede a altura dela em intervalos iguais e guarda a lista de medidas. Isso se chama **amostragem**.

![A linha é o som. Os pontos são o que o computador guarda](midia/amostragem.svg)

O CD usa 44.100 medidas por segundo, com 16 bits cada, em dois canais. A conta de um segundo de música:

```
44.100 medidas x 2 bytes x 2 canais = 176.400 bytes
```

:::dica
É por isso que um minuto de áudio sem compressão passa de 10 MB, e o mesmo minuto em MP3 cabe em cerca de 1 MB.
:::

:::quiz Um tom de 440 Hz passa para 880 Hz. O que muda para quem ouve?
- [ ] O som fica duas vezes mais alto no volume
- [x] O som sobe uma oitava
- [ ] O som dura metade do tempo original
> Dobrar a frequência sobe uma oitava. Volume depende da altura da onda, não da velocidade.
:::

No próximo capítulo: [o que acontece quando faltam medidas](02-a-onda-falsa.md).
