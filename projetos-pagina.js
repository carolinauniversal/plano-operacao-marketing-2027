// ===== PROJETOS: lista por plano e página de cada projeto =====
// Cada projeto tem uma página com visão geral, cronograma (com previsão de estouro), atividades,
// equipe, orçamento e despesas (compras), KPIs e documentos. Endereço próprio: #projeto/<id>.
// Permissões: ver = projetos.ver; editar plano, datas e situação = projetos.alterar (o banco confere).
// Usa as globais de index.html, subatividades.js, compras.js, kpis.js e projetos-arquivos.js.

const PJ_HORAS_DIA = 8;
const PJ_SITUACOES = { ativo: 'Ativo', suspenso: 'Suspenso', encerrado: 'Encerrado' };
const PJ_TIPOS_PLANO = { estrategico: 'Estratégico', digital: 'Mídias Digitais', operacional: 'Despesas operacionais' };

// Plano de despesas operacionais: os "projetos" são centros de custo (sem cronograma nem atividades)
const pjPlanoDe = p => p && planos.find(pl => pl.id === p.planoId);
function pjEhCentroDeCusto(p) { const pl = pjPlanoDe(p); return !!pl && pl.tipo === 'operacional'; }
// Projeto/centro de um plano sem verba prévia: gastos não "estouram" e o pagamento não pede cobertura
function pjSemVerba(projetoId) {
  const pl = pjPlanoDe(projetos.find(p => p.id === projetoId));
  return !!pl && pl.controla_orcamento === false;
}
const PJ_SELO = {
  no_prazo: { rotulo: 'No prazo', icone: '✓', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  risco: { rotulo: 'Em risco', icone: '!', cls: 'bg-amber-100 text-amber-900 border-amber-300' },
  estourado: { rotulo: 'Estourado', icone: '▲', cls: 'bg-red-600 text-white border-red-600' },
  concluido: { rotulo: 'Concluído', icone: '✓', cls: 'bg-neutral-900 text-white border-neutral-900' },
  sem_datas: { rotulo: 'Sem datas', icone: '–', cls: 'bg-neutral-100 text-neutral-600 border-neutral-300' },
  suspenso: { rotulo: 'Suspenso', icone: '‖', cls: 'bg-neutral-200 text-neutral-700 border-neutral-300' },
  encerrado: { rotulo: 'Encerrado', icone: '■', cls: 'bg-neutral-200 text-neutral-700 border-neutral-300' }
};

let planos = [];
let pilaresEditoriais = [];               // plano_pilares_editoriais (meta de participação no conteúdo)
let pjPlanoAtual = null;                  // id do plano aberto (#plano/<id>)
let projetoMembros = [];                  // participantes definidos pela gestão (projeto_membros)
let pjMeus = [];                          // visão do participante: meus_projetos() (sem as atividades dos colegas)
let pjMeusErro = '';
let pjAtual = null;                       // id do projeto aberto (null = lista)
const pjFiltro = { plano: 'todos', situacao: 'ativos', busca: '', visao: (() => { try { return localStorage.getItem('universal-pj-visao') || 'cartoes'; } catch (e) { return 'cartoes'; } })() };
let planoVerbas = new Map();              // plano_id -> verba total do plano (plano_verbas; só perfis financeiros leem)

// Quem não vê todos os projetos, mas participa de alguns (ex.: colaboradores)
const pjModoParticipante = () => !pode('projetos.ver') && pode('meus_projetos.ver');
// Valores (verba, gastos, saldos): só para a gestão/diretoria. Colaboradores nunca veem (o banco também bloqueia).
const pjVeValores = () => !pjModoParticipante() && podeAlgum('orcamento.ver', 'projetos.ver', 'compras.ver');
const pjVerbaPlano = id => (id && planoVerbas.has(id) ? planoVerbas.get(id) : null);
// Converte "12.500,50", "12500.5" ou "12500" em número (null se inválido)
function pjNumero(txt) {
  const s = String(txt == null ? '' : txt).trim();
  if (!s) return null;
  const so = s.replace(/[^\d.,-]/g, '');
  if (!/\d/.test(so)) return null;
  const limpo = so.includes(',') ? so.replace(/\./g, '').replace(',', '.')       // 12.500,50
    : /^-?\d{1,3}(\.\d{3})+$/.test(so) ? so.replace(/\./g, '')                     // 12.500
    : so;                                                                          // 12500.5
  const n = Number(limpo);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

const pjEl = id => document.getElementById(id);
const pjDia = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const pjFimDoDia = d => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
const pjData = d => d ? d.toLocaleDateString('pt-BR') : '—';
const pjAttr = s => escaparHtml(String(s == null ? '' : s));

async function pjCarregarPlanos() {
  const [rp, rm, rmeus, rpe, rv] = await Promise.all([
    clienteSupabase.from('planos').select('*').order('ordem'),
    pode('projetos.ver') ? clienteSupabase.from('projeto_membros').select('projeto_id,usuario_id,criado_em') : Promise.resolve({ data: [] }),
    pjModoParticipante() ? clienteSupabase.rpc('meus_projetos') : Promise.resolve({ data: [] }),
    clienteSupabase.from('plano_pilares_editoriais').select('*').order('ordem'),
    pjVeValores() ? clienteSupabase.from('plano_verbas').select('plano_id,verba') : Promise.resolve({ data: [] })
  ]);
  planoVerbas = new Map((rv.error ? [] : (rv.data || [])).map(x => [x.plano_id, Number(x.verba)]));
  pilaresEditoriais = rpe.error ? [] : (rpe.data || []);
  planos = rp.error ? [] : (rp.data || []);
  projetoMembros = rm.error ? [] : (rm.data || []);
  pjMeus = rmeus.error ? [] : (rmeus.data || []);
  pjMeusErro = rmeus.error ? mensagemErro(rmeus.error) : '';
}

// ---------------------------------------------------------------------------
// Dias úteis (segunda a sexta)
// ---------------------------------------------------------------------------
function pjDiasUteis(de, ate) {
  let n = 0;
  for (let d = pjDia(de); d <= ate; d.setDate(d.getDate() + 1)) { const w = d.getDay(); if (w !== 0 && w !== 6) n++; }
  return n;
}
function pjSomarDiasUteis(de, n) {
  const d = pjDia(de);
  let restam = n;
  while (restam > 0) { d.setDate(d.getDate() + 1); const w = d.getDay(); if (w !== 0 && w !== 6) restam--; }
  return pjFimDoDia(d);
}

// ---------------------------------------------------------------------------
// Cálculo do cronograma e da previsão de estouro
// ---------------------------------------------------------------------------
function pjTarefasDo(projetoId) { return tarefas.filter(t => t.projetoId === projetoId); }

// Horas que faltam numa atividade com tempo previsto (pelo total do job, sem ficar negativo)
function pjRestante(t) {
  if (t.tarefaPaiId || !(Number(t.tempo_estimado) > 0)) return 0;
  return Math.max(0, Number(t.tempo_estimado) - horasParaEstimativa(t));
}

function pjCronograma(p) {
  const agora = new Date();
  const hoje = pjDia(agora);
  const doProj = pjTarefasDo(p.id);
  const abertas = doProj.filter(t => t.status !== 'Concluído');
  const ini = p.dataInicio ? dataDeISO(p.dataInicio) : null;
  const fim = p.dataFim ? pjFimDoDia(dataDeISO(p.dataFim)) : null;
  const sugerido = periodoProjeto(p.id);

  const naoIniciadas = abertas.filter(t => t.status === 'A Fazer' && !t.iniciadoEm && t.previsaoInicio && new Date(t.previsaoInicio) < agora);
  const alemDoFim = fim ? abertas.filter(t => terminoEsperado(t) > fim) : [];
  const atrasadas = abertas.filter(t => terminoEsperado(t) < agora);
  const maiorTermino = abertas.length ? new Date(Math.max(...abertas.map(t => terminoEsperado(t).getTime()))) : null;

  // Carga por pessoa: tudo o que ela ainda tem para fazer (em todos os projetos) até o fim deste
  const carga = [...new Set(abertas.map(t => t.colaboradorId))].map(id => {
    const dela = tarefas.filter(t => t.colaboradorId === id && t.status !== 'Concluído' && t.status !== 'Aprovação');
    const naJanela = fim ? dela.filter(t => t.projetoId === p.id || terminoEsperado(t) <= fim) : dela;
    const restante = naJanela.reduce((s, t) => s + pjRestante(t), 0);
    const noProjeto = dela.filter(t => t.projetoId === p.id).reduce((s, t) => s + pjRestante(t), 0);
    const capacidade = fim ? pjDiasUteis(hoje, fim) * PJ_HORAS_DIA : null;
    const terminaria = restante > 0 ? pjSomarDiasUteis(hoje, Math.ceil(restante / PJ_HORAS_DIA)) : null;
    return { id, restante, noProjeto, capacidade, terminaria };
  }).filter(c => c.noProjeto > 0).sort((a, b) => b.restante - a.restante);
  const sobrecarregadas = fim ? carga.filter(c => c.restante > c.capacidade) : [];
  const ultimaCarga = carga.reduce((m, c) => (c.terminaria && (!m || c.terminaria > m) ? c.terminaria : m), null);
  const previsao = [maiorTermino, ultimaCarga].filter(Boolean).reduce((m, d) => (!m || d > m ? d : m), null);

  const motivos = [];
  if (naoIniciadas.length) motivos.push(`${naoIniciadas.length} atividade(s) deveriam ter começado e ainda não foram iniciadas`);
  if (alemDoFim.length) motivos.push(`${alemDoFim.length} atividade(s) com término previsto depois do fim do projeto`);
  if (sobrecarregadas.length) motivos.push(`${sobrecarregadas.map(c => nomeUsuario(c.id)).join(', ')}: horas restantes maiores que o tempo até o fim do projeto`);
  if (atrasadas.length) motivos.push(`${atrasadas.length} atividade(s) com término previsto já vencido`);

  let selo;
  if (p.situacao === 'encerrado') selo = 'encerrado';
  else if (p.situacao === 'suspenso') selo = 'suspenso';
  else if (doProj.length && !abertas.length) selo = 'concluido';
  else if (!fim) selo = 'sem_datas';
  else if ((previsao && previsao > fim) || (abertas.length && agora > fim) || alemDoFim.length || sobrecarregadas.length) selo = 'estourado';
  else if (naoIniciadas.length || atrasadas.length || (previsao && pjDiasUteis(previsao, fim) <= 2)) selo = 'risco';
  else selo = 'no_prazo';
  if (selo === 'estourado' && abertas.length && agora > fim && !motivos.length) motivos.push('O fim do projeto já passou e ainda há atividades abertas');

  return { ini, fim, sugerido, doProj, abertas, naoIniciadas, alemDoFim, atrasadas, carga, sobrecarregadas, previsao, selo, motivos };
}

function pjSeloHtml(selo, grande = false) {
  const s = PJ_SELO[selo];
  return `<span class="inline-flex items-center gap-1 px-2 ${grande ? 'py-1 text-xs' : 'py-0.5 text-[10px]'} rounded border font-black uppercase whitespace-nowrap ${s.cls}">${s.icone} ${s.rotulo}</span>`;
}

function pjResumo(p) {
  const c = pjCronograma(p);
  const concluidas = c.doProj.filter(t => t.status === 'Concluído').length;
  const orcado = p.pilares.reduce((s, x) => s + Number(x.orcado || 0), 0);
  const gasto = p.pilares.reduce((s, x) => s + gastoDoPilar(x.id), 0);
  const emProducao = c.doProj.filter(t => t.status === 'Em Produção');
  return { c, concluidas, total: c.doProj.length, orcado, gasto, emProducao };
}

// ---------------------------------------------------------------------------
// Entrada
// ---------------------------------------------------------------------------
function pjAbrir() {
  const id = (location.hash.match(/^#projeto\/([\w-]{1,64})$/) || [])[1];
  const lista = pjModoParticipante() ? pjMeus : projetos;
  pjAtual = id && lista.some(p => p.id === id) ? id : null;
  const idPlano = (location.hash.match(/^#plano\/([\w-]{1,64})$/) || [])[1];
  pjPlanoAtual = !pjModoParticipante() && idPlano && planos.some(pl => pl.id === idPlano) ? idPlano : null;
  pjRenderizar();
}

function pjAbrirProjeto(id) {
  if (location.hash !== `#projeto/${id}`) history.pushState(null, '', `#projeto/${id}`);
  pjAtual = id;
  pjPlanoAtual = null;
  if (abaAtual !== 'projetos') navegarGestor('projetos');
  else { pjRenderizar(); window.scrollTo(0, 0); }
}

function pjVoltarLista() {
  if (location.hash.startsWith('#projeto/') || location.hash.startsWith('#plano/')) history.pushState(null, '', location.pathname + location.search);
  pjAtual = null;
  pjPlanoAtual = null;
  pjRenderizar();
  window.scrollTo(0, 0);
}

window.addEventListener('popstate', () => {
  if (!usuarioLogado) return;
  const id = (location.hash.match(/^#projeto\/([\w-]{1,64})$/) || [])[1];
  const idPlano = (location.hash.match(/^#plano\/([\w-]{1,64})$/) || [])[1];
  if ((id || idPlano) && abaPermitida('projetos')) {
    pjAtual = id || null; pjPlanoAtual = idPlano || null;
    if (abaAtual !== 'projetos') navegarGestor('projetos'); else pjRenderizar();
  } else if (abaAtual === 'projetos' && (pjAtual || pjPlanoAtual)) { pjAtual = null; pjPlanoAtual = null; pjRenderizar(); }
});

// Recarga automática (tempo-real.js): redesenha sem atrapalhar quem está digitando
function pjAoAtualizarDados() {
  const secao = pjEl('gestor-secao-projetos');
  if (!secao || secao.classList.contains('hidden')) return;
  const ativo = document.activeElement;
  if (ativo && secao.contains(ativo) && /INPUT|SELECT|TEXTAREA/.test(ativo.tagName)) return;
  pjRenderizar();
}

function pjRenderizar() {
  const secao = pjEl('gestor-secao-projetos');
  if (!secao || !usuarioLogado) return;
  if (pjModoParticipante()) {
    const m = pjAtual && pjMeus.find(x => x.id === pjAtual);
    secao.innerHTML = m ? pjHtmlPaginaParticipante(m) : pjHtmlListaParticipante();
    return;
  }
  const p = pjAtual && projetos.find(x => x.id === pjAtual);
  const pl = !p && pjPlanoAtual && planos.find(x => x.id === pjPlanoAtual);
  secao.innerHTML = p ? pjHtmlPagina(p) : (pl ? pjHtmlPlano(pl) : pjHtmlLista());
}

// ---------------------------------------------------------------------------
// Lista de projetos por plano
// ---------------------------------------------------------------------------
function pjFiltrar(campo, valor) { pjFiltro[campo] = valor; pjRenderizar(); }
function pjBuscar(valor) {
  pjFiltro.busca = valor;
  clearTimeout(pjBuscar.t);
  pjBuscar.t = setTimeout(() => { pjRenderizar(); const b = pjEl('pjBusca'); if (b) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } }, 200);
}

function pjHtmlLista() {
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const termos = norm(pjFiltro.busca).split(/\s+/).filter(Boolean);
  const visiveis = projetos.filter(p => {
    if (pjFiltro.plano !== 'todos' && (p.planoId || 'sem') !== pjFiltro.plano) return false;
    if (pjFiltro.situacao === 'ativos' && p.situacao !== 'ativo') return false;
    if (pjFiltro.situacao === 'encerrados' && p.situacao === 'ativo') return false;
    return termos.every(x => norm(p.nome).includes(x));
  });
  const resumos = new Map(visiveis.map(p => [p.id, pjResumo(p)]));
  // Centros de custo (despesas operacionais) não têm cronograma: ficam fora da contagem de prazo
  const comPrazo = visiveis.filter(p => !pjEhCentroDeCusto(p));
  const conta = selo => comPrazo.filter(p => resumos.get(p.id).c.selo === selo).length;
  const tile = (rotulo, valor, detalhe, cor) => `
    <div class="bg-white rounded-xl border border-neutral-200 border-l-4 p-3" style="border-left-color:${cor}">
      <p class="text-[10px] uppercase font-bold text-neutral-500 tracking-wider">${rotulo}</p>
      <p class="text-2xl font-black text-neutral-900 leading-tight mt-1">${valor}</p>
      <p class="text-[10px] text-neutral-500">${detalhe}</p>
    </div>`;

  const grupos = [...planos.map(pl => ({ id: pl.id, nome: pl.nome, tipo: pl.tipo })), { id: 'sem', nome: 'Sem plano', tipo: null }]
    .map(g => ({ ...g, itens: visiveis.filter(p => (p.planoId || 'sem') === g.id) }))
    // Plano recém-criado (sem projetos) continua aparecendo, para abrir e cadastrar
    .filter(g => g.itens.length || (g.id !== 'sem' && !termos.length && (pjFiltro.plano === 'todos' || pjFiltro.plano === g.id)));

  const sel = 'border border-neutral-300 rounded p-1.5 text-xs font-medium outline-none focus:ring-1 focus:ring-red-600 bg-white';
  const valores = pjVeValores();
  const emTabela = valores && pjFiltro.visao === 'tabela';
  const botaoVisao = (v, rot) => `<button type="button" onclick="pjMudarVisao('${v}')" aria-pressed="${pjFiltro.visao === v}"
    class="px-3 py-1.5 text-xs font-bold ${pjFiltro.visao === v ? 'bg-red-600 text-white' : 'bg-white text-neutral-700 hover:bg-neutral-100'}">${rot}</button>`;
  return `
    <div class="glass-card rounded-xl border border-neutral-200 p-4 space-y-3">
      <div class="flex flex-wrap justify-between items-start gap-3">
        <div>
          <h2 class="text-lg font-black text-neutral-900">Projetos${valores ? ' e orçamento' : ''}</h2>
          <p class="text-xs text-neutral-500">Cada projeto tem uma página com cronograma, atividades, equipe, orçamento e indicadores.${valores ? ' Verba, frentes de trabalho e despesas ficam em cada projeto; aqui você vê o total.' : ''}</p>
        </div>
        ${pode('projetos.inserir') ? `<div class="flex flex-wrap gap-2">
          <button type="button" onclick="pjAbrirFormPlano(null)" class="px-3 py-1.5 border border-neutral-300 hover:bg-neutral-100 rounded text-xs font-bold">+ Novo plano</button>
          <button type="button" onclick="abrirModalNovoProjeto()" class="px-3 py-1.5 bg-black hover:bg-neutral-800 text-white rounded text-xs font-bold">+ Novo projeto</button></div>` : ''}
      </div>
      <div class="flex flex-wrap items-end gap-3">
        <label class="text-[11px] font-bold uppercase text-neutral-600">Plano<br>
          <select class="${sel} mt-1" onchange="pjFiltrar('plano', this.value)">
            <option value="todos">Todos os planos</option>
            ${planos.map(pl => `<option value="${pjAttr(pl.id)}" ${pjFiltro.plano === pl.id ? 'selected' : ''}>${escaparHtml(pl.nome)}</option>`).join('')}
            ${projetos.some(p => !p.planoId) ? `<option value="sem" ${pjFiltro.plano === 'sem' ? 'selected' : ''}>Sem plano</option>` : ''}
          </select></label>
        <label class="text-[11px] font-bold uppercase text-neutral-600">Situação<br>
          <select class="${sel} mt-1" onchange="pjFiltrar('situacao', this.value)">
            <option value="ativos" ${pjFiltro.situacao === 'ativos' ? 'selected' : ''}>Ativos</option>
            <option value="encerrados" ${pjFiltro.situacao === 'encerrados' ? 'selected' : ''}>Suspensos e encerrados</option>
            <option value="todos" ${pjFiltro.situacao === 'todos' ? 'selected' : ''}>Todos</option>
          </select></label>
        <label class="text-[11px] font-bold uppercase text-neutral-600 flex-1 min-w-[12rem]">Buscar<br>
          <input id="pjBusca" type="search" value="${pjAttr(pjFiltro.busca)}" oninput="pjBuscar(this.value)" placeholder="Nome do projeto" class="${sel} mt-1 w-full"></label>
        ${valores ? `<div class="text-[11px] font-bold uppercase text-neutral-600">Exibir<br>
          <div class="mt-1 inline-flex rounded border border-neutral-300 overflow-hidden" role="group" aria-label="Forma de exibir os projetos">
            ${botaoVisao('cartoes', 'Cartões')}${botaoVisao('tabela', 'Tabela financeira')}</div></div>` : ''}
      </div>
    </div>
    ${valores ? pjHtmlResumoFinanceiro(visiveis) : ''}

    <div class="grid grid-cols-2 md:grid-cols-5 gap-3">
      ${tile('Projetos', comPrazo.length, visiveis.length > comPrazo.length ? `e ${visiveis.length - comPrazo.length} centro(s) de custo` : 'no filtro escolhido', '#18181b')}
      ${tile('No prazo', conta('no_prazo'), 'previsão dentro do fim', REL_COR.bom)}
      ${tile('Em risco', conta('risco'), 'atrasos ou folga curta', REL_COR.alerta)}
      ${tile('Estourados', conta('estourado'), 'previsão depois do fim', REL_COR.critico)}
      ${tile('Sem datas', conta('sem_datas'), 'defina início e fim', '#a1a1aa')}
    </div>
    ${valores ? pjHtmlEstouros(visiveis) : ''}
    ${pjHtmlPontosAtencao(visiveis)}
    ${valores ? pjHtmlOrcamentoPorPlano() : ''}

    ${grupos.map(g => `
      <section class="space-y-3">
        <div class="flex flex-wrap items-end justify-between gap-2 border-b-2 border-neutral-900 pb-1">
          <h3 class="text-base font-black uppercase tracking-wide text-neutral-900">${escaparHtml(g.nome)}</h3>
          ${g.tipo ? `<span class="flex flex-wrap items-center gap-3"><span class="text-[11px] font-bold text-neutral-500">Plano ${PJ_TIPOS_PLANO[g.tipo]} · ${g.itens.length} ${g.tipo === 'digital' ? 'programa(s)' : g.tipo === 'operacional' ? 'centro(s) de custo' : 'projeto(s)'}${valores && pjVerbaPlano(g.id) != null ? ` · verba ${formatarMoeda(pjVerbaPlano(g.id))}` : ''}</span>
            <button type="button" onclick="pjAbrirPlano('${g.id}')" class="px-2.5 py-1 border border-neutral-300 rounded text-[11px] font-bold hover:bg-neutral-100">Abrir plano →</button></span>` : ''}
        </div>
        ${!g.itens.length ? `<p class="text-xs text-neutral-400">Nenhum ${g.tipo === 'digital' ? 'programa' : g.tipo === 'operacional' ? 'centro de custo' : 'projeto'} ainda. Use "Abrir plano" para cadastrar.</p>`
          : emTabela ? pjHtmlTabelaFinanceira(g.itens)
          : `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">${g.itens.map(p => g.tipo === 'operacional' ? pjHtmlCartaoCusto(p, resumos.get(p.id)) : pjHtmlCartao(p, resumos.get(p.id))).join('')}</div>`}
      </section>`).join('') || '<p class="text-xs text-neutral-400 py-6 text-center">Nenhum projeto no filtro escolhido.</p>'}
    ${valores ? pjHtmlRealocacoes() : ''}`;
}

function pjMudarVisao(v) {
  pjFiltro.visao = v;
  try { localStorage.setItem('universal-pj-visao', v); } catch (e) { /* navegador sem armazenamento */ }
  pjRenderizar();
}

// Totais de dinheiro dos projetos da lista (respeita os filtros de plano, situação e busca)
function pjTotaisFinanceiros(lista) {
  const f = lista.map(pjFinanceiro);
  const soma = k => f.reduce((s, x) => s + x[k], 0);
  let deficit = 0, estourados = 0;
  lista.forEach(p => p.pilares.forEach(pil => {
    const orcado = Number(pil.orcado || 0), gasto = gastoDoPilar(pil.id);
    if (gasto > orcado && !(orcado === 0 && pjSemVerba(p.id))) { deficit += gasto - orcado; estourados++; }
  }));
  return { orcado: soma('orcado'), gasto: soma('gasto'), aberto: soma('aberto'), deficit, estourados };
}

function pjHtmlResumoFinanceiro(lista) {
  const t = pjTotaisFinanceiros(lista);
  const pct = t.orcado > 0 ? (t.gasto / t.orcado) * 100 : null;
  const saldo = t.orcado - t.gasto;
  const tile = (rotulo, valor, detalhe, cor) => `
    <div class="bg-white rounded-xl border border-neutral-200 border-l-4 p-3 min-w-0" style="border-left-color:${cor}">
      <p class="text-[10px] uppercase font-bold text-neutral-500 tracking-wider">${rotulo}</p>
      <p class="text-lg font-black text-neutral-900 leading-tight mt-1 break-words">${valor}</p>
      <p class="text-[10px] text-neutral-500">${detalhe}</p>
    </div>`;
  return `
    <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3" aria-label="Resumo financeiro dos projetos da lista">
      ${tile('Verba alocada', formatarMoeda(t.orcado), `nas frentes de trabalho de ${lista.length} projeto(s)`, '#3b82f6')}
      ${tile('Gasto', formatarMoeda(t.gasto), 'pagamentos e lançamentos', '#ef4444')}
      ${tile('A pagar', formatarMoeda(t.aberto), 'parcelas de compras em aberto', '#f59e0b')}
      ${tile('Saldo', formatarMoeda(saldo), saldo < 0 ? 'gasto acima da verba alocada' : 'verba alocada menos o gasto', saldo < 0 ? REL_COR.critico : '#10b981')}
      ${tile('Executado', pct == null ? '—' : `${pct.toFixed(1).replace('.', ',')}%`, 'do total alocado', '#a855f7')}
      ${tile('Frentes de Trabalho estouradas', t.estourados, t.estourados ? `${formatarMoeda(t.deficit)} acima da verba` : 'nenhum estouro', t.estourados ? REL_COR.critico : '#a1a1aa')}
    </div>`;
}

// Pilares com gasto acima da verba (planos sem verba prévia não contam)
function pjHtmlEstouros(lista) {
  const itens = [];
  lista.forEach(p => p.pilares.forEach(pil => {
    const orcado = Number(pil.orcado || 0), gasto = gastoDoPilar(pil.id);
    if (gasto > orcado && !(orcado === 0 && pjSemVerba(p.id))) itens.push({ p, pil, orcado, gasto, deficit: gasto - orcado });
  }));
  if (!itens.length) return '';
  itens.sort((a, b) => b.deficit - a.deficit);
  return `
    <details class="bg-white rounded-xl border-2 border-red-600 p-4" open>
      <summary class="cursor-pointer select-none flex flex-wrap justify-between items-center gap-2">
        <span class="text-sm font-black text-red-700">▲ Frentes de Trabalho com gasto acima da verba</span>
        <span class="text-[11px] text-neutral-700"><strong>${itens.length}</strong> frente(s) de trabalho · <strong class="text-red-700">${formatarMoeda(itens.reduce((s, x) => s + x.deficit, 0))}</strong> acima</span>
      </summary>
      <div class="overflow-x-auto custom-scrollbar mt-3"><table class="w-full text-left text-[11px] text-neutral-700">
        <thead class="text-[10px] uppercase text-neutral-500 border-b border-neutral-200"><tr>
          <th class="py-1.5 pr-2">Projeto</th><th class="py-1.5 pr-2">Frente de Trabalho</th><th class="py-1.5 pr-2 text-right">Verba</th><th class="py-1.5 pr-2 text-right">Gasto</th><th class="py-1.5 pr-2 text-right">Acima</th><th class="py-1.5 text-right"></th></tr></thead>
        <tbody class="divide-y divide-neutral-100">${itens.map(x => `
          <tr>
            <td class="py-1.5 pr-2"><button type="button" onclick="pjAbrirProjeto('${x.p.id}')" class="font-bold text-neutral-900 hover:text-red-600 hover:underline text-left">${escaparHtml(x.p.nome)}</button></td>
            <td class="py-1.5 pr-2">${escaparHtml(x.pil.nome)}</td>
            <td class="py-1.5 pr-2 text-right whitespace-nowrap">${formatarMoeda(x.orcado)}</td>
            <td class="py-1.5 pr-2 text-right whitespace-nowrap">${formatarMoeda(x.gasto)}</td>
            <td class="py-1.5 pr-2 text-right whitespace-nowrap font-bold text-red-700">${formatarMoeda(x.deficit)}${x.orcado > 0 ? ` <span class="font-semibold">(${((x.deficit / x.orcado) * 100).toFixed(0)}%)</span>` : ''}</td>
            <td class="py-1.5 text-right whitespace-nowrap">${pode('projetos.alterar') ? `<button type="button" onclick="pjEditarPilar('${x.p.id}', '${x.pil.id}')" class="text-[11px] font-bold text-neutral-700 hover:underline">Ajustar verba</button>` : ''}</td>
          </tr>`).join('')}</tbody></table></div>
    </details>`;
}

// Tabela financeira de um grupo de projetos: verba, gasto, a pagar, saldo e % por projeto
function pjHtmlTabelaFinanceira(lista) {
  const th = 'py-2 pr-3';
  const linhas = lista.map(p => {
    const f = pjFinanceiro(p);
    const pct = f.orcado > 0 ? (f.gasto / f.orcado) * 100 : null;
    const semVerba = f.semVerba && !f.orcado;
    return `
      <tr class="hover:bg-neutral-50 align-top">
        <td class="${th}"><button type="button" onclick="pjAbrirProjeto('${p.id}')" class="font-bold text-neutral-900 hover:text-red-600 hover:underline text-left">${escaparHtml(p.nome)}</button>
          <div class="text-[10px] text-neutral-500">${p.pilares.length ? p.pilares.map(x => escaparHtml(x.nome)).join(' · ') : '<span class="text-amber-700 font-bold">nenhuma frente de trabalho</span>'}${p.situacao !== 'ativo' ? ` · ${PJ_SITUACOES[p.situacao] || p.situacao}` : ''}</div></td>
        <td class="${th} text-right whitespace-nowrap">${semVerba ? '<span class="text-neutral-400">sem verba</span>' : formatarMoeda(f.orcado)}</td>
        <td class="${th} text-right whitespace-nowrap font-bold">${formatarMoeda(f.gasto)}</td>
        <td class="${th} text-right whitespace-nowrap">${f.aberto ? formatarMoeda(f.aberto) : '—'}</td>
        <td class="${th} text-right whitespace-nowrap font-bold ${semVerba ? 'text-neutral-400' : f.saldo < 0 ? 'text-red-700' : 'text-emerald-700'}">${semVerba ? '—' : formatarMoeda(f.saldo)}</td>
        <td class="${th} text-right whitespace-nowrap min-w-[6rem]">${pct == null ? '—' : `${pct.toFixed(0)}%
          <div class="mt-1 h-1.5 rounded bg-neutral-100 overflow-hidden"><div class="h-full ${pct > 100 ? 'bg-red-600' : 'bg-neutral-600'}" style="width:${Math.min(100, pct)}%"></div></div>`}</td>
        <td class="py-2 text-right whitespace-nowrap">
          ${pode('projetos.inserir') ? `<button type="button" onclick="abrirModalNovoPilar('${p.id}')" class="text-[11px] font-bold text-neutral-700 hover:underline">+ Frente de Trabalho</button>` : ''}
          <button type="button" onclick="pjAbrirOrcamentoDoProjeto('${p.id}')" class="ml-2 text-[11px] font-bold text-red-700 hover:underline">Orçamento →</button></td>
      </tr>`;
  }).join('');
  const t = pjTotaisFinanceiros(lista);
  return `
    <div class="bg-white rounded-xl border border-neutral-200 overflow-x-auto custom-scrollbar">
      <table class="w-full text-left text-xs text-neutral-700">
        <thead class="text-[10px] uppercase text-neutral-500 border-b border-neutral-200"><tr>
          <th class="${th} pl-3">Projeto e frentes de trabalho</th><th class="${th} text-right">Verba</th><th class="${th} text-right">Gasto</th><th class="${th} text-right">A pagar</th><th class="${th} text-right">Saldo</th><th class="${th} text-right">Executado</th><th class="py-2 pr-3"></th></tr></thead>
        <tbody class="divide-y divide-neutral-100 [&_td:first-child]:pl-3 [&_td:last-child]:pr-3">${linhas}</tbody>
        <tfoot class="font-bold border-t-2 border-neutral-300 text-neutral-900"><tr>
          <td class="${th} pl-3">Total</td><td class="${th} text-right whitespace-nowrap">${formatarMoeda(t.orcado)}</td><td class="${th} text-right whitespace-nowrap">${formatarMoeda(t.gasto)}</td>
          <td class="${th} text-right whitespace-nowrap">${formatarMoeda(t.aberto)}</td><td class="${th} text-right whitespace-nowrap">${formatarMoeda(t.orcado - t.gasto)}</td>
          <td class="${th} text-right">${t.orcado ? `${((t.gasto / t.orcado) * 100).toFixed(0)}%` : '—'}</td><td></td></tr></tfoot>
      </table>
    </div>`;
}

// Abre a página do projeto já na parte de orçamento
function pjAbrirOrcamentoDoProjeto(id) {
  pjAbrirProjeto(id);
  setTimeout(() => { const s = pjEl('pj-sec-orcamento'); if (s) s.scrollIntoView({ behavior: 'smooth' }); }, 80);
}

// Trilha de realocações de verba entre pilares (antes ficava em Orçamento & Budget)
function pjHtmlRealocacoes() {
  if (typeof realocacoes === 'undefined' || !realocacoes.length) return '';
  const total = realocacoes.reduce((s, r) => s + Number(r.valor || 0), 0);
  return `
    <details class="bg-white rounded-xl border border-neutral-200 p-4">
      <summary class="cursor-pointer select-none flex flex-wrap justify-between items-center gap-2">
        <span class="text-sm font-black text-neutral-900">Realocações de verba</span>
        <span class="text-[11px] text-neutral-600">${realocacoes.length} transferência(s) · ${formatarMoeda(total)}</span>
      </summary>
      <div class="overflow-x-auto custom-scrollbar mt-3 max-h-96"><table class="w-full text-left text-[11px] text-neutral-700">
        <thead class="text-[10px] uppercase text-neutral-500 border-b border-neutral-200"><tr>
          <th class="py-1.5 pr-2">Data</th><th class="py-1.5 pr-2">Origem</th><th class="py-1.5 pr-2">Destino</th><th class="py-1.5 pr-2">Motivo</th><th class="py-1.5 text-right">Valor</th></tr></thead>
        <tbody class="divide-y divide-neutral-100">${realocacoes.map(r => `
          <tr><td class="py-1.5 pr-2 whitespace-nowrap">${escaparHtml(r.dataHora)}</td><td class="py-1.5 pr-2">${escaparHtml(r.origem)}</td>
            <td class="py-1.5 pr-2">${escaparHtml(r.destino)}</td><td class="py-1.5 pr-2">${escaparHtml(r.motivo)}</td>
            <td class="py-1.5 text-right whitespace-nowrap font-bold">${formatarMoeda(r.valor)}</td></tr>`).join('')}</tbody></table></div>
    </details>`;
}

// Atrasadas e entregas dos próximos 7 dias nos projetos da lista (antes ficava em Orçamento & Budget)
function pjHtmlPontosAtencao(lista) {
  const ids = new Set(lista.map(p => p.id));
  const agora = new Date(), limite = pjFimDoDia(new Date(Date.now() + 7 * 86400000));
  const itens = tarefas.filter(t => ids.has(t.projetoId) && t.status !== 'Concluído' && terminoEsperado(t) <= limite)
    .sort((a, b) => terminoEsperado(a) - terminoEsperado(b));
  if (!itens.length) return '';
  const atrasadas = itens.filter(t => terminoEsperado(t) < agora).length;
  const nomeProj = id => (projetos.find(p => p.id === id) || {}).nome || '';
  const max = 12;
  return `
    <details class="bg-white rounded-xl border border-neutral-200 p-4" ${atrasadas ? 'open' : ''}>
      <summary class="cursor-pointer select-none flex flex-wrap justify-between items-center gap-2">
        <span class="text-sm font-black text-neutral-900">Pontos de atenção</span>
        <span class="text-[11px] text-neutral-600"><strong class="${atrasadas ? 'text-red-700' : 'text-neutral-900'}">${atrasadas} atrasada(s)</strong> · ${itens.length - atrasadas} vencendo em até 7 dias</span>
      </summary>
      <ul class="mt-3 divide-y divide-neutral-100 text-[11px]">${itens.slice(0, max).map(t => {
        const atrasada = terminoEsperado(t) < agora;
        return `<li class="py-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span class="min-w-0"><button type="button" onclick="abrirDetalheTarefa('${t.id}')" class="font-bold text-neutral-900 hover:text-red-600 hover:underline text-left">${escaparHtml(t.titulo)}</button>
            <span class="text-neutral-500"> · ${escaparHtml(nomeProj(t.projetoId))} · ${escaparHtml(nomeUsuario(t.colaboradorId))}</span></span>
          <span class="flex items-center gap-2 whitespace-nowrap">${badgeStatus(t.status)}<strong class="${atrasada ? 'text-red-700' : 'text-neutral-800'}">${atrasada ? '▲ ' : ''}${textoTerminoEsperado(t)}</strong></span>
        </li>`;
      }).join('')}</ul>
      ${itens.length > max ? `<p class="text-[10px] text-neutral-500 mt-2">E mais ${itens.length - max}. Abra o projeto ou o Kanban para ver todas.</p>` : ''}
    </details>`;
}

// Valores de um centro de custo (ou de qualquer projeto): orçado, gasto, compras em aberto e saldo
function pjFinanceiro(p) {
  const orcado = p.pilares.reduce((s, x) => s + Number(x.orcado || 0), 0);
  const gasto = p.pilares.reduce((s, x) => s + gastoDoPilar(x.id), 0);
  const aberto = typeof cmpAbertoDoPilar === 'function' ? p.pilares.reduce((s, x) => s + cmpAbertoDoPilar(x.id), 0) : 0;
  const lancamentos = gastos.filter(g => g.projetoId === p.id).length;
  return { orcado, gasto, aberto, saldo: orcado - gasto, lancamentos, semVerba: pjSemVerba(p.id) };
}

function pjHtmlCartaoCusto(p) {
  const f = pjFinanceiro(p);
  const pct = f.orcado > 0 ? Math.round((f.gasto / f.orcado) * 100) : null;
  return `
    <button type="button" onclick="pjAbrirProjeto('${p.id}')" class="text-left bg-white rounded-xl border border-neutral-200 hover:border-neutral-900 hover:shadow-md transition p-4 space-y-2.5 min-w-0">
      <div class="flex justify-between items-start gap-2">
        <h4 class="text-sm font-black text-neutral-900 break-words min-w-0">${escaparHtml(p.nome)}</h4>
        <span class="shrink-0 px-2 py-0.5 rounded border text-[10px] font-black uppercase ${p.situacao === 'ativo' ? 'border-neutral-300 text-neutral-600' : 'border-neutral-300 text-neutral-400'}">${f.semVerba && !f.orcado ? 'Sem verba prévia' : 'Com verba'}</span>
      </div>
      <p class="text-xl font-black text-neutral-900">${formatarMoeda(f.gasto)} <span class="text-[11px] font-semibold text-neutral-500">gasto${f.orcado ? ` de ${formatarMoeda(f.orcado)}` : ''}</span></p>
      ${pct != null ? `<div class="h-1.5 rounded bg-neutral-100 overflow-hidden"><div class="h-full ${pct > 100 ? 'bg-red-600' : 'bg-neutral-600'}" style="width:${Math.min(100, pct)}%"></div></div>` : ''}
      <div class="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-neutral-600">
        <span>${f.lancamentos} lançamento(s)</span>
        ${f.aberto ? `<span class="font-bold text-amber-700">${formatarMoeda(f.aberto)} a pagar</span>` : ''}
        ${p.descricao ? `<span class="text-neutral-400 truncate max-w-full">${escaparHtml(p.descricao)}</span>` : ''}
      </div>
    </button>`;
}

function pjHtmlCartao(p, r) {
  const c = r.c;
  const pct = r.total ? Math.round((r.concluidas / r.total) * 100) : 0;
  const pctOrc = r.orcado > 0 ? Math.round((r.gasto / r.orcado) * 100) : null;
  const datas = c.ini || c.fim
    ? `${pjData(c.ini)} → ${pjData(c.fim)}`
    : `<span class="text-amber-700 font-bold">Defina as datas</span>${c.sugerido.fim ? ` <span class="text-neutral-400">(atividades: ${pjData(c.sugerido.inicio)} → ${pjData(c.sugerido.fim)})</span>` : ''}`;
  return `
    <button type="button" onclick="pjAbrirProjeto('${p.id}')" class="text-left bg-white rounded-xl border border-neutral-200 hover:border-neutral-900 hover:shadow-md transition p-4 space-y-2.5 min-w-0">
      <div class="flex justify-between items-start gap-2">
        <h4 class="text-sm font-black text-neutral-900 break-words min-w-0">${escaparHtml(p.nome)}</h4>
        ${pjSeloHtml(c.selo)}
      </div>
      <p class="text-[11px] text-neutral-600">${datas}</p>
      <div>
        <div class="flex justify-between text-[10px] font-bold text-neutral-600 mb-1"><span>Atividades concluídas</span><span>${r.concluidas}/${r.total} (${pct}%)</span></div>
        <div class="h-1.5 rounded bg-neutral-100 overflow-hidden"><div class="h-full bg-neutral-900" style="width:${pct}%"></div></div>
      </div>
      ${pctOrc != null ? `<div>
        <div class="flex justify-between text-[10px] font-bold text-neutral-600 mb-1"><span>Orçamento consumido</span><span>${formatarMoeda(r.gasto)} de ${formatarMoeda(r.orcado)} (${pctOrc}%)</span></div>
        <div class="h-1.5 rounded bg-neutral-100 overflow-hidden"><div class="h-full ${pctOrc > 100 ? 'bg-red-600' : 'bg-neutral-500'}" style="width:${Math.min(100, pctOrc)}%"></div></div>
      </div>` : ''}
      <div class="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-neutral-600">
        <span>${c.abertas.length} em aberto</span>
        ${c.atrasadas.length ? `<span class="font-bold text-red-700">▲ ${c.atrasadas.length} atrasada(s)</span>` : ''}
        ${r.emProducao.length ? `<span class="font-bold text-red-700">● ${r.emProducao.map(t => escaparHtml(nomeUsuario(t.colaboradorId))).join(', ')} em produção</span>` : ''}
      </div>
    </button>`;
}

// ---------------------------------------------------------------------------
// Página do projeto
// ---------------------------------------------------------------------------
function pjHtmlPaginaCusto(p) {
  const pl = pjPlanoDe(p);
  const f = pjFinanceiro(p);
  const tile = (rotulo, valor, detalhe, cor = null) => `
    <div class="bg-white rounded-xl border border-neutral-200 p-3 ${cor ? 'border-l-4' : ''}" ${cor ? `style="border-left-color:${cor}"` : ''}>
      <p class="text-[10px] uppercase font-bold text-neutral-500 tracking-wider">${rotulo}</p>
      <p class="text-xl font-black text-neutral-900 leading-tight mt-1">${valor}</p>
      <p class="text-[10px] text-neutral-500">${detalhe}</p>
    </div>`;
  return `
    <button type="button" onclick="pjAbrirPlano('${p.planoId}')" class="text-xs font-bold text-neutral-600 hover:text-red-600">← ${escaparHtml(pl ? pl.nome : 'Plano')}</button>
    <div class="glass-card rounded-xl border border-neutral-200 p-4 space-y-2">
      <div class="flex flex-wrap justify-between items-start gap-3">
        <div class="min-w-0">
          <p class="text-[10px] uppercase font-bold text-neutral-500 tracking-wider">Centro de custo · ${pl ? escaparHtml(pl.nome) : ''} · ${PJ_SITUACOES[p.situacao] || 'Ativo'}</p>
          <h2 class="text-xl font-black text-neutral-900 break-words">${escaparHtml(p.nome)}</h2>
          ${p.descricao ? `<p class="text-xs text-neutral-600 mt-1">${escaparHtml(p.descricao)}</p>` : ''}
        </div>
        ${pode('projetos.alterar') ? `<button type="button" onclick="pjAbrirEdicao('${p.id}')" class="px-3 py-1.5 border border-neutral-300 rounded text-xs font-bold hover:bg-neutral-100">Editar centro de custo</button>` : ''}
      </div>
    </div>
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
      ${tile('Gasto', formatarMoeda(f.gasto), `${f.lancamentos} lançamento(s)`, '#ef4444')}
      ${tile('Verba', f.orcado ? formatarMoeda(f.orcado) : 'Sem verba prévia', f.orcado ? `${Math.round((f.gasto / f.orcado) * 100)}% consumido` : 'despesas lançadas conforme surgem', '#3b82f6')}
      ${tile('A pagar', formatarMoeda(f.aberto), 'parcelas de compras em aberto', '#f59e0b')}
      ${tile('Saldo', f.orcado ? formatarMoeda(f.saldo) : '—', f.orcado ? (f.saldo < 0 ? 'acima da verba' : 'disponível') : 'sem verba definida', f.orcado && f.saldo < 0 ? REL_COR.critico : '#10b981')}
    </div>
    ${podeAlgum('orcamento.ver', 'projetos.ver', 'compras.ver') ? pjHtmlOrcamento(p) : ''}
    <section id="pj-sec-docs" class="scroll-mt-24 space-y-2 pb-6">${pjTitulo('Documentos', 'Contratos, propostas ou o detalhamento (PDF)')}${typeof paBlocoProjeto === 'function' ? (paBlocoProjeto(p) || '<p class="text-xs text-neutral-400">Nenhum PDF anexado.</p>') : ''}
      ${pode('projetos.excluir') ? `<div class="pt-4 text-right"><button type="button" onclick="pjExcluirProjeto('${p.id}')" class="text-[11px] font-bold text-red-700 hover:underline">Excluir centro de custo…</button>
        <p class="text-[10px] text-neutral-500">Só é possível excluir sem gastos ou compras. Para deixar de usar mantendo o histórico, use a situação "Encerrado".</p></div>` : ''}</section>`;
}

function pjHtmlPagina(p) {
  if (pjEhCentroDeCusto(p)) return pjHtmlPaginaCusto(p);
  const r = pjResumo(p);
  const c = r.c;
  const plano = planos.find(pl => pl.id === p.planoId);
  const verHoras = pode('atividades.ver_horas_previstas');
  // A seção aparece mesmo sem frentes de trabalho: é nela que se cadastra a primeira
  const verFinanceiro = podeAlgum('orcamento.ver', 'projetos.ver', 'compras.ver');
  const horasFeitas = c.doProj.reduce((s, t) => s + Number(t.tempo_gasto || 0), 0);
  const horasPrevistas = c.doProj.reduce((s, t) => s + Number(t.tempo_estimado || 0), 0);
  const pessoas = new Set([...c.doProj.map(t => t.colaboradorId), ...horasPorExecutor(c.doProj).keys()]);
  const secoes = [['pj-sec-cronograma', 'Cronograma'], ['pj-sec-atividades', 'Atividades'], ['pj-sec-equipe', 'Equipe'],
    ...(verFinanceiro ? [['pj-sec-orcamento', 'Orçamento e despesas']] : []), ['pj-sec-kpis', 'Indicadores'], ['pj-sec-docs', 'Documentos']];
  const tile = (rotulo, valor, detalhe, cor = null) => `
    <div class="bg-white rounded-xl border border-neutral-200 p-3 ${cor ? 'border-l-4' : ''}" ${cor ? `style="border-left-color:${cor}"` : ''}>
      <p class="text-[10px] uppercase font-bold text-neutral-500 tracking-wider">${rotulo}</p>
      <p class="text-xl font-black text-neutral-900 leading-tight mt-1">${valor}</p>
      <p class="text-[10px] text-neutral-500">${detalhe}</p>
    </div>`;

  return `
    <button type="button" onclick="pjVoltarLista()" class="text-xs font-bold text-neutral-600 hover:text-red-600">← Todos os projetos</button>

    <div class="glass-card rounded-xl border border-neutral-200 p-4 space-y-3">
      <div class="flex flex-wrap justify-between items-start gap-3">
        <div class="min-w-0">
          <p class="text-[10px] uppercase font-bold text-neutral-500 tracking-wider">${plano ? `${escaparHtml(plano.nome)} · Plano ${PJ_TIPOS_PLANO[plano.tipo]}` : 'Sem plano'} · ${PJ_SITUACOES[p.situacao] || 'Ativo'}</p>
          <h2 class="text-xl font-black text-neutral-900 break-words">${escaparHtml(p.nome)}</h2>
          ${p.descricao && !(plano && plano.tipo === 'digital') ? `<p class="text-xs text-neutral-600 mt-0.5 whitespace-pre-line">${escaparHtml(p.descricao)}</p>` : ''}
          <p class="text-xs text-neutral-600 mt-0.5">
            ${c.ini || c.fim ? `Início <strong class="text-neutral-900">${pjData(c.ini)}</strong> · Fim <strong class="text-neutral-900">${pjData(c.fim)}</strong>` : '<strong class="text-amber-700">Datas do projeto não definidas.</strong>'}
            ${c.previsao && c.selo !== 'concluido' ? ` · Previsão de término <strong class="${c.fim && c.previsao > c.fim ? 'text-red-700' : 'text-neutral-900'}">${pjData(c.previsao)}</strong>` : ''}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          ${pjSeloHtml(c.selo, true)}
          ${pode('projetos.alterar') ? (plano && plano.tipo === 'digital'
            ? `<button type="button" onclick="pjAbrirFormPrograma('${p.planoId}', '${p.id}')" class="px-3 py-1.5 border border-neutral-300 rounded text-xs font-bold hover:bg-neutral-100">Editar programa</button>`
            : `<button type="button" onclick="pjAbrirEdicao('${p.id}')" class="px-3 py-1.5 border border-neutral-300 rounded text-xs font-bold hover:bg-neutral-100">Editar projeto</button>`) : ''}
          ${verFinanceiro ? `<button type="button" onclick="document.getElementById('pj-sec-orcamento').scrollIntoView({behavior:'smooth'})" class="px-3 py-1.5 border border-neutral-300 rounded text-xs font-bold hover:bg-neutral-100">Orçamento e frentes de trabalho</button>` : ''}
        </div>
      </div>
      ${plano && plano.tipo === 'digital' ? pjHtmlLinhaPrograma(p) : ''}
      ${c.motivos.length ? `<ul class="text-[11px] text-neutral-700 space-y-0.5">${c.motivos.map(m => `<li>• ${escaparHtml(m)}</li>`).join('')}</ul>` : ''}
      ${!c.fim && c.sugerido.fim ? `<p class="text-[11px] text-neutral-500">Pelas atividades, o projeto vai de ${pjData(c.sugerido.inicio)} a ${pjData(c.sugerido.fim)}.${pode('projetos.alterar') ? ' Use "Editar projeto" para definir o cronograma.' : ''}</p>` : ''}
      <nav class="flex flex-wrap gap-1.5 pt-2 border-t border-neutral-100" aria-label="Seções do projeto">
        ${secoes.map(([id, rot]) => `<button type="button" onclick="document.getElementById('${id}').scrollIntoView({behavior:'smooth'})" class="px-2.5 py-1 rounded-full bg-neutral-100 hover:bg-neutral-200 text-[11px] font-bold text-neutral-700">${rot}</button>`).join('')}
      </nav>
    </div>

    <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      ${tile('Atividades', `${c.abertas.length}<span class="text-sm text-neutral-400"> em aberto</span>`, `${r.concluidas} de ${r.total} concluída(s)`)}
      ${tile('Atrasadas', c.atrasadas.length, c.atrasadas.length ? 'término previsto vencido' : 'nenhum atraso', c.atrasadas.length ? REL_COR.critico : null)}
      ${tile('Não iniciadas no prazo', c.naoIniciadas.length, 'deveriam ter começado', c.naoIniciadas.length ? REL_COR.alerta : null)}
      ${tile('Horas', fmtHoras(horasFeitas), verHoras ? `de ${fmtHoras(horasPrevistas)} previstas` : 'trabalhadas no projeto')}
      ${verFinanceiro ? tile('Orçamento', formatarMoeda(r.gasto), `de ${formatarMoeda(r.orcado)} (${r.orcado ? Math.round((r.gasto / r.orcado) * 100) : 0}%)`, r.gasto > r.orcado ? REL_COR.critico : null) : ''}
      ${tile('Equipe', pessoas.size, r.emProducao.length ? `${r.emProducao.length} em produção agora` : 'ninguém em produção agora', r.emProducao.length ? '#dc2626' : null)}
    </div>

    ${pjHtmlCronograma(p, c)}
    ${pjHtmlAtividades(p, c)}
    ${pjHtmlEquipe(p, c)}
    ${verFinanceiro ? pjHtmlOrcamento(p) : ''}
    <section id="pj-sec-kpis" class="scroll-mt-24 space-y-2">${pjTitulo('Indicadores', 'KPIs do projeto e aferições')}${typeof kpiBlocoProjeto === 'function' ? kpiBlocoProjeto(p) : ''}</section>
    <section id="pj-sec-docs" class="scroll-mt-24 space-y-2 pb-6">${pjTitulo('Documentos', 'Detalhamento do projeto (PDF)')}${typeof paBlocoProjeto === 'function' ? (paBlocoProjeto(p) || '<p class="text-xs text-neutral-400">Nenhum PDF anexado.</p>') : ''}
      ${pode('projetos.excluir') ? `<div class="pt-4 text-right"><button type="button" onclick="pjExcluirProjeto('${p.id}')" class="text-[11px] font-bold text-red-700 hover:underline">Excluir ${plano && plano.tipo === 'digital' ? 'programa' : 'projeto'}…</button>
        <p class="text-[10px] text-neutral-500">Só é possível excluir sem atividades, gastos ou realocações. Para tirar do ar mantendo o histórico, use a situação "Encerrado".</p></div>` : ''}</section>`;
}

function pjTitulo(titulo, sub) {
  return `<div class="flex items-end justify-between gap-2 border-b-2 border-neutral-900 pb-1">
    <h3 class="text-base font-black uppercase tracking-wide text-neutral-900">${titulo}</h3>
    <p class="text-[11px] text-neutral-500 text-right">${sub}</p></div>`;
}

// --- Cronograma (linha do tempo das atividades) ---
function pjHtmlCronograma(p, c) {
  const agora = new Date();
  const inicioDe = t => t.previsaoInicio ? new Date(t.previsaoInicio) : (t.criadoEm ? new Date(t.criadoEm) : terminoEsperado(t));
  const linhas = [];
  // Principais com as subatividades logo abaixo; uma subatividade cuja principal não está na lista
  // (ex.: na visão do colaborador, a principal é de um colega) aparece sozinha
  const ids = new Set(c.doProj.map(t => t.id));
  c.doProj.filter(t => !t.tarefaPaiId || !ids.has(t.tarefaPaiId)).sort((a, b) => inicioDe(a) - inicioDe(b)).forEach(t => {
    linhas.push({ t, sub: !!t.tarefaPaiId });
    if (!t.tarefaPaiId) subsDe(t.id).filter(s => ids.has(s.id)).sort((a, b) => inicioDe(a) - inicioDe(b)).forEach(s => linhas.push({ t: s, sub: true }));
  });
  if (!linhas.length) {
    return `<section id="pj-sec-cronograma" class="scroll-mt-24 space-y-2">${pjTitulo('Cronograma', 'Linha do tempo das atividades')}
      <p class="text-xs text-neutral-400 bg-white rounded-xl border border-neutral-200 p-4">Nenhuma atividade neste projeto ainda.</p></section>`;
  }
  const marcos = [c.ini, c.fim, c.previsao, agora, ...linhas.map(l => inicioDe(l.t)), ...linhas.map(l => terminoEsperado(l.t))].filter(Boolean).map(d => d.getTime());
  const de = pjDia(new Date(Math.min(...marcos))).getTime();
  const ate = pjFimDoDia(new Date(Math.max(...marcos))).getTime();
  const span = Math.max(1, ate - de);
  const pct = ms => Math.max(0, Math.min(100, ((ms - de) / span) * 100));

  // Marcas do eixo: semanas (até ~10 semanas) ou meses
  const dias = span / 86400000;
  const marcas = [];
  if (dias <= 70) {
    const d = pjDia(new Date(de)); d.setDate(d.getDate() + ((8 - d.getDay()) % 7));
    for (; d.getTime() <= ate; d.setDate(d.getDate() + 7)) marcas.push({ ms: d.getTime(), rot: d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) });
  } else {
    const d = new Date(new Date(de).getFullYear(), new Date(de).getMonth() + 1, 1);
    const passo = dias > 400 ? 2 : 1;
    for (; d.getTime() <= ate; d.setMonth(d.getMonth() + passo)) marcas.push({ ms: d.getTime(), rot: d.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '') });
  }
  const riscos = new Set([...c.naoIniciadas, ...c.alemDoFim, ...c.atrasadas].map(t => t.id));
  const linhaVertical = (ms, cor, titulo, tracejada = false) => `<div class="absolute top-0 bottom-0 ${tracejada ? 'border-l-2 border-dashed' : 'w-0.5'}" style="left:${pct(ms)}%;${tracejada ? `border-color:${cor}` : `background:${cor}`}" title="${titulo}"></div>`;
  const verticais = () => [
    c.fim ? linhaVertical(c.fim.getTime(), '#18181b', 'Fim do projeto', true) : '',
    c.previsao && c.fim && c.previsao > c.fim ? linhaVertical(c.previsao.getTime(), REL_COR.critico, 'Previsão de término', true) : '',
    linhaVertical(agora.getTime(), '#dc2626', 'Hoje')
  ].join('');

  const corpo = linhas.map(({ t, sub }) => {
    const ini = inicioDe(t).getTime(), fim = terminoEsperado(t).getTime();
    const risco = riscos.has(t.id) && t.status !== 'Concluído';
    const titulo = `${t.titulo} · ${nomeUsuario(t.colaboradorId)} · ${rotuloStatus(t.status)} · ${pjData(new Date(ini))} a ${pjData(new Date(fim))}`;
    return `
      <div class="grid grid-cols-1 sm:grid-cols-[minmax(0,240px)_1fr] gap-1 sm:gap-3 items-center">
        <div class="min-w-0 text-[11px] ${sub ? 'sm:pl-4' : ''}">
          <button type="button" onclick="abrirDetalheTarefa('${t.id}')" class="font-bold text-neutral-900 hover:text-red-600 hover:underline text-left truncate max-w-full block" title="${pjAttr(t.titulo)}">${sub ? '↳ ' : ''}${escaparHtml(t.titulo)}</button>
          <span class="text-neutral-500">${escaparHtml(nomeUsuario(t.colaboradorId))}${risco ? ' · <strong class="text-red-700">▲ em risco</strong>' : ''}</span>
        </div>
        <div class="relative h-5 rounded bg-neutral-100">
          ${c.ini && c.fim ? `<div class="absolute top-0 bottom-0" style="left:${pct(c.ini.getTime())}%;width:${pct(c.fim.getTime()) - pct(c.ini.getTime())}%;background:rgba(128,128,128,.16)"></div>` : ''}
          <div class="absolute top-0.5 bottom-0.5 rounded ${risco ? 'ring-2 ring-red-600' : ''}" style="left:${pct(ini)}%;width:${Math.max(0.6, pct(fim) - pct(ini))}%;background:${corStatus(t.status)};opacity:${sub ? 0.75 : 1}" title="${pjAttr(titulo)}"></div>
          ${verticais()}
        </div>
      </div>`;
  }).join('');

  return `
    <section id="pj-sec-cronograma" class="scroll-mt-24 space-y-2">
      ${pjTitulo('Cronograma', 'Linha do tempo das atividades, do início ao término previsto')}
      <div class="bg-white rounded-xl border border-neutral-200 p-4 space-y-3 min-w-0">
        <div class="flex flex-wrap gap-3 text-[11px] text-neutral-700">
          ${STATUS_TAREFA.map(s => `<span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-sm" style="background:${s.cor}"></span>${s.rotulo}</span>`).join('')}
          <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-sm" style="background:rgba(128,128,128,.35)"></span>Período do projeto</span>
          <span class="inline-flex items-center gap-1.5"><span class="w-0.5 h-3 bg-red-600"></span>Hoje</span>
          ${c.fim ? '<span class="inline-flex items-center gap-1.5"><span class="h-3 border-l-2 border-dashed border-neutral-900"></span>Fim do projeto</span>' : ''}
          <span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-sm ring-2 ring-red-600"></span>Em risco</span>
        </div>
        <div class="space-y-1.5 max-h-[560px] overflow-y-auto custom-scrollbar pr-1">${corpo}</div>
        <div class="grid grid-cols-1 sm:grid-cols-[minmax(0,240px)_1fr] gap-1 sm:gap-3">
          <div class="hidden sm:block"></div>
          <div class="relative h-4 text-[10px] text-neutral-500">${marcas.map(m => `<span class="absolute -translate-x-1/2 whitespace-nowrap" style="left:${pct(m.ms)}%">${m.rot}</span>`).join('')}</div>
        </div>
      </div>
    </section>`;
}

// --- Atividades ---
function pjHtmlAtividades(p, c) {
  const porStatus = STATUS_TAREFA.map(s => ({ s, n: c.doProj.filter(t => t.status === s.valor).length }));
  const riscos = new Set([...c.naoIniciadas, ...c.alemDoFim, ...c.atrasadas].map(t => t.id));
  const verHoras = pode('atividades.ver_horas_previstas');
  const linha = t => {
    const tags = [];
    if (c.atrasadas.includes(t)) tags.push('<span class="text-red-700 font-bold">▲ atrasada</span>');
    else if (c.naoIniciadas.includes(t)) tags.push('<span class="text-amber-700 font-bold">! não iniciada</span>');
    if (c.alemDoFim.includes(t)) tags.push('<span class="text-red-700 font-bold">depois do fim</span>');
    return `
      <tr class="hover:bg-neutral-50 ${riscos.has(t.id) ? 'bg-red-50/40' : ''}">
        <td class="py-1.5 pr-2"><button type="button" onclick="abrirDetalheTarefa('${t.id}')" class="font-bold text-neutral-900 hover:text-red-600 hover:underline text-left">${t.tarefaPaiId ? '↳ ' : ''}${escaparHtml(t.titulo)}</button>
          ${tags.length ? `<div class="text-[10px] flex gap-2">${tags.join('')}</div>` : ''}</td>
        <td class="py-1.5 pr-2 whitespace-nowrap">${escaparHtml(nomeUsuario(t.colaboradorId))}</td>
        <td class="py-1.5 pr-2">${badgeStatus(t.status)}</td>
        <td class="py-1.5 pr-2 whitespace-nowrap">${textoTerminoEsperado(t)}</td>
        <td class="py-1.5 text-right whitespace-nowrap">${t.tarefaPaiId ? fmtHoras(t.tempo_gasto) : (verHoras ? `${fmtHoras(horasParaEstimativa(t))} / ${fmtHoras(t.tempo_estimado)}` : fmtHoras(horasParaEstimativa(t)))}</td>
      </tr>`;
  };
  const ordenar = l => [...l].sort((a, b) => terminoEsperado(a) - terminoEsperado(b));
  const concluidas = c.doProj.filter(t => t.status === 'Concluído');
  const tabela = lista => `
    <div class="overflow-x-auto custom-scrollbar"><table class="w-full text-left text-[11px] text-neutral-700">
      <thead class="text-[10px] uppercase text-neutral-500 border-b border-neutral-200"><tr>
        <th class="py-1.5 pr-2">Atividade</th><th class="py-1.5 pr-2">Responsável</th><th class="py-1.5 pr-2">Status</th><th class="py-1.5 pr-2">Término previsto</th><th class="py-1.5 text-right">Horas${verHoras ? ' (feitas / previstas)' : ''}</th></tr></thead>
      <tbody class="divide-y divide-neutral-100">${ordenar(lista).map(linha).join('')}</tbody></table></div>`;
  return `
    <section id="pj-sec-atividades" class="scroll-mt-24 space-y-2">
      ${pjTitulo('Atividades', 'Em aberto, das mais próximas do término às mais distantes')}
      <div class="bg-white rounded-xl border border-neutral-200 p-4 space-y-3">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <div class="flex flex-wrap gap-2 text-[11px]">${porStatus.map(x => `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-neutral-100 font-bold text-neutral-800"><span class="w-2 h-2 rounded-full" style="background:${x.s.cor}"></span>${x.s.rotulo} ${x.n}</span>`).join('')}</div>
          <div class="flex flex-wrap gap-2">
            ${typeof podeCriarAtividade === 'function' && podeCriarAtividade() ? `<button type="button" onclick="pjNovaAtividade('${p.id}')" class="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-bold">+ Nova atividade</button>` : ''}
            <button type="button" onclick="pjAbrirKanban('${p.id}')" class="px-3 py-1.5 border border-neutral-300 rounded text-xs font-bold hover:bg-neutral-100">Abrir no Kanban</button>
          </div>
        </div>
        ${c.abertas.length ? tabela(c.abertas) : '<p class="text-xs text-neutral-400">Nenhuma atividade em aberto.</p>'}
        ${concluidas.length ? `<details><summary class="cursor-pointer text-[11px] font-bold text-neutral-600 hover:text-red-600 select-none">Ver concluídas (${concluidas.length})</summary><div class="mt-2">${tabela(concluidas)}</div></details>` : ''}
      </div>
    </section>`;
}

async function pjExcluirProjeto(id) {
  await excluirProjeto(id); // index.html: confere vínculos e confirma
  if (!projetos.some(p => p.id === id)) pjVoltarLista();
  else pjRenderizar();
}

function pjNovaAtividade(projetoId) {
  abrirModalNovaTarefa();
  const sel = pjEl('novaTarProjeto');
  if (sel && [...sel.options].some(o => o.value === projetoId)) { sel.value = projetoId; atualizarPilaresNovaTarefa(); }
}

function pjAbrirKanban(projetoId) {
  navegarGestor('kanban_geral');
  const sel = pjEl('filtroProjetoKanban');
  if (sel && [...sel.options].some(o => o.value === projetoId)) { sel.value = projetoId; if (typeof kfMudou === 'function') kfMudou(); else renderizarKanbanGeral(); }
}

// --- Equipe ---
function pjHtmlEquipe(p, c) {
  const trabalhadas = horasPorExecutor(c.doProj);
  const ids = [...new Set([...c.doProj.map(t => t.colaboradorId), ...trabalhadas.keys()])];
  const cargaPor = new Map(c.carga.map(x => [x.id, x]));
  const verHoras = pode('atividades.ver_horas_previstas');
  const linhas = ids.map(id => {
    const abertas = c.abertas.filter(t => t.colaboradorId === id);
    const producao = tarefas.find(t => t.colaboradorId === id && t.status === 'Em Produção');
    const agora = producao
      ? (producao.projetoId === p.id ? `<span class="font-bold text-red-700">● Em produção: ${escaparHtml(producao.titulo)}</span>` : '<span class="text-neutral-500">Em produção em outro projeto</span>')
      : (abertas.some(t => t.status === 'Em Pausa') ? '<span class="text-neutral-700">Com atividade em pausa</span>' : '<span class="text-neutral-400">—</span>');
    const cg = cargaPor.get(id);
    return { id, h: trabalhadas.get(id) || 0, html: `
      <tr class="hover:bg-neutral-50">
        <td class="py-1.5 pr-2 font-bold text-neutral-900 whitespace-nowrap">${escaparHtml(nomeUsuario(id))}</td>
        <td class="py-1.5 pr-2">${agora}</td>
        <td class="py-1.5 pr-2 text-right">${abertas.length}</td>
        <td class="py-1.5 pr-2 text-right whitespace-nowrap">${fmtHoras(trabalhadas.get(id) || 0)}</td>
        ${verHoras ? `<td class="py-1.5 pr-2 text-right whitespace-nowrap">${cg ? fmtHoras(cg.noProjeto) : '—'}</td>
        <td class="py-1.5 text-right whitespace-nowrap ${cg && c.fim && cg.restante > cg.capacidade ? 'text-red-700 font-bold' : ''}">${cg && cg.terminaria ? pjData(cg.terminaria) : '—'}</td>` : ''}
      </tr>` };
  }).sort((a, b) => b.h - a.h).map(x => x.html).join('');
  return `
    <section id="pj-sec-equipe" class="scroll-mt-24 space-y-2">
      ${pjTitulo('Equipe', 'Quem trabalha no projeto e quanto')}
      <div class="bg-white rounded-xl border border-neutral-200 p-4 space-y-4">
        ${pjHtmlParticipantes(p, ids)}
        ${ids.length ? `<div class="overflow-x-auto custom-scrollbar"><table class="w-full text-left text-[11px] text-neutral-700">
          <thead class="text-[10px] uppercase text-neutral-500 border-b border-neutral-200"><tr>
            <th class="py-1.5 pr-2">Pessoa</th><th class="py-1.5 pr-2">Agora</th><th class="py-1.5 pr-2 text-right">Em aberto</th><th class="py-1.5 pr-2 text-right">Horas no projeto</th>
            ${verHoras ? '<th class="py-1.5 pr-2 text-right">Restante no projeto</th><th class="py-1.5 text-right">Termina tudo em</th>' : ''}</tr></thead>
          <tbody class="divide-y divide-neutral-100">${linhas}</tbody></table></div>
          ${verHoras ? `<p class="text-[10px] text-neutral-500 mt-2">"Termina tudo em": dias úteis, a ${PJ_HORAS_DIA}h por dia, para a pessoa concluir as horas que restam em todas as atividades dela${c.fim ? ' com término até o fim deste projeto' : ''}. Em vermelho, quando passa do fim do projeto.</p>` : ''}`
          : '<p class="text-xs text-neutral-400">Ninguém trabalhando neste projeto ainda.</p>'}
      </div>
    </section>`;
}

// --- Participantes (quem enxerga o projeto na visão do colaborador) ---
function pjHtmlParticipantes(p, idsComAtividade) {
  const membros = projetoMembros.filter(m => m.projeto_id === p.id).map(m => m.usuario_id);
  const comAtividade = idsComAtividade.filter(id => !membros.includes(id));
  const alterar = pode('projetos.alterar');
  const candidatos = usuarios
    .filter(u => u.status === 'ativo' && !u.solicitacao_pendente && !membros.includes(u.id))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const chip = (id, removivel) => `
    <span class="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-neutral-100 border border-neutral-200 text-[11px] font-bold text-neutral-800">
      ${escaparHtml(nomeUsuario(id))}
      ${removivel ? `<button type="button" onclick="pjRemoverMembro('${p.id}', '${id}')" class="text-neutral-500 hover:text-red-700 leading-none" aria-label="Remover ${pjAttr(nomeUsuario(id))} do projeto" title="Remover do projeto">×</button>` : ''}
    </span>`;
  return `
    <div class="space-y-2">
      <div class="flex flex-wrap justify-between items-end gap-2">
        <div>
          <p class="text-xs font-black uppercase text-neutral-800">Participantes</p>
          <p class="text-[10px] text-neutral-500">Quem participa vê, em "Projetos", o cronograma, a equipe e o total de atividades do projeto, mas não as atividades dos colegas. Quem tem atividade aqui já participa.</p>
        </div>
        ${alterar && candidatos.length ? `
          <form onsubmit="pjAdicionarMembro(event, '${p.id}')" class="flex gap-2">
            <label for="pjNovoMembro" class="sr-only">Adicionar participante</label>
            <select id="pjNovoMembro" required class="border border-neutral-300 rounded p-1.5 text-xs outline-none focus:ring-1 focus:ring-red-600 bg-white max-w-[14rem]">
              <option value="">Adicionar pessoa...</option>
              ${candidatos.map(u => `<option value="${pjAttr(u.id)}">${escaparHtml(u.nome)}</option>`).join('')}
            </select>
            <button type="submit" class="px-3 py-1.5 bg-black hover:bg-neutral-800 text-white rounded text-xs font-bold">Adicionar</button>
          </form>` : ''}
      </div>
      <div class="flex flex-wrap gap-1.5">
        ${membros.map(id => chip(id, alterar)).join('')}
        ${comAtividade.map(id => chip(id, false)).join('')}
        ${!membros.length && !comAtividade.length ? '<span class="text-xs text-neutral-400">Ninguém participa ainda.</span>' : ''}
      </div>
      ${comAtividade.length && membros.length ? '<p class="text-[10px] text-neutral-500">Sem "×": participam porque têm atividade no projeto.</p>' : ''}
    </div>`;
}

async function pjRecarregarMembros() {
  const { data, error } = await clienteSupabase.from('projeto_membros').select('projeto_id,usuario_id,criado_em');
  if (!error) projetoMembros = data || [];
}

async function pjAdicionarMembro(e, projetoId) {
  e.preventDefault();
  if (!usuarioPodeGerir('projetos.alterar')) return;
  const usuarioId = pjEl('pjNovoMembro').value;
  if (!usuarioId) return;
  await comBotaoOcupado(e, async () => {
    const { error } = await clienteSupabase.from('projeto_membros').insert({ projeto_id: projetoId, usuario_id: usuarioId });
    if (error && error.code !== '23505') { notificar(`Não foi possível adicionar: ${mensagemErro(error)}`, 'erro'); return; }
    await pjRecarregarMembros();
    notificar(`${nomeUsuario(usuarioId)} agora participa do projeto.`);
    pjRenderizar();
  });
}

async function pjRemoverMembro(projetoId, usuarioId) {
  if (!usuarioPodeGerir('projetos.alterar')) return;
  const r = await abrirDialogo({
    titulo: 'Remover participante?',
    mensagem: `${nomeUsuario(usuarioId)} deixa de ver este projeto em "Projetos", a menos que tenha atividades nele. As atividades da pessoa não mudam.`,
    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Remover', valor: 'ok', estilo: 'vermelho' }]
  });
  if (r.valor !== 'ok') return;
  const { error } = await clienteSupabase.from('projeto_membros').delete().eq('projeto_id', projetoId).eq('usuario_id', usuarioId);
  if (error) { notificar(`Não foi possível remover: ${mensagemErro(error)}`, 'erro'); return; }
  await pjRecarregarMembros();
  notificar('Participante removido.');
  pjRenderizar();
}

// --- Orçamento e despesas ---
function pjHtmlOrcamento(p) {
  const linhasPilar = p.pilares.map(pil => {
    const orcado = Number(pil.orcado || 0), gasto = gastoDoPilar(pil.id), saldo = saldoDoPilar(pil);
    const aberto = typeof cmpAbertoDoPilar === 'function' ? cmpAbertoDoPilar(pil.id) : 0;
    const semVerba = orcado === 0 && pjSemVerba(p.id); // gasto sem orçamento prévio não é estouro
    const pct = orcado > 0 ? Math.min(100, (gasto / orcado) * 100) : (gasto > 0 && !semVerba ? 100 : 0);
    return `
      <tr class="hover:bg-neutral-50">
        <td class="py-1.5 pr-2 font-bold text-neutral-900"><button type="button" onclick="pjVerPilar('${p.id}', '${pil.id}')" class="text-left font-bold text-neutral-900 hover:text-red-700 hover:underline" title="Ver a frente de trabalho">${escaparHtml(pil.nome)}</button>
          <div class="mt-1 h-1.5 rounded bg-neutral-100 overflow-hidden max-w-[14rem]"><div class="h-full ${saldo < 0 && !semVerba ? 'bg-red-600' : 'bg-neutral-600'}" style="width:${pct}%"></div></div>
          <div class="sm:hidden mt-1.5">${pjAcoesPilar(p.id, pil.id)}</div></td>
        <td class="py-1.5 pr-2 text-right whitespace-nowrap">${formatarMoeda(orcado)}</td>
        <td class="py-1.5 pr-2 text-right whitespace-nowrap">${formatarMoeda(gasto)}</td>
        <td class="py-1.5 pr-2 text-right whitespace-nowrap">${aberto ? formatarMoeda(aberto) : '—'}</td>
        <td class="py-1.5 text-right whitespace-nowrap font-bold ${semVerba ? 'text-neutral-400' : saldo < 0 ? 'text-red-700' : 'text-emerald-700'}">${semVerba ? 'sem verba' : formatarMoeda(saldo)}</td>
        <td class="hidden sm:table-cell py-1.5 pl-3 text-right whitespace-nowrap">${pjAcoesPilar(p.id, pil.id)}</td>
      </tr>`;
  }).join('');
  const fin = pjFinanceiro(p);
  const semVerbaProj = fin.semVerba && !fin.orcado;
  const linhaTotal = p.pilares.length > 1 ? `
      <tr class="font-bold text-neutral-900 border-t-2 border-neutral-300">
        <td class="py-1.5 pr-2">Total do projeto</td>
        <td class="py-1.5 pr-2 text-right whitespace-nowrap">${formatarMoeda(fin.orcado)}</td>
        <td class="py-1.5 pr-2 text-right whitespace-nowrap">${formatarMoeda(fin.gasto)}</td>
        <td class="py-1.5 pr-2 text-right whitespace-nowrap">${fin.aberto ? formatarMoeda(fin.aberto) : '—'}</td>
        <td class="py-1.5 text-right whitespace-nowrap ${semVerbaProj ? 'text-neutral-400' : fin.saldo < 0 ? 'text-red-700' : 'text-emerald-700'}">${semVerbaProj ? 'sem verba' : formatarMoeda(fin.saldo)}</td>
        <td class="hidden sm:table-cell"></td>
      </tr>` : '';
  const verCompras = pode('compras.ver') && typeof cmpCompras !== 'undefined';
  const compras = verCompras ? cmpCompras.filter(x => x.projetoId === p.id).sort((a, b) => String(b.dataCompra).localeCompare(String(a.dataCompra))) : [];
  const linhasCompra = compras.map(x => {
    const r = cmpResumo(x);
    return `
      <tr class="hover:bg-neutral-50 cursor-pointer" onclick="cmpDetalhe('${x.id}')">
        <td class="py-1.5 pr-2 whitespace-nowrap">${formatarData(x.dataCompra)}</td>
        <td class="py-1.5 pr-2"><span class="font-bold text-neutral-900">${escaparHtml(x.fornecedor)}</span><div class="text-[10px] text-neutral-500 line-clamp-1">${escaparHtml(x.descricao)}</div></td>
        <td class="py-1.5 pr-2 whitespace-nowrap">${escaparHtml(cmpNomePilar(x.projetoId, x.pilarId))}</td>
        <td class="py-1.5 pr-2 text-right whitespace-nowrap">${formatarMoeda(r.total)}</td>
        <td class="py-1.5 pr-2 text-right whitespace-nowrap">${formatarMoeda(r.pago)}</td>
        <td class="py-1.5 text-right">${cmpSeloCompra(r.situacao)}</td>
      </tr>`;
  }).join('');
  const th = 'py-1.5 pr-2';
  return `
    <section id="pj-sec-orcamento" class="scroll-mt-24 space-y-2">
      ${pjTitulo('Orçamento e despesas', 'A verba do projeto é a soma das frentes de trabalho. Inclua, edite ou exclua frentes de trabalho aqui.')}
      <div class="bg-white rounded-xl border border-neutral-200 p-4 space-y-4">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <p class="text-xs font-black uppercase text-neutral-800">Frentes de Trabalho <span class="text-neutral-400">(${p.pilares.length})</span> · verba ${semVerbaProj ? 'sem verba prévia' : formatarMoeda(fin.orcado)}</p>
          <div class="flex flex-wrap gap-2">
            ${pode('projetos.inserir') ? `<button type="button" onclick="abrirModalNovoPilar('${p.id}')" class="px-3 py-1.5 border border-neutral-300 rounded text-xs font-bold hover:bg-neutral-100">+ Frente de Trabalho</button>` : ''}
            ${pode('compras.inserir') && typeof cmpAbrirFormulario === 'function' ? `<button type="button" onclick="pjLancarDespesa('${p.id}')" class="px-3 py-1.5 bg-black hover:bg-neutral-800 text-white rounded text-xs font-bold">+ Lançar despesa</button>` : ''}
          </div>
        </div>
        ${p.pilares.length ? `<div class="overflow-x-auto custom-scrollbar"><table class="w-full text-left text-[11px] text-neutral-700">
          <thead class="text-[10px] uppercase text-neutral-500 border-b border-neutral-200"><tr>
            <th class="${th}">Frente de Trabalho</th><th class="${th} text-right">Orçado</th><th class="${th} text-right">Gasto</th><th class="${th} text-right">Em aberto (compras)</th><th class="py-1.5 text-right">Saldo</th><th class="hidden sm:table-cell py-1.5 pl-3 text-right">Ações</th></tr></thead>
          <tbody class="divide-y divide-neutral-100">${linhasPilar}</tbody>${linhaTotal ? `<tfoot>${linhaTotal}</tfoot>` : ''}</table></div>`
          : `<p class="text-xs text-neutral-400">Nenhuma frente de trabalho cadastrada.${pode('projetos.inserir') ? ' Use "+ Frente de Trabalho" para lançar a verba do projeto (ex.: Mídia, Produção, Brindes).' : ''}</p>`}
        ${verCompras ? `
          <div class="pt-2 border-t border-neutral-100">
            <p class="text-xs font-black uppercase text-neutral-800 mb-2">Compras <span class="text-neutral-400">(${compras.length})</span></p>
            ${compras.length ? `<div class="overflow-x-auto custom-scrollbar max-h-80"><table class="w-full text-left text-[11px] text-neutral-700">
              <thead class="text-[10px] uppercase text-neutral-500 border-b border-neutral-200"><tr>
                <th class="${th}">Data</th><th class="${th}">Fornecedor</th><th class="${th}">Frente de Trabalho</th><th class="${th} text-right">Total</th><th class="${th} text-right">Pago</th><th class="py-1.5 text-right">Situação</th></tr></thead>
              <tbody class="divide-y divide-neutral-100">${linhasCompra}</tbody></table></div>` : '<p class="text-xs text-neutral-400">Nenhuma compra lançada neste projeto.</p>'}
          </div>` : ''}
      </div>
    </section>`;
}

// Botões de cada frente de trabalho (pilar de orçamento): ver, editar e excluir
const PJ_BTN_ACAO = 'px-2 py-1 border rounded text-[10px] font-bold';
function pjAcoesPilar(projetoId, pilarId) {
  return `<div class="inline-flex gap-1">
    <button type="button" onclick="pjVerPilar('${projetoId}', '${pilarId}')" class="${PJ_BTN_ACAO} border-neutral-300 text-neutral-800 hover:bg-neutral-100" title="Ver atividades, compras e lançamentos">Ver</button>
    ${pode('projetos.alterar') ? `<button type="button" onclick="pjEditarPilar('${projetoId}', '${pilarId}')" class="${PJ_BTN_ACAO} border-neutral-300 text-neutral-800 hover:bg-neutral-100" title="Alterar nome e verba">Editar</button>` : ''}
    ${pode('projetos.alterar') && ((projetos.find(x => x.id === projetoId) || {}).pilares || []).length > 1 ? `<button type="button" onclick="pjMoverItens('${projetoId}', '${pilarId}')" class="${PJ_BTN_ACAO} border-neutral-300 text-neutral-800 hover:bg-neutral-100" title="Mover atividades, compras e lançamentos para outra frente de trabalho">Mover</button>` : ''}
    ${pode('projetos.excluir') ? `<button type="button" onclick="pjExcluirPilar('${projetoId}', '${pilarId}')" class="${PJ_BTN_ACAO} border-red-200 text-red-700 hover:bg-red-50" title="Excluir frente de trabalho">Excluir</button>` : ''}
  </div>`;
}

async function pjExcluirPilar(projetoId, pilarId) {
  pjFecharModal();
  await excluirPilar(projetoId, pilarId);
  pjRenderizar();
}

// Ver a frente de trabalho: números e tudo o que está ligado a ela
function pjVerPilar(projetoId, pilarId) {
  const p = projetos.find(x => x.id === projetoId);
  const pil = p && p.pilares.find(x => x.id === pilarId);
  if (!pil) return;
  const orcado = Number(pil.orcado || 0), gasto = gastoDoPilar(pil.id), saldo = saldoDoPilar(pil);
  const aberto = typeof cmpAbertoDoPilar === 'function' ? cmpAbertoDoPilar(pil.id) : 0;
  const semVerba = orcado === 0 && pjSemVerba(p.id);
  const ativs = tarefas.filter(t => t.pilarId === pil.id)
    .sort((a, b) => String(b.prazo || '').localeCompare(String(a.prazo || '')));
  const compras = pode('compras.ver') && typeof cmpCompras !== 'undefined'
    ? cmpCompras.filter(c => c.pilarId === pil.id).sort((a, b) => String(b.dataCompra).localeCompare(String(a.dataCompra))) : [];
  const lancs = gastos.filter(g => g.pilarId === pil.id).sort((a, b) => String(b.data).localeCompare(String(a.data)));
  const realocs = realocacoes.filter(r => r.origemPilarId === pil.id || r.destinoPilarId === pil.id);
  const num = (rotulo, valor, cor = 'text-neutral-900') => `<div class="rounded-lg border border-neutral-200 p-2">
    <p class="text-[10px] uppercase font-bold text-neutral-500">${rotulo}</p><p class="text-sm font-black ${cor}">${valor}</p></div>`;
  const bloco = (titulo, itens, vazio) => `
    <div>
      <p class="text-[11px] font-black uppercase text-neutral-800 mb-1">${titulo} <span class="text-neutral-400">(${itens.length})</span></p>
      ${itens.length ? `<ul class="divide-y divide-neutral-100 border border-neutral-100 rounded-lg max-h-48 overflow-y-auto custom-scrollbar">${itens.join('')}</ul>`
        : `<p class="text-[11px] text-neutral-400">${vazio}</p>`}
    </div>`;
  const li = (onclick, esq, dir) => `<li>${onclick
    ? `<button type="button" onclick="${onclick}" class="w-full flex justify-between gap-2 px-2 py-1.5 text-left text-[11px] hover:bg-neutral-50">${esq}<span class="shrink-0 text-neutral-600">${dir}</span></button>`
    : `<div class="flex justify-between gap-2 px-2 py-1.5 text-[11px]">${esq}<span class="shrink-0 text-neutral-600">${dir}</span></div>`}</li>`;
  pjModal(`
    <p class="text-[10px] uppercase font-bold text-neutral-500 tracking-wider break-words">Frente de Trabalho · ${escaparHtml(p.nome)}</p>
    <h3 class="text-base font-black text-neutral-900 break-words mb-3">${escaparHtml(pil.nome)}</h3>
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
      ${num('Verba', semVerba ? 'sem verba' : formatarMoeda(orcado))}
      ${num('Gasto', formatarMoeda(gasto))}
      ${num('A pagar', aberto ? formatarMoeda(aberto) : '—')}
      ${num('Saldo', semVerba ? '—' : formatarMoeda(saldo), semVerba ? 'text-neutral-400' : saldo < 0 ? 'text-red-700' : 'text-emerald-700')}
    </div>
    <div class="space-y-3">
      ${bloco('Atividades', ativs.map(t => li(`pjFecharModal(); abrirDetalheTarefa('${t.id}')`,
        `<span class="min-w-0 truncate font-bold text-neutral-900">${escaparHtml(t.titulo)}</span>`,
        `${escaparHtml(rotuloStatus(t.status))}${t.prazo ? ` · ${formatarData(t.prazo)}` : ''}`)), 'Nenhuma atividade nesta frente de trabalho.')}
      ${pode('compras.ver') ? bloco('Compras', compras.map(c => li(`pjFecharModal(); cmpDetalhe('${c.id}')`,
        `<span class="min-w-0 truncate"><strong class="text-neutral-900">${escaparHtml(c.fornecedor)}</strong> · ${formatarData(c.dataCompra)}</span>`,
        formatarMoeda(cmpResumo(c).total))), 'Nenhuma compra nesta frente de trabalho.') : ''}
      ${bloco('Lançamentos de gasto', lancs.map(g => li(null,
        `<span class="min-w-0 truncate">${formatarData(g.data)} · ${escaparHtml(g.fornecedor || g.descricao || '—')}</span>`,
        formatarMoeda(g.valor))), 'Nenhum gasto lançado.')}
      ${realocs.length ? bloco('Realocações de verba', realocs.map(r => li(null,
        `<span class="min-w-0 truncate">${r.origemPilarId === pil.id ? 'Cedeu para ' + escaparHtml(r.destino) : 'Recebeu de ' + escaparHtml(r.origem)}</span>`,
        `${r.origemPilarId === pil.id ? '−' : '+'}${formatarMoeda(r.valor)}`)), '') : ''}
    </div>
    <div class="flex flex-wrap justify-end gap-2 pt-4 mt-4 border-t border-neutral-100">
      ${pode('projetos.excluir') ? `<button type="button" onclick="pjExcluirPilar('${p.id}', '${pil.id}')" class="px-3 py-1.5 border border-red-200 text-red-700 hover:bg-red-50 rounded text-xs font-bold">Excluir</button>` : ''}
      ${pode('projetos.alterar') && p.pilares.length > 1 && (ativs.length || compras.length || lancs.length) ? `<button type="button" onclick="pjMoverItens('${p.id}', '${pil.id}')" class="px-3 py-1.5 border border-neutral-300 hover:bg-neutral-100 rounded text-xs font-bold">Mover itens para outra frente</button>` : ''}
      ${pode('projetos.alterar') ? `<button type="button" onclick="pjEditarPilar('${p.id}', '${pil.id}')" class="px-3 py-1.5 border border-neutral-300 hover:bg-neutral-100 rounded text-xs font-bold">Editar nome e verba</button>` : ''}
      <button type="button" onclick="pjFecharModal()" class="px-4 py-1.5 bg-black hover:bg-neutral-800 text-white rounded text-xs font-bold">Fechar</button>
    </div>`);
}

// Mover atividades, compras e lançamentos para outra frente de trabalho do mesmo projeto
// (as subatividades acompanham a atividade principal; o gasto passa a contar na frente de destino)
function pjMoverItens(projetoId, pilarId) {
  if (!usuarioPodeGerir('projetos.alterar')) return;
  const p = projetos.find(x => x.id === projetoId);
  const pil = p && p.pilares.find(x => x.id === pilarId);
  if (!pil) return;
  const destinos = p.pilares.filter(x => x.id !== pil.id);
  if (!destinos.length) { notificar('Este projeto tem só uma frente de trabalho. Crie outra para poder mover os itens.', 'erro'); return; }
  const ativs = tarefas.filter(t => t.pilarId === pil.id && !t.tarefaPaiId);
  const nSubs = id => tarefas.filter(t => t.tarefaPaiId === id).length;
  const compras = pode('compras.alterar') && typeof cmpCompras !== 'undefined' ? cmpCompras.filter(c => c.pilarId === pil.id) : [];
  const lancs = gastos.filter(g => g.pilarId === pil.id);
  const bloco = (tipo, titulo, itens) => !itens.length ? '' : `
    <fieldset class="min-w-0 border border-neutral-200 rounded-lg">
      <legend class="sr-only">${titulo}</legend>
      <label class="flex items-center gap-2 px-2 py-1.5 bg-neutral-50 rounded-t-lg text-[11px] font-black uppercase text-neutral-800 cursor-pointer">
        <input type="checkbox" data-todos="${tipo}" onchange="document.querySelectorAll('[data-mover=${tipo}]').forEach(c => c.checked = this.checked)" class="accent-black">
        ${titulo} <span class="text-neutral-400">(${itens.length})</span> <span class="ml-auto normal-case font-bold text-neutral-500">marcar todos</span></label>
      <ul class="divide-y divide-neutral-100 max-h-44 overflow-y-auto custom-scrollbar">${itens.map(([id, esq, dir]) => `
        <li><label class="flex items-center gap-2 px-2 py-1.5 text-[11px] cursor-pointer hover:bg-neutral-50">
          <input type="checkbox" data-mover="${tipo}" value="${id}" class="accent-black shrink-0">
          <span class="min-w-0 flex-1 truncate">${esq}</span><span class="shrink-0 text-neutral-600">${dir}</span></label></li>`).join('')}</ul>
    </fieldset>`;
  pjModal(`
    <p class="text-[10px] uppercase font-bold text-neutral-500 tracking-wider break-words">${escaparHtml(p.nome)}</p>
    <h3 class="text-base font-black text-neutral-900 break-words">Mover itens de "${escaparHtml(pil.nome)}"</h3>
    <p class="text-xs text-neutral-500 mb-4">Marque o que vai para a outra frente de trabalho. As subatividades acompanham a atividade principal, e o gasto passa a contar na frente de destino.</p>
    <form onsubmit="pjSalvarMover(event, '${p.id}', '${pil.id}')" class="space-y-3">
      <div>${pjRotulo('pjMovDestino', 'Mover para a frente de trabalho *')}<select id="pjMovDestino" required class="${PJ_CAMPO}">
        <option value="">Escolha…</option>${destinos.map(x => `<option value="${x.id}">${escaparHtml(x.nome)}</option>`).join('')}</select></div>
      ${bloco('tarefa', 'Atividades', ativs.map(t => [t.id, `<strong class="text-neutral-900">${escaparHtml(t.titulo)}</strong>${nSubs(t.id) ? ` <span class="text-neutral-500">+ ${nSubs(t.id)} subatividade(s)</span>` : ''}`, escaparHtml(rotuloStatus(t.status))]))}
      ${bloco('compra', 'Compras', compras.map(c => [c.id, `<strong class="text-neutral-900">${escaparHtml(c.fornecedor)}</strong> · ${formatarData(c.dataCompra)}`, formatarMoeda(cmpResumo(c).total)]))}
      ${bloco('lancamento', 'Lançamentos de gasto', lancs.map(g => [g.id, `${formatarData(g.data)} · ${escaparHtml(g.fornecedor || g.descricao || '—')}`, formatarMoeda(g.valor)]))}
      ${pjBotoesForm('Mover selecionados')}
    </form>`);
  pjEl('pjMovDestino').focus();
}

async function pjSalvarMover(e, projetoId, pilarId) {
  e.preventDefault();
  if (!usuarioPodeGerir('projetos.alterar')) return;
  const form = e.target;
  const destino = pjEl('pjMovDestino').value;
  const marcados = tipo => [...form.querySelectorAll(`[data-mover="${tipo}"]:checked`)].map(c => c.value);
  const sel = { tarefa: marcados('tarefa'), compra: marcados('compra'), lancamento: marcados('lancamento') };
  if (!destino) { notificar('Escolha a frente de trabalho de destino.', 'erro'); return; }
  if (!sel.tarefa.length && !sel.compra.length && !sel.lancamento.length) { notificar('Marque pelo menos um item para mover.', 'erro'); return; }
  const p = projetos.find(x => x.id === projetoId);
  const dest = p && p.pilares.find(x => x.id === destino);
  await comBotaoOcupado(e, async () => {
    const { data, error } = await clienteSupabase.rpc('frente_mover_itens', {
      p_origem: pilarId, p_destino: destino, p_tarefas: sel.tarefa, p_compras: sel.compra, p_lancamentos: sel.lancamento
    });
    if (error) { notificar(`Não foi possível mover: ${mensagemErro(error)}`, 'erro'); return; }
    const partes = [[data.atividades, 'atividade(s)'], [data.compras, 'compra(s)'], [data.lancamentos, 'lançamento(s)']].filter(x => x[0]).map(x => `${x[0]} ${x[1]}`);
    pjFecharModal();
    notificar(`Movido para "${dest ? dest.nome : 'a outra frente'}": ${partes.join(', ')}.`);
    await recarregarDados();
    pjRenderizar();
  });
}

// Editar pilar de orçamento: nome e verba (a alteração fica no log de auditoria)
function pjEditarPilar(projetoId, pilarId) {
  if (!usuarioPodeGerir('projetos.alterar')) return;
  const p = projetos.find(x => x.id === projetoId);
  const pil = p && p.pilares.find(x => x.id === pilarId);
  if (!pil) return;
  const gasto = gastoDoPilar(pil.id);
  const aberto = typeof cmpAbertoDoPilar === 'function' ? cmpAbertoDoPilar(pil.id) : 0;
  pjModal(`
    <h3 class="text-base font-black text-neutral-900">Editar frente de trabalho</h3>
    <p class="text-xs text-neutral-500 mb-4 break-words">${escaparHtml(p.nome)}</p>
    <form onsubmit="pjSalvarPilar(event, '${p.id}', '${pil.id}')" class="space-y-3">
      <div>${pjRotulo('pjPilNome', 'Nome da frente de trabalho *')}<input id="pjPilNome" required maxlength="120" value="${pjAttr(pil.nome)}" class="${PJ_CAMPO}"></div>
      <div>${pjRotulo('pjPilValor', 'Verba (R$) *')}<input id="pjPilValor" type="number" step="0.01" min="0" required value="${Number(pil.orcado || 0)}" class="${PJ_CAMPO}">
        <p class="text-[10px] text-neutral-500 mt-1">Já gasto: <strong>${formatarMoeda(gasto)}</strong>${aberto ? ` · a pagar: <strong>${formatarMoeda(aberto)}</strong>` : ''}. ${pjSemVerba(p.id) ? 'Use 0 para "sem verba prévia".' : 'Uma verba menor que o gasto deixa a frente de trabalho estourada.'}</p></div>
      ${pjBotoesForm('Salvar frente de trabalho')}
    </form>`);
  pjEl('pjPilValor').focus();
}
const pjDefinirVerba = pjEditarPilar; // nome antigo

async function pjSalvarPilar(e, projetoId, pilarId) {
  e.preventDefault();
  if (!usuarioPodeGerir('projetos.alterar')) return;
  const nome = pjEl('pjPilNome').value.trim();
  const valor = pjNumero(pjEl('pjPilValor').value);
  if (!nome) { notificar('Informe o nome da frente de trabalho.', 'erro'); return; }
  if (valor == null || valor < 0) { notificar('Informe uma verba válida (0 ou mais).', 'erro'); return; }
  await comBotaoOcupado(e, async () => {
    const { data, error } = await clienteSupabase.from('pilares_investimento').update({ nome, valor_orcado: valor }).eq('id', pilarId).select('id');
    if (error || !data || !data.length) {
      notificar(`Não foi possível salvar: ${error ? (error.code === '23505' ? 'este projeto já tem uma frente de trabalho com esse nome.' : mensagemErro(error)) : 'sem permissão.'}`, 'erro');
      return;
    }
    pjFecharModal();
    notificar(`Frente de Trabalho "${nome}" salva com verba de ${formatarMoeda(valor)}.`);
    await recarregarDados();
    pjRenderizar();
  });
}

// Linhas de pilares no cadastro de projeto novo (nome + verba); index.html grava depois de criar o projeto
function pjLinhaPilarNovo(nome = '', valor = '') {
  return `<div class="flex gap-2 items-center" data-pilar-novo>
    <input type="text" maxlength="120" value="${pjAttr(nome)}" placeholder="Frente de Trabalho (ex.: Mídia)" aria-label="Nome da frente de trabalho" class="flex-1 min-w-0 ${PJ_CAMPO.replace('w-full ', '')}">
    <input type="number" step="0.01" min="0" value="${pjAttr(valor)}" placeholder="Verba (R$)" aria-label="Verba da frente de trabalho (R$)" class="w-32 ${PJ_CAMPO.replace('w-full ', '')}">
    <button type="button" onclick="this.closest('[data-pilar-novo]').remove(); pjSomarPilaresNovos()" class="px-2 text-neutral-400 hover:text-red-700 text-sm font-black" title="Remover frente de trabalho" aria-label="Remover frente de trabalho">×</button>
  </div>`;
}
function pjAdicionarPilarNovo(containerId = 'novoProjetoPilares') {
  const c = pjEl(containerId);
  if (c) c.insertAdjacentHTML('beforeend', pjLinhaPilarNovo());
  pjSomarPilaresNovos();
}
function pjSomarPilaresNovos() {
  const alvo = pjEl('novoProjetoPilaresTotal');
  if (!alvo) return;
  const { itens } = pjColetarPilaresNovos();
  alvo.textContent = itens.length ? `Verba do projeto: ${formatarMoeda(itens.reduce((s, x) => s + x.valor_orcado, 0))}` : '';
}
function pjColetarPilaresNovos(containerId = 'novoProjetoPilares') {
  const c = pjEl(containerId);
  const itens = [], nomes = new Set();
  let erro = '';
  (c ? [...c.querySelectorAll('[data-pilar-novo]')] : []).forEach(l => {
    const [campoNome, campoValor] = l.querySelectorAll('input');
    const nome = campoNome.value.trim(), txt = campoValor.value.trim();
    if (!nome && !txt) return; // linha vazia
    const valor = txt ? pjNumero(txt) : 0;
    if (!nome) erro = erro || 'Dê um nome para cada frente de trabalho com verba.';
    else if (valor == null || valor < 0) erro = erro || `Verba inválida na frente de trabalho "${nome}".`;
    else if (nomes.has(nome.toLowerCase())) erro = erro || `A frente de trabalho "${nome}" aparece duas vezes.`;
    else { nomes.add(nome.toLowerCase()); itens.push({ nome, valor_orcado: valor }); }
  });
  return { itens, erro };
}

function pjLancarDespesa(projetoId) {
  cmpAbrirFormulario();
  const sel = pjEl('cmpProjeto');
  if (sel && [...sel.options].some(o => o.value === projetoId)) { sel.value = projetoId; cmpFormPilares(); }
}

// ---------------------------------------------------------------------------
// Edição de plano, datas e situação
// ---------------------------------------------------------------------------
function pjAbrirEdicao(id) {
  if (!usuarioPodeGerir('projetos.alterar')) return;
  const p = projetos.find(x => x.id === id);
  if (!p) return;
  const sel = 'w-full border border-neutral-300 rounded p-2 text-xs outline-none focus:ring-2 focus:ring-red-600 bg-white';
  let modal = pjEl('modalPjEdicao');
  if (!modal) {
    document.body.insertAdjacentHTML('beforeend', '<div id="modalPjEdicao" class="fixed inset-0 bg-black bg-opacity-70 backdrop-blur-sm hidden z-50 flex items-center justify-center p-4"></div>');
    modal = pjEl('modalPjEdicao');
  }
  const sugerido = periodoProjeto(p.id);
  modal.innerHTML = `
    <div class="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl border-t-4 border-red-600 max-h-[92vh] overflow-y-auto">
      <h3 class="text-base font-black text-neutral-900 mb-4">${pjEhCentroDeCusto(p) ? 'Editar centro de custo' : 'Editar projeto'}</h3>
      <form onsubmit="pjSalvarEdicao(event, '${p.id}')" class="space-y-3">
        <div><label for="pjEdNome" class="block text-xs font-bold uppercase text-neutral-700 mb-1">Nome *</label>
          <input id="pjEdNome" required maxlength="200" value="${pjAttr(p.nome)}" class="${sel}"></div>
        <div><label for="pjEdDescricao" class="block text-xs font-bold uppercase text-neutral-700 mb-1">Descrição</label>
          <textarea id="pjEdDescricao" rows="2" maxlength="2000" class="${sel}">${escaparHtml(p.descricao || '')}</textarea></div>
        <div><label for="pjEdPlano" class="block text-xs font-bold uppercase text-neutral-700 mb-1">Plano</label>
          <select id="pjEdPlano" class="${sel}"><option value="">Sem plano</option>
            ${planos.map(pl => `<option value="${pjAttr(pl.id)}" ${p.planoId === pl.id ? 'selected' : ''}>${escaparHtml(pl.nome)} (${PJ_TIPOS_PLANO[pl.tipo]})</option>`).join('')}</select></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label for="pjEdInicio" class="block text-xs font-bold uppercase text-neutral-700 mb-1">Início</label>
            <input id="pjEdInicio" type="date" value="${pjAttr(p.dataInicio || '')}" class="${sel}"></div>
          <div><label for="pjEdFim" class="block text-xs font-bold uppercase text-neutral-700 mb-1">Fim</label>
            <input id="pjEdFim" type="date" value="${pjAttr(p.dataFim || '')}" class="${sel}"></div>
        </div>
        ${sugerido.fim ? `<p class="text-[11px] text-neutral-500">Pelas atividades: ${pjData(sugerido.inicio)} a ${pjData(sugerido.fim)}. <button type="button" class="font-bold text-red-700 hover:underline" onclick="pjEl('pjEdInicio').value='${sugerido.inicio ? dataLocalISO(sugerido.inicio) : ''}';pjEl('pjEdFim').value='${dataLocalISO(sugerido.fim)}'">Usar estas datas</button></p>` : ''}
        <div><label for="pjEdSituacao" class="block text-xs font-bold uppercase text-neutral-700 mb-1">Situação</label>
          <select id="pjEdSituacao" class="${sel}">${Object.entries(PJ_SITUACOES).map(([v, r]) => `<option value="${v}" ${p.situacao === v ? 'selected' : ''}>${r}</option>`).join('')}</select>
          <p class="text-[10px] text-neutral-500 mt-1">Suspensos e encerrados saem da lista padrão (filtro "Ativos"), mas o histórico continua.</p></div>
        <div class="flex justify-end gap-2 pt-3 border-t border-neutral-100">
          <button type="button" onclick="pjEl('modalPjEdicao').classList.add('hidden')" class="px-3 py-1.5 border rounded text-xs font-bold">Cancelar</button>
          <button type="submit" class="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-bold">Salvar</button>
        </div>
      </form>
    </div>`;
  modal.classList.remove('hidden');
}

async function pjSalvarEdicao(e, id) {
  e.preventDefault();
  if (!usuarioPodeGerir('projetos.alterar')) return;
  const inicio = pjEl('pjEdInicio').value || null, fim = pjEl('pjEdFim').value || null;
  const nome = pjEl('pjEdNome').value.trim();
  if (!nome) { notificar('Informe o nome do projeto.', 'erro'); return; }
  if (inicio && fim && fim < inicio) { notificar('O fim do projeto não pode ser antes do início.', 'erro'); return; }
  await comBotaoOcupado(e, async () => {
    const { data, error } = await clienteSupabase.from('projetos')
      .update({ nome, descricao: pjEl('pjEdDescricao').value.trim() || null, plano_id: pjEl('pjEdPlano').value || null,
        data_inicio: inicio, data_fim: fim, situacao: pjEl('pjEdSituacao').value })
      .eq('id', id).select('id');
    if (error || !data || !data.length) {
      notificar(`Não foi possível salvar: ${error ? (error.code === '23505' ? 'já existe um projeto com esse nome neste plano.' : mensagemErro(error)) : 'sem permissão.'}`, 'erro');
      return;
    }
    pjEl('modalPjEdicao').classList.add('hidden');
    notificar(`Projeto "${nome}" atualizado.`);
    await recarregarDados();
    pjRenderizar();
  });
}

// ---------------------------------------------------------------------------
// Visão do participante (colaborador): só as próprias atividades + totais da equipe
// Dados da equipe vêm de meus_projetos() (números e nomes, nunca as atividades dos colegas)
// ---------------------------------------------------------------------------
function pjPrazoTexto(m) {
  if (!m.data_fim) return '<span class="text-neutral-500">Datas ainda não definidas pela gestão</span>';
  const fim = pjFimDoDia(dataDeISO(m.data_fim));
  const dias = pjDiasUteis(pjDia(new Date()), fim);
  if (new Date() > fim) return '<strong class="text-red-700">O prazo do projeto já terminou</strong>';
  return `<strong class="text-neutral-900">${dias} dia(s) útil(eis)</strong> até o fim do projeto`;
}

function pjMinhasDo(projetoId) { return tarefas.filter(t => t.projetoId === projetoId && t.colaboradorId === usuarioLogado.id); }

function pjHtmlListaParticipante() {
  const cartao = m => {
    const minhas = pjMinhasDo(m.id);
    const minhasAbertas = minhas.filter(t => t.status !== 'Concluído').length;
    const pct = m.total ? Math.round((m.concluidas / m.total) * 100) : 0;
    const plano = planos.find(pl => pl.id === m.plano_id);
    return `
      <button type="button" onclick="pjAbrirProjeto('${m.id}')" class="text-left bg-white rounded-xl border border-neutral-200 hover:border-neutral-900 hover:shadow-md transition p-4 space-y-2.5 min-w-0">
        <p class="text-[10px] uppercase font-bold text-neutral-500 tracking-wider">${plano ? escaparHtml(plano.nome) : 'Projeto'}</p>
        <h4 class="text-sm font-black text-neutral-900 break-words">${escaparHtml(m.nome)}</h4>
        <p class="text-[11px] text-neutral-600">${m.data_inicio || m.data_fim ? `${pjData(m.data_inicio && dataDeISO(m.data_inicio))} → ${pjData(m.data_fim && dataDeISO(m.data_fim))} · ` : ''}${pjPrazoTexto(m)}</p>
        <div>
          <div class="flex justify-between text-[10px] font-bold text-neutral-600 mb-1"><span>Atividades da equipe concluídas</span><span>${m.concluidas}/${m.total} (${pct}%)</span></div>
          <div class="h-1.5 rounded bg-neutral-100 overflow-hidden"><div class="h-full bg-neutral-900" style="width:${pct}%"></div></div>
        </div>
        <div class="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-neutral-600">
          <span><strong class="text-neutral-900">${minhasAbertas}</strong> minha(s) em aberto</span>
          <span>${(m.equipe || []).length} na equipe</span>
          ${m.em_producao ? `<span class="font-bold text-red-700">● ${m.em_producao} em produção agora</span>` : ''}
        </div>
      </button>`;
  };
  const ativos = pjMeus.filter(m => m.situacao === 'ativo'), outros = pjMeus.filter(m => m.situacao !== 'ativo');
  return `
    <div class="glass-card rounded-xl border border-neutral-200 p-4">
      <h2 class="text-lg font-black text-neutral-900">Meus projetos</h2>
      <p class="text-xs text-neutral-500">Os projetos de que você participa: cronograma, equipe e as suas atividades em cada um.</p>
    </div>
    ${pjMeusErro ? `<p class="text-xs text-red-700">Não foi possível carregar os projetos: ${escaparHtml(pjMeusErro)}</p>` : ''}
    ${ativos.length ? `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">${ativos.map(cartao).join('')}</div>`
      : '<p class="text-xs text-neutral-400 py-6 text-center">Você ainda não participa de nenhum projeto ativo.</p>'}
    ${outros.length ? `<details><summary class="cursor-pointer text-[11px] font-bold text-neutral-600 hover:text-red-600 select-none">Suspensos e encerrados (${outros.length})</summary>
      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 mt-3">${outros.map(cartao).join('')}</div></details>` : ''}`;
}

function pjHtmlPaginaParticipante(m) {
  const plano = planos.find(pl => pl.id === m.plano_id);
  const minhas = pjMinhasDo(m.id);
  const agora = new Date();
  const fim = m.data_fim ? pjFimDoDia(dataDeISO(m.data_fim)) : null;
  const abertas = minhas.filter(t => t.status !== 'Concluído');
  // Cronograma: o período do projeto e as minhas atividades (mesmo desenho da visão da gestão)
  const c = {
    ini: m.data_inicio ? dataDeISO(m.data_inicio) : null, fim, previsao: null, doProj: minhas, abertas,
    naoIniciadas: abertas.filter(t => t.status === 'A Fazer' && !t.iniciadoEm && t.previsaoInicio && new Date(t.previsaoInicio) < agora),
    alemDoFim: fim ? abertas.filter(t => terminoEsperado(t) > fim) : [],
    atrasadas: abertas.filter(t => terminoEsperado(t) < agora)
  };
  const tile = (rotulo, valor, detalhe, cor = null) => `
    <div class="bg-white rounded-xl border border-neutral-200 p-3 ${cor ? 'border-l-4' : ''}" ${cor ? `style="border-left-color:${cor}"` : ''}>
      <p class="text-[10px] uppercase font-bold text-neutral-500 tracking-wider">${rotulo}</p>
      <p class="text-xl font-black text-neutral-900 leading-tight mt-1">${valor}</p>
      <p class="text-[10px] text-neutral-500">${detalhe}</p>
    </div>`;
  const linha = t => `
    <tr class="hover:bg-neutral-50">
      <td class="py-1.5 pr-2"><button type="button" onclick="abrirDetalheTarefa('${t.id}')" class="font-bold text-neutral-900 hover:text-red-600 hover:underline text-left">${t.tarefaPaiId ? '↳ ' : ''}${escaparHtml(t.titulo)}</button>
        ${c.atrasadas.includes(t) ? '<div class="text-[10px] font-bold text-red-700">▲ atrasada</div>' : (c.naoIniciadas.includes(t) ? '<div class="text-[10px] font-bold text-amber-700">! deveria ter começado</div>' : '')}</td>
      <td class="py-1.5 pr-2">${badgeStatus(t.status)}</td>
      <td class="py-1.5 pr-2 whitespace-nowrap">${textoTerminoEsperado(t)}</td>
      <td class="py-1.5 pr-2 text-right whitespace-nowrap">${fmtHoras(t.tempo_gasto)}</td>
      <td class="py-1.5 text-right"><div class="flex flex-wrap justify-end gap-1.5">${t.status === 'Concluído' ? '' : botoesAcaoTarefa(t)}</div></td>
    </tr>`;
  const equipe = m.equipe || [];
  return `
    <button type="button" onclick="pjVoltarLista()" class="text-xs font-bold text-neutral-600 hover:text-red-600">← Meus projetos</button>

    <div class="glass-card rounded-xl border border-neutral-200 p-4 space-y-2">
      <p class="text-[10px] uppercase font-bold text-neutral-500 tracking-wider">${plano ? escaparHtml(plano.nome) : 'Projeto'} · ${PJ_SITUACOES[m.situacao] || 'Ativo'}</p>
      <h2 class="text-xl font-black text-neutral-900 break-words">${escaparHtml(m.nome)}</h2>
      <p class="text-xs text-neutral-600">${m.data_inicio || m.data_fim ? `Início <strong class="text-neutral-900">${pjData(c.ini)}</strong> · Fim <strong class="text-neutral-900">${pjData(fim)}</strong> · ` : ''}${pjPrazoTexto(m)}</p>
    </div>

    <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
      ${tile('Minhas atividades', `${abertas.length}<span class="text-sm text-neutral-400"> em aberto</span>`, `${minhas.length - abertas.length} concluída(s) por você`, '#dc2626')}
      ${tile('Atividades da equipe', m.total, `${m.abertas} em aberto · ${m.concluidas} concluída(s)`)}
      ${tile('Atrasadas na equipe', m.atrasadas, m.atrasadas ? 'término previsto vencido' : 'nenhum atraso', m.atrasadas ? REL_COR.critico : null)}
      ${tile('Em produção agora', m.em_producao, `${equipe.length} pessoa(s) na equipe`)}
    </div>

    ${pjHtmlCronograma({ id: m.id }, c).replace('Linha do tempo das atividades, do início ao término previsto', 'O período do projeto e as suas atividades')}

    <section class="space-y-2">
      ${pjTitulo('Minhas atividades', 'Neste projeto')}
      <div class="bg-white rounded-xl border border-neutral-200 p-4 space-y-3">
        <div class="flex justify-end"><button type="button" onclick="pjAbrirKanban('${m.id}')" class="px-3 py-1.5 border border-neutral-300 rounded text-xs font-bold hover:bg-neutral-100">Abrir no Kanban</button></div>
        ${minhas.length ? `<div class="overflow-x-auto custom-scrollbar"><table class="w-full text-left text-[11px] text-neutral-700">
          <thead class="text-[10px] uppercase text-neutral-500 border-b border-neutral-200"><tr>
            <th class="py-1.5 pr-2">Atividade</th><th class="py-1.5 pr-2">Status</th><th class="py-1.5 pr-2">Término previsto</th><th class="py-1.5 pr-2 text-right">Horas</th><th class="py-1.5"></th></tr></thead>
          <tbody class="divide-y divide-neutral-100">${[...abertas].sort((a, b) => terminoEsperado(a) - terminoEsperado(b)).map(linha).join('')}
            ${minhas.filter(t => t.status === 'Concluído').map(linha).join('')}</tbody></table></div>`
          : '<p class="text-xs text-neutral-400">Você ainda não tem atividades neste projeto.</p>'}
      </div>
    </section>

    <section class="space-y-2 pb-6">
      ${pjTitulo('Equipe', 'Quem participa do projeto')}
      <div class="bg-white rounded-xl border border-neutral-200 p-4">
        ${equipe.length ? `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">${equipe.map(u => `
          <div class="flex items-center justify-between gap-2 p-2 rounded-lg border border-neutral-200">
            <div class="min-w-0"><p class="text-xs font-bold text-neutral-900 truncate">${escaparHtml(u.nome)}${u.id === usuarioLogado.id ? ' <span class="text-neutral-400 font-semibold">(você)</span>' : ''}</p>
              <p class="text-[10px] text-neutral-500 truncate">${escaparHtml(u.cargo || '')}${u.abertas ? ` · ${u.abertas} em aberto` : ''}</p></div>
            ${u.em_producao ? '<span class="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold text-red-700"><span class="w-2 h-2 rounded-full bg-red-600"></span>Em produção</span>' : ''}
          </div>`).join('')}</div>` : '<p class="text-xs text-neutral-400">Ninguém na equipe ainda.</p>'}
      </div>
    </section>`;
}

// ---------------------------------------------------------------------------
// Planos e programas (plano de mídias digitais) — tudo cadastrado aqui, sem código por ano
// ---------------------------------------------------------------------------
const PJ_FREQUENCIAS = {
  semanal: 'Semanal', quinzenal: 'Quinzenal', mensal: 'Mensal', por_mes: 'Vezes por mês', serie: 'Série (nº de episódios)', livre: 'Sob demanda'
};

function pjTextoFrequencia(p) {
  if (!p.frequencia) return '—';
  if (p.frequencia === 'por_mes') return `${p.frequenciaQtd || '?'}x por mês`;
  if (p.frequencia === 'serie') return `Série de ${p.frequenciaQtd || '?'} episódio(s)`;
  return PJ_FREQUENCIAS[p.frequencia] || p.frequencia;
}

function pjChipsCanais(canais) {
  return (canais || []).map(c => `<span class="inline-flex px-1.5 py-0.5 rounded bg-neutral-100 border border-neutral-200 text-[10px] font-bold text-neutral-700 whitespace-nowrap">${escaparHtml(c.rede)}${c.formato ? ` · ${escaparHtml(c.formato)}` : ''}</span>`).join(' ');
}

function pjHtmlLinhaPrograma(p) {
  const pe = pilaresEditoriais.find(x => x.id === p.pilarEditorialId);
  return `
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-neutral-700">
      <span>Pilar editorial: <strong class="text-neutral-900">${pe ? escaparHtml(pe.nome) : '—'}</strong></span>
      <span>Frequência: <strong class="text-neutral-900">${pjTextoFrequencia(p)}</strong></span>
      <span class="flex flex-wrap gap-1">${pjChipsCanais(p.canais) || '<span class="text-neutral-400">sem canais</span>'}</span>
    </div>
    ${p.descricao ? `<p class="text-[11px] text-neutral-600 whitespace-pre-line">${escaparHtml(p.descricao)}</p>` : ''}`;
}

function pjAbrirPlano(id) {
  if (location.hash !== `#plano/${id}`) history.pushState(null, '', `#plano/${id}`);
  pjPlanoAtual = id;
  pjAtual = null;
  if (abaAtual !== 'projetos') navegarGestor('projetos');
  else { pjRenderizar(); window.scrollTo(0, 0); }
}

function pjHtmlPlano(pl) {
  const doPlano = projetos.filter(p => p.planoId === pl.id).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const digital = pl.tipo === 'digital';
  const alterar = pode('projetos.alterar'), inserir = pode('projetos.inserir');
  const valores = pjVeValores();
  const pes = pilaresEditoriais.filter(x => x.plano_id === pl.id).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));
  const somaMetas = pes.reduce((s, x) => s + Number(x.meta_pct || 0), 0);
  const btn = (rot, acao, cls = 'border border-neutral-300 hover:bg-neutral-100') => `<button type="button" onclick="${acao}" class="px-3 py-1.5 rounded text-xs font-bold ${cls}">${rot}</button>`;
  const th = 'py-1.5 pr-2';

  const pilaresHtml = digital ? `
    <section class="space-y-2">
      ${pjTitulo('Pilares editoriais', 'Meta de participação de cada pilar no conteúdo do plano')}
      <div class="bg-white rounded-xl border border-neutral-200 p-4 space-y-3">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <p class="text-[11px] ${Math.round(somaMetas) === 100 ? 'text-neutral-600' : 'text-amber-700 font-bold'}">Soma das metas: ${relFmtPct(somaMetas)}${Math.round(somaMetas) === 100 ? '' : ' (o ideal é 100%)'}</p>
          ${alterar ? btn('+ Pilar editorial', `pjAbrirFormPilarEd('${pl.id}', null)`) : ''}
        </div>
        ${pes.length ? `<div class="overflow-x-auto custom-scrollbar"><table class="w-full text-left text-[11px] text-neutral-700">
          <thead class="text-[10px] uppercase text-neutral-500 border-b border-neutral-200"><tr><th class="${th}">Pilar</th><th class="${th} text-right">Meta</th><th class="${th} text-right">Programas</th><th></th></tr></thead>
          <tbody class="divide-y divide-neutral-100">${pes.map(x => `
            <tr><td class="${th} font-bold text-neutral-900">${escaparHtml(x.nome)}</td>
              <td class="${th} text-right">${relFmtPct(Number(x.meta_pct))}</td>
              <td class="${th} text-right">${doPlano.filter(p => p.pilarEditorialId === x.id).length}</td>
              <td class="py-1.5 text-right whitespace-nowrap">${alterar ? `<button type="button" onclick="pjAbrirFormPilarEd('${pl.id}', '${x.id}')" class="text-[11px] font-bold text-neutral-700 hover:underline">Editar</button>
                <button type="button" onclick="pjExcluirPilarEd('${x.id}')" class="ml-2 text-[11px] font-bold text-red-700 hover:underline">Excluir</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
          : '<p class="text-xs text-neutral-400">Nenhum pilar editorial cadastrado.</p>'}
      </div>
    </section>` : '';

  const custo = pl.tipo === 'operacional';
  const linhaCusto = p => {
    const f = pjFinanceiro(p);
    return `
      <tr class="hover:bg-neutral-50">
        <td class="${th}"><button type="button" onclick="pjAbrirProjeto('${p.id}')" class="font-bold text-neutral-900 hover:text-red-600 hover:underline text-left">${escaparHtml(p.nome)}</button>
          ${p.descricao ? `<div class="text-[10px] text-neutral-500">${escaparHtml(p.descricao)}</div>` : ''}</td>
        <td class="${th} text-right whitespace-nowrap">${f.orcado ? formatarMoeda(f.orcado) : '<span class="text-neutral-400">sem verba</span>'}</td>
        <td class="${th} text-right whitespace-nowrap font-bold">${formatarMoeda(f.gasto)}</td>
        <td class="${th} text-right whitespace-nowrap">${f.aberto ? formatarMoeda(f.aberto) : '—'}</td>
        <td class="${th}">${PJ_SITUACOES[p.situacao] || p.situacao}</td>
        <td class="py-1.5 text-right whitespace-nowrap">${pode('compras.inserir') ? `<button type="button" onclick="pjLancarDespesa('${p.id}')" class="text-[11px] font-bold text-red-700 hover:underline">+ Despesa</button>` : ''}</td>
      </tr>`;
  };
  const linhaProjeto = p => {
    if (custo) return linhaCusto(p);
    const pe = pilaresEditoriais.find(x => x.id === p.pilarEditorialId);
    return `
      <tr class="hover:bg-neutral-50">
        <td class="${th}"><button type="button" onclick="pjAbrirProjeto('${p.id}')" class="font-bold text-neutral-900 hover:text-red-600 hover:underline text-left">${escaparHtml(p.nome)}</button></td>
        ${digital ? `<td class="${th}">${pe ? escaparHtml(pe.nome) : '—'}</td><td class="${th} whitespace-nowrap">${pjTextoFrequencia(p)}</td><td class="${th}"><div class="flex flex-wrap gap-1">${pjChipsCanais(p.canais)}</div></td>` : ''}
        <td class="${th} whitespace-nowrap">${p.dataInicio || p.dataFim ? `${pjData(p.dataInicio && dataDeISO(p.dataInicio))} → ${pjData(p.dataFim && dataDeISO(p.dataFim))}` : '—'}</td>
        ${valores ? (() => { const f = pjFinanceiro(p); return `<td class="${th} text-right whitespace-nowrap">${f.orcado ? formatarMoeda(f.orcado) : '<span class="text-neutral-400">—</span>'}</td>
          <td class="${th} text-right whitespace-nowrap ${f.orcado && f.gasto > f.orcado ? 'text-red-700 font-bold' : ''}">${formatarMoeda(f.gasto)}</td>`; })() : ''}
        <td class="${th}">${PJ_SITUACOES[p.situacao] || p.situacao}</td>
        <td class="py-1.5 text-right">${alterar ? `<button type="button" onclick="${digital ? `pjAbrirFormPrograma('${pl.id}', '${p.id}')` : `pjAbrirEdicao('${p.id}')`}" class="text-[11px] font-bold text-neutral-700 hover:underline">Editar</button>` : ''}</td>
      </tr>`;
  };

  return `
    <button type="button" onclick="pjVoltarLista()" class="text-xs font-bold text-neutral-600 hover:text-red-600">← Todos os projetos</button>
    <div class="glass-card rounded-xl border border-neutral-200 p-4 space-y-2">
      <div class="flex flex-wrap justify-between items-start gap-3">
        <div class="min-w-0">
          <p class="text-[10px] uppercase font-bold text-neutral-500 tracking-wider">Plano ${PJ_TIPOS_PLANO[pl.tipo]} · ${pl.ano} · ${pl.controla_orcamento ? 'com orçamento por frente de trabalho' : 'sem verba prévia (despesas lançadas conforme surgem)'}</p>
          <h2 class="text-xl font-black text-neutral-900 break-words">${escaparHtml(pl.nome)}</h2>
          ${pl.descricao ? `<p class="text-xs text-neutral-600 mt-1 whitespace-pre-line">${escaparHtml(pl.descricao)}</p>` : ''}
        </div>
        <div class="flex flex-wrap gap-2">
          ${alterar ? btn('Editar plano', `pjAbrirFormPlano('${pl.id}')`) : ''}
          ${inserir ? btn('Copiar para outro ano', `pjDuplicarPlano('${pl.id}')`) : ''}
        </div>
      </div>
    </div>
    ${valores ? pjHtmlFinanceiroPlano(pl, doPlano) : ''}
    ${pilaresHtml}
    <section class="space-y-2 pb-6">
      ${pjTitulo(digital ? 'Programas' : custo ? 'Centros de custo' : 'Projetos', digital ? 'Quadros e programas do plano: entram e saem ao longo do ano' : custo ? 'Custos que não são projetos: licenças, equipamentos, ações fora do planejado...' : 'Projetos do plano')}
      <div class="bg-white rounded-xl border border-neutral-200 p-4 space-y-3">
        ${inserir ? `<div class="flex justify-end">${digital ? btn('+ Novo programa', `pjAbrirFormPrograma('${pl.id}', null)`, 'bg-black hover:bg-neutral-800 text-white')
          : btn(custo ? '+ Novo centro de custo' : '+ Novo projeto', `pjNovoProjetoNoPlano('${pl.id}')`, 'bg-black hover:bg-neutral-800 text-white')}</div>` : ''}
        ${custo && doPlano.length ? (() => { const tot = doPlano.map(pjFinanceiro); const soma = k => tot.reduce((s, x) => s + x[k], 0);
          return `<p class="text-[11px] text-neutral-600">Total do plano: <strong class="text-neutral-900">${formatarMoeda(soma('gasto'))}</strong> gasto${soma('orcado') ? ` de ${formatarMoeda(soma('orcado'))} de verba` : ''} · <strong class="text-neutral-900">${formatarMoeda(soma('aberto'))}</strong> a pagar</p>`; })() : ''}
        ${doPlano.length ? `<div class="overflow-x-auto custom-scrollbar"><table class="w-full text-left text-[11px] text-neutral-700">
          <thead class="text-[10px] uppercase text-neutral-500 border-b border-neutral-200"><tr>
            ${custo ? `<th class="${th}">Centro de custo</th><th class="${th} text-right">Verba</th><th class="${th} text-right">Gasto</th><th class="${th} text-right">A pagar</th><th class="${th}">Situação</th><th></th>` : `
            <th class="${th}">${digital ? 'Programa' : 'Projeto'}</th>${digital ? `<th class="${th}">Pilar editorial</th><th class="${th}">Frequência</th><th class="${th}">Canais</th>` : ''}
            <th class="${th}">Período</th>${valores ? `<th class="${th} text-right">Verba</th><th class="${th} text-right">Gasto</th>` : ''}<th class="${th}">Situação</th><th></th>`}</tr></thead>
          <tbody class="divide-y divide-neutral-100">${doPlano.filter(p => p.situacao === 'ativo').map(linhaProjeto).join('')}${doPlano.filter(p => p.situacao !== 'ativo').map(linhaProjeto).join('')}</tbody></table></div>`
          : `<p class="text-xs text-neutral-400">Nenhum ${digital ? 'programa' : 'projeto'} neste plano ainda.</p>`}
      </div>
    </section>`;
}

// Página do plano: verba total x distribuído nos projetos x gasto
function pjHtmlFinanceiroPlano(pl, doPlano) {
  const t = pjTotaisFinanceiros(doPlano);
  const verba = pjVerbaPlano(pl.id);
  const ref = verba != null ? verba : t.orcado;
  const distribuir = verba != null ? verba - t.orcado : null;
  const saldo = ref - t.gasto;
  const tile = (rotulo, valor, detalhe, cor, extra = '') => `
    <div class="bg-white rounded-xl border border-neutral-200 border-l-4 p-3 min-w-0" style="border-left-color:${cor}">
      <p class="text-[10px] uppercase font-bold text-neutral-500 tracking-wider">${rotulo}</p>
      <p class="text-lg font-black text-neutral-900 leading-tight mt-1 break-words">${valor}</p>
      <p class="text-[10px] text-neutral-500">${detalhe}</p>${extra}
    </div>`;
  const definir = pode('projetos.alterar') ? `<button type="button" onclick="pjAbrirFormPlano('${pl.id}')" class="mt-1 text-[11px] font-bold text-red-700 hover:underline">${verba != null ? 'Alterar verba' : 'Definir verba do plano'}</button>` : '';
  return `
    <div class="grid grid-cols-2 md:grid-cols-5 gap-3" aria-label="Orçamento do plano">
      ${tile('Verba do plano', verba != null ? formatarMoeda(verba) : 'Não definida', verba != null ? `budget total de ${pl.ano}` : 'o saldo usa o que foi alocado', '#18181b', definir)}
      ${tile('Alocado nos projetos', formatarMoeda(t.orcado), `soma das frentes de trabalho de ${doPlano.length} item(ns)`, '#3b82f6')}
      ${tile(distribuir != null && distribuir < 0 ? 'Alocado acima da verba' : 'A distribuir', distribuir == null ? '—' : formatarMoeda(Math.abs(distribuir)),
        distribuir == null ? 'defina a verba do plano' : distribuir < 0 ? 'as frentes de trabalho somam mais que a verba' : 'verba ainda sem projeto', distribuir != null && distribuir < 0 ? REL_COR.critico : '#a855f7')}
      ${tile('Gasto', formatarMoeda(t.gasto), t.aberto ? `+ ${formatarMoeda(t.aberto)} a pagar` : 'nada a pagar em aberto', '#ef4444')}
      ${tile('Saldo', ref ? formatarMoeda(saldo) : '—', ref ? `${((t.gasto / ref) * 100).toFixed(1).replace('.', ',')}% executado` : 'sem verba definida', ref && saldo < 0 ? REL_COR.critico : '#10b981')}
    </div>`;
}

// Quadro do Orçamento & Budget: verba, gasto, a pagar e saldo de cada plano (index.html chama)
function pjHtmlOrcamentoPorPlano() {
  const grupos = [...planos, { id: null, nome: 'Sem plano', tipo: null, controla_orcamento: true }]
    .map(pl => {
      const ps = projetos.filter(p => (p.planoId || null) === pl.id);
      const f = ps.map(pjFinanceiro);
      const soma = k => f.reduce((s, x) => s + x[k], 0);
      const verba = pjVerbaPlano(pl.id);
      const orcado = soma('orcado');
      // Referência do saldo: a verba total do plano, quando definida; senão, o que foi alocado nos pilares
      const ref = verba != null ? verba : orcado;
      return { pl, n: ps.length, verba, orcado, ref, gasto: soma('gasto'), aberto: soma('aberto') };
    }).filter(g => g.n || g.verba != null);
  if (!grupos.length) return '';
  const total = k => grupos.reduce((s, g) => s + (g[k] || 0), 0);
  const algumaVerba = grupos.some(g => g.verba != null);
  const th = 'p-3';
  const pctTxt = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1).replace('.', ',')}%` : '—');
  const linha = g => {
    const rot = g.pl.tipo === 'operacional' ? 'centro(s) de custo' : g.pl.tipo === 'digital' ? 'programa(s)' : 'projeto(s)';
    const naoAlocado = g.verba != null ? g.verba - g.orcado : null;
    return `
      <tr class="hover:bg-neutral-50">
        <td class="${th}">${g.pl.id ? `<button type="button" onclick="pjAbrirPlano('${g.pl.id}')" class="font-bold text-neutral-900 hover:text-red-600 hover:underline text-left">${escaparHtml(g.pl.nome)}</button>` : `<span class="font-bold">${escaparHtml(g.pl.nome)}</span>`}
          <div class="text-[10px] text-neutral-500">${g.pl.tipo ? PJ_TIPOS_PLANO[g.pl.tipo] + ' · ' : ''}${g.n} ${rot}${g.pl.controla_orcamento === false ? ' · sem verba prévia' : ''}</div></td>
        ${algumaVerba ? `<td class="${th} text-right whitespace-nowrap">${g.verba != null ? formatarMoeda(g.verba) : g.pl.id && pode('projetos.alterar') ? `<button type="button" onclick="pjAbrirFormPlano('${g.pl.id}')" class="text-[11px] font-bold text-red-700 hover:underline">Definir</button>` : '<span class="text-neutral-400">—</span>'}</td>` : ''}
        <td class="${th} text-right whitespace-nowrap">${g.orcado ? formatarMoeda(g.orcado) : '<span class="text-neutral-400">—</span>'}
          ${naoAlocado != null && Math.abs(naoAlocado) >= 0.01 ? `<div class="text-[10px] font-bold ${naoAlocado < 0 ? 'text-red-700' : 'text-neutral-500'}">${naoAlocado < 0 ? `${formatarMoeda(-naoAlocado)} acima da verba` : `${formatarMoeda(naoAlocado)} a distribuir`}</div>` : ''}</td>
        <td class="${th} text-right whitespace-nowrap font-bold">${formatarMoeda(g.gasto)}</td>
        <td class="${th} text-right whitespace-nowrap">${g.aberto ? formatarMoeda(g.aberto) : '—'}</td>
        <td class="${th} text-right whitespace-nowrap ${g.ref && g.gasto > g.ref ? 'text-red-700 font-bold' : ''}">${g.ref ? formatarMoeda(g.ref - g.gasto) : '—'}</td>
        <td class="${th} text-right whitespace-nowrap">${pctTxt(g.gasto, g.ref)}</td>
      </tr>`;
  };
  return `
    <div class="glass-card rounded-xl border border-neutral-200 overflow-hidden">
      <div class="p-4 border-b border-neutral-200 flex flex-wrap justify-between items-end gap-2">
        <div><h3 class="font-bold text-sm text-neutral-900">Orçamento por plano</h3>
          <p class="text-xs text-neutral-500">Verba do plano, quanto já foi distribuído nas frentes de trabalho dos projetos e quanto foi gasto.${algumaVerba ? ' O saldo considera a verba do plano quando ela está definida.' : ' Defina a verba total de cada plano em "Abrir plano → Editar plano".'}</p></div>
        ${pode('compras.inserir') ? '<button type="button" onclick="navegarGestor(\'compras\'); cmpAbrirFormulario()" class="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-bold">+ Lançar despesa</button>' : ''}
      </div>
      <div class="overflow-x-auto custom-scrollbar"><table class="w-full text-left text-xs text-neutral-700">
        <thead class="text-[10px] uppercase text-neutral-500 border-b border-neutral-200"><tr>
          <th class="${th}">Plano</th>${algumaVerba ? `<th class="${th} text-right">Verba do plano</th>` : ''}<th class="${th} text-right">Alocado nos projetos</th><th class="${th} text-right">Gasto</th><th class="${th} text-right">A pagar</th><th class="${th} text-right">Saldo</th><th class="${th} text-right">% executado</th></tr></thead>
        <tbody class="divide-y divide-neutral-100">${grupos.map(linha).join('')}</tbody>
        <tfoot class="font-bold border-t-2 border-neutral-300"><tr>
          <td class="${th}">Total</td>${algumaVerba ? `<td class="${th} text-right whitespace-nowrap">${formatarMoeda(total('verba'))}</td>` : ''}<td class="${th} text-right whitespace-nowrap">${formatarMoeda(total('orcado'))}</td><td class="${th} text-right whitespace-nowrap">${formatarMoeda(total('gasto'))}</td>
          <td class="${th} text-right whitespace-nowrap">${formatarMoeda(total('aberto'))}</td><td class="${th} text-right whitespace-nowrap">${formatarMoeda(total('ref') - total('gasto'))}</td>
          <td class="${th} text-right">${pctTxt(total('gasto'), total('ref'))}</td></tr></tfoot>
      </table></div>
    </div>`;
}

// Novo projeto (ou centro de custo) já no plano escolhido
function pjNovoProjetoNoPlano(planoId) {
  abrirModalNovoProjeto();
  const sel = pjEl('novoProjetoPlano');
  if (sel) sel.value = planoId;
  const pl = planos.find(x => x.id === planoId);
  const titulo = document.querySelector('#modalNovoProjeto h3');
  if (titulo) titulo.textContent = pl && pl.tipo === 'operacional' ? 'Novo centro de custo' : 'Novo projeto';
}

// --- Janela genérica do módulo ---
function pjModal(html) {
  let modal = pjEl('modalPjEdicao');
  if (!modal) {
    document.body.insertAdjacentHTML('beforeend', '<div id="modalPjEdicao" class="fixed inset-0 bg-black bg-opacity-70 backdrop-blur-sm hidden z-50 flex items-center justify-center p-4"></div>');
    modal = pjEl('modalPjEdicao');
  }
  modal.innerHTML = `<div class="bg-white rounded-xl max-w-lg w-full p-6 shadow-2xl border-t-4 border-red-600 max-h-[92vh] overflow-y-auto custom-scrollbar">${html}</div>`;
  modal.classList.remove('hidden');
}
const pjFecharModal = () => { const m = pjEl('modalPjEdicao'); if (m) m.classList.add('hidden'); };
const PJ_CAMPO = 'w-full border border-neutral-300 rounded p-2 text-xs outline-none focus:ring-2 focus:ring-red-600 bg-white';
const pjRotulo = (para, texto) => `<label for="${para}" class="block text-xs font-bold uppercase text-neutral-700 mb-1">${texto}</label>`;
const pjBotoesForm = rotulo => `<div class="flex justify-end gap-2 pt-3 border-t border-neutral-100">
  <button type="button" onclick="pjFecharModal()" class="px-3 py-1.5 border rounded text-xs font-bold">Cancelar</button>
  <button type="submit" class="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-bold">${rotulo}</button></div>`;

// --- Plano ---
function pjAbrirFormPlano(id) {
  if (!usuarioPodeGerir(id ? 'projetos.alterar' : 'projetos.inserir')) return;
  const pl = id ? planos.find(x => x.id === id) : null;
  pjModal(`
    <h3 class="text-base font-black text-neutral-900 mb-4">${pl ? 'Editar plano' : 'Novo plano'}</h3>
    <form onsubmit="pjSalvarPlano(event, ${pl ? `'${pl.id}'` : 'null'})" class="space-y-3">
      <div>${pjRotulo('pjPlNome', 'Nome *')}<input id="pjPlNome" required maxlength="120" value="${pjAttr(pl ? pl.nome : '')}" placeholder="Ex: Redes Sociais 2028" class="${PJ_CAMPO}"></div>
      <div class="grid grid-cols-2 gap-3">
        <div>${pjRotulo('pjPlTipo', 'Tipo *')}<select id="pjPlTipo" class="${PJ_CAMPO}">${Object.entries(PJ_TIPOS_PLANO).map(([v, r]) => `<option value="${v}" ${pl && pl.tipo === v ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
        <div>${pjRotulo('pjPlAno', 'Ano *')}<input id="pjPlAno" type="number" min="2020" max="2100" required value="${pl ? pl.ano : new Date().getFullYear() + 1}" class="${PJ_CAMPO}"></div>
      </div>
      ${pjVeValores() ? `<div>${pjRotulo('pjPlVerba', 'Verba total do plano (R$)')}<input id="pjPlVerba" type="number" step="0.01" min="0" value="${pl && pjVerbaPlano(pl.id) != null ? pjVerbaPlano(pl.id) : ''}" placeholder="Ex: 850000 — deixe em branco se não houver" class="${PJ_CAMPO}">
        <p class="text-[10px] text-neutral-500 mt-1">É o budget do ano para o plano. Depois, distribua a verba nas frentes de trabalho de cada projeto; a tela mostra quanto ainda falta distribuir.</p></div>` : ''}
      <label class="flex items-start gap-2 text-xs text-neutral-800"><input id="pjPlOrcamento" type="checkbox" ${!pl || pl.controla_orcamento ? 'checked' : ''} class="mt-0.5 accent-red-600">
        <span><strong>Controla orçamento por frente de trabalho</strong><span class="block text-[11px] text-neutral-500">Desmarque quando não há verba definida: as despesas são lançadas conforme surgem, sem alerta de estouro.</span></span></label>
      <div>${pjRotulo('pjPlDescricao', 'Descrição')}<textarea id="pjPlDescricao" rows="3" maxlength="2000" class="${PJ_CAMPO}">${escaparHtml(pl ? pl.descricao || '' : '')}</textarea></div>
      ${pjBotoesForm(pl ? 'Salvar' : 'Criar plano')}
    </form>`);
  pjEl('pjPlNome').focus();
}

async function pjSalvarPlano(e, id) {
  e.preventDefault();
  if (!usuarioPodeGerir(id ? 'projetos.alterar' : 'projetos.inserir')) return;
  const dados = {
    nome: pjEl('pjPlNome').value.trim(), tipo: pjEl('pjPlTipo').value, ano: Number(pjEl('pjPlAno').value),
    controla_orcamento: pjEl('pjPlOrcamento').checked, descricao: pjEl('pjPlDescricao').value.trim() || null
  };
  const campoVerba = pjEl('pjPlVerba');
  const verbaTxt = campoVerba ? campoVerba.value.trim() : null;
  const verba = verbaTxt ? pjNumero(verbaTxt) : null;
  if (verbaTxt && (verba == null || verba < 0)) { notificar('Informe uma verba válida (0 ou mais) ou deixe em branco.', 'erro'); return; }
  await comBotaoOcupado(e, async () => {
    const q = id ? clienteSupabase.from('planos').update(dados).eq('id', id).select('id')
      : clienteSupabase.from('planos').insert({ ...dados, ordem: Math.max(0, ...planos.map(x => x.ordem || 0)) + 1 }).select('id');
    const { data, error } = await q;
    if (error || !data || !data.length) { notificar(`Não foi possível salvar o plano: ${error ? (error.code === '23505' ? 'já existe um plano com esse nome.' : mensagemErro(error)) : 'sem permissão.'}`, 'erro'); return; }
    const planoId = id || data[0].id;
    // Verba total do plano (tabela própria, protegida para perfis financeiros)
    let avisoVerba = '';
    if (campoVerba) {
      const antes = pjVerbaPlano(planoId);
      const r = verba != null
        ? (antes !== verba ? await clienteSupabase.from('plano_verbas').upsert({ plano_id: planoId, verba, atualizado_em: new Date().toISOString() }) : { error: null })
        : (antes != null ? await clienteSupabase.from('plano_verbas').delete().eq('plano_id', planoId) : { error: null });
      if (r.error) avisoVerba = ` A verba não foi gravada: ${mensagemErro(r.error)}`;
    }
    pjFecharModal();
    notificar((id ? 'Plano atualizado.' : `Plano "${dados.nome}" criado${verba != null ? ` com verba de ${formatarMoeda(verba)}` : ''}.`) + avisoVerba, avisoVerba ? 'erro' : undefined);
    await recarregarDados();
    if (!id) pjAbrirPlano(data[0].id); else pjRenderizar();
  });
}

async function pjDuplicarPlano(id) {
  if (!usuarioPodeGerir('projetos.inserir')) return;
  const pl = planos.find(x => x.id === id);
  if (!pl) return;
  const ano = pl.ano + 1;
  const r = await abrirDialogo({
    titulo: 'Copiar plano para outro ano',
    mensagem: `Cria um plano novo a partir de "${pl.nome}", com os pilares editoriais, os ${pl.tipo === 'digital' ? 'programas' : 'projetos'} ativos (datas avançadas para ${ano}) e as frentes de trabalho com os mesmos valores, para você ajustar. Atividades, despesas e KPIs não são copiados.\n\nNome do novo plano:`,
    campoTexto: { rotulo: 'Nome do novo plano *', placeholder: pl.nome.replace(/\d{4}/, String(ano)), obrigatorio: true },
    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: `Copiar para ${ano}`, valor: 'ok', estilo: 'vermelho' }]
  });
  if (r.valor !== 'ok') return;
  const { data, error } = await clienteSupabase.rpc('duplicar_plano', { p_origem: id, p_nome: r.texto, p_ano: ano });
  if (error) { notificar(`Não foi possível copiar: ${error.code === '23505' ? 'já existe um plano com esse nome.' : mensagemErro(error)}`, 'erro'); return; }
  notificar(`Plano "${r.texto}" criado para ${ano}.`);
  await recarregarDados();
  pjAbrirPlano(data);
}

// --- Pilar editorial ---
function pjAbrirFormPilarEd(planoId, id) {
  if (!usuarioPodeGerir('projetos.alterar')) return;
  const x = id ? pilaresEditoriais.find(p => p.id === id) : null;
  pjModal(`
    <h3 class="text-base font-black text-neutral-900 mb-4">${x ? 'Editar pilar editorial' : 'Novo pilar editorial'}</h3>
    <form onsubmit="pjSalvarPilarEd(event, '${planoId}', ${x ? `'${x.id}'` : 'null'})" class="space-y-3">
      <div>${pjRotulo('pjPeNome', 'Nome *')}<input id="pjPeNome" required maxlength="120" value="${pjAttr(x ? x.nome : '')}" placeholder="Ex: Conhecimento técnico" class="${PJ_CAMPO}"></div>
      <div class="grid grid-cols-2 gap-3">
        <div>${pjRotulo('pjPeMeta', 'Meta de participação (%)')}<input id="pjPeMeta" type="number" min="0" max="100" step="0.5" value="${x ? Number(x.meta_pct) : 0}" class="${PJ_CAMPO}"></div>
        <div>${pjRotulo('pjPeOrdem', 'Ordem')}<input id="pjPeOrdem" type="number" min="0" max="999" value="${x ? x.ordem : pilaresEditoriais.filter(p => p.plano_id === planoId).length + 1}" class="${PJ_CAMPO}"></div>
      </div>
      ${pjBotoesForm(x ? 'Salvar' : 'Adicionar')}
    </form>`);
  pjEl('pjPeNome').focus();
}

async function pjSalvarPilarEd(e, planoId, id) {
  e.preventDefault();
  const dados = { nome: pjEl('pjPeNome').value.trim(), meta_pct: Number(pjEl('pjPeMeta').value || 0), ordem: Number(pjEl('pjPeOrdem').value || 0) };
  if (!(dados.meta_pct >= 0 && dados.meta_pct <= 100)) { notificar('A meta deve ficar entre 0% e 100%.', 'erro'); return; }
  await comBotaoOcupado(e, async () => {
    const q = id ? clienteSupabase.from('plano_pilares_editoriais').update(dados).eq('id', id).select('id')
      : clienteSupabase.from('plano_pilares_editoriais').insert({ ...dados, plano_id: planoId }).select('id');
    const { data, error } = await q;
    if (error || !data || !data.length) { notificar(`Não foi possível salvar: ${error ? (error.code === '23505' ? 'já existe um pilar com esse nome no plano.' : mensagemErro(error)) : 'sem permissão.'}`, 'erro'); return; }
    pjFecharModal();
    notificar('Pilar editorial salvo.');
    await pjCarregarPlanos();
    pjRenderizar();
  });
}

async function pjExcluirPilarEd(id) {
  if (!usuarioPodeGerir('projetos.alterar')) return;
  const x = pilaresEditoriais.find(p => p.id === id);
  if (!x) return;
  const usados = projetos.filter(p => p.pilarEditorialId === id).length;
  const r = await abrirDialogo({
    titulo: 'Excluir pilar editorial?',
    mensagem: `"${x.nome}" sai do plano.${usados ? ` Os ${usados} programa(s) ligados a ele ficam sem pilar editorial (dá para escolher outro depois).` : ''}`,
    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Excluir', valor: 'ok', estilo: 'vermelho' }]
  });
  if (r.valor !== 'ok') return;
  const { error } = await clienteSupabase.from('plano_pilares_editoriais').delete().eq('id', id);
  if (error) { notificar(`Não foi possível excluir: ${mensagemErro(error)}`, 'erro'); return; }
  notificar('Pilar editorial excluído.');
  await recarregarDados();
  pjRenderizar();
}

// --- Programa ---
function pjOpcoesLista(lista, atual) {
  const nomes = typeof cadNomes === 'function' ? cadNomes(lista) : [];
  const todos = atual && !nomes.includes(atual) ? [...nomes, atual] : nomes;
  return '<option value="">Selecione...</option>' + todos.map(n => `<option value="${pjAttr(n)}" ${n === atual ? 'selected' : ''}>${escaparHtml(n)}</option>`).join('');
}

function pjLinhaCanal(c = {}) {
  return `<div class="flex gap-2 items-center" data-pj-canal>
    <select aria-label="Rede" data-pj-rede class="${PJ_CAMPO}">${pjOpcoesLista('conteudo_rede', c.rede)}</select>
    <select aria-label="Formato" data-pj-formato class="${PJ_CAMPO}">${pjOpcoesLista('conteudo_formato', c.formato)}</select>
    <button type="button" onclick="this.closest('[data-pj-canal]').remove()" aria-label="Remover canal" class="px-2 text-neutral-500 hover:text-red-700 text-base leading-none">×</button>
  </div>`;
}

function pjAtualizarCampoQtd() {
  const f = pjEl('pjPrFreq').value;
  pjEl('pjPrBlocoQtd').classList.toggle('hidden', f !== 'por_mes' && f !== 'serie');
  pjEl('pjPrQtdRotulo').textContent = f === 'serie' ? 'Nº de episódios *' : 'Vezes por mês *';
  pjEl('pjPrQtd').required = f === 'por_mes' || f === 'serie';
}

function pjAbrirFormPrograma(planoId, id) {
  if (!usuarioPodeGerir(id ? 'projetos.alterar' : 'projetos.inserir')) return;
  const pl = planos.find(x => x.id === planoId);
  const p = id ? projetos.find(x => x.id === id) : null;
  const pes = pilaresEditoriais.filter(x => x.plano_id === planoId).sort((a, b) => a.ordem - b.ordem);
  const inicioPadrao = pl ? `${pl.ano}-01-01` : '', fimPadrao = pl ? `${pl.ano}-12-31` : '';
  pjModal(`
    <h3 class="text-base font-black text-neutral-900">${p ? 'Editar programa' : 'Novo programa'}</h3>
    <p class="text-xs text-neutral-500 mb-4">${pl ? escaparHtml(pl.nome) : ''}</p>
    <form onsubmit="pjSalvarPrograma(event, '${planoId}', ${p ? `'${p.id}'` : 'null'})" class="space-y-3">
      <div>${pjRotulo('pjPrNome', 'Nome *')}<input id="pjPrNome" required maxlength="200" value="${pjAttr(p ? p.nome : '')}" placeholder="Ex: De Olho na Peça" class="${PJ_CAMPO}"></div>
      <div>${pjRotulo('pjPrDescricao', 'Descrição')}<textarea id="pjPrDescricao" rows="2" maxlength="2000" class="${PJ_CAMPO}">${escaparHtml(p ? p.descricao : '')}</textarea></div>
      <div>${pjRotulo('pjPrPilar', 'Pilar editorial')}<select id="pjPrPilar" class="${PJ_CAMPO}"><option value="">Sem pilar</option>${pes.map(x => `<option value="${x.id}" ${p && p.pilarEditorialId === x.id ? 'selected' : ''}>${escaparHtml(x.nome)} (${relFmtPct(Number(x.meta_pct))})</option>`).join('')}</select></div>
      <div class="grid grid-cols-2 gap-3">
        <div>${pjRotulo('pjPrFreq', 'Frequência *')}<select id="pjPrFreq" required onchange="pjAtualizarCampoQtd()" class="${PJ_CAMPO}">${Object.entries(PJ_FREQUENCIAS).map(([v, r]) => `<option value="${v}" ${(p ? p.frequencia : 'semanal') === v ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
        <div id="pjPrBlocoQtd"><label id="pjPrQtdRotulo" for="pjPrQtd" class="block text-xs font-bold uppercase text-neutral-700 mb-1">Quantidade</label><input id="pjPrQtd" type="number" min="1" max="365" value="${p && p.frequenciaQtd ? p.frequenciaQtd : ''}" class="${PJ_CAMPO}"></div>
      </div>
      <div>
        <p class="block text-xs font-bold uppercase text-neutral-700 mb-1">Canais (rede e formato)</p>
        <div id="pjPrCanais" class="space-y-2">${(p && p.canais.length ? p.canais : [{}]).map(pjLinhaCanal).join('')}</div>
        <button type="button" onclick="pjEl('pjPrCanais').insertAdjacentHTML('beforeend', pjLinhaCanal())" class="mt-2 px-3 py-1 border border-dashed border-neutral-400 rounded text-[11px] font-bold text-neutral-700 hover:bg-neutral-50 w-full">+ Canal</button>
        <p class="text-[10px] text-neutral-500 mt-1">Redes e formatos vêm de Admin → Cadastros → Conteúdo digital.</p>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div>${pjRotulo('pjPrInicio', 'Início')}<input id="pjPrInicio" type="date" value="${pjAttr(p ? p.dataInicio || '' : inicioPadrao)}" class="${PJ_CAMPO}"></div>
        <div>${pjRotulo('pjPrFim', 'Fim')}<input id="pjPrFim" type="date" value="${pjAttr(p ? p.dataFim || '' : fimPadrao)}" class="${PJ_CAMPO}"></div>
      </div>
      <div>${pjRotulo('pjPrSituacao', 'Situação')}<select id="pjPrSituacao" class="${PJ_CAMPO}">${Object.entries(PJ_SITUACOES).map(([v, r]) => `<option value="${v}" ${(p ? p.situacao : 'ativo') === v ? 'selected' : ''}>${r}</option>`).join('')}</select>
        <p class="text-[10px] text-neutral-500 mt-1">Para tirar um programa do ar, marque "Encerrado" e ajuste o fim: o histórico de peças e resultados continua.</p></div>
      ${pjBotoesForm(p ? 'Salvar' : 'Criar programa')}
    </form>`);
  pjAtualizarCampoQtd();
  pjEl('pjPrNome').focus();
}

async function pjSalvarPrograma(e, planoId, id) {
  e.preventDefault();
  if (!usuarioPodeGerir(id ? 'projetos.alterar' : 'projetos.inserir')) return;
  const canais = [...document.querySelectorAll('#pjPrCanais [data-pj-canal]')]
    .map(l => ({ rede: l.querySelector('[data-pj-rede]').value, formato: l.querySelector('[data-pj-formato]').value }))
    .filter(c => c.rede);
  const dados = {
    plano_id: planoId, nome: pjEl('pjPrNome').value.trim(), descricao: pjEl('pjPrDescricao').value.trim(),
    pilar_editorial_id: pjEl('pjPrPilar').value, frequencia: pjEl('pjPrFreq').value, frequencia_qtd: pjEl('pjPrQtd').value,
    canais, data_inicio: pjEl('pjPrInicio').value, data_fim: pjEl('pjPrFim').value, situacao: pjEl('pjPrSituacao').value
  };
  if (dados.data_inicio && dados.data_fim && dados.data_fim < dados.data_inicio) { notificar('O fim não pode ser antes do início.', 'erro'); return; }
  await comBotaoOcupado(e, async () => {
    const { data, error } = await clienteSupabase.rpc('salvar_programa', { p_id: id, p_dados: dados });
    if (error) { notificar(`Não foi possível salvar o programa: ${error.code === '23505' ? 'já existe um programa com esse nome neste plano.' : mensagemErro(error)}`, 'erro'); return; }
    pjFecharModal();
    notificar(id ? 'Programa atualizado.' : `Programa "${dados.nome}" criado, com a frente de trabalho "Despesas de produção" para lançar os gastos.`);
    await recarregarDados();
    pjRenderizar();
  });
}
