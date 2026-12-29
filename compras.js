// Gestão de compras e fluxo de caixa (gestão edita; diretoria só visualiza).
// Usa as globais de index.html: clienteSupabase, usuarioLogado, projetos, tiposGasto, gastos,
// formatarMoeda, formatarData, escaparHtml, arredondar, notificar, mensagemErro, comBotaoOcupado,
// recarregarDados, dataLocalISO, saldoDoPilar e Chart (Chart.js).
//
// Banco: supabase/migrations/20261222_compras_fluxo_caixa.sql
// Ao pagar uma parcela o banco grava o lançamento em "lancamentos_gastos": o orçamento, o saldo dos
// pilares e os relatórios passam a contar o pagamento automaticamente.

let cmpCompras = [];
let cmpParcelas = [];
let cmpDisponivel = true;
let cmpErroCarga = '';
let cmpAba = 'fluxo';
let cmpGrafico = null;
let cmpMesAberto = '';
let cmpVerTodosVencimentos = false;
let cmpForm = null;
const cmpFiltro = { projeto: '', busca: '', situacao: 'abertas', modalidade: '', inicio: '', meses: 12, avulsos: true };

const CMP_PERIODICIDADES = [
  { valor: 'mensal', rotulo: 'Mensal', meses: 1 },
  { valor: 'bimestral', rotulo: 'Bimestral', meses: 2 },
  { valor: 'trimestral', rotulo: 'Trimestral', meses: 3 },
  { valor: 'semestral', rotulo: 'Semestral', meses: 6 },
  { valor: 'anual', rotulo: 'Anual', meses: 12 }
];
const CMP_MODALIDADES = { avista: 'À vista', parcelada: 'Parcelada', recorrente: 'Recorrente' };
const CMP_SITUACAO = {
  aberta: { rotulo: 'Em aberto', cls: 'bg-amber-100 text-amber-800' },
  vencida: { rotulo: 'Vencida', cls: 'bg-red-600 text-white' },
  paga: { rotulo: 'Paga', cls: 'bg-emerald-100 text-emerald-800' },
  cancelada: { rotulo: 'Cancelada', cls: 'bg-neutral-200 text-neutral-500 line-through' }
};
const CMP_BTN = {
  primario: 'px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-bold',
  escuro: 'px-3 py-1.5 bg-black hover:bg-neutral-800 text-white rounded text-xs font-bold',
  neutro: 'px-3 py-1.5 border border-neutral-300 hover:bg-neutral-100 rounded text-xs font-bold text-neutral-800',
  perigo: 'px-3 py-1.5 border border-red-300 hover:bg-red-50 rounded text-xs font-bold text-red-700',
  mini: 'px-2 py-1 border border-neutral-300 hover:bg-neutral-100 rounded text-[11px] font-bold text-neutral-800',
  miniPagar: 'px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-bold'
};
const CMP_CAMPO = 'w-full border border-neutral-300 rounded p-2 text-xs focus:ring-2 focus:ring-red-600 outline-none';
const CMP_ROTULO = 'block text-xs font-bold uppercase text-neutral-700 mb-1';

// ===== Utilidades =====
function cmpAttr(texto) {
  return escaparHtml(texto).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
// Permissões de Compras & Fluxo de Caixa (grupo do usuário): inserir, alterar ou excluir
function cmpPodeEditar(acao = 'alterar') {
  return !!usuarioLogado && pode(`compras.${acao}`);
}
function cmpHoje() {
  return dataLocalISO();
}
function cmpMes(iso) {
  return iso ? String(iso).slice(0, 7) : '';
}
function cmpRotuloMes(mes, curto = false) {
  const [a, m] = mes.split('-').map(Number);
  const nome = new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: curto ? 'short' : 'long' }).replace('.', '');
  return curto ? `${nome}/${String(a).slice(2)}` : `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${a}`;
}
function cmpSomarMesesMes(mes, n) {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function cmpSomarDias(iso, n) {
  const [a, m, d] = iso.split('-').map(Number);
  return dataLocalISO(new Date(a, m - 1, d + n));
}
// Soma meses mantendo o dia de referência (31/01 + 1 mês = 28/02; + 2 meses = 31/03) — igual ao banco
function cmpSomarMeses(iso, meses, dia) {
  const [a, m] = iso.split('-').map(Number);
  const alvo = new Date(a, m - 1 + meses, 1);
  const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  return dataLocalISO(new Date(alvo.getFullYear(), alvo.getMonth(), Math.min(dia, ultimo)));
}
function cmpMesesPeriodicidade(valor) {
  const p = CMP_PERIODICIDADES.find(x => x.valor === valor);
  return p ? p.meses : 1;
}
function cmpRotuloPeriodicidade(valor) {
  const p = CMP_PERIODICIDADES.find(x => x.valor === valor);
  return p ? p.rotulo : valor;
}
function cmpNomeProjeto(id) {
  const p = projetos.find(x => x.id === id);
  return p ? p.nome : '—';
}
function cmpNomePilar(projetoId, pilarId) {
  const p = projetos.find(x => x.id === projetoId);
  const pil = p && p.pilares.find(x => x.id === pilarId);
  return pil ? pil.nome : '—';
}
function cmpNomeTipo(id) {
  const t = tiposGasto.find(x => x.id === id);
  return t ? t.nome : '—';
}
function cmpSelo(situacao) {
  const s = CMP_SITUACAO[situacao] || CMP_SITUACAO.aberta;
  return `<span class="px-2 py-0.5 rounded text-[10px] font-black uppercase whitespace-nowrap ${s.cls}">${s.rotulo}</span>`;
}
function cmpCodigos(c) {
  const partes = [];
  if (c.rc) partes.push(`<span class="font-mono">RC ${escaparHtml(c.rc)}</span>`);
  if (c.nu) partes.push(`<span class="font-mono">NU ${escaparHtml(c.nu)}</span>`);
  return partes.length ? partes.join(' · ') : '<span class="text-neutral-400">sem RC/NU</span>';
}
function cmpVazio(texto) {
  return `<p class="text-xs text-neutral-500 py-6 text-center">${texto}</p>`;
}

// ===== Dados =====
async function cmpCarregar() {
  if (!usuarioLogado || !pode('compras.ver')) { cmpCompras = []; cmpParcelas = []; return; }
  const [rc, rp] = await Promise.all([
    clienteSupabase.from('compras').select('*'),
    clienteSupabase.from('compra_parcelas').select('*')
  ]);
  const erro = rc.error || rp.error;
  if (erro) {
    cmpDisponivel = false;
    const faltaTabela = erro.code === '42P01' || erro.code === 'PGRST205' || /could not find the table|does not exist/i.test(erro.message || '');
    cmpErroCarga = faltaTabela
      ? 'O banco ainda não tem as tabelas de compras. Execute a migração 20261222_compras_fluxo_caixa.sql no SQL Editor do Supabase.'
      : `Não foi possível carregar as compras: ${mensagemErro(erro)}`;
    cmpCompras = []; cmpParcelas = [];
    return;
  }
  cmpDisponivel = true;
  cmpErroCarga = '';
  cmpCompras = (rc.data || []).map(c => ({
    id: c.id,
    rc: c.rc || '',
    nu: c.nu || '',
    fornecedor: c.fornecedor,
    descricao: c.descricao,
    projetoId: c.projeto_id,
    pilarId: c.pilar_id,
    tipoId: c.tipo_gasto_id,
    formaPgto: c.forma_pagamento,
    modalidade: c.modalidade,
    periodicidade: c.periodicidade || 'mensal',
    dataCompra: c.data_compra,
    recorrenciaFim: c.recorrencia_fim || null,
    encerradaEm: c.encerrada_em || null,
    observacoes: c.observacoes || '',
    criadoEm: c.criado_em
  }));
  cmpParcelas = (rp.data || []).map(p => ({
    id: p.id,
    compraId: p.compra_id,
    numero: p.numero,
    vencimento: p.vencimento,
    valor: Number(p.valor || 0),
    status: p.status,
    pagoEm: p.pago_em || null,
    valorPago: p.valor_pago == null ? null : Number(p.valor_pago),
    gastoId: p.gasto_id || null
  })).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.numero - b.numero);
}

function cmpCompra(id) {
  return cmpCompras.find(c => c.id === id);
}
function cmpParcelasDa(compraId) {
  return cmpParcelas.filter(p => p.compraId === compraId);
}
function cmpSituacaoParcela(p) {
  if (p.status === 'paga') return 'paga';
  if (p.status === 'cancelada') return 'cancelada';
  return p.vencimento < cmpHoje() ? 'vencida' : 'aberta';
}
function cmpGastosDeCompra() {
  return new Set(cmpParcelas.filter(p => p.gastoId).map(p => p.gastoId));
}
function cmpRotuloParcela(p, c) {
  if (c.modalidade === 'recorrente') return `Recorrência ${cmpRotuloMes(cmpMes(p.vencimento), true)}`;
  if (c.modalidade === 'avista') return 'À vista';
  const total = cmpParcelasDa(c.id).filter(x => x.status !== 'cancelada').length;
  return `Parcela ${p.numero}/${total}`;
}

function cmpResumo(c) {
  const ps = cmpParcelasDa(c.id);
  const validas = ps.filter(p => p.status !== 'cancelada');
  const abertas = validas.filter(p => p.status === 'prevista');
  const vencidas = abertas.filter(p => p.vencimento < cmpHoje());
  const pago = validas.filter(p => p.status === 'paga').reduce((s, p) => s + p.valorPago, 0);
  const aberto = abertas.reduce((s, p) => s + p.valor, 0);
  let situacao = 'emdia';
  if (vencidas.length) situacao = 'atraso';
  else if (!abertas.length) situacao = c.encerradaEm ? 'encerrada' : 'quitada';
  return {
    qtd: validas.length,
    pagas: validas.length - abertas.length,
    pago: arredondar(pago),
    aberto: arredondar(aberto),
    total: arredondar(pago + aberto),
    vencidas: vencidas.length,
    proxima: abertas[0] || null,
    ultima: validas[validas.length - 1] || null,
    situacao
  };
}
const CMP_SITUACAO_COMPRA = {
  emdia: { rotulo: 'Em dia', cls: 'bg-amber-100 text-amber-800' },
  atraso: { rotulo: 'Em atraso', cls: 'bg-red-600 text-white' },
  quitada: { rotulo: 'Quitada', cls: 'bg-emerald-100 text-emerald-800' },
  encerrada: { rotulo: 'Encerrada', cls: 'bg-neutral-200 text-neutral-600' }
};
function cmpSeloCompra(situacao) {
  const s = CMP_SITUACAO_COMPRA[situacao];
  return `<span class="px-2 py-0.5 rounded text-[10px] font-black uppercase whitespace-nowrap ${s.cls}">${s.rotulo}</span>`;
}
function cmpRotuloModalidade(c, r) {
  if (c.modalidade === 'avista') return 'À vista';
  if (c.modalidade === 'parcelada') return `Parcelada em ${r.qtd}x (${cmpRotuloPeriodicidade(c.periodicidade).toLowerCase()})`;
  const prazo = c.encerradaEm ? 'encerrada' : (c.recorrenciaFim ? `até ${formatarData(c.recorrenciaFim)}` : 'sem prazo');
  return `Recorrente ${cmpRotuloPeriodicidade(c.periodicidade).toLowerCase()} · ${prazo}`;
}

