// ===== ADMIN & CONFIGURAÇÃO =====
// Usuários e acessos · Grupos e permissões · Cadastros · Log de auditoria
// Tudo o que aparece aqui é liberado pelas permissões do grupo; o banco confere as mesmas regras.

let admCadastros = [];            // linhas de cadastro_opcoes (todas as listas)
let admGrupos = [];               // grupos de acesso
let admCatalogo = [];             // app_permissoes
let admPermsPorGrupo = new Map(); // grupo_id → Set(chaves)
let admSubAba = '';
let admCadLista = 'motivo_pausa';
let admBuscaUsuarios = '';
let admFiltroGrupo = 'todos';
let admModalSubmit = null;

const ADM_LISTAS = [
  { lista: 'motivo_pausa', rotulo: 'Motivos de pausa', ajuda: 'Aparecem no menu ao pausar uma atividade.' },
  { lista: 'motivo_sem_atividade', rotulo: 'Motivos para não iniciar outra atividade', ajuda: 'Usados na pausa, quando a pessoa não vai começar outra atividade em seguida.' },
  { lista: 'motivo_transferencia', rotulo: 'Motivos de transferência', ajuda: 'Escolhidos ao transferir atividades para outro responsável.' },
  { lista: 'motivo_devolucao', rotulo: 'Motivos de devolução', ajuda: 'Escolhidos ao devolver uma atividade em aprovação para ajustes.' },
  { lista: 'prioridade', rotulo: 'Prioridades', ajuda: 'A ordem define a urgência (a primeira é a mais urgente). Renomear atualiza as atividades existentes.' },
  { lista: 'cargo', rotulo: 'Cargos', ajuda: 'Usados na solicitação de acesso e no cadastro dos usuários. Renomear atualiza os usuários.' },
  { lista: 'forma_pagamento', rotulo: 'Formas de pagamento', ajuda: 'Usadas nas compras. Renomear atualiza as compras e os gastos já lançados.' },
  { lista: 'tipos_gasto', rotulo: 'Tipos de gasto', ajuda: 'Categorias das compras e dos gastos.' },
  // Formulário de solicitação de Trade Marketing (trade-formulario.js)
  { lista: 'trade_solicitante', secao: 'Trade Marketing', rotulo: 'Solicitantes', ajuda: 'Gerentes e coordenadores regionais que aparecem na lista "Nome do solicitante" do formulário público. Sem nenhum cadastrado, o formulário não pode ser enviado.' },
  { lista: 'trade_regional', rotulo: 'Regionais de vendas', ajuda: 'Regionais do formulário e dos indicadores de campanhas. Sem nenhuma cadastrada, o formulário não pode ser enviado.' },
  { lista: 'trade_tipo_acao', rotulo: 'Tipos de ação', ajuda: 'Categorias de ação. A antecedência mínima (dias úteis) define o aviso de prazo; o modelo define os campos de detalhamento e as atividades sugeridas no planejamento.' },
  { lista: 'trade_perfil_cliente', rotulo: 'Perfis de cliente', ajuda: 'Perfil do cliente no formulário.' },
  { lista: 'trade_objetivo', rotulo: 'Objetivos', ajuda: 'Objetivos da ação. Objetivos de faturamento, mix ou capacitação abrem os campos de resultado esperado correspondentes.' },
  { lista: 'trade_publico', rotulo: 'Públicos-alvo', ajuda: 'Públicos que a ação pretende atingir.' },
  { lista: 'trade_marca', rotulo: 'Marcas e categorias', ajuda: 'Marcas e categorias do formulário e do indicador de investimento por marca. Sem nenhuma cadastrada, o formulário mostra um campo de texto livre.' },
  { lista: 'trade_contrapartida', rotulo: 'Contrapartidas', ajuda: 'Contrapartidas que o cliente pode oferecer.' },
  // Formulário de pedidos de arte e vídeo (criacao-formulario.js)
  { lista: 'criacao_tipo_solicitacao', secao: 'Pedidos de criação', rotulo: 'Tipos de solicitação', ajuda: 'Arte, vídeo ou arte e vídeo. A regra define quais blocos de perguntas o formulário mostra; o destino da atividade de cada tipo fica em Admin → Pedidos de criação.',
    cfg: { chave: 'blocos', tipo: 'select', rotulo: 'Perguntas', padrao: 'design', opcoes: { design: 'Bloco de Design', video: 'Bloco de Vídeo', ambos: 'Design e Vídeo' } } },
  { lista: 'criacao_tipo_trabalho', rotulo: 'Tipos de trabalho', ajuda: 'Criação do zero, adaptação ou atualização. Marque os que pedem o link do material original e o que muda nele.',
    cfg: { chave: 'exige_original', tipo: 'bool', rotulo: 'Pede o link do original', padrao: false } },
  { lista: 'criacao_departamento', rotulo: 'Departamentos', ajuda: 'Área de quem acompanha o pedido. Sem nenhum cadastrado, o formulário não pode ser enviado.' },
  { lista: 'criacao_marca', rotulo: 'Marcas e assinaturas', ajuda: 'Marca ou assinatura do material. Um item com "mais de uma" no nome abre o campo para indicar as marcas e o destaque.' },
  { lista: 'criacao_acao_esperada', rotulo: 'Ações esperadas do público', ajuda: 'O que o público precisa fazer. Itens com "apenas" no nome (ex.: Apenas ficar informado) não pedem link nem contato de destino.' },
  { lista: 'criacao_canal', rotulo: 'Canais e locais de uso', ajuda: 'Onde cada peça será usada, na lista de entregas.' },
  { lista: 'criacao_formato', rotulo: 'Formatos e proporções', ajuda: 'Formato de cada peça na lista de entregas. Mantenha a opção "Preciso de orientação do Marketing".' },
  { lista: 'criacao_estado_texto', rotulo: 'Estados do texto', ajuda: 'Estado do texto da peça. Marque os que pedem o texto final colado ou anexado; os demais pedem os pontos e quem valida.',
    cfg: { chave: 'texto_final', tipo: 'bool', rotulo: 'Pede o texto final', padrao: false } },
  { lista: 'criacao_escopo_video', rotulo: 'Etapas de produção de vídeo', ajuda: 'Escopo do vídeo (marcação múltipla). Itens com "grava" no nome abrem participantes e gravação; com "edi" ou "adapta", os materiais para edição.' },
  { lista: 'criacao_tom_video', rotulo: 'Tons de vídeo', ajuda: 'Como o vídeo deve soar.' },
  { lista: 'criacao_uso_peca', rotulo: 'Uso digital ou impresso', ajuda: 'Uso das artes. Itens com "impress" no nome pedem as especificações da gráfica; com "digital", formato e dimensões.' }
];

// Modelos de detalhamento do tipo de ação (mesmos nomes de trade-formulario.js)
const ADM_MODELOS_TRADE = {
  treinamento: 'Treinamento', brindes: 'Brindes', uniformes: 'Uniformes', incentivo: 'Incentivo e premiação',
  pdv: 'PDV e comunicação visual', evento: 'Eventos e ativações', outros: 'Outros'
};

const ADM_CORES = {
  cinza: { rotulo: 'Cinza', classe: 'bg-neutral-200 text-neutral-700' },
  ambar: { rotulo: 'Âmbar', classe: 'bg-amber-100 text-amber-800' },
  laranja: { rotulo: 'Laranja', classe: 'bg-orange-200 text-orange-900' },
  vermelho: { rotulo: 'Vermelho', classe: 'bg-red-600 text-white' },
  verde: { rotulo: 'Verde', classe: 'bg-emerald-100 text-emerald-800' },
  azul: { rotulo: 'Azul', classe: 'bg-sky-100 text-sky-800' },
  roxo: { rotulo: 'Roxo', classe: 'bg-violet-100 text-violet-800' },
  preto: { rotulo: 'Preto', classe: 'bg-neutral-900 text-white' }
};

const ADM_ACOES = [
  { acao: 'ver', rotulo: 'Visualizar' },
  { acao: 'inserir', rotulo: 'Inserir' },
  { acao: 'alterar', rotulo: 'Alterar' },
  { acao: 'excluir', rotulo: 'Excluir' }
];

const ADM_CONTRATOS = ['CLT', 'PJ', 'Freelancer', 'Estagiário', 'Menor Aprendiz'];

// ---------- Cadastros: carga e consulta (usado por toda a aplicação) ----------
async function admCarregarCadastros() {
  const consultas = [clienteSupabase.from('cadastro_opcoes').select('*').order('lista').order('ordem').order('nome')];
  const verGrupos = podeAlgum('grupos.ver', 'usuarios.ver');
  consultas.push(verGrupos ? clienteSupabase.from('grupos').select('*').order('nome') : Promise.resolve({ data: [] }));
  const verPerms = pode('grupos.ver');
  consultas.push(verPerms ? clienteSupabase.from('app_permissoes').select('*').order('ordem') : Promise.resolve({ data: [] }));
  consultas.push(verPerms ? clienteSupabase.from('grupo_permissoes').select('grupo_id,chave') : Promise.resolve({ data: [] }));
  const [cad, grp, cat, gp] = await Promise.all(consultas);
  if (!cad.error) admCadastros = cad.data || [];
  admGrupos = grp.error ? [] : (grp.data || []);
  admCatalogo = cat.error ? [] : (cat.data || []);
  admPermsPorGrupo = new Map();
  (gp.error ? [] : (gp.data || [])).forEach(r => {
    if (!admPermsPorGrupo.has(r.grupo_id)) admPermsPorGrupo.set(r.grupo_id, new Set());
    admPermsPorGrupo.get(r.grupo_id).add(r.chave);
  });

  // Prioridades ativas, na ordem do cadastro, com a cor escolhida
  const prios = cadItens('prioridade', true);
  if (prios.length) {
    CORES_PRIORIDADE = {};
    prios.forEach(p => { CORES_PRIORIDADE[p.nome] = (ADM_CORES[p.cor] || ADM_CORES.cinza).classe; });
  }
}

// Itens de uma lista do cadastro, na ordem definida
function cadItens(lista, somenteAtivos = false) {
  return admCadastros.filter(c => c.lista === lista && (!somenteAtivos || c.ativo))
    .sort((a, b) => (a.ordem - b.ordem) || a.nome.localeCompare(b.nome, 'pt-BR'));
}
// Nomes ativos de uma lista (menus de motivo, cargos, formas de pagamento...)
function cadNomes(lista) {
  return cadItens(lista, true).map(c => c.nome);
}
// Peso da prioridade para ordenar (0 = mais urgente); desconhecida vai para o fim
function cadPesoPrioridade(nome) {
  const i = Object.keys(CORES_PRIORIDADE).indexOf(nome);
  return i < 0 ? 99 : i;
}

// ---------- Estrutura da aba ----------
function admSubAbasPermitidas() {
  const cad = ADM_LISTAS.some(l => pode(`cad_${l.lista}.ver`));
  return [
    { id: 'usuarios', rotulo: '👤 Usuários e acessos', ok: pode('usuarios.ver') },
    { id: 'grupos', rotulo: '🛡 Grupos e permissões', ok: pode('grupos.ver') },
    { id: 'cadastros', rotulo: '🗂 Cadastros', ok: cad },
    { id: 'slas', rotulo: '⏱ SLAs de campanhas', ok: pode('slas_campanha.ver') },
    { id: 'criacao', rotulo: '🎨 Pedidos de criação', ok: podeAlgum('pedidos_criacao.ver', 'criacao_destinos.ver', 'criacao_destinos.alterar') },
    { id: 'auditoria', rotulo: '📜 Log de auditoria', ok: pode('auditoria.ver') }
  ].filter(s => s.ok);
}

function admIrPara(sub) {
  admSubAba = sub;
  navegarGestor('admin');
}

function admAbrir() {
  const subs = admSubAbasPermitidas();
  if (!subs.some(s => s.id === admSubAba)) admSubAba = subs.length ? subs[0].id : '';
  const sec = document.getElementById('gestor-secao-admin');
  sec.innerHTML = `
    <div class="glass-card p-5 rounded-xl border border-neutral-200">
      <div class="flex flex-wrap justify-between items-end gap-3">
        <div>
          <h2 class="text-lg font-black text-neutral-900">Admin & Configuração</h2>
          <p class="text-xs text-neutral-500">Usuários, grupos de acesso com permissões, cadastros da ferramenta e o registro de tudo o que foi feito.</p>
        </div>
        <span class="text-[11px] text-neutral-500">Seu grupo: <strong class="text-neutral-900">${escaparHtml(grupoLogado)}</strong></span>
      </div>
      <div class="mt-4 flex flex-wrap gap-2 text-xs font-bold" role="tablist">
        ${subs.map(s => `<button type="button" role="tab" aria-selected="${s.id === admSubAba}" onclick="admTrocarSub('${s.id}')"
          class="px-3 py-1.5 rounded border ${s.id === admSubAba ? 'bg-neutral-900 text-white border-neutral-900' : 'border-neutral-300 text-neutral-700 hover:bg-neutral-100'}">${s.rotulo}${s.id === 'usuarios' && admQtdPendentes() ? ` <span class="ml-1 px-1.5 rounded-full bg-amber-400 text-black text-[10px]">${admQtdPendentes()}</span>` : ''}</button>`).join('')}
      </div>
    </div>
    <div id="adm-conteudo"></div>`;
  admRenderizar();
}

