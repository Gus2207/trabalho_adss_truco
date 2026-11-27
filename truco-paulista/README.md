# Truco Paulista — plataforma web em duplas

Implementação completa (frontend + backend) da especificação em `docs/`: partidas **2 × 2 em tempo real** pelo navegador, com mesas públicas e privadas, matchmaking ranqueado, ranking Elo de duplas, chat, amigos, denúncias, moderação, administração, histórico e replay.

**Zero dependências externas.** Só precisa do Node.js. O servidor HTTP, o WebSocket (RFC 6455), o hash de senhas, a persistência e o frontend são feitos com a biblioteca padrão do Node e JavaScript puro no navegador. Não há etapa de build.

## Como rodar

Requisito: **Node.js 22 ou mais novo**.

```bash
npm start            # http://localhost:3000
npm test             # 17 testes: motor, 10.000 partidas simuladas e um teste ponta a ponta
npm run test:fast    # mesma suíte com 500 partidas simuladas
```

Variáveis de ambiente (todas opcionais):

| Variável | Padrão | Para quê |
|---|---|---|
| `PORT` | `3000` | Porta HTTP |
| `TRUCO_BASE_URL` | `http://localhost:PORT` | URL pública, usada nos links de e-mail. Com `https://` liga cookies `Secure` e HSTS |
| `TRUCO_DATA_DIR` | `./data` | Onde ficam banco, logs de partida, log de auditoria e caixa de saída de e-mails |
| `TRUCO_ADMIN_EMAIL` | — | Quem se cadastrar com esse e-mail vira administrador |
| `TRUCO_TRUST_PROXY` | — | `1` para ler o IP de `X-Forwarded-For` quando houver proxy reverso |
| `TRUCO_LOG` | — | `off` silencia os logs |

### Primeiros passos

1. Rode `TRUCO_ADMIN_EMAIL=voce@exemplo.com npm start` e crie a conta com esse e-mail.
2. **E-mails** (verificação, recuperação de senha, consentimento parental, sanções) não são enviados de verdade. Eles aparecem no console do servidor e ficam em `data/outbox.jsonl`. Abra o link de verificação para liberar ranqueadas e chat livre.
3. Para jogar sozinho: **Treinar contra bots** no lobby (cria uma mesa privada com 3 bots).
4. Para testar com 4 pessoas na mesma máquina: use 4 perfis de navegador ou janelas anônimas, porque cada sessão usa um cookie diferente.
5. Para promover alguém depois: com o servidor parado, rode `npm run make-admin -- email@exemplo.com moderator`.

## Arquitetura

```
server/
  engine/            Motor de regras PURO e determinístico (RNF-050, RNF-090)
    cards.js         Baralho, manilhas, força (também servido ao navegador em /shared/cards.js)
    rng.js           Semente por CSPRNG + Fisher-Yates determinístico (SHA-256 em modo contador)
    engine.js        Vazas, tabela RN-038a–g, truco/seis/nove/doze, mão de onze/ferro, carta coberta,
                     visões por jogador (nunca vaza carta alheia), replay a partir do log
    bot.js           Bots: conservador (substituto), fácil, médio e difícil — só enxergam a própria visão
  lib/ws.js          Servidor WebSocket próprio
  lib/http.js        Roteador, cookies, CSP/headers de segurança, estáticos, rate limit
  lib/db.js          Persistência JSON atômica + log de auditoria append-only com encadeamento de hash
  auth.js            Cadastro, login, sessões, verificação, recuperação, consentimento parental, LGPD
  tables.js          Mesas, assentos, timers, pausa/reconexão, bots substitutos, abandono, séries, revanche
  matchmaking.js     Fila solo/dupla, faixa de rating que amplia com a espera, confirmação de 15 s
  rating.js          Elo adaptado a duplas, rating provisório, penalidade de abandono, estatísticas
  moderation.js      Denúncias com contexto automático, sanções, contestação, ações em lote
  social.js          Amigos, silenciar/bloquear, notificações, filtro de chat
  hub.js             Conexões WS, presença, heartbeat, idempotência de ações
  index.js           API REST e composição
public/              SPA em JS puro (ES modules), mobile-first
test/                engine.test.js · simulation.test.js · e2e.test.js
```

**Servidor autoritativo.** O cliente só envia intenções (`act`, `raise`, `respond`…). Cada ação é validada pelo motor e registrada em log ordenado com horário. O estado de uma partida é sempre `replay(semente, ações)`, o que resolve de uma vez três coisas:

- **Recuperação após falha (RNF-023):** ao reiniciar, o servidor reconstrói as partidas em andamento a partir do log persistido. Os jogadores entram no fluxo normal de reconexão.
- **Replay (RF-136):** o replay é gerado quadro a quadro, com todas as cartas, só depois que a partida termina.
- **Auditoria do embaralhamento (RNF-047):** a semente é revelada no replay.

**Sigilo das cartas (RNF-046).** Cada jogador recebe uma visão personalizada. O teste ponta a ponta confere todas as mensagens WebSocket recebidas contra o replay completo e falha se aparecer qualquer carta oculta de outro assento.

## O que está coberto

