// ===== PEDIDOS DE CRIAÇÃO (Design e Produção Audiovisual) =====
// Formulário único e público (sem login) para pedir artes e vídeos. As perguntas de Design aparecem
// ao escolher Arte, as de Vídeo ao escolher Vídeo, e os dois blocos em Arte e vídeo (regra no cadastro).
// • Envio: função criacao_solicitar → gera a atividade para o destino definido em Admin → Pedidos de criação,
//   com o anexo "Escopo do pedido CR-AAAA-NNNN" (link …/#escopo=CÓDIGO, aberto aqui mesmo).
// • Menus: listas criacao_* do cadastro (Admin → Cadastros → Pedidos de criação).
// Usa as globais de index.html: clienteSupabase, usuarioLogado, escaparHtml, notificar, mensagemErro, formatarData, dataLocalISO.

let cfOpcoes = {};
let cfPassoId = '';
let cfVisitados = new Set();
let cfTimerRascunho = null;
let cfEscopoPendente = null;
const CF_RASCUNHO = 'universal-criacao-rascunho';

const CF_ABERTURA = 'Use este formulário para solicitar a criação ou a atualização de artes e vídeos. Descreva o que precisa receber, '
  + 'onde o material será usado e o que o público deve entender ou fazer. Inclua os textos, arquivos e referências que precisam orientar '
  + 'a produção. Se alguma informação ainda estiver em definição, indique a pendência e quem poderá confirmá-la.';

// ---------- Regras de exibição (vêm da configuração de cada item do cadastro) ----------
function cfConfig(lista, nome) {
  const it = (cfOpcoes[lista] || []).find(o => o.nome === nome);
  return (it && it.config) || {};
}
const cfBlocos = v => v.tipo_solicitacao ? (cfConfig('criacao_tipo_solicitacao', v.tipo_solicitacao).blocos || 'design') : '';
const cfTemDesign = v => ['design', 'ambos'].includes(cfBlocos(v));
const cfTemVideo = v => ['video', 'ambos'].includes(cfBlocos(v));
const cfExigeOriginal = v => !!v.tipo_trabalho && cfConfig('criacao_tipo_trabalho', v.tipo_trabalho).exige_original === true;
const cfTextoFinal = v => !!v.estado_texto && cfConfig('criacao_estado_texto', v.estado_texto).texto_final === true;
const cfEscopoTem = (v, re) => (Array.isArray(v.escopo_video) ? v.escopo_video : []).some(x => re.test(x));

