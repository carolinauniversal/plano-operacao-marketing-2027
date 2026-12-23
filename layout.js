// ===== LAYOUT: menu lateral à esquerda e transições entre as telas =====
// O menu recolhe para ficar só com os ícones (escolha guardada no aparelho).
// No celular vira uma gaveta. Ao trocar de tela, o conteúdo entra deslizando como no iOS.
// Usa as globais de index.html: ABAS_MENU (navegarGestor chama lyTransicao).

const LY_CHAVE_RECOLHIDO = 'universal-menu-recolhido';
let lyAbaAnterior = null;
let lyTimerTransicao = null;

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

// ===== Gráficos legíveis sobre o fundo escuro =====
// Os gráficos foram desenhados para fundo branco. Aqui as cores de eixos, grade, legenda e
// séries pretas viram claras na tela; na impressão (papel branco) voltam às originais.
const LY_COR_ESCURA = { '#171717': '#f5f5f5', '#0b0b0b': '#f5f5f5', '#000': '#f5f5f5', '#000000': '#f5f5f5', '#111': '#f5f5f5', '#18181b': '#e5e5e5', '#27272a': '#a3a3a3', '#52525b': '#a1a1aa' };
const LY_BORDA_CLARA = { '#fff': 'rgba(0, 0, 0, 0.35)', '#ffffff': 'rgba(0, 0, 0, 0.35)' };

function lyTrocarCor(cor, mapa) {
  if (Array.isArray(cor)) return cor.map(c => lyTrocarCor(c, mapa));
  return typeof cor === 'string' && mapa[cor.toLowerCase()] ? mapa[cor.toLowerCase()] : cor;
}

function lyTemaGrafico(grafico, escuro) {
  const o = grafico.options || {};
  const texto = escuro ? '#cfcfcf' : '#52514e';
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
    if (circular && og.borderColor === undefined) ds.borderColor = escuro ? 'rgba(20, 2, 6, 0.9)' : '#ffffff';
  });
}

function lyPrepararGraficos() {
  if (typeof Chart === 'undefined' || !Chart.defaults || Chart.lyTema) return;
  Chart.defaults.color = '#cfcfcf';
  Chart.defaults.borderColor = 'rgba(255, 255, 255, 0.09)';
  const Original = Chart;
  // Todo "new Chart(...)" do app passa por aqui (os scripts usam a global Chart na hora de criar)
  class ChartTema extends Original {
    constructor(item, config) {
      super(item, config);
      try { lyTemaGrafico(this, !window.matchMedia('print').matches); this.update('none'); } catch (e) { console.warn('Tema do gráfico:', e); }
    }
  }
  ChartTema.lyTema = true;
  window.Chart = ChartTema;
  const aplicarTodos = escuro => Object.values(Original.instances || {}).forEach(g => {
    try { lyTemaGrafico(g, escuro); g.update('none'); } catch (e) { /* gráfico já destruído */ }
  });
  window.addEventListener('beforeprint', () => aplicarTodos(false));
  window.addEventListener('afterprint', () => aplicarTodos(true));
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

  // Esmaecer: caixas que surgem logo após trocar de tela, janelas que fecham e avisos que somem
  const observador = new MutationObserver(mudancas => {
    const novasCaixas = [];
    for (const m of mudancas) {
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
  });
  observador.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
})();
