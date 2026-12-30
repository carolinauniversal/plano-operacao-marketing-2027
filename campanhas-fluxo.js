// ===== CAMPANHAS DE TRADE: WORKFLOW DE MONTAGEM E APROVAÇÃO =====
// Solicitação → montagem pela analista de Trade (mecânicas, fluxo, investimentos e cronograma) → validação financeira
// → aprovação comercial (head, gerente ou diretoria comercial) → a analista cria as atividades pelo cronograma → execução
// → aferição → encerramento. Cada aprovação tem um link próprio (sem login) que a analista copia e cola no e-mail;
// as decisões e os comentários dos aprovadores voltam para o fluxo da campanha.
// Usa as globais de index.html, admin.js e campanhas.js. As regras ficam no banco (funções campanha_*).

let cpAprovacoes = [];
let cpComentarios = [];

const CP_ETAPA_ROTULO = { financeiro: 'Validação financeira', comercial: 'Aprovação comercial' };
const CP_ETAPA_QUEM = { financeiro: 'Departamento financeiro', comercial: 'Head, gerente ou diretoria comercial' };
const CP_DECISAO_ROTULO = { pendente: 'Aguardando decisão', aprovado: 'Aprovado', ajustes: 'Ajustes pedidos', reprovado: 'Reprovado', cancelado: 'Link sem efeito' };
const CP_DECISAO_COR = {
  pendente: 'bg-sky-100 text-sky-800', aprovado: 'bg-emerald-100 text-emerald-800', ajustes: 'bg-amber-100 text-amber-900',
  reprovado: 'bg-red-100 text-red-800', cancelado: 'bg-neutral-100 text-neutral-500'
};
const CP_CATEGORIAS_INV = ['Incentivo', 'Bonificação', 'Premiação', 'Brindes', 'Materiais de PDV', 'Uniformes', 'Serviços e fornecedores',
  'Logística e viagens', 'Mídia e comunicação', 'Eventos', 'Outros'];

async function cpCarregarFluxo() {
  if (!pode('campanhas.ver')) { cpAprovacoes = []; cpComentarios = []; return; }
  const [a, m] = await Promise.all([
    clienteSupabase.from('campanha_aprovacoes')
      .select('id, campanha_id, etapa, rodada, status, aprovador_nome, aprovador_cargo, comentario, decidido_em, registrado_por, investimento, link_copiado_em, criado_em, criado_por')
      .order('criado_em'),
    clienteSupabase.from('campanha_comentarios').select('*').order('criado_em')
  ]);
  cpAprovacoes = a.error ? [] : (a.data || []);
  cpComentarios = m.error ? [] : (m.data || []);
}

const cpAprovacoesDe = id => cpAprovacoes.filter(a => a.campanha_id === id);
const cpComentariosDe = id => cpComentarios.filter(m => m.campanha_id === id);
const cpPendente = id => cpAprovacoes.find(a => a.campanha_id === id && a.status === 'pendente') || null;
const cpPodeMontar = () => pode('campanhas.enviar_aprovacao');
const cpPlanoDe = c => (c && c.plano && typeof c.plano === 'object') ? c.plano : null;
const cpUrlAprovacao = token => `${location.origin}${location.pathname}#aprovar/${token}`;
const cpTexto = t => `<span class="whitespace-pre-line">${escaparHtml(t || '')}</span>`;
function cpLinkificar(texto) {
  return String(texto || '').split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => /^https?:\/\/\S+$/i.test(l)
    ? `<a href="${escaparHtml(l)}" target="_blank" rel="noopener noreferrer" class="text-red-700 underline break-all">${escaparHtml(l)}</a>`
    : escaparHtml(l)).join('<br>');
}