// ---------- Campos ----------
// t: texto | area | email | link | data | hora | lista | multi | check | entregas | nota | titulo | aviso
// req: true | função (v) → boolean · se: função (v) → boolean
const CF_SECOES = [
  { id: 'contexto', titulo: 'Identificação e contexto', campos: [
    { n: '_abertura', r: CF_ABERTURA, t: 'nota' },
    { n: 'titulo', r: 'Título do pedido', t: 'texto', req: true, max: 160, ph: 'Ex.: Vídeo de abertura do Kick-off Comercial', ajuda: 'Resuma a entrega em uma linha.' },
    { n: 'solicitante_nome', r: 'Nome de quem acompanhará o pedido', t: 'texto', req: true, max: 120 },
    { n: 'solicitante_departamento', r: 'Departamento', t: 'lista', lista: 'criacao_departamento', req: true },
    { n: 'solicitante_email', r: 'E-mail para retorno', t: 'email', req: true, max: 200, ph: 'nome@empresa.com.br' },
    { n: 'marca', r: 'Marca ou assinatura', t: 'lista', lista: 'criacao_marca', req: true },
    { n: 'marca_destaque', r: 'Quais marcas entram e alguma deve ter destaque?', t: 'area', req: v => /mais de uma/i.test(v.marca || ''), se: v => /mais de uma/i.test(v.marca || '') },
    { n: 'tipo_solicitacao', r: 'Tipo de solicitação', t: 'lista', lista: 'criacao_tipo_solicitacao', req: true, ajuda: 'Arte abre as perguntas de Design; Vídeo, as de Vídeo; Arte e vídeo, os dois blocos.' },
    { n: 'tipo_trabalho', r: 'Tipo de trabalho', t: 'lista', lista: 'criacao_tipo_trabalho', req: true },
    { n: 'original_link', r: 'Link do material original', t: 'link', req: cfExigeOriginal, se: cfExigeOriginal },
    { n: 'original_muda', r: 'O que muda e o que deve ser preservado', t: 'area', req: cfExigeOriginal, se: cfExigeOriginal },
    { n: 'projeto_evento', r: 'Projeto, campanha ou evento (se aplicável)', t: 'texto', max: 200 },
    { n: 'tarefa_principal_link', r: 'Link da tarefa principal (se houver)', t: 'link' },
    { n: 'objetivo_publico', r: 'Objetivo e público', t: 'area', req: true, ph: 'Por que o material é necessário e quem precisa recebê-lo? Ex.: orientar vendedores e representantes sobre como encaminhar dúvidas técnicas pelo site.' },
    { n: 'mensagem_principal', r: 'Mensagem principal', t: 'area', req: true, ph: 'Se o público lembrar de uma única informação depois de ver a peça, qual deve ser?' },
    { n: 'acao_esperada', r: 'Ação esperada do público', t: 'lista', lista: 'criacao_acao_esperada', req: true },
    { n: 'acao_destino', r: 'Destino do link, QR Code ou contato', t: 'texto', max: 500, se: v => !!v.acao_esperada && !/apenas/i.test(v.acao_esperada), ph: 'Ex.: endereço do portal, link de inscrição ou contato' }
  ] },
  { id: 'entregas', titulo: 'O que precisa ser entregue', campos: [
    { n: '_nota_entregas', r: 'Registre uma linha por peça ou versão: a peça, o canal e local de uso, o formato ou proporção (se definidos) e o que muda naquela versão. Ex.: Convite do treinamento · WhatsApp · Vertical · Incluir data, horário e link de inscrição.', t: 'nota' },
    { n: 'entregas', r: 'Peças e versões', t: 'entregas', req: true },
    { n: '_h_conteudo', r: 'Conteúdo e materiais de apoio', t: 'titulo' },
    { n: 'conteudo_obrigatorio', r: 'O que precisa aparecer obrigatoriamente?', t: 'area', ph: 'Dados exatos: nomes, cargos, datas, preços, condições comerciais, códigos de produto, logos, assinaturas e links. Indique também restrições específicas.' },
    { n: 'estado_texto', r: 'Em que estado está o texto?', t: 'lista', lista: 'criacao_estado_texto', req: true },
    { n: 'texto_final', r: 'Texto aprovado (cole a versão final)', t: 'area', max: 8000, se: cfTextoFinal },
    { n: 'texto_final_link', r: 'Ou o link do arquivo com o texto final', t: 'link', se: cfTextoFinal },
    { n: 'texto_pontos', r: 'Pontos que precisam entrar no texto', t: 'area', se: v => !!v.estado_texto && !cfTextoFinal(v) },
    { n: 'texto_validador', r: 'Quem valida os dados do texto', t: 'texto', max: 200, se: v => !!v.estado_texto && !cfTextoFinal(v) },
    { n: 'materiais_links', r: 'Materiais já disponíveis (links)', t: 'area', ph: 'Fotos, logos, catálogos, planilhas, vídeos brutos e peças anteriores: um link por linha (OneDrive, SharePoint, Google Drive...). Confira se o link está liberado para o Marketing.' },
    { n: 'materiais_pendentes', r: 'Arquivos essenciais ainda pendentes', t: 'area', ph: 'O que falta, quem é o responsável e a previsão de envio' },
    { n: 'referencia_link', r: 'Há uma referência para a entrega? (link, opcional)', t: 'link' },
    { n: 'referencia_aproveitar', r: 'O que deve ser aproveitado da referência', t: 'area', se: v => !!v.referencia_link, ph: 'Ex.: a hierarquia do texto, o enquadramento do produto ou o ritmo da edição' }
  ] },
  { id: 'design', titulo: 'Design', se: cfTemDesign, campos: [
    { n: 'destaque_principal', r: 'Destaque principal', t: 'area', ph: 'O que precisa chamar atenção primeiro? Ex.: produto, prazo de inscrição ou condição da campanha.' },
    { n: 'elementos_visuais', r: 'Elementos visuais', t: 'area', ph: 'Foto de produto, logo, selo ou imagem específica que precisa aparecer. Indique a imagem ou o código do item.' },
    { n: 'direcao_visual', r: 'Direção visual', t: 'area', ph: 'Existe identidade de campanha, peça anterior ou orientação visual a seguir? Diga o que precisa ser mantido.' },
    { n: 'direcao_visual_link', r: 'Link da referência visual', t: 'link' },
    { n: 'uso_peca', r: 'Uso digital ou impresso', t: 'lista', lista: 'criacao_uso_peca' },
    { n: 'impresso_specs', r: 'Impresso: tamanho final e especificações da gráfica', t: 'area', se: v => /impress/i.test(v.uso_peca || '') },
    { n: 'digital_specs', r: 'Digital: formato, dimensões ou limite de arquivo exigidos', t: 'area', se: v => /digital/i.test(v.uso_peca || '') },
    { n: 'design_orientacao', r: 'Preciso de orientação do Marketing para dimensões, direção visual e outros detalhes técnicos', t: 'check' }
  ] },
  { id: 'video', titulo: 'Vídeo', se: cfTemVideo, campos: [
    { n: 'escopo_video', r: 'Escopo da produção (marque todas as etapas necessárias)', t: 'multi', lista: 'criacao_escopo_video' },
    { n: 'cenas_falas', r: 'Cenas e falas indispensáveis', t: 'area', ph: 'O que precisa ser mostrado ou dito? Ex.: mostrar a aplicação da peça, incluir uma fala da diretoria ou encerrar com QR Code.' },
    { n: 'participantes_gravacao', r: 'Participantes e gravação', t: 'area', se: v => cfEscopoTem(v, /grava/i), ph: 'Nomes, cargos, local e disponibilidade. Quem organiza o acesso às pessoas, ao espaço e aos produtos.' },
    { n: 'materiais_edicao', r: 'Materiais para edição', t: 'area', se: v => cfEscopoTem(v, /edi|adapta/i), ph: 'Link dos arquivos brutos. Para trechos obrigatórios, indique a fala, a cena ou o minuto aproximado.' },
    { n: 'tom_video', r: 'Tom do vídeo', t: 'lista', lista: 'criacao_tom_video' },
    { n: 'versoes_recursos', r: 'Versões e recursos', t: 'area', ph: 'Duração máxima, proporção obrigatória, cortes para redes, legendas, locução, capa ou versão para telão. Registre cada versão também na lista de entregas.' },
    { n: 'video_orientacao', r: 'Preciso de orientação do Marketing para duração, proporção e outros detalhes técnicos', t: 'check' }
  ] },
  { id: 'prazo', titulo: 'Prazo e aprovação', campos: [
    { n: 'data_uso', r: 'Data de uso', t: 'data', req: true, ajuda: 'Quando o material será publicado, enviado, impresso ou exibido.' },
    { n: 'horario_uso', r: 'Horário de uso (quando fizer diferença)', t: 'hora' },
    { n: 'data_limite', r: 'Data limite para receber o arquivo aprovado', t: 'data', ajuda: 'Até quando você precisa do material final em mãos (considere envio, impressão ou preparação do evento). Em branco, vale a data de uso.' },
    { n: '_aviso_prazo', r: '', t: 'aviso' },
    { n: 'motivo_prazo', r: 'Motivo do prazo', t: 'area', ph: 'Evento marcado, fechamento de campanha, prazo de gráfica ou compromisso com cliente? Informe a data que condiciona a entrega.' },
    { n: 'aprovador_final', r: 'Aprovador final (nome e área)', t: 'texto', max: 200 },
    { n: 'consolidador', r: 'Se outras pessoas opinarem, quem consolida o retorno?', t: 'texto', max: 200 },
    { n: 'validador_tecnico', r: 'Validação técnica ou comercial', t: 'texto', max: 300, ph: 'Quem confirma aplicação, código de produto, preço ou condição comercial antes da finalização' }
  ] },
  { id: 'aceite', titulo: 'Resumo de aceite', campos: [
    { n: 'aceite', r: 'Vou considerar este pedido atendido quando receber…', t: 'area', req: true, max: 4000,
      ph: 'Ex.: um vídeo horizontal de até 45 segundos para abrir o Kick-off Comercial no telão e um corte vertical de até 20 segundos para as redes, com legendas e a data do evento legível. A coordenação do evento aprova as duas versões.',
      ajuda: 'Indique as peças, as versões, onde serão usadas e o que precisa estar presente para aprová-las.' },
    { n: '_nota_fluxo', r: 'Depois do envio, o pedido passa pela triagem do Marketing, que confere entregas, materiais, aprovador e viabilidade do prazo antes de encaminhar para Design ou Vídeo. Se faltar alguma informação essencial, o Marketing entra em contato pelo e-mail informado.', t: 'nota' }
  ] }
];
const CF_CAMPOS = CF_SECOES.flatMap(s => s.campos);
const CF_ENTRADAS = CF_CAMPOS.filter(c => !['nota', 'titulo', 'aviso', 'entregas'].includes(c.t));

