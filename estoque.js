// ===== ESTOQUE DE BRINDES E MATERIAIS DE PDV =====
// Itens, saldos por estoque físico (cadastro "estoque_local": Aéreo Logística, Loja...) e movimentações
// em documentos numerados: entrada (ENT), saída/checkout (SAI), transferência (TRF), ajuste de inventário (AJU)
// e estorno (EST). O banco grava pelas funções estoque_registrar / estoque_estornar e não deixa saldo negativo.
// Permissões: estoque.ver · estoque_itens.inserir/alterar/excluir · estoque.entrada · estoque.saida
//             estoque.ajustar · estoque.estornar · estoque_custos.ver (custos e valor do estoque)
// Usa as globais de index.html: clienteSupabase, pode, podeAlgum, escaparHtml, notificar, mensagemErro, formatarData,
// fmtDataHora, formatarMoeda, dataLocalISO, abrirDialogo, projetos, usuarios, equipeAtribuivel; de admin.js: cadItens,
// admCadastros; de projetos-pagina.js: planos; de compras.js: cmpCompras.

let estItens = [];
let estDocs = [];
let estMovs = [];
let estCustos = new Map();     // movimento_id → custo unitário
let estSaldos = new Map();     // `${item}|${local}` → saldo
let estCampanhas = [];
let estErro = '';
let estAba = 'saldos';
let estOp = null;              // operação em montagem (entrada, saída/checkout ou ajuste)
const estFiltro = { busca: '', categoria: '', local: '', situacao: '', inativos: false };
const estFiltroMov = { periodo: '30', tipo: '', local: '', busca: '', item: '' };

const EST_TIPOS = {
  entrada: { rotulo: 'Entrada', cor: 'bg-emerald-100 text-emerald-800' },
  saida: { rotulo: 'Saída', cor: 'bg-red-100 text-red-800' },
  transferencia: { rotulo: 'Transferência', cor: 'bg-sky-100 text-sky-800' },
  ajuste: { rotulo: 'Ajuste de inventário', cor: 'bg-amber-100 text-amber-800' },
  estorno: { rotulo: 'Estorno', cor: 'bg-neutral-200 text-neutral-700' }
};
const EST_DESTINOS = {
  estoque: { rotulo: 'Outro estoque', ajuda: 'Transferência entre estoques' },
  funcionario: { rotulo: 'Funcionário', ajuda: 'Entrega para uma pessoa da empresa' },
  cliente: { rotulo: 'Cliente', ajuda: 'Entrega para um cliente' },
  uso_interno: { rotulo: 'Uso interno do Marketing', ajuda: 'Eventos, ações e uso do time' }
};
const EST_PERIODOS = [['30', 'Últimos 30 dias'], ['mes', 'Este mês'], ['ano', 'Este ano'], ['', 'Todo o período']];
const EST_BTN = {
  primario: 'px-3 py-1.5 rounded bg-red-600 hover:bg-red-700 text-white text-xs font-black',
  escuro: 'px-3 py-1.5 rounded bg-neutral-900 hover:bg-neutral-700 text-white text-xs font-bold',
  neutro: 'px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-xs font-bold text-neutral-800',
  mini: 'px-2 py-1 rounded border border-neutral-300 hover:bg-neutral-100 text-[11px] font-bold text-neutral-800'
};
const EST_CAMPO = 'w-full border border-neutral-300 rounded p-2 text-xs outline-none focus:ring-2 focus:ring-red-600 bg-white';
const EST_ROTULO = 'block text-[10px] font-bold uppercase text-neutral-600 mb-1';

// ---------- Permissões ----------
const estPodeVer = () => podeAlgum('estoque.ver', 'estoque.entrada', 'estoque.saida', 'estoque.ajustar');
const estVeCustos = () => pode('estoque_custos.ver');

