# Casos de Uso

## Sumário

1. [Atores](#1-atores)
2. [Visão geral (diagrama)](#2-visão-geral-diagrama)
3. [Catálogo de casos de uso](#3-catálogo-de-casos-de-uso)
4. [Especificação detalhada](#4-especificação-detalhada)
5. [Matriz de rastreabilidade](#5-matriz-de-rastreabilidade)

---

## 1. Atores

| Ator | Papel |
|---|---|
| Visitante | Não autenticado |
| Jogador | Usuário autenticado; pode ser **Anfitrião** (criador da mesa) |
| Espectador | Jogador assistindo a uma partida |
| Moderador | Trata denúncias e aplica sanções |
| Administrador | Configura a plataforma |
| Sistema | Timers, bots, matchmaking, ranking, notificações |

## 2. Visão geral (diagrama)

```mermaid
flowchart LR
    V([Visitante])
    J([Jogador])
    A([Anfitrião])
    E([Espectador])
    M([Moderador])
    AD([Administrador])
    S([Sistema])

    subgraph Conta
        UC01[UC-01 Cadastrar-se]
        UC02[UC-02 Autenticar-se]
        UC03[UC-03 Recuperar senha]
        UC04[UC-04 Gerenciar perfil]
        UC05[UC-05 Excluir conta / exportar dados]
    end

    subgraph Mesas
        UC06[UC-06 Navegar no lobby]
        UC07[UC-07 Criar mesa]
        UC08[UC-08 Convidar para mesa]
        UC09[UC-09 Entrar e escolher assento]
        UC10[UC-10 Iniciar partida]
        UC11[UC-11 Partida rápida]
    end

    subgraph Partida
        UC12[UC-12 Jogar carta]
        UC13[UC-13 Pedir truco / aumento]
        UC14[UC-14 Responder pedido]
        UC15[UC-15 Decidir mão de onze]
        UC16[UC-16 Jogar mão de ferro]
        UC17[UC-17 Reconectar à partida]
        UC18[UC-18 Abandonar partida]
        UC27[UC-27 Encerrar mão e pontuar]
        UC28[UC-28 Encerrar partida]
    end

    subgraph Social
        UC19[UC-19 Silenciar / bloquear]
        UC20[UC-20 Gerenciar amigos]
        UC21[UC-21 Denunciar jogador]
        UC29[UC-29 Conversar no chat]
    end

    subgraph Histórico
        UC22[UC-22 Ver ranking]
        UC23[UC-23 Ver histórico e replay]
        UC24[UC-24 Assistir partida]
    end

    subgraph Gestão
        UC25[UC-25 Tratar denúncia]
        UC26[UC-26 Administrar plataforma]
    end

    V --> UC01 & UC02 & UC06 & UC22
    J --> UC03 & UC04 & UC05 & UC07 & UC09 & UC11 & UC12 & UC13 & UC14 & UC15 & UC16 & UC17 & UC18 & UC19 & UC20 & UC21 & UC23 & UC29
    A --> UC07 & UC08 & UC10
    E --> UC24
    M --> UC25
    AD --> UC26
    S --> UC27 & UC28
    UC13 -. include .-> UC14
    UC12 -. include .-> UC27
    UC27 -. include .-> UC28
    UC15 -. extend .-> UC12
    UC16 -. extend .-> UC12
```

## 3. Catálogo de casos de uso

| ID | Nome | Ator principal | Prior. |
|---|---|---|---|
| UC-01 | Cadastrar-se | Visitante | M |
| UC-02 | Autenticar-se | Visitante/Jogador | M |
| UC-03 | Recuperar senha | Visitante | M |
| UC-04 | Gerenciar perfil | Jogador | M |
| UC-05 | Excluir conta / exportar dados | Jogador | M |
| UC-06 | Navegar no lobby | Visitante/Jogador | M |
| UC-07 | Criar mesa | Jogador (Anfitrião) | M |
| UC-08 | Convidar para mesa | Anfitrião | M |
| UC-09 | Entrar na mesa e escolher assento | Jogador | M |
| UC-10 | Iniciar partida | Sistema/Anfitrião | M |
| UC-11 | Entrar na partida rápida (matchmaking) | Jogador | M |
| UC-12 | Jogar carta | Jogador | M |
| UC-13 | Pedir truco / aumento | Jogador | M |
| UC-14 | Responder pedido de truco | Jogador | M |
| UC-15 | Decidir mão de onze | Jogador | M |
| UC-16 | Jogar mão de ferro | Jogador | M |
| UC-17 | Reconectar à partida | Jogador | M |
| UC-18 | Abandonar partida | Jogador | M |
| UC-19 | Silenciar / bloquear jogador | Jogador | M |
| UC-20 | Gerenciar amigos | Jogador | S |
| UC-21 | Denunciar jogador | Jogador | M |
| UC-22 | Ver ranking | Visitante/Jogador | M |
| UC-23 | Ver histórico e replay | Jogador | S |
| UC-24 | Assistir partida | Espectador | C |
| UC-25 | Tratar denúncia | Moderador | M |
| UC-26 | Administrar plataforma | Administrador | S |
| UC-27 | Encerrar mão e pontuar | Sistema | M |
| UC-28 | Encerrar partida e atualizar ranking | Sistema | M |
| UC-29 | Conversar no chat da mesa | Jogador | M |

---

## 4. Especificação detalhada

### UC-01 — Cadastrar-se

| Campo | Descrição |
|---|---|
| **Ator** | Visitante |
| **Pré-condições** | Visitante não autenticado |
| **Pós-condições** | Conta criada (e-mail pendente de verificação); e-mail de verificação enviado |
| **Regras** | RN-130, RN-131, RN-132 |

**Fluxo principal**
1. O visitante acessa "Criar conta".
2. Informa e-mail, apelido, senha e data de nascimento.
3. O sistema valida formato, unicidade de e-mail e apelido, política de senha e idade mínima.
4. O visitante aceita os Termos de Uso e a Política de Privacidade.
5. O sistema cria a conta, registra o aceite e envia o e-mail de verificação.
6. O sistema exibe confirmação e redireciona ao lobby com acesso limitado (sem ranqueadas).

**Fluxos alternativos**
- **A1 — Menor de idade:** no passo 3, se a idade for inferior a 18, o sistema solicita consentimento do responsável (RN-132) e mantém a conta pendente até a confirmação.
- **A2 — Cadastro via Google:** o visitante escolhe "Continuar com Google"; o sistema pré-preenche o e-mail e solicita apenas apelido e aceite.

**Exceções**
- **E1 — E-mail ou apelido já em uso:** o sistema exibe erro e mantém o formulário preenchido.
- **E2 — Apelido ofensivo/proibido:** o sistema rejeita e sugere alternativas.
- **E3 — Senha fraca:** o sistema indica os critérios não atendidos.

---

### UC-02 — Autenticar-se

| Campo | Descrição |
|---|---|
| **Ator** | Visitante |
| **Pré-condições** | Conta existente e não banida |
| **Pós-condições** | Sessão ativa |
| **Regras** | RN-135, RN-137 |

**Fluxo principal**
1. O visitante informa e-mail e senha.
2. O sistema valida as credenciais e o status da conta.
3. O sistema cria a sessão e redireciona ao lobby.
4. Se o jogador tiver partida em andamento, o sistema oferece **retornar à partida** (UC-17).

**Fluxos alternativos**
- **A1 — Login social:** o visitante escolhe Google e autoriza; o sistema associa à conta existente pelo e-mail.
- **A2 — 2FA obrigatório (moderador/admin):** o sistema solicita o segundo fator antes de criar a sessão.

**Exceções**
- **E1 — Credenciais inválidas:** mensagem genérica; contador de tentativas incrementado; CAPTCHA após limite.
- **E2 — Conta suspensa/banida:** o sistema informa o motivo e o prazo e oferece contestação.
- **E3 — E-mail não verificado:** acesso permitido apenas a modo amistoso, com lembrete de verificação.

---

### UC-07 — Criar mesa

| Campo | Descrição |
|---|---|
| **Ator** | Jogador (torna-se Anfitrião) |
| **Pré-condições** | Autenticado; não está em outra mesa/partida; sem sanção que impeça jogar |
| **Pós-condições** | Mesa criada com o anfitrião no assento 0 |
| **Regras** | RN-008, RN-009, RN-039, RN-110, RN-111, RN-112 |

**Fluxo principal**
1. O jogador seleciona "Criar mesa".
2. Escolhe visibilidade (pública/privada) e tipo (ranqueada/amistosa).
3. Ajusta, se amistosa, as opções: tempo de turno, carta coberta, série e regra de empate total.
4. O sistema valida e cria a mesa; gera código/link se privada.
5. O sistema posiciona o anfitrião e exibe a sala de espera com 3 assentos livres.

**Fluxos alternativos**
- **A1 — Mesa ranqueada:** o sistema fixa as regras padrão (RN-112) e desabilita as opções do passo 3.
- **A2 — Definir senha:** em mesa privada, o anfitrião define uma senha opcional.

**Exceções**
- **E1 — Jogador já em partida:** o sistema nega a criação e oferece retornar à partida ativa.
- **E2 — Conta não verificada tentando criar ranqueada:** o sistema pede verificação do e-mail.

---

### UC-08 — Convidar para mesa

| Campo | Descrição |
|---|---|
| **Ator** | Anfitrião |
| **Pré-condições** | Mesa criada e com vaga livre |
| **Pós-condições** | Convite enviado (link, código ou notificação a amigo) |
| **Regras** | RN-085, RN-110 |

**Fluxo principal**
1. O anfitrião abre "Convidar".
2. O sistema exibe o link/código e a lista de amigos online.
3. O anfitrião seleciona amigos ou copia o link.
4. O sistema envia a notificação aos amigos selecionados.
5. O convidado aceita e é conduzido ao UC-09.

**Exceções**
- **E1 — Convidado bloqueou o anfitrião:** o convite não é entregue e o anfitrião não é informado do motivo.
- **E2 — Convidado em partida:** o sistema exibe "indisponível".
- **E3 — Convite expirado/mesa cheia:** o sistema informa e sugere o lobby.

---

### UC-09 — Entrar na mesa e escolher assento

| Campo | Descrição |
|---|---|
| **Ator** | Jogador |
| **Pré-condições** | Autenticado; mesa com vaga; não bloqueado pelo anfitrião |
| **Pós-condições** | Jogador alocado em um assento, definindo sua dupla |
| **Regras** | RN-002, RN-006, RN-008, RN-113 |

**Fluxo principal**
1. O jogador seleciona uma mesa (lobby, link ou convite).
2. O sistema valida acesso (senha, vaga, sanções, bloqueios).
3. O sistema exibe os assentos livres e as duplas (0-2 e 1-3).
4. O jogador escolhe o assento; o sistema o associa à dupla e notifica os demais.
5. O jogador marca "pronto".

**Fluxos alternativos**
- **A1 — Trocar de assento:** se o assento destino estiver livre, a troca é imediata; se ocupado, o sistema solicita consentimento do ocupante.
- **A2 — Sair da mesa:** o jogador deixa o assento; se era o anfitrião, aplica-se RN-113.

**Exceções**
- **E1 — Assento tomado simultaneamente:** o sistema informa e atualiza os assentos disponíveis.
- **E2 — Senha incorreta:** o sistema nega a entrada após o limite de tentativas.

---

### UC-10 — Iniciar partida

| Campo | Descrição |
|---|---|
| **Ator** | Sistema (disparado pelos jogadores) |
| **Pré-condições** | 4 assentos ocupados e todos prontos |
| **Pós-condições** | Partida criada, placar 0 x 0, primeiro carteador sorteado, primeira mão distribuída |
| **Regras** | RN-007, RN-011, RN-020, RN-111 |

**Fluxo principal**
1. O sistema detecta os 4 jogadores prontos e inicia contagem de 5 s.
2. O sistema trava as configurações da mesa.
3. O sistema sorteia o carteador e inicia a primeira mão (embaralha, distribui, vira e calcula a manilha).
4. O sistema envia a cada jogador o estado inicial personalizado (apenas suas cartas).
5. O sistema inicia o timer do primeiro jogador (UC-12).

**Fluxos alternativos**
- **A1 — Jogador desmarca "pronto" na contagem:** o sistema cancela o início.
- **A2 — Mesa com bots:** o sistema inicia normalmente, tratando os bots como prontos.

---

### UC-11 — Entrar na partida rápida (matchmaking)

| Campo | Descrição |
|---|---|
| **Ator** | Jogador |
| **Pré-condições** | Autenticado e com e-mail verificado; fora de partida |
| **Pós-condições** | Partida ranqueada formada com 4 jogadores |
| **Regras** | RN-112, RN-114 a RN-117 |

**Fluxo principal**
1. O jogador seleciona "Partida rápida" e escolhe entrar **sozinho** ou **em dupla**.
2. O sistema coloca o jogador (ou a dupla) na fila e exibe o tempo de espera.
3. O sistema agrupa 4 jogadores na faixa de rating, equilibra as duplas e cria a mesa.
4. O sistema solicita confirmação de presença (15 s).
5. Com os 4 confirmados, a partida inicia (UC-10).

**Fluxos alternativos**
- **A1 — Entrada em dupla:** o jogador convida um amigo; ambos entram juntos e permanecem parceiros.
- **A2 — Cancelamento:** o jogador sai da fila a qualquer momento antes da confirmação.
- **A3 — Expansão da faixa:** com o aumento do tempo de espera, o sistema amplia a faixa de rating.

**Exceções**
- **E1 — Alguém não confirma:** o sistema remove o infrator, devolve os demais à fila com prioridade e aplica penalidade progressiva ao ausente.

---

### UC-12 — Jogar carta

| Campo | Descrição |
|---|---|
| **Ator** | Jogador |
| **Pré-condições** | Partida em andamento; é a vez do jogador; sem pedido de truco pendente |
| **Pós-condições** | Carta registrada na vaza; vez passada ao próximo; vaza e/ou mão resolvidas quando aplicável |
| **Regras** | RN-030 a RN-039 |

**Fluxo principal**
1. O sistema destaca a vez do jogador e inicia o timer (30 s).
2. O jogador seleciona uma carta de sua mão.
3. O cliente envia a intenção de jogada; o sistema valida (vez, posse da carta, ausência de pedido pendente — RN-037).
4. O sistema registra a carta, remove-a da mão do jogador e difunde o evento a todos.
5. Se for a 4ª carta da vaza, o sistema resolve a vaza (RN-032, RN-033) e define quem inicia a próxima (RN-034).
6. Se o resultado da mão estiver definido, o sistema executa UC-27; caso contrário, passa a vez.

**Fluxos alternativos**
- **A1 — Pedir truco antes de jogar:** o jogador aciona UC-13 em vez de jogar.
- **A2 — Carta coberta (se habilitada):** a partir da 2ª vaza, o jogador escolhe "jogar coberta"; o sistema registra a carta sem força (RN-039).
- **A3 — Timeout:** o tempo se esgota; o sistema joga a carta mais fraca e registra o timeout (RN-100, RN-104).
- **A4 — Mão de onze/ferro:** aplicam-se UC-15 / UC-16 antes da primeira jogada.

**Exceções**
- **E1 — Jogada fora de vez ou carta inválida:** o sistema rejeita sem alterar o estado e devolve o estado atual ao cliente.
- **E2 — Evento duplicado:** o sistema ignora a repetição (idempotência).
- **E3 — Pedido pendente:** o sistema rejeita a jogada e informa que há truco aguardando resposta.

---

### UC-13 — Pedir truco / aumento

| Campo | Descrição |
|---|---|
| **Ator** | Jogador |
| **Pré-condições** | É a vez do jogador (ou está respondendo a um pedido); a mão não é de onze/ferro; a mão vale menos de 12; sua dupla não fez o último pedido |
| **Pós-condições** | Pedido pendente registrado; jogo suspenso aguardando resposta |
| **Regras** | RN-041 a RN-043, RN-048 a RN-051 |

**Fluxo principal**
1. O jogador aciona o botão do próximo degrau (Truco, Seis, Nove ou Doze).
2. O sistema valida as pré-condições.
3. O sistema registra o pedido, suspende o timer de jogada e inicia o timer de resposta (20 s).
4. O sistema notifica os 4 jogadores com destaque visual/sonoro.
5. A dupla adversária segue para UC-14.

**Exceções**
- **E1 — Botão indisponível/violação de regra:** o sistema rejeita e explica o motivo ("sua dupla já pediu", "mão de onze", etc.).
- **E2 — Pedido simultâneo dos dois lados:** o sistema processa o primeiro recebido e rejeita o segundo.

---

### UC-14 — Responder pedido de truco

| Campo | Descrição |
|---|---|
| **Ator** | Jogador (dupla adversária ao pedido) |
| **Pré-condições** | Pedido pendente |
| **Pós-condições** | Valor da mão atualizado (aceite/aumento) ou mão encerrada (corrida) |
| **Regras** | RN-044 a RN-047, RN-101 |

**Fluxo principal**
1. O sistema apresenta aos dois jogadores da dupla as opções: **Aceitar**, **Correr**, **Aumentar**.
2. Um dos jogadores escolhe **Aceitar**.
3. O sistema aceita a primeira resposta recebida, informa ao parceiro que a decisão foi tomada e atualiza o valor da mão.
4. O sistema retoma o jogo e devolve a vez ao jogador que a detinha.

**Fluxos alternativos**
- **A1 — Correr:** o sistema encerra a mão; a dupla que pediu recebe o valor anterior (RN-046); executa-se UC-27 (sem resolução de vazas).
- **A2 — Aumentar:** o sistema registra o aceite do valor atual e abre um novo pedido pendente para a dupla que pediu (retorna ao passo 1 com os papéis invertidos; RN-047).
- **A3 — Timeout:** o tempo se esgota; o sistema considera **Correr** (RN-101).

**Exceções**
- **E1 — Respostas simultâneas dos dois parceiros:** o sistema processa a primeira e descarta a segunda com aviso.
- **E2 — Desconexão de ambos os jogadores da dupla:** aplica-se UC-17/RN-102 antes de expirar o timer de resposta (o timer é pausado durante a pausa de reconexão).

---

### UC-15 — Decidir mão de onze

| Campo | Descrição |
|---|---|
| **Ator** | Jogador (dupla com 11 pontos) |
| **Pré-condições** | Uma dupla com 11 pontos e a outra com menos de 11; cartas distribuídas |
| **Pós-condições** | Mão jogada valendo 3 pontos ou encerrada com 1 ponto ao adversário |
| **Regras** | RN-060 a RN-064, RN-068 |

**Fluxo principal**
1. O sistema identifica a mão de onze e exibe aviso a todos.
2. O sistema mostra a cada jogador da dupla de 11 as suas cartas **e as do parceiro**.
3. Cada jogador vota "Jogar" ou "Correr"; os jogadores podem ver o voto do parceiro.
4. Ambos votam "Jogar": o sistema fixa o valor da mão em 3 pontos, bloqueia pedidos de truco e inicia a primeira vaza (UC-12).
5. O sistema oculta as cartas do parceiro novamente ao iniciar a jogada.

**Fluxos alternativos**
- **A1 — Ambos votam "Correr":** a dupla adversária recebe 1 ponto e uma nova mão é distribuída.
- **A2 — Votos divergentes:** o sistema aguarda o consenso até 30 s.

**Exceções**
- **E1 — Sem consenso em 30 s:** o sistema considera "Correr" (RN-062).
- **E2 — Jogador desconectado:** o sistema aplica RN-102; durante o bot, o voto do bot é "Correr".

---

### UC-16 — Jogar mão de ferro

| Campo | Descrição |
|---|---|
| **Ator** | Jogador |
| **Pré-condições** | Ambas as duplas com 11 pontos |
| **Pós-condições** | Mão encerrada; a dupla vencedora vence a partida |
| **Regras** | RN-065 a RN-067 |

**Fluxo principal**
1. O sistema identifica a mão de ferro, avisa a todos e exibe a vira e a manilha.
2. O sistema exibe as três cartas de cada jogador **viradas para baixo** (posições 1, 2 e 3).
3. O jogador na vez escolhe uma posição.
4. O sistema revela a carta escolhida na mesa e prossegue com o fluxo normal de vazas (UC-12).
5. Ao definir a mão, o sistema executa UC-27 e UC-28.

**Exceções**
- **E1 — Timeout:** o sistema joga a carta da posição 1 (primeira não jogada).
- **E2 — Tentativa de pedir truco:** o sistema rejeita (RN-049).

---

### UC-17 — Reconectar à partida

| Campo | Descrição |
|---|---|
| **Ator** | Jogador |
| **Pré-condições** | Jogador teve conexão interrompida; partida ainda ativa |
| **Pós-condições** | Jogador de volta ao assento com o estado atual da partida |
| **Regras** | RN-102 a RN-106 |

**Fluxo principal**
1. O sistema detecta a desconexão (falha de *heartbeat*), pausa a partida e exibe "Jogador reconectando…" aos demais.
2. O jogador volta à aplicação (ou faz login novamente).
3. O sistema identifica a partida ativa e sincroniza o estado completo (mão, vira, vazas, placar, pedido pendente, timer).
4. O sistema retoma o jogo e remove o aviso.

**Fluxos alternativos**
- **A1 — Janela de 60 s expirada:** o sistema aciona o bot conservador no assento (RN-102); partida prossegue.
- **A2 — Retorno com o bot ativo:** o jogador retoma o controle no início da próxima vaza (RF-113).
- **A3 — Dispositivo trocado:** a sessão antiga é encerrada e a nova assume o assento.

**Exceções**
- **E1 — Mais de 5 min fora:** o sistema considera abandono (RN-105/RN-106) e aplica penalidades.
- **E2 — Partida já encerrada:** o sistema exibe o resultado final.

---

### UC-18 — Abandonar partida

| Campo | Descrição |
|---|---|
| **Ator** | Jogador |
| **Pré-condições** | Partida em andamento |
| **Pós-condições** | Jogador removido; partida encerrada (ranqueada) ou continuada com bot (amistosa) |
| **Regras** | RN-105 a RN-107, RN-123 |

**Fluxo principal**
1. O jogador seleciona "Sair da partida".
2. O sistema exibe aviso de consequências (derrota e penalidade no ranqueado).
3. O jogador confirma.
4. O sistema registra o abandono e aplica RN-106 (ranqueada) ou RN-107 (amistosa).
5. O sistema notifica os demais jogadores e leva o jogador ao lobby.

**Fluxos alternativos**
- **A1 — Jogador cancela a saída:** nada muda.

---

### UC-19 — Silenciar / bloquear jogador

| Campo | Descrição |
|---|---|
| **Ator** | Jogador |
| **Pré-condições** | Autenticado |
| **Pós-condições** | Mensagens do alvo ocultas (silenciar) ou interações bloqueadas (bloquear) |
| **Regras** | RN-085 |

**Fluxo principal**
1. O jogador abre o menu do outro jogador.
2. Escolhe "Silenciar" ou "Bloquear".
3. O sistema aplica a preferência e confirma.

**Fluxos alternativos**
- **A1 — Desfazer:** o jogador remove o bloqueio na lista de bloqueados.

**Observação:** silenciar não afeta a partida; bloquear impede novos convites e a entrada em mesas privadas do bloqueador.

---

### UC-21 — Denunciar jogador

| Campo | Descrição |
|---|---|
| **Ator** | Jogador |
| **Pré-condições** | Autenticado; alvo identificado (por mesa, chat, perfil ou partida) |
| **Pós-condições** | Denúncia na fila do moderador com contexto anexado |
| **Regras** | RN-082 a RN-084, RN-135 |

**Fluxo principal**
1. O jogador seleciona "Denunciar" no jogador, mensagem ou resultado de partida.
2. Escolhe a categoria (ofensa, conluio, nome impróprio, trapaça, outro) e descreve.
3. O sistema anexa automaticamente o chat recente e os eventos da partida.
4. O sistema registra a denúncia com protocolo e confirma o envio.

**Exceções**
- **E1 — Denúncia duplicada:** o sistema agrupa com a denúncia existente.
- **E2 — Abuso de denúncias:** o sistema limita a quantidade por período e sinaliza usuários que denunciam falsamente.

---

### UC-25 — Tratar denúncia

| Campo | Descrição |
|---|---|
| **Ator** | Moderador |
| **Pré-condições** | Moderador autenticado com 2FA; denúncia pendente |
| **Pós-condições** | Denúncia resolvida; sanção aplicada (se cabível); registros gravados |
| **Regras** | RN-135 a RN-138 |

**Fluxo principal**
1. O moderador abre a fila e seleciona uma denúncia.
2. O sistema exibe o contexto (chat, eventos da partida, replay completo, histórico do denunciado).
3. O moderador decide: arquivar, advertir, silenciar, suspender ou banir (informando motivo e prazo).
4. O sistema aplica a sanção, notifica o denunciado e, quando cabível, o denunciante.
5. O sistema registra a ação no log imutável.

**Fluxos alternativos**
- **A1 — Contestação:** o usuário contesta; a denúncia reabre para segundo moderador (ou administrador).
- **A2 — Ação em lote:** conluio comprovado em várias contas permite sancionar todas de uma vez.

**Exceções**
- **E1 — Conflito de interesse:** o moderador não pode tratar denúncias envolvendo a própria conta; o sistema reatribui.

---

### UC-27 — Encerrar mão e pontuar

| Campo | Descrição |
|---|---|
| **Ator** | Sistema |
| **Pré-condições** | Resultado da mão definido (por vazas ou por corrida) |
| **Pós-condições** | Placar atualizado; nova mão iniciada ou partida encerrada |
| **Regras** | RN-038a–g, RN-052 a RN-054 |

**Fluxo principal**
1. O sistema determina a dupla vencedora (tabela RN-038).
2. O sistema soma o valor vigente da mão ao placar da dupla (limitado a 12).
3. O sistema registra o resultado da mão no histórico e difunde o novo placar.
4. Se nenhuma dupla atingiu 12, o sistema avança o carteador e distribui nova mão (identificando mão de onze/ferro — UC-15/UC-16).
5. Se uma dupla atingiu 12, o sistema executa UC-28.

---

### UC-28 — Encerrar partida e atualizar ranking

| Campo | Descrição |
|---|---|
| **Ator** | Sistema |
| **Pré-condições** | Uma dupla atingiu 12 pontos, ou houve abandono em ranqueada |
| **Pós-condições** | Resultado persistido; rating e estatísticas atualizados; replay disponível |
| **Regras** | RN-070 a RN-073, RN-120 a RN-125 |

**Fluxo principal**
1. O sistema declara a dupla vencedora e congela o estado da partida.
2. O sistema persiste o log completo de eventos e a *seed* do embaralhamento.
3. Se a partida for ranqueada, calcula e aplica a variação de rating a cada jogador (RN-121).
4. O sistema atualiza as estatísticas individuais.
5. O sistema exibe o resumo final e oferece revanche, nova partida na fila ou volta ao lobby.

**Fluxos alternativos**
- **A1 — Série melhor de 3:** se nenhuma dupla alcançou 2 vitórias, o sistema inicia a próxima partida (RN-071).
- **A2 — Partida amistosa:** o ranking não é alterado (RN-120).

---

### UC-29 — Conversar no chat da mesa

| Campo | Descrição |
|---|---|
| **Ator** | Jogador |
| **Pré-condições** | Jogador na mesa; sem silenciamento ativo (para chat livre) |
| **Pós-condições** | Mensagem entregue a todos (exceto quem silenciou o remetente) |
| **Regras** | RN-080 a RN-082, RN-138 |

**Fluxo principal**
1. O jogador digita ou escolhe uma mensagem rápida.
2. O sistema aplica filtro de termos e limite de frequência.
3. O sistema entrega a mensagem a todos os jogadores e espectadores.

**Exceções**
- **E1 — Mensagem bloqueada pelo filtro:** o sistema avisa o remetente e não a entrega.
- **E2 — Excesso de mensagens:** o sistema impõe intervalo de espera.

---

### Casos resumidos (fluxo curto)

| ID | Resumo |
|---|---|
| **UC-03** Recuperar senha | Visitante informa o e-mail → sistema envia link temporário → visitante define nova senha → sessões anteriores são encerradas. Link expirado ou já usado exibe erro e permite novo pedido. |
| **UC-04** Gerenciar perfil | Jogador edita apelido (respeitando unicidade e RN-131), avatar, localização e bio; altera preferências (som, animações, confirmação de jogada, notificações). |
| **UC-05** Excluir conta / exportar dados | Jogador reautentica → solicita exportação (arquivo enviado por e-mail) ou exclusão (prazo de arrependimento de 7 dias) → sistema anonimiza o histórico (RN-134). Não é possível excluir durante partida ativa. |
| **UC-06** Navegar no lobby | Visitante ou jogador vê as mesas públicas, aplica filtros e vê detalhes. Visitante é levado ao login ao tentar entrar. |
| **UC-20** Gerenciar amigos | Jogador envia/aceita/recusa pedidos, remove amigos e vê status de presença. Usuários bloqueados não podem enviar pedidos. |
| **UC-22** Ver ranking | Exibe ranking geral, da temporada e entre amigos, com posição do jogador e paginação. Mostra apenas apelido e avatar (RN-126). |
| **UC-23** Ver histórico e replay | Jogador lista suas partidas, abre o detalhe de uma e assiste ao replay (avançar, pausar, ver mão a mão), com cartas de todos reveladas após o término. |
| **UC-24** Assistir partida | Espectador entra em partida pública, vê placar e cartas jogadas, sem ver cartas fechadas; pode usar o chat se permitido. |
| **UC-26** Administrar plataforma | Administrador gerencia papéis, parâmetros globais, termos proibidos, comunicados e acompanha métricas; pode encerrar mesas problemáticas. |

---

## 5. Matriz de rastreabilidade

| Caso de uso | Requisitos funcionais | Regras de negócio |
|---|---|---|
| UC-01 | RF-001, RF-002, RF-010, RF-011, RF-013 | RN-130 a RN-132 |
| UC-02 | RF-003, RF-004, RF-006 | RN-135, RN-137 |
| UC-03 | RF-005 | — |
| UC-04 | RF-007, RF-008 | RN-131 |
| UC-05 | RF-009 | RN-134 |
| UC-06 | RF-020, RF-021 | RN-110 |
| UC-07 | RF-022, RF-023 | RN-009, RN-039, RN-110 a RN-112 |
| UC-08 | RF-023, RF-034, RF-035 | RN-085, RN-110 |
| UC-09 | RF-024 a RF-027, RF-030, RF-031 | RN-002, RN-006, RN-008, RN-113 |
| UC-10 | RF-028, RF-050 a RF-052 | RN-007, RN-011, RN-020 |
| UC-11 | RF-040 a RF-045 | RN-114 a RN-117 |
| UC-12 | RF-053 a RF-057, RF-059, RF-074, RF-114 | RN-030 a RN-039, RN-100 |
| UC-13 | RF-090 a RF-093, RF-099 | RN-041 a RN-043, RN-048 a RN-051 |
| UC-14 | RF-094 a RF-098 | RN-044 a RN-047, RN-101 |
| UC-15 | RF-100 a RF-103, RF-106 | RN-060 a RN-064, RN-068 |
| UC-16 | RF-104, RF-105 | RN-065 a RN-067 |
| UC-17 | RF-110 a RF-113 | RN-102, RN-105 |
| UC-18 | RF-115 a RF-117 | RN-105 a RN-107 |
| UC-19 | RF-123 | RN-085 |
| UC-20 | RF-124 a RF-126 | — |
| UC-21 | RF-128 | RN-082 a RN-084 |
| UC-22 | RF-132, RF-133 | RN-124, RN-126 |
| UC-23 | RF-135 a RF-137 | RN-086 |
| UC-24 | RF-140 a RF-143 | RN-086 |
| UC-25 | RF-150 a RF-156 | RN-135 a RN-138 |
| UC-26 | RF-160 a RF-164 | — |
| UC-27 | RF-055 a RF-058 | RN-038, RN-052 a RN-054 |
| UC-28 | RF-058, RF-062, RF-080, RF-130 | RN-070 a RN-073, RN-120 a RN-125 |
| UC-29 | RF-120 a RF-122 | RN-080 a RN-082 |