// ---------- HTML ----------
const cfCls = 'w-full border border-neutral-300 rounded-lg p-2 text-xs outline-none focus:ring-2 focus:ring-red-600 bg-white';
const cfOpcoesDe = c => (cfOpcoes[c.lista] || []).map(o => o.nome);

function cfHtmlCampo(c) {
  const id = `cf_${c.n}`;
  const largo = ['area', 'multi', 'check', 'nota', 'titulo', 'aviso', 'entregas'].includes(c.t);
  const envolver = miolo => `
    <div data-campo="${c.n}" class="${largo ? 'sm:col-span-2' : ''}">
      <label for="${id}" class="block text-[11px] font-bold text-neutral-800 mb-1">${escaparHtml(c.r)} <span data-ast="${c.n}" class="text-red-600 hidden">*</span></label>
      ${miolo}
      ${c.ajuda ? `<p class="text-[10px] text-neutral-500 mt-1">${escaparHtml(c.ajuda)}</p>` : ''}
    </div>`;
  const max = c.max ? `maxlength="${c.max}"` : '';
  const ph = c.ph ? `placeholder="${escaparHtml(c.ph)}"` : '';
  switch (c.t) {
    case 'nota':
      return `<div data-campo="${c.n}" class="sm:col-span-2 text-[11px] text-neutral-600 bg-neutral-50 border border-neutral-200 rounded-lg p-2.5">${escaparHtml(c.r)}</div>`;
    case 'titulo':
      return `<div data-campo="${c.n}" class="sm:col-span-2 pt-2 border-t border-neutral-200"><h4 class="text-xs font-black uppercase tracking-wider text-red-700">${escaparHtml(c.r)}</h4></div>`;
    case 'aviso':
      return `<div data-campo="${c.n}" id="cfAvisoPrazo" class="sm:col-span-2 hidden text-[11px] rounded-lg p-2.5 border"></div>`;
    case 'area':
      return envolver(`<textarea id="${id}" name="${c.n}" rows="3" maxlength="${c.max || 2000}" ${ph} class="${cfCls}"></textarea>`);
    case 'email':
      return envolver(`<input id="${id}" name="${c.n}" type="email" autocomplete="email" ${max} ${ph} class="${cfCls}">`);
    case 'link':
      return envolver(`<input id="${id}" name="${c.n}" type="url" maxlength="1000" placeholder="https://..." pattern="https?://.+" class="${cfCls}">`);
    case 'data':
      return envolver(`<input id="${id}" name="${c.n}" type="date" class="${cfCls}">`);
    case 'hora':
      return envolver(`<input id="${id}" name="${c.n}" type="time" class="${cfCls}">`);
    case 'lista':
      return envolver(`<select id="${id}" name="${c.n}" class="${cfCls}"><option value="">Selecione...</option>
        ${cfOpcoesDe(c).map(o => `<option value="${escaparHtml(o)}">${escaparHtml(o)}</option>`).join('')}</select>`);
    case 'multi': {
      const ops = cfOpcoesDe(c);
      if (!ops.length) return envolver(`<textarea id="${id}" name="${c.n}" rows="2" maxlength="1000" class="${cfCls}"></textarea>`);
      return envolver(`<div id="${id}" data-multi="${c.n}" data-rotulo="${escaparHtml(c.r)}" role="group" aria-label="${escaparHtml(c.r)}" class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        ${ops.map(o => `<label class="flex items-start gap-2 p-1.5 rounded border border-neutral-200 hover:bg-neutral-50 cursor-pointer">
          <input type="checkbox" name="${c.n}" value="${escaparHtml(o)}" class="mt-0.5 accent-red-600"><span>${escaparHtml(o)}</span></label>`).join('')}
      </div>`);
    }
    case 'check':
      return `<div data-campo="${c.n}" class="sm:col-span-2">
        <label class="flex items-start gap-2 p-2.5 rounded-lg border border-neutral-200 bg-neutral-50 cursor-pointer">
          <input id="${id}" type="checkbox" name="${c.n}" value="true" class="mt-0.5 accent-red-600">
          <span class="font-semibold text-neutral-800">${escaparHtml(c.r)}</span>
        </label></div>`;
    case 'entregas':
      return `<div data-campo="${c.n}" class="sm:col-span-2">
        <p class="block text-[11px] font-bold text-neutral-800 mb-1">${escaparHtml(c.r)} <span class="text-red-600">*</span></p>
        <div id="cfEntregas" class="space-y-2"></div>
        <button type="button" onclick="cfAdicionarEntrega()" class="mt-2 px-3 py-1.5 rounded-lg border border-neutral-300 text-[11px] font-bold text-neutral-800 hover:bg-neutral-100">+ Adicionar peça ou versão</button>
      </div>`;
    default:
      return envolver(`<input id="${id}" name="${c.n}" type="text" ${max} ${ph} class="${cfCls}">`);
  }
}

