// Cadastro, login, recuperação de senha e avisos (UC-01, UC-02, UC-03).
import { h, mount, toast, showFieldErrors, formData, field, navigate } from '../ui.js';
import { post } from '../api.js';

function page(title, ...content) {
  return h('section.page.auth-page', h('div.card.narrow', h('h1', title), ...content));
}

export function loginView(root, _p, query) {
  const captchaBox = h('div');
  let captcha = null;
  const form = h('form.stack', { novalidate: true, onsubmit: submit },
    field('E-mail', h('input', { name: 'email', type: 'email', autocomplete: 'email', required: true, autofocus: true })),
    field('Senha', h('input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true })),
    captchaBox,
    h('button.btn.primary.block', { type: 'submit' }, 'Entrar'),
    h('p.small', h('a', { href: '#/esqueci' }, 'Esqueci minha senha'), ' · ', h('a', { href: '#/cadastro' }, 'Criar conta')));

  function showCaptcha(c) {
    captcha = c;
    mount(captchaBox, field(c.question, h('input', { name: 'captcha', inputmode: 'numeric', required: true, autocomplete: 'off' }), 'Verificação anti-robô após tentativas sem sucesso.'));
  }

  async function submit(e) {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const d = formData(form);
      const body = { email: d.email, password: d.password };
      if (captcha) body.captcha = { id: captcha.id, answer: d.captcha };
      const res = await post('/api/auth/login', body);
      window.dispatchEvent(new Event('auth-changed'));
      toast(`Bem-vindo, ${res.user.nickname}!`, 'ok');
      // UC-02 passo 4: oferecer retorno à partida em andamento
      navigate(res.activeTableId ? `/mesa/${res.activeTableId}` : (query.get('next') || '/'));
    } catch (err) {
      if (err.data?.captcha) showCaptcha(err.data.captcha);
      else { captcha = null; mount(captchaBox); }
      toast(err.message, 'error', 5000);
    } finally { btn.disabled = false; }
  }
  mount(root, page('Entrar', form));
}

export function registerView(root) {
  const maxDate = new Date(Date.now() - 13 * 365.25 * 86400000).toISOString().slice(0, 10);
  const parentBox = h('div');
  const birth = h('input', { name: 'birthdate', type: 'date', required: true, max: maxDate, onchange: checkMinor });
  function checkMinor() {
    const age = (Date.now() - new Date(birth.value).getTime()) / (365.25 * 86400000);
    mount(parentBox, age > 0 && age < 18 ? field('E-mail do responsável', h('input', { name: 'parentEmail', type: 'email', required: true }),
      'Menores de 18 anos precisam do consentimento de um responsável (LGPD, art. 14). Enviaremos um pedido a ele.') : null);
  }
  const form = h('form.stack', { novalidate: true, onsubmit: submit },
    field('E-mail', h('input', { name: 'email', type: 'email', autocomplete: 'email', required: true, autofocus: true })),
    field('Apelido', h('input', { name: 'nickname', autocomplete: 'nickname', required: true, minlength: 3, maxlength: 20 }), '3 a 20 caracteres; é como você aparece nas mesas e no ranking.'),
    field('Senha', h('input', { name: 'password', type: 'password', autocomplete: 'new-password', required: true, minlength: 8 }), 'Mínimo de 8 caracteres, com letras e números.'),
    field('Data de nascimento', birth, 'Idade mínima: 13 anos.'),
    parentBox,
    h('label.check', h('input', { type: 'checkbox', name: 'acceptTerms' }),
      h('span', 'Li e aceito os ', h('a', { href: '#/termos', target: '_blank' }, 'Termos de Uso'), ' e a ', h('a', { href: '#/privacidade', target: '_blank' }, 'Política de Privacidade'), '.')),
    h('button.btn.primary.block', { type: 'submit' }, 'Criar conta'),
    h('p.small', 'Já tem conta? ', h('a', { href: '#/entrar' }, 'Entrar')));

  async function submit(e) {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const d = formData(form);
      const res = await post('/api/auth/register', d);
      showFieldErrors(form, null);
      if (res.pendingConsent) {
        mount(root, page('Quase lá!', h('p', res.message), h('a.btn.primary', { href: '#/' }, 'Voltar ao lobby')));
        return;
      }
      await post('/api/auth/login', { email: d.email, password: d.password });
      window.dispatchEvent(new Event('auth-changed'));
      toast(res.message, 'ok', 6000);
      navigate('/'); // UC-01 passo 6
    } catch (err) {
      showFieldErrors(form, err);
      toast(err.message, 'error');
    } finally { btn.disabled = false; }
  }
  mount(root, page('Criar conta', form));
}

export function forgotView(root) {
  const form = h('form.stack', { onsubmit: async (e) => {
    e.preventDefault();
    try {
      const res = await post('/api/auth/forgot', formData(form));
      mount(root, page('Verifique seu e-mail', h('p', res.message), h('a.btn', { href: '#/entrar' }, 'Voltar')));
    } catch (err) { toast(err.message, 'error'); }
  } },
  field('E-mail da conta', h('input', { name: 'email', type: 'email', required: true, autofocus: true })),
  h('button.btn.primary.block', { type: 'submit' }, 'Enviar link'));
  mount(root, page('Recuperar senha', h('p.muted', 'Enviaremos um link temporário para você definir uma nova senha.'), form));
}

export function resetView(root, _p, query) {
  const tokenValue = query.get('token');
  const form = h('form.stack', { onsubmit: async (e) => {
    e.preventDefault();
    try {
      await post('/api/auth/reset', { token: tokenValue, password: formData(form).password });
      toast('Senha alterada! Entre com a nova senha.', 'ok');
      navigate('/entrar');
    } catch (err) { showFieldErrors(form, err); toast(err.message, 'error'); }
  } },
  field('Nova senha', h('input', { name: 'password', type: 'password', autocomplete: 'new-password', required: true, autofocus: true }), 'Mínimo de 8 caracteres, com letras e números.'),
  h('button.btn.primary.block', { type: 'submit' }, 'Salvar nova senha'));
  mount(root, page('Definir nova senha', tokenValue ? form : h('p', 'Link inválido.')));
}

export function noticeView(root, _p, query) {
  const tipo = query.get('tipo');
  const map = {
    verificado: ['E-mail confirmado! ✅', 'Partidas ranqueadas e chat livre liberados.'],
    consentimento: ['Consentimento registrado ✅', 'Obrigado! A conta do menor está liberada para uso.'],
    erro: ['Ops!', query.get('msg') || 'Algo deu errado.'],
  };
  const [title, text] = map[tipo] || map.erro;
  if (tipo === 'verificado') window.dispatchEvent(new Event('auth-changed'));
  mount(root, page(title, h('p', text), h('a.btn.primary', { href: '#/' }, 'Ir para o lobby')));
}