// ---------------------------------------------------------------------------
// Fluxograma da campanha (detalhe interno e página do aprovador)
// ---------------------------------------------------------------------------
// ctx: { publico, ativ (atividades), etapaDoLink }
function cpHtmlFluxo(c, aprovs, ctx = {}) {
  const st = c.status;
  const rodada = Number(c.rodada || 0);
  const daRodada = etapa => aprovs.filter(a => a.etapa === etapa && Number(a.rodada) === rodada).slice(-1)[0] || null;
  const fin = daRodada('financeiro'), com = daRodada('comercial');
  const ativ = ctx.ativ || [];
  const concl = ativ.filter(t => t.status === 'Concluído').length;
  const plano = cpPlanoDe(c);
  const ordem = { 'Recebida': 1, 'Em análise': 1, 'Readequação': 1, 'Validação financeira': 2, 'Aprovação comercial': 3,
    'Aprovada': 4, 'Em execução': 4, 'Em aferição': 5, 'Encerrada': 7 };
  let atual = ordem[st] ?? -1;
  // Reprovada ou cancelada: para onde parou
  let parou = -1;
  if (st === 'Reprovada') parou = com && com.status === 'reprovado' ? 3 : fin && fin.status === 'reprovado' ? 2 : 1;
  if (st === 'Cancelada') parou = c.execucao_concluida_em ? 5 : (c.valor_aprovado !== null && c.valor_aprovado !== undefined) ? 4 : com ? 3 : fin ? 2 : 1;
  const estado = i => {
    if (parou >= 0) return i < parou ? 'feito' : i === parou ? (st === 'Reprovada' ? 'reprovado' : 'cancelado') : 'inativo';
    if (st === 'Encerrada') return 'feito';
    if (i < atual) return 'feito';
    if (i === atual) return st === 'Readequação' && i === 1 ? 'ajustes' : 'atual';
    return 'pendente';
  };
  const decisao = a => a && a.status !== 'pendente' && a.status !== 'cancelado'
    ? `${CP_DECISAO_ROTULO[a.status]} por <strong>${escaparHtml(a.aprovador_nome || '—')}</strong>${a.decidido_em ? ` · ${fmtDataHora(a.decidido_em)}` : ''}` : '';
  const ajustesDe = a => a && a.status === 'ajustes';
  const nos = [
    { t: 'Solicitação', q: c.origem === 'formulario' ? escaparHtml(c.solicitante_nome || 'Comercial') : 'Criada pelo Marketing', d: fmtDataHora(c.criado_em) },
    { t: 'Montagem da campanha', q: `Analista de Trade${(() => { let n = c.responsavel_id && typeof nomeUsuario === 'function' ? nomeUsuario(c.responsavel_id) : ''; if (!n || n === 'N/A') n = c.responsavel || ''; return n ? ` · ${escaparHtml(n)}` : ''; })()}`,
      d: plano ? `${(plano.mecanicas || []).length} mecânica(s) · ${formatarMoeda(Number(plano.total || 0))} · ${(plano.cronograma || []).length} etapa(s) no cronograma`
        : 'Mecânicas, fluxo, investimentos e cronograma' },
    { t: 'Validação financeira', q: CP_ETAPA_QUEM.financeiro, d: decisao(fin) || (st === 'Validação financeira' ? 'Aguardando a decisão pelo link' : 'Políticas orçamentárias'),
      etapa: 'financeiro', ap: fin, volta: ajustesDe(fin) },
    { t: 'Aprovação comercial', q: CP_ETAPA_QUEM.comercial, d: decisao(com) || (st === 'Aprovação comercial' ? 'Aguardando a decisão pelo link' : 'Ação, mecânicas e detalhes'),
      etapa: 'comercial', ap: com, volta: ajustesDe(com) },
    { t: 'Execução', q: 'Analista de Trade cria as atividades pelo cronograma',
      d: ativ.length ? `${concl} de ${ativ.length} atividade(s) concluída(s)` : (st === 'Aprovada' ? 'Aguardando as atividades' : 'Atividades no Kanban') },
    { t: 'Aferição de resultados', q: 'Acompanhamento dos indicadores', d: c.afericao_ate ? `até ${formatarData(c.afericao_ate)}` : '' },
    { t: 'Encerramento', q: 'Resultados registrados', d: c.encerrada_em ? fmtDataHora(c.encerrada_em) : '' }
  ];
  const ESTILO = {
    feito: 'border-emerald-300 bg-emerald-50', atual: 'border-red-500 bg-white ring-2 ring-red-200', ajustes: 'border-amber-400 bg-amber-50 ring-2 ring-amber-200',
    pendente: 'border-neutral-200 bg-white', inativo: 'border-neutral-200 bg-neutral-50 opacity-60', reprovado: 'border-red-400 bg-red-50', cancelado: 'border-neutral-300 bg-neutral-100'
  };
  const SELO = {
    feito: ['✓ Concluída', 'bg-emerald-600 text-white'], atual: ['● Etapa atual', 'bg-red-600 text-white'], ajustes: ['↺ Em ajustes', 'bg-amber-500 text-white'],
    pendente: ['Próxima', 'bg-neutral-100 text-neutral-500'], inativo: ['—', 'bg-neutral-100 text-neutral-400'],
    reprovado: ['✕ Reprovada', 'bg-red-700 text-white'], cancelado: ['Cancelada', 'bg-neutral-500 text-white']
  };
  const htmlNo = (n, i) => {
    const e = estado(i);
    const [selo, corSelo] = SELO[e];
    const pendenteAqui = n.etapa && n.ap && n.ap.status === 'pendente';
    const botoes = !ctx.publico && pendenteAqui && podeAlgum('campanhas.enviar_aprovacao', 'campanhas.aprovar')
      ? `<div class="mt-1.5 flex flex-wrap gap-1">
          <button type="button" onclick="cpMostrarLink('${c.id}')" class="px-1.5 py-0.5 rounded bg-red-600 hover:bg-red-700 text-white text-[10px] font-black">🔗 Link e e-mail</button>
        </div>${n.ap.link_copiado_em ? `<p class="text-[9px] text-neutral-500 mt-0.5">link copiado ${fmtDataHora(n.ap.link_copiado_em)}</p>` : '<p class="text-[9px] text-amber-700 font-bold mt-0.5">link ainda não copiado</p>'}` : '';
    const voceAqui = ctx.publico && ctx.etapaDoLink === n.etapa ? '<span class="block mt-1 text-[9px] font-black text-red-700 uppercase">Seu link é desta etapa</span>' : '';
    return `<li class="flex-1 min-w-0 rounded-lg border-2 p-2 ${ESTILO[e]}" ${e === 'atual' || e === 'ajustes' ? 'aria-current="step"' : ''}>
      <div class="flex items-center justify-between gap-1">
        <span class="w-5 h-5 shrink-0 rounded-full ${e === 'feito' ? 'bg-emerald-600 text-white' : e === 'atual' ? 'bg-red-600 text-white' : e === 'ajustes' ? 'bg-amber-500 text-white' : 'bg-neutral-200 text-neutral-600'} text-[10px] font-black flex items-center justify-center">${i + 1}</span>
        <span class="text-[9px] font-black px-1 py-0.5 rounded whitespace-nowrap ${corSelo}">${selo}</span>
      </div>
      <p class="mt-1 text-[11px] font-black text-neutral-900 leading-tight">${n.t}</p>
      <p class="text-[10px] font-semibold text-neutral-600 leading-tight">${n.q}</p>
      ${n.d ? `<p class="text-[10px] text-neutral-500 leading-tight mt-0.5">${n.d}</p>` : ''}
      ${n.volta ? '<p class="text-[10px] font-black text-amber-800 mt-0.5">↺ devolveu para a montagem</p>' : ''}
      ${voceAqui}${botoes}
    </li>`;
  };
  const seta = '<li aria-hidden="true" class="flex items-center justify-center text-neutral-400 font-black text-sm shrink-0"><span class="lg:hidden">↓</span><span class="hidden lg:inline">→</span></li>';
  // Último pedido de ajustes desta rodada: mostra a volta para a montagem
  const ultimoAjuste = st === 'Readequação' ? aprovs.filter(a => a.status === 'ajustes').slice(-1)[0] : null;
  return `
    <section class="space-y-2" aria-label="Fluxo da campanha">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h4 class="text-xs font-black text-neutral-900">Fluxo da campanha</h4>
        ${rodada > 1 ? `<span class="text-[10px] font-black px-1.5 py-0.5 rounded bg-neutral-900 text-white">${rodada}ª rodada de aprovação</span>` : ''}
      </div>
      <ol class="flex flex-col lg:flex-row gap-1 lg:gap-0.5">${nos.map((n, i) => (i ? seta : '') + htmlNo(n, i)).join('')}</ol>
      ${ultimoAjuste ? `<div class="p-2.5 rounded-lg border border-amber-300 bg-amber-50 text-[11px] text-amber-950">
        <p class="font-black">↺ Ajustes pedidos na ${escaparHtml(CP_ETAPA_ROTULO[ultimoAjuste.etapa].toLowerCase())} por ${escaparHtml(ultimoAjuste.aprovador_nome || '—')}${ultimoAjuste.decidido_em ? ` em ${fmtDataHora(ultimoAjuste.decidido_em)}` : ''}</p>
        <p class="mt-0.5">${cpTexto(ultimoAjuste.comentario)}</p>
        <p class="mt-1 text-[10px] text-amber-800">Ajuste a campanha e reenvie: a nova rodada começa pela validação financeira.</p></div>` : ''}
    </section>`;
}