function cfHtmlEntrega(e = {}, i = 0) {
  const sel = (lista, valor, rotulo) => `<select data-entrega="${lista === 'criacao_canal' ? 'canal' : 'formato'}" aria-label="${rotulo} da peça ${i + 1}" class="${cfCls}">
      <option value="">${rotulo}...</option>
      ${(cfOpcoes[lista] || []).map(o => `<option value="${escaparHtml(o.nome)}" ${o.nome === valor ? 'selected' : ''}>${escaparHtml(o.nome)}</option>`).join('')}
      ${valor && !(cfOpcoes[lista] || []).some(o => o.nome === valor) ? `<option value="${escaparHtml(valor)}" selected>${escaparHtml(valor)}</option>` : ''}
    </select>`;
  return `<div data-linha-entrega class="p-2.5 rounded-lg border border-neutral-200 bg-neutral-50 grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
    <input data-entrega="peca" maxlength="200" value="${escaparHtml(e.peca || '')}" placeholder="Peça ou versão (ex.: Convite do treinamento)" aria-label="Peça ou versão ${i + 1}" class="${cfCls} sm:col-span-4">
    <div class="sm:col-span-3">${sel('criacao_canal', e.canal, 'Canal e local de uso')}</div>
    <div class="sm:col-span-3">${sel('criacao_formato', e.formato, 'Formato ou proporção')}</div>
    <button type="button" onclick="cfRemoverEntrega(this)" class="sm:col-span-2 px-2 py-2 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 text-[11px] font-bold">Remover</button>
    <input data-entrega="detalhe" maxlength="1000" value="${escaparHtml(e.detalhe || '')}" placeholder="O que muda nesta versão (ex.: incluir data, horário e link de inscrição)" aria-label="O que muda na peça ${i + 1}" class="${cfCls} sm:col-span-12">
  </div>`;
}

function cfRenderEntregas(lista) {
  const alvo = document.getElementById('cfEntregas');
  if (!alvo) return;
  const itens = Array.isArray(lista) && lista.length ? lista : [{}];
  alvo.innerHTML = itens.map((e, i) => cfHtmlEntrega(e, i)).join('');
}
function cfAdicionarEntrega() {
  const alvo = document.getElementById('cfEntregas');
  if (!alvo) return;
  if (alvo.children.length >= 30) { notificar('Inclua até 30 peças por pedido.', 'erro'); return; }
  alvo.insertAdjacentHTML('beforeend', cfHtmlEntrega({}, alvo.children.length));
  const nova = alvo.lastElementChild.querySelector('[data-entrega="peca"]');
  if (nova) nova.focus();
  cfAoMudar();
}
function cfRemoverEntrega(botao) {
  const linha = botao.closest('[data-linha-entrega]');
  const alvo = document.getElementById('cfEntregas');
  if (!linha || !alvo) return;
  if (alvo.children.length === 1) linha.querySelectorAll('input,select').forEach(el => { el.value = ''; });
  else linha.remove();
  cfAoMudar();
}
function cfLerEntregas() {
  return [...document.querySelectorAll('#cfEntregas [data-linha-entrega]')].map(l => {
    const ler = k => { const el = l.querySelector(`[data-entrega="${k}"]`); return el ? el.value.trim() : ''; };
    return { peca: ler('peca'), canal: ler('canal'), formato: ler('formato'), detalhe: ler('detalhe') };
  }).filter(e => e.peca || e.canal || e.formato || e.detalhe);
}

function cfGarantirModal() {
  if (document.getElementById('cfModal')) return;
  document.body.insertAdjacentHTML('beforeend', `
  <div id="cfModal" class="fixed inset-0 bg-black bg-opacity-70 backdrop-blur-sm hidden z-[57] flex items-start sm:items-center justify-center p-2 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="cfTitulo">
    <div class="bg-white rounded-xl w-full max-w-3xl shadow-2xl border-t-4 border-red-600 max-h-[97vh] flex flex-col">
      <div class="shrink-0 px-5 pt-4 pb-3 border-b border-neutral-200 flex justify-between items-start gap-3">
        <div>
          <p class="text-[10px] font-black uppercase tracking-widest text-neutral-500">Design e Produção Audiovisual</p>
          <h2 id="cfTitulo" class="text-base font-black text-neutral-900 leading-tight">Pedido de arte ou vídeo</h2>
          <p class="text-[11px] text-neutral-500">Preencha os passos abaixo. Campos com * são obrigatórios. O rascunho fica salvo neste aparelho até o envio.</p>
        </div>
        <button type="button" onclick="cfFechar()" aria-label="Fechar" class="text-neutral-400 hover:text-black text-xl leading-none px-1">×</button>
      </div>
      <nav id="cfEtapas" class="shrink-0 px-3 py-2 border-b border-neutral-100 flex gap-1 overflow-x-auto custom-scrollbar text-[10px] font-bold" aria-label="Passos do formulário"></nav>
      <form id="cfForm" novalidate onsubmit="cfEnviar(event)" oninput="cfAoMudar(event)" onchange="cfAoMudar(event)" class="relative flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 text-xs"></form>
      <div id="cfRodape" class="shrink-0 px-5 py-3 border-t border-neutral-200 flex flex-wrap items-center gap-2"></div>
    </div>
  </div>`);
}

