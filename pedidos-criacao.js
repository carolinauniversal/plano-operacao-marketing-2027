// ===== ABA "PEDIDOS DE ARTE E VÍDEO" (monitoramento das demandas de outras áreas) =====
// Lista os pedidos do formulário de criação com a situação da atividade ligada a cada um
// (função criacao_pedidos_painel: liberada para quem tem pedidos_criacao.ver, mesmo sem ver as atividades da equipe).
// O destino das atividades continua em Admin → Pedidos de criação; o escopo e a impressão vêm de criacao-formulario.js.
// Usa as globais de index.html: clienteSupabase, pode, podeAlgum, escaparHtml, notificar, mensagemErro, formatarData,
// dataLocalISO, fmtHoras, tarefas, abrirDetalheTarefa, recarregarDados, abrirDialogo.

let pcrPedidos = [];
let pcrErro = '';
const pcrFiltro = { fase: 'abertos', busca: '', periodo: '', departamento: '', tipo: '', marca: '', responsavel: '' };
let pcrDetalheId = null;

const PCR_SITUACOES = {
  sem: { rotulo: 'Sem atividade', cor: 'bg-amber-100 text-amber-900 border border-amber-300' },
  fila: { rotulo: 'Na fila', cor: 'bg-neutral-200 text-neutral-800' },
  producao: { rotulo: 'Em produção', cor: 'bg-red-600 text-white' },
  pausa: { rotulo: 'Pausado', cor: 'bg-neutral-700 text-white' },
  aprovacao: { rotulo: 'Em aprovação', cor: 'bg-amber-500 text-white' },
  entregue: { rotulo: 'Entregue', cor: 'bg-emerald-600 text-white' }
};
const PCR_STATUS = { 'A Fazer': 'fila', 'Em Produção': 'producao', 'Em Pausa': 'pausa', 'Aprovação': 'aprovacao', 'Concluído': 'entregue' };
const PCR_FASES = [
  { id: 'abertos', rotulo: 'Em aberto', teste: p => p._sit !== 'entregue' },
  { id: 'sem', rotulo: 'Sem atividade', teste: p => p._sit === 'sem' },
  { id: 'fila', rotulo: 'Na fila', teste: p => p._sit === 'fila' },
  { id: 'producao', rotulo: 'Em produção', teste: p => p._sit === 'producao' },
  { id: 'pausa', rotulo: 'Pausados', teste: p => p._sit === 'pausa' },
  { id: 'aprovacao', rotulo: 'Em aprovação', teste: p => p._sit === 'aprovacao' },
  { id: 'atrasados', rotulo: 'Atrasados', teste: p => p._atrasado },
  { id: 'entregue', rotulo: 'Entregues', teste: p => p._sit === 'entregue' },
  { id: 'todos', rotulo: 'Todos', teste: () => true }
];
const PCR_PERIODOS = [['', 'Todo o período'], ['30', 'Últimos 30 dias'], ['mes', 'Este mês'], ['ano', 'Este ano']];

// ---------- Carga ----------
async function pcrCarregar() {
  if (!pode('pedidos_criacao.ver')) { pcrPedidos = []; pcrAtualizarBadge(); return; }
  const { data, error } = await clienteSupabase.rpc('criacao_pedidos_painel', { p_limite: 2000 });
  // Banco ainda sem a função (migração pendente): a aplicação segue funcionando
  pcrErro = error ? mensagemErro(error) : '';
  if (error) console.warn('Pedidos de criação:', error.message);
  pcrPedidos = (error ? [] : (data || [])).map(pcrPreparar);
  pcrAtualizarBadge();
}

const pcrDias = (de, ate) => Math.round((Date.parse(`${ate}T12:00:00`) - Date.parse(`${de}T12:00:00`)) / 86400000);
function pcrPreparar(p) {
  const hoje = dataLocalISO();
  const sit = p.tarefa_id && p.tarefa_status ? (PCR_STATUS[p.tarefa_status] || 'fila') : 'sem';
  const ref = p.data_limite || p.data_uso;
  const entregueEm = sit === 'entregue' && p.concluido_em ? dataLocalISO(new Date(p.concluido_em)) : null;
  return {
    ...p, _sit: sit, _ref: ref,
    _atrasado: sit !== 'entregue' && !!ref && hoje > ref,
    _faltam: sit !== 'entregue' && ref ? pcrDias(hoje, ref) : null,
    _entregueEm: entregueEm,
    _noPrazo: entregueEm ? entregueEm <= ref : null,
    _diasEntrega: entregueEm ? Math.max(0, pcrDias(dataLocalISO(new Date(p.criado_em)), entregueEm)) : null
  };
}