// ---------- Carga ----------
// O servidor devolve no máximo 1000 linhas por consulta: busca em páginas
async function estPaginar(montar) {
  const todas = [];
  for (let de = 0; de < 200000; de += 1000) {
    const { data, error } = await montar().range(de, de + 999);
    if (error) return { data: null, error };
    todas.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return { data: todas, error: null };
}

async function estCarregar() {
  if (!estPodeVer()) {
    estItens = []; estDocs = []; estMovs = []; estCustos = new Map(); estSaldos = new Map(); estCampanhas = [];
    estAtualizarBadge();
    return;
  }
  const [it, sd, dc, mv, cu, cp] = await Promise.all([
    estPaginar(() => clienteSupabase.from('estoque_itens').select('*').order('nome')),
    estPaginar(() => clienteSupabase.from('estoque_saldos').select('*')),
    estPaginar(() => clienteSupabase.from('estoque_documentos').select('*').order('data', { ascending: false }).order('criado_em', { ascending: false })),
    estPaginar(() => clienteSupabase.from('estoque_movimentos').select('id,documento_id,item_id,local_id,quantidade').order('criado_em')),
    estVeCustos() ? estPaginar(() => clienteSupabase.from('estoque_custos').select('*')) : Promise.resolve({ data: [] }),
    clienteSupabase.rpc('estoque_campanhas')
  ]);
  const falha = [it, sd, dc, mv].find(r => r.error);
  // Banco ainda sem as tabelas (migração pendente): a aplicação segue funcionando
  estErro = falha ? mensagemErro(falha.error) : '';
  if (falha) console.warn('Estoque:', falha.error.message);
  estItens = it.data || [];
  estDocs = dc.data || [];
  estMovs = (mv.data || []).map(m => ({ ...m, quantidade: Number(m.quantidade) }));
  estSaldos = new Map((sd.data || []).map(s => [`${s.item_id}|${s.local_id}`, Number(s.saldo)]));
  estCustos = new Map(((cu && !cu.error && cu.data) || []).map(c => [c.movimento_id, Number(c.custo_unitario)]));
  estCampanhas = (cp && !cp.error && cp.data) || [];
  estAtualizarBadge();
}

// ---------- Consultas ----------
const estItem = id => estItens.find(i => i.id === id);
const estNomeItem = i => i ? `${i.nome}${i.variacao ? ` — ${i.variacao}` : ''}` : 'Item removido';
const estCad = id => (typeof admCadastros !== 'undefined' && admCadastros.find(c => c.id === id)) || null;
const estNomeCad = (id, padrao = '—') => { const c = estCad(id); return c ? c.nome : padrao; };
const estLocaisAtivos = () => cadItens('estoque_local', true);
const estSaldo = (item, local) => estSaldos.get(`${item}|${local}`) || 0;
const estTotal = item => [...estSaldos.entries()].reduce((s, [k, v]) => (k.startsWith(item + '|') ? s + v : s), 0);
const estQ = n => Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const estUn = i => i ? estNomeCad(i.unidade_id, 'un.').toLowerCase() : '';
const estAbaixo = i => i.ativo && Number(i.estoque_minimo) > 0 && estTotal(i.id) < Number(i.estoque_minimo);
const estDoc = id => estDocs.find(d => d.id === id);
const estMovsDoc = id => estMovs.filter(m => m.documento_id === id);
// Estoques nas colunas: os ativos e os inativos que ainda têm saldo
function estLocaisColunas() {
  const ativos = estLocaisAtivos();
  const extras = cadItens('estoque_local').filter(l => !l.ativo && [...estSaldos.entries()].some(([k, v]) => k.endsWith('|' + l.id) && v !== 0));
  return [...ativos, ...extras];
}
// Custo médio das entradas com custo informado
function estCustoMedio(item) {
  let q = 0, v = 0;
  estMovs.forEach(m => { if (m.item_id === item && m.quantidade > 0 && estCustos.has(m.id)) { q += m.quantidade; v += m.quantidade * estCustos.get(m.id); } });
  return q > 0 ? v / q : null;
}
function estPessoas() {
  const nomes = new Set();
  [...(typeof usuarios !== 'undefined' ? usuarios : []), ...(typeof equipeAtribuivel !== 'undefined' ? equipeAtribuivel : [])]
    .forEach(u => { if (u && u.nome && u.status !== 'bloqueado') nomes.add(u.nome); });
  estDocs.forEach(d => { if (d.destino_tipo === 'funcionario' && d.destinatario_nome) nomes.add(d.destinatario_nome); });
  return [...nomes].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

function estAtualizarBadge() {
  const b = document.getElementById('badgeEstoque');
  if (!b) return;
  const n = estItens.filter(estAbaixo).length;
  b.textContent = n;
  b.title = n ? `${n} item(ns) abaixo do estoque mínimo` : '';
  b.classList.toggle('hidden', !n);
}

// ---------- Aba ----------
function estAbrir() { estRenderizar(); }

function estAoAtualizarDados() {
  const sec = document.getElementById('gestor-secao-estoque');
  const modal = document.getElementById('estModal');
  if (!sec || sec.classList.contains('hidden') || (modal && !modal.classList.contains('hidden'))) return;
  // Com o cursor num filtro, redesenha só a lista (para não tirar o foco de quem está digitando)
  if (sec.contains(document.activeElement) && document.activeElement !== document.body) estRenderConteudo();
  else estRenderizar();
}

function estRenderizar() {
  const sec = document.getElementById('gestor-secao-estoque');
  if (!sec) return;
  const abas = [['saldos', '📦 Saldos'], ['movimentos', '🧾 Movimentações'], ['itens', '🏷 Itens']];
  const acoes = [
    pode('estoque.saida') ? `<button type="button" onclick="estAbrirOperacao('saida')" class="${EST_BTN.primario}">🛒 Saída de itens</button>` : '',
    pode('estoque.saida') ? `<button type="button" onclick="estAbrirOperacao('saida', { destinoTipo: 'estoque' })" class="${EST_BTN.neutro}">⇄ Transferir entre estoques</button>` : '',
    pode('estoque.entrada') ? `<button type="button" onclick="estAbrirOperacao('entrada')" class="${EST_BTN.escuro}">⬇ Entrada de itens</button>` : '',
    pode('estoque.ajustar') ? `<button type="button" onclick="estAbrirOperacao('ajuste')" class="${EST_BTN.neutro}">✎ Ajuste de inventário</button>` : '',
    pode('estoque_itens.inserir') ? `<button type="button" onclick="estItemModal(null)" class="${EST_BTN.neutro}">+ Novo item</button>` : ''
  ].filter(Boolean).join('');
  sec.innerHTML = `
    <div class="glass-card p-5 rounded-xl border border-neutral-200">
      <div class="flex flex-wrap justify-between items-start gap-3">
        <div class="min-w-0">
          <h2 class="text-lg font-black text-neutral-900">📦 Estoque de brindes e PDV</h2>
          <p class="text-xs text-neutral-500 max-w-2xl">Camisetas, copos, garrafinhas, banners e demais materiais: o que entrou, quanto há em cada estoque e para onde cada item foi.</p>
        </div>
        <div class="flex flex-wrap gap-2">${acoes}</div>
      </div>
      ${estErro ? `<p class="mt-3 p-2.5 rounded-lg border border-amber-300 bg-amber-50 text-[11px] font-semibold text-amber-900">Não foi possível carregar o estoque: ${escaparHtml(estErro)}</p>` : ''}
      ${!estLocaisAtivos().length ? `<p class="mt-3 p-2.5 rounded-lg border border-amber-300 bg-amber-50 text-[11px] font-semibold text-amber-900">Nenhum estoque ativo no cadastro. Inclua os estoques em Admin → Cadastros → Estoque.</p>` : ''}
      <div class="mt-4 flex flex-wrap gap-1.5" role="tablist">
        ${abas.map(([id, r]) => `<button type="button" role="tab" aria-selected="${estAba === id}" onclick="estTrocarAba('${id}')"
          class="px-3 py-1.5 rounded-full text-xs font-bold ${estAba === id ? 'bg-red-600 text-white' : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-700'}">${r}</button>`).join('')}
      </div>
    </div>
    <div id="estFiltros"></div>
    <div id="estConteudo"></div>`;
  estRenderFiltros();
  estRenderConteudo();
}

function estTrocarAba(aba) {
  estAba = aba;
  estRenderizar();
}

const estOpt = (v, r, atual) => `<option value="${escaparHtml(v)}" ${String(v) === String(atual) ? 'selected' : ''}>${escaparHtml(r)}</option>`;

function estRenderFiltros() {
  const el = document.getElementById('estFiltros');
  if (!el) return;
  const cats = cadItens('estoque_categoria');
  const locais = estLocaisColunas();
  const sel = (rotulo, obj, chave, opcoes, todos) => `<div class="min-w-0">
      <label class="${EST_ROTULO}">${rotulo}</label>
      <select onchange="${obj}.${chave}=this.value; estRenderConteudo()" class="${EST_CAMPO}">
        ${estOpt('', todos, window[obj] ? '' : '')}${opcoes.map(([v, r]) => estOpt(v, r, (obj === 'estFiltro' ? estFiltro : estFiltroMov)[chave])).join('')}</select></div>`;
  const busca = (obj, ph) => `<div class="min-w-0 col-span-2 md:col-span-1">
      <label class="${EST_ROTULO}">Buscar</label>
      <input type="search" value="${escaparHtml((obj === 'estFiltro' ? estFiltro : estFiltroMov).busca)}" oninput="${obj}.busca=this.value; estRenderConteudo()" placeholder="${ph}" class="${EST_CAMPO}"></div>`;
  if (estAba === 'movimentos') {
    const it = estFiltroMov.item ? estItem(estFiltroMov.item) : null;
    el.innerHTML = `<div class="glass-card p-4 rounded-xl border border-neutral-200">
      <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
        ${busca('estFiltroMov', 'Número, item, pessoa, cliente, projeto...')}
        ${sel('Período', 'estFiltroMov', 'periodo', EST_PERIODOS.filter(p => p[0]), 'Todo o período')}
        ${sel('Tipo', 'estFiltroMov', 'tipo', Object.entries(EST_TIPOS).map(([v, t]) => [v, t.rotulo]), 'Todos')}
        ${sel('Estoque', 'estFiltroMov', 'local', locais.map(l => [l.id, l.nome]), 'Todos')}
      </div>
      ${it ? `<p class="mt-3 text-[11px] text-neutral-700">Mostrando só o item <strong>${escaparHtml(estNomeItem(it))}</strong>
        <button type="button" onclick="estFiltroMov.item=''; estRenderizar()" class="ml-1 text-red-700 font-bold underline">mostrar todos</button></p>` : ''}
    </div>`;
    return;
  }
  el.innerHTML = `<div class="glass-card p-4 rounded-xl border border-neutral-200">
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 items-end">
      ${busca('estFiltro', 'Nome, código, variação...')}
      ${sel('Categoria', 'estFiltro', 'categoria', cats.map(c => [c.id, c.nome]), 'Todas')}
      ${estAba === 'saldos'
        ? sel('Situação', 'estFiltro', 'situacao', [['com', 'Com saldo'], ['abaixo', 'Abaixo do mínimo'], ['zerado', 'Sem saldo']], 'Todas')
        : `<label class="flex items-center gap-2 text-xs font-bold text-neutral-700 pb-2"><input type="checkbox" ${estFiltro.inativos ? 'checked' : ''} onchange="estFiltro.inativos=this.checked; estRenderConteudo()" class="accent-red-600"> Mostrar desativados</label>`}
      <div class="flex justify-end pb-0.5"><button type="button" onclick="estExportar()" class="${EST_BTN.neutro}">⬇ Exportar planilha</button></div>
    </div>
  </div>`;
}

function estRenderConteudo() {
  const el = document.getElementById('estConteudo');
  if (!el) return;
  el.innerHTML = estAba === 'movimentos' ? estHtmlMovimentos() : estAba === 'itens' ? estHtmlItens() : estHtmlSaldos();
}

// ---------- Saldos ----------
function estItensFiltrados(incluirInativos) {
  const termos = estFiltro.busca.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).filter(Boolean);
  return estItens.filter(i => {
    if (!incluirInativos && !i.ativo) return false;
    if (estFiltro.categoria && i.categoria_id !== estFiltro.categoria) return false;
    if (!termos.length) return true;
    const t = [i.codigo, i.nome, i.variacao, i.descricao, estNomeCad(i.categoria_id, ''), estNomeCad(i.marca_id, '')].join(' ')
      .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return termos.every(x => t.includes(x));
  }).sort((a, b) => estNomeItem(a).localeCompare(estNomeItem(b), 'pt-BR'));
}

function estHtmlSaldos() {
  const locais = estLocaisColunas();
  // Itens desativados que ainda têm saldo continuam aparecendo (para não esconder material guardado)
  let lista = estItensFiltrados(true).filter(i => i.ativo || estTotal(i.id) !== 0);
  if (estFiltro.situacao === 'com') lista = lista.filter(i => estTotal(i.id) > 0);
  if (estFiltro.situacao === 'zerado') lista = lista.filter(i => estTotal(i.id) <= 0);
  if (estFiltro.situacao === 'abaixo') lista = lista.filter(estAbaixo);
  const ativos = estItens.filter(i => i.ativo);
  const abaixo = estItens.filter(estAbaixo).length;
  const desde = dataLocalISO(new Date(Date.now() - 30 * 86400000));
  const saidas30 = estDocs.filter(d => d.tipo === 'saida' && !d.estornado_em && d.data >= desde)
    .reduce((s, d) => s + estMovsDoc(d.id).reduce((a, m) => a - m.quantidade, 0), 0);
  let valor = 0, semCusto = 0;
  if (estVeCustos()) estItens.forEach(i => { const t = estTotal(i.id); if (t <= 0) return; const c = estCustoMedio(i.id); if (c == null) semCusto++; else valor += t * c; });
  const kpi = (rot, val, sub, cor = '') => `<div class="glass-card p-4 rounded-xl border border-neutral-200 min-w-0">
      <p class="text-[10px] font-black uppercase text-neutral-500 tracking-wider">${rot}</p>
      <p class="text-xl font-black ${cor || 'text-neutral-900'} leading-tight mt-0.5">${val}</p>
      <p class="text-[11px] text-neutral-500">${sub}</p></div>`;
  const porLocal = locais.map(l => {
    const q = estItens.reduce((s, i) => s + Math.max(0, estSaldo(i.id, l.id)), 0);
    return kpi(escaparHtml(l.nome), estQ(q), `unidades em ${estItens.filter(i => estSaldo(i.id, l.id) > 0).length} item(ns)`);
  }).join('');
  const cab = locais.map(l => `<th class="p-2 text-right whitespace-nowrap">${escaparHtml(l.nome)}</th>`).join('');
  const linhas = lista.map(i => {
    const total = estTotal(i.id);
    const situacao = !i.ativo ? '<span class="text-[9px] font-black px-1.5 py-0.5 rounded bg-neutral-200 text-neutral-700">DESATIVADO</span>'
      : total <= 0 ? '<span class="text-[9px] font-black px-1.5 py-0.5 rounded bg-neutral-900 text-white">SEM SALDO</span>'
      : estAbaixo(i) ? '<span class="text-[9px] font-black px-1.5 py-0.5 rounded bg-red-600 text-white">ABAIXO DO MÍNIMO</span>' : '';
    return `<tr class="border-t border-neutral-100 hover:bg-neutral-50 align-top">
      <td class="p-2 min-w-[14rem]">
        <p class="font-bold text-neutral-900 break-words">${escaparHtml(estNomeItem(i))} ${situacao}</p>
        <p class="text-[10px] text-neutral-500">${escaparHtml(i.codigo)} · ${escaparHtml(estNomeCad(i.categoria_id, 'Sem categoria'))} · ${escaparHtml(estNomeCad(i.unidade_id))}${i.marca_id ? ' · ' + escaparHtml(estNomeCad(i.marca_id)) : ''}</p>
      </td>
      ${locais.map(l => { const s = estSaldo(i.id, l.id); return `<td class="p-2 text-right whitespace-nowrap ${s > 0 ? 'font-bold text-neutral-900' : 'text-neutral-400'}">${estQ(s)}</td>`; }).join('')}
      <td class="p-2 text-right whitespace-nowrap font-black ${estAbaixo(i) ? 'text-red-700' : 'text-neutral-900'}">${estQ(total)}</td>
      <td class="p-2 text-right whitespace-nowrap text-neutral-500">${Number(i.estoque_minimo) > 0 ? estQ(i.estoque_minimo) : '—'}</td>
      ${estVeCustos() ? `<td class="p-2 text-right whitespace-nowrap text-neutral-700">${(c => c == null ? '—' : formatarMoeda(c * Math.max(0, total)))(estCustoMedio(i.id))}</td>` : ''}
      <td class="p-2 text-right whitespace-nowrap"><button type="button" onclick="estVerHistorico('${i.id}')" class="${EST_BTN.mini}">Histórico</button></td>
    </tr>`;
  }).join('');
  return `
    <div class="grid grid-cols-2 ${locais.length + 3 > 4 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-3">
      ${kpi('Itens ativos', estQ(ativos.length), `${estItens.filter(i => i.ativo && estTotal(i.id) > 0).length} com saldo`)}
      ${porLocal}
      ${kpi('Abaixo do mínimo', estQ(abaixo), abaixo ? 'itens para repor' : 'nenhum item para repor', abaixo ? 'text-red-700' : '')}
      ${estVeCustos() ? kpi('Valor do estoque', formatarMoeda(valor), semCusto ? `${semCusto} item(ns) sem custo informado` : 'pelo custo médio das entradas')
        : kpi('Saídas em 30 dias', estQ(saidas30), 'unidades entregues')}
    </div>
    <div class="glass-card rounded-xl border border-neutral-200 overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-xs">
          <thead class="bg-neutral-50 text-[10px] uppercase text-neutral-500">
            <tr><th class="p-2 text-left">Item</th>${cab}<th class="p-2 text-right">Total</th><th class="p-2 text-right">Mínimo</th>
              ${estVeCustos() ? '<th class="p-2 text-right whitespace-nowrap">Valor</th>' : ''}<th class="p-2"></th></tr>
          </thead>
          <tbody>${linhas || `<tr><td colspan="${locais.length + 5}" class="p-6 text-center text-neutral-500">${estItens.length ? 'Nenhum item com este filtro.' : 'Nenhum item cadastrado ainda. Comece por “+ Novo item” e depois registre a entrada.'}</td></tr>`}</tbody>
        </table>
      </div>
    </div>`;
}

function estVerHistorico(itemId) {
  estFiltroMov.item = itemId;
  estFiltroMov.periodo = '';
  estAba = 'movimentos';
  estRenderizar();
}

// ---------- Movimentações ----------
function estDocNoPeriodo(d) {
  const p = estFiltroMov.periodo;
  if (!p) return true;
  const hoje = dataLocalISO();
  if (p === '30') return d.data >= dataLocalISO(new Date(Date.now() - 30 * 86400000));
  if (p === 'mes') return d.data.slice(0, 7) === hoje.slice(0, 7);
  if (p === 'ano') return d.data.slice(0, 4) === hoje.slice(0, 4);
  return true;
}
function estDestinoTexto(d) {
  if (d.tipo === 'entrada') return `${d.fornecedor ? escaparHtml(d.fornecedor) : 'Entrada'} → <strong>${escaparHtml(estNomeCad(d.local_destino_id))}</strong>`;
  if (d.tipo === 'transferencia') return `<strong>${escaparHtml(estNomeCad(d.local_origem_id))}</strong> → <strong>${escaparHtml(estNomeCad(d.local_destino_id))}</strong>`;
  if (d.tipo === 'ajuste') return `<strong>${escaparHtml(estNomeCad(d.local_origem_id))}</strong> (contagem)`;
  if (d.tipo === 'estorno') { const o = estDoc(d.estorno_de); return `Desfaz ${o ? escaparHtml(o.numero) : 'movimentação'}`; }
  const dest = d.destino_tipo ? EST_DESTINOS[d.destino_tipo].rotulo : 'Saída';
  const quem = [d.destinatario_nome, d.departamento_id ? estNomeCad(d.departamento_id) : ''].filter(Boolean).map(escaparHtml).join(' · ');
  return `<strong>${escaparHtml(estNomeCad(d.local_origem_id))}</strong> → ${dest}${quem ? `: ${quem}` : ''}`;
}
function estDocsFiltrados() {
  const termos = estFiltroMov.busca.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).filter(Boolean);
  return estDocs.filter(d => {
    if (!estDocNoPeriodo(d)) return false;
    if (estFiltroMov.tipo && d.tipo !== estFiltroMov.tipo) return false;
    const movs = estMovsDoc(d.id);
    if (estFiltroMov.local && !movs.some(m => m.local_id === estFiltroMov.local)) return false;
    if (estFiltroMov.item && !movs.some(m => m.item_id === estFiltroMov.item)) return false;
    if (!termos.length) return true;
    const t = [d.numero, d.destinatario_nome, d.destinatario_detalhe, d.vinculo_nome, d.fornecedor, d.nota_fiscal, d.observacao, d.criado_por_nome,
      estNomeCad(d.departamento_id, ''), ...movs.map(m => { const i = estItem(m.item_id); return i ? `${i.codigo} ${estNomeItem(i)}` : ''; })]
      .join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return termos.every(x => t.includes(x));
  });
}
// Itens do documento com a quantidade movimentada (transferência conta uma vez)
function estResumoItens(d) {
  const porItem = new Map();
  estMovsDoc(d.id).forEach(m => {
    if (d.tipo === 'transferencia' && m.quantidade < 0) return;
    if (d.tipo === 'estorno') { const o = estDoc(d.estorno_de); if (o && o.tipo === 'transferencia' && m.quantidade < 0) return; }
    porItem.set(m.item_id, (porItem.get(m.item_id) || 0) + m.quantidade);
  });
  return [...porItem.entries()].map(([id, q]) => ({ item: estItem(id), id, q }));
}
function estHtmlMovimentos() {
  const lista = estDocsFiltrados();
  const linhas = lista.slice(0, 500).map(d => {
    const itens = estResumoItens(d);
    const t = EST_TIPOS[d.tipo];
    const nomes = itens.slice(0, 3).map(x => `${escaparHtml(estNomeItem(x.item))} <span class="text-neutral-500">(${estQ(Math.abs(x.q))})</span>`).join(', ');
    return `<tr onclick="estDetalhe('${d.id}')" class="border-t border-neutral-100 hover:bg-neutral-50 cursor-pointer align-top">
      <td class="p-2 whitespace-nowrap"><p class="font-bold text-neutral-900">${formatarData(d.data)}</p><p class="text-[10px] text-neutral-500">${escaparHtml(d.numero)}</p></td>
      <td class="p-2 whitespace-nowrap"><span class="text-[10px] font-black px-1.5 py-0.5 rounded ${t.cor}">${t.rotulo.toUpperCase()}</span>
        ${d.estornado_em ? '<span class="block mt-1 text-[9px] font-black text-neutral-500">ESTORNADA</span>' : ''}</td>
      <td class="p-2 min-w-[12rem] ${d.estornado_em ? 'line-through text-neutral-400' : ''}">${nomes}${itens.length > 3 ? ` <span class="text-neutral-500">+ ${itens.length - 3} item(ns)</span>` : ''}</td>
      <td class="p-2 min-w-[12rem]">${estDestinoTexto(d)}</td>
      <td class="p-2 min-w-[8rem] text-neutral-700">${d.vinculo_nome ? escaparHtml(d.vinculo_nome) : '<span class="text-neutral-400">—</span>'}</td>
      <td class="p-2 whitespace-nowrap text-neutral-500">${escaparHtml(d.criado_por_nome || '—')}</td>
    </tr>`;
  }).join('');
  return `<div class="glass-card rounded-xl border border-neutral-200 overflow-hidden">
    <div class="p-3 flex flex-wrap justify-between items-center gap-2 border-b border-neutral-200">
      <p class="text-xs text-neutral-600"><strong>${lista.length}</strong> movimentação(ões)${lista.length > 500 ? ' — mostrando as 500 mais recentes; use os filtros ou exporte a planilha' : ''}</p>
      <button type="button" onclick="estExportar()" class="${EST_BTN.neutro}">⬇ Exportar planilha</button>
    </div>
    <div class="overflow-x-auto">
      <table class="w-full text-xs">
        <thead class="bg-neutral-50 text-[10px] uppercase text-neutral-500">
          <tr><th class="p-2 text-left">Data</th><th class="p-2 text-left">Tipo</th><th class="p-2 text-left">Itens</th><th class="p-2 text-left">De → Para</th><th class="p-2 text-left">Projeto ou campanha</th><th class="p-2 text-left">Registrado por</th></tr>
        </thead>
        <tbody>${linhas || '<tr><td colspan="6" class="p-6 text-center text-neutral-500">Nenhuma movimentação com este filtro.</td></tr>'}</tbody>
      </table>
    </div>
  </div>`;
}

