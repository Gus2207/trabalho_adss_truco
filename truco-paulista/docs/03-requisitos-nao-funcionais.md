# Requisitos Não Funcionais

Os valores numéricos são **metas iniciais** para a v1 e devem ser revisados após testes de carga e primeiros dados reais.
Prioridade (MoSCoW): **M** · **S** · **C**.

## Sumário

1. [Desempenho e tempo real](#1-desempenho-e-tempo-real)
2. [Escalabilidade e capacidade](#2-escalabilidade-e-capacidade)
3. [Disponibilidade e confiabilidade](#3-disponibilidade-e-confiabilidade)
4. [Segurança](#4-segurança)
5. [Integridade e justiça do jogo](#5-integridade-e-justiça-do-jogo)
6. [Privacidade e conformidade legal](#6-privacidade-e-conformidade-legal)
7. [Usabilidade e acessibilidade](#7-usabilidade-e-acessibilidade)
8. [Compatibilidade](#8-compatibilidade)
9. [Observabilidade e operação](#9-observabilidade-e-operação)
10. [Manutenibilidade e qualidade](#10-manutenibilidade-e-qualidade)
11. [Internacionalização](#11-internacionalização)
12. [Restrições técnicas e de negócio](#12-restrições-técnicas-e-de-negócio)

---

## 1. Desempenho e tempo real

| ID | Requisito | Métrica / critério | Prior. |
|---|---|---|---|
| RNF-001 | A comunicação em partida deve usar canal bidirecional em tempo real (ex.: WebSocket), com *fallback* para transporte alternativo. | Fallback automático em redes que bloqueiem WebSocket | M |
| RNF-002 | O servidor deve processar uma jogada e difundir o novo estado aos 4 jogadores com baixa latência. | p95 ≤ 150 ms de processamento no servidor; p99 ≤ 300 ms | M |
| RNF-003 | O jogo deve ser jogável com latência de rede alta. | Totalmente funcional até 300 ms de RTT; degradação graciosa acima disso | S |
| RNF-004 | O tempo de carregamento inicial da aplicação deve ser reduzido. | LCP ≤ 2,5 s em 4G; JS inicial ≤ 300 KB comprimidos | S |
| RNF-005 | A interface deve manter animações fluidas. | ≥ 55 FPS em dispositivos Android de entrada (ex.: 3 GB de RAM) | S |
| RNF-006 | A lista do lobby deve se atualizar sem recarregar a página. | Atraso de atualização ≤ 2 s | S |
| RNF-007 | O matchmaking deve formar partidas em tempo razoável quando há jogadores suficientes. | Mediana ≤ 30 s nos horários de pico | S |
| RNF-008 | A interface deve trafegar apenas deltas de estado, não o estado completo, a cada evento. | Mensagem média ≤ 1 KB por evento | C |

## 2. Escalabilidade e capacidade

| ID | Requisito | Métrica / critério | Prior. |
|---|---|---|---|
| RNF-010 | O sistema deve suportar a carga alvo da v1. | 5.000 usuários simultâneos; 1.000 mesas ativas | M |
| RNF-011 | A arquitetura deve permitir escalar horizontalmente os servidores de partida. | Capacidade cresce linearmente com novas instâncias; 4× a carga alvo sem redesenho | M |
| RNF-012 | Cada partida deve ser atribuída a **uma única instância** responsável (afinidade de partida), evitando disputa de estado. | Zero partidas com dois "donos" simultâneos | M |
| RNF-013 | O sistema deve proteger-se de picos de carga (rate limiting, filas, backpressure). | Degradação controlada; sem queda total sob 3× a carga normal | S |
| RNF-014 | O armazenamento de histórico/replay deve suportar crescimento contínuo. | Retenção de replays por 12 meses; arquivamento em armazenamento barato após 90 dias | S |

## 3. Disponibilidade e confiabilidade

| ID | Requisito | Métrica / critério | Prior. |
|---|---|---|---|
| RNF-020 | A plataforma deve ter alta disponibilidade. | ≥ 99,5% mensal (≈ 3 h 36 min de indisponibilidade) | M |
| RNF-021 | Manutenções devem ser programadas e comunicadas. | Aviso ≥ 24 h; janelas em horário de baixo uso | S |
| RNF-022 | Deploys não devem derrubar partidas em andamento. | Estratégia de *draining*: partidas em curso terminam antes de a instância ser desligada | M |
| RNF-023 | O sistema deve se recuperar de falha de instância sem perder a partida. | Retomada do estado em ≤ 30 s a partir do último evento persistido | M |
| RNF-024 | Perda de dados de partida confirmada deve ser nula. | RPO ≤ 5 s; RTO ≤ 15 min para os serviços centrais | M |
| RNF-025 | O processamento de eventos deve ser idempotente e ordenado. | Eventos duplicados/atrasados não alteram o estado duas vezes (ver RF-063) | M |
| RNF-026 | Em falha de serviço não essencial (ranking, chat, notificações), o jogo deve continuar. | Isolamento de falhas; partidas seguem sem esses serviços | S |
| RNF-027 | Backups automáticos do banco de dados com teste periódico de restauração. | Backup diário + incremental; teste de restauração trimestral | M |

## 4. Segurança

| ID | Requisito | Métrica / critério | Prior. |
|---|---|---|---|
| RNF-030 | Todo o tráfego deve usar HTTPS/WSS com TLS atual. | TLS ≥ 1.2; HSTS habilitado | M |
| RNF-031 | Senhas devem ser armazenadas com *hash* forte e *salt*. | Argon2id ou bcrypt (custo adequado); nunca em texto claro | M |
| RNF-032 | A autenticação deve ser protegida contra força bruta e abuso. | Limite de tentativas, bloqueio progressivo, CAPTCHA após falhas | M |
| RNF-033 | Ações de moderação e administração devem ser registradas em log imutável. | Registro append-only com autor, data e alvo | M |
| RNF-034 | A aplicação deve seguir as boas práticas OWASP Top 10 (XSS, CSRF, injeção, controle de acesso). | Revisão de segurança e SAST/DAST no pipeline; sem vulnerabilidades críticas abertas | M |
| RNF-035 | Sessões devem usar tokens com expiração e renovação seguras, vinculados ao dispositivo. | Token de acesso curto (≤ 15 min) + *refresh token* rotativo; cookies `HttpOnly`/`Secure`/`SameSite` | M |
| RNF-036 | O controle de acesso deve ser baseado em papéis (jogador, moderador, administrador) e aplicado no servidor. | Testes automatizados de autorização para cada endpoint | M |
| RNF-037 | Segredos e chaves devem ficar em cofre de segredos, fora do repositório. | Nenhum segredo em código ou imagens | M |
| RNF-038 | O sistema deve mitigar ataques de negação de serviço e *bots* maliciosos. | WAF/CDN com proteção DDoS; limite de conexões por IP/usuário | S |
| RNF-039 | Dependências devem ser monitoradas quanto a vulnerabilidades conhecidas. | Verificação automatizada em cada *build*; correções críticas em ≤ 7 dias | S |
| RNF-040 | A autenticação em duas etapas (2FA) deve estar disponível para moderadores e administradores. | Obrigatório para papéis privilegiados | S |

## 5. Integridade e justiça do jogo

| ID | Requisito | Métrica / critério | Prior. |
|---|---|---|---|
| RNF-045 | O servidor deve ser **autoritativo**: o cliente nunca decide resultado de jogada, vaza, pedido ou pontuação. | Toda regra validada no servidor | M |
| RNF-046 | Nenhuma informação oculta deve chegar ao cliente (cartas de outros, baralho restante) antes do tempo permitido. | Auditoria de payloads; testes que inspecionam mensagens WebSocket | M |
| RNF-047 | O embaralhamento deve ser imprevisível e auditável. | CSPRNG; *seed* registrada de forma protegida e disponibilizada no replay após o fim da partida | M |
| RNF-048 | A distribuição de cartas deve ser estatisticamente uniforme. | Teste estatístico automatizado (qui-quadrado) sobre N ≥ 100.000 mãos | S |
| RNF-049 | O sistema deve detectar jogadas automatizadas (bots/scripts) e conluio. | Telemetria de padrões; sinalização para moderação | S |
| RNF-050 | O motor de regras deve ser **determinístico**: dados baralho e sequência de ações, o resultado é sempre o mesmo. | Mesma entrada → mesmo estado final (base do replay e dos testes) | M |
| RNF-051 | O sistema deve prevenir informação privilegiada via tempo de resposta ou ordem de eventos. | Mensagens públicas emitidas simultaneamente a todos os clientes | C |

## 6. Privacidade e conformidade legal

| ID | Requisito | Métrica / critério | Prior. |
|---|---|---|---|
| RNF-055 | O sistema deve atender à **LGPD** (Lei 13.709/2018). | Base legal por tratamento; DPO designado; registro das operações de tratamento | M |
| RNF-056 | Deve ser aplicada **minimização de dados**: coletar apenas o necessário. | Inventário de dados revisado a cada versão | M |
| RNF-057 | O titular deve poder acessar, corrigir, exportar e excluir seus dados. | Exportação em ≤ 15 dias; exclusão efetiva em ≤ 30 dias (RN-134) | M |
| RNF-058 | Dados pessoais devem ser criptografados em repouso e em trânsito. | AES-256 em repouso; TLS em trânsito | M |
| RNF-059 | Logs e telemetria não devem conter dados pessoais desnecessários. | Mascaramento de e-mail/IP em logs; retenção de logs ≤ 6 meses | S |
| RNF-060 | O tratamento de dados de menores deve seguir o art. 14 da LGPD. | Consentimento parental; linguagem adequada; sem perfilamento publicitário | M |
| RNF-061 | A plataforma deve exibir aviso de cookies/consentimento quando aplicável. | Gestão de consentimento granular | M |
| RNF-062 | O sistema deve respeitar o **Marco Civil da Internet** quanto à guarda de registros de acesso. | Guarda de logs de acesso por 6 meses, com acesso restrito | M |
| RNF-063 | A plataforma não deve realizar nenhuma forma de aposta ou captação de valores. | Revisão jurídica antes de qualquer monetização | M |

## 7. Usabilidade e acessibilidade

| ID | Requisito | Métrica / critério | Prior. |
|---|---|---|---|
| RNF-065 | Um jogador novo deve conseguir entrar em uma partida rapidamente. | ≤ 3 cliques da home até a fila/mesa (após login) | S |
| RNF-066 | A interface deve ser **mobile-first**, com alvos de toque adequados. | Alvos ≥ 44×44 px; jogo completo sem rolagem horizontal | M |
| RNF-067 | A interface deve seguir as diretrizes **WCAG 2.1 nível AA**. | Contraste ≥ 4,5:1; navegação por teclado; rótulos ARIA | S |
| RNF-068 | Naipes e cartas não devem depender apenas de cor para serem distinguidos. | Símbolos de naipe sempre visíveis; modo de alto contraste/daltonismo | S |
| RNF-069 | Ações irreversíveis (jogar carta, correr, abandonar) devem ter proteção contra toque acidental. | Confirmação configurável em mobile | S |
| RNF-070 | Mensagens de erro devem ser claras e acionáveis, em português. | Revisão de UX; sem códigos técnicos expostos | S |
| RNF-071 | Efeitos sonoros e animações devem poder ser desativados; deve haver respeito a `prefers-reduced-motion`. | Configurações persistidas no perfil | S |
| RNF-072 | O tempo para entender o estado do jogo (quem joga, valor da mão, placar) deve ser mínimo. | Teste de usabilidade com ≥ 90% de acerto em tarefas básicas | C |

## 8. Compatibilidade

| ID | Requisito | Métrica / critério | Prior. |
|---|---|---|---|
| RNF-075 | A aplicação deve funcionar nas duas últimas versões estáveis de Chrome, Edge, Firefox e Safari (desktop e mobile). | Matriz de testes automatizados | M |
| RNF-076 | A aplicação deve funcionar em telas de 360 px a 2560 px de largura. | Testes de regressão visual | M |
| RNF-077 | A aplicação deve tolerar mudança de rede (Wi-Fi ↔ 4G) sem perder a partida. | Reconexão automática em ≤ 5 s com restauração de estado | S |
| RNF-078 | A aplicação deve ser instalável como PWA. | Manifesto, ícones e *service worker* | C |

## 9. Observabilidade e operação

| ID | Requisito | Métrica / critério | Prior. |
|---|---|---|---|
| RNF-080 | O sistema deve emitir **logs estruturados** com identificador de correlação (usuário, mesa, partida). | Busca por partida em ≤ 1 min | M |
| RNF-081 | O sistema deve expor **métricas** de negócio e infraestrutura (mesas ativas, latência, erros, filas). | Painéis e alertas configurados | M |
| RNF-082 | O sistema deve ter **alertas** para falhas críticas. | Alertas de latência, erro e queda em ≤ 2 min | M |
| RNF-083 | Deve haver **rastreamento distribuído** nas chamadas entre serviços. | Traços para ≥ 95% das requisições | C |
| RNF-084 | A infraestrutura deve ser definida como código e reproduzível. | Ambientes dev/homolog/prod criados por pipeline | S |
| RNF-085 | O sistema deve ter ambientes separados (desenvolvimento, homologação, produção) e *feature flags*. | Nenhum dado real em ambientes não produtivos | S |

## 10. Manutenibilidade e qualidade

| ID | Requisito | Métrica / critério | Prior. |
|---|---|---|---|
| RNF-090 | O motor de regras do truco deve ser isolado como módulo independente de transporte e interface. | Módulo puro, sem dependência de rede/banco; reutilizável em testes e bots | M |
| RNF-091 | O motor de regras deve ter cobertura de testes elevada, incluindo todos os casos da tabela de resolução da mão. | Cobertura de ramos ≥ 95% no motor; teste para cada RN-038a–g | M |
| RNF-092 | O sistema deve ter testes automatizados nos níveis unitário, integração e ponta a ponta. | Pipeline CI bloqueia merge em caso de falha | M |
| RNF-093 | Deve haver testes de carga e de simulação de partidas completas (bots contra bots). | 10.000 partidas simuladas sem violação de regras | S |
| RNF-094 | As regras configuráveis devem ser parametrizadas, não *hard-coded*. | Alterar regra opcional sem mudar código do motor | S |
| RNF-095 | O código deve seguir padrões de estilo e revisão por pares. | Linter/formatter automáticos; ≥ 1 revisor por PR | S |
| RNF-096 | O sistema deve ter documentação técnica atualizada (arquitetura, API, eventos, operação). | Documentação versionada junto ao código | S |
| RNF-097 | O contrato de eventos entre cliente e servidor deve ser versionado. | Clientes antigos recebem erro claro ou compatibilidade por versão | S |

## 11. Internacionalização

| ID | Requisito | Métrica / critério | Prior. |
|---|---|---|---|
| RNF-100 | Todos os textos devem estar externalizados para permitir tradução futura. | Nenhum texto fixo em componentes | S |
| RNF-101 | A v1 deve ser entregue em português do Brasil, com datas, horários e fuso horário locais. | Formatação pt-BR; horário de Brasília por padrão | M |
| RNF-102 | A terminologia do truco (vaza, manilha, zap, mão de onze) deve ser consistente em toda a plataforma. | Glossário único (ver `00-visao-geral.md`) | M |

## 12. Restrições técnicas e de negócio

| ID | Restrição | Prior. |
|---|---|---|
| RNF-110 | Não há apostas ou monetização baseada em dinheiro real na v1 (ver RN-133). | M |
| RNF-111 | A solução deve rodar em nuvem com possibilidade de hospedagem em região brasileira (latência e LGPD). | S |
| RNF-112 | O custo de infraestrutura por usuário ativo deve ser acompanhado e ter orçamento definido. | S |
| RNF-113 | O produto deve operar sem dependência de aplicativo nativo; todos os recursos essenciais disponíveis no navegador. | M |
| RNF-114 | O uso de bibliotecas de terceiros deve respeitar licenças compatíveis com uso comercial. | M |