// ---------------------------------------------------------------------------
// Plano da campanha (mecânicas, fluxo, investimentos e cronograma)
// ---------------------------------------------------------------------------
function cpHtmlPlano(plano, { vazio = 'A campanha ainda não foi montada.' } = {}) {
  if (!plano) return `<p class="text-[11px] text-neutral-500">${vazio}</p>`;
  const bloco = (titulo, corpo) => corpo ? `<div><p class="text-[10px] uppercase font-black text-neutral-500 mb-1">${titulo}</p>${corpo}</div>` : '';
  const mecs = plano.mecanicas || [];
  const invs = plano.investimentos || [];
  const cro = plano.cronograma || [];
  const datas = cro.flatMap(e => [e.inicio, e.fim || e.inicio]).filter(Boolean).sort();
  const ini = datas[0], fim = datas[datas.length - 1];
  const dia = s => Date.parse(`${s}T12:00:00`) / 86400000;
  const span = ini && fim ? Math.max(1, dia(fim) - dia(ini) + 1) : 1;
  return `<div class="space-y-4 text-xs">
    ${bloco('Resumo da campanha', plano.resumo ? `<p class="text-neutral-900">${cpTexto(plano.resumo)}</p>` : '')}
    ${bloco(`Mecânicas (${mecs.length})`, mecs.length ? `<div class="grid grid-cols-1 md:grid-cols-2 gap-2">${mecs.map((m, i) => `
      <div class="p-2.5 rounded-lg border border-neutral-200 bg-white space-y-1">
        <p class="font-black text-neutral-900">${i + 1}. ${escaparHtml(m.nome)}</p>
        ${m.regras ? `<p class="text-neutral-700">${cpTexto(m.regras)}</p>` : ''}
        ${m.participantes ? `<p class="text-[11px]"><span class="font-bold text-neutral-500">Participantes:</span> ${escaparHtml(m.participantes)}</p>` : ''}
        ${m.apuracao ? `<p class="text-[11px]"><span class="font-bold text-neutral-500">Metas e apuração:</span> ${cpTexto(m.apuracao)}</p>` : ''}
        ${m.premiacao ? `<p class="text-[11px]"><span class="font-bold text-neutral-500">Premiação ou benefício:</span> ${cpTexto(m.premiacao)}</p>` : ''}
      </div>`).join('')}</div>` : '')}
    ${bloco('Fluxo operacional', plano.fluxo ? `<p class="text-neutral-900">${cpTexto(plano.fluxo)}</p>` : '')}
    ${bloco('Investimentos', invs.length ? `<div class="overflow-x-auto custom-scrollbar"><table class="w-full text-[11px]">
      <thead><tr class="text-left text-[10px] uppercase text-neutral-500 border-b border-neutral-200"><th class="py-1 pr-2">Descrição</th><th class="py-1 pr-2">Categoria</th>
        <th class="py-1 pr-2 text-right">Qtd.</th><th class="py-1 pr-2 text-right">Valor unit.</th><th class="py-1 text-right">Total</th></tr></thead>
      <tbody>${invs.map(x => `<tr class="border-b border-neutral-100"><td class="py-1 pr-2 font-semibold text-neutral-900">${escaparHtml(x.descricao)}</td>
        <td class="py-1 pr-2 text-neutral-600">${escaparHtml(x.categoria)}</td><td class="py-1 pr-2 text-right tabular-nums">${Number(x.quantidade).toLocaleString('pt-BR')}</td>
        <td class="py-1 pr-2 text-right tabular-nums">${formatarMoeda(Number(x.valor_unitario))}</td><td class="py-1 text-right tabular-nums font-bold">${formatarMoeda(Number(x.total))}</td></tr>`).join('')}</tbody>
      <tfoot class="text-[11px]">
        ${Number(plano.participacao_cliente) > 0 ? `<tr><td colspan="4" class="pt-1.5 pr-2 text-right text-neutral-600">Total bruto</td><td class="pt-1.5 text-right tabular-nums">${formatarMoeda(Number(plano.total_bruto))}</td></tr>
        <tr><td colspan="4" class="pr-2 text-right text-neutral-600">Participação do cliente</td><td class="text-right tabular-nums">− ${formatarMoeda(Number(plano.participacao_cliente))}</td></tr>` : ''}
        <tr class="font-black text-neutral-900"><td colspan="4" class="pt-1 pr-2 text-right">Investimento da Universal</td><td class="pt-1 text-right tabular-nums">${formatarMoeda(Number(plano.total || 0))}</td></tr>
      </tfoot></table></div>` : '<p class="text-[11px] text-neutral-500">Sem itens de investimento.</p>')}
    ${bloco('Política orçamentária e observações para o Financeiro', plano.politica ? `<p class="text-neutral-900">${cpTexto(plano.politica)}</p>` : '')}
    ${bloco(`Cronograma${ini ? ` · ${formatarData(ini)} a ${formatarData(fim)}` : ''}`, cro.length ? `<ol class="space-y-1">${cro.map(e => {
      const a = dia(e.inicio) - dia(ini), d = dia(e.fim || e.inicio) - dia(e.inicio) + 1;
      return `<li class="grid grid-cols-1 sm:grid-cols-[minmax(10rem,16rem)_1fr] gap-x-3 items-center">
        <div class="min-w-0"><p class="font-bold text-neutral-900 truncate">${escaparHtml(e.etapa)}</p>
          <p class="text-[10px] text-neutral-500">${formatarData(e.inicio)}${e.fim && e.fim !== e.inicio ? ` a ${formatarData(e.fim)}` : ''}${e.responsavel ? ` · ${escaparHtml(e.responsavel)}` : ''}</p></div>
        <div class="h-3 rounded bg-neutral-100 relative" aria-hidden="true"><div class="absolute top-0 h-3 rounded bg-red-600" style="left:${(a / span * 100).toFixed(2)}%;width:${Math.max(1.5, d / span * 100).toFixed(2)}%"></div></div>
      </li>`;
    }).join('')}</ol>` : '<p class="text-[11px] text-neutral-500">Sem etapas no cronograma.</p>')}
    ${bloco('Metas e indicadores de sucesso', plano.metas ? `<p class="text-neutral-900">${cpTexto(plano.metas)}</p>` : '')}
    ${bloco('Riscos e observações', plano.riscos ? `<p class="text-neutral-900">${cpTexto(plano.riscos)}</p>` : '')}
    ${bloco('Anexos e links', plano.links ? `<p>${cpLinkificar(plano.links)}</p>` : '')}
  </div>`;
}

// ---------------------------------------------------------------------------
// Histórico de aprovações e comentários (uma conversa só, em ordem)
// ---------------------------------------------------------------------------
function cpHtmlConversa(aprovs, comentarios) {
  const itens = [
    ...aprovs.map(a => ({ quando: a.criado_em, tipo: 'envio', a })),
    ...aprovs.filter(a => a.decidido_em).map(a => ({ quando: a.decidido_em, tipo: 'decisao', a })),
    ...comentarios.map(m => ({ quando: m.criado_em, tipo: 'comentario', m }))
  ].sort((x, y) => String(x.quando).localeCompare(String(y.quando)));
  if (!itens.length) return '<p class="text-[11px] text-neutral-500">Nenhuma aprovação ou comentário ainda.</p>';
  return `<ol class="space-y-2">${itens.map(it => {
    if (it.tipo === 'envio') return `<li class="text-[10px] text-neutral-500 font-bold flex items-center gap-2"><span class="h-px flex-1 bg-neutral-200"></span>
      Enviada para ${escaparHtml(CP_ETAPA_ROTULO[it.a.etapa].toLowerCase())} · rodada ${it.a.rodada} · ${fmtDataHora(it.quando)}<span class="h-px flex-1 bg-neutral-200"></span></li>`;
    if (it.tipo === 'decisao') return `<li class="p-2.5 rounded-lg border ${it.a.status === 'aprovado' ? 'border-emerald-300 bg-emerald-50' : it.a.status === 'reprovado' ? 'border-red-300 bg-red-50' : 'border-amber-300 bg-amber-50'}">
      <p class="text-[11px]"><span class="text-[10px] font-black px-1.5 py-0.5 rounded ${CP_DECISAO_COR[it.a.status]}">${escaparHtml(CP_DECISAO_ROTULO[it.a.status]).toUpperCase()}</span>
        <strong class="ml-1">${escaparHtml(CP_ETAPA_ROTULO[it.a.etapa])}</strong> · ${escaparHtml(it.a.aprovador_nome || '—')}${it.a.aprovador_cargo ? ` (${escaparHtml(it.a.aprovador_cargo)})` : ''}
        <span class="text-neutral-500"> · ${fmtDataHora(it.quando)}${it.a.registrado_por ? ' · lançada pela equipe' : ''}</span></p>
      ${it.a.comentario ? `<p class="mt-1 text-xs text-neutral-900">${cpTexto(it.a.comentario)}</p>` : ''}</li>`;
    const equipe = it.m.autor_tipo === 'equipe';
    return `<li class="flex ${equipe ? 'justify-end' : 'justify-start'}"><div class="max-w-[85%] p-2.5 rounded-lg ${equipe ? 'bg-neutral-900 text-white' : 'bg-white border border-neutral-200'}">
      <p class="text-[10px] font-black ${equipe ? 'text-neutral-300' : 'text-neutral-500'}">${escaparHtml(it.m.autor_nome)} · ${equipe ? 'Trade Marketing' : 'Aprovador'} · ${fmtDataHora(it.quando)}</p>
      <p class="text-xs mt-0.5">${cpTexto(it.m.texto)}</p></div></li>`;
  }).join('')}</ol>`;
}

