// ===== CAMPANHAS DE TRADE MARKETING =====
// Fluxo: solicitação (formulário público ou criação interna) → triagem e análise (matriz de priorização)
// → decisão → planejamento em atividades → execução → aferição de resultados → encerramento com resultados.
// A execução (atividades, que terminam) é separada da aferição (acompanhamento dos resultados, que pode levar meses).
// Usa as globais de index.html e admin.js; as regras e permissões são conferidas no banco (funções campanha_*).

let cpCampanhas = [];
let cpFiltro = { ano: '', regional: '', fase: 'abertas', busca: '' };
let cpDetalheId = null;

const CP_FASES = [
  { id: 'abertas', rotulo: 'Em andamento', status: ['Recebida', 'Em análise', 'Readequação', 'Validação financeira', 'Aprovação comercial', 'Aprovada', 'Em execução', 'Em aferição'] },
  { id: 'triagem', rotulo: 'Montagem', status: ['Recebida', 'Em análise', 'Readequação'] },
  { id: 'aprovacao', rotulo: 'Em aprovação', status: ['Validação financeira', 'Aprovação comercial'] },
  { id: 'execucao', rotulo: 'Aprovadas e em execução', status: ['Aprovada', 'Em execução'] },
  { id: 'afericao', rotulo: 'Aferição de resultados', status: ['Em aferição'] },
  { id: 'finalizadas', rotulo: 'Finalizadas', status: ['Encerrada', 'Reprovada', 'Cancelada'] },
  { id: 'todas', rotulo: 'Todas', status: null }
];
const CP_STATUS_COR = {
  'Recebida': 'bg-sky-100 text-sky-800', 'Em análise': 'bg-amber-100 text-amber-800', 'Readequação': 'bg-orange-200 text-orange-900',
  'Validação financeira': 'bg-cyan-100 text-cyan-900', 'Aprovação comercial': 'bg-blue-100 text-blue-900',
  'Reprovada': 'bg-neutral-300 text-neutral-700', 'Aprovada': 'bg-emerald-100 text-emerald-800', 'Em execução': 'bg-violet-100 text-violet-800',
  'Em aferição': 'bg-indigo-100 text-indigo-800', 'Encerrada': 'bg-neutral-900 text-white', 'Cancelada': 'bg-neutral-200 text-neutral-500'
};
const CP_APROVADAS = ['Aprovada', 'Em execução', 'Em aferição', 'Encerrada'];
const CP_ANTES_DECISAO = ['Recebida', 'Em análise', 'Readequação'];
const CP_EDITAVEIS = ['Recebida', 'Em análise', 'Readequação', 'Aprovada', 'Em execução'];
const CP_EXCLUIVEIS = ['Recebida', 'Em análise', 'Readequação', 'Reprovada', 'Cancelada'];

// Matriz de priorização (pesos do Universal Trade Hub)
const CP_CRITERIOS = [
  { k: 'retorno', r: 'Potencial de retorno comercial', peso: 25, ajuda: 'Crescimento esperado de faturamento, sell-out ou mix frente ao investimento.' },
  { k: 'alinhamento', r: 'Alinhamento estratégico', peso: 20, ajuda: 'Aderência às marcas, categorias e prioridades do ano.' },
  { k: 'relevancia', r: 'Relevância do cliente', peso: 15, ajuda: 'Porte, potencial e importância do cliente para a regional.' },
  { k: 'contrapartida', r: 'Contrapartida do cliente', peso: 15, ajuda: 'Participação financeira, compromisso de compra, espaço, dados de sell-out.' },
  { k: 'mensuracao', r: 'Capacidade de mensuração', peso: 10, ajuda: 'Indicador claro, fonte de dados e período de acompanhamento definidos.' },
  { k: 'orcamento', r: 'Adequação ao orçamento', peso: 10, ajuda: 'Cabe na verba disponível sem comprometer outras ações.' },
  { k: 'operacional', r: 'Viabilidade operacional', peso: 5, ajuda: 'Prazo, equipe e logística compatíveis.' }
];
function cpClassificacao(total) {
  if (total === null || total === undefined) return '';
  if (total >= 85) return 'Prioridade estratégica';
  if (total >= 70) return 'Alta prioridade';
  if (total >= 50) return 'Prioridade moderada';
  if (total >= 30) return 'Necessita readequação';
  return 'Não recomendado';
}
function cpCorClassificacao(total) {
  if (total === null || total === undefined) return 'bg-neutral-100 text-neutral-500';
  if (total >= 85) return 'bg-emerald-600 text-white';
  if (total >= 70) return 'bg-emerald-100 text-emerald-800';
  if (total >= 50) return 'bg-amber-100 text-amber-800';
  if (total >= 30) return 'bg-orange-200 text-orange-900';
  return 'bg-red-100 text-red-800';
}

// Atividades sugeridas por modelo: [título, dias em relação ao início da campanha, horas previstas]
const CP_MODELOS_ATIVIDADES = {
  treinamento: [['Alinhar conteúdo, público e agenda com o cliente', -20, 2], ['Definir instrutor e preparar o material didático', -15, 6],
    ['Organizar logística (local, equipamentos, deslocamento)', -10, 3], ['Divulgar e confirmar os participantes', -7, 2],
    ['Realizar o treinamento', 0, 8], ['Consolidar lista de presença e avaliação', 1, 2]],
  brindes: [['Definir itens e quantidades', -10, 1], ['Separar do estoque ou contratar a produção', -8, 3],
    ['Aprovar arte da personalização', -6, 2], ['Enviar os brindes ao cliente', -2, 2], ['Confirmar recebimento e distribuição', 1, 1]],
  uniformes: [['Levantar peças e tamanhos', -25, 2], ['Criar e aprovar a arte', -20, 4], ['Cotar e contratar a confecção', -18, 3],
    ['Acompanhar a produção', -5, 2], ['Entregar os uniformes', -1, 2]],
  incentivo: [['Definir mecânica, metas e premiação', -25, 4], ['Elaborar o regulamento', -20, 4], ['Criar as peças de divulgação', -15, 6],
    ['Lançar a campanha com o cliente', 0, 2], ['Acompanhar a apuração', 7, 3], ['Entregar a premiação', 30, 3]],
  pdv: [['Levantar medidas e fotos do local', -18, 2], ['Criar e aprovar a arte', -14, 6], ['Cotar e contratar a produção', -12, 3],
    ['Acompanhar a produção', -5, 2], ['Instalar ou entregar os materiais', 0, 4], ['Registrar fotos da instalação', 1, 1]],
  evento: [['Briefing e alinhamento com o cliente', -40, 2], ['Planejar estrutura, ativações e brindes', -30, 6], ['Contratar fornecedores', -25, 4],
    ['Produzir materiais e comunicação', -15, 8], ['Organizar logística e deslocamento da equipe', -5, 3], ['Executar o evento', 0, 8],
    ['Relatório pós-evento', 2, 3]],
  outros: [['Planejamento detalhado da ação', -20, 4], ['Contratações e materiais', -15, 4], ['Executar a ação', 0, 6],
    ['Registro e relatório de execução', 2, 2]]
};

// ---------- Carga ----------
async function cpCarregar() {
  if (!pode('campanhas.ver')) { cpCampanhas = []; cpAtualizarBadge(); return; }
  const { data, error } = await clienteSupabase.from('campanhas').select('*').order('criado_em', { ascending: false });
  // Banco ainda sem a tabela (migração pendente): a aplicação segue funcionando sem a aba
  cpCampanhas = error ? [] : (data || []);
  if (error) console.warn('Campanhas:', error.message);
  if (typeof cpCarregarFluxo === 'function') await cpCarregarFluxo();
  cpAtualizarBadge();
}

function cpAtualizarBadge() {
  const b = document.getElementById('badgeCampanhas');
  if (!b) return;
  // Para quem monta: solicitações novas, ajustes pedidos e campanhas aprovadas ainda sem atividades
  const n = podeAlgum('campanhas.alterar', 'campanhas.aprovar', 'campanhas.enviar_aprovacao')
    ? cpCampanhas.filter(c => c.status === 'Recebida' || c.status === 'Readequação' || (c.status === 'Aprovada' && !cpAtividades(c.id).length)).length : 0;
  b.textContent = n;
  b.classList.toggle('hidden', !n);
}

const cpPorId = id => cpCampanhas.find(c => c.id === id) || null;
const cpAtividades = id => tarefas.filter(t => t.campanhaId === id);
const cpHoje = () => dataLocalISO();
const cpBadge = s => `<span class="inline-block text-[10px] font-black px-1.5 py-0.5 rounded whitespace-nowrap ${CP_STATUS_COR[s] || 'bg-neutral-200'}">${escaparHtml(s).toUpperCase()}</span>`;
const cpMoeda = v => (v === null || v === undefined || v === '') ? '—' : formatarMoeda(Number(v));
const cpCliente = c => c.cliente_fantasia || c.cliente_razao || '—';
const cpAfericaoVencida = c => c.status === 'Em aferição' && c.afericao_ate && c.afericao_ate < cpHoje();
function cpModelos(c) {
  const tipos = [c.tipo_acao, ...(c.tipos_complementares || [])];
  const itens = typeof cadItens === 'function' ? cadItens('trade_tipo_acao') : [];
  return [...new Set(tipos.map(n => { const it = itens.find(x => x.nome === n); return (it && it.config && it.config.modelo) || 'outros'; }))];
}