// ---------- Itens (cadastro) ----------
function estHtmlItens() {
  const lista = estItensFiltrados(estFiltro.inativos);
  const alterar = pode('estoque_itens.alterar'), excluir = pode('estoque_itens.excluir');
  const usados = new Set(estMovs.map(m => m.item_id));
  const linhas = lista.map(i => `<tr class="border-t border-neutral-100 hover:bg-neutral-50 align-top ${i.ativo ? '' : 'opacity-60'}">
      <td class="p-2 whitespace-nowrap text-neutral-500">${escaparHtml(i.codigo)}</td>
      <td class="p-2 min-w-[12rem]"><p class="font-bold text-neutral-900 break-words">${escaparHtml(i.nome)}</p>
        ${i.descricao ? `<p class="text-[10px] text-neutral-500 break-words">${escaparHtml(i.descricao)}</p>` : ''}</td>
      <td class="p-2">${escaparHtml(i.variacao || '—')}</td>
      <td class="p-2">${escaparHtml(estNomeCad(i.categoria_id, '—'))}</td>
      <td class="p-2">${escaparHtml(estNomeCad(i.unidade_id))}</td>
      <td class="p-2">${escaparHtml(estNomeCad(i.marca_id, '—'))}</td>
      <td class="p-2 text-right">${Number(i.estoque_minimo) > 0 ? estQ(i.estoque_minimo) : '—'}</td>
      <td class="p-2 text-right whitespace-nowrap">
        <div class="flex flex-wrap justify-end gap-1">
          ${alterar ? `<button type="button" onclick="estItemModal('${i.id}')" class="${EST_BTN.mini}">Editar</button>
            <button type="button" onclick="estAtivarItem('${i.id}', ${!i.ativo})" class="${EST_BTN.mini}">${i.ativo ? 'Desativar' : 'Reativar'}</button>` : ''}
          ${excluir && !usados.has(i.id) ? `<button type="button" onclick="estExcluirItem('${i.id}')" class="${EST_BTN.mini} text-red-700">Excluir</button>` : ''}
        </div>
      </td>
    </tr>`).join('');
  return `<div class="glass-card rounded-xl border border-neutral-200 overflow-hidden">
    <div class="overflow-x-auto">
      <table class="w-full text-xs">
        <thead class="bg-neutral-50 text-[10px] uppercase text-neutral-500">
          <tr><th class="p-2 text-left">Código</th><th class="p-2 text-left">Item</th><th class="p-2 text-left">Variação</th><th class="p-2 text-left">Categoria</th>
            <th class="p-2 text-left">Unidade</th><th class="p-2 text-left">Marca</th><th class="p-2 text-right">Mínimo</th><th class="p-2"></th></tr>
        </thead>
        <tbody>${linhas || '<tr><td colspan="8" class="p-6 text-center text-neutral-500">Nenhum item com este filtro.</td></tr>'}</tbody>
      </table>
    </div>
    <p class="p-3 text-[11px] text-neutral-500 border-t border-neutral-200">Cada variação (tamanho, cor, modelo) é um item com saldo próprio. Itens já movimentados não podem ser excluídos: desative-os para que não apareçam em novas entradas.</p>
  </div>`;
}