// ---------------------------------------------------------------------------
// Montagem da campanha pela analista
// ---------------------------------------------------------------------------
const CP_CAMPO_P = 'w-full border border-neutral-300 rounded p-1.5 text-[11px] outline-none focus:ring-2 focus:ring-red-600 bg-white';
function cpLinhaMecanica(m = {}) {
  return `<div data-mec class="p-2.5 rounded-lg border border-neutral-200 bg-neutral-50 space-y-2">
    <div class="flex gap-2"><input data-k="nome" maxlength="160" value="${escaparHtml(m.nome || '')}" placeholder="Nome da mecânica (ex.: Compre e ganhe)" aria-label="Nome da mecânica" class="${CP_CAMPO_P} font-bold">
      <button type="button" onclick="this.closest('[data-mec]').remove()" class="px-2 text-neutral-400 hover:text-red-700 font-black" aria-label="Remover mecânica">✕</button></div>
    <textarea data-k="regras" rows="3" maxlength="4000" placeholder="Como funciona: regras, condições, prazos" aria-label="Regras da mecânica" class="${CP_CAMPO_P}">${escaparHtml(m.regras || '')}</textarea>
    <div class="grid grid-cols-1 md:grid-cols-3 gap-2">
      <input data-k="participantes" maxlength="300" value="${escaparHtml(m.participantes || '')}" placeholder="Participantes (ex.: balconistas das 12 lojas)" aria-label="Participantes" class="${CP_CAMPO_P}">
      <textarea data-k="apuracao" rows="2" maxlength="2000" placeholder="Metas e critério de apuração" aria-label="Metas e apuração" class="${CP_CAMPO_P}">${escaparHtml(m.apuracao || '')}</textarea>
      <textarea data-k="premiacao" rows="2" maxlength="2000" placeholder="Premiação, bonificação ou benefício" aria-label="Premiação" class="${CP_CAMPO_P}">${escaparHtml(m.premiacao || '')}</textarea>
    </div></div>`;
}
function cpLinhaInvestimento(x = {}) {
  return `<tr data-inv class="border-b border-neutral-100 align-top">
    <td class="p-1 min-w-[12rem]"><input data-k="descricao" maxlength="200" value="${escaparHtml(x.descricao || '')}" placeholder="Ex.: Bonificação em produto" aria-label="Descrição do investimento" class="${CP_CAMPO_P}"></td>
    <td class="p-1 min-w-[9rem]"><select data-k="categoria" aria-label="Categoria" class="${CP_CAMPO_P}">${CP_CATEGORIAS_INV.map(k => `<option ${k === (x.categoria || 'Incentivo') ? 'selected' : ''}>${k}</option>`).join('')}</select></td>
    <td class="p-1 w-20"><input data-k="quantidade" type="number" min="0" step="0.01" value="${x.quantidade ?? 1}" oninput="cpMontTotal()" aria-label="Quantidade" class="${CP_CAMPO_P}"></td>
    <td class="p-1 w-28"><input data-k="valor_unitario" type="number" min="0" step="0.01" value="${x.valor_unitario ?? ''}" oninput="cpMontTotal()" aria-label="Valor unitário (R$)" class="${CP_CAMPO_P}"></td>
    <td class="p-1 w-28 text-right font-bold tabular-nums whitespace-nowrap" data-total>—</td>
    <td class="p-1"><button type="button" onclick="this.closest('tr').remove(); cpMontTotal()" class="px-2 text-neutral-400 hover:text-red-700 font-black" aria-label="Remover investimento">✕</button></td>
  </tr>`;
}
function cpLinhaCronograma(e = {}) {
  return `<tr data-cro class="border-b border-neutral-100 align-top">
    <td class="p-1 min-w-[14rem]"><input data-k="etapa" maxlength="160" value="${escaparHtml(e.etapa || '')}" placeholder="Ex.: Lançamento com o cliente" aria-label="Etapa do cronograma" class="${CP_CAMPO_P}"></td>
    <td class="p-1"><input data-k="inicio" type="date" value="${e.inicio || ''}" aria-label="Início" class="${CP_CAMPO_P}"></td>
    <td class="p-1"><input data-k="fim" type="date" value="${e.fim || ''}" aria-label="Fim" class="${CP_CAMPO_P}"></td>
    <td class="p-1 min-w-[9rem]"><input data-k="responsavel" maxlength="120" value="${escaparHtml(e.responsavel || '')}" placeholder="Quem faz" aria-label="Responsável pela etapa" class="${CP_CAMPO_P}"></td>
    <td class="p-1"><button type="button" onclick="this.closest('tr').remove()" class="px-2 text-neutral-400 hover:text-red-700 font-black" aria-label="Remover etapa">✕</button></td>
  </tr>`;
}

// Ponto de partida quando ainda não há plano: aproveita o que veio na solicitação
function cpPlanoInicial(c) {
  const d = c.dados || {};
  const mec = d.det_incentivo_mecanica ? [{ nome: 'Mecânica proposta na solicitação', regras: d.det_incentivo_mecanica, apuracao: d.det_incentivo_meta || '', premiacao: d.det_incentivo_premiacao || '' }] : [{}];
  return {
    resumo: d.descricao || '', mecanicas: mec, fluxo: '', metas: d.indicador_principal || '', politica: '', riscos: '', links: d.orcamento_link || '',
    investimentos: c.valor_estimado ? [{ descricao: 'Investimento estimado na solicitação', categoria: 'Outros', quantidade: 1, valor_unitario: Number(c.valor_estimado) }] : [{}],
    participacao_cliente: d.valor_participacao || '',
    cronograma: [{ etapa: 'Lançamento da campanha', inicio: c.data_inicio, fim: c.data_inicio }, { etapa: 'Encerramento da campanha', inicio: c.data_fim, fim: c.data_fim }]
  };
}

