// Páginas de regras (RF-180), código de conduta (RF-183), termos, privacidade e ajuda (RF-182).
import { h, mount } from '../ui.js';
import { cardEl, strengthReference } from '../cards.js';

const page = (title, ...c) => h('section.page.prose-page', h('h1', title), h('div.prose', ...c));

export function rulesView(root) {
  mount(root, page('Regras do Truco Paulista',
    h('p.lead', 'Quatro jogadores, duas duplas, parceiros sentados frente a frente. Vence a dupla que fizer 12 pontos primeiro.'),
    h('h2', 'Baralho'),
    h('p', 'Usamos 40 cartas: A, 2, 3, 4, 5, 6, 7, Q, J, K dos quatro naipes (sem 8, 9, 10 e coringas). Cada jogador recebe 3 cartas, que só ele vê.'),
    h('h2', 'Vira e manilha'),
    h('p', 'Depois da distribuição, vira-se uma carta: a ', h('strong', 'vira'), '. A ', h('strong', 'manilha'), ' é o valor seguinte ao da vira (depois do 3 vem o 4). As quatro manilhas são as cartas mais fortes da mão, e entre elas vale o naipe:'),
    h('div.card-row', cardEl('5P', { manilha: '5', small: true }), cardEl('5C', { manilha: '5', small: true }), cardEl('5E', { manilha: '5', small: true }), cardEl('5O', { manilha: '5', small: true })),
    h('p.muted', 'Exemplo com vira 4: a manilha é o 5. Paus (zap) > Copas > Espadas > Ouros.'),
    strengthReference(null),
    h('h2', 'Vazas e mãos'),
    h('ul',
      h('li', 'Cada mão tem até 3 vazas; em cada vaza, cada um joga uma carta, na ordem da mesa.'),
      h('li', 'Começa quem está à direita do carteador (o "mão"). Nas vazas seguintes, começa quem venceu a anterior.'),
      h('li', 'Carta mais forte vence a vaza para a dupla. Se as mais fortes forem do mesmo valor e de duplas diferentes, a vaza ', h('strong', 'empata'), ' (embucha). Se forem de parceiros, a dupla vence.'),
      h('li', 'Quem vence 2 vazas leva a mão. Empatou a 1ª? Leva quem vencer a 2ª. Venceu a 1ª e empatou a 2ª? Leva quem venceu a 1ª. Uma para cada e a 3ª empatou? Leva quem venceu a 1ª. As três empatadas: pontua a dupla do "mão" (configurável).')),
    h('h2', 'Truco e aumentos'),
    h('p', 'Toda mão vale 1 ponto. Na sua vez, antes de jogar, você pode pedir ', h('strong', 'Truco (3)'), '. Os adversários podem ', h('strong', 'aceitar'), ', ', h('strong', 'correr'), ' (você leva o valor anterior) ou ', h('strong', 'aumentar'), ' para Seis, Nove e Doze.'),
    h('p', 'A dupla que fez o último pedido não pode pedir de novo até que a outra peça. Não dá para pular degraus nem pedir acima de 12.'),
    h('h2', 'Mão de onze'),
    h('p', 'Quando só uma dupla tem 11 pontos, cada jogador dela vê as cartas do parceiro e a dupla decide junto: jogar (a mão vale 3, sem truco) ou correr (os adversários ganham 1).'),
    h('h2', 'Mão de ferro'),
    h('p', 'Com as duas duplas em 11, ninguém vê as próprias cartas: escolhe-se pela posição. Vale 1 ponto, sem truco, e quem vencer, vence a partida.'),
    h('h2', 'Regras opcionais'),
    h('ul', h('li', h('strong', 'Carta coberta: '), 'a partir da 2ª vaza, dá para jogar uma carta virada para baixo. Ela não tem força.'), h('li', h('strong', 'Melhor de 3: '), 'a mesa joga uma série; vence quem levar 2 partidas.')),
    h('h2', 'Tempo e conexão'),
    h('ul', h('li', 'Cada jogada tem tempo limite (padrão 30 s). Esgotado, o sistema joga sua carta mais fraca.'),
      h('li', 'Responder a um truco tem 20 s; esgotado, considera-se que a dupla correu.'),
      h('li', 'Caiu a conexão? A partida pausa por até 60 s. Depois, um bot conservador joga por você até você voltar.'),
      h('li', 'Em partida ranqueada, abandonar dá a vitória aos adversários e penalidade extra de rating.'))));
}