// ---------- SLAs (fotografia gravada na campanha: campanhas.slas) ----------
function cpConclusaoMarco(c, marco) {
  if (marco === 'triagem') return c.origem === 'interna' ? c.criado_em : (c.analisado_em || c.decidido_em);
  if (marco === 'decisao') return c.decidido_em;
  if (marco === 'execucao') return c.execucao_concluida_em;
  if (marco === 'encerramento') return c.encerrada_em;
  return null;
}
// Situação de um prazo: cumprido, cumprido com atraso, atrasado, no prazo, informativo ou não se aplica
function cpSituacaoSla(c, s) {
  if (!s.marco) return { id: 'info', rotulo: s.responsavel === 'solicitante' ? 'Do solicitante' : 'Informativo', cor: 'bg-neutral-100 text-neutral-600' };
  const feito = cpConclusaoMarco(c, s.marco);
  if (feito) {
    const dia = dataLocalISO(new Date(feito));
    return !s.prazo || dia <= s.prazo
      ? { id: 'cumprido', rotulo: `Cumprido em ${formatarData(dia)}`, cor: 'bg-emerald-100 text-emerald-800' }
      : { id: 'atraso', rotulo: `Cumprido com atraso (${formatarData(dia)})`, cor: 'bg-amber-100 text-amber-800' };
  }
  if (['Reprovada', 'Cancelada', 'Encerrada'].includes(c.status)) return { id: 'na', rotulo: 'Não se aplica', cor: 'bg-neutral-100 text-neutral-500' };
  if (!s.prazo) return { id: 'na', rotulo: '—', cor: 'bg-neutral-100 text-neutral-500' };
  const hoje = cpHoje();
  if (hoje > s.prazo) return { id: 'vencido', rotulo: 'Atrasado', cor: 'bg-red-600 text-white' };
  const faltam = Math.round((Date.parse(`${s.prazo}T12:00:00`) - Date.parse(`${hoje}T12:00:00`)) / 86400000);
  return { id: 'prazo', rotulo: faltam === 0 ? 'No prazo · vence hoje' : `No prazo · faltam ${faltam} dia(s)`, cor: 'bg-sky-100 text-sky-800' };
}
const cpSlas = c => Array.isArray(c.slas) ? c.slas : [];
const cpSlaVencido = c => cpSlas(c).some(s => cpSituacaoSla(c, s).id === 'vencido');

function cpHtmlSlasCampanha(c) {
  const slas = cpSlas(c);
  if (!slas.length) return '';
  return `<section class="border border-neutral-200 rounded-lg">
    <div class="px-3 py-2 bg-neutral-50 rounded-t-lg">
      <h4 class="text-xs font-black text-neutral-900">⏱ SLAs do pedido</h4>
      <p class="text-[10px] text-neutral-500">Prazos informados ao solicitante no envio, conforme o tipo de ação e as datas (Admin → SLAs de campanhas).</p>
    </div>
    <table class="w-full text-[11px]"><tbody>
      ${slas.map(s => {
        const sit = cpSituacaoSla(c, s);
        return `<tr class="border-t border-neutral-100 align-top">
          <td class="p-2"><span class="font-bold text-neutral-900">${escaparHtml(s.etapa)}</span>
            <span class="ml-1 text-[9px] font-black px-1 rounded ${s.responsavel === 'solicitante' ? 'bg-amber-100 text-amber-800' : 'bg-neutral-200 text-neutral-700'}">${s.responsavel === 'solicitante' ? 'SOLICITANTE' : 'MARKETING'}</span></td>
          <td class="p-2 text-neutral-600 whitespace-nowrap">${escaparHtml(tfTextoDias(s.dias, s.contagem))} ${escaparHtml(TF_REFERENCIA_SLA[s.referencia] || '')}</td>
          <td class="p-2 font-bold whitespace-nowrap tabular-nums">${s.prazo ? `até ${formatarData(s.prazo)}` : '—'}</td>
          <td class="p-2 text-right"><span class="text-[10px] font-black px-1.5 py-0.5 rounded whitespace-nowrap ${sit.cor}">${escaparHtml(sit.rotulo)}</span></td>
        </tr>`;
      }).join('')}
    </tbody></table>
  </section>`;
}