// ---------- Abertura ----------
async function cfAbrir() {
  try {
    const { data, error } = await clienteSupabase.rpc('criacao_opcoes_publicas');
    if (error) throw error;
    cfOpcoes = data || {};
  } catch (erro) {
    notificar(`Não foi possível abrir o formulário: ${mensagemErro(erro)}`, 'erro');
    return;
  }
  cfGarantirModal();
  const form = document.getElementById('cfForm');
  form.innerHTML = CF_SECOES.map(s => `
    <section data-passo="${s.id}" class="hidden space-y-3" aria-labelledby="cfTituloPasso_${s.id}">
      <div>
        <p data-numero-passo class="text-[10px] font-black uppercase tracking-widest text-red-600"></p>
        <h3 id="cfTituloPasso_${s.id}" class="text-sm font-black text-neutral-900">${escaparHtml(s.titulo)}</h3>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${s.campos.map(cfHtmlCampo).join('')}</div>
    </section>`).join('') + `
    <div class="absolute -left-[9999px] w-px h-px overflow-hidden" aria-hidden="true">
      <label for="cf_site">Não preencha este campo</label><input id="cf_site" name="site" type="text" tabindex="-1" autocomplete="off">
    </div>`;
  const faltam = [['criacao_departamento', 'departamentos'], ['criacao_marca', 'marcas'], ['criacao_tipo_solicitacao', 'tipos de solicitação'],
    ['criacao_tipo_trabalho', 'tipos de trabalho'], ['criacao_acao_esperada', 'ações esperadas'], ['criacao_estado_texto', 'estados do texto']]
    .filter(([l]) => !(cfOpcoes[l] || []).length).map(([, r]) => r);
  if (faltam.length) form.insertAdjacentHTML('afterbegin', `<div class="mb-3 p-3 rounded-lg border border-amber-300 bg-amber-50 text-[11px] text-amber-900 font-semibold">
    O formulário ainda está em configuração pelo Marketing (faltam ${escaparHtml(faltam.join(', '))}). Fale com o Marketing se não encontrar a opção de que precisa.</div>`);
  const hoje = dataLocalISO();
  ['cf_data_uso', 'cf_data_limite'].forEach(id => { const el = document.getElementById(id); if (el) el.min = hoje; });

  let rascunho = null;
  try { rascunho = JSON.parse(localStorage.getItem(CF_RASCUNHO) || 'null'); } catch (e) { rascunho = null; }
  cfRenderEntregas(rascunho && rascunho.entregas);
  if (rascunho && typeof rascunho === 'object') cfPreencher(rascunho);
  if (typeof usuarioLogado !== 'undefined' && usuarioLogado) {
    const v = cfValores();
    if (!v.solicitante_nome) cfPreencher({ solicitante_nome: usuarioLogado.nome || '' });
    if (!v.solicitante_email && usuarioLogado.email) cfPreencher({ solicitante_email: usuarioLogado.email });
  }
  cfVisitados = new Set();
  document.getElementById('cfModal').classList.remove('hidden');
  cfAtualizar();
  cfMostrar(CF_SECOES[0].id);
  if (rascunho) notificar('Rascunho recuperado: continue de onde parou.');
}

function cfFechar() {
  const m = document.getElementById('cfModal');
  if (m) m.classList.add('hidden');
  if (location.hash === '#solicitar-criacao') history.replaceState(null, '', location.pathname + location.search);
}

// ---------- Leitura e regras ----------
function cfLer(c, somenteAtivos) {
  const form = document.getElementById('cfForm');
  const els = [...form.querySelectorAll(`[name="${c.n}"]`)];
  if (!els.length) return undefined;
  if (somenteAtivos && els[0].disabled) return undefined;
  if (els[0].type === 'checkbox' && els[0].closest('[data-multi]')) return els.filter(e => e.checked).map(e => e.value);
  if (els[0].type === 'checkbox') return els[0].checked;
  return els[0].value.trim();
}
function cfValores(somenteAtivos = false) {
  const v = {};
  CF_ENTRADAS.forEach(c => { const x = cfLer(c, somenteAtivos); if (x !== undefined) v[c.n] = x; });
  return v;
}
function cfPreencher(obj) {
  const form = document.getElementById('cfForm');
  CF_ENTRADAS.forEach(c => {
    if (!(c.n in obj)) return;
    const val = obj[c.n];
    const els = [...form.querySelectorAll(`[name="${c.n}"]`)];
    if (!els.length) return;
    if (els[0].type === 'checkbox' && els[0].closest('[data-multi]')) {
      const arr = Array.isArray(val) ? val : [];
      els.forEach(e => { e.checked = arr.includes(e.value); });
    } else if (els[0].type === 'checkbox') {
      els[0].checked = val === true;
    } else {
      const texto = val === null || val === undefined ? '' : String(val);
      if (els[0].tagName === 'SELECT' && texto && ![...els[0].options].some(o => o.value === texto)) return; // opção saiu do cadastro
      els[0].value = texto;
    }
  });
}
const cfObrigatorio = (c, v) => typeof c.req === 'function' ? !!c.req(v) : !!c.req;
const cfSecoesVisiveis = v => CF_SECOES.filter(s => !s.se || s.se(v));

function cfAtualizar() {
  const form = document.getElementById('cfForm');
  if (!form) return;
  const v = cfValores();
  CF_SECOES.forEach(s => {
    const secVisivel = !s.se || s.se(v);
    s.campos.forEach(c => {
      const caixa = form.querySelector(`[data-campo="${c.n}"]`);
      if (!caixa) return;
      const visivel = secVisivel && (!c.se || !!c.se(v));
      caixa.classList.toggle('hidden', !visivel);
      caixa.querySelectorAll('input,select,textarea').forEach(el => { el.disabled = !visivel; });
      const obrig = visivel && cfObrigatorio(c, v);
      const ast = caixa.querySelector(`[data-ast="${c.n}"]`);
      if (ast) ast.classList.toggle('hidden', !obrig);
      const grupo = caixa.querySelector('[data-multi]');
      if (grupo) grupo.dataset.obrig = obrig ? '1' : '';
      else if (c.t !== 'entregas') {
        const el = caixa.querySelector(`[name="${c.n}"]`);
        if (el) el.required = obrig;
      }
    });
  });
  // A peça é obrigatória em toda linha preenchida
  form.querySelectorAll('[data-linha-entrega]').forEach(l => {
    const peca = l.querySelector('[data-entrega="peca"]');
    const algo = [...l.querySelectorAll('[data-entrega]')].some(el => el.value.trim());
    if (peca) peca.required = algo || form.querySelectorAll('[data-linha-entrega]').length === 1;
  });
  const uso = form.querySelector('[name="data_uso"]');
  const limite = form.querySelector('[name="data_limite"]');
  const hoje = dataLocalISO();
  if (uso) uso.setCustomValidity(v.data_uso && v.data_uso < hoje ? 'A data de uso não pode estar no passado.' : '');
  if (limite) {
    limite.max = v.data_uso || '';
    limite.setCustomValidity(v.data_limite && (v.data_limite < hoje || (v.data_uso && v.data_limite > v.data_uso))
      ? 'A data limite precisa ser entre hoje e a data de uso.' : '');
  }
  const aviso = document.getElementById('cfAvisoPrazo');
  if (aviso) {
    const ref = v.data_limite || v.data_uso;
    if (ref && ref >= hoje) {
      const dias = typeof tfDiasUteis === 'function' ? tfDiasUteis(hoje, ref) : null;
      const curto = dias !== null && dias < 5;
      aviso.className = `sm:col-span-2 text-[11px] rounded-lg p-2.5 border font-semibold ${curto ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-emerald-50 border-emerald-300 text-emerald-800'}`;
      aviso.textContent = dias === null ? '' : curto
        ? `Prazo curto: ${dias} dia(s) útil(eis) até ${formatarData(ref)}. Explique o motivo do prazo para ajudar a triagem.`
        : `${dias} dias úteis até ${formatarData(ref)} para produção e aprovação.`;
    } else {
      aviso.className = 'hidden';
    }
  }
  // Passo atual pode ter sumido (ex.: trocou Arte por Vídeo)
  const visiveis = cfSecoesVisiveis(v);
  if (cfPassoId && !visiveis.some(s => s.id === cfPassoId)) cfMostrar(visiveis[0].id);
  else cfRenderEtapas();
}

