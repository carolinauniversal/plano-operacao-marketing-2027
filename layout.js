// ===== LAYOUT: menu lateral à esquerda e transições entre as telas =====
// O menu recolhe para ficar só com os ícones (escolha guardada no aparelho).
// No celular vira uma gaveta. Ao trocar de tela, o conteúdo entra deslizando como no iOS.
// Usa as globais de index.html: ABAS_MENU (navegarGestor chama lyTransicao).

const LY_CHAVE_RECOLHIDO = 'universal-menu-recolhido';
let lyAbaAnterior = null;
let lyTimerTransicao = null;
let lyQuadroTinta = 0;

function lyAplicarRecolhido(recolhido) {
  document.body.classList.toggle('menu-recolhido', recolhido);
  const b = document.getElementById('btnRecolherMenu');
  if (b) {
    const rotulo = recolhido ? 'Expandir menu' : 'Recolher menu';
    b.setAttribute('aria-label', rotulo);
    b.title = rotulo;
    b.setAttribute('aria-expanded', String(!recolhido));
  }
}

function lyAlternarRecolhido() {
  const recolhido = !document.body.classList.contains('menu-recolhido');
  lyAplicarRecolhido(recolhido);
  try { localStorage.setItem(LY_CHAVE_RECOLHIDO, recolhido ? '1' : '0'); } catch (e) { /* sem armazenamento */ }
}

function lyAlternarMenuCelular(abrir) {
  const aberto = typeof abrir === 'boolean' ? abrir : !document.body.classList.contains('menu-celular-aberto');
  document.body.classList.toggle('menu-celular-aberto', aberto);
  const b = document.getElementById('btnMenuCelular');
  if (b) { b.setAttribute('aria-expanded', String(aberto)); b.setAttribute('aria-label', aberto ? 'Fechar menu' : 'Abrir menu'); }
  if (aberto) {
    const ativo = document.querySelector('#menu-lateral .menu-item.bg-red-600') || document.querySelector('#menu-lateral .menu-item:not(.hidden)');
    if (ativo) setTimeout(() => ativo.focus(), 200);
  }
}
function lyFecharMenuCelular() { lyAlternarMenuCelular(false); }

// Transição da tela: para baixo no menu entra pela direita; para cima, pela esquerda (como "voltar" no iOS)
function lyTransicao(aba) {
  const conteudo = document.getElementById('app-conteudo');
  if (!conteudo || aba === lyAbaAnterior) return;
  const ordem = [...document.querySelectorAll('#nav-principal button[data-aba]')].map(b => b.id);
  let sentido = 'subir';
  if (lyAbaAnterior !== null && typeof ABAS_MENU !== 'undefined') {
    sentido = ordem.indexOf(ABAS_MENU[aba]) >= ordem.indexOf(ABAS_MENU[lyAbaAnterior]) ? 'direita' : 'esquerda';
  }
  lyAbaAnterior = aba;
  const botao = typeof ABAS_MENU !== 'undefined' && document.getElementById(ABAS_MENU[aba]);
  if (botao && botao.offsetParent) { const r = botao.getBoundingClientRect(); lyEstilhacar(r.right - 12, r.top + r.height / 2, 16, 240); }
  conteudo.classList.remove('ly-entrar-direita', 'ly-entrar-esquerda', 'ly-entrar-subir');
  void conteudo.offsetWidth; // reinicia a animação
  conteudo.classList.add(`ly-entrar-${sentido}`);
  // Garantia: se a animação não rodar (aba em segundo plano etc.), o conteúdo não fica invisível
  clearTimeout(lyTimerTransicao);
  lyTimerTransicao = setTimeout(lyLimparTransicao, 900);
  // As caixas da tela nova esmaecem ao aparecer (inclusive as que chegam logo depois, ao carregar os dados)
  lyJanelaCaixasAte = Date.now() + 1500;
  lyCaixasEnfileiradas = 0;
  lyEsmaecerCaixas(conteudo.querySelectorAll(LY_SELETOR_CAIXA));
}