// Em aberto (compras) por pilar: o que já está comprometido e ainda não saiu do caixa
function cmpAbertoDoPilar(pilarId, ignorarCompraId = null) {
  const ids = new Set(cmpCompras.filter(c => c.pilarId === pilarId && c.id !== ignorarCompraId).map(c => c.id));
  return arredondar(cmpParcelas.filter(p => ids.has(p.compraId) && p.status === 'prevista').reduce((s, p) => s + p.valor, 0));
}
function cmpPilar(projetoId, pilarId) {
  const p = projetos.find(x => x.id === projetoId);
  return p ? p.pilares.find(x => x.id === pilarId) : null;
}

// ===== Abertura da aba =====
function cmpAbrir() {
  if (!cmpFiltro.inicio) cmpFiltro.inicio = cmpSomarMesesMes(cmpMes(cmpHoje()), -2);
  cmpRenderizar();
}

// Recarga automática (tempo-real.js) com a aba aberta: redesenha sem atrapalhar quem está digitando
function cmpAoAtualizarDados() {
  const secao = document.getElementById('gestor-secao-compras');
  if (!secao || secao.classList.contains('hidden')) return;
  const ativo = document.activeElement;
  if (ativo && secao.contains(ativo) && /INPUT|SELECT|TEXTAREA/.test(ativo.tagName)) return;
  cmpRenderizar();
}

function cmpRenderizar() {
  const secao = document.getElementById('gestor-secao-compras');
  if (!secao) return;
  if (cmpGrafico) { cmpGrafico.destroy(); cmpGrafico = null; }

  if (!cmpDisponivel) {
    secao.innerHTML = `<div class="glass-card p-6 rounded-xl border border-amber-300 bg-amber-50 text-sm text-amber-900 font-semibold">${escaparHtml(cmpErroCarga)}</div>`;
    return;
  }

  const opcoesProjeto = projetos.map(p => `<option value="${cmpAttr(p.id)}" ${cmpFiltro.projeto === p.id ? 'selected' : ''}>${escaparHtml(p.nome)}</option>`).join('');
  const aba = (id, rotulo) => `<button type="button" onclick="cmpTrocarAba('${id}')" class="px-3 py-1.5 rounded text-xs font-bold ${cmpAba === id ? 'bg-red-600 text-white' : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-700'}">${rotulo}</button>`;

  secao.innerHTML = `
    <div class="glass-card p-5 rounded-xl border border-neutral-200 space-y-4">
      <div class="flex flex-wrap justify-between items-start gap-3">
        <div>
          <h2 class="text-xl font-black text-neutral-900">Compras & Fluxo de Caixa</h2>
          <p class="text-xs text-neutral-500">Todo o controle de custos e investimentos: compras à vista, parceladas e recorrentes. Ao marcar uma parcela como paga, ela entra no realizado do orçamento.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" onclick="cmpExportarCSV()" class="${CMP_BTN.neutro}">⬇ Exportar CSV</button>
          ${pode('realocacao.inserir') ? `<button type="button" onclick="cmpModalRealocar()" class="${CMP_BTN.neutro}">⇄ Realocar verba</button>` : ''}
          ${cmpPodeEditar('inserir') ? `<button type="button" onclick="cmpAbrirFormulario()" class="${CMP_BTN.primario}">+ Nova compra</button>` : ''}
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        ${aba('fluxo', 'Fluxo de caixa')}
        ${aba('compras', `Compras (${cmpCompras.length})`)}
        <label class="ml-auto flex items-center gap-2 text-xs font-bold text-neutral-700">Projeto
          <select onchange="cmpFiltrar('projeto', this.value)" class="border border-neutral-300 rounded p-1.5 text-xs outline-none max-w-[14rem]">
            <option value="">Todos os projetos</option>${opcoesProjeto}
          </select>
        </label>
      </div>
      ${cmpHtmlIndicadores()}
    </div>
    ${cmpAba === 'fluxo' ? cmpHtmlFluxo() : cmpHtmlCompras()}`;

  if (cmpAba === 'fluxo') cmpDesenharGrafico();
}

function cmpTrocarAba(aba) {
  cmpAba = aba;
  cmpRenderizar();
}
function cmpFiltrar(campo, valor) {
  cmpFiltro[campo] = valor;
  if (campo === 'meses') cmpFiltro.meses = Number(valor) || 12;
  cmpRenderizar();
}
// Busca: redesenha só a tabela para não perder o foco do campo
function cmpBuscar(valor) {
  cmpFiltro.busca = valor;
  const alvo = document.getElementById('cmp-tabela-compras');
  if (alvo) alvo.innerHTML = cmpHtmlTabelaCompras();
}

function cmpCompraNoFiltro(c) {
  return !cmpFiltro.projeto || c.projetoId === cmpFiltro.projeto;
}

// ===== Indicadores =====
function cmpHtmlIndicadores() {
  const hoje = cmpHoje();
  const mesAtual = cmpMes(hoje);
  const em30 = cmpSomarDias(hoje, 30);
  const doFiltro = new Set(cmpCompras.filter(cmpCompraNoFiltro).map(c => c.id));
  const abertas = cmpParcelas.filter(p => doFiltro.has(p.compraId) && p.status === 'prevista');
  const soma = lista => arredondar(lista.reduce((s, p) => s + p.valor, 0));
  const vencidas = abertas.filter(p => p.vencimento < hoje);
  const noMes = abertas.filter(p => p.vencimento >= hoje && cmpMes(p.vencimento) === mesAtual);
  const prox30 = abertas.filter(p => p.vencimento >= hoje && p.vencimento <= em30);
  const gastosCompra = cmpGastosDeCompra();
  const pagoMes = arredondar(
    cmpParcelas.filter(p => doFiltro.has(p.compraId) && p.status === 'paga' && cmpMes(p.pagoEm) === mesAtual).reduce((s, p) => s + p.valorPago, 0)
    + gastos.filter(g => !gastosCompra.has(g.id) && cmpMes(g.data) === mesAtual && (!cmpFiltro.projeto || g.projetoId === cmpFiltro.projeto)).reduce((s, g) => s + g.valor, 0)
  );

  const cartao = (rotulo, valor, detalhe, destaque = '') => `
    <div class="rounded-lg border p-3 ${destaque || 'border-neutral-200 bg-white'}">
      <p class="text-[10px] uppercase font-black tracking-wider ${destaque ? '' : 'text-neutral-500'}">${rotulo}</p>
      <p class="text-lg font-black leading-tight">${formatarMoeda(valor)}</p>
      <p class="text-[11px] ${destaque ? '' : 'text-neutral-500'}">${detalhe}</p>
    </div>`;
  return `
    <div class="grid grid-cols-2 lg:grid-cols-5 gap-3">
      ${cartao('Vencidas', soma(vencidas), `${vencidas.length} parcela(s) em atraso`, vencidas.length ? 'border-red-300 bg-red-50 text-red-800' : '')}
      ${cartao('A pagar neste mês', soma(noMes), `${noMes.length} vencimento(s) até o fim do mês`)}
      ${cartao('Próximos 30 dias', soma(prox30), `${prox30.length} vencimento(s)`)}
      ${cartao('Comprometido', soma(abertas), `todo o saldo em aberto das compras`)}
      ${cartao('Pago neste mês', pagoMes, 'pagamentos registrados no mês')}
    </div>`;
}

// ===== Fluxo de caixa =====
function cmpMesesDoPeriodo() {
  return Array.from({ length: cmpFiltro.meses }, (_, i) => cmpSomarMesesMes(cmpFiltro.inicio, i));
}

function cmpCalcularFluxo() {
  const meses = cmpMesesDoPeriodo();
  const mapa = new Map(meses.map(m => [m, { pagoCompras: 0, pagoAvulsos: 0, aPagar: 0, vencido: 0, itens: [] }]));
  const porId = new Map(cmpCompras.map(c => [c.id, c]));
  cmpParcelas.forEach(p => {
    const c = porId.get(p.compraId);
    if (!c || !cmpCompraNoFiltro(c)) return;
    const sit = cmpSituacaoParcela(p);
    if (sit === 'cancelada') return;
    const b = mapa.get(cmpMes(sit === 'paga' ? p.pagoEm : p.vencimento));
    if (!b) return;
    if (sit === 'paga') b.pagoCompras += p.valorPago;
    else if (sit === 'vencida') b.vencido += p.valor;
    else b.aPagar += p.valor;
    b.itens.push({ tipo: 'parcela', data: sit === 'paga' ? p.pagoEm : p.vencimento, p, c, sit });
  });
  if (cmpFiltro.avulsos) {
    const deCompra = cmpGastosDeCompra();
    gastos.forEach(g => {
      if (deCompra.has(g.id) || (cmpFiltro.projeto && g.projetoId !== cmpFiltro.projeto)) return;
      const b = mapa.get(cmpMes(g.data));
      if (!b) return;
      b.pagoAvulsos += g.valor;
      b.itens.push({ tipo: 'avulso', data: g.data, g });
    });
  }
  let acumulado = 0;
  return meses.map(m => {
    const b = mapa.get(m);
    const total = b.pagoCompras + b.pagoAvulsos + b.aPagar + b.vencido;
    acumulado += total;
    b.itens.sort((x, y) => x.data.localeCompare(y.data));
    return { mes: m, ...b, pago: b.pagoCompras + b.pagoAvulsos, total, acumulado };
  });
}