// ---------- Janela do módulo ----------
function estModalEl() {
  let el = document.getElementById('estModal');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'estModal';
  el.className = 'fixed inset-0 bg-black bg-opacity-70 backdrop-blur-sm hidden z-50 flex items-center justify-center p-2 sm:p-4';
  el.innerHTML = `
    <div id="estModalCaixa" class="bg-white rounded-xl w-full max-w-3xl shadow-2xl border-t-4 border-red-600 max-h-[94vh] flex flex-col">
      <div class="p-4 border-b border-neutral-200 flex justify-between items-start gap-3">
        <h3 id="estModalTitulo" class="text-base font-black text-neutral-900 leading-snug"></h3>
        <button type="button" onclick="estFecharModal()" aria-label="Fechar" class="text-neutral-400 hover:text-neutral-900 text-xl leading-none px-1">&times;</button>
      </div>
      <div id="estModalCorpo" class="p-4 sm:p-5 overflow-y-auto"></div>
    </div>`;
  el.addEventListener('mousedown', e => { if (e.target === el) estFecharModal(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !el.classList.contains('hidden') && !document.querySelector('#modal-dialogo:not(.hidden)')) estFecharModal();
  });
  document.body.appendChild(el);
  return el;
}
function estAbrirModal(titulo, html, largura = 'max-w-3xl') {
  const el = estModalEl();
  document.getElementById('estModalCaixa').className = `bg-white rounded-xl w-full ${largura} shadow-2xl border-t-4 border-red-600 max-h-[94vh] flex flex-col`;
  document.getElementById('estModalTitulo').textContent = titulo;
  document.getElementById('estModalCorpo').innerHTML = html;
  el.classList.remove('hidden');
}
function estFecharModal() {
  const el = document.getElementById('estModal');
  if (el) el.classList.add('hidden');
  estOp = null;
  estRenderConteudo();
}
// Grava com o botão travado
async function estExecutar(evento, acao) {
  // No envio de formulário, trava o botão de envio (nunca o formulário inteiro)
  let btn = evento && (evento.submitter || evento.currentTarget);
  if (btn && btn.tagName === 'FORM') btn = btn.querySelector('button[type="submit"]');
  if (btn && btn.tagName !== 'BUTTON') btn = null;
  const texto = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Salvando...'; btn.classList.add('opacity-60', 'cursor-wait'); }
  try { return await acao(); }
  finally { if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = texto; btn.classList.remove('opacity-60', 'cursor-wait'); } }
}
function estErroBanco(error, padrao) {
  if (!error) return padrao;
  if (error.code === '23505') return 'Já existe um item com esse nome e essa variação.';
  if (error.code === '23503') return 'Este registro já foi usado em movimentações e não pode ser excluído. Desative-o.';
  if (error.code === '42501') return 'Seu grupo não tem permissão para esta ação.';
  return mensagemErro(error) || padrao;
}

// ---------- Cadastro de item ----------
function estItemModal(id, voltarParaOperacao = false) {
  const i = id ? estItem(id) : null;
  if (id && !i) return;
  if (!(i ? pode('estoque_itens.alterar') : pode('estoque_itens.inserir'))) return;
  const opcoes = (lista, atual, vazio) => `${vazio ? estOpt('', vazio, atual || '') : ''}${cadItens(lista).filter(c => c.ativo || c.id === atual)
    .map(c => estOpt(c.id, c.nome + (c.ativo ? '' : ' (desativado)'), atual || '')).join('')}`;
  const unidades = cadItens('estoque_unidade', true);
  estAbrirModal(i ? `Editar item ${i.codigo}` : 'Novo item', `
    <form onsubmit="event.preventDefault(); estSalvarItem(event, ${i ? `'${i.id}'` : 'null'}, ${voltarParaOperacao})" class="space-y-3">
      <div><label for="estItNome" class="${EST_ROTULO}">Nome do item *</label>
        <input id="estItNome" required maxlength="150" value="${escaparHtml(i ? i.nome : '')}" placeholder="Ex.: Camiseta polo institucional" class="${EST_CAMPO}"></div>
      ${i ? `<div><label for="estItVariacao" class="${EST_ROTULO}">Variação</label>
          <input id="estItVariacao" maxlength="80" value="${escaparHtml(i.variacao || '')}" placeholder="Tamanho, cor ou modelo" class="${EST_CAMPO}"></div>`
        : `<div><label for="estItVariacoes" class="${EST_ROTULO}">Variações (opcional)</label>
          <input id="estItVariacoes" maxlength="600" placeholder="Ex.: P, M, G, GG — separe por vírgula" class="${EST_CAMPO}">
          <p class="text-[10px] text-neutral-500 mt-1">Cada variação vira um item com saldo próprio. Deixe em branco se o item não tiver tamanho, cor ou modelo.</p></div>`}
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div><label for="estItUnidade" class="${EST_ROTULO}">Unidade de medida *</label>
          <select id="estItUnidade" required class="${EST_CAMPO}">${opcoes('estoque_unidade', i ? i.unidade_id : (unidades[0] || {}).id)}</select></div>
        <div><label for="estItCategoria" class="${EST_ROTULO}">Categoria</label>
          <select id="estItCategoria" class="${EST_CAMPO}">${opcoes('estoque_categoria', i ? i.categoria_id : '', 'Sem categoria')}</select></div>
        <div><label for="estItMarca" class="${EST_ROTULO}">Marca</label>
          <select id="estItMarca" class="${EST_CAMPO}">${opcoes('criacao_marca', i ? i.marca_id : '', 'Sem marca')}</select></div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div><label for="estItMinimo" class="${EST_ROTULO}">Estoque mínimo</label>
          <input id="estItMinimo" type="number" min="0" step="any" value="${i ? Number(i.estoque_minimo) : 0}" class="${EST_CAMPO}">
          <p class="text-[10px] text-neutral-500 mt-1">Soma de todos os estoques. Abaixo disso, o item é sinalizado para reposição.</p></div>
        <div class="sm:col-span-2"><label for="estItDescricao" class="${EST_ROTULO}">Descrição</label>
          <textarea id="estItDescricao" rows="3" maxlength="2000" placeholder="Material, cor, tamanho, personalização, fornecedor habitual..." class="${EST_CAMPO}">${escaparHtml(i ? i.descricao || '' : '')}</textarea></div>
      </div>
      ${!unidades.length ? '<p class="p-2.5 rounded-lg border border-amber-300 bg-amber-50 text-[11px] font-semibold text-amber-900">Nenhuma unidade de medida ativa. Inclua em Admin → Cadastros → Estoque.</p>' : ''}
      <div class="flex justify-end gap-2 pt-2">
        <button type="button" onclick="${voltarParaOperacao ? 'estRenderOperacao()' : 'estFecharModal()'}" class="${EST_BTN.neutro}">${voltarParaOperacao ? 'Voltar' : 'Cancelar'}</button>
        <button type="submit" class="${EST_BTN.primario}">${i ? 'Salvar item' : 'Cadastrar item'}</button>
      </div>
    </form>`, 'max-w-2xl');
  setTimeout(() => { const n = document.getElementById('estItNome'); if (n) n.focus(); }, 50);
}

async function estSalvarItem(evento, id, voltarParaOperacao) {
  const v = x => document.getElementById(x).value;
  const base = {
    nome: v('estItNome').trim(),
    unidade_id: v('estItUnidade') || null,
    categoria_id: v('estItCategoria') || null,
    marca_id: v('estItMarca') || null,
    estoque_minimo: Math.max(0, Number(v('estItMinimo')) || 0),
    descricao: v('estItDescricao').trim() || null
  };
  if (!base.nome) { notificar('Informe o nome do item.', 'erro'); return; }
  if (!base.unidade_id) { notificar('Escolha a unidade de medida.', 'erro'); return; }
  await estExecutar(evento, async () => {
    let novos = [];
    if (id) {
      const { error } = await clienteSupabase.from('estoque_itens').update({ ...base, variacao: v('estItVariacao').trim() || null }).eq('id', id);
      if (error) { notificar(estErroBanco(error, 'Não foi possível salvar o item.'), 'erro'); return; }
    } else {
      // Sem repetir variações (o banco não diferencia maiúsculas: "Preto" e "preto" são a mesma)
      const vistas = new Set();
      const vars = v('estItVariacoes').split(/[,;\n]/).map(x => x.trim()).filter(x => x && !vistas.has(x.toLowerCase()) && vistas.add(x.toLowerCase()));
      const existente = vars.find(x => estItens.some(i => i.nome.toLowerCase() === base.nome.toLowerCase() && (i.variacao || '').toLowerCase() === x.toLowerCase()))
        || (!vars.length && estItens.some(i => i.nome.toLowerCase() === base.nome.toLowerCase() && !i.variacao) ? '(sem variação)' : null);
      if (existente) { notificar(`Já existe "${base.nome}" com a variação ${existente}.`, 'erro'); return; }
      const linhas = (vars.length ? vars : [null]).map(variacao => ({ ...base, variacao }));
      const { data, error } = await clienteSupabase.from('estoque_itens').insert(linhas).select();
      if (error) { notificar(estErroBanco(error, 'Não foi possível cadastrar o item.'), 'erro'); return; }
      novos = data || [];
    }
    notificar(id ? 'Item atualizado.' : (novos.length > 1 ? `${novos.length} itens cadastrados.` : 'Item cadastrado.'));
    await estCarregar();
    if (voltarParaOperacao && estOp) {
      novos.forEach(n => { if (!estOp.linhas.some(l => l.item_id === n.id)) estOp.linhas.push({ item_id: n.id, quantidade: '', custo: '', contado: '' }); });
      estRenderOperacao();
    } else {
      estFecharModal();
      estRenderizar();
    }
  });
}

async function estAtivarItem(id, ativo) {
  const { error } = await clienteSupabase.from('estoque_itens').update({ ativo }).eq('id', id);
  if (error) { notificar(estErroBanco(error, 'Não foi possível alterar o item.'), 'erro'); return; }
  notificar(ativo ? 'Item reativado.' : 'Item desativado.');
  await estCarregar();
  estRenderizar();
}