function admTrocarSub(id) {
  admSubAba = id;
  if (id === 'slas') admSla.carregado = false; // relê ao entrar
  if (id === 'criacao') admCri.carregado = false;
  admAbrir();
}

function admQtdPendentes() {
  return podeAlgum('usuarios.inserir', 'usuarios.excluir') ? solicitacoesPendentes().length : 0;
}

function admRenderizar() {
  const alvo = document.getElementById('adm-conteudo');
  if (!alvo) return;
  if (admSubAba === 'usuarios') admRenderUsuarios(alvo);
  else if (admSubAba === 'grupos') admRenderGrupos(alvo);
  else if (admSubAba === 'cadastros') admRenderCadastros(alvo);
  else if (admSubAba === 'auditoria') admRenderAuditoria(alvo);
  else if (admSubAba === 'slas') admRenderSlas(alvo);
  else if (admSubAba === 'criacao') admRenderCriacao(alvo);
  else alvo.innerHTML = '<p class="text-xs text-neutral-500">Seu grupo não tem acesso a nenhuma área de administração.</p>';
}

// Chamado após recarregar os dados (só redesenha se a aba estiver aberta)
function admAoAtualizarDados() {
  const sec = document.getElementById('gestor-secao-admin');
  if (!sec || sec.classList.contains('hidden')) return;
  if (admSubAba === 'auditoria') return; // o log tem filtros próprios: não recarrega sozinho
  // Não atrapalha quem está digitando na busca
  const foco = document.activeElement;
  if (foco && sec.contains(foco) && /INPUT|SELECT|TEXTAREA/.test(foco.tagName)) return;
  admAbrir();
}

// ---------- Modal genérico ----------
function admGarantirModal() {
  if (document.getElementById('admModal')) return;
  document.body.insertAdjacentHTML('beforeend', `
  <div id="admModal" class="fixed inset-0 bg-black bg-opacity-70 backdrop-blur-sm hidden z-[56] flex items-center justify-center p-4">
    <div id="admModalCaixa" class="bg-white rounded-xl w-full p-6 shadow-2xl border-t-4 border-red-600 max-h-[92vh] overflow-y-auto custom-scrollbar">
      <h3 id="admModalTitulo" class="text-base font-black text-neutral-900 mb-3"></h3>
      <form id="admModalForm" onsubmit="admEnviarModal(event)" class="text-xs space-y-3"></form>
    </div>
  </div>`);
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && !document.getElementById('admModal').classList.contains('hidden')
        && document.getElementById('modalDialogo').classList.contains('hidden')) admFecharModal();
  });
}

function admAbrirModal(titulo, corpoHtml, aoEnviar, { largura = 'max-w-lg', rotuloSalvar = 'Salvar', somenteLeitura = false } = {}) {
  admGarantirModal();
  document.getElementById('admModalCaixa').className = `bg-white rounded-xl w-full ${largura} p-6 shadow-2xl border-t-4 border-red-600 max-h-[92vh] overflow-y-auto custom-scrollbar`;
  document.getElementById('admModalTitulo').textContent = titulo;
  document.getElementById('admModalForm').innerHTML = corpoHtml + `
    <div class="flex justify-end gap-2 pt-3 border-t">
      <button type="button" onclick="admFecharModal()" class="px-3 py-1.5 border rounded font-bold">${somenteLeitura ? 'Fechar' : 'Cancelar'}</button>
      ${somenteLeitura ? '' : `<button type="submit" class="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded font-black">${rotuloSalvar}</button>`}
    </div>`;
  admModalSubmit = aoEnviar;
  document.getElementById('admModal').classList.remove('hidden');
  const primeiro = document.querySelector('#admModalForm input:not([type=checkbox]):not([disabled]), #admModalForm select:not([disabled]), #admModalForm textarea');
  if (primeiro) primeiro.focus();
}

function admFecharModal() {
  const m = document.getElementById('admModal');
  if (m) m.classList.add('hidden');
  admModalSubmit = null;
}

async function admEnviarModal(e) {
  e.preventDefault();
  if (!admModalSubmit) return;
  await comBotaoOcupado(e, async () => {
    const ok = await admModalSubmit(new FormData(e.target), e.target);
    if (ok !== false) admFecharModal();
  });
}

const admCampo = 'w-full border border-neutral-300 rounded p-2 outline-none focus:ring-2 focus:ring-red-600';
const admRotulo = (para, texto) => `<label for="${para}" class="block font-bold uppercase text-neutral-700 mb-1">${texto}</label>`;
const admBtn = (rotulo, acao, estilo = 'border border-neutral-300 text-neutral-800 hover:bg-neutral-100') =>
  `<button type="button" onclick="${acao}" class="px-2 py-1 rounded text-[11px] font-bold whitespace-nowrap ${estilo}">${rotulo}</button>`;