function pcrAtualizarBadge() {
  const b = document.getElementById('badgePedidosCriacao');
  if (!b) return;
  // Pede atenção: pedido sem atividade ou atrasado
  const n = pcrPedidos.filter(p => p._sit === 'sem' || p._atrasado).length;
  b.textContent = n;
  b.classList.toggle('hidden', !n);
}

// ---------- Filtros ----------
function pcrNoPeriodo(p) {
  if (!pcrFiltro.periodo) return true;
  const d = new Date(p.criado_em), agora = new Date();
  if (pcrFiltro.periodo === '30') return agora - d <= 30 * 86400000;
  if (pcrFiltro.periodo === 'mes') return d.getFullYear() === agora.getFullYear() && d.getMonth() === agora.getMonth();
  if (pcrFiltro.periodo === 'ano') return d.getFullYear() === agora.getFullYear();
  return true;
}
function pcrBase() {
  return pcrPedidos.filter(p => pcrNoPeriodo(p)
    && (!pcrFiltro.departamento || p.solicitante_departamento === pcrFiltro.departamento)
    && (!pcrFiltro.tipo || p.tipo_solicitacao === pcrFiltro.tipo)
    && (!pcrFiltro.marca || p.marca === pcrFiltro.marca)
    && (!pcrFiltro.responsavel || (pcrFiltro.responsavel === '-' ? !p.responsavel_id : p.responsavel_id === pcrFiltro.responsavel)));
}
const pcrValores = k => [...new Set(pcrPedidos.map(p => p[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
const pcrSituacaoHtml = p => {
  const s = PCR_SITUACOES[p._sit];
  return `<span class="inline-block text-[10px] font-black px-1.5 py-0.5 rounded whitespace-nowrap ${s.cor}">${escaparHtml(s.rotulo).toUpperCase()}</span>`;
};
function pcrPrazoHtml(p) {
  if (p._sit === 'entregue') {
    return p._noPrazo === false
      ? `<span class="text-[10px] font-bold text-amber-700">Entregue com atraso (${formatarData(p._entregueEm)})</span>`
      : `<span class="text-[10px] font-bold text-emerald-700">Entregue em ${formatarData(p._entregueEm)}</span>`;
  }
  if (p._atrasado) return `<span class="text-[10px] font-black px-1 rounded bg-red-600 text-white">ATRASADO ${-p._faltam} DIA(S)</span>`;
  if (p._faltam !== null && p._faltam <= 5) return `<span class="text-[10px] font-black px-1 rounded bg-amber-100 text-amber-900">${p._faltam === 0 ? 'VENCE HOJE' : `VENCE EM ${p._faltam} DIA(S)`}</span>`;
  return '';
}

// ---------- Aba ----------
function pcrAbrir() {
  const sec = document.getElementById('gestor-secao-pedidos');
  if (!sec) return;
  const opt = (v, r, atual) => `<option value="${escaparHtml(v)}" ${v === atual ? 'selected' : ''}>${escaparHtml(r)}</option>`;
  const sel = (id, chave, rotulo, opcoes, todos) => `<div class="min-w-0">
      <label for="${id}" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">${rotulo}</label>
      <select id="${id}" onchange="pcrFiltro.${chave}=this.value; pcrRenderTudo()" class="w-full border border-neutral-300 rounded p-2 text-xs">
        ${opt('', todos, pcrFiltro[chave])}${opcoes.map(([v, r]) => opt(v, r, pcrFiltro[chave])).join('')}</select></div>`;
  const responsaveis = [...new Map(pcrPedidos.filter(p => p.responsavel_id).map(p => [p.responsavel_id, p.responsavel_nome || '—'])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  const configurar = podeAlgum('criacao_destinos.ver', 'criacao_destinos.alterar');

  sec.innerHTML = `
    <div class="glass-card p-5 rounded-xl border border-neutral-200">
      <div class="flex flex-wrap justify-between items-start gap-3">
        <div class="min-w-0">
          <h2 class="text-lg font-black text-neutral-900">🎨 Pedidos de Arte e Vídeo</h2>
          <p class="text-xs text-neutral-500 max-w-2xl">Demandas das outras áreas enviadas pelo formulário de criação. A situação acompanha a atividade gerada para cada pedido:
            quem está com ela, em que etapa está e se a entrega vai cumprir a data pedida.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" onclick="pcrCopiarLink()" class="px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-xs font-bold">🔗 Copiar link do formulário</button>
          <button type="button" onclick="pcrExportar()" class="px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-xs font-bold">⬇ Exportar planilha</button>
          ${configurar ? `<button type="button" onclick="pcrIrDestinos()" class="px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-xs font-bold">⚙ Destino das atividades</button>` : ''}
          <button type="button" onclick="cfAbrir()" class="px-3 py-1.5 rounded bg-red-600 hover:bg-red-700 text-white text-xs font-black">+ Novo pedido</button>
        </div>
      </div>
      ${pcrErro ? `<p class="mt-3 p-2.5 rounded-lg border border-amber-300 bg-amber-50 text-[11px] font-semibold text-amber-900">Não foi possível carregar os pedidos: ${escaparHtml(pcrErro)}</p>` : ''}
      <div class="mt-4 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 text-xs">
        ${sel('pcrFiltroPeriodo', 'periodo', 'Recebidos', PCR_PERIODOS.slice(1), PCR_PERIODOS[0][1])}
        ${sel('pcrFiltroDepto', 'departamento', 'Departamento', pcrValores('solicitante_departamento').map(v => [v, v]), 'Todos')}
        ${sel('pcrFiltroTipo', 'tipo', 'Tipo', pcrValores('tipo_solicitacao').map(v => [v, v]), 'Todos')}
        ${sel('pcrFiltroMarca', 'marca', 'Marca', pcrValores('marca').map(v => [v, v]), 'Todas')}
        ${sel('pcrFiltroResp', 'responsavel', 'Responsável', [...responsaveis, ['-', 'Sem responsável']], 'Todos')}
      </div>
    </div>
    <div id="pcr-indicadores"></div>
    <div id="pcr-quebras" class="grid grid-cols-1 lg:grid-cols-2 gap-4"></div>
    <div class="glass-card p-5 rounded-xl border border-neutral-200">
      <div class="flex flex-wrap justify-between items-end gap-3 mb-3">
        <div id="pcr-fases" class="flex flex-wrap gap-2 text-xs font-bold" role="tablist" aria-label="Situação dos pedidos"></div>
        <div class="w-full sm:w-auto"><label for="pcrBusca" class="sr-only">Buscar pedido</label>
          <input id="pcrBusca" type="search" value="${escaparHtml(pcrFiltro.busca)}" oninput="pcrFiltro.busca=this.value; pcrRenderLista()"
            placeholder="Buscar código, título, solicitante..." class="border border-neutral-300 rounded p-2 text-xs w-full sm:w-64"></div>
      </div>
      <div id="pcr-lista"></div>
    </div>`;
  pcrRenderTudo();
}
function pcrRenderTudo() { pcrRenderIndicadores(); pcrRenderLista(); }

function pcrAoAtualizarDados() {
  pcrAtualizarBadge();
  const modal = document.getElementById('pcrModal');
  if (modal && !modal.classList.contains('hidden') && pcrDetalheId) pcrRenderDetalheResumo();
  const sec = document.getElementById('gestor-secao-pedidos');
  if (!sec || sec.classList.contains('hidden')) return;
  const foco = document.activeElement;
  if (foco && sec.contains(foco) && /INPUT|SELECT|TEXTAREA/.test(foco.tagName)) { pcrRenderTudo(); return; }
  pcrAbrir();
}

// ---------- Indicadores ----------
function pcrRenderIndicadores() {
  const alvo = document.getElementById('pcr-indicadores');
  const quebras = document.getElementById('pcr-quebras');
  if (!alvo) return;
  const base = pcrBase();
  const abertos = base.filter(p => p._sit !== 'entregue');
  const sem = base.filter(p => p._sit === 'sem').length;
  const atrasados = base.filter(p => p._atrasado).length;
  const semana = abertos.filter(p => p._faltam !== null && p._faltam >= 0 && p._faltam <= 7).length;
  const entregues = base.filter(p => p._sit === 'entregue');
  const noPrazo = entregues.filter(p => p._noPrazo).length;
  const pct = entregues.length ? Math.round(noPrazo / entregues.length * 100) : null;
  const tempos = entregues.map(p => p._diasEntrega).filter(n => n !== null);
  const tempoMedio = tempos.length ? tempos.reduce((a, b) => a + b, 0) / tempos.length : null;
  const pausados = base.filter(p => p._sit === 'pausa').length;
  const horas = base.reduce((s, p) => s + Number(p.tempo_gasto || 0), 0);
  const formulario = base.filter(p => p.origem === 'formulario').length;
  const num = n => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

  const card = (rotulo, valor, sub, destaque = '', fase = '') => `
    <${fase ? `button type="button" onclick="pcrIrFase('${fase}')"` : 'div'} class="glass-card p-4 rounded-xl border text-left w-full ${destaque || 'border-neutral-200'} ${fase ? 'hover:ring-2 hover:ring-red-600/40 transition' : ''}">
      <p class="text-[10px] uppercase font-bold text-neutral-500">${rotulo}</p>
      <p class="text-xl font-black text-neutral-900 mt-1 tabular-nums">${valor}</p>
      <p class="text-[11px] text-neutral-500 mt-0.5">${sub}</p>
    </${fase ? 'button' : 'div'}>`;
  alvo.innerHTML = `<div class="grid grid-cols-2 md:grid-cols-4 gap-3">
    ${card('Pedidos recebidos', base.length, `${formulario} pelo formulário · ${base.length - formulario} interno(s)`, '', 'todos')}
    ${card('Em aberto', abertos.length, sem ? `<span class="text-red-700 font-bold">${sem} sem atividade</span>` : 'todos com atividade', sem ? 'border-red-300' : '', 'abertos')}
    ${card('Atrasados', atrasados, 'Passaram da data pedida sem entrega', atrasados ? 'border-red-300' : '', 'atrasados')}
    ${card('Vencem em 7 dias', semana, 'Em aberto, com data pedida nos próximos 7 dias', semana ? 'border-amber-300' : '')}
    ${card('Entregues', entregues.length, `No prazo: ${pct === null ? '—' : pct + '%'} (${noPrazo} de ${entregues.length})`, '', 'entregue')}
    ${card('Tempo médio de entrega', tempoMedio === null ? '—' : `${num(tempoMedio)} dias`, 'Do recebimento até a conclusão da atividade')}
    ${card('Pausados', pausados, 'Aguardando informação ou outro motivo de pausa', pausados ? 'border-amber-300' : '', 'pausa')}
    ${card('Horas de produção', fmtHoras(horas), 'Consumidas nas atividades dos pedidos')}
  </div>`;

  // Quebras: departamento, tipo, responsável e marca
  const agrupar = chave => {
    const m = new Map();
    base.forEach(p => {
      const k = chave(p) || '—';
      if (!m.has(k)) m.set(k, { nome: k, qtd: 0, abertos: 0, atrasados: 0, entregues: 0 });
      const g = m.get(k);
      g.qtd++;
      if (p._sit === 'entregue') g.entregues++; else g.abertos++;
      if (p._atrasado) g.atrasados++;
    });
    return [...m.values()].sort((a, b) => b.qtd - a.qtd || a.nome.localeCompare(b.nome, 'pt-BR')).slice(0, 8);
  };
  const quadro = (titulo, linhas) => {
    const max = Math.max(1, ...linhas.map(l => l.qtd));
    return `<div class="glass-card p-4 rounded-xl border border-neutral-200 min-w-0">
      <h3 class="text-xs font-black uppercase text-neutral-700 mb-2">${titulo}</h3>
      ${linhas.length ? `<table class="w-full text-[11px]">
        <thead><tr class="text-left text-[10px] uppercase text-neutral-500"><th class="py-1 font-bold">Nome</th><th class="py-1 font-bold text-right">Pedidos</th>
          <th class="py-1 font-bold text-right">Abertos</th><th class="py-1 font-bold text-right">Atrasados</th><th class="py-1 font-bold text-right">Entregues</th></tr></thead>
        <tbody>${linhas.map(l => `<tr class="border-t border-neutral-100">
          <td class="py-1.5 pr-2"><span class="font-semibold text-neutral-900">${escaparHtml(l.nome)}</span>
            <div class="h-1.5 mt-1 rounded bg-neutral-100 overflow-hidden flex" aria-hidden="true">
              <div class="h-full bg-emerald-500" style="width:${Math.round(l.entregues / max * 100)}%"></div>
              <div class="h-full bg-red-600" style="width:${Math.round((l.abertos - l.atrasados) / max * 100)}%"></div>
              <div class="h-full bg-amber-400" style="width:${Math.round(l.atrasados / max * 100)}%"></div></div></td>
          <td class="py-1.5 text-right tabular-nums font-bold">${l.qtd}</td>
          <td class="py-1.5 text-right tabular-nums">${l.abertos}</td>
          <td class="py-1.5 text-right tabular-nums ${l.atrasados ? 'text-red-700 font-bold' : 'text-neutral-500'}">${l.atrasados}</td>
          <td class="py-1.5 text-right tabular-nums text-neutral-600">${l.entregues}</td></tr>`).join('')}</tbody></table>`
        : '<p class="text-[11px] text-neutral-400">Sem pedidos no período.</p>'}
    </div>`;
  };
  quebras.innerHTML = quadro('Por departamento', agrupar(p => p.solicitante_departamento))
    + quadro('Por tipo de solicitação', agrupar(p => p.tipo_solicitacao))
    + quadro('Por responsável', agrupar(p => p.responsavel_nome || (p._sit === 'sem' ? 'Sem atividade' : 'Sem acesso')))
    + quadro('Por marca', agrupar(p => p.marca));
}

function pcrIrFase(fase) {
  pcrFiltro.fase = fase;
  pcrRenderLista();
  const l = document.getElementById('pcr-lista');
  if (l) l.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- Lista ----------
function pcrFiltrados() {
  const base = pcrBase();
  const fase = PCR_FASES.find(f => f.id === pcrFiltro.fase) || PCR_FASES[0];
  const termos = String(pcrFiltro.busca || '').toLocaleLowerCase('pt-BR').split(/\s+/).filter(Boolean);
  return base.filter(fase.teste).filter(p => {
    if (!termos.length) return true;
    const texto = [p.codigo, p.titulo, p.solicitante_nome, p.solicitante_departamento, p.solicitante_email, p.tipo_solicitacao, p.marca, p.responsavel_nome, p.pausa_motivo]
      .join(' ').toLocaleLowerCase('pt-BR');
    return termos.every(t => texto.includes(t));
  }).sort((a, b) => {
    // Em aberto: o que vence primeiro no topo; entregues: os mais recentes
    if (pcrFiltro.fase === 'entregue') return String(b._entregueEm).localeCompare(String(a._entregueEm));
    if (['todos'].includes(pcrFiltro.fase)) return String(b.criado_em).localeCompare(String(a.criado_em));
    return String(a._ref || '9999').localeCompare(String(b._ref || '9999')) || String(a.criado_em).localeCompare(String(b.criado_em));
  });
}

function pcrRenderLista() {
  const fases = document.getElementById('pcr-fases');
  const alvo = document.getElementById('pcr-lista');
  if (!alvo) return;
  const base = pcrBase();
  fases.innerHTML = PCR_FASES.map(f => {
    const n = base.filter(f.teste).length;
    const ativa = f.id === pcrFiltro.fase;
    const alerta = (f.id === 'sem' || f.id === 'atrasados') && n;
    return `<button type="button" role="tab" aria-selected="${ativa}" onclick="pcrFiltro.fase='${f.id}'; pcrRenderLista()"
      class="px-3 py-1.5 rounded border ${ativa ? 'bg-neutral-900 text-white border-neutral-900' : alerta ? 'border-red-300 text-red-700 hover:bg-red-50' : 'border-neutral-300 text-neutral-700 hover:bg-neutral-100'}">${f.rotulo} <span class="opacity-60">${n}</span></button>`;
  }).join('');
  const lista = pcrFiltrados();
  if (!lista.length) {
    alvo.innerHTML = `<p class="text-xs text-neutral-400 text-center py-8">${pcrPedidos.length ? 'Nenhum pedido neste filtro.' : 'Nenhum pedido ainda. Os pedidos enviados pelo formulário aparecerão aqui.'}</p>`;
    return;
  }
  alvo.innerHTML = `<div class="overflow-x-auto custom-scrollbar"><table class="w-full text-xs">
    <thead><tr class="text-left text-[10px] uppercase text-neutral-500 border-b border-neutral-200">
      <th class="p-2">Código</th><th class="p-2">Pedido</th><th class="p-2">Solicitante</th><th class="p-2">Data pedida</th>
      <th class="p-2">Responsável</th><th class="p-2">Situação</th></tr></thead>
    <tbody>${lista.map(p => `<tr class="border-b border-neutral-100 hover:bg-neutral-50 align-top">
      <td class="p-2 whitespace-nowrap"><span class="font-mono font-bold">${escaparHtml(p.codigo)}</span>
        <br><span class="text-[10px] text-neutral-500">${escaparHtml(new Date(p.criado_em).toLocaleDateString('pt-BR'))}</span>
        ${p.origem === 'interno' ? '<br><span class="text-[9px] font-black px-1 rounded bg-neutral-100 text-neutral-600 border border-neutral-200">INTERNO</span>' : ''}</td>
      <td class="p-2 min-w-[14rem]">
        <button type="button" onclick="pcrAbrirDetalhe('${p.id}')" class="text-left font-bold text-neutral-900 hover:text-red-600 hover:underline">${escaparHtml(p.titulo)}</button>
        <p class="text-[11px] text-neutral-500">${escaparHtml(p.tipo_solicitacao)} · ${escaparHtml(p.marca)}</p>
        ${p.subs_total ? `<span class="text-[9px] font-black px-1 rounded bg-violet-50 text-violet-700 border border-violet-200">${p.subs_concluidas}/${p.subs_total} SUBATIVIDADES</span>` : ''}</td>
      <td class="p-2 min-w-[9rem]">${escaparHtml(p.solicitante_nome)}<br><span class="text-[10px] text-neutral-500">${escaparHtml(p.solicitante_departamento)}</span></td>
      <td class="p-2 whitespace-nowrap">${formatarData(p._ref)}${p.data_limite && p.data_limite !== p.data_uso ? `<br><span class="text-[10px] text-neutral-500">uso em ${formatarData(p.data_uso)}</span>` : ''}
        <div class="mt-0.5">${pcrPrazoHtml(p)}</div></td>
      <td class="p-2 min-w-[8rem]">${p.responsavel_nome ? escaparHtml(p.responsavel_nome) : `<span class="text-neutral-400">${p._sit === 'sem' ? '—' : 'Sem acesso'}</span>`}</td>
      <td class="p-2">${pcrSituacaoHtml(p)}${p._sit === 'pausa' && p.pausa_motivo ? `<p class="text-[10px] text-neutral-600 mt-0.5 max-w-[12rem]">${escaparHtml(p.pausa_motivo)}</p>` : ''}</td>
    </tr>`).join('')}</tbody></table></div>
    <p class="text-[10px] text-neutral-500 mt-2">${lista.length} pedido(s). A data pedida é a data limite do arquivo aprovado ou, sem ela, a data de uso.</p>`;
}

// ---------- Detalhe ----------
function pcrGarantirModal() {
  if (document.getElementById('pcrModal')) return;
  document.body.insertAdjacentHTML('beforeend', `
  <div id="pcrModal" class="fixed inset-0 bg-black bg-opacity-70 backdrop-blur-sm hidden z-[53] flex items-start sm:items-center justify-center p-2 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="pcrTitulo">
    <div class="bg-white rounded-xl w-full max-w-4xl shadow-2xl border-t-4 border-red-600 max-h-[96vh] flex flex-col">
      <div class="shrink-0 px-5 pt-4 pb-3 border-b border-neutral-200 flex justify-between items-start gap-3">
        <div class="min-w-0">
          <p id="pcrCodigo" class="text-[10px] font-black uppercase tracking-widest text-neutral-500"></p>
          <h2 id="pcrTitulo" class="text-base font-black text-neutral-900 leading-tight [overflow-wrap:anywhere]"></h2>
        </div>
        <button type="button" onclick="pcrFecharDetalhe()" aria-label="Fechar" class="text-neutral-400 hover:text-black text-xl leading-none px-1">×</button>
      </div>
      <div class="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 space-y-4">
        <div id="pcrResumo"></div>
        <div id="pcrEscopo"><p class="text-xs text-neutral-500">Carregando o escopo...</p></div>
      </div>
    </div>
  </div>`);
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape') return;
    const dialogo = document.getElementById('modalDialogo');
    if (dialogo && !dialogo.classList.contains('hidden')) return;
    const esc = document.getElementById('cfEscopoModal');
    if (esc && !esc.classList.contains('hidden')) return;
    const m = document.getElementById('pcrModal');
    if (m && !m.classList.contains('hidden')) pcrFecharDetalhe();
  });
}

let pcrEscopoAtual = null;
async function pcrAbrirDetalhe(id) {
  const p = pcrPedidos.find(x => x.id === id);
  if (!p) return;
  pcrDetalheId = id;
  pcrEscopoAtual = null;
  pcrGarantirModal();
  document.getElementById('pcrEscopo').innerHTML = '<p class="text-xs text-neutral-500">Carregando o escopo...</p>';
  pcrRenderDetalheResumo();
  document.getElementById('pcrModal').classList.remove('hidden');
  const { data, error } = await clienteSupabase.from('pedidos_criacao').select('*').eq('id', id).maybeSingle();
  if (pcrDetalheId !== id) return;
  if (error || !data) {
    document.getElementById('pcrEscopo').innerHTML = `<p class="text-xs text-red-700">Não foi possível carregar o escopo${error ? `: ${escaparHtml(mensagemErro(error))}` : '.'}</p>`;
    return;
  }
  pcrEscopoAtual = data;
  document.getElementById('pcrEscopo').innerHTML = `<h3 class="text-xs font-black uppercase tracking-wider text-neutral-700 mb-2">Escopo do pedido</h3>${cfHtmlEscopo(data)}`;
  pcrRenderDetalheResumo();
}

function pcrFecharDetalhe() {
  pcrDetalheId = null;
  const m = document.getElementById('pcrModal');
  if (m) m.classList.add('hidden');
}

function pcrRenderDetalheResumo() {
  const p = pcrPedidos.find(x => x.id === pcrDetalheId);
  if (!p) { pcrFecharDetalhe(); return; }
  document.getElementById('pcrCodigo').textContent = `Pedido ${p.codigo} · recebido em ${new Date(p.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}${p.origem === 'interno' ? ' · interno' : ''}`;
  document.getElementById('pcrTitulo').textContent = p.titulo;
  const item = (rotulo, valor) => `<div class="min-w-0"><dt class="text-[10px] font-bold uppercase text-neutral-500">${rotulo}</dt><dd class="text-xs font-semibold text-neutral-900 [overflow-wrap:anywhere]">${valor || '—'}</dd></div>`;
  const temAcesso = p.tarefa_id && (typeof tarefas !== 'undefined') && tarefas.some(t => t.id === p.tarefa_id);
  const assunto = encodeURIComponent(`Pedido ${p.codigo} · ${p.titulo}`);
  const atividade = p._sit === 'sem'
    ? `<div class="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
        <p class="font-bold">Este pedido ainda não tem atividade.</p>
        <p class="mt-0.5">Acontece quando não havia destino definido no envio. ${pode('pedidos_criacao.alterar') ? 'Gere a atividade para o destino atual:' : 'Peça a quem gerencia os pedidos para gerar a atividade.'}</p>
        ${pode('pedidos_criacao.alterar') ? `<button type="button" onclick="pcrGerarAtividade('${p.id}', event)" class="mt-2 px-3 py-1.5 rounded bg-red-600 hover:bg-red-700 text-white text-xs font-black">Gerar atividade</button>` : ''}
      </div>`
    : `<div class="rounded-lg border border-neutral-200 p-3">
        <div class="flex flex-wrap justify-between items-center gap-2 mb-2">
          <h3 class="text-xs font-black uppercase tracking-wider text-neutral-700">Atividade</h3>
          <div class="flex flex-wrap items-center gap-2">${pcrSituacaoHtml(p)} ${pcrPrazoHtml(p)}</div>
        </div>
        <dl class="grid grid-cols-2 md:grid-cols-4 gap-3">
          ${item('Responsável', escaparHtml(p.responsavel_nome || 'Sem acesso'))}
          ${item('Prazo da atividade', p.tarefa_prazo ? formatarData(p.tarefa_prazo) : '')}
          ${item('Início', p.iniciado_em ? escaparHtml(new Date(p.iniciado_em).toLocaleDateString('pt-BR')) : 'Não iniciada')}
          ${item('Horas', p.tempo_gasto !== null && p.tempo_gasto !== undefined ? `${fmtHoras(Number(p.tempo_gasto))}${p.tempo_estimado ? ` de ${fmtHoras(Number(p.tempo_estimado))}` : ''}` : '')}
          ${p.subs_total ? item('Subatividades', `${p.subs_concluidas} de ${p.subs_total} concluídas`) : ''}
          ${p._entregueEm ? item('Entregue em', `${formatarData(p._entregueEm)} · ${p._diasEntrega} dia(s) após o pedido`) : ''}
        </dl>
        ${p._sit === 'pausa' && (p.pausa_motivo || p.pausa_texto) ? `<p class="mt-2 p-2 rounded bg-neutral-50 border border-neutral-200 text-[11px] text-neutral-700"><strong>Pausada:</strong> ${escaparHtml(p.pausa_motivo || '')}${p.pausa_texto ? ` — ${escaparHtml(p.pausa_texto)}` : ''}</p>` : ''}
        ${temAcesso ? `<button type="button" onclick="pcrAbrirAtividade('${p.tarefa_id}')" class="mt-2 px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-xs font-bold">Abrir a atividade →</button>` : ''}
      </div>`;
  document.getElementById('pcrResumo').innerHTML = `
    <div class="flex flex-wrap gap-2 mb-3">
      ${pcrEscopoAtual ? `<button type="button" onclick="cfImprimir(pcrEscopoAtual)" class="px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-xs font-bold">🖨 Imprimir ou PDF</button>` : ''}
      ${p.solicitante_email ? `<a href="mailto:${escaparHtml(p.solicitante_email)}?subject=${assunto}" class="px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-xs font-bold">✉ Escrever ao solicitante</a>` : ''}
    </div>
    <dl class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
      ${item('Solicitante', escaparHtml(p.solicitante_nome))}
      ${item('Departamento', escaparHtml(p.solicitante_departamento))}
      ${item('E-mail', p.solicitante_email ? `<a href="mailto:${escaparHtml(p.solicitante_email)}?subject=${assunto}" class="text-red-700 underline">${escaparHtml(p.solicitante_email)}</a>` : '')}
      ${item('Tipo', `${escaparHtml(p.tipo_solicitacao)} · ${escaparHtml(p.tipo_trabalho)}`)}
      ${item('Marca', escaparHtml(p.marca))}
      ${item('Data de uso', formatarData(p.data_uso))}
      ${item('Arquivo aprovado até', p.data_limite ? formatarData(p.data_limite) : 'Mesma data de uso')}
      ${item('Origem', p.origem === 'interno' ? 'Pedido interno' : 'Formulário público')}
    </dl>
    ${atividade}`;
}

function pcrAbrirAtividade(tarefaId) {
  pcrFecharDetalhe();
  abrirDetalheTarefa(tarefaId);
}

async function pcrGerarAtividade(id, e) {
  const executar = async () => {
    const { error } = await clienteSupabase.rpc('criacao_gerar_atividade', { p_pedido: id });
    if (error) { notificar(`Não foi possível gerar a atividade: ${mensagemErro(error)}`, 'erro'); return; }
    notificar('Atividade gerada com o escopo anexado.');
    await recarregarDados();
    pcrAoAtualizarDados();
  };
  if (e && typeof comBotaoOcupado === 'function') await comBotaoOcupado(e, executar); else await executar();
}

// ---------- Atalhos ----------
async function pcrCopiarLink() {
  const url = `${location.origin}${location.pathname}#solicitar-criacao`;
  try {
    await navigator.clipboard.writeText(url);
    notificar('Link do formulário copiado. Qualquer departamento pode pedir, sem login.');
  } catch (e) {
    await abrirDialogo({ titulo: 'Link do formulário', mensagem: url, botoes: [{ rotulo: 'Fechar', valor: null }] });
  }
}

function pcrIrDestinos() {
  if (typeof admIrPara === 'function') { navegarGestor('admin'); admTrocarSub('criacao'); }
}

// Planilha (CSV para Excel) com a lista filtrada
function pcrExportar() {
  const lista = pcrFiltrados();
  if (!lista.length) { notificar('Nenhum pedido no filtro para exportar.', 'erro'); return; }
  const col = [['Código', p => p.codigo], ['Recebido em', p => new Date(p.criado_em).toLocaleDateString('pt-BR')], ['Origem', p => p.origem === 'interno' ? 'Interno' : 'Formulário'],
    ['Título', p => p.titulo], ['Tipo', p => p.tipo_solicitacao], ['Trabalho', p => p.tipo_trabalho], ['Marca', p => p.marca],
    ['Solicitante', p => p.solicitante_nome], ['Departamento', p => p.solicitante_departamento], ['E-mail', p => p.solicitante_email || ''],
    ['Data de uso', p => formatarData(p.data_uso)], ['Arquivo aprovado até', p => p.data_limite ? formatarData(p.data_limite) : ''],
    ['Situação', p => PCR_SITUACOES[p._sit].rotulo], ['Atrasado', p => p._atrasado ? 'Sim' : ''], ['Responsável', p => p.responsavel_nome || ''],
    ['Entregue em', p => p._entregueEm ? formatarData(p._entregueEm) : ''], ['Entregue no prazo', p => p._noPrazo === null ? '' : (p._noPrazo ? 'Sim' : 'Não')],
    ['Horas', p => p.tempo_gasto !== null && p.tempo_gasto !== undefined ? String(Number(p.tempo_gasto)).replace('.', ',') : ''], ['Motivo da pausa', p => p.pausa_motivo || '']];
  const cel = v => `"${String(v === null || v === undefined ? '' : v).replace(/"/g, '""')}"`;
  const csv = '﻿' + [col.map(c => cel(c[0])).join(';'), ...lista.map(p => col.map(c => cel(c[1](p))).join(';'))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `pedidos-arte-video-${dataLocalISO()}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