async function estExcluirItem(id) {
  const i = estItem(id);
  if (!i) return;
  const r = await abrirDialogo({ titulo: 'Excluir item?', mensagem: `"${estNomeItem(i)}" será excluído. Só é possível para itens que nunca foram movimentados.`,
    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Excluir', valor: 'ok', estilo: 'vermelho' }] });
  if (!r || r.valor !== 'ok') return;
  const { error } = await clienteSupabase.from('estoque_itens').delete().eq('id', id);
  if (error) { notificar(estErroBanco(error, 'Não foi possível excluir o item.'), 'erro'); return; }
  notificar('Item excluído.');
  await estCarregar();
  estRenderizar();
}

// ---------- Operações: entrada, saída (checkout/transferência) e ajuste ----------
function estAbrirOperacao(tipo, opcoes = {}) {
  const permissao = { entrada: 'estoque.entrada', saida: 'estoque.saida', ajuste: 'estoque.ajustar' }[tipo];
  if (!permissao || !pode(permissao)) return;
  const locais = estLocaisAtivos();
  if (!locais.length) { notificar('Nenhum estoque ativo no cadastro. Inclua em Admin → Cadastros → Estoque.', 'erro'); return; }
  const marketing = cadItens('criacao_departamento', true).find(c => /marketing/i.test(c.nome) && !/trade/i.test(c.nome));
  estOp = {
    tipo, linhas: [], busca: '', categoria: '',
    origem: opcoes.origem || locais[0].id,
    destino: opcoes.destino || (tipo === 'entrada' ? locais[0].id : (locais.find(l => l.id !== (opcoes.origem || locais[0].id)) || {}).id || ''),
    destinoTipo: opcoes.destinoTipo || 'funcionario',
    data: dataLocalISO(), obs: '', nome: '', detalhe: '', depto: '', deptoMarketing: marketing ? marketing.id : '',
    vinculo: '', fornecedor: '', nota: '', compra: ''
  };
  if (opcoes.itemId) estOp.linhas.push({ item_id: opcoes.itemId, quantidade: '', custo: '', contado: '' });
  estRenderOperacao();
}

const estOpTitulo = () => estOp.tipo === 'entrada' ? '⬇ Entrada de itens' : estOp.tipo === 'ajuste' ? '✎ Ajuste de inventário'
  : estOp.destinoTipo === 'estoque' ? '⇄ Transferência entre estoques' : '🛒 Saída de itens';

function estRenderOperacao() {
  if (!estOp) return;
  const o = estOp;
  const locais = estLocaisAtivos();
  const optLocais = (atual, excluir) => locais.filter(l => l.id !== excluir).map(l => estOpt(l.id, l.nome, atual)).join('');
  let topo = '';
  if (o.tipo === 'entrada') {
    const compras = pode('compras.ver') && typeof cmpCompras !== 'undefined' ? cmpCompras.slice().sort((a, b) => String(b.dataCompra || '').localeCompare(String(a.dataCompra || ''))).slice(0, 300) : [];
    topo = `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      <div><label class="${EST_ROTULO}" for="estOpDestinoLocal">Entra no estoque *</label>
        <select id="estOpDestinoLocal" onchange="estOp.destino=this.value" class="${EST_CAMPO}">${optLocais(o.destino)}</select></div>
      <div><label class="${EST_ROTULO}" for="estOpData">Data *</label>
        <input id="estOpData" type="date" max="${dataLocalISO()}" value="${o.data}" onchange="estOp.data=this.value" class="${EST_CAMPO}"></div>
      <div><label class="${EST_ROTULO}" for="estOpFornecedor">Fornecedor</label>
        <input id="estOpFornecedor" maxlength="150" value="${escaparHtml(o.fornecedor)}" oninput="estOp.fornecedor=this.value" class="${EST_CAMPO}"></div>
      <div><label class="${EST_ROTULO}" for="estOpNota">Nota fiscal</label>
        <input id="estOpNota" maxlength="60" value="${escaparHtml(o.nota)}" oninput="estOp.nota=this.value" class="${EST_CAMPO}"></div>
      ${compras.length ? `<div class="sm:col-span-2"><label class="${EST_ROTULO}" for="estOpCompra">Compra de origem (opcional)</label>
        <select id="estOpCompra" onchange="estOp.compra=this.value; estOpPreencherCompra()" class="${EST_CAMPO}">${estOpt('', 'Sem vínculo com compra', o.compra)}
          ${compras.map(c => estOpt(c.id, [c.rc ? 'RC ' + c.rc : '', c.fornecedor, c.descricao, c.dataCompra ? formatarData(c.dataCompra) : ''].filter(Boolean).join(' · '), o.compra)).join('')}</select></div>` : ''}
      <div class="${compras.length ? 'sm:col-span-2' : 'sm:col-span-2 lg:col-span-4'}"><label class="${EST_ROTULO}" for="estOpObs">Observação</label>
        <input id="estOpObs" maxlength="2000" value="${escaparHtml(o.obs)}" oninput="estOp.obs=this.value" class="${EST_CAMPO}"></div>
    </div>`;
  } else if (o.tipo === 'ajuste') {
    topo = `<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <div><label class="${EST_ROTULO}" for="estOpOrigem">Estoque contado *</label>
        <select id="estOpOrigem" onchange="estOp.origem=this.value; estRenderOpPartes()" class="${EST_CAMPO}">${optLocais(o.origem)}</select></div>
      <div class="sm:col-span-2"><label class="${EST_ROTULO}" for="estOpObs">Motivo do ajuste *</label>
        <input id="estOpObs" maxlength="2000" value="${escaparHtml(o.obs)}" oninput="estOp.obs=this.value" placeholder="Ex.: inventário mensal, avaria, perda" class="${EST_CAMPO}"></div>
    </div>
    <p class="mt-2 text-[11px] text-neutral-500">Informe a quantidade <strong>contada</strong> de cada item. O sistema registra a diferença em relação ao saldo atual.</p>`;
  } else {
    topo = `<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <div><label class="${EST_ROTULO}" for="estOpOrigem">Sai do estoque *</label>
        <select id="estOpOrigem" onchange="estOpTrocarOrigem(this.value)" class="${EST_CAMPO}">${optLocais(o.origem)}</select></div>
      <div><label class="${EST_ROTULO}" for="estOpData">Data *</label>
        <input id="estOpData" type="date" max="${dataLocalISO()}" value="${o.data}" onchange="estOp.data=this.value" class="${EST_CAMPO}"></div>
    </div>`;
  }
  const textoConfirmar = o.tipo === 'entrada' ? 'Registrar entrada' : o.tipo === 'ajuste' ? 'Registrar ajuste'
    : o.destinoTipo === 'estoque' ? 'Confirmar transferência' : 'Confirmar saída';
  estAbrirModal(estOpTitulo(), `
    <div class="space-y-4">
      ${topo}
      <div class="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <section class="lg:col-span-3 min-w-0" aria-label="Itens disponíveis">
          <div class="flex flex-wrap items-end gap-2 mb-2">
            <div class="flex-1 min-w-[10rem]"><label class="${EST_ROTULO}" for="estOpBusca">Procurar item</label>
              <input id="estOpBusca" type="search" value="${escaparHtml(o.busca)}" oninput="estOp.busca=this.value; estRenderOpCatalogo()" placeholder="Nome, código, variação..." class="${EST_CAMPO}"></div>
            <div class="w-40"><label class="${EST_ROTULO}" for="estOpCategoria">Categoria</label>
              <select id="estOpCategoria" onchange="estOp.categoria=this.value; estRenderOpCatalogo()" class="${EST_CAMPO}">${estOpt('', 'Todas', o.categoria)}${cadItens('estoque_categoria').map(c => estOpt(c.id, c.nome, o.categoria)).join('')}</select></div>
            ${o.tipo === 'entrada' && pode('estoque_itens.inserir') ? `<button type="button" onclick="estItemModal(null, true)" class="${EST_BTN.neutro}">+ Novo item</button>` : ''}
          </div>
          <div id="estOpCatalogo" class="border border-neutral-200 rounded-lg max-h-[46vh] overflow-y-auto divide-y divide-neutral-100"></div>
        </section>
        <section class="lg:col-span-2 min-w-0" aria-label="Itens escolhidos">
          <div class="rounded-lg border border-neutral-300 bg-neutral-50 p-3">
            <p class="text-xs font-black uppercase text-neutral-700 mb-2">${o.tipo === 'ajuste' ? 'Itens contados' : o.tipo === 'entrada' ? 'Itens recebidos' : '🛒 Carrinho'}</p>
            <div id="estOpCarrinho" class="space-y-2"></div>
            <p id="estOpTotais" class="mt-2 pt-2 border-t border-neutral-200 text-[11px] text-neutral-600"></p>
          </div>
        </section>
      </div>
      ${o.tipo === 'saida' ? '<div id="estOpDestino"></div>' : ''}
      <div class="flex flex-wrap justify-end gap-2 pt-1">
        <button type="button" onclick="estFecharModal()" class="${EST_BTN.neutro}">Cancelar</button>
        <button type="button" onclick="estConfirmarOperacao(event)" class="${EST_BTN.primario}">${textoConfirmar}</button>
      </div>
    </div>`, 'max-w-6xl');
  estRenderOpPartes();
}

function estRenderOpPartes() {
  estRenderOpCatalogo();
  estRenderOpCarrinho();
  estRenderOpDestino();
}

function estOpTrocarOrigem(id) {
  estOp.origem = id;
  if (estOp.destino === id) estOp.destino = (estLocaisAtivos().find(l => l.id !== id) || {}).id || '';
  estRenderOpPartes();
}

// Itens que podem entrar na operação
function estOpCandidatos() {
  const o = estOp;
  const termos = o.busca.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).filter(Boolean);
  return estItens.filter(i => {
    if (o.tipo === 'entrada' && !i.ativo) return false;
    if (o.tipo === 'saida' && estSaldo(i.id, o.origem) <= 0) return false;
    if (o.tipo === 'ajuste' && !i.ativo && estSaldo(i.id, o.origem) === 0) return false;
    if (o.categoria && i.categoria_id !== o.categoria) return false;
    if (!termos.length) return true;
    const t = [i.codigo, i.nome, i.variacao, estNomeCad(i.categoria_id, ''), estNomeCad(i.marca_id, '')].join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return termos.every(x => t.includes(x));
  }).sort((a, b) => estNomeItem(a).localeCompare(estNomeItem(b), 'pt-BR'));
}

function estRenderOpCatalogo() {
  const el = document.getElementById('estOpCatalogo');
  if (!el || !estOp) return;
  const o = estOp;
  const lista = estOpCandidatos();
  const noCarrinho = new Set(o.linhas.map(l => l.item_id));
  const mostrar = lista.slice(0, 80);
  el.innerHTML = mostrar.map(i => {
    const ref = o.tipo === 'entrada' ? estTotal(i.id) : estSaldo(i.id, o.origem);
    const rotRef = o.tipo === 'entrada' ? 'em estoque' : (o.tipo === 'ajuste' ? 'no sistema' : 'disponível');
    const ja = noCarrinho.has(i.id);
    return `<div class="flex items-center gap-2 p-2 ${ja ? 'bg-emerald-50' : ''}">
      <div class="min-w-0 flex-1">
        <p class="text-xs font-bold text-neutral-900 break-words">${escaparHtml(estNomeItem(i))}</p>
        <p class="text-[10px] text-neutral-500">${escaparHtml(i.codigo)} · ${escaparHtml(estNomeCad(i.categoria_id, 'Sem categoria'))} · ${rotRef}: <strong class="text-neutral-700">${estQ(ref)}</strong> (${escaparHtml(estUn(i))})</p>
      </div>
      <button type="button" ${ja ? 'disabled' : ''} onclick="estOpAdicionar('${i.id}')" class="shrink-0 ${ja ? 'px-2 py-1 rounded text-[11px] font-bold text-emerald-800' : EST_BTN.mini}">${ja ? '✓ Adicionado' : '+ Adicionar'}</button>
    </div>`;
  }).join('') + (lista.length > mostrar.length ? `<p class="p-2 text-[11px] text-neutral-500">Mostrando ${mostrar.length} de ${lista.length}. Refine a busca para encontrar outros.</p>` : '')
    || `<p class="p-4 text-xs text-neutral-500 text-center">${o.tipo === 'saida' ? 'Nenhum item com saldo neste estoque' : 'Nenhum item encontrado'}${o.busca || o.categoria ? ' com este filtro' : ''}.</p>`;
}

function estOpAdicionar(id) {
  if (!estOp || estOp.linhas.some(l => l.item_id === id)) return;
  const sugestao = estOp.tipo === 'ajuste' ? String(estSaldo(id, estOp.origem)) : (estOp.tipo === 'saida' ? '1' : '');
  estOp.linhas.push({ item_id: id, quantidade: estOp.tipo === 'ajuste' ? '' : sugestao, custo: '', contado: estOp.tipo === 'ajuste' ? sugestao : '' });
  estRenderOpCatalogo();
  estRenderOpCarrinho();
  const campos = document.querySelectorAll('#estOpCarrinho input[data-est-qtd]');
  if (campos.length) { const c = campos[campos.length - 1]; c.focus(); c.select(); }
}
function estOpRemover(idx) {
  estOp.linhas.splice(idx, 1);
  estRenderOpCatalogo();
  estRenderOpCarrinho();
}
function estOpCampo(idx, campo, valor) {
  if (!estOp || !estOp.linhas[idx]) return;
  estOp.linhas[idx][campo] = valor;
  estOpAtualizarTotais();
  const linha = document.querySelector(`#estOpCarrinho [data-est-linha="${idx}"] [data-est-aviso]`);
  if (linha) linha.innerHTML = estOpAvisoLinha(estOp.linhas[idx]);
}
function estOpAvisoLinha(l) {
  const o = estOp;
  if (o.tipo === 'ajuste') {
    if (l.contado === '' || l.contado == null) return '';
    const dif = Number(l.contado) - estSaldo(l.item_id, o.origem);
    return dif === 0 ? '<span class="text-neutral-500">sem diferença</span>'
      : `<span class="${dif > 0 ? 'text-emerald-700' : 'text-red-700'} font-bold">${dif > 0 ? '+' : ''}${estQ(dif)}</span>`;
  }
  if (o.tipo === 'saida') {
    const disp = estSaldo(l.item_id, o.origem);
    if (Number(l.quantidade) > disp) return `<span class="text-red-700 font-bold">acima do disponível (${estQ(disp)})</span>`;
    return `<span class="text-neutral-500">disponível: ${estQ(disp)}</span>`;
  }
  if (o.tipo === 'entrada' && estVeCustos() && Number(l.quantidade) > 0 && l.custo !== '' && Number(l.custo) >= 0) {
    return `<span class="text-neutral-500">subtotal ${formatarMoeda(Number(l.quantidade) * Number(l.custo))}</span>`;
  }
  return '';
}

function estRenderOpCarrinho() {
  const el = document.getElementById('estOpCarrinho');
  if (!el || !estOp) return;
  const o = estOp;
  el.innerHTML = o.linhas.map((l, idx) => {
    const i = estItem(l.item_id);
    const campoQtd = o.tipo === 'ajuste'
      ? `<label class="text-[10px] text-neutral-500">Contado<input data-est-qtd type="number" min="0" step="any" value="${escaparHtml(l.contado)}" oninput="estOpCampo(${idx}, 'contado', this.value)" aria-label="Quantidade contada de ${escaparHtml(estNomeItem(i))}" class="block w-24 border border-neutral-300 rounded p-1.5 text-xs font-bold bg-white"></label>
         <p class="text-[10px] text-neutral-500 self-end pb-1">no sistema: ${estQ(estSaldo(l.item_id, o.origem))}</p>`
      : `<label class="text-[10px] text-neutral-500">Quantidade<input data-est-qtd type="number" min="0" step="any" value="${escaparHtml(l.quantidade)}" oninput="estOpCampo(${idx}, 'quantidade', this.value)" aria-label="Quantidade de ${escaparHtml(estNomeItem(i))}" class="block w-24 border border-neutral-300 rounded p-1.5 text-xs font-bold bg-white"></label>
         ${o.tipo === 'entrada' && estVeCustos() ? `<label class="text-[10px] text-neutral-500">Custo unitário (R$)<input type="number" min="0" step="0.01" value="${escaparHtml(l.custo)}" oninput="estOpCampo(${idx}, 'custo', this.value)" aria-label="Custo unitário de ${escaparHtml(estNomeItem(i))}" class="block w-28 border border-neutral-300 rounded p-1.5 text-xs bg-white"></label>` : ''}`;
    return `<div data-est-linha="${idx}" class="bg-white rounded-lg border border-neutral-200 p-2">
      <div class="flex items-start gap-2">
        <p class="flex-1 min-w-0 text-xs font-bold text-neutral-900 break-words">${escaparHtml(estNomeItem(i))} <span class="font-normal text-neutral-500">(${escaparHtml(estUn(i))})</span></p>
        <button type="button" onclick="estOpRemover(${idx})" aria-label="Tirar ${escaparHtml(estNomeItem(i))}" title="Tirar do carrinho" class="text-neutral-400 hover:text-red-700 text-base leading-none px-1">&times;</button>
      </div>
      <div class="mt-1 flex flex-wrap items-end gap-2">${campoQtd}</div>
      <p data-est-aviso class="text-[10px] mt-1">${estOpAvisoLinha(l)}</p>
    </div>`;
  }).join('') || `<p class="text-[11px] text-neutral-500 py-4 text-center">${o.tipo === 'ajuste' ? 'Adicione os itens que foram contados.' : 'Nenhum item ainda. Use “+ Adicionar” na lista ao lado.'}</p>`;
  estOpAtualizarTotais();
}

function estOpAtualizarTotais() {
  const el = document.getElementById('estOpTotais');
  if (!el || !estOp) return;
  const o = estOp;
  if (o.tipo === 'ajuste') { el.textContent = `${o.linhas.length} item(ns) contado(s)`; return; }
  const total = o.linhas.reduce((s, l) => s + (Number(l.quantidade) > 0 ? Number(l.quantidade) : 0), 0);
  let txt = `${o.linhas.length} item(ns) · ${estQ(total)} unidade(s)`;
  if (o.tipo === 'entrada' && estVeCustos()) {
    const valor = o.linhas.reduce((s, l) => s + (Number(l.quantidade) > 0 && l.custo !== '' ? Number(l.quantidade) * Number(l.custo) : 0), 0);
    if (valor > 0) txt += ` · ${formatarMoeda(valor)}`;
  }
  el.textContent = txt;
}

// Preenche fornecedor a partir da compra escolhida
function estOpPreencherCompra() {
  const c = typeof cmpCompras !== 'undefined' ? cmpCompras.find(x => x.id === estOp.compra) : null;
  if (c && !estOp.fornecedor && c.fornecedor) {
    estOp.fornecedor = c.fornecedor;
    const f = document.getElementById('estOpFornecedor');
    if (f) f.value = c.fornecedor;
  }
}

function estOpDestinoTipo(t) {
  estOp.destinoTipo = t;
  if (t === 'uso_interno' && !estOp.depto) estOp.depto = estOp.deptoMarketing;
  document.getElementById('estModalTitulo').textContent = estOpTitulo();
  const conf = [...document.querySelectorAll('#estModalCorpo button')].pop();
  if (conf) conf.textContent = t === 'estoque' ? 'Confirmar transferência' : 'Confirmar saída';
  estRenderOpDestino();
}

function estRenderOpDestino() {
  const el = document.getElementById('estOpDestino');
  if (!el || !estOp || estOp.tipo !== 'saida') return;
  const o = estOp;
  const deptos = cadItens('criacao_departamento', true);
  const optDeptos = vazio => estOpt('', vazio, o.depto) + deptos.map(c => estOpt(c.id, c.nome, o.depto)).join('');
  const outros = estLocaisAtivos().filter(l => l.id !== o.origem);
  const botoes = Object.entries(EST_DESTINOS).map(([id, d]) => {
    const desab = id === 'estoque' && !outros.length;
    return `<button type="button" ${desab ? 'disabled' : ''} onclick="estOpDestinoTipo('${id}')" aria-pressed="${o.destinoTipo === id}"
      class="text-left p-2.5 rounded-lg border ${o.destinoTipo === id ? 'border-red-600 bg-red-50 ring-2 ring-red-600' : 'border-neutral-300 bg-white hover:bg-neutral-50'} ${desab ? 'opacity-50 cursor-not-allowed' : ''}">
      <span class="block text-xs font-black text-neutral-900">${d.rotulo}</span><span class="block text-[10px] text-neutral-500">${d.ajuda}</span></button>`;
  }).join('');
  const campo = (id, rotulo, html) => `<div><label class="${EST_ROTULO}" for="${id}">${rotulo}</label>${html}</div>`;
  const pessoas = `<datalist id="estPessoas">${estPessoas().map(n => `<option value="${escaparHtml(n)}"></option>`).join('')}</datalist>`;
  let campos = '';
  if (o.destinoTipo === 'estoque') {
    campos = campo('estOpDestinoLocal', 'Vai para o estoque *', `<select id="estOpDestinoLocal" onchange="estOp.destino=this.value" class="${EST_CAMPO}">${outros.map(l => estOpt(l.id, l.nome, o.destino)).join('')}</select>`);
    if (!outros.some(l => l.id === o.destino) && outros[0]) o.destino = outros[0].id;
  } else if (o.destinoTipo === 'funcionario') {
    campos = campo('estOpNome', 'Nome do funcionário *', `<input id="estOpNome" list="estPessoas" maxlength="150" value="${escaparHtml(o.nome)}" oninput="estOp.nome=this.value" class="${EST_CAMPO}">${pessoas}`)
      + campo('estOpDepto', 'Departamento *', `<select id="estOpDepto" onchange="estOp.depto=this.value" class="${EST_CAMPO}">${optDeptos('Selecione...')}</select>`);
  } else if (o.destinoTipo === 'cliente') {
    campos = campo('estOpNome', 'Cliente (nome ou empresa) *', `<input id="estOpNome" maxlength="150" value="${escaparHtml(o.nome)}" oninput="estOp.nome=this.value" class="${EST_CAMPO}">`)
      + campo('estOpDetalhe', 'Detalhes do cliente', `<input id="estOpDetalhe" maxlength="300" value="${escaparHtml(o.detalhe)}" oninput="estOp.detalhe=this.value" placeholder="Código, cidade, contato..." class="${EST_CAMPO}">`)
      + campo('estOpDepto', 'Departamento que pediu', `<select id="estOpDepto" onchange="estOp.depto=this.value" class="${EST_CAMPO}">${optDeptos('Não informado')}</select>`);
  } else {
    campos = campo('estOpNome', 'Responsável', `<input id="estOpNome" list="estPessoas" maxlength="150" value="${escaparHtml(o.nome)}" oninput="estOp.nome=this.value" placeholder="Quem retirou (opcional)" class="${EST_CAMPO}">${pessoas}`)
      + campo('estOpDepto', 'Departamento', `<select id="estOpDepto" onchange="estOp.depto=this.value" class="${EST_CAMPO}">${optDeptos('Não informado')}</select>`);
  }
  // Vínculo: um projeto OU uma campanha
  const ativos = (typeof projetos !== 'undefined' ? projetos : []).filter(p => p.situacao !== 'encerrado' || `p:${p.id}` === o.vinculo);
  const nomePlano = id => (typeof planos !== 'undefined' && (planos.find(pl => pl.id === id) || {}).nome) || 'Sem plano';
  const porPlano = new Map();
  ativos.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).forEach(p => {
    const k = nomePlano(p.planoId);
    if (!porPlano.has(k)) porPlano.set(k, []);
    porPlano.get(k).push(p);
  });
  const camps = estCampanhas.filter(c => !['Reprovada', 'Cancelada'].includes(c.status) || `c:${c.id}` === o.vinculo);
  const vinculo = o.destinoTipo === 'estoque' ? '' : campo('estOpVinculo', 'Projeto ou campanha (opcional)', `<select id="estOpVinculo" onchange="estOp.vinculo=this.value" class="${EST_CAMPO}">
      ${estOpt('', 'Sem vínculo', o.vinculo)}
      ${[...porPlano.entries()].map(([pl, ps]) => `<optgroup label="Projetos · ${escaparHtml(pl)}">${ps.map(p => estOpt(`p:${p.id}`, p.nome, o.vinculo)).join('')}</optgroup>`).join('')}
      ${camps.length ? `<optgroup label="Campanhas de Trade">${camps.map(c => estOpt(`c:${c.id}`, `${c.codigo ? c.codigo + ' · ' : ''}${c.titulo} (${c.status})`, o.vinculo)).join('')}</optgroup>` : ''}
    </select>`);
  el.innerHTML = `<div class="rounded-lg border border-neutral-200 p-3">
    <p class="text-xs font-black uppercase text-neutral-700 mb-2">Para onde vai</p>
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-2">${botoes}</div>
    <div class="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      ${campos}${vinculo}
      <div class="sm:col-span-2 ${o.destinoTipo === 'estoque' ? 'lg:col-span-3' : 'lg:col-span-4'}">${campo('estOpObs', 'Observação', `<input id="estOpObs" maxlength="2000" value="${escaparHtml(o.obs)}" oninput="estOp.obs=this.value" placeholder="${o.destinoTipo === 'uso_interno' ? 'Finalidade: evento, ação, kit...' : 'Opcional'}" class="${EST_CAMPO}">`)}</div>
    </div>
  </div>`;
}

