# Requisitos Funcionais

Prioridade (MoSCoW): **M** = Must · **S** = Should · **C** = Could · **W** = Won't (nesta versão).
A coluna **Ref.** aponta para regras de negócio (`RN`) e casos de uso (`UC`) relacionados.

## Sumário

1. [Conta e autenticação](#1-conta-e-autenticação)
2. [Lobby e mesas](#2-lobby-e-mesas)
3. [Matchmaking](#3-matchmaking)
4. [Motor do jogo](#4-motor-do-jogo)
5. [Interface da partida](#5-interface-da-partida)
6. [Truco e aumentos](#6-truco-e-aumentos)
7. [Mão de onze e mão de ferro](#7-mão-de-onze-e-mão-de-ferro)
8. [Conexão, bots e abandono](#8-conexão-bots-e-abandono)
9. [Social e comunicação](#9-social-e-comunicação)
10. [Ranking, estatísticas e histórico](#10-ranking-estatísticas-e-histórico)
11. [Espectador](#11-espectador)
12. [Moderação](#12-moderação)
13. [Administração](#13-administração)
14. [Notificações](#14-notificações)
15. [Ajuda e onboarding](#15-ajuda-e-onboarding)

---

## 1. Conta e autenticação

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-001 | O sistema deve permitir cadastro com e-mail, apelido e senha. | M | RN-130, RN-131, UC-01 |
| RF-002 | O sistema deve enviar e-mail de verificação e só liberar partidas ranqueadas após a confirmação. | M | UC-01 |
| RF-003 | O sistema deve permitir login com e-mail/senha. | M | UC-02 |
| RF-004 | O sistema deve permitir login social com Google. | S | PA-08, UC-02 |
| RF-005 | O sistema deve permitir recuperação de senha por link enviado por e-mail, com validade limitada. | M | UC-03 |
| RF-006 | O sistema deve permitir encerrar a sessão atual e todas as sessões em outros dispositivos. | S | UC-02 |
| RF-007 | O sistema deve permitir editar perfil: apelido, avatar, país/estado e bio curta. | M | RN-131, UC-04 |
| RF-008 | O sistema deve oferecer um catálogo de avatares e permitir upload de imagem com moderação automática. | C | UC-04 |
| RF-009 | O sistema deve permitir excluir a conta e exportar os dados pessoais. | M | RN-134, UC-05 |
| RF-010 | O sistema deve exigir confirmação de idade e coletar consentimento parental quando aplicável. | M | RN-132 |
| RF-011 | O sistema deve registrar aceite dos Termos de Uso e da Política de Privacidade, com versão e data. | M | — |
| RF-012 | O sistema deve permitir entrada como **convidado** (sem cadastro) apenas em mesas amistosas contra bots/amigos. | C | RN-103 |
| RF-013 | O sistema deve bloquear a criação de apelidos duplicados ou que violem a lista de termos proibidos. | M | RN-131 |

## 2. Lobby e mesas

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-020 | O sistema deve exibir o lobby com a lista de mesas públicas em tempo real (assentos ocupados, tipo, configurações). | M | RN-110, UC-06 |
| RF-021 | O sistema deve permitir filtrar mesas por ranqueada/amistosa, tempo de turno e vagas disponíveis. | S | UC-06 |
| RF-022 | O sistema deve permitir criar mesa pública ou privada, definindo: tipo (ranqueada/amistosa), tempo de turno, carta coberta, série e regra de empate total. | M | RN-009, RN-039, RN-111, UC-07 |
| RF-023 | O sistema deve gerar código e link de convite para mesas privadas, com opção de senha. | M | RN-110, UC-08 |
| RF-024 | O sistema deve permitir que o jogador escolha o assento; a dupla é determinada pelos assentos opostos (0-2 e 1-3). | M | RN-002, UC-09 |
| RF-025 | O sistema deve permitir trocar de assento enquanto a partida não iniciou, mediante assento livre ou troca consentida. | S | RN-006 |
| RF-026 | O sistema deve exibir claramente as duas duplas e quem é o parceiro de cada jogador. | M | RN-002 |
| RF-027 | O sistema deve permitir que cada jogador marque "pronto"/"não pronto". | M | RN-007 |
| RF-028 | O sistema deve iniciar a partida automaticamente quando os 4 assentos estiverem ocupados e prontos. | M | RN-007, UC-10 |
| RF-029 | O sistema deve permitir que o anfitrião adicione/remova bots em mesas amistosas. | S | RN-103 |
| RF-030 | O sistema deve permitir que o anfitrião expulse jogadores antes do início. | S | RN-113 |
| RF-031 | O sistema deve transferir automaticamente o papel de anfitrião quando ele sair. | S | RN-113 |
| RF-032 | O sistema deve impedir que o jogador entre em mais de uma mesa/partida simultaneamente. | M | RN-008 |
| RF-033 | O sistema deve encerrar mesas ociosas automaticamente. | S | RN-108 |
| RF-034 | O sistema deve permitir convidar amigos diretamente para a mesa. | S | UC-08 |
| RF-035 | O sistema deve permitir que o jogador reconhecido (sem sanção) entre em uma mesa por link, mesmo sem estar no lobby. | M | UC-08 |

## 3. Matchmaking

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-040 | O sistema deve oferecer fila de partida rápida ranqueada para jogadores solo. | M | RN-114, UC-11 |
| RF-041 | O sistema deve permitir entrar na fila **em dupla** com um amigo, mantendo-os como parceiros. | S | RN-114, UC-11 |
| RF-042 | O sistema deve montar mesas pareando jogadores por faixa de rating e ampliando a faixa com o tempo de espera. | M | RN-115, RN-117 |
| RF-043 | O sistema deve exibir tempo de espera estimado e permitir cancelar a fila. | S | UC-11 |
| RF-044 | O sistema deve solicitar confirmação de presença (aceitar partida) em até 15 s e recompor a fila se alguém não confirmar. | M | RN-116 |
| RF-045 | O sistema deve aplicar penalidade temporária a quem recusar/ignorar repetidamente a confirmação. | C | RN-116 |

## 4. Motor do jogo

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-050 | O sistema deve embaralhar o baralho de 40 cartas no servidor com gerador criptograficamente seguro. | M | RN-010, RN-011 |
| RF-051 | O sistema deve sortear o primeiro carteador e rotacionar a cada mão. | M | RN-020 |
| RF-052 | O sistema deve distribuir 3 cartas por jogador e virar a vira, calculando a manilha. | M | RN-013 a RN-016 |
| RF-053 | O sistema deve enviar a cada cliente apenas as cartas a que aquele jogador tem direito de ver. | M | RN-021, RN-023 |
| RF-054 | O sistema deve validar toda jogada (vez do jogador, carta pertencente à mão, ausência de pedido pendente). | M | RN-037 |
| RF-055 | O sistema deve calcular o vencedor de cada vaza, inclusive empates e empate entre parceiros. | M | RN-032, RN-033 |
| RF-056 | O sistema deve determinar o vencedor da mão segundo a tabela de resolução e encerrá-la antecipadamente quando definido. | M | RN-036, RN-038a–g |
| RF-057 | O sistema deve determinar quem inicia a próxima vaza. | M | RN-034 |
| RF-058 | O sistema deve atualizar o placar a cada mão encerrada e encerrar a partida ao chegar a 12. | M | RN-052 a RN-054, RN-070 |
| RF-059 | O sistema deve suportar a regra opcional de carta coberta quando habilitada na mesa. | C | RN-039 |
| RF-060 | O sistema deve suportar série melhor de 3 partidas quando habilitada. | C | RN-009, RN-071 |
| RF-061 | O sistema deve persistir o estado da partida a cada evento, permitindo recuperação após falhas. | M | RNF-040 |
| RF-062 | O sistema deve registrar todos os eventos da partida (embaralhamento/semente, jogadas, pedidos, respostas, timeouts) em ordem, para auditoria e replay. | M | RN-055, RN-073 |
| RF-063 | O sistema deve garantir idempotência: eventos duplicados ou fora de ordem enviados pelo cliente não podem alterar o estado duas vezes. | M | RNF-025 |
| RF-064 | O sistema deve permitir revanche mediante aceite dos 4 jogadores. | S | RN-072 |

## 5. Interface da partida

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-070 | A tela deve exibir a mesa com os 4 jogadores posicionados (jogador embaixo, parceiro em frente, adversários nas laterais). | M | RN-002 |
| RF-071 | A tela deve exibir a mão do jogador, a vira, a manilha da mão e as cartas jogadas na vaza atual. | M | — |
| RF-072 | A tela deve exibir o placar das duas duplas, o valor atual da mão, o carteador e o resultado de cada vaza já disputada. | M | — |
| RF-073 | A tela deve destacar de quem é a vez, com contagem regressiva visível. | M | RN-100 |
| RF-074 | A tela deve permitir jogar uma carta por clique/toque ou arraste, com confirmação opcional para evitar toques acidentais no mobile. | M | UC-12 |
| RF-075 | A tela deve exibir botões contextuais de Truco/Seis/Nove/Doze apenas quando permitido. | M | RN-042 a RN-050 |
| RF-076 | A tela deve exibir animações e sons de distribuição, jogada, truco e fim de mão, com opção de desativá-los. | S | — |
| RF-077 | A tela deve manter um histórico recolhível da mão atual (vazas, pedidos e respostas). | S | RN-055 |
| RF-078 | A tela deve ser responsiva e utilizável em telas a partir de 360 px de largura, em modo retrato e paisagem. | M | RNF-050 |
| RF-079 | A tela deve exibir um indicador de conexão (latência/ reconectando). | S | RN-102 |
| RF-080 | A tela deve exibir um resumo ao fim da partida (placar, mãos, estatísticas, variação de rating). | M | RN-070, RN-121 |
| RF-081 | A tela deve permitir ao jogador consultar a ordem de força das cartas e a tabela de manilhas durante a partida. | S | RN-012, RN-014 |

## 6. Truco e aumentos

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-090 | O sistema deve permitir pedir Truco, Seis, Nove e Doze conforme a escada de valores. | M | RN-041, UC-13 |
| RF-091 | O sistema deve restringir o pedido ao jogador na vez (ou durante a resposta a um pedido). | M | RN-042 |
| RF-092 | O sistema deve impedir que a mesma dupla peça duas vezes seguidas. | M | RN-043 |
| RF-093 | O sistema deve exibir o pedido a todos os jogadores com destaque visual e sonoro. | M | UC-13 |
| RF-094 | O sistema deve permitir que qualquer jogador da dupla adversária responda: aceitar, correr ou aumentar. | M | RN-044, UC-14 |
| RF-095 | O sistema deve processar a primeira resposta recebida e descartar a do outro jogador da dupla, informando-o. | M | RN-044 |
| RF-096 | O sistema deve calcular e aplicar os pontos de cada resposta (aceite, corrida ou aumento). | M | RN-045 a RN-047 |
| RF-097 | O sistema deve suspender os timers de jogada durante o pedido pendente e aplicar o timer de resposta. | M | RN-048, RN-101 |
| RF-098 | O sistema deve considerar "correr" quando o tempo de resposta esgotar. | M | RN-101 |
| RF-099 | O sistema deve bloquear pedidos de aumento nas mãos de onze e de ferro e quando a mão já vale 12. | M | RN-049, RN-050 |

## 7. Mão de onze e mão de ferro

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-100 | O sistema deve detectar automaticamente a mão de onze e a mão de ferro ao início de cada mão. | M | RN-060, RN-065 |
| RF-101 | Na mão de onze, o sistema deve exibir a cada jogador da dupla com 11 pontos suas cartas e as do parceiro. | M | RN-061, UC-15 |
| RF-102 | O sistema deve oferecer à dupla de 11 pontos a votação "jogar/correr" e processar o consenso. | M | RN-062, UC-15 |
| RF-103 | O sistema deve aplicar 1 ponto ao adversário quando a dupla correr e fixar o valor em 3 quando jogar. | M | RN-063, RN-064 |
| RF-104 | Na mão de ferro, o sistema deve ocultar as cartas do próprio jogador e permitir escolher por posição. | M | RN-065, UC-16 |
| RF-105 | O sistema deve revelar a carta apenas após ser jogada na mão de ferro. | M | RN-065 |
| RF-106 | O sistema deve exibir um aviso de destaque ao iniciar mão de onze ou de ferro. | S | — |

## 8. Conexão, bots e abandono

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-110 | O sistema deve detectar desconexões por *heartbeat* e notificar os demais jogadores. | M | RN-102 |
| RF-111 | O sistema deve permitir reconexão ao mesmo assento e restaurar o estado atual da partida (mão, placar, pedidos pendentes). | M | RN-102, UC-17 |
| RF-112 | O sistema deve pausar o jogo por até 60 s na desconexão e, depois disso, acionar bot substituto. | M | RN-102 |
| RF-113 | O sistema deve devolver o assento ao jogador que reconectar enquanto a partida durar, na próxima oportunidade segura (início da vaza). | S | RN-102 |
| RF-114 | O sistema deve executar a jogada automática por timeout e contar timeouts consecutivos. | M | RN-100, RN-104 |
| RF-115 | O sistema deve permitir que o jogador abandone a partida mediante confirmação, informando as penalidades. | M | RN-105, UC-18 |
| RF-116 | O sistema deve encerrar partidas ranqueadas com derrota por abandono e aplicar penalidade extra ao responsável. | M | RN-106 |
| RF-117 | O sistema deve manter o bot na mesa em partidas amistosas após abandono. | S | RN-107 |
| RF-118 | O bot deve jogar com estratégia básica válida (jogada legal, resposta a truco por heurística simples), sem acesso a cartas dos adversários. | S | RN-103 |
| RF-119 | O sistema deve oferecer bots em níveis de dificuldade (fácil, médio, difícil) para treino. | C | — |

## 9. Social e comunicação

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-120 | O sistema deve oferecer chat de mesa visível a todos os participantes. | M | RN-080 |
| RF-121 | O sistema deve oferecer mensagens rápidas e emotes predefinidos. | M | RN-081 |
| RF-122 | O sistema deve filtrar termos ofensivos no chat e aplicar limite de mensagens por tempo (rate limit). | M | RN-082 |
| RF-123 | O sistema deve permitir silenciar e bloquear jogadores. | M | RN-085, UC-19 |
| RF-124 | O sistema deve permitir enviar, aceitar e remover pedidos de amizade. | S | UC-20 |
| RF-125 | O sistema deve exibir a lista de amigos com status (online, em partida, offline). | S | UC-20 |
| RF-126 | O sistema deve permitir convidar amigos para mesas e para fila em dupla. | S | RF-034, RF-041 |
| RF-127 | O sistema deve permitir mensagens diretas entre amigos fora de partidas. | C | RN-080 |
| RF-128 | O sistema deve permitir denunciar jogadores (conduta, conluio, nome ofensivo), anexando automaticamente o contexto (chat e eventos da partida). | M | UC-21 |
| RF-129 | O sistema deve limitar o uso de chat livre a contas verificadas. | S | RN-138 |

## 10. Ranking, estatísticas e histórico

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-130 | O sistema deve calcular e atualizar o rating dos jogadores ao fim das partidas ranqueadas. | M | RN-120, RN-121 |
| RF-131 | O sistema deve aplicar rating provisório às primeiras partidas. | S | RN-122 |
| RF-132 | O sistema deve exibir ranking geral, por temporada e entre amigos. | M | RN-124, UC-22 |
| RF-133 | O sistema deve exibir o perfil público com rating, vitórias, derrotas e conquistas. | M | RN-125, RN-126 |
| RF-134 | O sistema deve exibir estatísticas detalhadas: trucos pedidos/corridos, mãos de onze, parceiros frequentes, sequência de vitórias. | S | RN-125 |
| RF-135 | O sistema deve manter o histórico de partidas do jogador com data, parceiro, adversários e resultado. | M | UC-23 |
| RF-136 | O sistema deve permitir assistir ao **replay** de uma partida concluída (para participantes), revelando as cartas de todos ao final. | S | RN-086, UC-23 |
| RF-137 | O sistema deve permitir compartilhar o link de um replay. | C | UC-23 |
| RF-138 | O sistema deve conceder conquistas (ex.: "Zap decisivo", "Virada de 0 a 11", "10 vitórias seguidas"). | C | — |
| RF-139 | O sistema deve encerrar temporadas e arquivar o ranking. | S | RN-124 |

## 11. Espectador

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-140 | O sistema deve permitir assistir a partidas públicas em andamento sem ocupar assento. | C | UC-24 |
| RF-141 | O sistema deve exibir ao espectador apenas informações públicas (placar, cartas jogadas, pedidos), nunca as cartas fechadas. | C | RN-086 |
| RF-142 | O sistema deve permitir ao anfitrião desabilitar espectadores em sua mesa. | C | RN-110 |
| RF-143 | O sistema deve limitar o número de espectadores por mesa. | C | RNF-010 |

## 12. Moderação

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-150 | O sistema deve disponibilizar fila de denúncias para moderadores, com filtros por tipo, gravidade e status. | M | UC-25 |
| RF-151 | O sistema deve permitir ao moderador ver o contexto da denúncia: chat, eventos da partida e histórico do denunciado. | M | UC-25 |
| RF-152 | O sistema deve permitir aplicar advertência, silenciamento, suspensão e banimento, com motivo e prazo. | M | RN-135, RN-136 |
| RF-153 | O sistema deve notificar o usuário sobre sanções e permitir contestação. | M | RN-136 |
| RF-154 | O sistema deve registrar todas as ações de moderação em log imutável. | M | RNF-033 |
| RF-155 | O sistema deve sinalizar automaticamente padrões suspeitos de conluio (mesmas contas/IPs em duplas, jogadas anômalas recorrentes). | S | RN-083, RN-084 |
| RF-156 | O sistema deve impedir a recriação de contas banidas. | S | RN-137 |

## 13. Administração

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-160 | O sistema deve permitir ao administrador gerenciar moderadores e permissões (perfis de acesso). | M | UC-26 |
| RF-161 | O sistema deve permitir configurar parâmetros globais (timeouts, janelas de reconexão, listas de termos proibidos, K-factor do rating). | S | UC-26 |
| RF-162 | O sistema deve exibir painel com métricas: usuários online, mesas ativas, partidas/hora, tempo médio de espera, taxa de abandono. | S | UC-26 |
| RF-163 | O sistema deve permitir encerrar uma mesa ou partida em caso de problema técnico, definindo o tratamento do ranking. | S | UC-26 |
| RF-164 | O sistema deve permitir publicar comunicados e manutenção programada visíveis a todos. | C | RF-170 |

## 14. Notificações

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-170 | O sistema deve exibir notificações no app (convite para mesa, amizade, partida pronta, sanção). | M | — |
| RF-171 | O sistema deve enviar e-mails transacionais (verificação, recuperação de senha, sanção, exclusão de conta). | M | RF-002, RF-005 |
| RF-172 | O sistema deve permitir ao usuário configurar preferências de notificação. | S | — |
| RF-173 | O sistema deve suportar notificações push web para convites e partida encontrada. | C | — |

## 15. Ajuda e onboarding

| ID | Requisito | Prior. | Ref. |
|---|---|---|---|
| RF-180 | O sistema deve oferecer página de regras do Truco Paulista (ordem das cartas, manilhas, pontuação, mão de onze/ferro). | M | RN-010 a RN-070 |
| RF-181 | O sistema deve oferecer tutorial interativo contra bots para novos jogadores. | S | RF-118 |
| RF-182 | O sistema deve oferecer FAQ, canal de suporte e formulário de contato. | S | — |
| RF-183 | O sistema deve permitir consulta ao código de conduta antes da primeira partida. | M | RN-082 |