function cmpHtmlFluxo() {
  const linhas = cmpCalcularFluxo();
  const totais = linhas.reduce((t, l) => ({ pago: t.pago + l.pago, aPagar: t.aPagar + l.aPagar, vencido: t.vencido + l.vencido, total: t.total + l.total }), { pago: 0, aPagar: 0, vencido: 0, total: 0 });
  const mesAtual = cmpMes(cmpHoje());
  const corpo = linhas.map(l => {
    const aberto = cmpMesAberto === l.mes;
    const linha = `
      <tr onclick="cmpAlternarMes('${l.mes}')" class="cursor-pointer hover:bg-neutral-50 ${l.mes === mesAtual ? 'bg-red-50/60' : ''}">
        <td class="p-2.5 font-bold text-neutral-900 whitespace-nowrap">${aberto ? '▾' : '▸'} ${cmpRotuloMes(l.mes)}${l.mes === mesAtual ? ' <span class="text-[10px] text-red-600 font-black">ATUAL</span>' : ''}</td>
        <td class="p-2.5 text-right">${l.pago ? formatarMoeda(l.pago) : '—'}</td>
        <td class="p-2.5 text-right">${l.aPagar ? formatarMoeda(l.aPagar) : '—'}</td>
        <td class="p-2.5 text-right ${l.vencido ? 'text-red-700 font-bold' : ''}">${l.vencido ? formatarMoeda(l.vencido) : '—'}</td>
        <td class="p-2.5 text-right font-black text-neutral-900">${formatarMoeda(l.total)}</td>
        <td class="p-2.5 text-right text-neutral-500">${formatarMoeda(l.acumulado)}</td>
      </tr>`;
    if (!aberto) return linha;
    const itens = l.itens.length ? l.itens.map(it => {
      if (it.tipo === 'avulso') {
        return `<div class="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 border-b border-neutral-100 last:border-0">
          <span class="w-20 text-neutral-500">${formatarData(it.data)}</span>
          <span class="flex-1 min-w-[12rem]"><strong>${escaparHtml(it.g.fornecedor)}</strong> — ${escaparHtml(it.g.descricao)} <span class="text-neutral-400">(lançamento antigo · ${escaparHtml(cmpNomeProjeto(it.g.projetoId))})</span></span>
          ${cmpSelo('paga')}<span class="w-28 text-right font-bold">${formatarMoeda(it.g.valor)}</span></div>`;
      }
      const valor = it.sit === 'paga' ? it.p.valorPago : it.p.valor;
      return `<div class="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 border-b border-neutral-100 last:border-0">
        <span class="w-20 text-neutral-500">${formatarData(it.data)}</span>
        <button type="button" onclick="event.stopPropagation(); cmpDetalhe('${it.c.id}')" class="flex-1 min-w-[12rem] text-left hover:underline"><strong>${escaparHtml(it.c.fornecedor)}</strong> — ${escaparHtml(it.c.descricao)} <span class="text-neutral-400">(${cmpRotuloParcela(it.p, it.c)} · ${escaparHtml(cmpNomeProjeto(it.c.projetoId))})</span></button>
        ${cmpSelo(it.sit)}<span class="w-28 text-right font-bold">${formatarMoeda(valor)}</span>
        ${cmpPodeEditar() && it.sit !== 'paga' ? `<button type="button" onclick="event.stopPropagation(); cmpModalPagar('${it.p.id}')" class="${CMP_BTN.miniPagar}">Pagar</button>` : ''}
      </div>`;
    }).join('') : '<p class="text-neutral-500 py-2">Nada previsto ou pago neste mês.</p>';
    return `${linha}<tr><td colspan="6" class="bg-neutral-50 px-4 py-2 text-xs">${itens}</td></tr>`;
  }).join('');

  const opcoesMeses = [6, 12, 18, 24].map(n => `<option value="${n}" ${cmpFiltro.meses === n ? 'selected' : ''}>${n} meses</option>`).join('');
  return `
    <div class="glass-card p-5 rounded-xl border border-neutral-200 space-y-4">
      <div class="flex flex-wrap justify-between items-end gap-3">
        <div>
          <h3 class="text-base font-black text-neutral-900">Fluxo de caixa mensal</h3>
          <p class="text-[11px] text-neutral-500">Pago entra no mês do pagamento; em aberto, no mês do vencimento. Clique no mês para ver os lançamentos.</p>
        </div>
        <div class="flex flex-wrap items-center gap-3 text-xs font-bold text-neutral-700">
          <label class="flex items-center gap-2">A partir de <input type="month" value="${cmpFiltro.inicio}" onchange="if (this.value) cmpFiltrar('inicio', this.value)" class="border border-neutral-300 rounded p-1.5 text-xs outline-none"></label>
          <select onchange="cmpFiltrar('meses', this.value)" class="border border-neutral-300 rounded p-1.5 text-xs outline-none">${opcoesMeses}</select>
          <label class="flex items-center gap-1.5"><input type="checkbox" ${cmpFiltro.avulsos ? 'checked' : ''} onchange="cmpFiltrar('avulsos', this.checked)"> Incluir lançamentos antigos (feitos antes das compras)</label>
        </div>
      </div>
      <div class="h-72"><canvas id="cmp-grafico-fluxo"></canvas></div>
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs text-neutral-700">
          <thead class="bg-neutral-100 text-neutral-800 uppercase font-black">
            <tr><th class="p-2.5">Mês</th><th class="p-2.5 text-right">Pago</th><th class="p-2.5 text-right">A pagar</th><th class="p-2.5 text-right">Vencido</th><th class="p-2.5 text-right">Total do mês</th><th class="p-2.5 text-right">Acumulado</th></tr>
          </thead>
          <tbody class="divide-y divide-neutral-200">${corpo}</tbody>
          <tfoot class="bg-neutral-900 text-white font-black">
            <tr><td class="p-2.5">Total do período</td><td class="p-2.5 text-right">${formatarMoeda(totais.pago)}</td><td class="p-2.5 text-right">${formatarMoeda(totais.aPagar)}</td><td class="p-2.5 text-right">${formatarMoeda(totais.vencido)}</td><td class="p-2.5 text-right">${formatarMoeda(totais.total)}</td><td class="p-2.5"></td></tr>
          </tfoot>
        </table>
      </div>
    </div>
    <div class="grid grid-cols-1 xl:grid-cols-2 gap-6">
      ${cmpHtmlProximosVencimentos()}
      ${cmpHtmlComprometimento()}
    </div>`;
}

function cmpAlternarMes(mes) {
  cmpMesAberto = cmpMesAberto === mes ? '' : mes;
  const rolagem = window.scrollY;
  cmpRenderizar();
  window.scrollTo(window.scrollX, rolagem);
}