async function estConfirmarOperacao(evento) {
  const o = estOp;
  if (!o) return;
  if (!o.linhas.length) { notificar(o.tipo === 'ajuste' ? 'Adicione os itens contados.' : 'Adicione pelo menos um item.', 'erro'); return; }
  const tipo = o.tipo === 'saida' && o.destinoTipo === 'estoque' ? 'transferencia' : o.tipo;
  const dados = { tipo, data: o.data, observacao: o.obs.trim() };
  if (tipo === 'ajuste') {
    if (!o.obs.trim()) { notificar('Informe o motivo do ajuste.', 'erro'); return; }
    const faltando = o.linhas.find(l => l.contado === '' || Number(l.contado) < 0);
    if (faltando) { notificar(`Informe a quantidade contada de "${estNomeItem(estItem(faltando.item_id))}".`, 'erro'); return; }
    dados.local_origem_id = o.origem;
    dados.itens = o.linhas.map(l => ({ item_id: l.item_id, contado: Number(l.contado) }));
    if (dados.itens.every(x => x.contado === estSaldo(x.item_id, o.origem))) { notificar('A contagem é igual ao saldo atual: não há o que ajustar.', 'erro'); return; }
  } else {
    const ruim = o.linhas.find(l => !(Number(l.quantidade) > 0));
    if (ruim) { notificar(`Informe a quantidade de "${estNomeItem(estItem(ruim.item_id))}".`, 'erro'); return; }
    if (tipo !== 'entrada') {
      const acima = o.linhas.find(l => Number(l.quantidade) > estSaldo(l.item_id, o.origem));
      if (acima) { notificar(`"${estNomeItem(estItem(acima.item_id))}": há só ${estQ(estSaldo(acima.item_id, o.origem))} em ${estNomeCad(o.origem)}.`, 'erro'); return; }
    }
    dados.itens = o.linhas.map(l => ({ item_id: l.item_id, quantidade: Number(l.quantidade),
      ...(tipo === 'entrada' && l.custo !== '' && l.custo != null ? { custo_unitario: Number(l.custo) } : {}) }));
    if (tipo === 'entrada') Object.assign(dados, { local_destino_id: o.destino, fornecedor: o.fornecedor.trim(), nota_fiscal: o.nota.trim(), compra_id: o.compra || null });
    if (tipo === 'transferencia') {
      if (!o.destino || o.destino === o.origem) { notificar('Escolha o estoque de destino.', 'erro'); return; }
      Object.assign(dados, { local_origem_id: o.origem, local_destino_id: o.destino });
    }
    if (tipo === 'saida') {
      if ((o.destinoTipo === 'funcionario' || o.destinoTipo === 'cliente') && !o.nome.trim()) {
        notificar(o.destinoTipo === 'funcionario' ? 'Informe o nome do funcionário.' : 'Informe o cliente.', 'erro');
        document.getElementById('estOpNome')?.focus();
        return;
      }
      if (o.destinoTipo === 'funcionario' && !o.depto) { notificar('Escolha o departamento do funcionário.', 'erro'); document.getElementById('estOpDepto')?.focus(); return; }
      Object.assign(dados, { local_origem_id: o.origem, destino_tipo: o.destinoTipo, destinatario_nome: o.nome.trim(),
        destinatario_detalhe: o.destinoTipo === 'cliente' ? o.detalhe.trim() : '', departamento_id: o.depto || null,
        projeto_id: o.vinculo.startsWith('p:') ? o.vinculo.slice(2) : null, campanha_id: o.vinculo.startsWith('c:') ? o.vinculo.slice(2) : null });
    }
  }
  await estExecutar(evento, async () => {
    const { data, error } = await clienteSupabase.rpc('estoque_registrar', { p: dados });
    if (error) { notificar(estErroBanco(error, 'Não foi possível registrar.'), 'erro'); return; }
    notificar(`${EST_TIPOS[tipo].rotulo} ${data && data.numero ? data.numero : ''} registrada.`);
    estOp = null;
    await estCarregar();
    estRenderizar();
    if (data && data.id) estDetalhe(data.id);
  });
}