function cpMontar(id) {
  const c = cpPorId(id);
  if (!c) return;
  if (!cpPodeMontar()) { notificar('Seu grupo não pode montar campanhas.', 'erro'); return; }
  if (!['Recebida', 'Em análise', 'Readequação'].includes(c.status)) { notificar('A campanha só pode ser montada antes do envio ou quando ajustes forem pedidos. Se precisar mudar algo, recolha da aprovação.', 'erro'); return; }
  const p = cpPlanoDe(c) || cpPlanoInicial(c);
  const pessoas = usuarios.filter(u => !u.solicitacao_pendente && (!u.status || u.status === 'ativo')).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const resp = c.responsavel_id || usuarioLogado.id;
  const area = (k, rotulo, linhas, ph, max = 4000) => `<div>${admRotulo(`cpM_${k}`, rotulo)}<textarea id="cpM_${k}" name="${k}" rows="${linhas}" maxlength="${max}" placeholder="${ph}" class="${admCampo}">${escaparHtml(p[k] || '')}</textarea></div>`;
  const titulo = (n, t, ajuda) => `<div class="pt-2"><p class="text-xs font-black text-neutral-900">${n}. ${t}</p>${ajuda ? `<p class="text-[10px] text-neutral-500">${ajuda}</p>` : ''}</div>`;
  admAbrirModal(`Montar a campanha — ${c.codigo}`, `
    <div class="p-3 rounded-lg bg-neutral-50 border border-neutral-200 text-[11px] text-neutral-700">
      <strong class="text-neutral-900">${escaparHtml(c.titulo)}</strong> · ${escaparHtml(cpCliente(c))} · ${escaparHtml(c.regional || 'sem regional')} · ${formatarData(c.data_inicio)} a ${formatarData(c.data_fim)}<br>
      Tudo o que você preencher aqui aparece na página de aprovação do Financeiro e do Comercial. O cronograma vira as atividades depois da aprovação.
    </div>
    <div>${admRotulo('cpM_resp', 'Analista de Trade responsável')}<select id="cpM_resp" name="responsavel" class="${admCampo}">
      ${pessoas.map(u => `<option value="${u.id}" ${u.id === resp ? 'selected' : ''}>${escaparHtml(u.nome)}${u.id === usuarioLogado.id ? ' (você)' : ''}</option>`).join('')}</select></div>
    ${titulo(1, 'A campanha')}
    ${area('resumo', 'Resumo: objetivo, público e o que será feito *', 4, 'Apresente a campanha como o aprovador vai ler', 6000)}
    ${titulo(2, 'Mecânicas', 'Uma por bloco: regras, quem participa, como apura e o que ganha.')}
    <div id="cpMMecs" class="space-y-2">${(p.mecanicas && p.mecanicas.length ? p.mecanicas : [{}]).map(cpLinhaMecanica).join('')}</div>
    <button type="button" onclick="document.getElementById('cpMMecs').insertAdjacentHTML('beforeend', cpLinhaMecanica())" class="px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-[11px] font-bold">+ Mecânica</button>
    ${titulo(3, 'Fluxo operacional')}
    ${area('fluxo', 'Passo a passo de como a campanha acontece', 4, 'Ex.: 1. Comunicação aos vendedores · 2. Lançamento no cliente · 3. Apuração semanal...', 6000)}
    ${titulo(4, 'Investimentos', 'Incentivos, bonificações, premiações, materiais e serviços. O Financeiro valida estes valores.')}
    <div class="overflow-x-auto custom-scrollbar"><table class="w-full text-[11px]">
      <thead><tr class="text-left text-[10px] uppercase text-neutral-500"><th class="p-1">Descrição</th><th class="p-1">Categoria</th><th class="p-1">Qtd.</th><th class="p-1">Valor unit. (R$)</th><th class="p-1 text-right">Total</th><th></th></tr></thead>
      <tbody id="cpMInvs">${(p.investimentos && p.investimentos.length ? p.investimentos : [{}]).map(cpLinhaInvestimento).join('')}</tbody></table></div>
    <div class="flex flex-wrap items-end justify-between gap-3">
      <button type="button" onclick="document.getElementById('cpMInvs').insertAdjacentHTML('beforeend', cpLinhaInvestimento()); cpMontTotal()" class="px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-[11px] font-bold">+ Investimento</button>
      <div class="w-48">${admRotulo('cpM_part', 'Participação do cliente (R$)')}<input id="cpM_part" name="participacao_cliente" type="number" min="0" step="0.01" value="${p.participacao_cliente ?? ''}" oninput="cpMontTotal()" class="${admCampo}"></div>
    </div>
    <div id="cpMTotal" class="p-3 rounded-lg bg-neutral-900 text-white text-sm font-black flex flex-wrap justify-between gap-2"></div>
    ${area('politica', 'Política orçamentária e observações para o Financeiro', 2, 'Enquadramento na política, origem da verba, condições de pagamento...')}
    ${titulo(5, 'Cronograma', 'Cada etapa vira uma atividade sugerida quando a campanha for aprovada.')}
    <div class="overflow-x-auto custom-scrollbar"><table class="w-full text-[11px]">
      <thead><tr class="text-left text-[10px] uppercase text-neutral-500"><th class="p-1">Etapa *</th><th class="p-1">Início *</th><th class="p-1">Fim</th><th class="p-1">Responsável</th><th></th></tr></thead>
      <tbody id="cpMCro">${(p.cronograma && p.cronograma.length ? p.cronograma : [{}]).map(cpLinhaCronograma).join('')}</tbody></table></div>
    <button type="button" onclick="document.getElementById('cpMCro').insertAdjacentHTML('beforeend', cpLinhaCronograma())" class="px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-[11px] font-bold">+ Etapa</button>
    ${titulo(6, 'Metas, riscos e anexos')}
    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
      ${area('metas', 'Metas e indicadores de sucesso', 3, 'Ex.: +15% de sell-out da linha X no período')}
      ${area('riscos', 'Riscos e observações', 3, 'O que pode dar errado e como mitigar')}
    </div>
    ${area('links', 'Links de anexos (um por linha: regulamento, artes, planilhas)', 2, 'https://...', 2000)}
    ${['Em análise', 'Readequação', 'Recebida'].includes(c.status) ? `<label class="flex items-start gap-2 p-3 rounded-lg border border-red-200 bg-red-50 text-[11px] font-bold text-neutral-900 cursor-pointer">
      <input type="checkbox" name="enviar" class="mt-0.5 accent-red-600"> Salvar e enviar para a validação financeira (gera o link para colar no e-mail)</label>` : ''}`,
    async (fd, form) => {
      const val = (el, k) => { const x = el.querySelector(`[data-k="${k}"]`); return x ? x.value.trim() : ''; };
      const plano = {
        resumo: String(fd.get('resumo') || '').trim(), fluxo: String(fd.get('fluxo') || '').trim(), metas: String(fd.get('metas') || '').trim(),
        politica: String(fd.get('politica') || '').trim(), riscos: String(fd.get('riscos') || '').trim(), links: String(fd.get('links') || '').trim(),
        participacao_cliente: String(fd.get('participacao_cliente') || '').trim(),
        mecanicas: [...form.querySelectorAll('[data-mec]')].map(el => ({ nome: val(el, 'nome'), regras: val(el, 'regras'), participantes: val(el, 'participantes'), apuracao: val(el, 'apuracao'), premiacao: val(el, 'premiacao') })).filter(m => m.nome),
        investimentos: [...form.querySelectorAll('[data-inv]')].map(el => ({ descricao: val(el, 'descricao'), categoria: val(el, 'categoria'), quantidade: val(el, 'quantidade'), valor_unitario: val(el, 'valor_unitario') })).filter(x => x.descricao),
        cronograma: [...form.querySelectorAll('[data-cro]')].map(el => ({ etapa: val(el, 'etapa'), inicio: val(el, 'inicio'), fim: val(el, 'fim'), responsavel: val(el, 'responsavel') })).filter(e => e.etapa || e.inicio)
      };
      if (!plano.resumo) { notificar('Escreva o resumo da campanha.', 'erro'); return false; }
      const semData = plano.cronograma.find(e => !e.etapa || !e.inicio);
      if (semData) { notificar('Cada etapa do cronograma precisa de nome e data de início.', 'erro'); return false; }
      const enviar = fd.get('enviar') === 'on';
      const { data, error } = await clienteSupabase.rpc('campanha_salvar_plano', { p_campanha_id: id, p_plano: plano, p_responsavel_id: fd.get('responsavel') || null });
      if (error) { notificar(mensagemErro(error), 'erro'); return false; }
      if (!enviar) {
        notificar(`Campanha salva · investimento ${formatarMoeda(Number(data || 0))}.`);
        setTimeout(() => cpDepoisDeGravar(id), 0);
        return true;
      }
      const env = await clienteSupabase.rpc('campanha_enviar_aprovacao', { p_campanha_id: id });
      if (env.error) { notificar(`Campanha salva, mas não foi enviada: ${mensagemErro(env.error)}`, 'erro'); setTimeout(() => cpDepoisDeGravar(id), 0); return true; }
      notificar('Campanha enviada para a validação financeira.');
      setTimeout(async () => { await cpDepoisDeGravar(id); cpMostrarLink(id); }, 0);
      return true;
    }, { largura: 'max-w-5xl', rotuloSalvar: 'Salvar campanha' });
  cpMontTotal();
}

function cpMontTotal() {
  let total = 0;
  document.querySelectorAll('#cpMInvs [data-inv]').forEach(tr => {
    const q = Number(tr.querySelector('[data-k="quantidade"]').value || 0), u = Number(tr.querySelector('[data-k="valor_unitario"]').value || 0);
    const t = Math.round(q * u * 100) / 100;
    total += t;
    tr.querySelector('[data-total]').textContent = formatarMoeda(t);
  });
  const part = Number((document.getElementById('cpM_part') || {}).value || 0);
  const alvo = document.getElementById('cpMTotal');
  if (alvo) alvo.innerHTML = `<span>Total bruto ${formatarMoeda(total)}${part ? ` · participação do cliente − ${formatarMoeda(part)}` : ''}</span><span>Investimento da Universal: ${formatarMoeda(total - part)}</span>`;
}

// ---------------------------------------------------------------------------
// Envio, links e decisões
// ---------------------------------------------------------------------------
async function cpEnviarAprovacao(id) {
  const c = cpPorId(id);
  if (!c) return;
  const p = cpPlanoDe(c);
  if (!p) { cpMontar(id); return; }
  const r = await abrirDialogo({
    titulo: `Enviar ${c.codigo} para a validação financeira?`,
    mensagem: `Investimento de ${formatarMoeda(Number(p.total || 0))}, ${(p.mecanicas || []).length} mecânica(s) e ${(p.cronograma || []).length} etapa(s) no cronograma. Enquanto estiver em aprovação, a campanha fica travada para edição (dá para recolher se precisar).`,
    botoes: [{ rotulo: 'Voltar', valor: null }, { rotulo: 'Enviar e gerar o link', valor: 'ok', estilo: 'vermelho' }]
  });
  if (r.valor !== 'ok') return;
  const { error } = await clienteSupabase.rpc('campanha_enviar_aprovacao', { p_campanha_id: id });
  if (error) { notificar(mensagemErro(error), 'erro'); return; }
  notificar('Campanha enviada para a validação financeira.');
  await cpDepoisDeGravar(id);
  cpMostrarLink(id);
}