// ---------- 1. Usuários e acessos ----------
function admRenderUsuarios(alvo) {
  const pendentes = pode('usuarios.ver') ? solicitacoesPendentes() : [];
  const busca = admBuscaUsuarios.trim().toLocaleLowerCase('pt-BR');
  const lista = usuarios.filter(u => !u.solicitacao_pendente)
    .filter(u => admFiltroGrupo === 'todos' || (admFiltroGrupo === 'sem' ? !u.grupoId : u.grupoId === admFiltroGrupo))
    .filter(u => !busca || [u.nome, u.email, u.cargo, u.grupoNome].some(x => String(x || '').toLocaleLowerCase('pt-BR').includes(busca)))
    .sort((a, b) => (a.status === 'ativo' ? 0 : 1) - (b.status === 'ativo' ? 0 : 1) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const grupos = [...new Map(usuarios.filter(u => u.grupoId).map(u => [u.grupoId, u.grupoNome])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));

  const htmlPendentes = pendentes.length === 0 ? '' : `
    <div class="glass-card p-5 rounded-xl border border-amber-300">
      <h3 class="text-sm font-black text-neutral-900 border-b border-neutral-200 pb-2 mb-2">Solicitações de acesso (${pendentes.length})</h3>
      <div class="divide-y divide-neutral-200">
        ${pendentes.map(u => `
          <div class="py-3 flex flex-wrap justify-between items-center gap-3 text-xs">
            <div class="min-w-0">
              <p class="font-black text-sm text-neutral-900 break-words">${escaparHtml(u.nome)}</p>
              <p class="text-neutral-600 break-all">${escaparHtml(u.email)}</p>
              <p class="text-neutral-500">${escaparHtml(u.cargo)} · ${escaparHtml(u.modelo_contratacao)}${u.solicitado_em ? ` · solicitado em ${fmtDataHora(u.solicitado_em)}` : ''}</p>
            </div>
            <div class="flex gap-2">
              ${pode('usuarios.excluir') ? `<button type="button" onclick="recusarSolicitacaoAcesso('${u.id}')" class="px-3 py-1.5 border border-red-300 text-red-700 hover:bg-red-50 rounded font-bold">Recusar</button>` : ''}
              ${pode('usuarios.inserir') ? `<button type="button" onclick="aprovarSolicitacaoAcesso('${u.id}')" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold">Aprovar</button>` : ''}
            </div>
          </div>`).join('')}
      </div>
    </div>`;

  const linhas = lista.map(u => {
    const abertas = tarefas.filter(t => t.colaboradorId === u.id && t.status !== 'Concluído').length;
    const eu = u.id === usuarioLogado.id;
    const protegido = u.administrador && !ehAdministrador; // só administradores mexem em administradores
    const acoes = [
      pode('usuarios.alterar') && !protegido ? admBtn('✎ Editar', `admEditarUsuario('${u.id}')`) : '',
      pode('usuarios.alterar') && !protegido && u.auth_uid ? admBtn('🔑 Senha', `abrirResetSenha('${u.id}')`) : '',
      pode('atividades.transferir') && abertas > 0 ? admBtn(`⇄ Transferir (${abertas})`, `transferirAtividadesUsuario('${u.id}')`) : '',
      pode('usuarios.alterar') && !protegido && !eu
        ? admBtn(u.status === 'ativo' ? 'Bloquear' : 'Desbloquear', `alternarBloqueioUsuario('${u.id}')`,
          u.status === 'ativo' ? 'border border-amber-400 text-amber-700 hover:bg-amber-50' : 'border border-emerald-400 text-emerald-700 hover:bg-emerald-50')
        : ''
    ].filter(Boolean).join(' ');
    return `
      <tr class="hover:bg-neutral-50 border-b border-neutral-100">
        <td class="p-3 font-bold text-neutral-900">${escaparHtml(u.nome)}${eu ? ' <span class="text-[10px] text-neutral-400">(você)</span>' : ''}</td>
        <td class="p-3 text-neutral-600 break-all">${escaparHtml(u.email || '—')}</td>
        <td class="p-3 text-neutral-700">${escaparHtml(u.cargo || '—')}</td>
        <td class="p-3"><span class="px-2 py-0.5 rounded text-[10px] font-bold bg-neutral-200">${escaparHtml(u.modelo_contratacao || '—')}</span></td>
        <td class="p-3"><span class="px-2 py-0.5 rounded text-[10px] font-black ${u.administrador ? 'bg-red-100 text-red-800' : 'bg-neutral-100 text-neutral-800'}">${escaparHtml(u.grupoNome || 'Sem grupo')}</span></td>
        <td class="p-3"><span class="px-2 py-0.5 rounded text-[10px] font-black ${u.status === 'ativo' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}">${escaparHtml(String(u.status || '').toUpperCase())}</span>${u.trocar_senha ? ' <span class="px-2 py-0.5 rounded text-[10px] font-black bg-amber-100 text-amber-800 whitespace-nowrap">TROCA DE SENHA PENDENTE</span>' : ''}</td>
        <td class="p-3 text-center font-bold ${abertas && u.status !== 'ativo' ? 'text-red-700' : 'text-neutral-800'}">${abertas || '<span class="text-neutral-300">0</span>'}</td>
        <td class="p-3 text-right whitespace-nowrap">${acoes || '<span class="text-neutral-400 text-[10px]">-</span>'}</td>
      </tr>`;
  }).join('');

  alvo.innerHTML = `
    <div class="space-y-4">
      ${htmlPendentes}
      <div class="glass-card p-5 rounded-xl border border-neutral-200">
        <div class="flex flex-wrap justify-between items-end gap-3 mb-3">
          <div>
            <h3 class="text-sm font-black text-neutral-900">Usuários (${lista.length})</h3>
            <p class="text-[11px] text-neutral-500">As permissões vêm do grupo de cada pessoa. Para mudar o que alguém pode fazer, troque o grupo ou ajuste as permissões do grupo.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <input type="search" value="${escaparHtml(admBuscaUsuarios)}" oninput="admBuscaUsuarios=this.value; admRenderUsuariosMantendoFoco()" id="admBuscaUsuarios" placeholder="Buscar nome, e-mail, cargo..." class="border border-neutral-300 rounded p-2 text-xs w-56">
            <select onchange="admFiltroGrupo=this.value; admRenderizar()" aria-label="Filtrar por grupo" class="border border-neutral-300 rounded p-2 text-xs">
              <option value="todos">Todos os grupos</option>
              ${grupos.map(([id, nome]) => `<option value="${id}" ${admFiltroGrupo === id ? 'selected' : ''}>${escaparHtml(nome)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="overflow-x-auto custom-scrollbar">
          <table class="w-full text-left text-xs">
            <thead class="text-[10px] uppercase text-neutral-500 border-b border-neutral-200">
              <tr><th class="p-3">Nome</th><th class="p-3">E-mail</th><th class="p-3">Cargo</th><th class="p-3">Contrato</th><th class="p-3">Grupo</th><th class="p-3">Status</th><th class="p-3 text-center">Abertas</th><th class="p-3 text-right">Ações</th></tr>
            </thead>
            <tbody>${linhas || '<tr><td colspan="8" class="p-4 text-center text-neutral-400">Nenhum usuário encontrado.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    </div>`;
}

function admRenderUsuariosMantendoFoco() {
  const campo = document.getElementById('admBuscaUsuarios');
  const pos = campo ? campo.selectionStart : null;
  admRenderizar();
  const novo = document.getElementById('admBuscaUsuarios');
  if (novo) { novo.focus(); if (pos !== null) novo.setSelectionRange(pos, pos); }
}

function admEditarUsuario(id) {
  if (!exigirPermissao('usuarios.alterar')) return;
  const u = usuarios.find(x => x.id === id);
  if (!u) return;
  const cargos = cadNomes('cargo');
  if (u.cargo && !cargos.includes(u.cargo)) cargos.unshift(u.cargo);
  const grupos = admGrupos.filter(g => !g.administrador || ehAdministrador || g.id === u.grupoId);
  const contratos = ADM_CONTRATOS.includes(u.modelo_contratacao) || !u.modelo_contratacao ? ADM_CONTRATOS : [u.modelo_contratacao, ...ADM_CONTRATOS];
  admAbrirModal(`Editar ${u.nome}`, `
    <p class="text-neutral-500 break-all">${escaparHtml(u.email || '')}</p>
    <div>${admRotulo('admUsrNome', 'Nome *')}<input id="admUsrNome" name="nome" required maxlength="120" value="${escaparHtml(u.nome)}" class="${admCampo}"></div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>${admRotulo('admUsrCargo', 'Cargo *')}<select id="admUsrCargo" name="cargo" required class="${admCampo}">
        ${cargos.map(c => `<option ${c === u.cargo ? 'selected' : ''}>${escaparHtml(c)}</option>`).join('')}</select></div>
      <div>${admRotulo('admUsrContrato', 'Contrato *')}<select id="admUsrContrato" name="modelo" required class="${admCampo}">
        ${contratos.map(c => `<option ${c === u.modelo_contratacao ? 'selected' : ''}>${escaparHtml(c)}</option>`).join('')}</select></div>
    </div>
    <div>${admRotulo('admUsrGrupo', 'Grupo de acesso *')}<select id="admUsrGrupo" name="grupo" required class="${admCampo}">
      ${grupos.map(g => `<option value="${g.id}" ${g.id === u.grupoId ? 'selected' : ''}>${escaparHtml(g.nome)}${g.administrador ? ' (acesso total)' : ''}</option>`).join('')}</select>
      <p class="mt-1 text-[11px] text-neutral-500">A troca de grupo vale no próximo carregamento da plataforma da pessoa.</p></div>`,
    async (fd) => {
      const { error } = await clienteSupabase.rpc('alterar_usuario', {
        p_usuario_id: u.id, p_nome: fd.get('nome'), p_cargo: fd.get('cargo'), p_modelo: fd.get('modelo'), p_grupo_id: fd.get('grupo')
      });
      if (error) { notificar(`Não foi possível salvar: ${mensagemErro(error)}`, 'erro'); return false; }
      notificar(`Cadastro de ${fd.get('nome')} atualizado.`);
      await recarregarDados();
      if (u.id === usuarioLogado.id) await verificarSessao(); // a própria troca de grupo muda o que a pessoa vê
    });
}

// ---------- 2. Grupos e permissões ----------
function admRenderGrupos(alvo) {
  const membros = id => usuarios.filter(u => u.grupoId === id && !u.solicitacao_pendente);
  const cards = [...admGrupos].sort((a, b) => (b.administrador - a.administrador) || a.nome.localeCompare(b.nome, 'pt-BR')).map(g => {
    const m = membros(g.id);
    const perms = g.administrador ? admCatalogo.length : (admPermsPorGrupo.get(g.id) || new Set()).size;
    const podeEditar = pode('grupos.alterar') && (!g.administrador || ehAdministrador);
    return `
      <div class="border ${g.administrador ? 'border-red-300 bg-red-50/40' : 'border-neutral-200 bg-white'} rounded-xl p-4 flex flex-col gap-2">
        <div class="flex justify-between items-start gap-2">
          <h4 class="font-black text-sm text-neutral-900">${escaparHtml(g.nome)}</h4>
          ${g.administrador ? '<span class="px-2 py-0.5 rounded text-[10px] font-black bg-red-600 text-white">ACESSO TOTAL</span>' : `<span class="text-[10px] font-bold text-neutral-500">${perms} permiss${perms === 1 ? 'ão' : 'ões'}</span>`}
        </div>
        <p class="text-[11px] text-neutral-600 min-h-[2rem]">${escaparHtml(g.descricao || 'Sem descrição.')}</p>
        <p class="text-[11px] text-neutral-500"><strong class="text-neutral-800">${m.length}</strong> usuário(s)${m.length ? ': ' + m.slice(0, 4).map(u => escaparHtml(u.nome)).join(', ') + (m.length > 4 ? '…' : '') : ''}</p>
        <div class="flex flex-wrap gap-2 mt-auto pt-2 border-t border-neutral-100">
          ${admBtn(podeEditar ? '✎ Editar permissões' : '👁 Ver permissões', `admEditarGrupo('${g.id}')`)}
          ${pode('grupos.inserir') && !g.administrador ? admBtn('⧉ Duplicar', `admEditarGrupo(null, '${g.id}')`) : ''}
          ${pode('grupos.excluir') && !g.administrador ? admBtn('Excluir', `admExcluirGrupo('${g.id}')`, 'border border-red-300 text-red-700 hover:bg-red-50 ml-auto') : ''}
        </div>
      </div>`;
  }).join('');
  alvo.innerHTML = `
    <div class="glass-card p-5 rounded-xl border border-neutral-200 space-y-4">
      <div class="flex flex-wrap justify-between items-end gap-3">
        <div>
          <h3 class="text-sm font-black text-neutral-900">Grupos de acesso</h3>
          <p class="text-[11px] text-neutral-500">Cada usuário pertence a um grupo. Defina, por grupo, o que pode ser visualizado, inserido, alterado ou excluído em cada parte da ferramenta, além das ações especiais (transferir, aprovar...).</p>
        </div>
        ${pode('grupos.inserir') ? `<button type="button" onclick="admEditarGrupo(null)" class="px-4 py-2 bg-black text-white rounded text-xs font-bold">+ Novo grupo</button>` : ''}
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">${cards || '<p class="text-xs text-neutral-400">Nenhum grupo.</p>'}</div>
    </div>`;
}

// Monta a matriz de permissões: módulo → recurso → ações
function admMatrizHtml(selecionadas, { bloqueado, administrador }) {
  if (administrador) {
    return `<div class="p-4 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
      <strong>Acesso total.</strong> O grupo Administradores tem todas as permissões, inclusive as que forem criadas no futuro. Ele não pode ser excluído e precisa ter ao menos um usuário ativo.</div>`;
  }
  const modulos = [];
  admCatalogo.forEach(p => {
    let m = modulos.find(x => x.nome === p.modulo);
    if (!m) { m = { nome: p.modulo, recursos: [] }; modulos.push(m); }
    let r = m.recursos.find(x => x.recurso === p.recurso);
    if (!r) { r = { recurso: p.recurso, rotulo: p.rotulo_recurso, itens: [] }; m.recursos.push(r); }
    r.itens.push(p);
  });
  // Quem não é administrador só concede o que também tem (pode remover qualquer uma)
  const travada = chave => bloqueado || (!ehAdministrador && !pode(chave) && !selecionadas.has(chave));
  const caixa = p => `<input type="checkbox" name="perm" value="${p.chave}" ${selecionadas.has(p.chave) ? 'checked' : ''} ${travada(p.chave) ? 'disabled' : ''}
      onchange="admAoMarcarPermissao(this)" data-recurso="${p.recurso}" data-acao="${p.acao}" title="${escaparHtml(p.descricao)}" aria-label="${escaparHtml(p.descricao)}" class="w-4 h-4 accent-red-600">`;

  return modulos.map(m => {
    const comuns = m.recursos.filter(r => r.itens.some(i => i.acao !== 'especial'));
    const especiais = m.recursos.flatMap(r => r.itens.filter(i => i.acao === 'especial'));
    return `
      <fieldset class="border border-neutral-200 rounded-lg p-3">
        <legend class="px-1 text-[11px] font-black uppercase text-neutral-700">${escaparHtml(m.nome)}
          ${bloqueado ? '' : `<button type="button" onclick="admMarcarModulo(this, true)" class="ml-2 text-[10px] font-bold text-red-700 hover:underline normal-case">marcar tudo</button>
          <button type="button" onclick="admMarcarModulo(this, false)" class="ml-1 text-[10px] font-bold text-neutral-500 hover:underline normal-case">limpar</button>`}</legend>
        ${comuns.length ? `
        <div class="overflow-x-auto">
          <table class="w-full text-[11px]">
            <thead><tr class="text-[10px] uppercase text-neutral-500"><th class="text-left py-1 pr-2">Item</th>${ADM_ACOES.map(a => `<th class="py-1 px-2 text-center w-20">${a.rotulo}</th>`).join('')}</tr></thead>
            <tbody class="divide-y divide-neutral-100">
              ${comuns.map(r => `
                <tr>
                  <td class="py-1.5 pr-2 font-semibold text-neutral-800">${escaparHtml(r.rotulo)}</td>
                  ${ADM_ACOES.map(a => { const p = r.itens.find(i => i.acao === a.acao); return `<td class="py-1.5 px-2 text-center">${p ? caixa(p) : '<span class="text-neutral-300">—</span>'}</td>`; }).join('')}
                </tr>`).join('')}
            </tbody>
          </table>
        </div>` : ''}
        ${especiais.length ? `
        <div class="mt-2 space-y-1.5">
          <p class="text-[10px] uppercase font-bold text-neutral-500">Ações especiais</p>
          ${especiais.map(p => `<label class="flex items-start gap-2 text-[11px] text-neutral-800">${caixa(p)}<span>${escaparHtml(p.descricao)}</span></label>`).join('')}
        </div>` : ''}
      </fieldset>`;
  }).join('');
}

// Inserir/alterar/excluir pressupõe visualizar: marca "ver" junto; desmarcar "ver" limpa o resto
function admAoMarcarPermissao(caixa) {
  const form = caixa.form;
  const recurso = caixa.dataset.recurso;
  const doRecurso = acao => form.querySelector(`input[name=perm][data-recurso="${recurso}"][data-acao="${acao}"]`);
  if (caixa.checked && ['inserir', 'alterar', 'excluir'].includes(caixa.dataset.acao)) {
    const ver = doRecurso('ver');
    if (ver && !ver.disabled) ver.checked = true;
  }
  if (!caixa.checked && caixa.dataset.acao === 'ver') {
    ['inserir', 'alterar', 'excluir'].forEach(a => { const c = doRecurso(a); if (c && !c.disabled) c.checked = false; });
  }
}

function admMarcarModulo(botao, marcar) {
  botao.closest('fieldset').querySelectorAll('input[name=perm]:not([disabled])').forEach(c => { c.checked = marcar; });
}

function admEditarGrupo(id, copiarDe = null) {
  const g = id ? admGrupos.find(x => x.id === id) : null;
  if (id && !g) return;
  if (!id && !exigirPermissao('grupos.inserir')) return;
  const origem = copiarDe ? admGrupos.find(x => x.id === copiarDe) : null;
  const editavel = g ? pode('grupos.alterar') && (!g.administrador || ehAdministrador) : true;
  const selecionadas = new Set(admPermsPorGrupo.get((g || origem || {}).id) || []);
  const nome = g ? g.nome : (origem ? `${origem.nome} (cópia)` : '');
  const descricao = g ? (g.descricao || '') : (origem ? (origem.descricao || '') : '');
  const ro = editavel ? '' : 'disabled';

  admAbrirModal(g ? (editavel ? `Editar grupo: ${g.nome}` : `Permissões do grupo ${g.nome}`) : 'Novo grupo', `
    <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
      <div>${admRotulo('admGrpNome', 'Nome do grupo *')}<input id="admGrpNome" name="nome" required maxlength="80" value="${escaparHtml(nome)}" ${ro} class="${admCampo}"></div>
      <div class="md:col-span-2">${admRotulo('admGrpDesc', 'Descrição')}<input id="admGrpDesc" name="descricao" maxlength="500" value="${escaparHtml(descricao)}" ${ro} placeholder="Para quem é este grupo" class="${admCampo}"></div>
    </div>
    ${!ehAdministrador && editavel ? '<p class="text-[11px] text-amber-700">Você só pode conceder permissões que o seu próprio grupo tem (as demais aparecem desabilitadas).</p>' : ''}
    <div class="space-y-3">${admMatrizHtml(selecionadas, { bloqueado: !editavel, administrador: g && g.administrador })}</div>
    <p class="text-[11px] text-neutral-500">Toda alteração de grupo e de permissão fica registrada no log de auditoria. As mudanças valem no próximo carregamento da plataforma de cada usuário.</p>`,
    async (fd) => {
      const perms = fd.getAll('perm');
      // Caixas desabilitadas e marcadas (permissões que a pessoa não pode mexer) não vêm no formulário: preserva
      document.querySelectorAll('#admModalForm input[name=perm][disabled]:checked').forEach(c => perms.push(c.value));
      const { error } = await clienteSupabase.rpc('salvar_grupo', {
        p_grupo_id: g ? g.id : null, p_nome: fd.get('nome'), p_descricao: fd.get('descricao') || null, p_permissoes: [...new Set(perms)]
      });
      if (error) {
        notificar(error.code === '23505' ? 'Já existe um grupo com esse nome.' : `Não foi possível salvar o grupo: ${mensagemErro(error)}`, 'erro');
        return false;
      }
      notificar(g ? `Grupo "${fd.get('nome')}" atualizado.` : `Grupo "${fd.get('nome')}" criado.`);
      await recarregarDados();
      if (g && g.id === usuarioLogado.grupoId) await verificarSessao(); // o próprio grupo mudou: reaplica as permissões
    },
    { largura: 'max-w-4xl', rotuloSalvar: g ? 'Salvar grupo' : 'Criar grupo', somenteLeitura: !editavel });
}

async function admExcluirGrupo(id) {
  if (!exigirPermissao('grupos.excluir')) return;
  const g = admGrupos.find(x => x.id === id);
  if (!g) return;
  const qtd = usuarios.filter(u => u.grupoId === id).length;
  if (qtd > 0) {
    await abrirDialogo({ titulo: 'Não é possível excluir', mensagem: `O grupo "${g.nome}" tem ${qtd} usuário(s). Mude-os de grupo antes de excluir.`, botoes: [{ rotulo: 'Entendi', valor: null }] });
    return;
  }
  const r = await abrirDialogo({
    titulo: 'Excluir grupo?',
    mensagem: `"${g.nome}" e suas permissões serão excluídos. Esta ação fica registrada no log de auditoria.`,
    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Excluir', valor: 'ok', estilo: 'vermelho' }]
  });
  if (r.valor !== 'ok') return;
  const { error } = await clienteSupabase.rpc('excluir_grupo', { p_grupo_id: id });
  if (error) { notificar(`Não foi possível excluir: ${mensagemErro(error)}`, 'erro'); return; }
  notificar('Grupo excluído.');
  await recarregarDados();
}

// ---------- 3. Cadastros ----------
function admRenderCadastros(alvo) {
  const listas = ADM_LISTAS.filter(l => pode(`cad_${l.lista}.ver`));
  if (!listas.some(l => l.lista === admCadLista)) admCadLista = listas.length ? listas[0].lista : '';
  const meta = ADM_LISTAS.find(l => l.lista === admCadLista);
  const contagem = l => l === 'tipos_gasto' ? tiposGasto.length : cadItens(l).length;

  alvo.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-4 gap-4">
      <nav class="glass-card p-3 rounded-xl border border-neutral-200 space-y-1 h-max" aria-label="Listas de cadastro">
        ${listas.map(l => `${l.secao ? `<p class="px-3 pt-3 pb-1 text-[10px] font-black uppercase tracking-wider text-neutral-500 border-t border-neutral-200 mt-2">${escaparHtml(l.secao)}</p>` : ''}<button type="button" onclick="admCadLista='${l.lista}'; admRenderizar()"
          class="w-full text-left px-3 py-2 rounded text-xs font-bold flex justify-between gap-2 ${l.lista === admCadLista ? 'bg-neutral-900 text-white' : 'text-neutral-700 hover:bg-neutral-100'}">
          <span>${escaparHtml(l.rotulo)}</span><span class="opacity-60">${contagem(l.lista)}</span></button>`).join('')}
      </nav>
      <div class="lg:col-span-3 glass-card p-5 rounded-xl border border-neutral-200">
        ${meta ? (meta.lista === 'tipos_gasto' ? admHtmlTiposGasto(meta) : admHtmlLista(meta)) : ''}
      </div>
    </div>`;
}

function admHtmlFormNovo(meta, extra = '') {
  if (!pode(`cad_${meta.lista}.inserir`)) return '';
  return `
    <form onsubmit="admCadAdicionar(event)" class="flex flex-wrap gap-2 items-end mb-4">
      <div class="flex-1 min-w-[12rem]">
        <label for="admCadNovo" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">Novo item</label>
        <input id="admCadNovo" required maxlength="120" placeholder="Nome do item" class="${admCampo} text-xs">
      </div>
      ${extra}
      <button type="submit" class="px-4 py-2 bg-black text-white rounded text-xs font-bold">+ Adicionar</button>
    </form>`;
}

function admHtmlLista(meta) {
  const itens = cadItens(meta.lista);
  const alterar = pode(`cad_${meta.lista}.alterar`);
  const excluir = pode(`cad_${meta.lista}.excluir`);
  const prio = meta.lista === 'prioridade';
  const tipoTrade = meta.lista === 'trade_tipo_acao';
  const seletorCor = (nome, atual, extra = '') => `<select ${nome ? `name="${nome}" id="${nome}"` : ''} ${extra} aria-label="Cor" class="border border-neutral-300 rounded p-2 text-xs">
      ${Object.entries(ADM_CORES).map(([k, c]) => `<option value="${k}" ${k === atual ? 'selected' : ''}>${c.rotulo}</option>`).join('')}</select>`;
  const seletorModelo = (id, atual, extra = '') => `<select ${id ? `id="${id}"` : ''} ${extra} aria-label="Modelo de detalhamento" class="border border-neutral-300 rounded p-2 text-xs">
      ${Object.entries(ADM_MODELOS_TRADE).map(([k, r]) => `<option value="${k}" ${k === atual ? 'selected' : ''}>${r}</option>`).join('')}</select>`;
  const cfg = meta.cfg;
  // Regra do item (pedidos de criação): menu de opções ou caixa de marcar
  const controleCfg = (c, idNovo) => {
    const atual = c ? ((c.config || {})[cfg.chave] ?? cfg.padrao) : cfg.padrao;
    const nome = c ? escaparHtml(c.nome) : 'novo item';
    const ao = c ? `onchange="admCadSalvarCfg('${c.id}', this.${cfg.tipo === 'bool' ? 'checked' : 'value'})"` : '';
    if (cfg.tipo === 'bool') {
      return `<label class="flex items-center gap-1.5 text-[10px] font-bold text-neutral-600"><input type="checkbox" ${idNovo ? `id="${idNovo}"` : ''} ${atual === true ? 'checked' : ''} ${ao}
        aria-label="${escaparHtml(cfg.rotulo)}: ${nome}" class="accent-red-600"> ${escaparHtml(cfg.rotulo)}</label>`;
    }
    return `<select ${idNovo ? `id="${idNovo}"` : ''} ${ao} aria-label="${escaparHtml(cfg.rotulo)}: ${nome}" class="border border-neutral-300 rounded p-2 text-xs">
      ${Object.entries(cfg.opcoes).map(([k, r]) => `<option value="${k}" ${k === atual ? 'selected' : ''}>${escaparHtml(r)}</option>`).join('')}</select>`;
  };
  const textoCfg = c => {
    const atual = (c.config || {})[cfg.chave] ?? cfg.padrao;
    return cfg.tipo === 'bool' ? (atual === true ? escaparHtml(cfg.rotulo) : '') : escaparHtml(cfg.opcoes[atual] || '');
  };
  const extrasNovo = prio ? `<div><label for="admCadNovaCor" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">Cor</label>${seletorCor('admCadNovaCor', 'cinza')}</div>`
    : tipoTrade ? `<div><label for="admCadNovoDias" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">Antecedência (dias úteis)</label>
        <input id="admCadNovoDias" type="number" min="0" max="365" step="1" value="30" class="border border-neutral-300 rounded p-2 text-xs w-24"></div>
      <div><label for="admCadNovoModelo" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">Modelo</label>${seletorModelo('admCadNovoModelo', 'outros')}</div>`
    : cfg ? `<div class="pb-2">${controleCfg(null, 'admCadNovoCfg')}</div>` : '';
  return `
    <div class="mb-3">
      <h3 class="text-sm font-black text-neutral-900">${escaparHtml(meta.rotulo)}</h3>
      <p class="text-[11px] text-neutral-500">${escaparHtml(meta.ajuda)} Itens desativados deixam de aparecer nos menus, mas continuam no histórico.</p>
    </div>
    ${admHtmlFormNovo(meta, extrasNovo)}
    <ul class="divide-y divide-neutral-100 border border-neutral-200 rounded-lg">
      ${itens.map((c, i) => `
        <li class="p-2.5 flex flex-wrap items-center gap-2 text-xs ${c.ativo ? '' : 'bg-neutral-50'}">
          ${alterar ? `<span class="flex flex-col">
            <button type="button" onclick="admCadMover('${c.id}', -1)" ${i === 0 ? 'disabled' : ''} aria-label="Subir" class="px-1 leading-none text-neutral-500 hover:text-black disabled:opacity-20">▲</button>
            <button type="button" onclick="admCadMover('${c.id}', 1)" ${i === itens.length - 1 ? 'disabled' : ''} aria-label="Descer" class="px-1 leading-none text-neutral-500 hover:text-black disabled:opacity-20">▼</button>
          </span>` : ''}
          <span class="font-semibold ${c.ativo ? 'text-neutral-900' : 'text-neutral-400 line-through'} flex-1 min-w-0 break-words">
            ${prio ? `<span class="text-[9px] font-black px-1.5 py-0.5 rounded mr-1 ${(ADM_CORES[c.cor] || ADM_CORES.cinza).classe}">${escaparHtml(c.nome).toUpperCase()}</span>` : escaparHtml(c.nome)}
          </span>
          ${c.ativo ? '' : '<span class="text-[10px] font-black px-1.5 py-0.5 rounded bg-neutral-200 text-neutral-600">INATIVO</span>'}
          ${prio && alterar ? seletorCor('', c.cor || 'cinza', `onchange="admCadSalvar('${c.id}', { cor: this.value })"`) : ''}
          ${tipoTrade ? (alterar
            ? `<label class="flex items-center gap-1 text-[10px] font-bold text-neutral-600">Antecedência
                <input type="number" min="0" max="365" step="1" value="${Number((c.config || {}).dias ?? 30)}" aria-label="Antecedência mínima em dias úteis de ${escaparHtml(c.nome)}"
                  onchange="admCadSalvarConfig('${c.id}', 'dias', this.value)" class="border border-neutral-300 rounded p-1.5 text-xs w-16"> dias úteis</label>
               ${seletorModelo('', (c.config || {}).modelo || 'outros', `onchange="admCadSalvarConfig('${c.id}', 'modelo', this.value)"`)}`
            : `<span class="text-[10px] text-neutral-500">${Number((c.config || {}).dias ?? 30)} dias úteis · ${escaparHtml(ADM_MODELOS_TRADE[(c.config || {}).modelo] || 'Outros')}</span>`) : ''}
          ${cfg ? (alterar ? controleCfg(c) : `<span class="text-[10px] text-neutral-500">${textoCfg(c)}</span>`) : ''}
          ${alterar ? admBtn('✎ Renomear', `admCadRenomear('${c.id}')`) : ''}
          ${alterar ? admBtn(c.ativo ? 'Desativar' : 'Ativar', `admCadSalvar('${c.id}', { ativo: ${!c.ativo} })`, c.ativo ? 'border border-amber-400 text-amber-700 hover:bg-amber-50' : 'border border-emerald-400 text-emerald-700 hover:bg-emerald-50') : ''}
          ${excluir ? admBtn('Excluir', `admCadExcluir('${c.id}')`, 'border border-red-300 text-red-700 hover:bg-red-50') : ''}
        </li>`).join('') || '<li class="p-4 text-center text-xs text-neutral-400">Nenhum item cadastrado.</li>'}
    </ul>`;
}

function admHtmlTiposGasto(meta) {
  const alterar = pode('cad_tipos_gasto.alterar');
  const excluir = pode('cad_tipos_gasto.excluir');
  return `
    <div class="mb-3">
      <h3 class="text-sm font-black text-neutral-900">${escaparHtml(meta.rotulo)}</h3>
      <p class="text-[11px] text-neutral-500">${escaparHtml(meta.ajuda)} Tipos já usados em compras ou gastos não podem ser excluídos.</p>
    </div>
    ${admHtmlFormNovo(meta)}
    <ul class="divide-y divide-neutral-100 border border-neutral-200 rounded-lg">
      ${tiposGasto.map(t => `
        <li class="p-2.5 flex flex-wrap items-center gap-2 text-xs">
          <span class="font-semibold text-neutral-900 flex-1 min-w-0 break-words">${escaparHtml(t.nome)}</span>
          ${alterar ? admBtn('✎ Renomear', `admTipoRenomear('${t.id}')`) : ''}
          ${excluir ? admBtn('Excluir', `admTipoExcluir('${t.id}')`, 'border border-red-300 text-red-700 hover:bg-red-50') : ''}
        </li>`).join('') || '<li class="p-4 text-center text-xs text-neutral-400">Nenhum tipo de gasto cadastrado.</li>'}
    </ul>`;
}

// Listas cujo nome é gravado em outros registros: renomear recarrega tudo
const ADM_LISTAS_PROPAGADAS = ['prioridade', 'cargo', 'forma_pagamento'];

async function admCadDepoisDeGravar(lista) {
  if (ADM_LISTAS_PROPAGADAS.includes(lista)) await recarregarDados();
  else { await admCarregarCadastros(); admRenderizar(); }
}

function admErroCadastro(error) {
  return error.code === '23505' ? 'Já existe um item com esse nome nesta lista.' : mensagemErro(error);
}

async function admCadAdicionar(e) {
  e.preventDefault();
  const lista = admCadLista;
  const nome = document.getElementById('admCadNovo').value.trim().replace(/\s+/g, ' ');
  if (!nome) return;
  await comBotaoOcupado(e, async () => {
    let error;
    if (lista === 'tipos_gasto') {
      ({ error } = await clienteSupabase.from('tipos_gasto').insert({ nome }));
    } else {
      const ordem = Math.max(0, ...cadItens(lista).map(c => c.ordem || 0)) + 1;
      const registro = { lista, nome, ordem };
      if (lista === 'prioridade') registro.cor = document.getElementById('admCadNovaCor').value;
      if (lista === 'trade_tipo_acao') {
        registro.config = { dias: Number(document.getElementById('admCadNovoDias').value || 30), modelo: document.getElementById('admCadNovoModelo').value };
      }
      const meta = ADM_LISTAS.find(l => l.lista === lista);
      const campoCfg = document.getElementById('admCadNovoCfg');
      if (meta && meta.cfg && campoCfg) {
        registro.config = { [meta.cfg.chave]: meta.cfg.tipo === 'bool' ? campoCfg.checked : campoCfg.value };
      }
      ({ error } = await clienteSupabase.from('cadastro_opcoes').insert(registro));
    }
    if (error) { notificar(`Não foi possível adicionar: ${admErroCadastro(error)}`, 'erro'); return; }
    notificar(`"${nome}" adicionado.`);
    if (lista === 'tipos_gasto') await recarregarDados();
    else await admCadDepoisDeGravar(lista);
  });
}

async function admCadSalvar(id, campos) {
  const c = admCadastros.find(x => x.id === id);
  if (!c) return false;
  const { data, error } = await clienteSupabase.from('cadastro_opcoes').update({ ...campos, atualizado_em: new Date().toISOString() }).eq('id', id).select('id');
  if (error || !data || !data.length) {
    notificar(`Não foi possível salvar: ${error ? admErroCadastro(error) : 'sem permissão.'}`, 'erro');
    admRenderizar();
    return false;
  }
  if ('ativo' in campos) notificar(campos.ativo ? `"${c.nome}" ativado.` : `"${c.nome}" desativado.`);
  await admCadDepoisDeGravar(c.lista);
  return true;
}

// Antecedência mínima e modelo do tipo de ação (Trade Marketing)
async function admCadSalvarConfig(id, chave, valor) {
  const c = admCadastros.find(x => x.id === id);
  if (!c) return;
  const config = { dias: 30, modelo: 'outros', ...(c.config || {}) };
  if (chave === 'dias') {
    const dias = Math.round(Number(valor));
    if (!Number.isFinite(dias) || dias < 0 || dias > 365) { notificar('A antecedência deve ficar entre 0 e 365 dias úteis.', 'erro'); admRenderizar(); return; }
    config.dias = dias;
  } else {
    config.modelo = valor;
  }
  if (await admCadSalvar(id, { config })) notificar(`"${c.nome}" atualizado.`);
}

// Regra do item nas listas dos pedidos de criação (blocos do formulário, pede original, pede texto final)
async function admCadSalvarCfg(id, valor) {
  const c = admCadastros.find(x => x.id === id);
  const meta = c && ADM_LISTAS.find(l => l.lista === c.lista);
  if (!meta || !meta.cfg) return;
  const config = { ...(c.config || {}), [meta.cfg.chave]: valor };
  if (await admCadSalvar(id, { config })) notificar(`"${c.nome}" atualizado.`);
}

function admCadRenomear(id) {
  const c = admCadastros.find(x => x.id === id);
  if (!c) return;
  const aviso = { prioridade: 'As atividades com esta prioridade serão atualizadas.', cargo: 'Os usuários com este cargo serão atualizados.', forma_pagamento: 'As compras e gastos com esta forma de pagamento serão atualizados.' }[c.lista] || 'Registros antigos mantêm o texto original.';
  admAbrirModal('Renomear item', `
    <div>${admRotulo('admCadNome', 'Nome *')}<input id="admCadNome" name="nome" required maxlength="120" value="${escaparHtml(c.nome)}" class="${admCampo}"></div>
    <p class="text-[11px] text-neutral-500">${aviso}</p>`,
    async (fd) => {
      const nome = String(fd.get('nome') || '').trim().replace(/\s+/g, ' ');
      if (!nome || nome === c.nome) return true;
      const ok = await admCadSalvar(id, { nome });
      if (ok) notificar(`Renomeado para "${nome}".`);
      return ok;
    });
}

async function admCadMover(id, direcao) {
  const c = admCadastros.find(x => x.id === id);
  if (!c) return;
  const itens = cadItens(c.lista);
  const i = itens.findIndex(x => x.id === id);
  const vizinho = itens[i + direcao];
  if (!vizinho) return;
  // Renumera a lista inteira (garante ordens distintas) e troca os dois
  const nova = [...itens];
  [nova[i], nova[i + direcao]] = [nova[i + direcao], nova[i]];
  const mudancas = nova.map((x, n) => ({ x, ordem: n + 1 })).filter(({ x, ordem }) => x.ordem !== ordem);
  for (const { x, ordem } of mudancas) {
    const { error } = await clienteSupabase.from('cadastro_opcoes').update({ ordem }).eq('id', x.id);
    if (error) { notificar(`Não foi possível reordenar: ${mensagemErro(error)}`, 'erro'); break; }
  }
  await admCadDepoisDeGravar(c.lista);
}

async function admCadExcluir(id) {
  const c = admCadastros.find(x => x.id === id);
  if (!c) return;
  const r = await abrirDialogo({
    titulo: 'Excluir item?',
    mensagem: `"${c.nome}" será excluído da lista. Se ele já foi usado e você quiser apenas tirá-lo dos menus, prefira "Desativar".`,
    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Excluir', valor: 'ok', estilo: 'vermelho' }]
  });
  if (r.valor !== 'ok') return;
  const { data, error } = await clienteSupabase.from('cadastro_opcoes').delete().eq('id', id).select('id');
  if (error || !data || !data.length) { notificar(`Não foi possível excluir: ${error ? mensagemErro(error) : 'sem permissão.'}`, 'erro'); return; }
  notificar(`"${c.nome}" excluído.`);
  await admCadDepoisDeGravar(c.lista);
}

function admTipoRenomear(id) {
  const t = tiposGasto.find(x => x.id === id);
  if (!t) return;
  admAbrirModal('Renomear tipo de gasto', `
    <div>${admRotulo('admTipoNome', 'Nome *')}<input id="admTipoNome" name="nome" required maxlength="120" value="${escaparHtml(t.nome)}" class="${admCampo}"></div>`,
    async (fd) => {
      const nome = String(fd.get('nome') || '').trim().replace(/\s+/g, ' ');
      if (!nome || nome === t.nome) return true;
      const { data, error } = await clienteSupabase.from('tipos_gasto').update({ nome }).eq('id', id).select('id');
      if (error || !data || !data.length) { notificar(`Não foi possível renomear: ${error ? admErroCadastro(error) : 'sem permissão.'}`, 'erro'); return false; }
      notificar(`Renomeado para "${nome}".`);
      await recarregarDados();
    });
}

async function admTipoExcluir(id) {
  const t = tiposGasto.find(x => x.id === id);
  if (!t) return;
  const usos = gastos.filter(g => g.tipo === t.nome).length;
  if (usos > 0) {
    await abrirDialogo({ titulo: 'Não é possível excluir', mensagem: `"${t.nome}" está em ${usos} gasto(s) e precisa continuar disponível para esse histórico.`, botoes: [{ rotulo: 'Entendi', valor: null }] });
    return;
  }
  const r = await abrirDialogo({
    titulo: 'Excluir tipo de gasto?',
    mensagem: `"${t.nome}" deixará de aparecer nas compras.`,
    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Excluir', valor: 'ok', estilo: 'vermelho' }]
  });
  if (r.valor !== 'ok') return;
  const { data, error } = await clienteSupabase.from('tipos_gasto').delete().eq('id', id).select('id');
  if (error || !data || !data.length) {
    notificar(error && error.code === '23503' ? 'Este tipo de gasto foi usado em uma compra ou gasto e não pode ser excluído.' : `Não foi possível excluir: ${error ? mensagemErro(error) : 'sem permissão.'}`, 'erro');
    return;
  }
  notificar('Tipo de gasto excluído.');
  await recarregarDados();
}

// ---------- SLAs das campanhas de Trade ----------
// Etapas com prazo padrão; cada tipo de ação pode ter prazo próprio. O solicitante vê os prazos
// calculados ao final do formulário (trade_slas_previa) e a campanha guarda a fotografia (campanhas.slas).
let admSla = { etapas: [], tipos: [], carregado: false, sim: { tipo: '', inicio: '', fim: '' } };
const ADM_SLA_REFERENCIAS = { envio: 'Após o envio da solicitação', antes_inicio: 'Antes do início da ação', apos_fim: 'Após o encerramento da ação' };
const ADM_SLA_MARCOS = { '': 'Informativo (sem controle)', triagem: 'Triagem concluída', decisao: 'Decisão registrada', execucao: 'Execução concluída', encerramento: 'Campanha encerrada' };
const admSlaDias = (n, contagem) => `${n} ${contagem === 'corridos' ? (n === 1 ? 'dia corrido' : 'dias corridos') : (n === 1 ? 'dia útil' : 'dias úteis')}`;

async function admSlaCarregar() {
  const [e, t] = await Promise.all([
    clienteSupabase.from('trade_sla_etapas').select('*').order('ordem').order('nome'),
    clienteSupabase.from('trade_sla_tipos').select('*')
  ]);
  if (e.error) notificar(`Não foi possível carregar os SLAs: ${mensagemErro(e.error)}`, 'erro');
  admSla.etapas = e.error ? [] : (e.data || []);
  admSla.tipos = t.error ? [] : (t.data || []);
  admSla.carregado = true;
}

async function admSlaRecarregar() {
  await admSlaCarregar();
  if (admSubAba === 'slas') admRenderizar();
}

function admRenderSlas(alvo) {
  if (!admSla.carregado) {
    alvo.innerHTML = '<p class="text-xs text-neutral-500 p-4">Carregando os SLAs...</p>';
    admSlaRecarregar();
    return;
  }
  const alterar = pode('slas_campanha.alterar');
  const alterarTipo = pode('cad_trade_tipo_acao.alterar');
  const etapas = admSla.etapas;
  const ativas = etapas.filter(e => e.ativo);
  const tipos = cadItens('trade_tipo_acao', true);
  const especifico = (etapaId, tipoId) => admSla.tipos.find(x => x.etapa_id === etapaId && x.tipo_id === tipoId);
  const chipQuem = r => `<span class="text-[9px] font-black px-1.5 py-0.5 rounded ${r === 'solicitante' ? 'bg-amber-100 text-amber-800' : 'bg-neutral-200 text-neutral-700'}">${r === 'solicitante' ? 'SOLICITANTE' : 'MARKETING'}</span>`;
  const sim = admSla.sim;
  if (!sim.tipo && tipos.length) sim.tipo = tipos[0].nome;
  if (!sim.inicio) { const d = new Date(); d.setDate(d.getDate() + 60); sim.inicio = dataLocalISO(d); sim.fim = sim.inicio; }

  alvo.innerHTML = `
    <div class="glass-card p-5 rounded-xl border border-neutral-200">
      <div class="flex flex-wrap justify-between items-start gap-3 mb-3">
        <div>
          <h3 class="text-sm font-black text-neutral-900">Etapas e prazos padrão</h3>
          <p class="text-[11px] text-neutral-500 max-w-3xl">Cada etapa vira um prazo mostrado ao solicitante ao final do formulário, com a data calculada para o pedido dele.
            "Cumprida quando" liga a etapa a um momento do fluxo, para o acompanhamento no prazo / atrasado na aba Campanhas. Alterações valem para os próximos pedidos:
            os já enviados mantêm os prazos informados, a menos que o tipo ou as datas da campanha mudem.</p>
        </div>
        ${alterar ? `<button type="button" onclick="admSlaEditar()" class="px-3 py-1.5 rounded bg-black text-white text-xs font-bold">+ Nova etapa</button>` : ''}
      </div>
      <div class="overflow-x-auto custom-scrollbar"><table class="w-full text-xs">
        <thead><tr class="text-left text-[10px] uppercase text-neutral-500 border-b border-neutral-200">
          ${alterar ? '<th class="p-2"></th>' : ''}<th class="p-2">Etapa</th><th class="p-2">Prazo padrão</th><th class="p-2">Conta a partir de</th><th class="p-2">Cumprida quando</th><th class="p-2"></th></tr></thead>
        <tbody>${etapas.map((e, i) => `
          <tr class="border-b border-neutral-100 align-top ${e.ativo ? '' : 'bg-neutral-50 text-neutral-400'}">
            ${alterar ? `<td class="p-2"><span class="flex flex-col">
              <button type="button" onclick="admSlaMover('${e.id}', -1)" ${i === 0 ? 'disabled' : ''} aria-label="Subir" class="px-1 leading-none text-neutral-500 hover:text-black disabled:opacity-20">▲</button>
              <button type="button" onclick="admSlaMover('${e.id}', 1)" ${i === etapas.length - 1 ? 'disabled' : ''} aria-label="Descer" class="px-1 leading-none text-neutral-500 hover:text-black disabled:opacity-20">▼</button></span></td>` : ''}
            <td class="p-2 min-w-[16rem]"><p class="font-bold ${e.ativo ? 'text-neutral-900' : 'line-through'}">${escaparHtml(e.nome)} ${chipQuem(e.responsavel)}
              ${e.ativo ? '' : '<span class="text-[10px] font-black px-1.5 py-0.5 rounded bg-neutral-200 text-neutral-600">INATIVA</span>'}</p>
              ${e.descricao ? `<p class="text-[11px] text-neutral-500">${escaparHtml(e.descricao)}</p>` : ''}</td>
            <td class="p-2 font-bold whitespace-nowrap">${admSlaDias(e.dias, e.contagem)}</td>
            <td class="p-2 whitespace-nowrap">${escaparHtml(ADM_SLA_REFERENCIAS[e.referencia] || e.referencia)}</td>
            <td class="p-2 whitespace-nowrap">${escaparHtml(ADM_SLA_MARCOS[e.marco || ''])}</td>
            <td class="p-2"><div class="flex flex-wrap gap-1 justify-end">
              ${alterar ? admBtn('✎ Editar', `admSlaEditar('${e.id}')`) : ''}
              ${alterar ? admBtn(e.ativo ? 'Desativar' : 'Ativar', `admSlaAtivar('${e.id}', ${!e.ativo})`, e.ativo ? 'border border-amber-400 text-amber-700 hover:bg-amber-50' : 'border border-emerald-400 text-emerald-700 hover:bg-emerald-50') : ''}
              ${alterar ? admBtn('Excluir', `admSlaExcluir('${e.id}')`, 'border border-red-300 text-red-700 hover:bg-red-50') : ''}
            </div></td>
          </tr>`).join('') || `<tr><td colspan="6" class="p-4 text-center text-neutral-400">Nenhuma etapa cadastrada.</td></tr>`}</tbody>
      </table></div>
    </div>

    <div class="glass-card p-5 rounded-xl border border-neutral-200">
      <h3 class="text-sm font-black text-neutral-900">Prazos por tipo de ação</h3>
      <p class="text-[11px] text-neutral-500 mb-3">Deixe em branco para usar o prazo padrão da etapa (mostrado em cinza). Quando o pedido combina mais de um tipo de ação, vale o maior prazo entre eles.
        A antecedência mínima é a mesma de Cadastros → Tipos de ação.</p>
      ${tipos.length ? `<div class="overflow-x-auto custom-scrollbar"><table class="w-full text-[11px]">
        <thead><tr class="text-left text-[10px] uppercase text-neutral-500 border-b border-neutral-200">
          <th class="p-2 min-w-[14rem]">Tipo de ação</th><th class="p-2">Antecedência mínima<br><span class="normal-case font-semibold">dias úteis antes do início</span></th>
          ${ativas.map(e => `<th class="p-2 min-w-[7rem]">${escaparHtml(e.nome)}<br><span class="normal-case font-semibold">${escaparHtml(admSlaDias(e.dias, e.contagem))}</span></th>`).join('')}</tr></thead>
        <tbody>${tipos.map(t => `
          <tr class="border-b border-neutral-100">
            <td class="p-2 font-bold text-neutral-900">${escaparHtml(t.nome)}</td>
            <td class="p-2">${alterarTipo
              ? `<input type="number" min="0" max="365" step="1" value="${Number((t.config || {}).dias ?? 30)}" aria-label="Antecedência mínima de ${escaparHtml(t.nome)}"
                  onchange="admCadSalvarConfig('${t.id}', 'dias', this.value)" class="border border-neutral-300 rounded p-1.5 w-16 text-xs">`
              : `<span class="font-bold">${Number((t.config || {}).dias ?? 30)}</span>`}</td>
            ${ativas.map(e => {
              const x = especifico(e.id, t.id);
              return `<td class="p-2">${alterar
                ? `<input type="number" min="0" max="365" step="1" value="${x ? x.dias : ''}" placeholder="${e.dias}" aria-label="${escaparHtml(e.nome)} para ${escaparHtml(t.nome)}"
                    onchange="admSlaDefinirTipo('${e.id}', '${t.id}', this.value)" class="border rounded p-1.5 w-16 text-xs ${x ? 'border-red-400 font-bold' : 'border-neutral-300'}">`
                : `<span class="${x ? 'font-bold' : 'text-neutral-400'}">${x ? x.dias : e.dias}</span>`}</td>`;
            }).join('')}
          </tr>`).join('')}</tbody>
      </table></div>` : '<p class="text-[11px] text-neutral-400">Cadastre os tipos de ação em Cadastros → Trade Marketing → Tipos de ação.</p>'}
    </div>

    <div class="glass-card p-5 rounded-xl border border-neutral-200">
      <h3 class="text-sm font-black text-neutral-900">Simulação: o que o solicitante vê</h3>
      <p class="text-[11px] text-neutral-500 mb-3">Os prazos aparecem no último passo do formulário e na tela de confirmação, calculados a partir da data de envio.</p>
      <div class="flex flex-wrap gap-3 items-end text-xs mb-3">
        <div><label for="admSlaSimTipo" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">Tipo de ação</label>
          <select id="admSlaSimTipo" onchange="admSla.sim.tipo=this.value; admSlaSimular()" class="${admCampo} text-xs">
            ${tipos.map(t => `<option value="${escaparHtml(t.nome)}" ${t.nome === sim.tipo ? 'selected' : ''}>${escaparHtml(t.nome)}</option>`).join('')}</select></div>
        <div><label for="admSlaSimInicio" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">Início da ação</label>
          <input id="admSlaSimInicio" type="date" value="${sim.inicio}" onchange="admSla.sim.inicio=this.value; admSlaSimular()" class="${admCampo} text-xs"></div>
        <div><label for="admSlaSimFim" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">Encerramento</label>
          <input id="admSlaSimFim" type="date" value="${sim.fim}" onchange="admSla.sim.fim=this.value; admSlaSimular()" class="${admCampo} text-xs"></div>
      </div>
      <div id="admSlaSim" class="max-w-2xl"></div>
    </div>`;
  admSlaSimular();
}

async function admSlaSimular() {
  const alvo = document.getElementById('admSlaSim');
  if (!alvo || !admSla.sim.tipo || typeof tfHtmlSlas !== 'function') return;
  const { data, error } = await clienteSupabase.rpc('trade_slas_previa', {
    p_dados: { tipo_acao: admSla.sim.tipo, data_inicio: admSla.sim.inicio, data_fim: admSla.sim.fim }
  });
  if (!document.getElementById('admSlaSim')) return;
  alvo.innerHTML = error ? `<p class="text-xs text-red-700">${escaparHtml(mensagemErro(error))}</p>` : tfHtmlSlas(data);
}

function admSlaEditar(id = null) {
  if (!pode('slas_campanha.alterar')) return;
  const e = id ? admSla.etapas.find(x => x.id === id) : null;
  const opt = (obj, atual) => Object.entries(obj).map(([k, r]) => `<option value="${k}" ${k === (atual ?? '') ? 'selected' : ''}>${escaparHtml(r)}</option>`).join('');
  admAbrirModal(e ? 'Editar etapa de SLA' : 'Nova etapa de SLA', `
    <div>${admRotulo('admSlaNome', 'Nome da etapa *')}<input id="admSlaNome" name="nome" required maxlength="120" value="${escaparHtml(e ? e.nome : '')}" class="${admCampo}"></div>
    <div>${admRotulo('admSlaDesc', 'Explicação para o solicitante')}<textarea id="admSlaDesc" name="descricao" rows="2" maxlength="500" class="${admCampo}">${escaparHtml(e ? e.descricao || '' : '')}</textarea></div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>${admRotulo('admSlaResp', 'Quem cumpre *')}<select id="admSlaResp" name="responsavel" class="${admCampo}">${opt({ marketing: 'Marketing', solicitante: 'Solicitante' }, e ? e.responsavel : 'marketing')}</select></div>
      <div>${admRotulo('admSlaMarco', 'Cumprida quando')}<select id="admSlaMarco" name="marco" class="${admCampo}">${opt(ADM_SLA_MARCOS, e ? e.marco || '' : '')}</select></div>
      <div>${admRotulo('admSlaDias', 'Prazo padrão *')}<input id="admSlaDias" name="dias" type="number" required min="0" max="365" step="1" value="${e ? e.dias : 5}" class="${admCampo}"></div>
      <div>${admRotulo('admSlaContagem', 'Contagem *')}<select id="admSlaContagem" name="contagem" class="${admCampo}">${opt({ uteis: 'Dias úteis (seg. a sex.)', corridos: 'Dias corridos' }, e ? e.contagem : 'uteis')}</select></div>
      <div class="sm:col-span-2">${admRotulo('admSlaRef', 'Conta a partir de *')}<select id="admSlaRef" name="referencia" class="${admCampo}">${opt(ADM_SLA_REFERENCIAS, e ? e.referencia : 'envio')}</select></div>
    </div>
    <p class="text-[11px] text-neutral-500">"Cumprida quando" permite acompanhar a etapa (no prazo, atrasada, cumprida). Etapas do solicitante normalmente ficam como informativas.</p>`,
    async (fd) => {
      const registro = {
        nome: String(fd.get('nome') || '').trim(), descricao: String(fd.get('descricao') || '').trim() || null,
        responsavel: fd.get('responsavel'), marco: fd.get('marco') || null, dias: Number(fd.get('dias')),
        contagem: fd.get('contagem'), referencia: fd.get('referencia')
      };
      let error, data;
      if (e) ({ data, error } = await clienteSupabase.from('trade_sla_etapas').update(registro).eq('id', e.id).select('id'));
      else ({ data, error } = await clienteSupabase.from('trade_sla_etapas').insert({ ...registro, ordem: Math.max(0, ...admSla.etapas.map(x => x.ordem || 0)) + 1 }).select('id'));
      if (error || !data || !data.length) { notificar(`Não foi possível salvar: ${error ? admErroCadastro(error) : 'sem permissão.'}`, 'erro'); return false; }
      notificar(e ? 'Etapa atualizada.' : 'Etapa criada.');
      await admSlaRecarregar();
      return true;
    }, { rotuloSalvar: e ? 'Salvar' : 'Criar etapa' });
}

async function admSlaAtivar(id, ativo) {
  const { data, error } = await clienteSupabase.from('trade_sla_etapas').update({ ativo }).eq('id', id).select('id');
  if (error || !data || !data.length) { notificar(`Não foi possível salvar: ${error ? mensagemErro(error) : 'sem permissão.'}`, 'erro'); return; }
  notificar(ativo ? 'Etapa ativada.' : 'Etapa desativada: deixa de aparecer nos próximos pedidos.');
  await admSlaRecarregar();
}

async function admSlaExcluir(id) {
  const e = admSla.etapas.find(x => x.id === id);
  if (!e) return;
  const r = await abrirDialogo({
    titulo: `Excluir "${e.nome}"?`, mensagem: 'Os prazos específicos por tipo desta etapa também serão excluídos. Campanhas já enviadas mantêm os prazos informados.',
    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Excluir', valor: 'ok', estilo: 'vermelho' }]
  });
  if (r.valor !== 'ok') return;
  const { data, error } = await clienteSupabase.from('trade_sla_etapas').delete().eq('id', id).select('id');
  if (error || !data || !data.length) { notificar(`Não foi possível excluir: ${error ? mensagemErro(error) : 'sem permissão.'}`, 'erro'); return; }
  notificar('Etapa excluída.');
  await admSlaRecarregar();
}

async function admSlaMover(id, direcao) {
  const lista = [...admSla.etapas];
  const i = lista.findIndex(x => x.id === id);
  if (!lista[i + direcao]) return;
  [lista[i], lista[i + direcao]] = [lista[i + direcao], lista[i]];
  for (const [n, x] of lista.entries()) {
    if (x.ordem === n + 1) continue;
    const { error } = await clienteSupabase.from('trade_sla_etapas').update({ ordem: n + 1 }).eq('id', x.id);
    if (error) { notificar(`Não foi possível reordenar: ${mensagemErro(error)}`, 'erro'); break; }
  }
  await admSlaRecarregar();
}

// Prazo específico de um tipo (em branco = volta ao padrão da etapa)
async function admSlaDefinirTipo(etapaId, tipoId, valor) {
  const texto = String(valor).trim();
  let error;
  if (texto === '') {
    ({ error } = await clienteSupabase.from('trade_sla_tipos').delete().eq('etapa_id', etapaId).eq('tipo_id', tipoId));
  } else {
    const dias = Math.round(Number(texto));
    if (!Number.isFinite(dias) || dias < 0 || dias > 365) { notificar('O prazo deve ficar entre 0 e 365 dias.', 'erro'); admRenderizar(); return; }
    ({ error } = await clienteSupabase.from('trade_sla_tipos').upsert({ etapa_id: etapaId, tipo_id: tipoId, dias }, { onConflict: 'etapa_id,tipo_id' }));
  }
  if (error) { notificar(`Não foi possível salvar: ${mensagemErro(error)}`, 'erro'); admRenderizar(); return; }
  notificar(texto === '' ? 'Voltou ao prazo padrão da etapa.' : 'Prazo específico salvo.');
  await admSlaRecarregar();
}

// ---------- Pedidos de criação (Design e Produção Audiovisual) ----------
// Link do formulário público, destino das atividades (por tipo de solicitação, com um padrão para a triagem)
// e a lista dos pedidos recebidos com a atividade gerada.
let admCri = { destinos: [], pedidos: [], carregado: false, carregando: false };

async function admCriCarregar() {
  if (admCri.carregando) return;
  admCri.carregando = true;
  const verDestinos = podeAlgum('criacao_destinos.ver', 'criacao_destinos.alterar');
  const [d, p] = await Promise.all([
    verDestinos ? clienteSupabase.from('criacao_destinos').select('*') : Promise.resolve({ data: [] }),
    pode('pedidos_criacao.ver')
      ? clienteSupabase.from('pedidos_criacao').select('id,codigo,origem,titulo,tipo_solicitacao,marca,solicitante_nome,solicitante_departamento,solicitante_email,data_uso,data_limite,tarefa_id,criado_em')
          .order('criado_em', { ascending: false }).limit(200)
      : Promise.resolve({ data: [] })
  ]);
  admCri.carregando = false;
  if (d.error || p.error) {
    notificar(`Não foi possível carregar os pedidos de criação: ${mensagemErro(d.error || p.error)}`, 'erro');
    return;
  }
  admCri.destinos = d.data || [];
  admCri.pedidos = p.data || [];
  admCri.carregado = true;
  admRenderizar();
}

function admCriLink() { return `${location.origin}${location.pathname}#solicitar-criacao`; }

async function admCriCopiarLink() {
  try {
    await navigator.clipboard.writeText(admCriLink());
    notificar('Link do formulário copiado. Qualquer departamento pode pedir, sem login.');
  } catch (e) {
    await abrirDialogo({ titulo: 'Link do formulário', mensagem: admCriLink(), botoes: [{ rotulo: 'Fechar', valor: null }] });
  }
}

function admRenderCriacao(alvo) {
  if (!admCri.carregado) {
    alvo.innerHTML = '<div class="glass-card p-5 rounded-xl border border-neutral-200 text-xs text-neutral-500">Carregando pedidos de criação...</div>';
    admCriCarregar();
    return;
  }
  const verDestinos = podeAlgum('criacao_destinos.ver', 'criacao_destinos.alterar');
  const alterar = pode('criacao_destinos.alterar');
  const tipos = cadItens('criacao_tipo_solicitacao').filter(t => t.ativo || admCri.destinos.some(d => d.tipo_id === t.id));
  const linhas = [{ id: '', nome: 'Padrão (triagem do Marketing)', ajuda: 'Vale para os tipos sem destino próprio.' }, ...tipos.map(t => ({ id: t.id, nome: t.nome, ativo: t.ativo }))];
  const pessoas = usuarios.filter(u => u.status === 'ativo' && u.recebeAtividades).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const opt = (valor, rotulo, atual) => `<option value="${escaparHtml(valor)}" ${valor === atual ? 'selected' : ''}>${escaparHtml(rotulo)}</option>`;
  const padrao = admCri.destinos.find(d => !d.tipo_id);

  const htmlDestino = l => {
    const d = admCri.destinos.find(x => (x.tipo_id || '') === l.id) || null;
    const projeto = d ? projetos.find(p => p.id === d.projeto_id) : null;
    const pilar = projeto ? projeto.pilares.find(p => p.id === d.pilar_id) : null;
    const resp = d ? (usuarios.find(u => u.id === d.responsavel_id) || {}).nome : '';
    const chave = l.id || 'padrao';
    if (!alterar) {
      return `<tr class="align-top"><td class="p-2 font-bold text-neutral-900">${escaparHtml(l.nome)}</td>
        <td class="p-2" colspan="4">${d ? `${escaparHtml(resp || '—')} · ${escaparHtml(projeto ? projeto.nome : '—')} / ${escaparHtml(pilar ? pilar.nome : '—')}${d.prioridade ? ` · ${escaparHtml(d.prioridade)}` : ''}`
          : `<span class="text-neutral-500">${l.id ? (padrao ? 'Usa o destino padrão' : 'Sem destino') : 'Sem destino padrão'}</span>`}</td></tr>`;
    }
    const projAtual = d ? d.projeto_id : '';
    const projSel = projetos.find(p => p.id === projAtual);
    return `<tr class="align-top" data-destino="${chave}">
      <td class="p-2"><p class="font-bold text-neutral-900">${escaparHtml(l.nome)}${l.ativo === false ? ' <span class="text-[9px] px-1 rounded bg-neutral-200 text-neutral-600">INATIVO</span>' : ''}</p>
        <p class="text-[10px] text-neutral-500">${escaparHtml(l.ajuda || (d ? '' : (padrao ? 'Sem destino próprio: usa o padrão.' : 'Sem destino próprio.')))}</p></td>
      <td class="p-2"><select id="admCriResp_${chave}" aria-label="Responsável: ${escaparHtml(l.nome)}" class="${admCampo} text-xs"><option value="">Selecione...</option>
        ${pessoas.map(u => opt(u.id, u.nome, d ? d.responsavel_id : '')).join('')}</select></td>
      <td class="p-2"><select id="admCriProj_${chave}" aria-label="Projeto: ${escaparHtml(l.nome)}" onchange="admCriTrocarProjeto('${chave}')" class="${admCampo} text-xs"><option value="">Selecione...</option>
        ${projetos.map(p => opt(p.id, p.nome, projAtual)).join('')}</select>
        <select id="admCriPilar_${chave}" aria-label="Pilar: ${escaparHtml(l.nome)}" class="${admCampo} text-xs mt-1"><option value="">Pilar...</option>
        ${(projSel ? projSel.pilares : []).map(p => opt(p.id, p.nome, d ? d.pilar_id : '')).join('')}</select></td>
      <td class="p-2"><select id="admCriPrio_${chave}" aria-label="Prioridade: ${escaparHtml(l.nome)}" class="${admCampo} text-xs"><option value="">Média (padrão)</option>
        ${cadNomes('prioridade').map(n => opt(n, n, d ? (d.prioridade || '') : '')).join('')}</select></td>
      <td class="p-2 whitespace-nowrap space-y-1">
        ${admBtn(d ? 'Salvar' : 'Definir', `admCriSalvarDestino('${l.id}')`, 'bg-red-600 hover:bg-red-700 text-white')}
        ${d ? admBtn(l.id ? 'Usar o padrão' : 'Remover', `admCriRemoverDestino('${d.id}')`, 'border border-neutral-300 text-neutral-700 hover:bg-neutral-100') : ''}</td>
    </tr>`;
  };

  const tarefaDe = id => (typeof tarefas !== 'undefined' ? tarefas : []).find(t => t.id === id);
  const htmlPedido = p => {
    const t = p.tarefa_id ? tarefaDe(p.tarefa_id) : null;
    const resp = t ? (nomesEquipe.get(t.colaboradorId) || (usuarios.find(u => u.id === t.colaboradorId) || {}).nome || '') : '';
    const atividade = p.tarefa_id
      ? (t ? `<button type="button" onclick="abrirDetalheTarefa('${t.id}')" class="text-left hover:underline"><span class="font-bold">${escaparHtml(rotuloStatus(t.status))}</span><br><span class="text-[10px] text-neutral-500">${escaparHtml(resp)}</span></button>`
           : '<span class="text-[10px] text-neutral-500">Atividade criada</span>')
      : `<span class="text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">SEM ATIVIDADE</span>
         ${pode('pedidos_criacao.alterar') ? `<br>${admBtn('Gerar atividade', `admCriGerarAtividade('${p.id}')`, 'mt-1 bg-red-600 hover:bg-red-700 text-white')}` : ''}`;
    return `<tr class="align-top">
      <td class="p-2 whitespace-nowrap"><button type="button" onclick="cfAbrirEscopo('${escaparHtml(p.codigo)}')" class="font-black text-red-700 hover:underline">${escaparHtml(p.codigo)}</button>
        <br><span class="text-[10px] text-neutral-500">${escaparHtml(new Date(p.criado_em).toLocaleDateString('pt-BR'))}${p.origem === 'interno' ? ' · interno' : ''}</span></td>
      <td class="p-2"><p class="font-bold text-neutral-900">${escaparHtml(p.titulo)}</p><p class="text-[10px] text-neutral-500">${escaparHtml(p.tipo_solicitacao)} · ${escaparHtml(p.marca)}</p></td>
      <td class="p-2">${escaparHtml(p.solicitante_nome)}<br><span class="text-[10px] text-neutral-500">${escaparHtml(p.solicitante_departamento)}</span></td>
      <td class="p-2 whitespace-nowrap">${escaparHtml(formatarData(p.data_uso))}${p.data_limite ? `<br><span class="text-[10px] text-neutral-500">arquivo até ${escaparHtml(formatarData(p.data_limite))}</span>` : ''}</td>
      <td class="p-2">${atividade}</td>
    </tr>`;
  };
  const semAtividade = admCri.pedidos.filter(p => !p.tarefa_id).length;

  alvo.innerHTML = `
    <div class="glass-card p-5 rounded-xl border border-neutral-200 space-y-2">
      <div class="flex flex-wrap justify-between items-start gap-3">
        <div>
          <h3 class="text-sm font-black text-neutral-900">Formulário de pedidos de arte e vídeo</h3>
          <p class="text-[11px] text-neutral-500 max-w-2xl">Único para todos os departamentos e sem login. Cada pedido gera uma atividade para o destino abaixo, com o escopo completo anexado.
            As opções dos menus ficam em Cadastros → Pedidos de criação.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          ${admBtn('🔗 Copiar link do formulário', 'admCriCopiarLink()')}
          ${admBtn('🎨 Abrir formulário', 'cfAbrir()', 'bg-red-600 hover:bg-red-700 text-white')}
        </div>
      </div>
      <p class="text-[11px] text-neutral-600 break-all"><span class="font-bold">Link:</span> ${escaparHtml(admCriLink())}</p>
    </div>

    ${verDestinos ? `<div class="glass-card p-5 rounded-xl border border-neutral-200">
      <h3 class="text-sm font-black text-neutral-900">Para quem vai a atividade</h3>
      <p class="text-[11px] text-neutral-500 mb-3">Todo pedido começa na triagem do Marketing: defina o destino padrão para a pessoa da triagem, que confere o pedido e transfere para Design ou Vídeo.
        Se preferir, cada tipo de solicitação pode ir direto para alguém. Sem nenhum destino, o pedido fica salvo sem atividade e a gestão é avisada.</p>
      ${!padrao ? '<p class="mb-3 p-2.5 rounded-lg border border-amber-300 bg-amber-50 text-[11px] font-semibold text-amber-900">Defina o destino padrão para que nenhum pedido fique sem atividade.</p>' : ''}
      <div class="overflow-x-auto"><table class="w-full text-xs">
        <thead class="text-[10px] uppercase text-neutral-500 text-left"><tr><th class="p-2">Tipo de solicitação</th><th class="p-2">Responsável</th><th class="p-2">Projeto e pilar</th><th class="p-2">Prioridade</th><th class="p-2"></th></tr></thead>
        <tbody class="divide-y divide-neutral-100">${linhas.map(htmlDestino).join('')}</tbody>
      </table></div>
      <p class="text-[10px] text-neutral-500 mt-2">A atividade nasce em "A Fazer", com prazo na data limite do arquivo aprovado (ou na data de uso) e o anexo "Escopo do pedido".
        Faltando informação, pause com o motivo "Aguardando informações do solicitante" e registre a pendência.</p>
    </div>` : ''}

    ${pode('pedidos_criacao.ver') ? `<div class="glass-card p-5 rounded-xl border border-neutral-200">
      <div class="flex flex-wrap justify-between items-end gap-2 mb-3">
        <div><h3 class="text-sm font-black text-neutral-900">Pedidos recebidos</h3>
          <p class="text-[11px] text-neutral-500">${admCri.pedidos.length} pedido(s)${semAtividade ? ` · <strong class="text-amber-700">${semAtividade} sem atividade</strong>` : ''}. Clique no código para ver o escopo.</p></div>
        ${admBtn('↻ Atualizar', 'admCri.carregado = false; admRenderizar()')}
      </div>
      <div class="overflow-x-auto"><table class="w-full text-xs">
        <thead class="text-[10px] uppercase text-neutral-500 text-left"><tr><th class="p-2">Código</th><th class="p-2">Pedido</th><th class="p-2">Solicitante</th><th class="p-2">Uso</th><th class="p-2">Atividade</th></tr></thead>
        <tbody class="divide-y divide-neutral-100">${admCri.pedidos.map(htmlPedido).join('') || '<tr><td colspan="5" class="p-4 text-center text-neutral-400">Nenhum pedido recebido ainda.</td></tr>'}</tbody>
      </table></div>
    </div>` : ''}`;
}

function admCriTrocarProjeto(chave) {
  const proj = projetos.find(p => p.id === document.getElementById(`admCriProj_${chave}`).value);
  document.getElementById(`admCriPilar_${chave}`).innerHTML = '<option value="">Pilar...</option>'
    + (proj ? proj.pilares.map(p => `<option value="${escaparHtml(p.id)}">${escaparHtml(p.nome)}</option>`).join('') : '');
}

async function admCriSalvarDestino(tipoId) {
  const chave = tipoId || 'padrao';
  const valor = id => document.getElementById(`admCri${id}_${chave}`).value;
  const registro = { tipo_id: tipoId || null, responsavel_id: valor('Resp'), projeto_id: valor('Proj'), pilar_id: valor('Pilar'), prioridade: valor('Prio') || null };
  if (!registro.responsavel_id || !registro.projeto_id || !registro.pilar_id) {
    notificar('Escolha o responsável, o projeto e o pilar.', 'erro');
    return;
  }
  const atual = admCri.destinos.find(d => (d.tipo_id || '') === (tipoId || ''));
  const { data, error } = atual
    ? await clienteSupabase.from('criacao_destinos').update(registro).eq('id', atual.id).select('id')
    : await clienteSupabase.from('criacao_destinos').insert(registro).select('id');
  if (error || !data || !data.length) { notificar(`Não foi possível salvar: ${error ? mensagemErro(error) : 'sem permissão.'}`, 'erro'); return; }
  notificar('Destino salvo.');
  admCri.carregado = false;
  admRenderizar();
}

async function admCriRemoverDestino(id) {
  const d = admCri.destinos.find(x => x.id === id);
  if (!d) return;
  const r = await abrirDialogo({
    titulo: d.tipo_id ? 'Usar o destino padrão?' : 'Remover o destino padrão?',
    mensagem: d.tipo_id ? 'Os próximos pedidos deste tipo irão para o destino padrão.' : 'Tipos sem destino próprio ficarão sem atividade até um novo destino ser definido.',
    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Confirmar', valor: 'ok', estilo: 'vermelho' }]
  });
  if (r.valor !== 'ok') return;
  const { data, error } = await clienteSupabase.from('criacao_destinos').delete().eq('id', id).select('id');
  if (error || !data || !data.length) { notificar(`Não foi possível remover: ${error ? mensagemErro(error) : 'sem permissão.'}`, 'erro'); return; }
  notificar('Destino removido.');
  admCri.carregado = false;
  admRenderizar();
}

async function admCriGerarAtividade(pedidoId) {
  const { error } = await clienteSupabase.rpc('criacao_gerar_atividade', { p_pedido: pedidoId });
  if (error) { notificar(`Não foi possível gerar a atividade: ${mensagemErro(error)}`, 'erro'); return; }
  notificar('Atividade gerada com o escopo anexado.');
  admCri.carregado = false;
  await recarregarDados();
}

// ---------- 4. Log de auditoria ----------
const ADM_TABELAS = {
  tarefas: 'Atividades', tarefa_anotacoes: 'Anotações das atividades', tarefa_arquivos: 'Arquivos das atividades',
  projetos: 'Projetos', pilares_investimento: 'Pilares', lancamentos_gastos: 'Gastos', realocacoes_orcamento: 'Realocações de verba',
  tipos_gasto: 'Tipos de gasto', projeto_kpis: 'KPIs', kpi_afericoes: 'Aferições de KPI', compras: 'Compras', compra_parcelas: 'Parcelas de compras',
  usuarios: 'Usuários', grupos: 'Grupos', grupo_permissoes: 'Permissões dos grupos', cadastro_opcoes: 'Cadastros',
  campanhas: 'Campanhas de Trade', trade_sla_etapas: 'SLAs de campanhas', trade_sla_tipos: 'SLAs por tipo de ação',
  pedidos_criacao: 'Pedidos de criação', criacao_destinos: 'Destino dos pedidos de criação'
};
const ADM_OPERACOES = {
  INSERT: { rotulo: 'Inclusão', classe: 'bg-emerald-100 text-emerald-800' },
  UPDATE: { rotulo: 'Alteração', classe: 'bg-sky-100 text-sky-800' },
  DELETE: { rotulo: 'Exclusão', classe: 'bg-red-100 text-red-800' }
};
// Campos técnicos que poluem o log (cronômetro, carimbos de data)
const ADM_CAMPOS_OCULTOS = new Set(['atualizado_em', 'sessao_iniciada_em', 'tempo_gasto']);
const ADM_POR_PAGINA = 100;

let admAud = { de: '', ate: '', tabela: '', usuario: '', operacao: '', busca: '', linhas: [], fim: false, carregando: false };

function admRenderAuditoria(alvo) {
  if (!admAud.de) {
    const hoje = new Date();
    const de = new Date(hoje.getTime() - 6 * 86400000);
    admAud.de = dataLocalISO(de);
    admAud.ate = dataLocalISO(hoje);
  }
  const pessoas = [...usuarios].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const opt = (v, r, atual) => `<option value="${v}" ${v === atual ? 'selected' : ''}>${escaparHtml(r)}</option>`;
  alvo.innerHTML = `
    <div class="glass-card p-5 rounded-xl border border-neutral-200 space-y-4">
      <div>
        <h3 class="text-sm font-black text-neutral-900">Log de auditoria</h3>
        <p class="text-[11px] text-neutral-500">Registro automático de toda inclusão, alteração e exclusão feita na ferramenta: quem fez, quando e o que mudou.</p>
      </div>
      <form onsubmit="event.preventDefault(); admAudBuscar()" class="grid grid-cols-2 md:grid-cols-6 gap-2 text-xs items-end">
        <div><label for="admAudDe" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">De</label><input id="admAudDe" type="date" value="${admAud.de}" class="${admCampo} text-xs"></div>
        <div><label for="admAudAte" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">Até</label><input id="admAudAte" type="date" value="${admAud.ate}" class="${admCampo} text-xs"></div>
        <div><label for="admAudTabela" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">Área</label><select id="admAudTabela" class="${admCampo} text-xs">
          <option value="">Todas</option>${Object.entries(ADM_TABELAS).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')).map(([k, r]) => opt(k, r, admAud.tabela)).join('')}</select></div>
        <div><label for="admAudUsuario" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">Quem</label><select id="admAudUsuario" class="${admCampo} text-xs">
          <option value="">Todos</option>${pessoas.map(u => opt(u.id, u.nome, admAud.usuario)).join('')}</select></div>
        <div><label for="admAudOperacao" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">Ação</label><select id="admAudOperacao" class="${admCampo} text-xs">
          <option value="">Todas</option>${Object.entries(ADM_OPERACOES).map(([k, o]) => opt(k, o.rotulo, admAud.operacao)).join('')}</select></div>
        <div><label for="admAudBusca" class="block text-[10px] font-bold uppercase text-neutral-600 mb-1">Buscar</label><input id="admAudBusca" type="search" value="${escaparHtml(admAud.busca)}" placeholder="Registro ou pessoa" class="${admCampo} text-xs"></div>
        <div class="col-span-2 md:col-span-6 flex flex-wrap gap-2 justify-end">
          <button type="button" onclick="admAudExportar()" class="px-3 py-1.5 border border-neutral-300 rounded font-bold hover:bg-neutral-100">⬇ Exportar CSV</button>
          <button type="submit" class="px-4 py-1.5 bg-black text-white rounded font-bold">Filtrar</button>
        </div>
      </form>
      <div id="admAudLista"><p class="text-xs text-neutral-400">Carregando...</p></div>
    </div>`;
  admAudBuscar();
}

function admAudLerFiltros() {
  const v = id => (document.getElementById(id) || {}).value || '';
  Object.assign(admAud, { de: v('admAudDe'), ate: v('admAudAte'), tabela: v('admAudTabela'), usuario: v('admAudUsuario'), operacao: v('admAudOperacao'), busca: v('admAudBusca').trim() });
}

async function admAudBuscar(mais = false) {
  if (admAud.carregando) return;
  if (!mais) { admAudLerFiltros(); admAud.linhas = []; admAud.fim = false; }
  admAud.carregando = true;
  let q = clienteSupabase.from('auditoria').select('*').order('ocorrido_em', { ascending: false }).order('id', { ascending: false });
  if (admAud.de) q = q.gte('ocorrido_em', new Date(`${admAud.de}T00:00:00`).toISOString());
  if (admAud.ate) q = q.lt('ocorrido_em', new Date(new Date(`${admAud.ate}T00:00:00`).getTime() + 86400000).toISOString());
  if (admAud.tabela) q = q.eq('tabela', admAud.tabela);
  if (admAud.usuario) q = q.eq('usuario_id', admAud.usuario);
  if (admAud.operacao) q = q.eq('operacao', admAud.operacao);
  const busca = admAud.busca.replace(/[,()%*\\]/g, ' ').trim();
  if (busca) q = q.or(`descricao.ilike.*${busca}*,usuario_nome.ilike.*${busca}*`);
  const { data, error } = await q.range(admAud.linhas.length, admAud.linhas.length + ADM_POR_PAGINA - 1);
  admAud.carregando = false;
  const alvo = document.getElementById('admAudLista');
  if (!alvo) return;
  if (error) { alvo.innerHTML = `<p class="text-xs text-red-700">Não foi possível carregar o log: ${escaparHtml(mensagemErro(error))}</p>`; return; }
  admAud.linhas.push(...(data || []));
  admAud.fim = (data || []).length < ADM_POR_PAGINA;
  admAudDesenhar();
}

// Mostra nomes no lugar de ids conhecidos
function admNomeDeId(campo, valor) {
  if (typeof valor !== 'string' || !/^[0-9a-f-]{36}$/i.test(valor)) return null;
  const achar = (lista, id) => { const x = lista.find(i => i.id === id); return x ? (x.nome || x.titulo) : null; };
  if (/colaborador|usuario|autor|criado_por|responsavel|_por$/.test(campo)) return achar(usuarios, valor);
  if (campo === 'projeto_id') return achar(projetos, valor);
  if (/pilar/.test(campo)) { for (const p of projetos) { const pil = p.pilares.find(x => x.id === valor); if (pil) return `${p.nome} / ${pil.nome}`; } return null; }
  if (campo === 'grupo_id') return achar(admGrupos, valor);
  if (/tarefa/.test(campo)) return achar(tarefas, valor);
  if (campo === 'tipo_gasto_id') return achar(tiposGasto, valor);
  return achar(usuarios, valor) || achar(projetos, valor) || achar(tarefas, valor) || achar(admGrupos, valor);
}

function admFmtValor(campo, valor) {
  if (valor === null || valor === undefined || valor === '') return '<span class="text-neutral-400">vazio</span>';
  const nome = admNomeDeId(campo, valor);
  if (nome) return escaparHtml(nome);
  if (typeof valor === 'boolean') return valor ? 'sim' : 'não';
  if (typeof valor === 'object') return `<code class="text-[10px]">${escaparHtml(JSON.stringify(valor))}</code>`;
  if (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(valor)) return escaparHtml(fmtDataHora(valor));
  const texto = String(valor);
  return escaparHtml(texto.length > 200 ? texto.slice(0, 200) + '…' : texto);
}

function admAudDetalhe(l) {
  const campos = l.operacao === 'UPDATE' ? Object.keys(l.depois || {}) : Object.keys((l.operacao === 'DELETE' ? l.antes : l.depois) || {});
  const visiveis = campos.filter(c => !ADM_CAMPOS_OCULTOS.has(c) && c !== 'id');
  if (!visiveis.length) return '<span class="text-neutral-400">Somente campos técnicos (cronômetro/data de atualização).</span>';
  return `<div class="grid gap-0.5">${visiveis.map(c => l.operacao === 'UPDATE'
    ? `<div><span class="font-bold text-neutral-700">${escaparHtml(c)}:</span> <span class="line-through text-neutral-500">${admFmtValor(c, (l.antes || {})[c])}</span> → <span class="text-neutral-900">${admFmtValor(c, l.depois[c])}</span></div>`
    : `<div><span class="font-bold text-neutral-700">${escaparHtml(c)}:</span> ${admFmtValor(c, (l.operacao === 'DELETE' ? l.antes : l.depois)[c])}</div>`).join('')}</div>`;
}

function admAudDesenhar() {
  const alvo = document.getElementById('admAudLista');
  if (!alvo) return;
  if (!admAud.linhas.length) { alvo.innerHTML = '<p class="text-xs text-neutral-400 text-center py-6">Nenhum registro no período e filtros escolhidos.</p>'; return; }
  alvo.innerHTML = `
    <div class="overflow-x-auto custom-scrollbar">
      <table class="w-full text-left text-[11px]">
        <thead class="text-[10px] uppercase text-neutral-500 border-b border-neutral-200">
          <tr><th class="p-2">Quando</th><th class="p-2">Quem</th><th class="p-2">Ação</th><th class="p-2">Área</th><th class="p-2">Registro</th><th class="p-2">Detalhes</th></tr>
        </thead>
        <tbody class="divide-y divide-neutral-100 align-top">
          ${admAud.linhas.map((l, i) => {
            const op = ADM_OPERACOES[l.operacao] || { rotulo: l.operacao, classe: 'bg-neutral-100' };
            return `<tr>
              <td class="p-2 whitespace-nowrap">${fmtDataHora(l.ocorrido_em)}</td>
              <td class="p-2 font-bold text-neutral-900">${escaparHtml(l.usuario_nome || '—')}</td>
              <td class="p-2"><span class="px-1.5 py-0.5 rounded font-black text-[10px] ${op.classe}">${op.rotulo}</span></td>
              <td class="p-2 whitespace-nowrap">${escaparHtml(ADM_TABELAS[l.tabela] || l.tabela)}</td>
              <td class="p-2 break-words max-w-[16rem]">${escaparHtml(l.descricao || admNomeDeId('', l.registro_id) || l.registro_id || '—')}</td>
              <td class="p-2"><details><summary class="cursor-pointer text-red-700 font-bold">ver</summary><div class="mt-1 text-[11px] break-words max-w-[32rem]">${admAudDetalhe(l)}</div></details></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    <div class="flex justify-between items-center mt-3 text-[11px] text-neutral-500">
      <span>${admAud.linhas.length} registro(s) carregado(s)</span>
      ${admAud.fim ? '' : '<button type="button" onclick="admAudBuscar(true)" class="px-3 py-1.5 border border-neutral-300 rounded font-bold text-neutral-800 hover:bg-neutral-100">Carregar mais</button>'}
    </div>`;
}

function admAudExportar() {
  if (!admAud.linhas.length) { notificar('Nada para exportar com os filtros atuais.', 'erro'); return; }
  const cel = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const resumo = l => {
    const obj = l.operacao === 'DELETE' ? l.antes : l.depois;
    return Object.keys(obj || {}).filter(c => !ADM_CAMPOS_OCULTOS.has(c)).map(c => l.operacao === 'UPDATE'
      ? `${c}: ${JSON.stringify((l.antes || {})[c])} → ${JSON.stringify(l.depois[c])}`
      : `${c}: ${JSON.stringify(obj[c])}`).join(' | ');
  };
  const linhas = [['Quando', 'Quem', 'Ação', 'Área', 'Registro', 'Detalhes'].map(cel).join(';')]
    .concat(admAud.linhas.map(l => [fmtDataHora(l.ocorrido_em), l.usuario_nome, (ADM_OPERACOES[l.operacao] || {}).rotulo || l.operacao,
      ADM_TABELAS[l.tabela] || l.tabela, l.descricao || l.registro_id, resumo(l)].map(cel).join(';')));
  const blob = new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `auditoria_${admAud.de}_a_${admAud.ate}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