// ---------- Detalhe, comprovante e estorno ----------
function estDetalhe(id) {
  const d = estDoc(id);
  if (!d) { estFecharModal(); return; }
  const t = EST_TIPOS[d.tipo];
  const origem = d.estorno_de ? estDoc(d.estorno_de) : null;
  const estorno = estDocs.find(x => x.estorno_de === d.id);
  const custos = estVeCustos() && (d.tipo === 'entrada');
  const linhas = estMovsDoc(d.id).filter(m => !(d.tipo === 'transferencia' && m.quantidade < 0)).map(m => {
    const i = estItem(m.item_id);
    const c = estCustos.get(m.id);
    const local = d.tipo === 'transferencia' ? `${estNomeCad(d.local_origem_id)} → ${estNomeCad(d.local_destino_id)}` : estNomeCad(m.local_id);
    return `<tr class="border-t border-neutral-100">
      <td class="p-2"><p class="font-bold text-neutral-900 break-words">${escaparHtml(estNomeItem(i))}</p><p class="text-[10px] text-neutral-500">${escaparHtml(i ? i.codigo : '')}</p></td>
      <td class="p-2">${escaparHtml(local)}</td>
      <td class="p-2 text-right whitespace-nowrap font-bold ${m.quantidade > 0 && d.tipo !== 'transferencia' ? 'text-emerald-700' : d.tipo === 'transferencia' ? 'text-neutral-900' : 'text-red-700'}">${d.tipo === 'transferencia' ? '' : (m.quantidade > 0 ? '+' : '')}${estQ(m.quantidade)} ${escaparHtml(estUn(i))}</td>
      ${custos ? `<td class="p-2 text-right whitespace-nowrap">${c == null ? '—' : `${formatarMoeda(c)} <span class="text-[10px] text-neutral-500">(${formatarMoeda(c * m.quantidade)})</span>`}</td>` : ''}
    </tr>`;
  }).join('');
  const info = (r, v) => v ? `<div class="min-w-0"><dt class="text-[10px] font-bold uppercase text-neutral-500">${r}</dt><dd class="text-xs font-semibold text-neutral-900 break-words">${v}</dd></div>` : '';
  const compra = d.compra_id && typeof cmpCompras !== 'undefined' ? cmpCompras.find(c => c.id === d.compra_id) : null;
  const podeEstornar = pode('estoque.estornar') && d.tipo !== 'estorno' && !d.estornado_em;
  estAbrirModal(`${t.rotulo} ${d.numero}`, `
    <div class="space-y-4">
      ${d.estornado_em ? `<p class="p-2.5 rounded-lg border border-neutral-300 bg-neutral-100 text-[11px] font-semibold text-neutral-800">Estornada em ${fmtDataHora(d.estornado_em)}${d.estornado_por_nome ? ` por ${escaparHtml(d.estornado_por_nome)}` : ''}${estorno ? ` (${escaparHtml(estorno.numero)}${estorno.observacao ? `: ${escaparHtml(estorno.observacao)}` : ''})` : ''}. Os saldos já foram devolvidos.</p>` : ''}
      <dl class="grid grid-cols-2 sm:grid-cols-3 gap-3">
        ${info('Tipo', `<span class="text-[10px] font-black px-1.5 py-0.5 rounded ${t.cor}">${t.rotulo.toUpperCase()}</span>`)}
        ${info('Data', formatarData(d.data))}
        ${info('Registrado por', `${escaparHtml(d.criado_por_nome || '—')} <span class="font-normal text-neutral-500">em ${fmtDataHora(d.criado_em)}</span>`)}
        ${d.tipo === 'estorno' ? info('Desfaz', origem ? `<button type="button" onclick="estDetalhe('${origem.id}')" class="text-red-700 underline">${escaparHtml(origem.numero)}</button>` : '—') : ''}
        ${info('Sai de', d.local_origem_id && d.tipo !== 'entrada' ? escaparHtml(estNomeCad(d.local_origem_id)) : '')}
        ${info('Entra em', d.local_destino_id ? escaparHtml(estNomeCad(d.local_destino_id)) : '')}
        ${info('Destino', d.destino_tipo ? EST_DESTINOS[d.destino_tipo].rotulo : '')}
        ${info(d.destino_tipo === 'cliente' ? 'Cliente' : d.destino_tipo === 'uso_interno' ? 'Responsável' : 'Funcionário', d.destinatario_nome ? escaparHtml(d.destinatario_nome) : '')}
        ${info('Detalhes do cliente', d.destinatario_detalhe ? escaparHtml(d.destinatario_detalhe) : '')}
        ${info('Departamento', d.departamento_id ? escaparHtml(estNomeCad(d.departamento_id)) : '')}
        ${info(d.projeto_id ? 'Projeto' : d.campanha_id ? 'Campanha' : 'Projeto ou campanha', d.vinculo_nome ? escaparHtml(d.vinculo_nome) : '')}
        ${info('Fornecedor', d.fornecedor ? escaparHtml(d.fornecedor) : '')}
        ${info('Nota fiscal', d.nota_fiscal ? escaparHtml(d.nota_fiscal) : '')}
        ${info('Compra', compra ? escaparHtml([compra.rc ? 'RC ' + compra.rc : '', compra.fornecedor, compra.descricao].filter(Boolean).join(' · ')) : (d.compra_id ? 'Compra vinculada' : ''))}
      </dl>
      ${d.observacao ? `<div><p class="text-[10px] font-bold uppercase text-neutral-500">${d.tipo === 'estorno' ? 'Motivo do estorno' : d.tipo === 'ajuste' ? 'Motivo do ajuste' : 'Observação'}</p><p class="text-xs text-neutral-800 whitespace-pre-line break-words">${escaparHtml(d.observacao)}</p></div>` : ''}
      <div class="border border-neutral-200 rounded-lg overflow-x-auto">
        <table class="w-full text-xs">
          <thead class="bg-neutral-50 text-[10px] uppercase text-neutral-500"><tr><th class="p-2 text-left">Item</th><th class="p-2 text-left">Estoque</th><th class="p-2 text-right">Quantidade</th>${custos ? '<th class="p-2 text-right">Custo unitário</th>' : ''}</tr></thead>
          <tbody>${linhas}</tbody>
        </table>
      </div>
      <div class="flex flex-wrap justify-between gap-2">
        <div class="flex flex-wrap gap-2">
          ${d.tipo !== 'estorno' ? `<button type="button" onclick="estImprimir('${d.id}')" class="${EST_BTN.neutro}">🖨 Imprimir comprovante</button>` : ''}
          ${podeEstornar ? `<button type="button" onclick="estEstornar('${d.id}')" class="${EST_BTN.neutro} text-red-700">↺ Estornar</button>` : ''}
        </div>
        <button type="button" onclick="estFecharModal()" class="${EST_BTN.escuro}">Fechar</button>
      </div>
    </div>`, 'max-w-3xl');
}

