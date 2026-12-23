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
}

function lyLimparTransicao() {
  const conteudo = document.getElementById('app-conteudo');
  if (conteudo) conteudo.classList.remove('ly-entrar-direita', 'ly-entrar-esquerda', 'ly-entrar-subir');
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
})();