function cpTextoEmail(c, etapa, url) {
  const rot = etapa === 'financeiro' ? 'validação financeira' : 'aprovação comercial';
  const p = cpPlanoDe(c) || {};
  const assunto = `[Aprovação] Campanha de Trade ${c.codigo} — ${c.titulo} — ${CP_ETAPA_ROTULO[etapa]}`;
  const corpo = `Olá,

A campanha de Trade Marketing "${c.titulo}" está pronta para a sua ${rot}.

Cliente: ${cpCliente(c)}${c.regional ? ` · Regional ${c.regional}` : ''}
Período: ${formatarData(c.data_inicio)} a ${formatarData(c.data_fim)}
Investimento previsto: ${formatarMoeda(Number(p.total || 0))}

Para ver a campanha completa (mecânicas, investimentos e cronograma), registrar a sua decisão e deixar observações, acesse o link abaixo. Não é preciso login:
${url}

Obrigado,
${usuarioLogado ? usuarioLogado.nome : ''}
Trade Marketing · Universal Soluções Automotivas`;
  return { assunto, corpo };
}

async function cpMostrarLink(id) {
  const c = cpPorId(id);
  if (!c) return;
  const { data, error } = await clienteSupabase.rpc('campanha_link_aprovacao', { p_campanha_id: id });
  if (error) { notificar(mensagemErro(error), 'erro'); return; }
  const url = cpUrlAprovacao(data.token);
  const email = cpTextoEmail(c, data.etapa, url);
  const caixa = 'w-full border border-neutral-300 rounded p-2 text-[11px] bg-neutral-50 font-mono';
  admAbrirModal(`${CP_ETAPA_ROTULO[data.etapa]} — link para o e-mail`, `
    <p class="text-[11px] text-neutral-700">Copie e cole no e-mail para <strong>${escaparHtml(CP_ETAPA_QUEM[data.etapa].toLowerCase())}</strong>. A plataforma não envia o e-mail.
      A decisão e as observações feitas na página voltam para o fluxo desta campanha.${data.rodada > 1 ? ` Esta é a ${data.rodada}ª rodada: o link anterior não vale mais.` : ''}</p>
    <div>${admRotulo('cpLinkUrl', 'Link da página de aprovação')}<div class="flex gap-2"><input id="cpLinkUrl" readonly value="${escaparHtml(url)}" class="${caixa}" onfocus="this.select()">
      <button type="button" onclick="cpCopiar('cpLinkUrl', 'Link copiado.')" class="px-3 py-1.5 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-black whitespace-nowrap">Copiar link</button></div></div>
    <div>${admRotulo('cpLinkAssunto', 'Assunto sugerido')}<div class="flex gap-2"><input id="cpLinkAssunto" readonly value="${escaparHtml(email.assunto)}" class="${caixa}" onfocus="this.select()">
      <button type="button" onclick="cpCopiar('cpLinkAssunto', 'Assunto copiado.')" class="px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-[11px] font-bold whitespace-nowrap">Copiar</button></div></div>
    <div>${admRotulo('cpLinkCorpo', 'Texto sugerido do e-mail')}<textarea id="cpLinkCorpo" readonly rows="12" class="${caixa}" onfocus="this.select()">${escaparHtml(email.corpo)}</textarea>
      <button type="button" onclick="cpCopiar('cpLinkCorpo', 'Texto do e-mail copiado.')" class="mt-1 px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-[11px] font-bold">Copiar texto do e-mail</button>
      <a href="${escaparHtml(cpUrlAprovacao(data.token))}" target="_blank" rel="noopener" class="ml-2 text-[11px] font-bold text-red-700 underline">Ver a página como o aprovador</a></div>`,
    async () => { setTimeout(() => cpDepoisDeGravar(id), 0); return true; }, { largura: 'max-w-2xl', rotuloSalvar: 'Concluído' });
}

async function cpCopiar(elId, mensagem) {
  const el = document.getElementById(elId);
  if (!el) return;
  try { await navigator.clipboard.writeText(el.value); notificar(mensagem); }
  catch (e) { el.focus(); el.select(); notificar('Selecionado: use Ctrl+C para copiar.'); }
}

async function cpRecolher(id) {
  const c = cpPorId(id);
  if (!c) return;
  const r = await abrirDialogo({
    titulo: `Recolher ${c.codigo} da aprovação?`,
    mensagem: 'A campanha volta para a montagem e o link enviado deixa de valer. Depois de ajustar, reenvie: a nova rodada começa pela validação financeira.',
    campoTexto: { rotulo: 'Motivo (fica no histórico) *', obrigatorio: true },
    botoes: [{ rotulo: 'Voltar', valor: null }, { rotulo: 'Recolher', valor: 'ok', estilo: 'ambar' }]
  });
  if (r.valor !== 'ok') return;
  const { error } = await clienteSupabase.rpc('campanha_recolher', { p_campanha_id: id, p_motivo: r.texto });
  if (error) { notificar(mensagemErro(error), 'erro'); return; }
  notificar('Campanha recolhida para ajustes.');
  await cpDepoisDeGravar(id);
}

// Decisão que chegou por e-mail ou reunião, lançada pela equipe
function cpRegistrarDecisao(id) {
  const c = cpPorId(id);
  const pend = cpPendente(id);
  if (!c || !pend) { notificar('Esta campanha não está aguardando aprovação.', 'erro'); return; }
  admAbrirModal(`${CP_ETAPA_ROTULO[pend.etapa]} — registrar decisão recebida`, `
    <p class="text-[11px] text-neutral-600">Use quando o aprovador responder por e-mail ou pessoalmente, sem usar o link. Fica registrado que a decisão foi lançada por você.</p>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>${admRotulo('cpRdNome', 'Nome do aprovador *')}<input id="cpRdNome" name="nome" required maxlength="120" class="${admCampo}"></div>
      <div>${admRotulo('cpRdCargo', 'Cargo ou área')}<input id="cpRdCargo" name="cargo" maxlength="120" placeholder="${pend.etapa === 'financeiro' ? 'Ex.: Controladoria' : 'Ex.: Head comercial'}" class="${admCampo}"></div>
    </div>
    ${cpHtmlOpcoesDecisao('cpRd')}
    <div>${admRotulo('cpRdObs', 'Observações (obrigatórias para ajustes ou reprovação)')}<textarea id="cpRdObs" name="comentario" rows="3" maxlength="4000" class="${admCampo}"></textarea></div>`,
    async (fd) => {
      const { error } = await clienteSupabase.rpc('campanha_registrar_decisao', { p_campanha_id: id, p_nome: fd.get('nome'), p_cargo: fd.get('cargo'), p_decisao: fd.get('decisao'), p_comentario: fd.get('comentario') });
      if (error) { notificar(mensagemErro(error), 'erro'); return false; }
      notificar('Decisão registrada no fluxo.');
      setTimeout(() => cpDepoisDeGravar(id), 0);
      return true;
    }, { largura: 'max-w-xl', rotuloSalvar: 'Registrar decisão' });
}

function cpHtmlOpcoesDecisao(prefixo) {
  return `<fieldset class="grid grid-cols-1 sm:grid-cols-3 gap-2"><legend class="block text-xs font-bold uppercase text-neutral-700 mb-1">Decisão *</legend>
    ${[['aprovado', '✔ Aprovar', 'border-emerald-300 bg-emerald-50'], ['ajustes', '↺ Pedir ajustes', 'border-amber-300 bg-amber-50'], ['reprovado', '✕ Reprovar', 'border-red-300 bg-red-50']].map(([v, r, cor]) => `
      <label class="flex items-center gap-2 p-2.5 rounded-lg border-2 ${cor} cursor-pointer text-xs font-black text-neutral-900">
        <input type="radio" name="decisao" value="${v}" required class="accent-red-600" id="${prefixo}_${v}">${r}</label>`).join('')}
  </fieldset>`;
}