Todos os requisitos **Must** de regras, funcionais e casos de uso estão implementados, e a maior parte dos **Should/Could**. Alguns destaques:

- **Regras:** todas as RN-001 a RN-073, incluindo contra-aumento, "a primeira resposta vale", mão de onze com consenso (sem acordo em 30 s, a dupla corre), mão de ferro às cegas, carta coberta, empate total configurável e série melhor de 3.
- **Tempo e conexão:** turno de 30 s (15–60 s) com jogada automática da carta mais fraca, resposta ao truco em 20 s e timer de jogada *suspenso* durante o pedido. Ao cair a conexão, a partida pausa 60 s e depois um bot conservador assume. O jogador retoma o assento no início da vaza seguinte. 3 timeouts seguidos o marcam como ausente, e 5 min fora contam como abandono (ranqueada: vitória do adversário e penalidade; amistosa: o bot continua).
- **Mesas:** pública/privada com código, link e senha opcional. Escolha de assento, troca consentida, pronto e contagem de 5 s. O anfitrião adiciona bots, expulsa jogadores e altera regras. O papel de anfitrião passa adiante quando ele sai, e mesas ociosas fecham sozinhas. Também há espectadores (com limite) e convite de amigos.
- **Matchmaking:** solo ou em dupla com amigo, duplas equilibradas por rating e confirmação de presença. Quem não confirma volta à fila com prioridade e penalidade progressiva.
- **Ranking:** Elo de duplas, rating provisório nas 10 primeiras partidas, ranking geral, entre amigos e por temporada (o admin encerra a temporada e aplica soft reset), estatísticas e conquistas.
- **Moderação:** a denúncia anexa automaticamente o chat e os eventos da partida. A fila é ordenada por gravidade, há bloqueio por conflito de interesse e a escala vai de advertência a silenciamento, suspensão e banimento. A contestação vai para outro moderador. O log é imutável e o encadeamento de hash é verificável. Parceiros ranqueados com o mesmo IP são sinalizados.
- **LGPD:** aceite de termos versionado, idade mínima de 13 anos com consentimento do responsável, exportação em JSON com reautenticação e exclusão com 7 dias de arrependimento seguida de anonimização (resultados de terceiros são preservados). O ranking mostra só apelido e avatar.
- **Segurança:** CSP sem `unsafe-inline`, proteção CSRF (cabeçalho obrigatório + `SameSite=Strict`), checagem de `Origin` no WebSocket, rate limit (HTTP, WS, login, chat), bloqueio progressivo de login com CAPTCHA, sessões revogáveis e "sair de todos os dispositivos".
- **Interface:** mobile-first (360 px+), alvos de 44 px, confirmação opcional antes de jogar a carta no toque, atalhos de teclado (1/2/3 jogam carta, T pede truco), alto contraste, baralho de 4 cores, sons sintetizados desligáveis e respeito a `prefers-reduced-motion`. Também tem tutorial com dicas contextuais e tabela de força das cartas dentro da partida.

## Limitações e desvios conscientes

Escolhas feitas para manter o projeto sem dependências, ou que dependem de serviços externos. Cada uma tem o caminho de produção indicado.

| Item | Situação na v1 | Caminho para produção |
|---|---|---|
| Persistência | Arquivos JSON com escrita atômica, processo único | PostgreSQL (dados) + Redis (estado quente/pub-sub); as interfaces de `db.js` isolam a troca |
| Escala horizontal (RNF-011/012) | Um processo dono de todas as mesas | Rotear por `tableId` (sticky) para instâncias de partida; o motor puro e o log por evento já permitem isso |
| Fallback de transporte (RNF-001) | Só WebSocket | Long-polling/SSE |
| Hash de senha (RNF-031) | `scrypt` nativo do Node (memory-hard) | Argon2id via biblioteca, se exigido |
| Tokens (RNF-035) | Sessão opaca revogável no servidor (7 dias ociosa / 30 máx.), cookie `HttpOnly`/`SameSite=Strict`/`Secure` | Access token curto + refresh rotativo, se a arquitetura exigir |
| CAPTCHA (RNF-032) | Desafio aritmético após 3 falhas | Provedor real (hCaptcha/Turnstile) |
| E-mail (RF-171) | Caixa de saída local + console | Provedor SMTP/transacional |
| Login Google (RF-004, S) | Não implementado (exige credenciais OAuth) | — |
| 2FA para moderadores/admins (RNF-040, S) | Não implementado | TOTP |
| RN-084 (mesmo dispositivo/IP em duplas adversárias) | Verifica IP em ranqueadas, mas ignora `localhost` para permitir testes locais | Somar fingerprint de dispositivo |
| Detecção de automação (RNF-049) | Só sinalização por IP compartilhado | Telemetria de tempos e padrões |
| Criptografia em repouso (RNF-058) | Delegada ao disco/banco | Criptografia do volume/banco |
| Could não feitos | Convidado (RF-012), upload de avatar (RF-008), DM entre amigos (RF-127), push web (RF-173), *service worker* do PWA (RNF-078), deltas de estado (RNF-008) | — |

Os textos de Termos e Privacidade são modelos e precisam de revisão jurídica (PA-04).