// ---------- Aba ----------
function cpAbrir() {
  const sec = document.getElementById('gestor-secao-campanhas');
  if (!sec) return;
  const anos = [...new Set(cpCampanhas.map(c => String(c.criado_em || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const regionais = [...new Set(cpCampanhas.map(c => c.regional).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  if (cpFiltro.ano && !anos.includes(cpFiltro.ano)) cpFiltro.ano = '';
  if (cpFiltro.regional && !regionais.includes(cpFiltro.regional)) cpFiltro.regional = '';
  const opt = (v, r, atual) => `<option value="${escaparHtml(v)}" ${v === atual ? 'selected' : ''}>${escaparHtml(r)}</option>`;

  sec.innerHTML = `
    <div class="glass-card p-5 rounded-xl border border-neutral-200">
      <div class="flex flex-wrap justify-between items-start gap-3">
        <div>
          <h2 class="text-lg font-black text-neutral-900">🎯 Campanhas de Trade Marketing</h2>
          <p class="text-xs text-neutral-500 max-w-2xl">Solicitações das regionais (formulário público) e campanhas criadas pelo Marketing: triagem, análise com matriz de priorização,
            decisão, execução em atividades e, separadamente, a aferição dos resultados até o encerramento.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" onclick="cpCopiarLink()" class="px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-xs font-bold">🔗 Copiar link do formulário</button>
          ${pode('campanhas.inserir') ? `<button type="button" onclick="tfAbrirInterno()" class="px-3 py-1.5 rounded bg-red-600 hover:bg-red-700 text-white text-xs font-black">+ Nova campanha</button>` : ''}
        </div>
      </div>
      <div class="mt-4 flex flex-wrap gap-3 items-end text-xs">
        <div><label for="cpFiltroAno" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">Ano da solicitação</label>
          <select id="cpFiltroAno" onchange="cpFiltro.ano=this.value; cpAbrir()" class="border border-neutral-300 rounded p-2 text-xs">${opt('', 'Todos', cpFiltro.ano)}${anos.map(a => opt(a, a, cpFiltro.ano)).join('')}</select></div>
        <div><label for="cpFiltroRegional" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">Regional</label>
          <select id="cpFiltroRegional" onchange="cpFiltro.regional=this.value; cpAbrir()" class="border border-neutral-300 rounded p-2 text-xs">${opt('', 'Todas', cpFiltro.regional)}${regionais.map(r => opt(r, r, cpFiltro.regional)).join('')}</select></div>
      </div>
    </div>
    <div id="cp-indicadores"></div>
    <div id="cp-quebras" class="grid grid-cols-1 lg:grid-cols-2 gap-4"></div>
    <div class="glass-card p-5 rounded-xl border border-neutral-200">
      <div class="flex flex-wrap justify-between items-end gap-3 mb-3">
        <div id="cp-fases" class="flex flex-wrap gap-2 text-xs font-bold" role="tablist" aria-label="Fases"></div>
        <div><label for="cpBusca" class="sr-only">Buscar campanha</label>
          <input id="cpBusca" type="search" value="${escaparHtml(cpFiltro.busca)}" oninput="cpFiltro.busca=this.value; cpRenderLista()" placeholder="Buscar código, cliente, título..." class="border border-neutral-300 rounded p-2 text-xs w-64 max-w-full"></div>
      </div>
      <div id="cp-lista"></div>
    </div>`;
  cpRenderIndicadores();
  cpRenderLista();
}

function cpAoAtualizarDados() {
  cpAtualizarBadge();
  const sec = document.getElementById('gestor-secao-campanhas');
  const modal = document.getElementById('cpModal');
  const detalheAberto = modal && !modal.classList.contains('hidden');
  if (detalheAberto) cpRenderDetalhe();
  if (!sec || sec.classList.contains('hidden')) return;
  const foco = document.activeElement;
  if (foco && sec.contains(foco) && /INPUT|SELECT|TEXTAREA/.test(foco.tagName)) { cpRenderLista(); return; }
  cpAbrir();
}

function cpBase() {
  return cpCampanhas.filter(c => (!cpFiltro.ano || String(c.criado_em || '').startsWith(cpFiltro.ano))
    && (!cpFiltro.regional || c.regional === cpFiltro.regional));
}

// ---------- Indicadores ----------
function cpRenderIndicadores() {
  const base = cpBase();
  const alvo = document.getElementById('cp-indicadores');
  const quebras = document.getElementById('cp-quebras');
  if (!alvo) return;
  const decididas = base.filter(c => c.decidido_em);
  const aprovadas = base.filter(c => CP_APROVADAS.includes(c.status) || (c.status === 'Cancelada' && c.valor_aprovado !== null));
  const taxa = decididas.length ? Math.round(aprovadas.filter(c => c.decidido_em).length / decididas.length * 100) : null;
  const soma = (l, k) => l.reduce((s, c) => s + Number(c[k] || 0), 0);
  const emAndamento = base.filter(c => ['Aprovada', 'Em execução', 'Em aferição'].includes(c.status));
  const encerradas = base.filter(c => c.status === 'Encerrada');
  const comRoi = encerradas.filter(c => c.roi !== null && c.roi !== undefined);
  const roiMedio = comRoi.length ? comRoi.reduce((s, c) => s + Number(c.roi), 0) / comRoi.length : null;
  const tempos = decididas.map(c => (Date.parse(c.decidido_em) - Date.parse(c.criado_em)) / 86400000).filter(n => n >= 0);
  const tempoMedio = tempos.length ? tempos.reduce((a, b) => a + b, 0) / tempos.length : null;
  const paradas = base.filter(c => CP_ANTES_DECISAO.includes(c.status) && (Date.now() - Date.parse(c.criado_em)) / 86400000 > 5).length;
  // SLAs: prazos com marco já concluídos (no prazo ou com atraso) e vencidos agora
  const situacoes = base.flatMap(c => cpSlas(c).filter(s => s.marco).map(s => cpSituacaoSla(c, s).id));
  const concluidos = situacoes.filter(x => x === 'cumprido' || x === 'atraso').length;
  const pctSla = concluidos ? Math.round(situacoes.filter(x => x === 'cumprido').length / concluidos * 100) : null;
  const slaVencidos = situacoes.filter(x => x === 'vencido').length;
  const emAfericao = base.filter(c => c.status === 'Em aferição');
  const vencidas = emAfericao.filter(cpAfericaoVencida).length;
  const formulario = base.filter(c => c.origem === 'formulario').length;

  const card = (rotulo, valor, sub, destaque = '') => `
    <div class="glass-card p-4 rounded-xl border ${destaque || 'border-neutral-200'}">
      <p class="text-[10px] uppercase font-bold text-neutral-500">${rotulo}</p>
      <p class="text-xl font-black text-neutral-900 mt-1 tabular-nums">${valor}</p>
      <p class="text-[11px] text-neutral-500 mt-0.5">${sub}</p>
    </div>`;
  alvo.innerHTML = `<div class="grid grid-cols-2 md:grid-cols-4 gap-3">
    ${card('Solicitações recebidas', base.length, `${formulario} pelo formulário · ${base.length - formulario} internas`)}
    ${card('Taxa de aprovação', taxa === null ? '—' : `${taxa}%`, `${decididas.length} decididas · ${base.filter(c => c.status === 'Reprovada').length} reprovadas`)}
    ${card('Investimento aprovado', formatarMoeda(soma(aprovadas, 'valor_aprovado')), `Realizado nas encerradas: ${formatarMoeda(soma(encerradas, 'investimento_realizado'))}`)}
    ${card('Comprometido em andamento', formatarMoeda(soma(emAndamento, 'valor_aprovado')), `${emAndamento.length} campanhas aprovadas ainda abertas`)}
    ${card('ROI médio', roiMedio === null ? '—' : `${roiMedio.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`, `${comRoi.length} de ${encerradas.length} encerradas com ROI calculado`)}
    ${card('Tempo médio até a decisão', tempoMedio === null ? '—' : `${tempoMedio.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias`,
      `SLAs cumpridos no prazo: ${pctSla === null ? '—' : pctSla + '%'}${slaVencidos ? ` · <span class="text-red-700 font-bold">${slaVencidos} vencido(s) agora</span>` : ''}${paradas ? ` · <span class="text-red-700 font-bold">${paradas} aguardando decisão há mais de 5 dias</span>` : ''}`,
      paradas || slaVencidos ? 'border-red-300' : '')}
    ${card('Fora do prazo mínimo', base.filter(c => c.fora_do_prazo).length, 'Pedidas com antecedência menor que a do tipo de ação')}
    ${card('Sem prestação de resultados', vencidas, `${emAfericao.length} em aferição${vencidas ? ' · prazo de aferição vencido' : ''}`, vencidas ? 'border-red-300' : '')}
  </div>`;

  // Investimento por regional, tipo, cliente e marca
  const agrupar = (chaves) => {
    const m = new Map();
    base.forEach(c => chaves(c).forEach(k => {
      if (!k) return;
      if (!m.has(k)) m.set(k, { nome: k, qtd: 0, aprovado: 0, solicitado: 0 });
      const g = m.get(k);
      g.qtd++;
      g.solicitado += Number(c.valor_estimado || 0);
      if (CP_APROVADAS.includes(c.status)) g.aprovado += Number(c.valor_aprovado || 0);
    }));
    return [...m.values()].sort((a, b) => (b.aprovado - a.aprovado) || (b.solicitado - a.solicitado) || (b.qtd - a.qtd)).slice(0, 8);
  };
  const quadro = (titulo, linhas) => {
    const max = Math.max(1, ...linhas.map(l => Math.max(l.aprovado, l.solicitado)));
    return `<div class="glass-card p-4 rounded-xl border border-neutral-200">
      <h3 class="text-xs font-black uppercase text-neutral-700 mb-2">${titulo}</h3>
      ${linhas.length ? `<table class="w-full text-[11px]">
        <thead><tr class="text-left text-[10px] uppercase text-neutral-500"><th class="py-1 font-bold">Nome</th><th class="py-1 font-bold text-right">Pedidos</th><th class="py-1 font-bold text-right">Solicitado</th><th class="py-1 font-bold text-right">Aprovado</th></tr></thead>
        <tbody>${linhas.map(l => `<tr class="border-t border-neutral-100">
          <td class="py-1.5 pr-2"><span class="font-semibold text-neutral-900">${escaparHtml(l.nome)}</span>
            <div class="h-1.5 mt-1 rounded bg-neutral-100 overflow-hidden" aria-hidden="true"><div class="h-full bg-red-600" style="width:${Math.round(l.aprovado / max * 100)}%"></div></div></td>
          <td class="py-1.5 text-right tabular-nums">${l.qtd}</td>
          <td class="py-1.5 text-right tabular-nums text-neutral-600">${formatarMoeda(l.solicitado)}</td>
          <td class="py-1.5 text-right tabular-nums font-bold">${formatarMoeda(l.aprovado)}</td></tr>`).join('')}</tbody></table>`
        : '<p class="text-[11px] text-neutral-400">Sem dados no período.</p>'}
    </div>`;
  };
  const marcas = c => { const m = (c.dados || {}).marcas_envolvidas; return Array.isArray(m) ? m : (m ? [m] : []); };
  quebras.innerHTML = quadro('Investimento por regional', agrupar(c => [c.regional || 'Sem regional']))
    + quadro('Investimento por tipo de ação', agrupar(c => [c.tipo_acao]))
    + quadro('Investimento por cliente', agrupar(c => [cpCliente(c)]))
    + quadro('Investimento por marca', agrupar(marcas));
}

// ---------- Lista ----------
function cpRenderLista() {
  const base = cpBase();
  const fases = document.getElementById('cp-fases');
  const alvo = document.getElementById('cp-lista');
  if (!alvo) return;
  fases.innerHTML = CP_FASES.map(f => {
    const n = f.status ? base.filter(c => f.status.includes(c.status)).length : base.length;
    const ativa = f.id === cpFiltro.fase;
    return `<button type="button" role="tab" aria-selected="${ativa}" onclick="cpFiltro.fase='${f.id}'; cpRenderLista()"
      class="px-3 py-1.5 rounded border ${ativa ? 'bg-neutral-900 text-white border-neutral-900' : 'border-neutral-300 text-neutral-700 hover:bg-neutral-100'}">${f.rotulo} <span class="opacity-60">${n}</span></button>`;
  }).join('');
  const fase = CP_FASES.find(f => f.id === cpFiltro.fase) || CP_FASES[0];
  const busca = cpFiltro.busca.trim().toLocaleLowerCase('pt-BR');
  const lista = base.filter(c => !fase.status || fase.status.includes(c.status))
    .filter(c => !busca || [c.codigo, c.titulo, c.cliente_razao, c.cliente_fantasia, c.cliente_cnpj, c.regional, c.solicitante_nome, c.tipo_acao]
      .some(x => String(x || '').toLocaleLowerCase('pt-BR').includes(busca)));

  if (!lista.length) {
    alvo.innerHTML = `<p class="text-xs text-neutral-400 text-center py-8">${cpCampanhas.length ? 'Nenhuma campanha neste filtro.' : 'Nenhuma campanha ainda. As solicitações enviadas pelo formulário aparecerão aqui.'}</p>`;
    return;
  }
  alvo.innerHTML = `<div class="overflow-x-auto custom-scrollbar"><table class="w-full text-xs">
    <thead><tr class="text-left text-[10px] uppercase text-neutral-500 border-b border-neutral-200">
      <th class="p-2">Código</th><th class="p-2">Campanha</th><th class="p-2">Regional</th><th class="p-2">Início</th>
      <th class="p-2 text-right">Valor</th><th class="p-2">Prioridade</th><th class="p-2">Status</th></tr></thead>
    <tbody>${lista.map(c => {
      const ativ = cpAtividades(c.id);
      const concl = ativ.filter(t => t.status === 'Concluído').length;
      const flags = [
        c.origem === 'formulario' ? '<span title="Recebida pelo formulário" class="text-[9px] font-black px-1 rounded bg-sky-50 text-sky-700 border border-sky-200">FORMULÁRIO</span>' : '<span class="text-[9px] font-black px-1 rounded bg-neutral-100 text-neutral-600 border border-neutral-200">INTERNA</span>',
        c.fora_do_prazo ? '<span class="text-[9px] font-black px-1 rounded bg-red-50 text-red-700 border border-red-200">FORA DO PRAZO</span>' : '',
        cpAfericaoVencida(c) ? '<span class="text-[9px] font-black px-1 rounded bg-red-600 text-white">RESULTADOS ATRASADOS</span>' : '',
        cpSlaVencido(c) ? '<span class="text-[9px] font-black px-1 rounded bg-red-600 text-white">SLA VENCIDO</span>' : ''
      ].join(' ');
      return `<tr class="border-b border-neutral-100 hover:bg-neutral-50 align-top">
        <td class="p-2 font-mono font-bold whitespace-nowrap">${escaparHtml(c.codigo)}</td>
        <td class="p-2 min-w-[14rem]">
          <button type="button" onclick="cpAbrirDetalhe('${c.id}')" class="text-left font-bold text-neutral-900 hover:text-red-600 hover:underline">${escaparHtml(c.titulo)}</button>
          <p class="text-[11px] text-neutral-500">${escaparHtml(cpCliente(c))} · ${escaparHtml(c.tipo_acao)}</p>
          <div class="mt-0.5 flex flex-wrap gap-1">${flags}${ativ.length ? `<span class="text-[9px] font-black px-1 rounded bg-violet-50 text-violet-700 border border-violet-200">${concl}/${ativ.length} ATIVIDADES</span>` : ''}</div>
        </td>
        <td class="p-2 whitespace-nowrap">${escaparHtml(c.regional || '—')}</td>
        <td class="p-2 whitespace-nowrap">${formatarData(c.data_inicio)}</td>
        <td class="p-2 text-right whitespace-nowrap tabular-nums">${c.valor_aprovado !== null ? `<strong>${cpMoeda(c.valor_aprovado)}</strong><br><span class="text-[10px] text-neutral-500">aprovado</span>`
          : `${c.valor_estimado !== null ? cpMoeda(c.valor_estimado) : '<span class="text-neutral-400">cotação</span>'}<br><span class="text-[10px] text-neutral-500">solicitado</span>`}</td>
        <td class="p-2">${c.pontuacao_total !== null ? `<span class="text-[10px] font-black px-1.5 py-0.5 rounded ${cpCorClassificacao(c.pontuacao_total)}">${c.pontuacao_total} · ${escaparHtml(c.classificacao || '')}</span>` : '<span class="text-[10px] text-neutral-400">não pontuada</span>'}</td>
        <td class="p-2">${cpBadge(c.status)}</td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
}

async function cpCopiarLink() {
  const url = `${location.origin}${location.pathname}#solicitar-trade`;
  try {
    await navigator.clipboard.writeText(url);
    notificar('Link do formulário copiado. Envie às regionais: não precisa de login.');
  } catch (e) {
    await abrirDialogo({ titulo: 'Link do formulário', mensagem: url, botoes: [{ rotulo: 'Fechar', valor: null }] });
  }
}

// ---------- Detalhe ----------
function cpGarantirModal() {
  if (document.getElementById('cpModal')) return;
  document.body.insertAdjacentHTML('beforeend', `
  <div id="cpModal" class="fixed inset-0 bg-black bg-opacity-70 backdrop-blur-sm hidden z-[53] flex items-start sm:items-center justify-center p-2 sm:p-4" role="dialog" aria-modal="true">
    <div id="cpModalCaixa" class="bg-white rounded-xl w-full max-w-4xl shadow-2xl border-t-4 border-red-600 max-h-[96vh] overflow-y-auto custom-scrollbar"></div>
  </div>`);
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape') return;
    const aberto = id => { const el = document.getElementById(id); return el && !el.classList.contains('hidden'); };
    if (aberto('cpModal') && !aberto('admModal') && !aberto('modalDialogo') && !aberto('tfModal')) cpFecharDetalhe();
  });
}

function cpAbrirDetalhe(id) {
  if (!cpPorId(id)) { notificar('Campanha não encontrada (pode ter sido excluída).', 'erro'); return; }
  cpGarantirModal();
  cpDetalheId = id;
  document.getElementById('cpModal').classList.remove('hidden');
  cpRenderDetalhe();
  document.getElementById('cpModalCaixa').scrollTop = 0;
}

function cpFecharDetalhe() {
  const m = document.getElementById('cpModal');
  if (m) m.classList.add('hidden');
  cpDetalheId = null;
}

const CP_ETAPAS = ['Solicitação', 'Análise', 'Decisão', 'Execução', 'Aferição de resultados', 'Encerramento'];
function cpEtapaAtual(s) {
  return { 'Recebida': 1, 'Em análise': 1, 'Readequação': 2, 'Aprovada': 3, 'Em execução': 3, 'Em aferição': 4, 'Encerrada': 6 }[s] ?? -1;
}

function cpProximoPasso(c, ativ) {
  const alterar = pode('campanhas.alterar');
  const montar = pode('campanhas.enviar_aprovacao');
  const btn = (rotulo, acao) => ({ rotulo, acao });
  const concl = ativ.filter(t => t.status === 'Concluído').length;
  const plano = c.plano && typeof c.plano === 'object';
  const pend = typeof cpPendente === 'function' ? cpPendente(c.id) : null;
  switch (c.status) {
    case 'Recebida':
      return { texto: 'Nova solicitação. A analista de Trade confere o pedido e monta a campanha: mecânicas, fluxo, investimentos e cronograma.', botao: montar ? btn('📝 Montar a campanha', `cpMontar('${c.id}')`) : null };
    case 'Em análise':
      return plano
        ? { texto: 'Campanha montada. Revise e envie para a validação financeira: a plataforma gera o link para você colar no e-mail.', botao: montar ? btn('📨 Enviar para validação financeira', `cpEnviarAprovacao('${c.id}')`) : null }
        : { texto: 'Em montagem. Registre mecânicas, fluxo, investimentos e cronograma para enviar à aprovação.', botao: montar ? btn('📝 Montar a campanha', `cpMontar('${c.id}')`) : null };
    case 'Readequação':
      return { texto: 'Ajustes pedidos. Veja as observações no fluxo, ajuste a campanha e reenvie: a nova rodada começa pela validação financeira.', botao: montar ? btn('📝 Ajustar a campanha', `cpMontar('${c.id}')`) : null, alerta: true };
    case 'Validação financeira':
    case 'Aprovação comercial':
      return { texto: `Aguardando a ${c.status.toLowerCase()} (${c.status === 'Validação financeira' ? 'departamento financeiro' : 'head, gerente ou diretoria comercial'}). ${pend && !pend.link_copiado_em ? 'O link ainda não foi copiado: cole-o no e-mail para o aprovador.' : 'A decisão e as observações voltam para cá.'}`,
        botao: podeAlgum('campanhas.enviar_aprovacao', 'campanhas.aprovar') ? btn('🔗 Link e texto do e-mail', `cpMostrarLink('${c.id}')`) : null };
    case 'Aprovada':
      return { texto: 'Aprovada pelo Financeiro e pelo Comercial. Agora é fazer a campanha acontecer: defina a verba e crie as atividades pelo cronograma.',
        botao: alterar ? (c.projeto_id ? btn('🗂 Criar atividades pelo cronograma', `cpPlanejar('${c.id}')`) : btn('🚀 Fazer a campanha acontecer', `cpPrepararExecucao('${c.id}')`)) : null, destaque: true };
    case 'Em execução':
      return ativ.length && concl === ativ.length
        ? { texto: 'Todas as atividades de execução foram concluídas. Conclua a execução para abrir o período de aferição dos resultados.', botao: alterar ? btn('✔ Concluir execução', `cpConcluirExecucao('${c.id}')`) : null, destaque: true }
        : { texto: `Execução em andamento: ${concl} de ${ativ.length} atividades concluídas. Quando todas terminarem, conclua a execução para iniciar a aferição.`, botao: alterar ? btn('+ Adicionar atividades', `cpPlanejar('${c.id}')`) : null };
    case 'Em aferição':
      return { texto: `Execução concluída em ${fmtDataHora(c.execucao_concluida_em)}. Resultados em acompanhamento até ${formatarData(c.afericao_ate)}${cpAfericaoVencida(c) ? ' — prazo vencido' : ''}. Ao final, registre os resultados obtidos para encerrar.`,
        botao: alterar ? btn('📈 Registrar resultados e encerrar', `cpEncerrar('${c.id}')`) : null, alerta: cpAfericaoVencida(c), destaque: true };
    case 'Encerrada': return { texto: `Campanha encerrada em ${fmtDataHora(c.encerrada_em)} com os resultados registrados.` };
    case 'Reprovada': return { texto: 'Solicitação reprovada. O parecer está registrado abaixo.' };
    case 'Cancelada': return { texto: 'Campanha cancelada. O motivo está registrado no parecer.' };
    default: return { texto: '' };
  }
}

function cpRenderDetalhe() {
  const caixa = document.getElementById('cpModalCaixa');
  const c = cpPorId(cpDetalheId);
  if (!caixa) return;
  if (!c) { cpFecharDetalhe(); return; }
  const ativ = cpAtividades(c.id).sort((a, b) => String(a.previsaoInicio || a.prazo).localeCompare(String(b.previsaoInicio || b.prazo)));
  const principais = ativ.filter(t => !t.tarefaPaiId);
  const concl = ativ.filter(t => t.status === 'Concluído').length;
  const etapa = cpEtapaAtual(c.status);
  const passo = cpProximoPasso(c, ativ);
  const alterar = pode('campanhas.alterar');
  const aprovar = pode('campanhas.aprovar');
  const projeto = projetos.find(p => p.id === c.projeto_id);
  const pilar = projeto ? projeto.pilares.find(p => p.id === c.pilar_id) : null;
  const item = (rotulo, valor, extra = '') => `<div class="p-2 rounded bg-neutral-50 border border-neutral-200 ${extra}"><p class="text-[10px] uppercase font-bold text-neutral-500">${rotulo}</p><div class="font-bold text-neutral-900 mt-0.5">${valor}</div></div>`;
  const bt = (rotulo, acao, estilo = 'border border-neutral-300 text-neutral-800 hover:bg-neutral-100') => `<button type="button" onclick="${acao}" class="px-3 py-1.5 rounded text-[11px] font-bold ${estilo}">${rotulo}</button>`;
  const nome = id => id ? escaparHtml(nomeUsuario(id)) : '—';

  const montar = pode('campanhas.enviar_aprovacao');
  const emAprovacao = ['Validação financeira', 'Aprovação comercial'].includes(c.status);
  const acoes = [
    montar && CP_ANTES_DECISAO.includes(c.status) ? bt(c.plano ? '📝 Editar a campanha' : '📝 Montar a campanha', `cpMontar('${c.id}')`, 'bg-black hover:bg-neutral-800 text-white') : '',
    montar && ['Em análise', 'Readequação'].includes(c.status) && c.plano ? bt('📨 Enviar para validação financeira', `cpEnviarAprovacao('${c.id}')`, 'bg-red-600 hover:bg-red-700 text-white') : '',
    emAprovacao && podeAlgum('campanhas.enviar_aprovacao', 'campanhas.aprovar') ? bt('🔗 Link e e-mail', `cpMostrarLink('${c.id}')`) : '',
    emAprovacao && aprovar ? bt('✔ Registrar decisão recebida', `cpRegistrarDecisao('${c.id}')`) : '',
    emAprovacao && montar ? bt('↩ Recolher para ajustes', `cpRecolher('${c.id}')`, 'border border-amber-400 text-amber-800 hover:bg-amber-50') : '',
    alterar && CP_EDITAVEIS.includes(c.status) ? bt('✎ Dados da solicitação', `cpEditar('${c.id}')`) : '',
    alterar && CP_ANTES_DECISAO.includes(c.status) ? bt(c.pontuacao_total === null ? '📊 Pontuar' : '📊 Revisar pontuação', `cpPontuar('${c.id}')`) : '',
    (aprovar || montar) && CP_ANTES_DECISAO.includes(c.status) ? bt('Devolver ou reprovar', `cpDecidir('${c.id}')`) : '',
    alterar && ['Aprovada', 'Em execução'].includes(c.status) ? bt(c.projeto_id ? '💰 Verba e responsável' : '🚀 Fazer acontecer', `cpPrepararExecucao('${c.id}')`) : '',
    alterar && ['Aprovada', 'Em execução'].includes(c.status) && c.projeto_id ? bt('🗂 Planejar atividades', `cpPlanejar('${c.id}')`) : '',
    alterar && c.status === 'Em execução' ? bt('✔ Concluir execução', `cpConcluirExecucao('${c.id}')`) : '',
    alterar && c.status === 'Em aferição' ? bt('📈 Registrar resultados', `cpEncerrar('${c.id}')`) : '',
    aprovar && !['Encerrada', 'Cancelada', 'Reprovada'].includes(c.status) ? bt('Cancelar campanha', `cpCancelar('${c.id}')`, 'border border-amber-400 text-amber-800 hover:bg-amber-50') : '',
    pode('campanhas.excluir') && CP_EXCLUIVEIS.includes(c.status) && !ativ.length ? bt('Excluir', `cpExcluir('${c.id}')`, 'border border-red-300 text-red-700 hover:bg-red-50') : ''
  ].filter(Boolean).join('');

  const pont = c.pontuacao || {};
  const res = c.resultados || {};
  const crescimento = c.faturamento_referencia > 0 && c.faturamento_realizado !== null
    ? ((c.faturamento_realizado - c.faturamento_referencia) / c.faturamento_referencia * 100) : null;
  const objetivo = { sim: 'Sim', parcial: 'Parcialmente', nao: 'Não' }[res.objetivo_atingido] || '—';

  caixa.innerHTML = `
    <div class="sticky top-0 bg-white z-10 px-5 pt-4 pb-3 border-b border-neutral-200">
      <div class="flex justify-between items-start gap-3">
        <div class="min-w-0">
          <p class="text-[10px] font-black uppercase tracking-wider text-neutral-500">
            <span class="font-mono text-neutral-900">${escaparHtml(c.codigo)}</span> · ${c.origem === 'formulario' ? 'Solicitação pelo formulário' : 'Campanha interna'} · ${fmtDataHora(c.criado_em)}
          </p>
          <h3 class="text-base font-black text-neutral-900 leading-snug break-words">${escaparHtml(c.titulo)}</h3>
          <p class="text-[11px] text-neutral-600">${escaparHtml(cpCliente(c))}${c.cliente_cidade ? ` · ${escaparHtml(c.cliente_cidade)}/${escaparHtml(c.cliente_uf || '')}` : ''} · ${escaparHtml(c.regional || 'sem regional')} · ${escaparHtml(c.tipo_acao)}${(c.tipos_complementares || []).length ? ` + ${c.tipos_complementares.map(escaparHtml).join(', ')}` : ''}</p>
        </div>
        <div class="flex items-center gap-2 shrink-0">${cpBadge(c.status)}
          <button type="button" onclick="cpFecharDetalhe()" aria-label="Fechar" class="text-neutral-400 hover:text-black text-xl leading-none px-1">×</button></div>
      </div>
    </div>

    <div class="p-5 space-y-4 text-xs">
      ${typeof cpHtmlFluxo === 'function' ? cpHtmlFluxo(c, cpAprovacoesDe(c.id), { ativ }) : ''}
      ${passo.texto ? `<div class="p-3 rounded-lg border flex flex-wrap items-center gap-3 ${passo.alerta ? 'bg-amber-50 border-amber-300' : passo.destaque ? 'bg-emerald-50 border-emerald-300' : 'bg-neutral-50 border-neutral-200'}">
        <p class="flex-1 min-w-[14rem] font-semibold text-neutral-800"><span class="text-[10px] font-black uppercase text-neutral-500 block">Próximo passo</span>${escaparHtml(passo.texto)}</p>
        ${passo.botao ? `<button type="button" onclick="${passo.botao.acao}" class="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-black">${passo.botao.rotulo}</button>` : ''}
      </div>` : ''}
      ${acoes ? `<div class="flex flex-wrap gap-2">${acoes}</div>` : ''}

      <section class="border border-neutral-200 rounded-lg">
        <div class="px-3 py-2 bg-neutral-50 rounded-t-lg flex flex-wrap justify-between items-center gap-2">
          <h4 class="text-xs font-black text-neutral-900">A campanha: mecânicas, fluxo, investimentos e cronograma</h4>
          ${c.plano_atualizado_em ? `<span class="text-[10px] text-neutral-500">atualizada em ${fmtDataHora(c.plano_atualizado_em)}</span>` : ''}
        </div>
        <div class="p-3">${typeof cpHtmlPlano === 'function' ? cpHtmlPlano(c.plano, { vazio: pode('campanhas.enviar_aprovacao') && CP_ANTES_DECISAO.includes(c.status) ? 'A campanha ainda não foi montada. Use "📝 Montar a campanha".' : 'A campanha ainda não foi montada.' }) : ''}</div>
      </section>

      <section class="border border-neutral-200 rounded-lg">
        <h4 class="px-3 py-2 bg-neutral-50 rounded-t-lg text-xs font-black text-neutral-900">Aprovações e comentários</h4>
        <div class="p-3 space-y-3">
          ${typeof cpHtmlConversa === 'function' ? cpHtmlConversa(cpAprovacoesDe(c.id), cpComentariosDe(c.id)) : ''}
          ${podeAlgum('campanhas.enviar_aprovacao', 'campanhas.alterar', 'campanhas.aprovar') ? `<div class="pt-2 border-t border-neutral-100 space-y-2">
            <label for="cpComentarioTexto" class="block text-[10px] uppercase font-bold text-neutral-500">Responder ou comentar (os aprovadores veem na página do link)</label>
            <textarea id="cpComentarioTexto" rows="2" maxlength="4000" class="w-full border border-neutral-300 rounded p-2 text-xs outline-none focus:ring-2 focus:ring-red-600"></textarea>
            <button type="button" onclick="cpComentar('${c.id}')" class="px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-[11px] font-bold">Comentar</button>
          </div>` : ''}
        </div>
      </section>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
        ${item('Valor solicitado', c.valor_estimado !== null ? cpMoeda(c.valor_estimado) : ((c.dados || {}).precisa_cotacao ? 'Precisa de cotação' : '—'))}
        ${item('Investimento da campanha', cpMoeda(c.investimento_previsto))}
        ${item('Valor aprovado · realizado', `${cpMoeda(c.valor_aprovado)} · ${cpMoeda(c.investimento_realizado)}`)}
        ${item('Período', `${formatarData(c.data_inicio)} a ${formatarData(c.data_fim)}`)}
        ${item('Antecedência', `<span class="${c.fora_do_prazo ? 'text-red-700' : ''}">${c.antecedencia_dias_uteis ?? '—'} dias úteis (mín. ${c.antecedencia_minima ?? '—'})${c.fora_do_prazo ? ' · fora do prazo' : ''}</span>`)}
        ${item('Prioridade', c.pontuacao_total !== null ? `<span class="text-[10px] font-black px-1.5 py-0.5 rounded ${cpCorClassificacao(c.pontuacao_total)}">${c.pontuacao_total} · ${escaparHtml(c.classificacao || '')}</span>` : 'Não pontuada')}
        ${item('Solicitante', `${escaparHtml(c.solicitante_nome || '—')}${c.solicitante_email ? `<br><a href="mailto:${escaparHtml(c.solicitante_email)}" class="text-[11px] font-semibold text-red-700 underline break-all">${escaparHtml(c.solicitante_email)}</a>` : ''}`)}
        ${item('Responsável no Marketing', nome(c.responsavel_id))}
      </div>

      ${cpHtmlSlasCampanha(c)}

      ${CP_APROVADAS.includes(c.status) || ativ.length ? `
      <section class="border border-neutral-200 rounded-lg">
        <div class="px-3 py-2 bg-neutral-50 rounded-t-lg flex flex-wrap justify-between items-center gap-2">
          <h4 class="text-xs font-black text-neutral-900">Execução — atividades${projeto ? ` <span class="font-semibold text-neutral-500">(${escaparHtml(projeto.nome)}${pilar ? ' · ' + escaparHtml(pilar.nome) : ''})</span>` : ''}</h4>
          <span class="text-[11px] font-bold text-neutral-700">${concl} de ${ativ.length} concluídas</span>
        </div>
        <div class="px-3 pt-2"><div class="h-2 rounded bg-neutral-100 overflow-hidden" role="progressbar" aria-valuemin="0" aria-valuemax="${ativ.length}" aria-valuenow="${concl}"><div class="h-full bg-emerald-600" style="width:${ativ.length ? Math.round(concl / ativ.length * 100) : 0}%"></div></div></div>
        ${principais.length ? `<ul class="divide-y divide-neutral-100">${principais.map(t => {
          const subs = ativ.filter(s => s.tarefaPaiId === t.id);
          return `<li class="px-3 py-2 flex flex-wrap items-center gap-2">
            <button type="button" onclick="cpAbrirTarefa('${t.id}')" class="flex-1 min-w-[12rem] text-left font-bold text-neutral-900 hover:text-red-600 hover:underline">${escaparHtml(t.titulo)}${subs.length ? ` <span class="text-[10px] font-semibold text-neutral-500">+ ${subs.length} subatividade(s)</span>` : ''}</button>
            <span class="text-[11px] text-neutral-600">${escaparHtml(nomeUsuario(t.colaboradorId))}</span>
            <span class="text-[11px] text-neutral-600 whitespace-nowrap">até ${t.previsaoTermino ? fmtDataHora(t.previsaoTermino) : formatarData(t.prazo)}</span>
            ${badgeStatus(t.status)}
          </li>`;
        }).join('')}</ul>` : `<p class="px-3 py-3 text-neutral-500">${c.status === 'Aprovada' ? 'Nenhuma atividade planejada ainda.' : 'Nenhuma atividade visível para você.'}</p>`}
        ${c.execucao_concluida_em ? `<p class="px-3 py-2 border-t border-neutral-100 text-[11px] text-emerald-800 font-semibold">✓ Execução concluída em ${fmtDataHora(c.execucao_concluida_em)} · aferição até ${formatarData(c.afericao_ate)}</p>` : ''}
      </section>` : ''}

      ${c.status === 'Encerrada' ? `
      <section class="border border-neutral-900 rounded-lg">
        <h4 class="px-3 py-2 bg-neutral-900 text-white rounded-t-lg text-xs font-black">Resultados obtidos</h4>
        <div class="p-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
          ${item('ROI', c.roi !== null ? `<span class="${c.roi >= 0 ? 'text-emerald-700' : 'text-red-700'}">${Number(c.roi).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%</span>` : 'Não calculado')}
          ${item('Objetivo atingido', objetivo)}
          ${item('Faturamento (ref. → realizado)', c.faturamento_referencia !== null || c.faturamento_realizado !== null ? `${cpMoeda(c.faturamento_referencia)} → ${cpMoeda(c.faturamento_realizado)}${crescimento !== null ? `<br><span class="text-[11px] ${crescimento >= 0 ? 'text-emerald-700' : 'text-red-700'}">${crescimento >= 0 ? '+' : ''}${crescimento.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span>` : ''}` : '—')}
          ${item('Margem de contribuição', c.margem_contribuicao !== null ? `${Number(c.margem_contribuicao).toLocaleString('pt-BR')}%` : '—')}
          ${item('Resultado do indicador principal', `<span class="whitespace-pre-line">${escaparHtml(res.indicador_resultado || '—')}</span>`, 'col-span-2 sm:col-span-4')}
          ${res.sellout_realizado ? item('Sell-out realizado', escaparHtml(res.sellout_realizado), 'col-span-2') : ''}
          ${res.novos_skus_realizados !== undefined && res.novos_skus_realizados !== null ? item('Novos SKUs incluídos', escaparHtml(String(res.novos_skus_realizados))) : ''}
          ${res.participantes_realizados !== undefined && res.participantes_realizados !== null ? item('Participantes impactados', escaparHtml(String(res.participantes_realizados))) : ''}
          ${res.contrapartida_cumprida ? item('Contrapartida cumprida', escaparHtml({ sim: 'Sim', parcial: 'Parcialmente', nao: 'Não', na: 'Não se aplica' }[res.contrapartida_cumprida] || res.contrapartida_cumprida)) : ''}
          ${item('Avaliação final e aprendizados', `<span class="whitespace-pre-line">${escaparHtml(res.avaliacao || '—')}</span>`, 'col-span-2 sm:col-span-4')}
          ${res.evidencias_link && /^https?:\/\//i.test(res.evidencias_link) ? item('Evidências', `<a href="${escaparHtml(res.evidencias_link)}" target="_blank" rel="noopener noreferrer" class="text-red-700 underline break-all">${escaparHtml(res.evidencias_link)}</a>`, 'col-span-2 sm:col-span-4') : ''}
        </div>
        <p class="px-3 pb-3 text-[11px] text-neutral-500">Encerrada por ${nome(c.encerrada_por)} em ${fmtDataHora(c.encerrada_em)}.</p>
      </section>` : ''}

      <section class="border border-neutral-200 rounded-lg">
        <h4 class="px-3 py-2 bg-neutral-50 rounded-t-lg text-xs font-black text-neutral-900">Análise e decisão</h4>
        <div class="p-3 space-y-3">
          ${c.pontuacao_total !== null ? `<table class="w-full text-[11px]"><tbody>
            ${CP_CRITERIOS.map(k => `<tr class="border-b border-neutral-100"><td class="py-1 pr-2">${escaparHtml(k.r)}</td>
              <td class="py-1 w-32"><div class="h-1.5 rounded bg-neutral-100 overflow-hidden" aria-hidden="true"><div class="h-full bg-red-600" style="width:${Math.round((pont[k.k] || 0) / k.peso * 100)}%"></div></div></td>
              <td class="py-1 pl-2 text-right tabular-nums font-bold whitespace-nowrap">${pont[k.k] || 0} / ${k.peso}</td></tr>`).join('')}
            <tr><td class="py-1.5 font-black">Total</td><td></td><td class="py-1.5 text-right font-black whitespace-nowrap">${c.pontuacao_total} / 100</td></tr>
          </tbody></table>
          <p class="text-[11px] text-neutral-500">Pontuada por ${nome(c.analisado_por)} em ${fmtDataHora(c.analisado_em)}.</p>` : '<p class="text-neutral-500">Ainda não pontuada na matriz de priorização.</p>'}
          ${c.parecer ? `<div><p class="text-[10px] uppercase font-bold text-neutral-500">Parecer</p><p class="whitespace-pre-line font-semibold text-neutral-900">${escaparHtml(c.parecer)}</p></div>` : ''}
          ${c.decidido_em ? `<p class="text-[11px] text-neutral-500">Decisão registrada por ${nome(c.decidido_por)} em ${fmtDataHora(c.decidido_em)}.</p>` : ''}
        </div>
      </section>

      <section class="space-y-2">
        <h4 class="text-xs font-black text-neutral-900">Dados da solicitação</h4>
        ${typeof tfHtmlResumo === 'function' ? tfHtmlResumo(c) : ''}
      </section>
    </div>`;
}

function cpAbrirTarefa(tarefaId) {
  cpFecharDetalhe();
  abrirDetalheTarefa(tarefaId);
}

// Selo da campanha nos cards e no detalhe da atividade
function cpChipTarefa(t) {
  if (!t || !t.campanhaId) return '';
  const c = cpPorId(t.campanhaId);
  const estilo = 'inline-block mb-1 text-[10px] font-black px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200';
  if (!c) return `<span class="${estilo}">🎯 Campanha de Trade</span>`;
  return `<button type="button" onclick="cpIrParaCampanha('${c.id}')" title="${escaparHtml(c.titulo)}" class="${estilo} hover:bg-red-100">🎯 ${escaparHtml(c.codigo)}</button>`;
}
function cpIrParaCampanha(id) {
  if (typeof fecharDetalheTarefa === 'function') fecharDetalheTarefa();
  navegarGestor('campanhas');
  cpAbrirDetalhe(id);
}

async function cpDepoisDeGravar(id) {
  await recarregarDados();
  if (id && cpPorId(id)) cpAbrirDetalhe(id);
}

// ---------- Ações ----------
function cpEditar(id) {
  const c = cpPorId(id);
  if (!c) return;
  tfAbrirInterno(c);
}

function cpPontuar(id) {
  const c = cpPorId(id);
  if (!c) return;
  const p = c.pontuacao || {};
  admAbrirModal(`Matriz de priorização — ${c.codigo}`, `
    <p class="text-[11px] text-neutral-500">Dê a nota de cada critério, de 0 ao peso máximo. A soma (0 a 100) define a classificação.</p>
    <div class="space-y-2">
      ${CP_CRITERIOS.map(k => `<div class="p-2 rounded border border-neutral-200">
        <div class="flex justify-between gap-2"><label for="cpP_${k.k}" class="font-bold text-neutral-900">${escaparHtml(k.r)} <span class="text-neutral-500 font-semibold">(peso ${k.peso})</span></label>
          <output id="cpPV_${k.k}" class="font-black tabular-nums">${p[k.k] || 0}</output></div>
        <input id="cpP_${k.k}" name="${k.k}" type="range" min="0" max="${k.peso}" step="1" value="${p[k.k] || 0}" oninput="cpPontAtualizar()" class="w-full accent-red-600">
        <p class="text-[10px] text-neutral-500">${escaparHtml(k.ajuda)}</p>
      </div>`).join('')}
    </div>
    <div id="cpPTotal" class="p-3 rounded-lg font-black text-sm flex justify-between"></div>
    <div>${admRotulo('cpPParecer', 'Parecer da análise (opcional)')}<textarea id="cpPParecer" name="parecer" rows="3" maxlength="4000" class="${admCampo}" placeholder="Pontos fortes, riscos, ajustes sugeridos..."></textarea></div>`,
    async (fd) => {
      const pontuacao = {};
      CP_CRITERIOS.forEach(k => { pontuacao[k.k] = Number(fd.get(k.k) || 0); });
      const { data, error } = await clienteSupabase.rpc('campanha_pontuar', { p_campanha_id: id, p_pontuacao: pontuacao, p_parecer: String(fd.get('parecer') || '').trim() || null });
      if (error) { notificar(mensagemErro(error), 'erro'); return false; }
      notificar(`Pontuação registrada: ${data} — ${cpClassificacao(data)}.`);
      setTimeout(() => cpDepoisDeGravar(id), 0);
      return true;
    }, { largura: 'max-w-xl', rotuloSalvar: 'Salvar pontuação' });
  cpPontAtualizar();
}

function cpPontAtualizar() {
  let total = 0;
  CP_CRITERIOS.forEach(k => {
    const el = document.getElementById(`cpP_${k.k}`);
    if (!el) return;
    total += Number(el.value);
    document.getElementById(`cpPV_${k.k}`).textContent = el.value;
  });
  const alvo = document.getElementById('cpPTotal');
  if (!alvo) return;
  alvo.className = `p-3 rounded-lg font-black text-sm flex justify-between ${cpCorClassificacao(total)}`;
  alvo.innerHTML = `<span>Total: ${total} / 100</span><span>${escaparHtml(cpClassificacao(total))}</span>`;
}

// Triagem: antes de montar, devolver ao solicitante (readequação) ou reprovar. A aprovação passa pelo fluxo
// (validação financeira e aprovação comercial pelos links).
function cpDecidir(id) {
  const c = cpPorId(id);
  if (!c) return;
  admAbrirModal(`Devolver ou reprovar — ${c.codigo}`, `
    <p class="text-[11px] text-neutral-600"><strong>${escaparHtml(c.titulo)}</strong> · ${c.pontuacao_total !== null ? `pontuação ${c.pontuacao_total} (${escaparHtml(c.classificacao)})` : 'ainda não pontuada'} · solicitado ${c.valor_estimado !== null ? cpMoeda(c.valor_estimado) : 'com cotação'}</p>
    <p class="text-[11px] p-2 rounded bg-neutral-50 border border-neutral-200">Para aprovar, monte a campanha e envie para a validação financeira: a aprovação final é do Comercial, pelo link.</p>
    <fieldset class="grid grid-cols-2 gap-2">
      <legend class="sr-only">Decisão</legend>
      ${[['readequar', '↺ Devolver para readequação', 'amber'], ['reprovar', '✕ Reprovar a solicitação', 'red']].map(([v, r, cor], i) => `
        <label class="flex items-center gap-2 p-2 rounded border border-${cor}-300 bg-${cor}-50 cursor-pointer font-bold">
          <input type="radio" name="decisao" value="${v}" ${i === 0 ? 'checked' : ''} required class="accent-red-600">${r}</label>`).join('')}
    </fieldset>
    <div>${admRotulo('cpDecParecer', 'Parecer *')}<textarea id="cpDecParecer" name="parecer" rows="3" maxlength="4000" required class="${admCampo}" placeholder="O que precisa mudar ou o motivo da reprovação"></textarea></div>`,
    async (fd) => {
      const decisao = String(fd.get('decisao'));
      const { error } = await clienteSupabase.rpc('campanha_decidir', { p_campanha_id: id, p_decisao: decisao, p_parecer: String(fd.get('parecer') || '').trim() });
      if (error) { notificar(mensagemErro(error), 'erro'); return false; }
      notificar(decisao === 'readequar' ? 'Readequação registrada.' : 'Solicitação reprovada.');
      setTimeout(() => cpDepoisDeGravar(id), 0);
      return true;
    }, { largura: 'max-w-xl', rotuloSalvar: 'Registrar' });
}

function cpDecPilares(selecionado = '') {
  const proj = projetos.find(p => p.id === document.getElementById('cpDecProjeto').value);
  const sel = document.getElementById('cpDecPilar');
  const verSaldo = pode('orcamento.ver') && typeof saldoDoPilar === 'function';
  sel.innerHTML = '<option value="">Selecione...</option>' + (proj ? proj.pilares.map(p =>
    `<option value="${p.id}" ${p.id === selecionado ? 'selected' : ''}>${escaparHtml(p.nome)}${verSaldo ? ` — saldo ${formatarMoeda(saldoDoPilar(p))}` : ''}</option>`).join('') : '');
}

// ---------- Planejamento: série de atividades ----------
const cpDtLocal = d => `${dataLocalISO(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
function cpDiaUtil(d, direcao = 1) {
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + direcao);
  return d;
}
function cpResponsaveis() {
  if (pode('atividades_equipe.inserir')) return equipeAtribuivel;
  return pode('atividades_proprias.inserir') ? equipeAtribuivel.filter(u => u.id === usuarioLogado.id) : [];
}
function cpLinhaSugerida(c, [titulo, deslocamento, horas]) {
  const amanha = cpDiaUtil(new Date(new Date().setHours(9, 0, 0, 0) + 86400000));
  let ini = new Date(`${c.data_inicio}T09:00:00`);
  ini.setDate(ini.getDate() + deslocamento);
  ini = cpDiaUtil(ini, deslocamento < 0 ? -1 : 1);
  if (ini < amanha) ini = new Date(amanha);
  const fim = new Date(ini);
  for (let dias = Math.ceil(horas / 8) - 1; dias > 0; dias--) { fim.setDate(fim.getDate() + 1); cpDiaUtil(fim); }
  fim.setHours(18, 0, 0, 0);
  return { titulo, inicio: cpDtLocal(ini), termino: cpDtLocal(fim), horas };
}
function cpSugestoes(c) {
  const vistos = new Set();
  const lista = [];
  cpModelos(c).forEach(m => (CP_MODELOS_ATIVIDADES[m] || CP_MODELOS_ATIVIDADES.outros).forEach(s => {
    if (vistos.has(s[0])) return;
    vistos.add(s[0]);
    lista.push(s);
  }));
  return lista.sort((a, b) => a[1] - b[1]).map(s => cpLinhaSugerida(c, s));
}

function cpHtmlLinhaPlano(l, padraoResp) {
  const resp = cpResponsaveis();
  const prios = Object.keys(CORES_PRIORIDADE);
  const prio = l.prioridade || prioridadePadrao();
  const cls = 'w-full border border-neutral-300 rounded p-1.5 text-[11px] outline-none focus:ring-2 focus:ring-red-600';
  return `<tr data-linha class="align-top border-b border-neutral-100">
    <td class="p-1 min-w-[14rem]"><input data-k="titulo" required maxlength="160" value="${escaparHtml(l.titulo || '')}" aria-label="Título da atividade" class="${cls}"></td>
    <td class="p-1 min-w-[9rem]"><select data-k="colaborador_id" required aria-label="Responsável" class="${cls}">
      ${resp.map(u => `<option value="${u.id}" ${u.id === (l.colaborador_id || padraoResp) ? 'selected' : ''}>${escaparHtml(u.nome)}${u.id === usuarioLogado.id ? ' (você)' : ''}</option>`).join('')}</select></td>
    <td class="p-1"><input data-k="previsao_inicio" type="datetime-local" required value="${l.inicio || ''}" aria-label="Início previsto" class="${cls}"></td>
    <td class="p-1"><input data-k="previsao_termino" type="datetime-local" required value="${l.termino || ''}" aria-label="Término previsto" class="${cls}"></td>
    <td class="p-1 w-20"><input data-k="tempo_estimado" type="number" min="0.25" max="10000" step="0.25" required value="${l.horas || ''}" aria-label="Horas previstas" class="${cls}"></td>
    <td class="p-1 min-w-[6rem]"><select data-k="prioridade" aria-label="Prioridade" class="${cls}">${prios.map(p => `<option value="${escaparHtml(p)}" ${p === prio ? 'selected' : ''}>${escaparHtml(p)}</option>`).join('')}</select></td>
    <td class="p-1"><button type="button" onclick="this.closest('tr').remove()" aria-label="Remover linha" class="px-2 py-1 text-neutral-400 hover:text-red-600 font-black">✕</button></td>
  </tr>`;
}

function cpPlanejar(id, aposAprovacao = false) {
  const c = cpPorId(id);
  if (!c) return;
  if (!['Aprovada', 'Em execução'].includes(c.status)) { notificar('Só é possível planejar atividades de campanhas aprovadas ou em execução.', 'erro'); return; }
  if (!c.projeto_id || !c.pilar_id) { cpPrepararExecucao(id); return; }
  const resp = cpResponsaveis();
  if (!resp.length) { notificar('Seu grupo não pode criar atividades, ou não há pessoas ativas para recebê-las.', 'erro'); return; }
  const padrao = resp.some(u => u.id === c.responsavel_id) ? c.responsavel_id : (resp.some(u => u.id === usuarioLogado.id) ? usuarioLogado.id : resp[0].id);
  const jaTem = cpAtividades(id).length > 0;
  const doCronograma = typeof cpSugestoesCronograma === 'function' ? cpSugestoesCronograma(c) : [];
  const linhas = jaTem ? [cpLinhaSugerida(c, ['', 0, 2])] : (doCronograma.length ? doCronograma : cpSugestoes(c));
  const modelos = doCronograma.length && !jaTem ? 'cronograma aprovado da campanha'
    : cpModelos(c).map(m => (typeof TF_MODELOS !== 'undefined' && TF_MODELOS[m]) || m).join(', ');
  admAbrirModal(aposAprovacao ? `✔ ${c.codigo} aprovada — planeje as atividades de execução` : `Planejar atividades — ${c.codigo}`, `
    <div class="p-3 rounded-lg ${aposAprovacao ? 'bg-emerald-50 border border-emerald-300' : 'bg-neutral-50 border border-neutral-200'} text-[11px] text-neutral-800">
      ${jaTem ? 'Inclua novas atividades na execução desta campanha.' : doCronograma.length
        ? `Uma atividade para cada etapa do cronograma aprovado, com as datas definidas na campanha (datas já passadas vão para o próximo dia útil). Ajuste títulos, responsáveis, datas e horas; "↺ Sugerir pelo tipo de ação" acrescenta as tarefas típicas (${escaparHtml(cpModelos(c).map(m => (typeof TF_MODELOS !== 'undefined' && TF_MODELOS[m]) || m).join(', '))}).`
        : `Sugestão montada a partir do tipo de ação (${escaparHtml(modelos)}), com datas contadas a partir do início da campanha (${formatarData(c.data_inicio)}). Ajuste títulos, responsáveis, datas e horas; remova ou inclua linhas à vontade.`}
      As atividades entram no Kanban no projeto e na frente de trabalho da campanha e ficam vinculadas a ela: quando todas forem concluídas, a execução poderá ser encerrada e a aferição dos resultados começa.
    </div>
    <div class="overflow-x-auto custom-scrollbar"><table class="w-full text-[11px]">
      <thead><tr class="text-left text-[10px] uppercase text-neutral-500"><th class="p-1">Atividade</th><th class="p-1">Responsável</th><th class="p-1">Início previsto</th><th class="p-1">Término previsto</th><th class="p-1">Horas</th><th class="p-1">Prioridade</th><th></th></tr></thead>
      <tbody id="cpPlanoLinhas">${linhas.map(l => cpHtmlLinhaPlano(l, padrao)).join('')}</tbody>
    </table></div>
    <div class="flex flex-wrap gap-2">
      <button type="button" onclick="cpPlanoAdicionar('${id}')" class="px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-[11px] font-bold">+ Linha</button>
      <button type="button" onclick="cpPlanoSugerir('${id}')" class="px-3 py-1.5 rounded border border-neutral-300 hover:bg-neutral-100 text-[11px] font-bold">↺ Sugerir pelo tipo de ação</button>
    </div>`,
    async (_fd, form) => {
      const itens = [...form.querySelectorAll('#cpPlanoLinhas tr[data-linha]')].map(tr => {
        const v = k => tr.querySelector(`[data-k="${k}"]`).value;
        return { titulo: v('titulo').trim(), colaborador_id: v('colaborador_id'), previsao_inicio: v('previsao_inicio'), previsao_termino: v('previsao_termino'),
          tempo_estimado: Number(v('tempo_estimado')), prioridade: v('prioridade') };
      });
      if (!itens.length) { notificar('Inclua ao menos uma atividade.', 'erro'); return false; }
      for (const it of itens) {
        if (new Date(it.previsao_termino) <= new Date(it.previsao_inicio)) { notificar(`Em "${it.titulo}", o término precisa ser depois do início.`, 'erro'); return false; }
        it.previsao_inicio = new Date(it.previsao_inicio).toISOString();
        it.previsao_termino = new Date(it.previsao_termino).toISOString();
      }
      const { data, error } = await clienteSupabase.rpc('campanha_criar_atividades', { p_campanha_id: id, p_itens: itens });
      if (error) { notificar(mensagemErro(error), 'erro'); return false; }
      notificar(`${data} atividade(s) criada(s). A campanha está em execução.`);
      setTimeout(() => cpDepoisDeGravar(id), 0);
      return true;
    }, { largura: 'max-w-6xl', rotuloSalvar: 'Criar atividades' });
}

function cpPlanoPadrao(c) {
  const resp = cpResponsaveis();
  return resp.some(u => u.id === c.responsavel_id) ? c.responsavel_id : (resp.some(u => u.id === usuarioLogado.id) ? usuarioLogado.id : (resp[0] || {}).id);
}
function cpPlanoAdicionar(id) {
  const c = cpPorId(id);
  if (!c) return;
  document.getElementById('cpPlanoLinhas').insertAdjacentHTML('beforeend', cpHtmlLinhaPlano(cpLinhaSugerida(c, ['', 0, 2]), cpPlanoPadrao(c)));
  const linhas = document.querySelectorAll('#cpPlanoLinhas [data-k="titulo"]');
  linhas[linhas.length - 1].focus();
}
function cpPlanoSugerir(id) {
  const c = cpPorId(id);
  if (!c) return;
  const corpo = document.getElementById('cpPlanoLinhas');
  // Mantém as linhas já preenchidas e acrescenta as sugestões que faltam
  [...corpo.querySelectorAll('tr[data-linha]')].forEach(tr => { if (!tr.querySelector('[data-k="titulo"]').value.trim()) tr.remove(); });
  const existentes = new Set([...corpo.querySelectorAll('[data-k="titulo"]')].map(i => i.value.trim()));
  cpAtividades(id).forEach(t => existentes.add(t.titulo));
  const novas = cpSugestoes(c).filter(l => !existentes.has(l.titulo));
  corpo.insertAdjacentHTML('beforeend', novas.map(l => cpHtmlLinhaPlano(l, cpPlanoPadrao(c))).join(''));
  if (!novas.length) notificar('As sugestões do tipo de ação já estão na lista.');
}

// ---------- Execução concluída → aferição ----------
function cpConcluirExecucao(id) {
  const c = cpPorId(id);
  if (!c) return;
  const ativ = cpAtividades(id);
  const abertas = ativ.filter(t => t.status !== 'Concluído');
  if (abertas.length) {
    notificar(`Ainda há ${abertas.length} atividade(s) da campanha em aberto. Conclua-as antes de encerrar a execução.`, 'erro');
    return;
  }
  const base = new Date(`${(c.data_fim > cpHoje() ? c.data_fim : cpHoje())}T12:00:00`);
  base.setDate(base.getDate() + 90);
  const periodo = (c.dados || {}).periodo_acompanhamento;
  admAbrirModal(`Concluir execução — ${c.codigo}`, `
    <p class="text-[11px] text-neutral-700">As ${ativ.length} atividades de execução foram concluídas. A campanha passa para a <strong>aferição de resultados</strong>,
      que pode levar mais tempo: os resultados (faturamento, sell-out, participantes...) são acompanhados até a data abaixo e registrados no encerramento.</p>
    ${periodo ? `<p class="text-[11px] p-2 rounded bg-neutral-50 border border-neutral-200">Período de acompanhamento previsto na solicitação: <strong>${escaparHtml(periodo)}</strong></p>` : ''}
    <div>${admRotulo('cpAfericao', 'Acompanhar os resultados até *')}<input id="cpAfericao" name="afericao" type="date" required min="${cpHoje()}" value="${dataLocalISO(base)}" class="${admCampo}"></div>`,
    async (fd) => {
      const { error } = await clienteSupabase.rpc('campanha_concluir_execucao', { p_campanha_id: id, p_afericao_ate: fd.get('afericao') });
      if (error) { notificar(mensagemErro(error), 'erro'); return false; }
      notificar('Execução concluída. A campanha está em aferição de resultados.');
      setTimeout(() => cpDepoisDeGravar(id), 0);
      return true;
    }, { rotuloSalvar: 'Concluir execução' });
}

// ---------- Encerramento com resultados ----------
function cpEncerrar(id) {
  const c = cpPorId(id);
  if (!c) return;
  const d = c.dados || {};
  const num = (nome, rotulo, valor, extra = '') => `<div>${admRotulo(`cpE_${nome}`, rotulo)}<input id="cpE_${nome}" name="${nome}" type="number" step="0.01" ${extra} value="${valor ?? ''}" oninput="cpRoiPrevia()" class="${admCampo}"></div>`;
  admAbrirModal(`Registrar resultados e encerrar — ${c.codigo}`, `
    <p class="text-[11px] text-neutral-600">Os resultados são obrigatórios para encerrar. O ROI é calculado como (contribuição incremental − investimento) ÷ investimento × 100,
      em que a contribuição incremental é o aumento de faturamento multiplicado pela margem de contribuição.</p>
    ${d.indicador_principal ? `<p class="text-[11px] p-2 rounded bg-neutral-50 border border-neutral-200">Indicador definido na solicitação: <strong>${escaparHtml(d.indicador_principal)}</strong>${d.fonte_dados ? ` · fonte: ${escaparHtml(d.fonte_dados)}` : ''}</p>` : ''}
    <div>${admRotulo('cpE_ind', 'Resultado do indicador principal *')}<textarea id="cpE_ind" name="indicador_resultado" rows="2" required minlength="3" maxlength="2000" class="${admCampo}"></textarea></div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>${admRotulo('cpE_obj', 'O objetivo foi atingido? *')}<select id="cpE_obj" name="objetivo_atingido" required class="${admCampo}">
        <option value="">Selecione...</option><option value="sim">Sim</option><option value="parcial">Parcialmente</option><option value="nao">Não</option></select></div>
      ${num('investimento_realizado', 'Investimento realizado (R$) *', c.valor_aprovado, 'min="0" required')}
      ${num('faturamento_referencia', 'Faturamento de referência (R$)', d.fat_referencia, 'min="0"')}
      ${num('faturamento_realizado', 'Faturamento realizado (R$)', '', 'min="0"')}
      ${num('margem_contribuicao', 'Margem de contribuição (%)', '', 'min="0" max="100"')}
      <div>${admRotulo('cpE_contra', 'Contrapartida do cliente cumprida?')}<select id="cpE_contra" name="contrapartida_cumprida" class="${admCampo}">
        <option value="">—</option><option value="sim">Sim</option><option value="parcial">Parcialmente</option><option value="nao">Não</option><option value="na">Não se aplica</option></select></div>
      <div>${admRotulo('cpE_sell', 'Sell-out realizado')}<input id="cpE_sell" name="sellout_realizado" maxlength="200" class="${admCampo}" placeholder="${escaparHtml(d.meta_sellout ? `Meta: ${d.meta_sellout}` : '')}"></div>
      <div>${admRotulo('cpE_skus', 'Novos SKUs incluídos')}<input id="cpE_skus" name="novos_skus_realizados" type="number" min="0" step="1" class="${admCampo}" placeholder="${d.novos_skus !== undefined ? `Meta: ${escaparHtml(String(d.novos_skus))}` : ''}"></div>
      <div>${admRotulo('cpE_part', 'Participantes impactados')}<input id="cpE_part" name="participantes_realizados" type="number" min="0" step="1" class="${admCampo}" placeholder="${d.participantes_impactados !== undefined ? `Meta: ${escaparHtml(String(d.participantes_impactados))}` : ''}"></div>
      <div>${admRotulo('cpE_ev', 'Link das evidências (relatório, fotos, planilha)')}<input id="cpE_ev" name="evidencias_link" type="url" pattern="https?://.+" maxlength="1000" placeholder="https://..." class="${admCampo}"></div>
    </div>
    <div id="cpRoi" class="p-3 rounded-lg bg-neutral-100 font-black text-sm"></div>
    <div>${admRotulo('cpE_aval', 'Avaliação final e aprendizados *')}<textarea id="cpE_aval" name="avaliacao" rows="3" required minlength="3" maxlength="4000" class="${admCampo}" placeholder="O que funcionou, o que não funcionou, o que repetir"></textarea></div>`,
    async (fd) => {
      const r = {};
      for (const [k, v] of fd.entries()) {
        const s = String(v).trim();
        if (s === '') continue;
        r[k] = ['investimento_realizado', 'faturamento_referencia', 'faturamento_realizado', 'margem_contribuicao', 'novos_skus_realizados', 'participantes_realizados'].includes(k) ? Number(s) : s;
      }
      const ok = await abrirDialogo({
        titulo: 'Encerrar a campanha?', mensagem: 'Depois de encerrada, a campanha e os resultados não podem mais ser alterados.',
        botoes: [{ rotulo: 'Voltar', valor: null }, { rotulo: 'Encerrar campanha', valor: 'ok', estilo: 'vermelho' }]
      });
      if (ok.valor !== 'ok') return false;
      const { error } = await clienteSupabase.rpc('campanha_encerrar', { p_campanha_id: id, p_resultados: r });
      if (error) { notificar(mensagemErro(error), 'erro'); return false; }
      notificar('Campanha encerrada com os resultados registrados.');
      setTimeout(() => cpDepoisDeGravar(id), 0);
      return true;
    }, { largura: 'max-w-2xl', rotuloSalvar: 'Encerrar com estes resultados' });
  cpRoiPrevia();
}

function cpRoiPrevia() {
  const alvo = document.getElementById('cpRoi');
  if (!alvo) return;
  const v = k => { const el = document.getElementById(`cpE_${k}`); return el && el.value !== '' ? Number(el.value) : null; };
  const inv = v('investimento_realizado'), ref = v('faturamento_referencia'), real = v('faturamento_realizado'), margem = v('margem_contribuicao');
  if (inv > 0 && ref !== null && real !== null && margem !== null) {
    const contrib = (real - ref) * margem / 100;
    const roi = (contrib - inv) / inv * 100;
    alvo.className = `p-3 rounded-lg font-black text-sm ${roi >= 0 ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-900'}`;
    alvo.textContent = `ROI previsto: ${roi.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% · contribuição incremental ${formatarMoeda(contrib)}`;
  } else {
    alvo.className = 'p-3 rounded-lg bg-neutral-100 text-neutral-600 font-bold text-[11px]';
    alvo.textContent = 'Informe investimento, faturamentos e margem para calcular o ROI (opcional para ações sem efeito em faturamento, como treinamentos).';
  }
}

async function cpCancelar(id) {
  const c = cpPorId(id);
  if (!c) return;
  const r = await abrirDialogo({
    titulo: `Cancelar ${c.codigo}?`, mensagem: 'Atividades da campanha em aberto precisam ser concluídas, transferidas ou excluídas antes.',
    campoTexto: { rotulo: 'Motivo do cancelamento *', obrigatorio: true },
    botoes: [{ rotulo: 'Voltar', valor: null }, { rotulo: 'Cancelar campanha', valor: 'ok', estilo: 'vermelho' }]
  });
  if (r.valor !== 'ok') return;
  const { error } = await clienteSupabase.rpc('campanha_cancelar', { p_campanha_id: id, p_motivo: r.texto });
  if (error) { notificar(mensagemErro(error), 'erro'); return; }
  notificar('Campanha cancelada.');
  await cpDepoisDeGravar(id);
}

async function cpExcluir(id) {
  const c = cpPorId(id);
  if (!c) return;
  const r = await abrirDialogo({
    titulo: `Excluir ${c.codigo}?`, mensagem: `"${c.titulo}" será removida definitivamente (o registro fica no log de auditoria).`,
    botoes: [{ rotulo: 'Voltar', valor: null }, { rotulo: 'Excluir', valor: 'ok', estilo: 'vermelho' }]
  });
  if (r.valor !== 'ok') return;
  const { error } = await clienteSupabase.rpc('campanha_excluir', { p_campanha_id: id });
  if (error) { notificar(mensagemErro(error), 'erro'); return; }
  cpFecharDetalhe();
  notificar('Campanha excluída.');
  await recarregarDados();
}