// ===== Caixas de vidro esmaecendo =====
const LY_SELETOR_CAIXA = '.bg-white.rounded-xl, .bg-white.rounded-2xl, .glass-card';
let lyJanelaCaixasAte = 0;
let lyCaixasEnfileiradas = 0;

function lyEsmaecerCaixas(lista) {
  for (const el of lista) {
    if (lyCaixasEnfileiradas >= 14) break; // além disso o efeito só atrasaria a leitura
    if (!el.isConnected || el.offsetParent === null || el.classList.contains('ly-caixa-entrar')) continue;
    if (el.parentElement && el.parentElement.closest('.ly-caixa-entrar')) continue; // a caixa de fora já anima
    el.style.animationDelay = `${lyCaixasEnfileiradas * 45}ms`;
    el.classList.add('ly-caixa-entrar');
    lyCaixasEnfileiradas++;
    const limpar = () => { el.classList.remove('ly-caixa-entrar'); el.style.animationDelay = ''; };
    el.addEventListener('animationend', ev => { if (ev.target === el) limpar(); }, { once: true });
    setTimeout(limpar, 1600); // garantia, como na transição da tela
  }
}

// ===== Janelas e avisos esmaecendo ao fechar =====
// O app esconde (classe hidden) ou remove a janela na hora; aqui fica uma cópia só visual,
// sem ids e sem cliques, que esmaece e some. Assim o estado do app não muda nem espera.
function lyFantasma(original, ondeColocar, antesDe) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const copia = original.cloneNode(true);
  copia.removeAttribute('id');
  copia.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
  copia.setAttribute('aria-hidden', 'true');
  copia.inert = true;
  return { copia, colocar: () => ondeColocar.insertBefore(copia, antesDe && antesDe.parentNode === ondeColocar ? antesDe : null) };
}

function lyFantasmaJanela(janela) {
  const f = lyFantasma(janela, document.body);
  if (!f) return;
  f.copia.classList.remove('hidden', 'fixed', 'inset-0', 'flex');
  f.copia.classList.add('ly-fantasma');
  // mantém a centralização da caixa
  f.copia.style.display = 'flex';
  f.copia.style.alignItems = getComputedStyle(janela).alignItems || 'center';
  f.copia.style.justifyContent = 'center';
  f.colocar();
  // O vidro da janela estilhaça enquanto ela some
  const caixa = f.copia.firstElementChild;
  const r = caixa && caixa.getBoundingClientRect();
  if (r && r.width) lyEstilhacar(0, 0, 22, 260, { left: r.left, top: r.top, width: r.width, height: r.height });
  const sair = () => f.copia.remove();
  f.copia.addEventListener('animationend', ev => { if (ev.target === f.copia) sair(); });
  setTimeout(sair, 600);
}

function lyEhJanela(el) {
  return el && el.nodeType === 1 && el.classList.contains('fixed') && el.classList.contains('inset-0') && !el.classList.contains('ly-fantasma');
}

function lyLimparTransicao() {
  const conteudo = document.getElementById('app-conteudo');
  if (conteudo) conteudo.classList.remove('ly-entrar-direita', 'ly-entrar-esquerda', 'ly-entrar-subir');
}

// ===== Tema claro / escuro e efeitos (escolhas guardadas no aparelho) =====
const LY_CHAVE_TEMA = 'universal-tema';
const LY_CHAVE_EFEITOS = 'universal-efeitos';
const lyRaiz = document.documentElement;
const lyEscuro = () => lyRaiz.dataset.tema === 'escuro';
const lyEfeitosCompletos = () => lyRaiz.dataset.efeitos !== 'suaves' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const LY_ICONE_SOL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2v2.2M12 19.8V22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2 12h2.2M19.8 12H22M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>';
const LY_ICONE_LUA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z"/></svg>';

// Cores dos relatórios (relatorios.js) que são desenhadas direto no gráfico
const LY_REL_CLARO = { tinta: '#0b0b0b', tinta2: '#52514e', mudo: '#898781', grade: '#e1e0d9', eixo: '#c3c2b7', superficie: '#ffffff' };
const LY_REL_ESCURO = { tinta: '#f2f2f3', tinta2: '#cfcfd4', mudo: '#a3a3aa', grade: 'rgba(255, 255, 255, 0.09)', eixo: 'rgba(255, 255, 255, 0.22)', superficie: '#1c1c20' };