function cfAoMudar(e) {
  cfAtualizar();
  if (e && e.target && e.target.name === 'site') return;
  clearTimeout(cfTimerRascunho);
  cfTimerRascunho = setTimeout(() => {
    try { localStorage.setItem(CF_RASCUNHO, JSON.stringify({ ...cfValores(), entregas: cfLerEntregas() })); } catch (err) { /* sem armazenamento */ }
  }, 600);
}

// ---------- Passos ----------
function cfRenderEtapas() {
  const nav = document.getElementById('cfEtapas');
  if (!nav) return;
  const visiveis = cfSecoesVisiveis(cfValores());
  const atual = visiveis.findIndex(s => s.id === cfPassoId);
  nav.innerHTML = visiveis.map((s, i) => {
    const liberado = i <= atual || cfVisitados.has(s.id);
    const ehAtual = s.id === cfPassoId;
    return `<button type="button" ${liberado ? `onclick="cfIr('${s.id}')"` : 'disabled'} ${ehAtual ? 'aria-current="step"' : ''}
      class="px-2 py-1 rounded whitespace-nowrap border ${ehAtual ? 'bg-red-600 text-white border-red-600' : liberado ? 'border-neutral-300 text-neutral-700 hover:bg-neutral-100' : 'border-neutral-200 text-neutral-300 cursor-not-allowed'}">${i + 1}. ${escaparHtml(s.titulo)}</button>`;
  }).join('');
  document.querySelectorAll('#cfForm [data-passo]').forEach(sec => {
    const i = visiveis.findIndex(s => s.id === sec.dataset.passo);
    const num = sec.querySelector('[data-numero-passo]');
    if (num && i >= 0) num.textContent = `Passo ${i + 1} de ${visiveis.length}`;
  });
  const r = document.getElementById('cfRodape');
  if (!r) return;
  const btn = 'px-4 py-2 rounded-lg text-xs font-black';
  const anterior = visiveis[atual - 1];
  const proximo = visiveis[atual + 1];
  r.innerHTML = `
    ${anterior ? `<button type="button" onclick="cfIr('${anterior.id}')" class="${btn} border border-neutral-300 text-neutral-800 hover:bg-neutral-100">← Voltar</button>` : ''}
    <button type="button" onclick="cfLimpar()" class="text-[11px] font-bold text-neutral-500 hover:text-red-600 underline">Limpar formulário</button>
    <span class="flex-1"></span>
    ${proximo ? `<button type="button" onclick="cfIr('${proximo.id}')" class="${btn} bg-red-600 hover:bg-red-700 text-white">Próximo →</button>`
              : `<button type="submit" form="cfForm" class="${btn} bg-red-600 hover:bg-red-700 text-white">Enviar pedido</button>`}`;
}

function cfMostrar(id) {
  cfPassoId = id;
  cfVisitados.add(id);
  document.querySelectorAll('#cfForm [data-passo]').forEach(s => s.classList.toggle('hidden', s.dataset.passo !== id));
  const form = document.getElementById('cfForm');
  if (form) form.scrollTop = 0;
  cfRenderEtapas();
}

function cfValidarPasso(id) {
  const passo = document.querySelector(`#cfForm [data-passo="${id}"]`);
  if (!passo) return true;
  for (const el of passo.querySelectorAll('input,select,textarea')) {
    if (el.disabled || el.name === 'site' || el.closest('[data-multi]')) continue;
    if (!el.checkValidity()) {
      cfMostrar(id);
      el.reportValidity();
      return false;
    }
  }
  for (const grupo of passo.querySelectorAll('[data-multi]')) {
    if (grupo.dataset.obrig !== '1' || grupo.querySelector('input:checked')) continue;
    cfMostrar(id);
    notificar(`Marque ao menos uma opção em "${grupo.dataset.rotulo}".`, 'erro');
    return false;
  }
  if (id === 'entregas' && !cfLerEntregas().some(e => e.peca)) {
    cfMostrar(id);
    notificar('Inclua ao menos uma peça na lista de entregas.', 'erro');
    const p = passo.querySelector('[data-entrega="peca"]');
    if (p) p.focus();
    return false;
  }
  return true;
}

function cfIr(id) {
  const visiveis = cfSecoesVisiveis(cfValores());
  const de = visiveis.findIndex(s => s.id === cfPassoId);
  const para = visiveis.findIndex(s => s.id === id);
  if (para < 0) return;
  for (let p = de; p < para; p++) if (p >= 0 && !cfValidarPasso(visiveis[p].id)) return;
  cfMostrar(id);
}

async function cfLimpar() {
  const r = await abrirDialogo({
    titulo: 'Limpar o formulário?',
    mensagem: 'Tudo o que foi preenchido será apagado, inclusive o rascunho salvo neste aparelho.',
    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Limpar', valor: 'ok', estilo: 'vermelho' }]
  });
  if (r.valor !== 'ok') return;
  try { localStorage.removeItem(CF_RASCUNHO); } catch (e) { /* sem armazenamento */ }
  await cfAbrir();
}

// ---------- Envio ----------
function cfColetar() {
  const v = cfValores(true);
  const dados = {};
  Object.entries(v).forEach(([k, x]) => {
    if (x === '' || x === false || (Array.isArray(x) && !x.length)) return;
    dados[k] = x;
  });
  dados.entregas = cfLerEntregas();
  dados.site = (document.getElementById('cf_site') || {}).value || '';
  return dados;
}