export function conductView(root) {
  mount(root, page('Código de conduta',
    h('p.lead', 'Truco é zoeira, mas com respeito. Ao jogar, você concorda com estas regras:'),
    h('ol',
      h('li', h('strong', 'Respeito: '), 'nada de ofensas, discriminação, assédio ou ameaças, no chat, no apelido ou na bio.'),
      h('li', h('strong', 'Jogo limpo: '), 'é proibido combinar jogadas por canais externos (voz, mensageiros). Isso é conluio.'),
      h('li', h('strong', 'Sem revelar cartas: '), 'não conte no chat as cartas que você viu de outra pessoa (por exemplo, na mão de onze).'),
      h('li', h('strong', 'Uma conta por pessoa: '), 'não use contas extras nem jogue nas duas duplas da mesma partida.'),
      h('li', h('strong', 'Sem automação: '), 'bots, scripts e ferramentas de auxílio são proibidos.'),
      h('li', h('strong', 'Não abandone: '), 'sair no meio de partidas ranqueadas prejudica seu parceiro.'),
      h('li', h('strong', 'Sem spam: '), 'o chat tem limite de mensagens e filtro de termos.')),
    h('h2', 'Sanções'),
    h('p', 'Denúncias são analisadas pela moderação. A escala é: advertência → silenciamento temporário → suspensão temporária → banimento. Reincidência e gravidade podem pular etapas. Toda sanção pode ser contestada pelo seu perfil e é revista por outro moderador.')));
}

export function termsView(root) {
  mount(root, page('Termos de Uso',
    h('p.muted', 'Versão 2026-11-01 · Texto-modelo a ser revisado pelo jurídico antes da publicação.'),
    h('ol',
      h('li', 'A plataforma oferece partidas de Truco Paulista para entretenimento. Não há apostas, dinheiro real ou itens conversíveis em dinheiro.'),
      h('li', 'Idade mínima: 13 anos. Menores de 18 precisam do consentimento de um responsável.'),
      h('li', 'Cada pessoa pode ter uma única conta. Apelidos ofensivos ou que se passem pela equipe não são permitidos.'),
      h('li', 'O uso está sujeito ao Código de Conduta; violações podem gerar sanções.'),
      h('li', 'O resultado das partidas é definido exclusivamente pelo servidor e é registrado para ranking, estatísticas e replay.'),
      h('li', 'Podemos alterar estes termos; mudanças relevantes serão comunicadas e exigirão novo aceite.'))));
}

export function privacyView(root) {
  mount(root, page('Política de Privacidade',
    h('p.muted', 'Texto-modelo alinhado à LGPD (Lei 13.709/2018), a ser revisado pelo jurídico e pelo DPO.'),
    h('h2', 'O que coletamos'),
    h('ul', h('li', 'Cadastro: e-mail, apelido, senha (armazenada apenas como hash), data de nascimento e, para menores, e-mail do responsável.'),
      h('li', 'Uso: partidas, jogadas, mensagens de chat, denúncias e registros de acesso (guardados por 6 meses, conforme o Marco Civil da Internet).')),
    h('h2', 'Para que usamos'), h('p', 'Para operar as partidas, calcular ranking e estatísticas, moderar a comunidade e manter a segurança. Não fazemos perfilamento publicitário.'),
    h('h2', 'Seus direitos'), h('p', 'No seu perfil você pode corrigir dados, exportar tudo em JSON e excluir a conta (com 7 dias para desistir). Após a exclusão, seu histórico é anonimizado e os resultados de partidas de outros jogadores são preservados.'),
    h('h2', 'Ranking público'), h('p', 'O ranking mostra apenas apelido e avatar.'),
    h('h2', 'Contato do encarregado (DPO)'), h('p', 'privacidade@truco.exemplo')));
}

export function helpView(root) {
  const faq = [
    ['Como formo dupla com um amigo?', 'Adicione-o em Amigos e use "Fila em dupla", ou crie uma mesa privada e sentem-se em assentos opostos (1 e 3, ou 2 e 4).'],
    ['Por que não consigo jogar ranqueada?', 'Partidas ranqueadas exigem e-mail confirmado. Use o aviso no topo da página para reenviar o e-mail.'],
    ['Caiu minha internet. Perdi a partida?', 'Não. A partida pausa por até 60 s; depois um bot joga por você e você retoma o assento ao voltar, no início da vaza seguinte. Sem voltar em 5 minutos, conta como abandono.'],
    ['Como funciona o rating?', 'Usamos Elo adaptado a duplas: a força da dupla é a média dos ratings. As 10 primeiras partidas são provisórias e variam mais.'],
    ['O embaralhamento é justo?', 'Sim. O servidor usa gerador criptograficamente seguro; a semente é revelada no replay ao fim da partida, permitindo auditar a distribuição.'],
    ['Posso jogar pelo celular?', 'Sim, a interface é feita primeiro para celular. Você pode ativar "confirmar antes de jogar" para evitar toques acidentais.'],
    ['Atalhos de teclado?', 'Na partida: 1, 2 e 3 jogam suas cartas; T pede truco.'],
  ];
  mount(root, page('Ajuda',
    h('h2', 'Perguntas frequentes'),
    faq.map(([q, a]) => h('details.faq', h('summary', q), h('p', a))),
    h('h2', 'Suporte'),
    h('p', 'Problemas com a conta, bugs ou sugestões: escreva para ', h('strong', 'suporte@truco.exemplo'), '. Para denunciar um jogador, use o botão "Denunciar" no perfil, na mesa ou no fim da partida — o contexto é anexado automaticamente.'),
    h('p', h('a', { href: '#/regras' }, 'Regras'), ' · ', h('a', { href: '#/conduta' }, 'Código de conduta'), ' · ', h('a', { href: '#/termos' }, 'Termos'), ' · ', h('a', { href: '#/privacidade' }, 'Privacidade'))));
}