function lyAtualizarBotoesTema() {
  const bt = document.getElementById('btnTema');
  if (bt) {
    const escuro = lyEscuro();
    bt.innerHTML = `${escuro ? LY_ICONE_SOL : LY_ICONE_LUA}<span class="hidden lg:inline">${escuro ? 'Claro' : 'Escuro'}</span>`;
    bt.setAttribute('aria-label', escuro ? 'Usar o tema claro' : 'Usar o tema escuro');
    bt.title = bt.getAttribute('aria-label');
  }
  const be = document.getElementById('btnEfeitos');
  if (be) {
    const completos = lyRaiz.dataset.efeitos !== 'suaves';
    be.innerHTML = `<span aria-hidden="true">${completos ? '✦' : '✧'}</span><span class="hidden lg:inline">${completos ? 'Efeitos' : 'Efeitos suaves'}</span>`;
    be.setAttribute('aria-pressed', String(completos));
    be.title = completos ? 'Efeitos completos (3D e vidro). Clique para deixar suave.' : 'Efeitos suaves. Clique para ativar 3D e vidro.';
  }
}

function lyAplicarTema(tema) {
  lyRaiz.dataset.tema = tema === 'claro' ? 'claro' : 'escuro';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', lyEscuro() ? '#111113' : '#f8f3f3');
  if (typeof REL_COR !== 'undefined') Object.assign(REL_COR, lyEscuro() ? LY_REL_ESCURO : LY_REL_CLARO);
  lyAplicarTemaGraficos(lyEscuro());
  lyAtualizarBotoesTema();
}

function lyAlternarTema(ev) {
  const novo = lyEscuro() ? 'claro' : 'escuro';
  try { localStorage.setItem(LY_CHAVE_TEMA, novo); } catch (e) { /* sem armazenamento */ }
  // O vidro estilhaça no botão e a tela se refaz no outro tema
  const b = ev && ev.currentTarget ? ev.currentTarget.getBoundingClientRect() : null;
  if (b) lyEstilhacar(b.left + b.width / 2, b.top + b.height / 2, 26, 260);
  const conteudo = document.getElementById('app-conteudo');
  lyAplicarTema(novo);
  if (conteudo && lyEfeitosCompletos() && !document.getElementById('app-principal').classList.contains('hidden')) {
    conteudo.classList.remove('ly-entrar-direita', 'ly-entrar-esquerda', 'ly-entrar-subir');
    void conteudo.offsetWidth;
    conteudo.classList.add('ly-entrar-subir');
    clearTimeout(lyTimerTransicao);
    lyTimerTransicao = setTimeout(lyLimparTransicao, 900);
  }
}

function lyAlternarEfeitos() {
  const novo = lyRaiz.dataset.efeitos === 'suaves' ? 'completos' : 'suaves';
  lyRaiz.dataset.efeitos = novo;
  try { localStorage.setItem(LY_CHAVE_EFEITOS, novo); } catch (e) { /* sem armazenamento */ }
  if (novo === 'suaves') document.querySelectorAll('.vidro-3d').forEach(el => { el.style.transform = ''; el.classList.remove('vidro-sobre'); });
  lyAtualizarBotoesTema();
  if (typeof notificar === 'function') notificar(novo === 'suaves' ? 'Efeitos suaves: sem 3D nem estilhaços.' : 'Efeitos completos: vidro, 3D e estilhaços.');
}