async function cpComentar(id) {
  const el = document.getElementById('cpComentarioTexto');
  const texto = el ? el.value.trim() : '';
  if (!texto) { notificar('Escreva o comentário.', 'erro'); return; }
  const { error } = await clienteSupabase.rpc('campanha_comentar', { p_campanha_id: id, p_texto: texto });
  if (error) { notificar(mensagemErro(error), 'erro'); return; }
  notificar('Comentário registrado: os aprovadores veem na página do link.');
  await cpDepoisDeGravar(id);
}

// Depois da aprovação comercial: verba e responsável, e segue para as atividades
function cpPrepararExecucao(id) {
  const c = cpPorId(id);
  if (!c) return;
  const pessoas = usuarios.filter(u => !u.solicitacao_pendente && (!u.status || u.status === 'ativo')).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const opProj = projetos.map(p => `<option value="${p.id}" ${p.id === c.projeto_id ? 'selected' : ''}>${escaparHtml(p.nome)}</option>`).join('');
  const valor = c.valor_aprovado ?? c.investimento_previsto ?? c.valor_estimado ?? '';
  admAbrirModal(`✔ ${c.codigo} aprovada — fazer a campanha acontecer`, `
    <div class="p-3 rounded-lg bg-emerald-50 border border-emerald-300 text-[11px] text-emerald-950">Aprovada pelo Financeiro e pelo Comercial. Defina de onde sai a verba e quem conduz;
      em seguida você cria as atividades a partir do cronograma da campanha.</div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>${admRotulo('cpPeValor', 'Valor aprovado (R$) *')}<input id="cpPeValor" name="valor" type="number" min="0" step="0.01" required value="${valor}" class="${admCampo}"></div>
      <div>${admRotulo('cpPeResp', 'Responsável no Marketing')}<select id="cpPeResp" name="responsavel" class="${admCampo}">
        ${pessoas.map(u => `<option value="${u.id}" ${u.id === (c.responsavel_id || usuarioLogado.id) ? 'selected' : ''}>${escaparHtml(u.nome)}${u.id === usuarioLogado.id ? ' (você)' : ''}</option>`).join('')}</select></div>
      <div>${admRotulo('cpDecProjeto', 'Projeto da verba *')}<select id="cpDecProjeto" name="projeto" required onchange="cpDecPilares()" class="${admCampo}"><option value="">Selecione...</option>${opProj}</select></div>
      <div>${admRotulo('cpDecPilar', 'Frente de Trabalho da verba *')}<select id="cpDecPilar" name="pilar" required class="${admCampo}"></select></div>
    </div>`,
    async (fd) => {
      const { error } = await clienteSupabase.rpc('campanha_preparar_execucao', {
        p_campanha_id: id, p_valor_aprovado: Number(fd.get('valor')), p_projeto_id: fd.get('projeto'), p_pilar_id: fd.get('pilar'), p_responsavel_id: fd.get('responsavel') || null
      });
      if (error) { notificar(mensagemErro(error), 'erro'); return false; }
      setTimeout(async () => { await cpDepoisDeGravar(id); if (pode('campanhas.alterar')) cpPlanejar(id, true); }, 0);
      return true;
    }, { largura: 'max-w-2xl', rotuloSalvar: 'Salvar e planejar as atividades' });
  cpDecPilares(c.pilar_id);
}

// Atividades sugeridas a partir do cronograma da campanha
function cpSugestoesCronograma(c) {
  const p = cpPlanoDe(c);
  if (!p || !(p.cronograma || []).length) return [];
  const amanha = cpDiaUtil(new Date(new Date().setHours(9, 0, 0, 0) + 86400000));
  return p.cronograma.map(e => {
    let ini = new Date(`${e.inicio}T09:00:00`);
    let fim = new Date(`${e.fim || e.inicio}T18:00:00`);
    if (ini < amanha) ini = new Date(amanha);
    if (fim <= ini) { fim = new Date(ini); fim.setHours(18, 0, 0, 0); }
    const dias = Math.max(1, Math.round((fim - ini) / 86400000) + 1);
    return { titulo: e.etapa + (e.responsavel ? ` (${e.responsavel})` : ''), inicio: cpDtLocal(ini), termino: cpDtLocal(fim), horas: Math.min(40, dias * 2) };
  });
}

// ---------------------------------------------------------------------------
// Página pública do aprovador: …/#aprovar/<token>
// ---------------------------------------------------------------------------
let cpPubToken = null;
let cpPubDados = null;

function cpPubGarantir() {
  let el = document.getElementById('cpAprovPagina');
  if (el) return el;
  document.body.insertAdjacentHTML('beforeend', '<div id="cpAprovPagina" class="fixed inset-0 z-[58] overflow-y-auto custom-scrollbar bg-neutral-100 hidden" role="main" aria-label="Aprovação de campanha"></div>');
  return document.getElementById('cpAprovPagina');
}

async function cpPubAbrir(token) {
  cpPubToken = token;
  const el = cpPubGarantir();
  el.classList.remove('hidden');
  document.documentElement.classList.add('overflow-hidden');
  el.innerHTML = '<p class="p-10 text-center text-sm font-bold text-neutral-500">Carregando a campanha...</p>';
  const { data, error } = await clienteSupabase.rpc('campanha_aprovacao_ver', { p_token: token });
  if (error || !data || data.erro) {
    el.innerHTML = `<div class="max-w-lg mx-auto mt-16 p-6 bg-white rounded-xl border border-neutral-200 text-center space-y-2">
      <p class="text-base font-black text-neutral-900">Link inválido</p><p class="text-xs text-neutral-600">${escaparHtml((data && data.erro) || (error && mensagemErro(error)) || 'Não foi possível abrir a campanha.')} Fale com a equipe de Trade Marketing.</p></div>`;
    return;
  }
  cpPubDados = data;
  cpPubRender();
}