function cmpDesenharGrafico() {
  const canvas = document.getElementById('cmp-grafico-fluxo');
  if (!canvas || typeof Chart === 'undefined') return;
  const linhas = cmpCalcularFluxo();
  const conjunto = (label, dados, cor) => ({ type: 'bar', label, data: dados, backgroundColor: cor, stack: 'caixa', borderRadius: 2 });
  const datasets = [
    conjunto('Pago (compras)', linhas.map(l => arredondar(l.pagoCompras)), '#10b981'),
    ...(cmpFiltro.avulsos ? [conjunto('Pago (lançamentos antigos)', linhas.map(l => arredondar(l.pagoAvulsos)), '#6ee7b7')] : []),
    conjunto('A pagar', linhas.map(l => arredondar(l.aPagar)), '#f59e0b'),
    conjunto('Vencido', linhas.map(l => arredondar(l.vencido)), '#dc2626'),
    { type: 'line', label: 'Acumulado', data: linhas.map(l => arredondar(l.acumulado)), borderColor: '#171717', backgroundColor: '#171717', yAxisID: 'y2', tension: 0.25, pointRadius: 3 }
  ];
  const moedaCurta = v => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
  cmpGrafico = new Chart(canvas, {
    data: { labels: linhas.map(l => cmpRotuloMes(l.mes, true)), datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } },
        tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${formatarMoeda(ctx.parsed.y)}` } }
      },
      scales: {
        x: { stacked: true, grid: { display: false } },
        y: { stacked: true, beginAtZero: true, ticks: { callback: moedaCurta } },
        y2: { position: 'right', beginAtZero: true, grid: { display: false }, ticks: { callback: moedaCurta } }
      }
    }
  });
}

function cmpHtmlProximosVencimentos() {
  const porId = new Map(cmpCompras.map(c => [c.id, c]));
  const lista = cmpParcelas.filter(p => p.status === 'prevista' && porId.has(p.compraId) && cmpCompraNoFiltro(porId.get(p.compraId)));
  const limite = cmpVerTodosVencimentos ? lista.length : 12;
  const itens = lista.slice(0, limite).map(p => {
    const c = porId.get(p.compraId);
    const sit = cmpSituacaoParcela(p);
    return `
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 border-b border-neutral-100 last:border-0 text-xs">
        <span class="w-20 font-bold ${sit === 'vencida' ? 'text-red-700' : 'text-neutral-700'}">${formatarData(p.vencimento)}</span>
        <button type="button" onclick="cmpDetalhe('${c.id}')" class="flex-1 min-w-[10rem] text-left hover:underline">
          <span class="font-bold text-neutral-900">${escaparHtml(c.fornecedor)}</span> <span class="text-neutral-500">— ${escaparHtml(c.descricao)}</span>
          <span class="block text-[10px] text-neutral-400">${cmpCodigos(c)} · ${cmpRotuloParcela(p, c)} · ${escaparHtml(cmpNomeProjeto(c.projetoId))}</span>
        </button>
        ${cmpSelo(sit)}
        <span class="w-24 text-right font-black">${formatarMoeda(p.valor)}</span>
        ${cmpPodeEditar() ? `<button type="button" onclick="cmpModalPagar('${p.id}')" class="${CMP_BTN.miniPagar}">Pagar</button>` : ''}
      </div>`;
  }).join('');
  const mais = lista.length > 12
    ? `<button type="button" onclick="cmpVerTodosVencimentos = !cmpVerTodosVencimentos; cmpRenderizar()" class="mt-2 text-xs font-bold text-red-600 hover:underline">${cmpVerTodosVencimentos ? 'Mostrar menos' : `Ver todos (${lista.length})`}</button>`
    : '';
  return `
    <div class="glass-card p-5 rounded-xl border border-neutral-200">
      <h3 class="text-base font-black text-neutral-900 mb-1">Próximos vencimentos</h3>
      <p class="text-[11px] text-neutral-500 mb-3">Parcelas em aberto, das vencidas para as mais distantes.</p>
      ${itens || cmpVazio('Nenhuma parcela em aberto.')}
      ${mais}
    </div>`;
}

// Orçado x pago x em aberto por projeto/pilar: quanto do orçamento ainda está livre de verdade
function cmpHtmlComprometimento() {
  const lista = projetos.filter(p => !cmpFiltro.projeto || p.id === cmpFiltro.projeto);
  const linhas = [];
  lista.forEach(p => {
    p.pilares.forEach(pil => {
      const orcado = Number(pil.orcado || 0);
      const pago = arredondar(orcado - saldoDoPilar(pil));
      const aberto = cmpAbertoDoPilar(pil.id);
      if (!orcado && !pago && !aberto) return;
      const livre = arredondar(orcado - pago - aberto);
      const pct = orcado > 0 ? Math.min(100, ((pago + aberto) / orcado) * 100) : 100;
      const pctPago = orcado > 0 ? Math.min(100, (pago / orcado) * 100) : 0;
      linhas.push(`
        <div class="py-2 border-b border-neutral-100 last:border-0 text-xs">
          <div class="flex flex-wrap justify-between gap-2">
            <span class="font-bold text-neutral-900">${escaparHtml(p.nome)} <span class="text-neutral-400 font-semibold">/ ${escaparHtml(pil.nome)}</span></span>
            <span class="font-black ${livre < 0 ? 'text-red-700' : 'text-emerald-700'}">${livre < 0 ? 'Estouro de ' + formatarMoeda(-livre) : 'Livre: ' + formatarMoeda(livre)}</span>
          </div>
          <div class="relative h-2 rounded bg-neutral-200 overflow-hidden my-1.5">
            <div class="absolute inset-y-0 left-0 bg-amber-400" style="width:${pct.toFixed(1)}%"></div>
            <div class="absolute inset-y-0 left-0 bg-emerald-500" style="width:${pctPago.toFixed(1)}%"></div>
          </div>
          <div class="flex flex-wrap gap-x-4 text-[11px] text-neutral-500">
            <span>Orçado ${formatarMoeda(orcado)}</span><span>Pago ${formatarMoeda(pago)}</span><span>Em aberto ${formatarMoeda(aberto)}</span>
          </div>
        </div>`);
    });
  });
  return `
    <div class="glass-card p-5 rounded-xl border border-neutral-200">
      <h3 class="text-base font-black text-neutral-900 mb-1">Comprometimento do orçamento</h3>
      <p class="text-[11px] text-neutral-500 mb-3"><span class="inline-block w-2 h-2 bg-emerald-500 rounded-sm"></span> pago &nbsp; <span class="inline-block w-2 h-2 bg-amber-400 rounded-sm"></span> comprometido em compras. Livre = orçado − pago − em aberto.</p>
      ${linhas.join('') || cmpVazio('Nenhuma frente de trabalho com orçamento ou compras.')}
    </div>`;
}

// ===== Lista de compras =====
function cmpHtmlCompras() {
  const sel = (campo, opcoes) => `<select onchange="cmpFiltrar('${campo}', this.value)" class="border border-neutral-300 rounded p-1.5 text-xs outline-none">${opcoes.map(([v, r]) => `<option value="${v}" ${cmpFiltro[campo] === v ? 'selected' : ''}>${r}</option>`).join('')}</select>`;
  return `
    <div class="glass-card p-5 rounded-xl border border-neutral-200 space-y-3">
      <div class="flex flex-wrap items-center gap-2">
        <input type="search" value="${cmpAttr(cmpFiltro.busca)}" oninput="cmpBuscar(this.value)" placeholder="Buscar por RC, NU, fornecedor ou descrição..." class="flex-1 min-w-[14rem] border border-neutral-300 rounded p-2 text-xs outline-none focus:ring-2 focus:ring-red-600">
        ${sel('situacao', [['abertas', 'Em aberto'], ['atraso', 'Em atraso'], ['quitada', 'Quitadas'], ['encerrada', 'Encerradas'], ['todas', 'Todas']])}
        ${sel('modalidade', [['', 'Todas as modalidades'], ['avista', 'À vista'], ['parcelada', 'Parceladas'], ['recorrente', 'Recorrentes']])}
      </div>
      <div id="cmp-tabela-compras" class="overflow-x-auto">${cmpHtmlTabelaCompras()}</div>
    </div>`;
}

function cmpComprasFiltradas() {
  const termo = cmpFiltro.busca.trim().toLowerCase();
  return cmpCompras
    .filter(cmpCompraNoFiltro)
    .filter(c => !cmpFiltro.modalidade || c.modalidade === cmpFiltro.modalidade)
    .map(c => ({ c, r: cmpResumo(c) }))
    .filter(({ r }) => {
      if (cmpFiltro.situacao === 'todas') return true;
      if (cmpFiltro.situacao === 'abertas') return r.situacao === 'emdia' || r.situacao === 'atraso';
      return r.situacao === cmpFiltro.situacao;
    })
    .filter(({ c }) => !termo || [c.rc, c.nu, c.fornecedor, c.descricao].some(v => String(v || '').toLowerCase().includes(termo)))
    .sort((a, b) => {
      const pa = a.r.proxima ? a.r.proxima.vencimento : '9999';
      const pb = b.r.proxima ? b.r.proxima.vencimento : '9999';
      return pa.localeCompare(pb) || String(b.c.dataCompra).localeCompare(String(a.c.dataCompra));
    });
}

function cmpHtmlTabelaCompras() {
  const lista = cmpComprasFiltradas();
  if (!lista.length) return cmpVazio(cmpCompras.length ? 'Nenhuma compra com esses filtros.' : 'Nenhuma compra cadastrada ainda.');
  const tot = lista.reduce((t, { r }) => ({ total: t.total + r.total, pago: t.pago + r.pago, aberto: t.aberto + r.aberto }), { total: 0, pago: 0, aberto: 0 });
  const linhas = lista.map(({ c, r }) => `
    <tr onclick="cmpDetalhe('${c.id}')" class="cursor-pointer hover:bg-neutral-50 align-top">
      <td class="p-2.5 font-mono whitespace-nowrap">${escaparHtml(c.rc) || '<span class="text-neutral-400">—</span>'}</td>
      <td class="p-2.5 font-mono whitespace-nowrap">${escaparHtml(c.nu) || '<span class="text-neutral-400">—</span>'}</td>
      <td class="p-2.5 min-w-[14rem]"><span class="font-bold text-neutral-900">${escaparHtml(c.fornecedor)}</span><span class="block text-neutral-500">${escaparHtml(c.descricao)}</span></td>
      <td class="p-2.5 min-w-[10rem]">${escaparHtml(cmpNomeProjeto(c.projetoId))}<span class="block text-neutral-500">${escaparHtml(cmpNomePilar(c.projetoId, c.pilarId))}</span></td>
      <td class="p-2.5 whitespace-nowrap">${escaparHtml(c.formaPgto)}</td>
      <td class="p-2.5 min-w-[9rem]">${escaparHtml(cmpRotuloModalidade(c, r))}<span class="block text-neutral-500">${r.pagas}/${r.qtd} pago(s)</span></td>
      <td class="p-2.5 text-right font-bold whitespace-nowrap">${formatarMoeda(r.total)}</td>
      <td class="p-2.5 text-right whitespace-nowrap text-emerald-700">${formatarMoeda(r.pago)}</td>
      <td class="p-2.5 text-right whitespace-nowrap">${formatarMoeda(r.aberto)}</td>
      <td class="p-2.5 whitespace-nowrap ${r.vencidas ? 'text-red-700 font-bold' : ''}">${r.proxima ? formatarData(r.proxima.vencimento) : '—'}</td>
      <td class="p-2.5">${cmpSeloCompra(r.situacao)}</td>
    </tr>`).join('');
  return `
    <table class="w-full text-left text-xs text-neutral-700">
      <thead class="bg-neutral-100 text-neutral-800 uppercase font-black">
        <tr><th class="p-2.5">RC</th><th class="p-2.5">NU</th><th class="p-2.5">Fornecedor / descrição</th><th class="p-2.5">Projeto / frente de trabalho</th><th class="p-2.5">Forma pgto</th><th class="p-2.5">Modalidade</th><th class="p-2.5 text-right">Total</th><th class="p-2.5 text-right">Pago</th><th class="p-2.5 text-right">Em aberto</th><th class="p-2.5">Próx. venc.</th><th class="p-2.5">Situação</th></tr>
      </thead>
      <tbody class="divide-y divide-neutral-200">${linhas}</tbody>
      <tfoot class="bg-neutral-900 text-white font-black">
        <tr><td class="p-2.5" colspan="6">${lista.length} compra(s)</td><td class="p-2.5 text-right">${formatarMoeda(tot.total)}</td><td class="p-2.5 text-right">${formatarMoeda(tot.pago)}</td><td class="p-2.5 text-right">${formatarMoeda(tot.aberto)}</td><td class="p-2.5" colspan="2"></td></tr>
      </tfoot>
    </table>`;
}

// ===== Janela (modal) própria do módulo =====
function cmpModalEl() {
  let el = document.getElementById('cmpModal');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'cmpModal';
  el.className = 'fixed inset-0 bg-black bg-opacity-70 backdrop-blur-sm hidden z-50 flex items-center justify-center p-4';
  el.innerHTML = `
    <div id="cmpModalCaixa" class="bg-white rounded-xl w-full max-w-3xl shadow-2xl border-t-4 border-red-600 max-h-[92vh] flex flex-col">
      <div class="p-4 border-b border-neutral-200 flex justify-between items-start gap-3">
        <h3 id="cmpModalTitulo" class="text-base font-black text-neutral-900 leading-snug"></h3>
        <button type="button" onclick="cmpFecharModal()" aria-label="Fechar" class="text-neutral-400 hover:text-neutral-900 text-xl leading-none px-1">&times;</button>
      </div>
      <div id="cmpModalCorpo" class="p-5 overflow-y-auto"></div>
    </div>`;
  el.addEventListener('mousedown', e => { if (e.target === el) cmpFecharModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !el.classList.contains('hidden')) cmpFecharModal(); });
  document.body.appendChild(el);
  return el;
}
function cmpAbrirModal(titulo, html, largura = 'max-w-3xl') {
  const el = cmpModalEl();
  document.getElementById('cmpModalCaixa').className = `bg-white rounded-xl w-full ${largura} shadow-2xl border-t-4 border-red-600 max-h-[92vh] flex flex-col`;
  document.getElementById('cmpModalTitulo').textContent = titulo;
  document.getElementById('cmpModalCorpo').innerHTML = html;
  el.classList.remove('hidden');
}
function cmpFecharModal() {
  const el = document.getElementById('cmpModal');
  if (el) el.classList.add('hidden');
  cmpForm = null;
}

// Confirmação dentro da própria janela do módulo
function cmpConfirmar({ titulo, mensagem, rotulo, estilo = 'perigo', voltar = null, acao }) {
  window.__cmpAcaoConfirmada = acao;
  cmpAbrirModal(titulo, `
    <p class="text-sm text-neutral-700 mb-5">${mensagem}</p>
    <div class="flex justify-end gap-2">
      <button type="button" onclick="${voltar ? `cmpDetalhe('${voltar}')` : 'cmpFecharModal()'}" class="${CMP_BTN.neutro}">Cancelar</button>
      <button type="button" onclick="cmpExecutar(event, window.__cmpAcaoConfirmada, ${voltar ? `'${voltar}'` : 'null'})" class="${estilo === 'perigo' ? CMP_BTN.primario : CMP_BTN.escuro}">${rotulo}</button>
    </div>`, 'max-w-md');
}

// Executa uma gravação com o botão travado e atualiza a tela.
// voltarPara: id da compra para reabrir o detalhe (ou função que recebe o resultado e devolve o id)
async function cmpExecutar(evento, acao, voltarPara = null) {
  const btn = evento && evento.currentTarget;
  const texto = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Salvando...'; btn.classList.add('opacity-60', 'cursor-wait'); }
  try {
    const resultado = await acao();
    if (resultado === false) return;
    await recarregarDados();
    cmpRenderizar();
    const destino = typeof voltarPara === 'function' ? voltarPara(resultado) : voltarPara;
    if (destino && cmpCompra(destino)) cmpDetalhe(destino); else cmpFecharModal();
  } finally {
    if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = texto; btn.classList.remove('opacity-60', 'cursor-wait'); }
  }
}

async function cmpRpc(nome, parametros, sucesso) {
  const { data, error } = await clienteSupabase.rpc(nome, parametros);
  if (error) {
    const semFuncao = error.code === 'PGRST202' || /could not find the function/i.test(error.message || '');
    notificar(semFuncao ? 'O banco ainda não foi atualizado. Execute a migração 20261222_compras_fluxo_caixa.sql no SQL Editor do Supabase.' : mensagemErro(error), 'erro');
    return false;
  }
  if (sucesso) notificar(typeof sucesso === 'function' ? sucesso(data) : sucesso);
  return data == null ? true : data;
}

// ===== Detalhe da compra =====
function cmpDetalhe(compraId) {
  const c = cmpCompra(compraId);
  if (!c) { cmpFecharModal(); return; }
  const r = cmpResumo(c);
  const editar = cmpPodeEditar();
  const ps = cmpParcelasDa(c.id).slice().sort((a, b) => (a.status === 'cancelada') - (b.status === 'cancelada') || a.vencimento.localeCompare(b.vencimento));
  const info = (rotulo, valor) => `<div><p class="text-[10px] uppercase font-black text-neutral-500 tracking-wider">${rotulo}</p><p class="text-xs font-semibold text-neutral-900 break-words">${valor}</p></div>`;

  const linhas = ps.map(p => {
    const sit = cmpSituacaoParcela(p);
    let acoes = '';
    if (editar && p.status === 'prevista') {
      acoes = `<button type="button" onclick="cmpModalPagar('${p.id}', '${c.id}')" class="${CMP_BTN.miniPagar}">Pagar</button>
               <button type="button" onclick="cmpModalEditarParcela('${p.id}')" class="${CMP_BTN.mini}">Editar</button>`;
    } else if (editar && p.status === 'paga') {
      acoes = `<button type="button" onclick="cmpEstornar('${p.id}')" class="${CMP_BTN.mini}">Estornar</button>`;
    }
    return `
      <tr class="${p.status === 'cancelada' ? 'text-neutral-400' : ''}">
        <td class="p-2">${c.modalidade === 'recorrente' ? cmpRotuloMes(cmpMes(p.vencimento), true) : (p.status === 'cancelada' ? '—' : p.numero)}</td>
        <td class="p-2 whitespace-nowrap ${sit === 'vencida' ? 'text-red-700 font-bold' : ''}">${formatarData(p.vencimento)}</td>
        <td class="p-2 text-right whitespace-nowrap">${formatarMoeda(p.valor)}</td>
        <td class="p-2">${cmpSelo(sit)}</td>
        <td class="p-2 whitespace-nowrap">${p.pagoEm ? formatarData(p.pagoEm) : ''}</td>
        <td class="p-2 text-right whitespace-nowrap">${p.valorPago != null ? formatarMoeda(p.valorPago) : ''}</td>
        <td class="p-2"><div class="flex justify-end gap-1">${acoes}</div></td>
      </tr>`;
  }).join('');

  const pilar = cmpPilar(c.projetoId, c.pilarId);
  const livre = pilar ? arredondar(saldoDoPilar(pilar) - cmpAbertoDoPilar(pilar.id)) : 0;
  const temAberto = r.aberto > 0;
  const podeExcluir = cmpPodeEditar('excluir') && r.pagas === 0;
  const rodape = editar || podeExcluir ? `
    <div class="flex flex-wrap gap-2 pt-4 border-t border-neutral-200">
      ${editar ? `<button type="button" onclick="cmpAbrirFormulario('${c.id}')" class="${CMP_BTN.escuro}">Editar compra</button>` : ''}
      ${editar && c.modalidade === 'recorrente' && !c.encerradaEm ? `<button type="button" onclick="cmpModalProrrogar('${c.id}')" class="${CMP_BTN.neutro}">+ Gerar mais vencimentos</button>` : ''}
      ${editar && temAberto ? `<button type="button" onclick="cmpModalEncerrar('${c.id}')" class="${CMP_BTN.neutro}">${c.modalidade === 'recorrente' ? 'Encerrar recorrência' : 'Cancelar parcelas em aberto'}</button>` : ''}
      ${podeExcluir ? `<button type="button" onclick="cmpExcluir('${c.id}')" class="${CMP_BTN.perigo} ml-auto">Excluir compra</button>` : ''}
    </div>` : '';

  const avisoRecorrencia = c.modalidade === 'recorrente' && !c.encerradaEm && !c.recorrenciaFim && r.proxima && cmpParcelasDa(c.id).filter(p => p.status === 'prevista').length <= 2
    ? `<div class="mb-4 p-3 rounded border border-amber-300 bg-amber-50 text-xs text-amber-900 font-semibold">Faltam poucos vencimentos gerados para esta recorrência sem prazo. Use "+ Gerar mais vencimentos" para continuar o fluxo de caixa.</div>`
    : '';

  cmpAbrirModal(`${c.fornecedor} — ${c.descricao}`, `
    ${avisoRecorrencia}
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
      ${info('RC', c.rc ? `<span class="font-mono">${escaparHtml(c.rc)}</span>` : '—')}
      ${info('NU', c.nu ? `<span class="font-mono">${escaparHtml(c.nu)}</span>` : '—')}
      ${info('Data da compra', formatarData(c.dataCompra))}
      ${info('Situação', cmpSeloCompra(r.situacao))}
      ${info('Projeto', escaparHtml(cmpNomeProjeto(c.projetoId)))}
      ${info('Frente de Trabalho', escaparHtml(cmpNomePilar(c.projetoId, c.pilarId)))}
      ${info('Tipo de gasto', escaparHtml(cmpNomeTipo(c.tipoId)))}
      ${info('Forma de pagamento', escaparHtml(c.formaPgto))}
      ${info('Modalidade', escaparHtml(cmpRotuloModalidade(c, r)))}
      ${info('Total', formatarMoeda(r.total))}
      ${info('Pago', `<span class="text-emerald-700">${formatarMoeda(r.pago)}</span>`)}
      ${info('Em aberto', formatarMoeda(r.aberto))}
    </div>
    ${c.observacoes ? `<p class="text-xs text-neutral-600 bg-neutral-50 border border-neutral-200 rounded p-3 mb-4 whitespace-pre-line">${escaparHtml(c.observacoes)}</p>` : ''}
    ${pilar ? `<p class="text-[11px] mb-3 ${livre < 0 ? 'text-red-700 font-bold' : 'text-neutral-500'}">Frente de Trabalho "${escaparHtml(pilar.nome)}": ${livre < 0 ? `comprometida ${formatarMoeda(-livre)} acima do orçado` : `${formatarMoeda(livre)} livres depois de pagos e compras em aberto`}.</p>` : ''}
    <div class="overflow-x-auto mb-4">
      <table class="w-full text-left text-xs text-neutral-700">
        <thead class="bg-neutral-100 text-neutral-800 uppercase font-black">
          <tr><th class="p-2">${c.modalidade === 'recorrente' ? 'Mês' : 'Nº'}</th><th class="p-2">Vencimento</th><th class="p-2 text-right">Valor</th><th class="p-2">Situação</th><th class="p-2">Pago em</th><th class="p-2 text-right">Valor pago</th><th class="p-2"></th></tr>
        </thead>
        <tbody class="divide-y divide-neutral-200">${linhas}</tbody>
      </table>
    </div>
    ${rodape}`);
}

// ===== Pagamento, estorno e ajustes =====
function cmpModalPagar(parcelaId, voltar = null) {
  if (!cmpPodeEditar()) return;
  const p = cmpParcelas.find(x => x.id === parcelaId);
  const c = p && cmpCompra(p.compraId);
  if (!c) return;
  const pilar = cmpPilar(c.projetoId, c.pilarId);
  // Plano sem verba prévia (ex.: despesas operacionais): o pagamento não "estoura" o pilar
  const semVerba = typeof pjSemVerba === 'function' && pjSemVerba(c.projetoId) && !(pilar && pilar.orcado > 0);
  const saldo = semVerba ? Infinity : (pilar ? saldoDoPilar(pilar) : 0);
  cmpAbrirModal('Registrar pagamento', `
    <form data-parcela="${p.id}" onsubmit="cmpConfirmarPagamento(event, '${p.id}', ${voltar ? `'${voltar}'` : 'null'})" class="space-y-4">
      <div class="text-xs text-neutral-700 bg-neutral-50 border border-neutral-200 rounded p-3">
        <p class="font-bold text-neutral-900">${escaparHtml(c.fornecedor)} — ${escaparHtml(c.descricao)}</p>
        <p>${cmpCodigos(c)} · ${cmpRotuloParcela(p, c)} · vencimento ${formatarData(p.vencimento)} · ${formatarMoeda(p.valor)}</p>
        <p class="mt-1">Lançado em: ${escaparHtml(cmpNomeProjeto(c.projetoId))} / ${escaparHtml(cmpNomePilar(c.projetoId, c.pilarId))} — ${semVerba ? 'sem verba prévia (o gasto entra no realizado, sem estouro)' : `saldo da frente de trabalho ${formatarMoeda(saldo)}`}</p>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="${CMP_ROTULO}">Pago em *</label><input type="date" id="cmpPagoEm" required value="${cmpHoje()}" class="${CMP_CAMPO}"></div>
        <div><label class="${CMP_ROTULO}">Valor pago (R$) *</label><input type="number" step="0.01" min="0.01" id="cmpValorPago" required value="${p.valor.toFixed(2)}" oninput="cmpAvisoSaldoPagamento(${saldo})" class="${CMP_CAMPO} font-bold"></div>
      </div>
      <p id="cmpAvisoPagamento" class="text-[11px] text-neutral-500">Juros ou desconto? Informe o valor efetivamente pago.</p>
      <div id="cmpEstouro" class="hidden border border-red-200 bg-red-50/60 rounded p-3 space-y-2 text-xs">
        <label class="flex items-center gap-2 font-bold text-neutral-900"><input type="radio" name="cmpCobertura" value="deficit" checked onchange="cmpAlternarCobertura()"> Assumir o déficit (a frente de trabalho fica acima do orçado)</label>
        <label class="flex items-center gap-2 font-bold text-neutral-900"><input type="radio" name="cmpCobertura" value="realocar" onchange="cmpAlternarCobertura()"> Cobrir com verba de outra frente de trabalho</label>
        <div id="cmpBlocoDoador" class="hidden space-y-2 pl-6">
          <select id="cmpDoador" class="${CMP_CAMPO}"></select>
          <input type="text" id="cmpMotivoRealoc" maxlength="500" placeholder="Motivo da realocação" value="${cmpAttr(`Cobertura de pagamento: ${c.fornecedor} - ${c.descricao}`.slice(0, 500))}" class="${CMP_CAMPO}">
        </div>
      </div>
      <div class="flex justify-end gap-2 pt-2 border-t border-neutral-100">
        <button type="button" onclick="${voltar ? `cmpDetalhe('${voltar}')` : 'cmpFecharModal()'}" class="${CMP_BTN.neutro}">Cancelar</button>
        <button type="submit" class="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold">Confirmar pagamento</button>
      </div>
    </form>`, 'max-w-lg');
  cmpAvisoSaldoPagamento(saldo);
}
// Pilares com saldo (orçado − pago) para ceder verba; o rótulo mostra também o livre depois das compras em aberto
function cmpOpcoesDoadores(excetoPilarId, minimo) {
  const opcoes = [];
  projetos.forEach(p => p.pilares.forEach(pil => {
    if (pil.id === excetoPilarId) return;
    const saldo = saldoDoPilar(pil);
    if (saldo < minimo || saldo <= 0) return;
    const livre = arredondar(saldo - cmpAbertoDoPilar(pil.id));
    opcoes.push(`<option value="${cmpAttr(pil.id)}">${escaparHtml(p.nome)} / ${escaparHtml(pil.nome)} — saldo ${formatarMoeda(saldo)} (livre ${formatarMoeda(livre)})</option>`);
  }));
  return opcoes;
}

function cmpAvisoSaldoPagamento(saldo) {
  const valor = parseFloat(document.getElementById('cmpValorPago').value) || 0;
  const aviso = document.getElementById('cmpAvisoPagamento');
  const bloco = document.getElementById('cmpEstouro');
  const deficit = arredondar(valor - saldo);
  if (deficit > 0) {
    aviso.className = 'text-[11px] text-red-700 font-bold';
    aviso.textContent = `Este pagamento deixa a frente de trabalho ${formatarMoeda(deficit)} acima do orçado. Escolha como tratar:`;
    bloco.classList.remove('hidden');
    bloco.dataset.deficit = String(deficit);
    const p = cmpParcelas.find(x => x.id === bloco.closest('form').dataset.parcela);
    const c = p && cmpCompra(p.compraId);
    const opcoes = cmpOpcoesDoadores(c ? c.pilarId : '', deficit);
    const sel = document.getElementById('cmpDoador');
    const atual = sel.value;
    sel.innerHTML = opcoes.length ? opcoes.join('') : '<option value="">Nenhuma frente de trabalho com saldo suficiente</option>';
    if (atual) sel.value = atual;
  } else {
    aviso.className = 'text-[11px] text-neutral-500';
    aviso.textContent = 'Juros ou desconto? Informe o valor efetivamente pago.';
    bloco.classList.add('hidden');
    bloco.dataset.deficit = '0';
  }
  cmpAlternarCobertura();
}
function cmpAlternarCobertura() {
  const realocar = document.querySelector('input[name="cmpCobertura"]:checked').value === 'realocar';
  document.getElementById('cmpBlocoDoador').classList.toggle('hidden', !realocar);
}
async function cmpConfirmarPagamento(e, parcelaId, voltar) {
  e.preventDefault();
  const data = document.getElementById('cmpPagoEm').value;
  const valor = parseFloat(document.getElementById('cmpValorPago').value);
  const bloco = document.getElementById('cmpEstouro');
  const deficit = Number(bloco.dataset.deficit || 0);
  const parametros = { p_parcela_id: parcelaId, p_data: data, p_valor: valor };
  let sucesso = 'Pagamento registrado e lançado no orçamento.';
  if (deficit > 0 && document.querySelector('input[name="cmpCobertura"]:checked').value === 'realocar') {
    const doador = document.getElementById('cmpDoador').value;
    if (!doador) { notificar('Escolha uma frente de trabalho com saldo suficiente ou assuma o déficit.', 'erro'); return; }
    parametros.p_pilar_doador_id = doador;
    parametros.p_valor_realocado = deficit;
    parametros.p_justificativa = document.getElementById('cmpMotivoRealoc').value.trim() || 'Cobertura de pagamento de compra';
    sucesso = `Verba de ${formatarMoeda(deficit)} realocada e pagamento registrado.`;
  }
  await cmpExecutar({ currentTarget: e.submitter }, () => cmpRpc('pagar_parcela', parametros, sucesso), voltar);
}

// Realocação avulsa entre pilares (substitui a que existia na antiga guia "Lançar Gasto")
function cmpModalRealocar() {
  if (!usuarioPodeGerir('realocacao.inserir')) return;
  const destinos = [];
  projetos.forEach(p => p.pilares.forEach(pil => {
    const livre = arredondar(saldoDoPilar(pil) - cmpAbertoDoPilar(pil.id));
    destinos.push(`<option value="${cmpAttr(pil.id)}">${escaparHtml(p.nome)} / ${escaparHtml(pil.nome)} — livre ${formatarMoeda(livre)}</option>`);
  }));
  const origens = cmpOpcoesDoadores('', 0.01);
  if (destinos.length < 2 || !origens.length) {
    notificar('É preciso ter ao menos duas frentes de trabalho, e uma delas com saldo, para realocar verba.', 'erro');
    return;
  }
  cmpAbrirModal('Realocar verba entre frentes de trabalho', `
    <form onsubmit="cmpRealocar(event)" class="space-y-4">
      <p class="text-xs text-neutral-600">A verba sai do orçado da frente de trabalho de origem e entra na de destino. Fica registrada no histórico de realocações (guia Projetos).</p>
      <div><label class="${CMP_ROTULO}">De (origem) *</label><select id="cmpRealocOrigem" required class="${CMP_CAMPO}">${origens.join('')}</select></div>
      <div><label class="${CMP_ROTULO}">Para (destino) *</label><select id="cmpRealocDestino" required class="${CMP_CAMPO}">${destinos.join('')}</select></div>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div><label class="${CMP_ROTULO}">Valor (R$) *</label><input type="number" step="0.01" min="0.01" id="cmpRealocValor" required class="${CMP_CAMPO} font-bold"></div>
        <div class="md:col-span-2"><label class="${CMP_ROTULO}">Motivo *</label><input type="text" id="cmpRealocMotivo" required maxlength="500" placeholder="Por que a verba está mudando de frente de trabalho" class="${CMP_CAMPO}"></div>
      </div>
      <div class="flex justify-end gap-2 pt-2 border-t border-neutral-100">
        <button type="button" onclick="cmpFecharModal()" class="${CMP_BTN.neutro}">Cancelar</button>
        <button type="submit" class="${CMP_BTN.escuro}">Realocar</button>
      </div>
    </form>`, 'max-w-xl');
}
async function cmpRealocar(e) {
  e.preventDefault();
  const origem = document.getElementById('cmpRealocOrigem').value;
  const destino = document.getElementById('cmpRealocDestino').value;
  const valor = parseFloat(document.getElementById('cmpRealocValor').value);
  if (origem === destino) { notificar('Escolha frentes de trabalho diferentes para origem e destino.', 'erro'); return; }
  await cmpExecutar({ currentTarget: e.submitter }, () => cmpRpc('realocar_verba', {
    p_pilar_origem_id: origem,
    p_pilar_destino_id: destino,
    p_valor: valor,
    p_justificativa: document.getElementById('cmpRealocMotivo').value.trim()
  }, `${formatarMoeda(valor)} realocados.`));
}

function cmpEstornar(parcelaId) {
  const p = cmpParcelas.find(x => x.id === parcelaId);
  if (!p) return;
  cmpConfirmar({
    titulo: 'Estornar pagamento?',
    mensagem: `O pagamento de ${formatarMoeda(p.valorPago)} em ${formatarData(p.pagoEm)} será desfeito: a parcela volta a ficar em aberto e o lançamento sai do orçamento.`,
    rotulo: 'Estornar',
    voltar: p.compraId,
    acao: () => cmpRpc('estornar_parcela', { p_parcela_id: parcelaId }, 'Pagamento estornado.')
  });
}

function cmpModalEditarParcela(parcelaId) {
  const p = cmpParcelas.find(x => x.id === parcelaId);
  if (!p) return;
  cmpAbrirModal('Ajustar parcela', `
    <form onsubmit="cmpSalvarParcela(event, '${p.id}', '${p.compraId}')" class="space-y-4">
      <div class="grid grid-cols-2 gap-3">
        <div><label class="${CMP_ROTULO}">Vencimento *</label><input type="date" id="cmpParcVenc" required value="${p.vencimento}" class="${CMP_CAMPO}"></div>
        <div><label class="${CMP_ROTULO}">Valor (R$) *</label><input type="number" step="0.01" min="0.01" id="cmpParcValor" required value="${p.valor.toFixed(2)}" class="${CMP_CAMPO} font-bold"></div>
      </div>
      <div class="flex justify-end gap-2 pt-2 border-t border-neutral-100">
        <button type="button" onclick="cmpDetalhe('${p.compraId}')" class="${CMP_BTN.neutro}">Cancelar</button>
        <button type="submit" class="${CMP_BTN.primario}">Salvar</button>
      </div>
    </form>`, 'max-w-md');
}
async function cmpSalvarParcela(e, parcelaId, compraId) {
  e.preventDefault();
  await cmpExecutar({ currentTarget: e.submitter }, () => cmpRpc('editar_parcela', {
    p_parcela_id: parcelaId,
    p_vencimento: document.getElementById('cmpParcVenc').value,
    p_valor: parseFloat(document.getElementById('cmpParcValor').value)
  }, 'Parcela atualizada.'), compraId);
}

function cmpModalProrrogar(compraId) {
  const c = cmpCompra(compraId);
  if (!c) return;
  const opcoes = [3, 6, 12, 24].map(n => `<option value="${n}" ${n === 12 ? 'selected' : ''}>${n} vencimentos</option>`).join('');
  cmpAbrirModal('Gerar mais vencimentos', `
    <form onsubmit="cmpProrrogar(event, '${c.id}')" class="space-y-4">
      <p class="text-xs text-neutral-600">Os novos vencimentos continuam a recorrência ${cmpRotuloPeriodicidade(c.periodicidade).toLowerCase()} a partir do último, com o mesmo valor${c.recorrenciaFim ? ` e param em ${formatarData(c.recorrenciaFim)}` : ''}.</p>
      <select id="cmpQtdProrrogar" class="${CMP_CAMPO}">${opcoes}</select>
      <div class="flex justify-end gap-2 pt-2 border-t border-neutral-100">
        <button type="button" onclick="cmpDetalhe('${c.id}')" class="${CMP_BTN.neutro}">Cancelar</button>
        <button type="submit" class="${CMP_BTN.primario}">Gerar</button>
      </div>
    </form>`, 'max-w-md');
}
async function cmpProrrogar(e, compraId) {
  e.preventDefault();
  const qtd = Number(document.getElementById('cmpQtdProrrogar').value);
  await cmpExecutar({ currentTarget: e.submitter }, () => cmpRpc('prorrogar_recorrencia', { p_compra_id: compraId, p_quantidade: qtd },
    n => n ? `${n} vencimento(s) gerado(s).` : 'Nenhum vencimento novo (a recorrência chegou à data de término).'), compraId);
}

function cmpModalEncerrar(compraId) {
  const c = cmpCompra(compraId);
  if (!c) return;
  const recorrente = c.modalidade === 'recorrente';
  cmpAbrirModal(recorrente ? 'Encerrar recorrência' : 'Cancelar parcelas em aberto', `
    <form onsubmit="cmpEncerrar(event, '${c.id}')" class="space-y-4">
      <p class="text-xs text-neutral-600">Os vencimentos em aberto a partir da data abaixo serão cancelados e saem do fluxo de caixa. Os já pagos continuam registrados.</p>
      <div><label class="${CMP_ROTULO}">Cancelar vencimentos a partir de *</label><input type="date" id="cmpEncerrarEm" required value="${cmpHoje()}" class="${CMP_CAMPO}"></div>
      <div class="flex justify-end gap-2 pt-2 border-t border-neutral-100">
        <button type="button" onclick="cmpDetalhe('${c.id}')" class="${CMP_BTN.neutro}">Voltar</button>
        <button type="submit" class="${CMP_BTN.primario}">${recorrente ? 'Encerrar' : 'Cancelar parcelas'}</button>
      </div>
    </form>`, 'max-w-md');
}
async function cmpEncerrar(e, compraId) {
  e.preventDefault();
  const data = document.getElementById('cmpEncerrarEm').value;
  await cmpExecutar({ currentTarget: e.submitter }, () => cmpRpc('encerrar_compra', { p_compra_id: compraId, p_a_partir: data },
    n => `${n || 0} vencimento(s) cancelado(s).`), compraId);
}

function cmpExcluir(compraId) {
  if (!cmpPodeEditar('excluir')) return;
  const c = cmpCompra(compraId);
  if (!c) return;
  cmpConfirmar({
    titulo: 'Excluir compra?',
    mensagem: `"${escaparHtml(c.fornecedor)} — ${escaparHtml(c.descricao)}" e todos os vencimentos serão excluídos. Esta ação não pode ser desfeita.`,
    rotulo: 'Excluir compra',
    voltar: compraId,
    acao: () => cmpRpc('excluir_compra', { p_compra_id: compraId }, 'Compra excluída.')
  });
}

// ===== Formulário: nova compra / edição =====
// Formas de pagamento: cadastro em Admin & Configuração → Cadastros (admin.js)
function cmpOpcoesFormaPgto(atual) {
  const lista = cadNomes('forma_pagamento');
  if (atual && !lista.includes(atual)) lista.push(atual);
  return lista.map(v => `<option value="${cmpAttr(v)}" ${v === atual ? 'selected' : ''}>${escaparHtml(v)}</option>`).join('');
}

function cmpAbrirFormulario(compraId = null) {
  if (!cmpPodeEditar(compraId ? 'alterar' : 'inserir')) return;
  if (!projetos.length || !tiposGasto.length) {
    notificar('Cadastre ao menos um projeto com frente de trabalho e um tipo de gasto na página do projeto (guia Projetos) antes de lançar compras.', 'erro');
    return;
  }
  const c = compraId ? cmpCompra(compraId) : null;
  const r = c ? cmpResumo(c) : null;
  const hoje = cmpHoje();
  cmpForm = { compraId: c ? c.id : null, refazer: !c };

  // Projetos agrupados por plano (projetos, programas e centros de custo das despesas operacionais)
  const opcaoProjeto = p => `<option value="${cmpAttr(p.id)}" ${c && c.projetoId === p.id ? 'selected' : ''}>${escaparHtml(p.nome)}</option>`;
  const listaPlanos = typeof planos !== 'undefined' ? planos : [];
  const ordenar = l => [...l].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const opcoesProjeto = listaPlanos.length
    ? [...listaPlanos.map(pl => ({ rot: pl.tipo === 'operacional' ? `${pl.nome} (centros de custo)` : pl.nome, itens: projetos.filter(p => p.planoId === pl.id) })),
       { rot: 'Sem plano', itens: projetos.filter(p => !p.planoId || !listaPlanos.some(pl => pl.id === p.planoId)) }]
        .filter(g => g.itens.length)
        .map(g => `<optgroup label="${cmpAttr(g.rot)}">${ordenar(g.itens).map(opcaoProjeto).join('')}</optgroup>`).join('')
    : projetos.map(opcaoProjeto).join('');
  const opcoesTipo = tiposGasto.map(t => `<option value="${cmpAttr(t.id)}" ${c && c.tipoId === t.id ? 'selected' : ''}>${escaparHtml(t.nome)}</option>`).join('');
  const opcoesPeriod = CMP_PERIODICIDADES.map(p => `<option value="${p.valor}" ${(c ? c.periodicidade : 'mensal') === p.valor ? 'selected' : ''}>${p.rotulo}</option>`).join('');
  const modalidade = c ? c.modalidade : 'avista';
  const radio = (valor, rotulo, dica) => `
    <label class="flex-1 min-w-[9rem] border rounded-lg p-3 cursor-pointer has-[:checked]:border-red-600 has-[:checked]:bg-red-50">
      <span class="flex items-center gap-2 text-xs font-black text-neutral-900"><input type="radio" name="cmpModalidade" value="${valor}" ${modalidade === valor ? 'checked' : ''} onchange="cmpFormModalidade()"> ${rotulo}</span>
      <span class="block text-[11px] text-neutral-500 mt-1">${dica}</span>
    </label>`;

  // Primeira parcela em aberto da compra (base para refazer os vencimentos na edição)
  const proxima = r && r.proxima;
  const valorBase = c
    ? (c.modalidade === 'parcelada' ? r.aberto : (proxima ? proxima.valor : (r.ultima ? (r.ultima.valorPago || r.ultima.valor) : 0)))
    : '';
  const qtdBase = c ? Math.max(1, cmpParcelasDa(c.id).filter(p => p.status === 'prevista').length) : 2;

  cmpAbrirModal(c ? 'Editar compra' : 'Nova compra', `
    <form id="cmpFormCompra" onsubmit="cmpSalvarCompra(event)" class="space-y-4">
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div><label class="${CMP_ROTULO}">RC</label><input type="text" id="cmpRC" maxlength="60" value="${cmpAttr(c ? c.rc : '')}" placeholder="Requisição de compra" class="${CMP_CAMPO} font-mono"></div>
        <div><label class="${CMP_ROTULO}">NU</label><input type="text" id="cmpNU" maxlength="60" value="${cmpAttr(c ? c.nu : '')}" placeholder="Número NU" class="${CMP_CAMPO} font-mono"></div>
        <div><label class="${CMP_ROTULO}">Data da compra *</label><input type="date" id="cmpDataCompra" required value="${c ? c.dataCompra : hoje}" class="${CMP_CAMPO}"></div>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div><label class="${CMP_ROTULO}">Fornecedor *</label><input type="text" id="cmpFornecedor" required maxlength="150" value="${cmpAttr(c ? c.fornecedor : '')}" placeholder="Ex: Gráfica Alpha" class="${CMP_CAMPO}"></div>
        <div><label class="${CMP_ROTULO}">Forma de pagamento *</label><select id="cmpFormaPgto" required class="${CMP_CAMPO}">${cmpOpcoesFormaPgto(c ? c.formaPgto : '')}</select></div>
      </div>
      <div><label class="${CMP_ROTULO}">Descrição *</label><textarea id="cmpDescricao" rows="2" required maxlength="2000" placeholder="O que foi comprado e para quê" class="${CMP_CAMPO}">${escaparHtml(c ? c.descricao : '')}</textarea></div>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div><label class="${CMP_ROTULO}">Projeto ou centro de custo *</label><select id="cmpProjeto" required onchange="cmpFormPilares()" class="${CMP_CAMPO}"><option value="">Selecione...</option>${opcoesProjeto}</select></div>
        <div><label class="${CMP_ROTULO}">Frente de Trabalho *</label><select id="cmpPilar" required onchange="cmpFormAtualizarResumo()" class="${CMP_CAMPO}"></select></div>
        <div><label class="${CMP_ROTULO}">Tipo de gasto *</label><select id="cmpTipo" required class="${CMP_CAMPO}"><option value="">Selecione...</option>${opcoesTipo}</select></div>
      </div>

      <div class="border-t border-neutral-200 pt-4 space-y-3">
        <p class="${CMP_ROTULO}">Como será pago *</p>
        <div class="flex flex-wrap gap-2">
          ${radio('avista', 'À vista', 'Um único pagamento.')}
          ${radio('parcelada', 'Parcelada / a prazo', 'Valor total dividido em parcelas.')}
          ${radio('recorrente', 'Recorrente', 'Mensalidade, assinatura, contrato.')}
        </div>
        ${c ? `
          <label class="flex items-start gap-2 text-xs text-neutral-700 bg-neutral-50 border border-neutral-200 rounded p-3">
            <input type="checkbox" id="cmpRefazer" onchange="cmpFormRefazer(this.checked)" class="mt-0.5">
            <span><strong>Refazer os vencimentos em aberto</strong> (${qtdBase} hoje). As ${r.pagas} parcela(s) já paga(s) são mantidas. Sem marcar, só os dados acima são alterados.</span>
          </label>` : ''}
        <div id="cmpGerador" class="${c ? 'hidden' : ''} space-y-3">
          <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div><label id="cmpRotuloValor" class="${CMP_ROTULO}">Valor (R$) *</label><input type="number" step="0.01" min="0.01" id="cmpValor" value="${valorBase ? Number(valorBase).toFixed(2) : ''}" oninput="cmpFormGerar()" class="${CMP_CAMPO} font-bold"></div>
            <div data-cmp-so="parcelada"><label class="${CMP_ROTULO}">Nº de parcelas *</label><input type="number" min="1" max="240" step="1" id="cmpQtd" value="${qtdBase}" oninput="cmpFormGerar()" class="${CMP_CAMPO}"></div>
            <div><label id="cmpRotuloPrimeiro" class="${CMP_ROTULO}">Vencimento *</label><input type="date" id="cmpPrimeiro" value="${proxima ? proxima.vencimento : hoje}" onchange="cmpFormGerar()" class="${CMP_CAMPO}"></div>
            <div data-cmp-so="parcelada recorrente"><label class="${CMP_ROTULO}">Periodicidade</label><select id="cmpPeriodicidade" onchange="cmpFormGerar()" class="${CMP_CAMPO}">${opcoesPeriod}</select></div>
          </div>
          <div data-cmp-so="recorrente" class="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
            <div><label class="${CMP_ROTULO}">Último vencimento</label><input type="date" id="cmpFim" value="${c && c.recorrenciaFim ? c.recorrenciaFim : ''}" onchange="cmpFormGerar()" class="${CMP_CAMPO}"></div>
            <p class="text-[11px] text-neutral-500">Deixe em branco para recorrência <strong>sem prazo</strong>: são gerados os próximos 12 vencimentos, e você gera mais quando precisar.</p>
          </div>
          <div>
            <div class="flex justify-between items-end mb-1">
              <p class="${CMP_ROTULO.replace(' mb-1', '')} mb-0">Vencimentos</p>
              <p class="text-[11px] text-neutral-500">Ajuste datas e valores se precisar. Marque "paga" para registrar o que já foi pago.</p>
            </div>
            <div class="max-h-60 overflow-y-auto border border-neutral-200 rounded">
              <table class="w-full text-xs"><thead class="bg-neutral-100 text-neutral-700 uppercase font-black sticky top-0"><tr><th class="p-2 text-left w-12">Nº</th><th class="p-2 text-left">Vencimento</th><th class="p-2 text-left">Valor (R$)</th><th class="p-2 text-center w-16">Paga</th></tr></thead>
                <tbody id="cmpPrevia" class="divide-y divide-neutral-100"></tbody></table>
            </div>
          </div>
        </div>
        <div id="cmpResumoForm" class="text-[11px] font-semibold"></div>
      </div>

      <div><label class="${CMP_ROTULO}">Observações</label><textarea id="cmpObs" rows="2" maxlength="2000" class="${CMP_CAMPO}">${escaparHtml(c ? c.observacoes : '')}</textarea></div>

      <div class="flex justify-end gap-2 pt-3 border-t border-neutral-100">
        <button type="button" onclick="${c ? `cmpDetalhe('${c.id}')` : 'cmpFecharModal()'}" class="${CMP_BTN.neutro}">Cancelar</button>
        <button type="submit" class="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-black">${c ? 'Salvar alterações' : 'Gravar compra'}</button>
      </div>
    </form>`, 'max-w-4xl');

  cmpFormPilares(c ? c.pilarId : '');
  cmpFormModalidade();
}

function cmpFormModalidadeAtual() {
  const el = document.querySelector('input[name="cmpModalidade"]:checked');
  return el ? el.value : 'avista';
}
function cmpFormPilares(selecionado = null) {
  const projeto = projetos.find(p => p.id === document.getElementById('cmpProjeto').value);
  const sel = document.getElementById('cmpPilar');
  const atual = selecionado != null ? selecionado : sel.value;
  sel.innerHTML = '<option value="">Selecione...</option>' + (projeto ? projeto.pilares.map(p => `<option value="${cmpAttr(p.id)}" ${p.id === atual ? 'selected' : ''}>${escaparHtml(p.nome)}</option>`).join('') : '');
  cmpFormAtualizarResumo();
}
function cmpFormRefazer(marcado) {
  cmpForm.refazer = marcado;
  document.getElementById('cmpGerador').classList.toggle('hidden', !marcado);
  cmpFormGerar();
}
function cmpFormModalidade() {
  const m = cmpFormModalidadeAtual();
  document.querySelectorAll('#cmpFormCompra [data-cmp-so]').forEach(el => {
    el.classList.toggle('hidden', !el.dataset.cmpSo.split(' ').includes(m));
  });
  const edicao = cmpForm && cmpForm.compraId;
  document.getElementById('cmpRotuloValor').textContent = m === 'parcelada' ? (edicao ? 'Valor em aberto (R$) *' : 'Valor total (R$) *') : (m === 'recorrente' ? 'Valor por vencimento (R$) *' : 'Valor (R$) *');
  document.getElementById('cmpRotuloPrimeiro').textContent = m === 'avista' ? 'Vencimento *' : '1º vencimento *';
  // Mudar a modalidade numa edição exige refazer os vencimentos em aberto
  const refazer = document.getElementById('cmpRefazer');
  if (refazer && edicao) {
    const original = cmpCompra(cmpForm.compraId);
    if (original && original.modalidade !== m && !refazer.checked) { refazer.checked = true; cmpFormRefazer(true); return; }
  }
  cmpFormGerar();
}

// Gera a prévia dos vencimentos a partir dos campos do gerador
function cmpFormGerar() {
  const corpo = document.getElementById('cmpPrevia');
  if (!corpo) return;
  const m = cmpFormModalidadeAtual();
  const valor = arredondar(parseFloat(document.getElementById('cmpValor').value) || 0);
  const primeiro = document.getElementById('cmpPrimeiro').value;
  const passo = cmpMesesPeriodicidade(document.getElementById('cmpPeriodicidade').value);
  const itens = [];
  if (valor > 0 && primeiro) {
    const dia = Number(primeiro.slice(8, 10));
    if (m === 'avista') {
      itens.push({ vencimento: primeiro, valor });
    } else if (m === 'parcelada') {
      const qtd = Math.min(240, Math.max(1, parseInt(document.getElementById('cmpQtd').value, 10) || 1));
      const centavos = Math.round(valor * 100);
      const base = Math.floor(centavos / qtd);
      for (let i = 0; i < qtd; i++) {
        const v = i === qtd - 1 ? centavos - base * (qtd - 1) : base;
        itens.push({ vencimento: cmpSomarMeses(primeiro, i * passo, dia), valor: v / 100 });
      }
    } else {
      const fim = document.getElementById('cmpFim').value;
      const limite = fim ? 60 : 12;
      for (let i = 0; i < limite; i++) {
        const venc = cmpSomarMeses(primeiro, i * passo, dia);
        if (fim && venc > fim) break;
        itens.push({ vencimento: venc, valor });
      }
    }
  }
  const hoje = cmpHoje();
  corpo.innerHTML = itens.length ? itens.map((it, i) => `
    <tr>
      <td class="p-1.5 pl-2 text-neutral-500">${i + 1}</td>
      <td class="p-1.5"><input type="date" data-cmp-venc value="${it.vencimento}" required class="border border-neutral-300 rounded p-1 text-xs outline-none"></td>
      <td class="p-1.5"><input type="number" step="0.01" min="0.01" data-cmp-valor value="${it.valor.toFixed(2)}" oninput="cmpFormAtualizarResumo()" required class="w-32 border border-neutral-300 rounded p-1 text-xs outline-none font-bold"></td>
      <td class="p-1.5 text-center"><input type="checkbox" data-cmp-paga ${m === 'avista' && it.vencimento < hoje ? 'checked' : ''} onchange="cmpFormAtualizarResumo()" title="Já foi paga (na data do vencimento)"></td>
    </tr>`).join('')
    : '<tr><td colspan="4" class="p-3 text-center text-neutral-500">Informe valor e vencimento para gerar.</td></tr>';
  cmpFormAtualizarResumo();
}

function cmpFormLerParcelas() {
  return Array.from(document.querySelectorAll('#cmpPrevia tr')).map(tr => {
    const venc = tr.querySelector('[data-cmp-venc]');
    if (!venc) return null;
    const paga = tr.querySelector('[data-cmp-paga]').checked;
    return { vencimento: venc.value, valor: arredondar(parseFloat(tr.querySelector('[data-cmp-valor]').value) || 0), pago_em: paga ? venc.value : null };
  }).filter(Boolean);
}

function cmpFormAtualizarResumo() {
  const alvo = document.getElementById('cmpResumoForm');
  if (!alvo || !cmpForm) return;
  const pilar = cmpPilar(document.getElementById('cmpProjeto').value, document.getElementById('cmpPilar').value);
  const m = cmpFormModalidadeAtual();
  const partes = [];
  let novoAberto = null;

  if (cmpForm.refazer) {
    const ps = cmpFormLerParcelas();
    const total = arredondar(ps.reduce((s, p) => s + p.valor, 0));
    novoAberto = arredondar(ps.filter(p => !p.pago_em).reduce((s, p) => s + p.valor, 0));
    const valor = arredondar(parseFloat(document.getElementById('cmpValor').value) || 0);
    partes.push(`<span class="text-neutral-700">${ps.length} vencimento(s) · total ${formatarMoeda(total)}${ps.length - ps.filter(p => !p.pago_em).length ? ` · ${formatarMoeda(arredondar(total - novoAberto))} já pago` : ''}</span>`);
    if (m === 'parcelada' && valor > 0 && Math.abs(total - valor) >= 0.01) {
      partes.push(`<span class="text-amber-700">A soma das parcelas (${formatarMoeda(total)}) difere do valor informado (${formatarMoeda(valor)}).</span>`);
    }
  }
  if (pilar) {
    const original = cmpForm.compraId ? cmpCompra(cmpForm.compraId) : null;
    // Em aberto desta compra continua o mesmo quando os vencimentos não são refeitos
    const desta = novoAberto != null ? novoAberto : (original ? cmpResumo(original).aberto : 0);
    const livre = arredondar(saldoDoPilar(pilar) - cmpAbertoDoPilar(pilar.id, cmpForm.compraId) - desta);
    partes.push(livre < 0
      ? `<span class="text-red-700 font-bold">Com esta compra a frente de trabalho "${escaparHtml(pilar.nome)}" fica comprometida ${formatarMoeda(-livre)} acima do orçado.</span>`
      : `<span class="text-emerald-700">Depois desta compra a frente de trabalho "${escaparHtml(pilar.nome)}" ainda terá ${formatarMoeda(livre)} livres.</span>`);
  }
  alvo.innerHTML = partes.map(p => `<p>${p}</p>`).join('');
}

async function cmpSalvarCompra(e) {
  e.preventDefault();
  if (!cmpForm || !cmpPodeEditar(cmpForm.compraId ? 'alterar' : 'inserir')) return;
  const m = cmpFormModalidadeAtual();
  const dados = {
    rc: document.getElementById('cmpRC').value.trim(),
    nu: document.getElementById('cmpNU').value.trim(),
    fornecedor: document.getElementById('cmpFornecedor').value.trim(),
    descricao: document.getElementById('cmpDescricao').value.trim(),
    projeto_id: document.getElementById('cmpProjeto').value,
    pilar_id: document.getElementById('cmpPilar').value,
    tipo_gasto_id: document.getElementById('cmpTipo').value,
    forma_pagamento: document.getElementById('cmpFormaPgto').value,
    modalidade: m,
    periodicidade: m === 'avista' ? 'mensal' : document.getElementById('cmpPeriodicidade').value,
    data_compra: document.getElementById('cmpDataCompra').value,
    recorrencia_fim: m === 'recorrente' ? (document.getElementById('cmpFim').value || null) : null,
    observacoes: document.getElementById('cmpObs').value.trim()
  };
  let parcelas = null;
  if (cmpForm.refazer) {
    parcelas = cmpFormLerParcelas();
    if (!parcelas.length) { notificar('Informe valor e vencimento para gerar as parcelas.', 'erro'); return; }
    if (parcelas.some(p => !p.vencimento || !(p.valor > 0))) { notificar('Toda parcela precisa de data e valor maior que zero.', 'erro'); return; }
  }
  if (cmpForm.compraId && !cmpForm.refazer) {
    const original = cmpCompra(cmpForm.compraId);
    if (original && original.modalidade !== m) { notificar('Para mudar a modalidade, marque "Refazer os vencimentos em aberto".', 'erro'); return; }
  }
  // Recorrência: a data de término não pode ficar antes de vencimentos já gerados
  if (m === 'recorrente' && dados.recorrencia_fim && parcelas && parcelas.some(p => p.vencimento > dados.recorrencia_fim)) {
    notificar('Há vencimentos depois do "último vencimento" informado.', 'erro');
    return;
  }

  const compraId = cmpForm.compraId;
  await cmpExecutar({ currentTarget: e.submitter },
    () => cmpRpc('salvar_compra', { p_compra_id: compraId, p_dados: dados, p_parcelas: parcelas }, compraId ? 'Compra atualizada.' : 'Compra gravada.'),
    id => (typeof id === 'string' ? id : compraId));
}

// ===== Exportação =====
function cmpExportarCSV() {
  const num = v => (v == null ? '' : Number(v).toFixed(2).replace('.', ','));
  const cel = v => {
    const s = String(v == null ? '' : v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const cab = ['RC', 'NU', 'Fornecedor', 'Descrição', 'Projeto', 'Frente de Trabalho', 'Tipo de gasto', 'Forma de pagamento', 'Modalidade', 'Data da compra', 'Parcela', 'Vencimento', 'Valor previsto', 'Situação', 'Pago em', 'Valor pago'];
  const linhas = [cab.join(';')];
  cmpCompras.filter(cmpCompraNoFiltro).forEach(c => {
    cmpParcelasDa(c.id).forEach(p => {
      linhas.push([
        c.rc, c.nu, c.fornecedor, c.descricao, cmpNomeProjeto(c.projetoId), cmpNomePilar(c.projetoId, c.pilarId), cmpNomeTipo(c.tipoId),
        c.formaPgto, CMP_MODALIDADES[c.modalidade] || c.modalidade, formatarData(c.dataCompra),
        p.status === 'cancelada' ? '' : cmpRotuloParcela(p, c), formatarData(p.vencimento), num(p.valor),
        CMP_SITUACAO[cmpSituacaoParcela(p)].rotulo, p.pagoEm ? formatarData(p.pagoEm) : '', num(p.valorPago)
      ].map(cel).join(';'));
    });
  });
  if (linhas.length === 1) { notificar('Não há compras para exportar.', 'erro'); return; }
  const blob = new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `compras-${cmpHoje()}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}