async function cfEnviar(e) {
  e.preventDefault();
  const visiveis = cfSecoesVisiveis(cfValores());
  for (const s of visiveis) if (!cfValidarPasso(s.id)) return;
  const dados = cfColetar();
  await comBotaoOcupado(e, async () => {
    const { data, error } = await clienteSupabase.rpc('criacao_solicitar', { p_dados: dados });
    if (error) { notificar(`Não foi possível enviar o pedido: ${mensagemErro(error)}`, 'erro'); return; }
    try { localStorage.removeItem(CF_RASCUNHO); } catch (err) { /* sem armazenamento */ }
    cfMostrarSucesso(data || {}, dados);
  });
}

function cfMostrarSucesso(r, dados) {
  document.getElementById('cfEtapas').innerHTML = '';
  const pedido = { codigo: r.codigo, criado_em: new Date().toISOString(), dados, titulo: dados.titulo, tipo_solicitacao: dados.tipo_solicitacao,
    solicitante_nome: dados.solicitante_nome, solicitante_departamento: dados.solicitante_departamento, data_uso: dados.data_uso, data_limite: dados.data_limite || null };
  cfUltimoPedido = pedido;
  document.getElementById('cfForm').innerHTML = `
    <div class="text-center py-4">
      <p class="text-3xl" aria-hidden="true">✅</p>
      <h3 class="text-base font-black text-neutral-900 mt-1">Pedido enviado: ${escaparHtml(r.codigo || '')}</h3>
      <p class="text-xs text-neutral-600 mt-1 max-w-md mx-auto">O pedido foi encaminhado para a triagem do Marketing${r.prazo ? `, com entrega prevista até <strong>${escaparHtml(formatarData(r.prazo))}</strong>` : ''}.
        Se faltar alguma informação, o Marketing entra em contato pelo e-mail <strong>${escaparHtml(dados.solicitante_email || '')}</strong>. Guarde o código para acompanhar.</p>
    </div>
    <div class="mt-2">${cfHtmlEscopo(pedido)}</div>`;
  document.getElementById('cfRodape').innerHTML = `
    <button type="button" onclick="cfImprimir(cfUltimoPedido)" class="px-4 py-2 rounded-lg text-xs font-black border border-neutral-300 text-neutral-800 hover:bg-neutral-100">🖨 Imprimir ou salvar em PDF</button>
    <span class="flex-1"></span>
    <button type="button" onclick="cfAbrir()" class="px-4 py-2 rounded-lg text-xs font-black border border-neutral-300 text-neutral-800 hover:bg-neutral-100">Fazer outro pedido</button>
    <button type="button" onclick="cfFechar()" class="px-4 py-2 rounded-lg text-xs font-black bg-red-600 hover:bg-red-700 text-white">Concluir</button>`;
  document.getElementById('cfForm').scrollTop = 0;
}
let cfUltimoPedido = null;

// ---------- Escopo do pedido (anexo da atividade) ----------
function cfFormatar(c, x) {
  if (x === undefined || x === null || x === '' || (Array.isArray(x) && !x.length)) return '';
  if (c.t === 'check') return x === true ? 'Sim' : '';
  if (c.t === 'data') return formatarData(x);
  if (Array.isArray(x)) return x.map(escaparHtml).join(', ');
  const texto = escaparHtml(String(x));
  if (c.t === 'link') return /^https?:\/\//i.test(String(x)) ? `<a href="${texto}" target="_blank" rel="noopener noreferrer" class="text-red-700 underline break-all">${texto}</a>` : texto;
  return texto.replace(/\n/g, '<br>');
}

function cfHtmlEscopo(p) {
  const d = p.dados || {};
  const entregas = Array.isArray(d.entregas) ? d.entregas : [];
  const secoes = CF_SECOES.map(s => {
    const linhas = s.campos.filter(c => !['nota', 'titulo', 'aviso'].includes(c.t)).map(c => {
      if (c.t === 'entregas') {
        if (!entregas.length) return '';
        return `<div class="sm:col-span-2"><p class="text-[10px] font-bold uppercase text-neutral-500">Peças e versões</p>
          <table class="w-full text-[11px] mt-1 border border-neutral-200 rounded"><thead class="bg-neutral-50 text-neutral-600"><tr>
            <th class="text-left p-1.5">Peça ou versão</th><th class="text-left p-1.5">Canal e local</th><th class="text-left p-1.5">Formato</th><th class="text-left p-1.5">O que muda</th></tr></thead>
          <tbody class="divide-y divide-neutral-100">${entregas.map(e => `<tr><td class="p-1.5 font-semibold">${escaparHtml(e.peca || '')}</td><td class="p-1.5">${escaparHtml(e.canal || '—')}</td>
            <td class="p-1.5">${escaparHtml(e.formato || '—')}</td><td class="p-1.5">${escaparHtml(e.detalhe || '')}</td></tr>`).join('')}</tbody></table></div>`;
      }
      const valor = cfFormatar(c, d[c.n]);
      if (!valor) return '';
      const largo = ['area', 'multi', 'check'].includes(c.t);
      return `<div class="${largo ? 'sm:col-span-2' : ''}"><p class="text-[10px] font-bold uppercase text-neutral-500">${escaparHtml(c.r)}</p><p class="text-xs text-neutral-900 break-words">${valor}</p></div>`;
    }).filter(Boolean);
    if (!linhas.length) return '';
    return `<section class="rounded-lg border border-neutral-200 p-3"><h4 class="text-xs font-black text-red-700 uppercase tracking-wider mb-2">${escaparHtml(s.titulo)}</h4>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">${linhas.join('')}</div></section>`;
  }).filter(Boolean).join('');
  return `<div class="space-y-3" data-escopo="${escaparHtml(p.codigo || '')}">
    <div class="rounded-lg bg-neutral-900 text-white p-3">
      <p class="text-[10px] font-black uppercase tracking-widest text-neutral-400">Escopo do pedido ${escaparHtml(p.codigo || '')}${p.criado_em ? ` · ${escaparHtml(new Date(p.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))}` : ''}</p>
      <p class="text-sm font-black">${escaparHtml(p.titulo || d.titulo || '')}</p>
      <p class="text-[11px] text-neutral-300">${escaparHtml([p.tipo_solicitacao || d.tipo_solicitacao, `${p.solicitante_nome || d.solicitante_nome || ''} (${p.solicitante_departamento || d.solicitante_departamento || ''})`,
        `uso em ${formatarData(p.data_uso || d.data_uso)}`].filter(Boolean).join(' · '))}${(p.data_limite || d.data_limite) ? ` · arquivo aprovado até ${escaparHtml(formatarData(p.data_limite || d.data_limite))}` : ''}</p>
    </div>
    ${secoes}
  </div>`;
}