// ===== Vidro estilhaçando =====
// Cacos de vidro saem do ponto do clique e caem girando em 3D. Leve: poucos elementos, só transform e opacidade.
function lyCamadaCacos() {
  let c = document.getElementById('vidro-estilhacos');
  if (!c) { c = document.createElement('div'); c.id = 'vidro-estilhacos'; c.setAttribute('aria-hidden', 'true'); document.body.appendChild(c); }
  return c;
}
const lyAleat = (a, b) => a + Math.random() * (b - a);
function lyFormaCaco() {
  const p = () => `${Math.round(lyAleat(0, 100))}% ${Math.round(lyAleat(0, 100))}%`;
  const formas = [
    () => `polygon(50% 0%, 100% ${Math.round(lyAleat(55, 100))}%, 0% 100%)`,
    () => `polygon(0% 0%, 100% ${Math.round(lyAleat(0, 40))}%, ${Math.round(lyAleat(50, 100))}% 100%, 0% ${Math.round(lyAleat(60, 100))}%)`,
    () => `polygon(${p()}, ${p()}, ${p()})`
  ];
  return formas[Math.floor(Math.random() * formas.length)]();
}
// area: { left, top, width, height } → cacos espalhados pela área (fechar janela); sem área → saem do ponto
function lyEstilhacar(x, y, qtd = 10, alcance = 150, area = null) {
  if (!lyEfeitosCompletos() || typeof Element.prototype.animate !== 'function') return;
  const camada = lyCamadaCacos();
  const n = Math.min(qtd, 40);
  for (let i = 0; i < n; i++) {
    const caco = document.createElement('div');
    caco.className = 'vidro-caco';
    const tam = area ? lyAleat(18, 64) : lyAleat(8, 26);
    caco.style.width = `${tam}px`;
    caco.style.height = `${tam * lyAleat(0.6, 1.3)}px`;
    caco.style.clipPath = lyFormaCaco();
    const ox = area ? area.left + Math.random() * area.width : x;
    const oy = area ? area.top + Math.random() * area.height : y;
    const ang = area ? Math.atan2(oy - (area.top + area.height / 2), ox - (area.left + area.width / 2)) : lyAleat(0, Math.PI * 2);
    const dist = lyAleat(alcance * 0.35, alcance);
    const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist + lyAleat(40, 140); // a gravidade puxa para baixo
    const rx = lyAleat(-540, 540), ry = lyAleat(-540, 540), rz = lyAleat(-240, 240);
    camada.appendChild(caco);
    const anim = caco.animate([
      { transform: `translate3d(${ox}px, ${oy}px, 0) rotateX(0) rotateY(0) rotateZ(0) scale(1)`, opacity: 0.95 },
      { transform: `translate3d(${ox + dx * 0.6}px, ${oy + dy * 0.4}px, 60px) rotateX(${rx * 0.6}deg) rotateY(${ry * 0.6}deg) rotateZ(${rz * 0.6}deg) scale(0.9)`, opacity: 0.85, offset: 0.45 },
      { transform: `translate3d(${ox + dx}px, ${oy + dy}px, -40px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(0.55)`, opacity: 0 }
    ], { duration: lyAleat(650, 1100), easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)', delay: lyAleat(0, 60), fill: 'forwards' });
    anim.onfinish = () => caco.remove();
    setTimeout(() => caco.remove(), 1500);
  }
}

// ===== Vidro em 3D: inclina na direção do cursor, com reflexo de luz =====
const LY_SELETOR_3D = '.vidro-tinto, .glass-card, #app-conteudo .bg-white.rounded-xl, #app-conteudo .bg-white.rounded-2xl, #app-conteudo div.bg-white.rounded-lg';
const LY_INTERATIVOS = 'button, a[href], input, select, textarea, label, summary, [onclick], [role="button"], [contenteditable="true"]';
let lyAlvo3d = null, lyQuadro3d = 0, lyAlvoBruto = null, lyAlvoInclina = false;
function lySair3d(el) {
  if (!el) return;
  el.style.transform = '';
  el.classList.remove('vidro-sobre');
  // Depois de voltar à posição, libera a camada de vídeo (will-change) — senão cada cartão já tocado ficava com uma
  setTimeout(() => { if (el !== lyAlvo3d) el.classList.remove('vidro-3d'); }, 500);
}
function lyMover3d(ev) {
  if (!lyEfeitosCompletos() || ev.pointerType === 'touch') return;
  const alvo = ev.target.closest && ev.target.closest(LY_SELETOR_3D);
  // Só inclinam blocos que apenas mostram informação. Cartões e painéis com botões, campos, links ou clique
  // (Kanban, Grupos e permissões, listas...) ficam parados: o movimento tirava o alvo de baixo do cursor e o clique se perdia.
  if (alvo !== lyAlvoBruto) {
    lyAlvoBruto = alvo;
    lyAlvoInclina = !!alvo && !!alvo.closest('#app-conteudo') && !alvo.classList.contains('kb-cartao')
      && !alvo.matches('[onclick]') && !alvo.closest('[onclick]') && !alvo.querySelector(LY_INTERATIVOS);
  }
  const el = lyAlvoInclina ? alvo : null;
  if (el !== lyAlvo3d) { lySair3d(lyAlvo3d); lyAlvo3d = el; }
  if (!el) return;
  // Sobre botões, links e campos o cartão fica parado, para o clique acertar o alvo
  if (ev.target.closest('button, a, input, select, textarea, label, summary')) return;
  const x = ev.clientX, y = ev.clientY;
  // Medidas só dentro do quadro de animação (medir a cada movimento do mouse forçava o navegador a recalcular a página)
  cancelAnimationFrame(lyQuadro3d);
  lyQuadro3d = requestAnimationFrame(() => {
    if (el !== lyAlvo3d) return;
    const r = el.getBoundingClientRect();
    if (r.height > 340 || r.width > 760) return; // caixas grandes não inclinam
    if (!el.classList.contains('vidro-3d')) el.classList.add('vidro-3d');
    const px = (x - r.left) / r.width, py = (y - r.top) / r.height;
    el.style.setProperty('--mx', `${Math.round(px * 100)}%`);
    el.style.setProperty('--my', `${Math.round(py * 100)}%`);
    const max = r.height < 140 ? 7 : 4;
    el.style.transform = `perspective(900px) rotateX(${((0.5 - py) * max).toFixed(2)}deg) rotateY(${((px - 0.5) * max).toFixed(2)}deg) translateZ(6px)`;
    el.classList.add('vidro-sobre');
  });
}

// ===== Blocos de indicadores em vidro colorido =====
// Usa a cor da borda do bloco quando ela existe (significado: alerta, atraso...); sem cor, segue a sequência das imagens de referência.
const LY_TINTAS = ['#ef4444', '#f59e0b', '#3b82f6', '#a855f7', '#10b981'];
function lyEhBlocoIndicador(el) {
  if (el.nodeType !== 1 || el.tagName !== 'DIV' || !/\brounded/.test(el.className) || !/\bp-3\b/.test(el.className)) return false;
  const p = el.firstElementChild;
  if (!p || p.tagName !== 'P' || !/uppercase/.test(p.className)) return false;
  return el.children.length >= 2 && el.children.length <= 5 && !el.closest('.fixed.inset-0, #rel-destaques');
}
function lyTingir(raiz, grades = null) {
  if (!raiz || !raiz.querySelectorAll) return;
  (grades || raiz.querySelectorAll('.grid')).forEach(grade => {
    const blocos = [...grade.children].filter(lyEhBlocoIndicador);
    if (blocos.length < 2) return;
    blocos.forEach((el, i) => {
      if (el.dataset.lyTinta) return;
      const bordaEsq = el.style.borderLeftColor;
      const cor = bordaEsq && bordaEsq !== 'transparent' ? bordaEsq : LY_TINTAS[i % LY_TINTAS.length];
      el.style.setProperty('--tinta', cor);
      el.dataset.lyTinta = '1';
      el.classList.add('vidro-tinto');
    });
  });
}

// ===== Gráficos legíveis nos dois temas =====
// Os gráficos foram desenhados para fundo branco. No tema escuro, eixos, grade, legenda e
// séries pretas viram claras; no claro e na impressão (papel branco) ficam as originais.
const LY_COR_ESCURA = { '#171717': '#f5f5f5', '#0b0b0b': '#f5f5f5', '#000': '#f5f5f5', '#000000': '#f5f5f5', '#111': '#f5f5f5', '#18181b': '#e5e5e5', '#27272a': '#a3a3a3', '#52525b': '#a1a1aa' };
const LY_BORDA_CLARA = { '#fff': 'rgba(0, 0, 0, 0.35)', '#ffffff': 'rgba(0, 0, 0, 0.35)' };

function lyTrocarCor(cor, mapa) {
  if (Array.isArray(cor)) return cor.map(c => lyTrocarCor(c, mapa));
  return typeof cor === 'string' && mapa[cor.toLowerCase()] ? mapa[cor.toLowerCase()] : cor;
}

function lyTemaGrafico(grafico, escuro) {
  const o = grafico.options || {};
  const texto = escuro ? '#cfcfd4' : '#52514e';
  const grade = escuro ? 'rgba(255, 255, 255, 0.09)' : '#e5e5e5';
  const eixo = escuro ? 'rgba(255, 255, 255, 0.22)' : '#c3c2b7';
  Object.values(o.scales || {}).forEach(s => {
    if (!s) return;
    if (s.ticks) s.ticks.color = texto;
    if (s.grid) s.grid.color = grade;
    if (s.border) s.border.color = eixo;
    if (s.title) s.title.color = texto;
  });
  const p = o.plugins || {};
  if (p.legend && p.legend.labels) p.legend.labels.color = texto;
  if (p.title) p.title.color = texto;
  const circular = ['doughnut', 'pie', 'polarArea'].includes(grafico.config && grafico.config.type);
  ((grafico.data && grafico.data.datasets) || []).forEach(ds => {
    if (!ds._lyOriginal) ds._lyOriginal = { borderColor: ds.borderColor, backgroundColor: ds.backgroundColor };
    const og = ds._lyOriginal;
    ds.backgroundColor = escuro ? lyTrocarCor(og.backgroundColor, LY_COR_ESCURA) : og.backgroundColor;
    ds.borderColor = escuro ? lyTrocarCor(lyTrocarCor(og.borderColor, LY_COR_ESCURA), LY_BORDA_CLARA) : og.borderColor;
    if (circular && og.borderColor === undefined) ds.borderColor = escuro ? 'rgba(17, 17, 19, 0.9)' : '#ffffff';
  });
}

let lyChartOriginal = null;
function lyAplicarTemaGraficos(escuro) {
  const C = lyChartOriginal || window.Chart;
  if (!C || !C.defaults) return;
  C.defaults.color = escuro ? '#cfcfd4' : '#52514e';
  C.defaults.borderColor = escuro ? 'rgba(255, 255, 255, 0.09)' : '#e5e5e5';
  Object.values(C.instances || {}).forEach(g => {
    try { lyTemaGrafico(g, escuro); g.update('none'); } catch (e) { /* gráfico já destruído */ }
  });
}

function lyPrepararGraficos() {
  if (typeof Chart === 'undefined' || !Chart.defaults || Chart.lyTema) return;
  const Original = Chart;
  lyChartOriginal = Original;
  // Todo "new Chart(...)" do app passa por aqui (os scripts usam a global Chart na hora de criar)
  class ChartTema extends Original {
    constructor(item, config) {
      super(item, config);
      try { lyTemaGrafico(this, lyEscuro() && !window.matchMedia('print').matches); this.update('none'); } catch (e) { console.warn('Tema do gráfico:', e); }
    }
  }
  ChartTema.lyTema = true;
  window.Chart = ChartTema;
  window.addEventListener('beforeprint', () => lyAplicarTemaGraficos(false));
  window.addEventListener('afterprint', () => lyAplicarTemaGraficos(lyEscuro()));
}
(function lyIniciar() {
  let recolhido = false;
  try { recolhido = localStorage.getItem(LY_CHAVE_RECOLHIDO) === '1'; } catch (e) { recolhido = false; }
  lyAplicarRecolhido(recolhido);

  const conteudo = document.getElementById('app-conteudo');
  // Sem transformação depois da animação (não interfere em elementos fixos)
  if (conteudo) conteudo.addEventListener('animationend', ev => {
    if (ev.target === conteudo) lyLimparTransicao();
  });
  // Escolher uma tela no celular fecha a gaveta
  document.addEventListener('click', ev => {
    if (ev.target.closest && ev.target.closest('#menu-lateral .menu-item')) lyFecharMenuCelular();
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && document.body.classList.contains('menu-celular-aberto')) lyFecharMenuCelular();
  });
  // Voltando ao tamanho de computador, a gaveta não fica presa aberta
  window.matchMedia('(min-width: 768px)').addEventListener('change', m => { if (m.matches) lyFecharMenuCelular(); });

  lyPrepararGraficos();
  lyAplicarTema(lyRaiz.dataset.tema === 'claro' ? 'claro' : 'escuro');
  if (!lyRaiz.dataset.efeitos) lyRaiz.dataset.efeitos = 'completos';
  lyAtualizarBotoesTema();
  // Cada clique em botão: pequenos cacos de vidro saem do ponto tocado
  document.addEventListener('pointerdown', ev => {
    const b = ev.target.closest && ev.target.closest('button, [role=button], summary, a[href]');
    if (!b || b.disabled || b.closest('#vidro-estilhacos')) return;
    lyEstilhacar(ev.clientX, ev.clientY, b.classList.contains('menu-item') ? 12 : 8, b.classList.contains('menu-item') ? 170 : 110);
  }, { passive: true });
  document.addEventListener('pointermove', lyMover3d, { passive: true });
  document.addEventListener('pointerleave', () => { lySair3d(lyAlvo3d); lyAlvo3d = null; });
  lyTingir(conteudo);

  // Esmaecer: caixas que surgem logo após trocar de tela, janelas que fecham e avisos que somem
  // Grades a colorir: só as que receberam conteúdo novo (antes a tela inteira era varrida a cada mudança)
  const gradesPendentes = new Set();
  const marcarGrades = n => {
    if (n.nodeType !== 1 || !conteudo || !conteudo.contains(n)) return;
    if (n.classList.contains('grid')) gradesPendentes.add(n);
    if (n.parentElement && n.parentElement.classList.contains('grid')) gradesPendentes.add(n.parentElement);
    if (n.firstElementChild) n.querySelectorAll('.grid').forEach(g => gradesPendentes.add(g));
  };
  const observador = new MutationObserver(mudancas => {
    const novasCaixas = [];
    for (const m of mudancas) {
      if (m.type === 'childList') m.addedNodes.forEach(marcarGrades);
      if (m.type === 'attributes') {
        const el = m.target;
        const estavaVisivel = !String(m.oldValue || '').split(/\s+/).includes('hidden');
        if (lyEhJanela(el) && estavaVisivel && el.classList.contains('hidden')) lyFantasmaJanela(el);
        continue;
      }
      for (const n of m.removedNodes) {
        if (n.nodeType !== 1 || n.isConnected) continue;
        if (lyEhJanela(n) && !n.classList.contains('hidden')) lyFantasmaJanela(n);
        else if (m.target.id === 'toast-area' && !n.classList.contains('ly-aviso-sair')) {
          const f = lyFantasma(n, m.target, m.nextSibling);
          if (f) {
            f.copia.classList.add('ly-aviso-sair');
            f.colocar();
            setTimeout(() => f.copia.remove(), 400);
          }
        }
      }
      if (Date.now() < lyJanelaCaixasAte && conteudo && conteudo.contains(m.target)) {
        for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.matches(LY_SELETOR_CAIXA)) novasCaixas.push(n);
          n.querySelectorAll(LY_SELETOR_CAIXA).forEach(c => novasCaixas.push(c));
        }
      }
    }
    if (novasCaixas.length) lyEsmaecerCaixas(novasCaixas);
    if (!gradesPendentes.size) return;
    cancelAnimationFrame(lyQuadroTinta);
    lyQuadroTinta = requestAnimationFrame(() => {
      const grades = [...gradesPendentes].filter(g => g.isConnected);
      gradesPendentes.clear();
      lyTingir(conteudo, grades);
    });
  });
  observador.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
})();