async function estEstornar(id) {
  const d = estDoc(id);
  if (!d) return;
  const r = await abrirDialogo({
    titulo: `Estornar ${d.numero}?`,
    mensagem: 'O estorno desfaz os saldos desta movimentação e fica registrado no histórico. Não é possível estornar se os itens já foram usados em outra movimentação depois.',
    campoTexto: { rotulo: 'Motivo do estorno *', placeholder: 'Ex.: lançada em duplicidade, quantidade errada', obrigatorio: true },
    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Estornar', valor: 'ok', estilo: 'vermelho' }]
  });
  if (!r || r.valor !== 'ok') return;
  const { data, error } = await clienteSupabase.rpc('estoque_estornar', { p_documento: id, p_motivo: r.texto });
  if (error) { notificar(estErroBanco(error, 'Não foi possível estornar.'), 'erro'); return; }
  notificar(`Estorno ${data && data.numero ? data.numero : ''} registrado.`);
  await estCarregar();
  estRenderizar();
  estDetalhe(id);
}

function estImprimir(id) {
  const d = estDoc(id);
  if (!d) return;
  const e = escaparHtml;
  const linhas = estMovsDoc(d.id).filter(m => !(d.tipo === 'transferencia' && m.quantidade < 0)).map(m => {
    const i = estItem(m.item_id);
    return `<tr><td>${e(i ? i.codigo : '')}</td><td>${e(estNomeItem(i))}</td><td>${e(i ? estNomeCad(i.unidade_id) : '')}</td><td class="n">${estQ(Math.abs(m.quantidade))}</td></tr>`;
  }).join('');
  const campo = (r, v) => v ? `<p><b>${r}:</b> ${e(v)}</p>` : '';
  const recebedor = d.tipo === 'saida' ? (d.destinatario_nome || '') : d.tipo === 'transferencia' ? `Responsável em ${estNomeCad(d.local_destino_id)}` : '';
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${e(d.numero)}</title>
    <style>body{font-family:Arial,sans-serif;color:#111;margin:32px;font-size:13px}h1{font-size:18px;margin:0 0 4px}h2{font-size:13px;color:#555;margin:0 0 18px;font-weight:normal}
    table{width:100%;border-collapse:collapse;margin:16px 0}th,td{border:1px solid #bbb;padding:6px 8px;text-align:left}th{background:#f2f2f2;font-size:11px;text-transform:uppercase}.n{text-align:right}
    p{margin:3px 0}.ass{display:flex;gap:40px;margin-top:56px}.ass div{flex:1;border-top:1px solid #111;padding-top:6px;font-size:11px;text-align:center}</style></head><body>
    <h1>Universal Soluções Automotivas — Marketing</h1>
    <h2>Comprovante de ${e(EST_TIPOS[d.tipo].rotulo.toLowerCase())} de estoque · ${e(d.numero)}${d.estornado_em ? ' · ESTORNADA' : ''}</h2>
    ${campo('Data', formatarData(d.data))}
    ${d.tipo !== 'entrada' ? campo('Sai de', estNomeCad(d.local_origem_id)) : ''}
    ${d.local_destino_id ? campo('Entra em', estNomeCad(d.local_destino_id)) : ''}
    ${d.destino_tipo ? campo('Destino', EST_DESTINOS[d.destino_tipo].rotulo) : ''}
    ${campo(d.destino_tipo === 'cliente' ? 'Cliente' : d.destino_tipo === 'uso_interno' ? 'Responsável' : 'Funcionário', d.destinatario_nome)}
    ${campo('Detalhes', d.destinatario_detalhe)}
    ${d.departamento_id ? campo('Departamento', estNomeCad(d.departamento_id)) : ''}
    ${campo(d.projeto_id ? 'Projeto' : 'Campanha', d.vinculo_nome)}
    ${campo('Fornecedor', d.fornecedor)}${campo('Nota fiscal', d.nota_fiscal)}
    ${campo('Observação', d.observacao)}
    <table><thead><tr><th>Código</th><th>Item</th><th>Unidade</th><th class="n">Quantidade</th></tr></thead><tbody>${linhas}</tbody></table>
    ${campo('Registrado por', `${d.criado_por_nome || ''} em ${fmtDataHora(d.criado_em)}`)}
    <div class="ass"><div>Entregue por</div><div>Recebido por${recebedor ? ': ' + e(recebedor) : ''}<br>(nome, assinatura e data)</div></div>
    <script>window.onload=function(){window.print()}<\/script></body></html>`;
  const w = window.open('', '_blank');
  if (!w) { notificar('O navegador bloqueou a janela de impressão. Permita pop-ups para este site.', 'erro'); return; }
  w.document.open();
  w.document.write(html);
  w.document.close();
}

// ---------- Exportação ----------
function estExportar() {
  const num = v => (v == null || v === '' ? '' : String(Math.round(Number(v) * 1000) / 1000).replace('.', ','));
  const cel = v => { const s = String(v == null ? '' : v); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const linhas = [];
  let nome;
  if (estAba === 'movimentos') {
    nome = 'estoque-movimentacoes';
    const cab = ['Número', 'Data', 'Tipo', 'Estornada', 'Código', 'Item', 'Unidade', 'Estoque', 'Quantidade', 'Destino', 'Destinatário', 'Detalhes', 'Departamento', 'Projeto ou campanha', 'Fornecedor', 'Nota fiscal', 'Observação', 'Registrado por'];
    if (estVeCustos()) cab.push('Custo unitário');
    linhas.push(cab.join(';'));
    estDocsFiltrados().forEach(d => estMovsDoc(d.id).forEach(m => {
      const i = estItem(m.item_id);
      const l = [d.numero, formatarData(d.data), EST_TIPOS[d.tipo].rotulo, d.estornado_em ? 'Sim' : '', i ? i.codigo : '', estNomeItem(i), i ? estNomeCad(i.unidade_id) : '',
        estNomeCad(m.local_id), num(m.quantidade), d.destino_tipo ? EST_DESTINOS[d.destino_tipo].rotulo : '', d.destinatario_nome, d.destinatario_detalhe,
        d.departamento_id ? estNomeCad(d.departamento_id) : '', d.vinculo_nome, d.fornecedor, d.nota_fiscal, d.observacao, d.criado_por_nome];
      if (estVeCustos()) l.push(estCustos.has(m.id) ? num(estCustos.get(m.id)) : '');
      linhas.push(l.map(cel).join(';'));
    }));
  } else {
    nome = 'estoque-saldos';
    const locais = estLocaisColunas();
    const cab = ['Código', 'Item', 'Variação', 'Categoria', 'Unidade', 'Marca', ...locais.map(l => l.nome), 'Total', 'Estoque mínimo', 'Situação'];
    if (estVeCustos()) cab.push('Custo médio', 'Valor');
    linhas.push(cab.join(';'));
    estItensFiltrados(estAba === 'itens' ? estFiltro.inativos : true).forEach(i => {
      const total = estTotal(i.id);
      const l = [i.codigo, i.nome, i.variacao, estNomeCad(i.categoria_id, ''), estNomeCad(i.unidade_id, ''), estNomeCad(i.marca_id, ''),
        ...locais.map(x => num(estSaldo(i.id, x.id))), num(total), num(i.estoque_minimo),
        !i.ativo ? 'Desativado' : total <= 0 ? 'Sem saldo' : estAbaixo(i) ? 'Abaixo do mínimo' : 'Ok'];
      if (estVeCustos()) { const c = estCustoMedio(i.id); l.push(c == null ? '' : num(c), c == null ? '' : num(c * Math.max(0, total))); }
      linhas.push(l.map(cel).join(';'));
    });
  }
  if (linhas.length === 1) { notificar('Não há dados para exportar com este filtro.', 'erro'); return; }
  const blob = new Blob(['\ufeff' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${nome}-${dataLocalISO()}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
