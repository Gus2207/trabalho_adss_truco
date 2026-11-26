# Plataforma Web de Truco Paulista — Visão Geral

> Documentação de especificação do produto. Este arquivo é o ponto de entrada; os demais detalham regras, requisitos e casos de uso.

## 1. Documentos

| Arquivo | Conteúdo |
|---|---|
| `00-visao-geral.md` | Escopo, glossário, atores, premissas e pontos em aberto |
| `01-regras-de-negocio.md` | Regras do jogo (RN-xxx) e regras da plataforma |
| `02-requisitos-funcionais.md` | Requisitos funcionais (RF-xxx) por módulo, com prioridade |
| `03-requisitos-nao-funcionais.md` | Requisitos não funcionais (RNF-xxx) com métricas |
| `04-casos-de-uso.md` | Diagrama de casos de uso e especificação detalhada (UC-xxx) |

## 2. Objetivo do produto

Permitir que quatro pessoas joguem **Truco Paulista em duplas** pelo navegador (desktop e mobile), em tempo real, com mesas públicas e privadas, matchmaking, ranking, chat e moderação.

## 3. Escopo

### 3.1 Dentro do escopo (v1)
- Partidas em duplas (2 x 2) em tempo real, com todas as regras do Truco Paulista.
- Cadastro, autenticação e perfil.
- Lobby, criação de mesas, convites e matchmaking.
- Chat de mesa e mensagens rápidas.
- Amigos, denúncias e moderação.
- Ranking, estatísticas, histórico e replay de partidas.
- Bots para completar mesas amistosas e substituir jogadores desconectados.

### 3.2 Fora do escopo (v1)
- Apostas com dinheiro real ou qualquer item conversível em dinheiro.
- Variantes de truco (Mineiro, Gaúcho, Truco de 2 jogadores).
- Aplicativos nativos (iOS/Android).
- Transmissão ao vivo e torneios com premiação.
- Sinais secretos entre parceiros (candidato a v2).

## 4. Atores

| Ator | Descrição |
|---|---|
| **Visitante** | Pessoa não autenticada. Pode ver lobby público, regras e ranking. |
| **Jogador** | Usuário autenticado. Pode criar/entrar em mesas e jogar. |
| **Anfitrião** | Jogador que criou a mesa; tem poderes extras sobre ela. |
| **Espectador** | Jogador que assiste a uma partida da qual não participa. |
| **Moderador** | Trata denúncias e aplica sanções. |
| **Administrador** | Configura a plataforma e gerencia moderadores. |
| **Sistema** | Ator interno (timers, bots, cálculo de ranking, notificações). |

## 5. Glossário

| Termo | Definição |
|---|---|
| **Partida** | Disputa entre duas duplas até uma delas atingir 12 pontos. |
| **Mão** (ou rodada) | Conjunto de até 3 vazas que distribui pontos à dupla vencedora. |
| **Vaza** | Cada ciclo em que os 4 jogadores jogam uma carta; a mais forte vence. |
| **Dupla** | Time de 2 jogadores parceiros, sentados frente a frente. |
| **Carteador** | Jogador que embaralha e distribui as cartas na mão. |
| **Mão (jogador)** | Primeiro jogador a jogar na mão (o seguinte ao carteador). |
| **Vira** | Carta virada após a distribuição; define a manilha. |
| **Manilha** | Carta mais forte da mão, definida pela vira. |
| **Truco / Seis / Nove / Doze** | Pedidos de aumento do valor da mão (3, 6, 9 e 12 pontos). |
| **Correr** | Recusar um pedido de aumento, entregando os pontos à dupla que pediu. |
| **Embuchar / empate** | Vaza em que as cartas mais fortes têm o mesmo valor entre duplas diferentes. |
| **Mão de onze** | Mão em que uma dupla tem 11 pontos e a outra menos que 11. |
| **Mão de ferro** | Mão em que ambas as duplas têm 11 pontos. |
| **Carta coberta** | Carta jogada virada para baixo; não tem força (regra opcional). |
| **Mesa** | Sala virtual com 4 assentos onde ocorre uma partida. |

## 6. Premissas

1. O **servidor é a única fonte de verdade** do estado do jogo; o cliente apenas exibe e envia intenções.
2. O Truco possui variações regionais. Pontos que variam entre grupos de jogadores são tratados como **regras configuráveis** na criação da mesa, com um valor padrão definido (marcadas como *configurável* em `01-regras-de-negocio.md`).
3. A plataforma não opera apostas; qualquer moeda virtual não tem valor monetário.
4. O idioma inicial é português do Brasil (pt-BR).
5. Todas as mesas têm exatamente 4 assentos (2 duplas); não há modo com número diferente de jogadores.

## 7. Pontos em aberto (decidir com o time/negócio)

| # | Questão | Padrão adotado |
|---|---|---|
| PA-01 | Todas as 3 vazas empatadas: quem pontua? | Dupla do jogador "mão" (configurável) |
| PA-02 | Carta coberta habilitada? | Desabilitada por padrão |
| PA-03 | Quem responde ao truco dentro da dupla adversária? | O primeiro a responder (qualquer um dos dois) |
| PA-04 | Idade mínima para cadastro | 13 anos, com consentimento parental conforme LGPD (validar com jurídico) |
| PA-05 | Haverá moeda virtual/fichas? | Não na v1 |
| PA-06 | Modelo de rating | Elo adaptado a duplas (alternativa: Glicko-2) |
| PA-07 | Revelar cartas dos parceiros na mão de onze | Sim, apenas para a dupla com 11 pontos |
| PA-08 | Provedores de login social | Google (v1); demais a avaliar |

## 8. Convenção de identificadores

- `RN-xxx` regra de negócio · `RF-xxx` requisito funcional · `RNF-xxx` requisito não funcional · `UC-xxx` caso de uso.
- Prioridade segue MoSCoW: **M** (Must), **S** (Should), **C** (Could), **W** (Won't nesta versão).