function cfGarantirModalEscopo() {
  if (document.getElementById('cfEscopoModal')) return;
  document.body.insertAdjacentHTML('beforeend', `
  <div id="cfEscopoModal" class="fixed inset-0 bg-black bg-opacity-70 backdrop-blur-sm hidden z-[58] flex items-start sm:items-center justify-center p-2 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="cfEscopoTitulo">
    <div class="bg-white rounded-xl w-full max-w-3xl shadow-2xl border-t-4 border-red-600 max-h-[97vh] flex flex-col">
      <div class="shrink-0 px-5 pt-4 pb-3 border-b border-neutral-200 flex justify-between items-center gap-3">
        <h2 id="cfEscopoTitulo" class="text-base font-black text-neutral-900">Escopo do pedido</h2>
        <div class="flex items-center gap-2">
          <button type="button" id="cfEscopoImprimir" class="px-3 py-1.5 rounded-lg text-[11px] font-black border border-neutral-300 text-neutral-800 hover:bg-neutral-100">🖨 Imprimir ou PDF</button>
          <button type="button" onclick="cfFecharEscopo()" aria-label="Fechar" class="text-neutral-400 hover:text-black text-xl leading-none px-1">×</button>
        </div>
      </div>
      <div id="cfEscopoCorpo" class="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5"></div>
    </div>
  </div>`);
}

function cfFecharEscopo() {
  const m = document.getElementById('cfEscopoModal');
  if (m) m.classList.add('hidden');
  if (/^#escopo=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
}

async function cfAbrirEscopo(codigo) {
  codigo = String(codigo || '').trim().toUpperCase();
  if (!/^CR-\d{4}-\d{3,}$/.test(codigo)) return;
  if (typeof usuarioLogado === 'undefined' || !usuarioLogado) {
    cfEscopoPendente = codigo;
    notificar(`Entre no sistema para ver o escopo do pedido ${codigo}.`);
    return;
  }
  const { data, error } = await clienteSupabase.from('pedidos_criacao').select('*').eq('codigo', codigo).maybeSingle();
  if (error || !data) {
    notificar(error ? `Não foi possível abrir o escopo: ${mensagemErro(error)}` : `Pedido ${codigo} não encontrado ou sem acesso para o seu usuário.`, 'erro');
    return;
  }
  cfGarantirModalEscopo();
  document.getElementById('cfEscopoTitulo').textContent = `Escopo do pedido ${data.codigo}`;
  document.getElementById('cfEscopoCorpo').innerHTML = cfHtmlEscopo(data);
  document.getElementById('cfEscopoImprimir').onclick = () => cfImprimir(data);
  document.getElementById('cfEscopoModal').classList.remove('hidden');
}

// Versão para impressão (papel branco): abre em uma janela própria e chama a impressão (salvar em PDF)
function cfImprimir(p) {
  if (!p) return;
  const janela = window.open('', '_blank');
  if (!janela) { notificar('O navegador bloqueou a janela de impressão. Libere as janelas deste site e tente de novo.', 'erro'); return; }
  const corpo = cfHtmlEscopo(p);
  janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Escopo do pedido ${escaparHtml(p.codigo || '')}</title>
    <style>
      body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #111; margin: 24px; font-size: 12px; }
      section { border: 1px solid #ddd; border-radius: 8px; padding: 10px 12px; margin-top: 10px; break-inside: avoid; }
      h4 { color: #b91c1c; text-transform: uppercase; letter-spacing: .05em; font-size: 11px; margin: 0 0 6px; }
      .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; } .sm\\:col-span-2 { grid-column: span 2; }
      p { margin: 0; } .uppercase { text-transform: uppercase; } .text-\\[10px\\] { font-size: 10px; color: #666; font-weight: 700; }
      .bg-neutral-900 { background: #111; color: #fff; padding: 10px 12px; border-radius: 8px; } .bg-neutral-900 p { color: #fff; }
      table { width: 100%; border-collapse: collapse; margin-top: 4px; } th, td { border: 1px solid #ddd; padding: 4px 6px; text-align: left; font-size: 11px; }
      a { color: #b91c1c; word-break: break-all; }
    </style></head><body>${corpo}<script>window.onload = () => { window.print(); };<\/script></body></html>`);
  janela.document.close();
}

// ---------- Links e entrada no sistema ----------
// …/#solicitar-criacao abre o formulário; …/#escopo=CR-AAAA-NNNN abre o escopo (depois do login)
function cfVerificarLink() {
  if (location.hash === '#solicitar-criacao') cfAbrir();
  const m = /^#escopo=([A-Za-z0-9-]+)$/.exec(location.hash);
  if (m) cfAbrirEscopo(decodeURIComponent(m[1]));
}
function cfAoEntrar() {
  if (!cfEscopoPendente) return;
  const codigo = cfEscopoPendente;
  cfEscopoPendente = null;
  cfAbrirEscopo(codigo);
}
window.addEventListener('DOMContentLoaded', cfVerificarLink);
window.addEventListener('hashchange', cfVerificarLink);

// O anexo "Escopo do pedido" das atividades abre aqui mesmo, sem nova aba
document.addEventListener('click', ev => {
  const a = ev.target.closest && ev.target.closest('a[href*="#escopo="]');
  if (!a) return;
  const m = /#escopo=([A-Za-z0-9-]+)/.exec(a.getAttribute('href') || '');
  if (!m) return;
  ev.preventDefault();
  cfAbrirEscopo(decodeURIComponent(m[1]));
});

document.addEventListener('keydown', ev => {
  if (ev.key !== 'Escape') return;
  const dialogo = document.getElementById('modalDialogo');
  if (dialogo && !dialogo.classList.contains('hidden')) return;
  const esc = document.getElementById('cfEscopoModal');
  if (esc && !esc.classList.contains('hidden')) { cfFecharEscopo(); return; }
  const m = document.getElementById('cfModal');
  if (m && !m.classList.contains('hidden')) cfFechar();
});
