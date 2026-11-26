# Regras de Negócio

Regras identificadas como **(configurável)** podem ser alteradas na criação da mesa; o valor descrito é o padrão.

## Sumário

1. [Estrutura do jogo e duplas](#1-estrutura-do-jogo-e-duplas)
2. [Baralho, vira e manilhas](#2-baralho-vira-e-manilhas)
3. [Distribuição e ordem de jogo](#3-distribuição-e-ordem-de-jogo)
4. [Vazas e resolução da mão](#4-vazas-e-resolução-da-mão)
5. [Pontuação, truco e aumentos](#5-pontuação-truco-e-aumentos)
6. [Mão de onze e mão de ferro](#6-mão-de-onze-e-mão-de-ferro)
7. [Fim da partida](#7-fim-da-partida)
8. [Tempo, conexão e abandono](#8-tempo-conexão-e-abandono)
9. [Comunicação e conduta](#9-comunicação-e-conduta)
10. [Mesas e matchmaking](#10-mesas-e-matchmaking)
11. [Ranking e estatísticas](#11-ranking-e-estatísticas)
12. [Contas, privacidade e moderação](#12-contas-privacidade-e-moderação)

---

## 1. Estrutura do jogo e duplas

| ID | Regra |
|---|---|
| RN-001 | O Truco Paulista é jogado por **4 jogadores**, divididos em **2 duplas** de 2 jogadores. |
| RN-002 | Os parceiros sentam **frente a frente**: assentos 0 e 2 formam a Dupla A; assentos 1 e 3 formam a Dupla B. Assim, os turnos alternam sempre entre as duplas. |
| RN-003 | A ordem de jogo segue a sequência de assentos 0 → 1 → 2 → 3 → 0 (sentido anti-horário, como na mesa física). |
| RN-004 | Uma **partida** termina quando uma dupla alcança **12 pontos**. |
| RN-005 | O placar é **compartilhado pela dupla**; as estatísticas individuais são registradas por jogador. |
| RN-006 | Não é permitido trocar de dupla ou de assento depois que a partida começa. |
| RN-007 | Uma mesa só inicia com os 4 assentos ocupados (humanos ou bots, conforme RN-103) e todos marcados como "pronto". |
| RN-008 | Um jogador não pode ocupar mais de um assento, nem estar em mais de uma partida ativa simultaneamente. |
| RN-009 | A mesa pode ser configurada como **série melhor de 3 partidas** *(configurável; padrão: partida única)*. A dupla que vencer 2 partidas vence a série. |

## 2. Baralho, vira e manilhas

| ID | Regra |
|---|---|
| RN-010 | O baralho tem **40 cartas**: A, 2, 3, 4, 5, 6, 7, Q, J, K nos quatro naipes (♣ Paus, ♥ Copas, ♠ Espadas, ♦ Ouros). Retiram-se 8, 9, 10 e coringas. |
| RN-011 | O embaralhamento é feito **no servidor** com gerador de números aleatórios criptograficamente seguro (algoritmo Fisher-Yates). |
| RN-012 | A ordem de força das **cartas comuns**, da mais fraca para a mais forte, é: **4, 5, 6, 7, Q, J, K, A, 2, 3**. |
| RN-013 | Após distribuir as cartas, vira-se **uma carta (a vira)** do baralho restante, visível a todos. |
| RN-014 | A **manilha** é a carta de valor **imediatamente superior** ao da vira na ordem da RN-012, de forma cíclica (o 3 é seguido pelo 4). |
| RN-015 | As quatro cartas do valor da manilha são manilhas e superam todas as cartas comuns. |
| RN-016 | A força das manilhas, da maior para a menor, depende do naipe: **♣ Paus (zap) > ♥ Copas > ♠ Espadas > ♦ Ouros**. Manilhas nunca empatam entre si. |
| RN-017 | Cartas comuns de **mesmo valor empatam**, independentemente do naipe. |
| RN-018 | A vira não pertence a nenhum jogador e não é jogada. Se a carta do mesmo valor da vira estiver na mão de alguém, ela é uma carta comum (a manilha é o valor seguinte). |

**Tabela de manilhas por vira**

| Vira | 4 | 5 | 6 | 7 | Q | J | K | A | 2 | 3 |
|---|---|---|---|---|---|---|---|---|---|---|
| **Manilha** | 5 | 6 | 7 | Q | J | K | A | 2 | 3 | 4 |

## 3. Distribuição e ordem de jogo

| ID | Regra |
|---|---|
| RN-020 | O primeiro carteador é **sorteado**; a cada mão, o papel de carteador passa ao próximo jogador na ordem de jogo. |
| RN-021 | Cada jogador recebe **3 cartas**, visíveis apenas para ele. Nem o parceiro nem os adversários as veem (exceto na mão de onze, RN-061). |
| RN-022 | O primeiro a jogar a primeira vaza é o jogador **seguinte ao carteador** na ordem de jogo. |
| RN-023 | O servidor nunca envia a um cliente as cartas de outro jogador, nem as cartas restantes do baralho, antes de serem reveladas por regra. |

## 4. Vazas e resolução da mão

| ID | Regra |
|---|---|
| RN-030 | Uma mão tem **até 3 vazas**. |
| RN-031 | Em cada vaza, cada jogador joga **uma carta**, na ordem de jogo, apenas na sua vez. |
| RN-032 | A carta mais forte da vaza vence; a vaza pertence à **dupla** do jogador que a jogou. |
| RN-033 | Se as duas cartas mais fortes tiverem o mesmo valor e forem de **duplas diferentes**, a vaza **empata** (embucha). Se forem de **parceiros**, a dupla vence normalmente. |
| RN-034 | Na 1ª vaza joga primeiro o jogador "mão" (RN-022). Nas seguintes, joga primeiro quem **venceu a vaza anterior**; em caso de empate, joga primeiro quem iniciou a vaza empatada. |
| RN-035 | Uma carta jogada **não pode ser retirada ou trocada**. |
| RN-036 | Uma mão pode terminar antes da 3ª vaza assim que o resultado for matematicamente definido; as cartas não jogadas não são reveladas. |
| RN-037 | A jogada de carta é rejeitada se o jogador não estiver na vez, se a carta não estiver na sua mão ou se houver pedido de aumento pendente. |

**Resolução da mão (quem pontua)**

| ID | Situação | Vencedor da mão |
|---|---|---|
| RN-038a | Uma dupla vence **2 vazas** | Essa dupla |
| RN-038b | 1ª vaza **empatada** | Dupla que vencer a 2ª vaza |
| RN-038c | 1ª e 2ª vazas empatadas | Dupla que vencer a 3ª vaza |
| RN-038d | 1ª vencida por A e 2ª **empatada** | Dupla A |
| RN-038e | 1ª vencida por A, 2ª vencida por B | Dupla que vencer a 3ª vaza |
| RN-038f | 1ª vencida por A, 2ª vencida por B e 3ª **empatada** | Dupla A (venceu a 1ª) |
| RN-038g | As **3 vazas empatadas** | Dupla do jogador "mão" *(configurável; alternativa: ninguém pontua)* |

| ID | Regra opcional |
|---|---|
| RN-039 | **Carta coberta** *(configurável; padrão: desabilitada)*: a partir da 2ª vaza, o jogador pode jogar uma carta virada para baixo. A carta coberta não tem força e perde para qualquer carta aberta. Se nenhuma carta da vaza estiver aberta, a vaza empata. Não é permitida na 1ª vaza. |

**Estados da mão**

```mermaid
stateDiagram-v2
    [*] --> Distribuindo
    Distribuindo --> AguardandoJogada: cartas e vira definidas
    AguardandoJogada --> AguardandoResposta: pedido de truco/aumento
    AguardandoResposta --> AguardandoJogada: aceitou
    AguardandoResposta --> AguardandoResposta: aumentou (contra-aumento)
    AguardandoResposta --> MaoEncerrada: correu
    AguardandoJogada --> ResolvendoVaza: 4ª carta jogada
    ResolvendoVaza --> AguardandoJogada: mão indefinida
    ResolvendoVaza --> MaoEncerrada: resultado definido
    MaoEncerrada --> Distribuindo: partida continua
    MaoEncerrada --> [*]: dupla atingiu 12 pontos
```

## 5. Pontuação, truco e aumentos

| ID | Regra |
|---|---|
| RN-040 | Toda mão vale inicialmente **1 ponto**. |
| RN-041 | O valor da mão sobe pela escada: **Truco = 3**, **Seis = 6**, **Nove = 9**, **Doze = 12**. Não é possível pular degraus. |
| RN-042 | Um jogador só pode **pedir truco ou aumento na sua vez de jogar**, antes de lançar a carta, ou **ao responder** a um pedido adversário (contra-aumento). |
| RN-043 | A dupla que fez o último pedido **não pode pedir novamente** até que a dupla adversária peça o próximo aumento. |
| RN-044 | Diante de um pedido, **qualquer jogador da dupla adversária** pode responder com uma das três opções: **aceitar**, **correr** ou **aumentar**. Vale a primeira resposta processada pelo servidor. |
| RN-045 | **Aceitar**: a mão passa a valer o novo valor e o jogo prossegue. |
| RN-046 | **Correr**: a mão termina imediatamente e a dupla que pediu recebe o **valor anterior** ao pedido (Truco recusado = 1 ponto; Seis = 3; Nove = 6; Doze = 9). |
| RN-047 | **Aumentar**: equivale a aceitar o pedido e propor o degrau seguinte, que passa a ser o pedido pendente da outra dupla. |
| RN-048 | Enquanto houver pedido pendente, **nenhuma carta pode ser jogada**; os timers de jogada ficam suspensos e o timer de resposta (RN-101) é iniciado. |
| RN-049 | Não é possível pedir truco ou aumento na **mão de onze** nem na **mão de ferro** (valor fixo). |
| RN-050 | Não é possível pedir aumento quando a mão já vale 12 pontos, nem depois que o resultado da mão já foi definido. |
| RN-051 | Um pedido não pode ser **retirado** depois de feito. |
| RN-052 | Ao fim da mão, o valor vigente é adicionado ao placar da dupla vencedora. |
| RN-053 | O placar nunca ultrapassa 12 pontos. |
| RN-054 | Uma mão que vale 12 pontos e é vencida leva a dupla vencedora ao fim da partida (RN-070). |
| RN-055 | O histórico de pedidos e respostas de cada mão (quem pediu, quem respondeu, instante) é registrado para auditoria e replay. |

**Exemplo de escada com contra-aumento**

```
Dupla A pede TRUCO (3)  →  Dupla B responde SEIS (aceita 3 e propõe 6)
Dupla A responde NOVE (aceita 6 e propõe 9)  →  Dupla B corre
Resultado: Dupla A ganha 6 pontos (valor anterior ao Nove).
```

## 6. Mão de onze e mão de ferro

| ID | Regra |
|---|---|
| RN-060 | **Mão de onze**: ocorre quando uma dupla tem 11 pontos e a outra tem menos de 11. |
| RN-061 | Na mão de onze, **cada jogador da dupla com 11 pontos vê as 3 cartas do parceiro** além das suas, antes de decidir. A dupla adversária não vê nenhuma carta. |
| RN-062 | A dupla com 11 pontos decide **jogar** ou **correr**. Ambos os membros votam; a decisão exige **consenso**. Sem consenso em 30 segundos, considera-se **correr**. |
| RN-063 | Se a dupla **corre**, a dupla adversária recebe **1 ponto** e inicia-se nova mão. |
| RN-064 | Se a dupla **joga**, a mão vale **3 pontos**, sem possibilidade de truco/aumento (RN-049). |
| RN-065 | **Mão de ferro**: ocorre quando **ambas as duplas têm 11 pontos**. A mão vale **1 ponto**, não há truco, e os jogadores **não veem as próprias cartas**: escolhem a carta pela posição (1ª, 2ª ou 3ª), que é revelada ao ser jogada. |
| RN-066 | Na mão de ferro, quem vencer a mão vence a partida. |
| RN-067 | A vira continua sendo exibida normalmente nas mãos de onze e de ferro. |
| RN-068 | Se a dupla com 11 pontos aceita jogar e perde, a dupla adversária recebe 3 pontos. |

## 7. Fim da partida

| ID | Regra |
|---|---|
| RN-070 | Ao atingir (ou ultrapassar) 12 pontos, a dupla é declarada **vencedora** e a partida termina imediatamente. |
| RN-071 | Em série melhor de 3, o placar da série é atualizado e uma nova partida inicia com carteador sorteado novamente. |
| RN-072 | Ao fim da partida, os jogadores podem solicitar **revanche**; ela só inicia se os 4 aceitarem dentro de 30 segundos, mantendo as mesmas duplas. |
| RN-073 | O resultado final é imutável e registrado para ranking, estatísticas e replay. |

## 8. Tempo, conexão e abandono

| ID | Regra |
|---|---|
| RN-100 | Cada jogador tem **30 s** para jogar uma carta *(configurável de 15 a 60 s)*. Esgotado o tempo, o sistema joga automaticamente a **carta de menor força** e registra um *timeout*. |
| RN-101 | A resposta a um pedido de truco/aumento tem limite de **20 s**. Esgotado o tempo, considera-se **correr**. |
| RN-102 | Ao **perder a conexão**, o jogador tem **60 s** de pausa para reconectar. Depois disso, um **bot conservador** assume (joga a carta mais fraca válida e recusa pedidos de truco). O jogador pode retomar o assento ao voltar. |
| RN-103 | Bots podem ocupar assentos apenas em **mesas amistosas** ou como substitutos temporários; partidas **ranqueadas** exigem 4 humanos. |
| RN-104 | **3 timeouts consecutivos** marcam o jogador como ausente e o bot assume o assento. |
| RN-105 | O jogador que não reconectar em **5 minutos**, ou que sair deliberadamente, é considerado em **abandono**. |
| RN-106 | Em partida ranqueada, o abandono de um jogador **encerra a partida** com vitória para a dupla adversária (o abandonador recebe penalidade extra de ranking; o parceiro, apenas a derrota). |
| RN-107 | Em partida amistosa, o abandono mantém o bot no assento e a partida continua. |
| RN-108 | Mesas inativas (sem partida e sem ação por 15 minutos) são encerradas automaticamente. |

## 9. Comunicação e conduta

| ID | Regra |
|---|---|
| RN-080 | O chat da mesa é **visível a todos** os jogadores e espectadores. Não existe chat privado entre parceiros durante uma partida em andamento (evita combinar cartas fora da vista dos adversários). |
| RN-081 | Mensagens rápidas pré-definidas ("Truco!", "Bora!", "Boa jogada!") estão sempre disponíveis. |
| RN-082 | Mensagens com ofensas, discriminação, spam ou revelação deliberada de cartas de terceiros são passíveis de denúncia e sanção. |
| RN-083 | Combinar jogadas por canais externos (voz, mensageiros) é considerado **conluio** quando detectado; em partidas ranqueadas é passível de sanção. |
| RN-084 | Um mesmo usuário (conta, dispositivo ou IP) **não pode ocupar assentos em duas duplas diferentes** na mesma partida ranqueada. |
| RN-085 | Qualquer jogador pode **silenciar** ou **bloquear** outro; o bloqueio impede convites e entrada na mesma mesa privada. |
| RN-086 | **Espectadores** nunca veem as cartas fechadas dos jogadores em tempo real; veem apenas cartas já jogadas. A visão completa só é liberada no replay. |

## 10. Mesas e matchmaking

| ID | Regra |
|---|---|
| RN-110 | Mesas podem ser **públicas** (listadas no lobby) ou **privadas** (acesso por código/link ou convite). |
| RN-111 | O anfitrião define as configurações da mesa antes da partida: ranqueada ou amistosa, tempo de turno, carta coberta, série e regra de empate total. Após o início, **nenhuma configuração pode ser alterada**. |
| RN-112 | Mesas **ranqueadas** não permitem bots nem alteração de regras (usam o conjunto padrão). |
| RN-113 | O anfitrião pode **expulsar** um jogador antes do início; se o anfitrião sair, o papel passa ao jogador mais antigo na mesa. |
| RN-114 | O **matchmaking rápido** admite entrada **solo** (o sistema forma duplas) ou **em dupla** (dois amigos entram juntos na fila). |
| RN-115 | O matchmaking agrupa jogadores por **faixa de rating**, ampliando a faixa gradualmente conforme o tempo de espera aumenta. |
| RN-116 | Ao formar uma partida, os jogadores têm **15 s** para confirmar presença; quem não confirmar é removido e a fila reabre para a vaga. |
| RN-117 | Em dupla formada pelo sistema, os parceiros são equilibrados de modo que a diferença média de rating entre as duplas seja mínima. |

## 11. Ranking e estatísticas

| ID | Regra |
|---|---|
| RN-120 | Apenas partidas **ranqueadas concluídas** alteram o rating. |
| RN-121 | O rating usa **Elo adaptado a duplas**: a dupla é avaliada pela média dos ratings de seus membros; a variação é aplicada a cada jogador. |
| RN-122 | Novos jogadores iniciam com 1000 pontos e têm rating **provisório** (variação ampliada) nas 10 primeiras partidas ranqueadas. |
| RN-123 | O abandono em partida ranqueada gera **penalidade adicional** de rating. |
| RN-124 | Existem **temporadas** (ex.: trimestrais); ao final, o ranking é arquivado e o rating sofre soft reset. |
| RN-125 | São registradas por jogador: partidas, vitórias, derrotas, taxa de vitória, trucos pedidos, trucos corridos, mãos de onze jogadas, maior sequência de vitórias e parceiros frequentes. |
| RN-126 | O ranking público exibe apenas **apelido** e **avatar**, nunca dados pessoais. |

## 12. Contas, privacidade e moderação

| ID | Regra |
|---|---|
| RN-130 | Cada pessoa deve ter **uma única conta**; o e-mail é único na plataforma. |
| RN-131 | O apelido deve ser **único**, ter de 3 a 20 caracteres e não conter termos ofensivos ou que se passem pela equipe da plataforma. |
| RN-132 | A idade mínima é **13 anos**, com consentimento do responsável para menores, conforme a LGPD *(validar com o jurídico — PA-04)*. |
| RN-133 | A plataforma **não utiliza dinheiro real**; nenhum recurso do jogo pode ser comprado, vendido ou convertido em dinheiro. |
| RN-134 | O usuário pode **excluir a conta** e **exportar seus dados**; após a exclusão, o histórico de partidas é anonimizado, mas os resultados das mesas de terceiros são preservados. |
| RN-135 | Denúncias seguem a escala de sanção: **advertência → silenciamento temporário → suspensão temporária → banimento**. Reincidência e gravidade podem pular etapas. |
| RN-136 | Toda sanção é registrada com motivo, moderador responsável e data, e o usuário pode **contestar** a decisão. |
| RN-137 | Uma conta banida não pode ser recriada com o mesmo e-mail; evasão de banimento é motivo para banimento de novas contas associadas. |
| RN-138 | Jogadores com sanção ativa de silenciamento não podem usar o chat livre, mas podem usar mensagens rápidas. |