function cpPubFechar() {
  const el = document.getElementById('cpAprovPagina');
  if (el) el.classList.add('hidden');
  document.documentElement.classList.remove('overflow-hidden');
  cpPubToken = null;
  if (/^#aprovar\//.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
}

function cpPubRender() {
  const el = cpPubGarantir();
  const d = cpPubDados;
  const c = { ...d.campanha, plano: d.plano };
  const pendente = d.status === 'pendente';
  const rot = CP_ETAPA_ROTULO[d.etapa];
  let nomeSalvo = '';
  try { nomeSalvo = localStorage.getItem('cpAprovNome') || ''; } catch (e) { nomeSalvo = ''; }
  const item = (r, v) => `<div class="p-2 rounded bg-neutral-50 border border-neutral-200"><p class="text-[10px] uppercase font-bold text-neutral-500">${r}</p><p class="text-xs font-bold text-neutral-900 mt-0.5 break-words">${v}</p></div>`;
  const estadoEtapa = pendente
    ? `<div class="p-4 rounded-xl border-2 border-red-500 bg-white space-y-3">
        <div><p class="text-[10px] font-black uppercase tracking-wider text-red-700">Sua decisão · ${escaparHtml(rot)}</p>
          <p class="text-xs text-neutral-600">${d.etapa === 'financeiro' ? 'Confira se os incentivos, bonificações e demais investimentos estão de acordo com as políticas orçamentárias da companhia.' : 'Valide a ação, as mecânicas e todos os detalhes da campanha.'}</p></div>
        <form id="cpPubForm" onsubmit="cpPubDecidir(event)" class="space-y-3">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label for="cpPubNome" class="block text-xs font-bold uppercase text-neutral-700 mb-1">Seu nome *</label><input id="cpPubNome" name="nome" required maxlength="120" value="${escaparHtml(nomeSalvo)}" class="${admCampo}"></div>
            <div><label for="cpPubCargo" class="block text-xs font-bold uppercase text-neutral-700 mb-1">Cargo ou área</label><input id="cpPubCargo" name="cargo" maxlength="120" placeholder="${d.etapa === 'financeiro' ? 'Ex.: Controladoria' : 'Ex.: Head comercial'}" class="${admCampo}"></div>
          </div>
          ${cpHtmlOpcoesDecisao('cpPub')}
          <div><label for="cpPubObs" class="block text-xs font-bold uppercase text-neutral-700 mb-1">Observações</label>
            <textarea id="cpPubObs" name="comentario" rows="3" maxlength="4000" placeholder="Obrigatórias ao pedir ajustes ou reprovar: o que precisa mudar e por quê" class="${admCampo}"></textarea></div>
          <button type="submit" class="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-black">Enviar minha decisão</button>
        </form></div>`
    : `<div class="p-4 rounded-xl border-2 ${d.status === 'aprovado' ? 'border-emerald-400 bg-emerald-50' : d.status === 'cancelado' ? 'border-neutral-300 bg-white' : d.status === 'reprovado' ? 'border-red-400 bg-red-50' : 'border-amber-400 bg-amber-50'}">
        <p class="text-[10px] font-black uppercase tracking-wider text-neutral-600">${escaparHtml(rot)}</p>
        <p class="text-sm font-black text-neutral-900">${d.status === 'cancelado' ? 'Este link não está mais valendo: a campanha foi recolhida para ajustes ou cancelada. Se for o caso, você receberá um novo link.'
          : `${escaparHtml(CP_DECISAO_ROTULO[d.status])} por ${escaparHtml(d.aprovador_nome || '—')}${d.decidido_em ? ` em ${fmtDataHora(d.decidido_em)}` : ''}.`}</p>
        ${d.comentario ? `<p class="mt-1 text-xs text-neutral-800">${cpTexto(d.comentario)}</p>` : ''}
        <p class="mt-1 text-[11px] text-neutral-600">Situação atual da campanha: <strong>${escaparHtml(c.status)}</strong>.</p></div>`;
  el.innerHTML = `
    <div class="max-w-5xl mx-auto p-3 sm:p-6 space-y-4 text-neutral-900">
      <header class="bg-white rounded-xl border-t-4 border-red-600 border-x border-b border-neutral-200 p-4 sm:p-5">
        <div class="flex flex-wrap justify-between items-start gap-3">
          <div class="min-w-0">
            <p class="text-[10px] font-black uppercase tracking-widest text-neutral-500">Universal Soluções Automotivas · Trade Marketing</p>
            <h1 class="text-lg sm:text-xl font-black leading-tight break-words">${escaparHtml(c.titulo)}</h1>
            <p class="text-[11px] text-neutral-600"><span class="font-mono font-bold text-neutral-900">${escaparHtml(c.codigo)}</span> · ${escaparHtml(rot)}${d.rodada > 1 ? ` · ${d.rodada}ª rodada` : ''} · analista ${escaparHtml(c.responsavel || 'Trade Marketing')}</p>
          </div>
          ${typeof usuarioLogado !== 'undefined' && usuarioLogado ? '<button type="button" onclick="cpPubFechar()" class="px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-xs font-bold">Fechar</button>' : ''}
        </div>
        <div class="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2">
          ${item('Cliente', escaparHtml(cpCliente(c)) + (c.cliente_cidade ? ` · ${escaparHtml(c.cliente_cidade)}/${escaparHtml(c.cliente_uf || '')}` : ''))}
          ${item('Regional e solicitante', `${escaparHtml(c.regional || '—')} · ${escaparHtml(c.solicitante_nome || '—')}`)}
          ${item('Período', `${formatarData(c.data_inicio)} a ${formatarData(c.data_fim)}`)}
          ${item('Investimento da Universal', formatarMoeda(Number((d.plano || {}).total ?? d.investimento ?? 0)))}
        </div>
      </header>
      <div class="bg-white rounded-xl border border-neutral-200 p-4">${cpHtmlFluxo(c, d.historico || [], { publico: true, etapaDoLink: d.etapa })}</div>
      ${estadoEtapa}
      <section class="bg-white rounded-xl border border-neutral-200 p-4 space-y-2">
        <h2 class="text-sm font-black">A campanha</h2>
        ${cpHtmlPlano(d.plano, { vazio: 'A campanha não tem plano registrado.' })}
      </section>
      <section class="bg-white rounded-xl border border-neutral-200 p-4 space-y-2">
        <h2 class="text-sm font-black">Solicitação original</h2>
        <p class="text-[11px] text-neutral-500">Pedido feito por ${escaparHtml(c.solicitante_nome || '—')} em ${fmtDataHora(c.criado_em)}.</p>
        ${typeof tfHtmlResumo === 'function' ? tfHtmlResumo(c) : ''}
      </section>
      <section class="bg-white rounded-xl border border-neutral-200 p-4 space-y-3">
        <h2 class="text-sm font-black">Comentários e histórico de aprovações</h2>
        ${cpHtmlConversa(d.historico || [], d.comentarios || [])}
        <form onsubmit="cpPubComentar(event)" class="pt-3 border-t border-neutral-100 space-y-2">
          <p class="text-[11px] text-neutral-600">Tem uma dúvida ou observação sem decidir agora? Comente: a analista de Trade recebe o aviso e responde por aqui.</p>
          <div class="grid grid-cols-1 sm:grid-cols-[14rem_1fr] gap-2">
            <input id="cpPubComNome" name="nome" required maxlength="120" value="${escaparHtml(nomeSalvo)}" placeholder="Seu nome *" aria-label="Seu nome" class="${admCampo}">
            <textarea id="cpPubComTexto" name="texto" required rows="2" maxlength="4000" placeholder="Comentário *" aria-label="Comentário" class="${admCampo}"></textarea>
          </div>
          <button type="submit" class="px-4 py-2 rounded-lg border border-neutral-300 hover:bg-neutral-100 text-xs font-black">Comentar</button>
        </form>
      </section>
      <p class="text-center text-[10px] text-neutral-400 pb-6">Página de aprovação da plataforma Plano e Operação · Marketing. O link é pessoal da etapa: não encaminhe para fora da empresa.</p>
    </div>`;
}

function cpPubLembrarNome(nome) { try { localStorage.setItem('cpAprovNome', nome); } catch (e) { /* sem armazenamento */ } }

async function cpPubDecidir(e) {
  e.preventDefault();
  const fd = new FormData(e.target);
  const decisao = fd.get('decisao');
  const nome = String(fd.get('nome') || '').trim();
  const comentario = String(fd.get('comentario') || '').trim();
  if (!decisao) { notificar('Escolha a decisão.', 'erro'); return; }
  if (decisao !== 'aprovado' && !comentario) { notificar('Escreva as observações: o que precisa ser ajustado ou o motivo da reprovação.', 'erro'); return; }
  const btn = e.target.querySelector('button[type="submit"]');
  if (btn) { btn.disabled = true; btn.textContent = 'Enviando...'; }
  const { error } = await clienteSupabase.rpc('campanha_aprovacao_decidir', { p_token: cpPubToken, p_nome: nome, p_cargo: fd.get('cargo'), p_decisao: decisao, p_comentario: comentario });
  if (error) {
    notificar(mensagemErro(error), 'erro');
    if (btn) { btn.disabled = false; btn.textContent = 'Enviar minha decisão'; }
    return;
  }
  cpPubLembrarNome(nome);
  notificar('Decisão registrada. Obrigado! A equipe de Trade Marketing já foi avisada.');
  await cpPubAbrir(cpPubToken);
  window.scrollTo(0, 0);
}

async function cpPubComentar(e) {
  e.preventDefault();
  const fd = new FormData(e.target);
  const nome = String(fd.get('nome') || '').trim();
  const btn = e.target.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;
  const { error } = await clienteSupabase.rpc('campanha_aprovacao_comentar', { p_token: cpPubToken, p_nome: nome, p_texto: fd.get('texto') });
  if (btn) btn.disabled = false;
  if (error) { notificar(mensagemErro(error), 'erro'); return; }
  cpPubLembrarNome(nome);
  notificar('Comentário enviado.');
  await cpPubAbrir(cpPubToken);
}

function cpPubVerificarLink() {
  const m = /^#aprovar\/([0-9a-f]{64})$/i.exec(location.hash);
  if (m) cpPubAbrir(m[1].toLowerCase());
}
window.addEventListener('DOMContentLoaded', cpPubVerificarLink);
window.addEventListener('hashchange', cpPubVerificarLink);
