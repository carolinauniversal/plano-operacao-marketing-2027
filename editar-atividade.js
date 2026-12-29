// ===== EDIÇÃO DE ATIVIDADES =====
// Quem pode: o responsável com "Alterar as próprias atividades" ou quem tem
// "Alterar atividades de outras pessoas". O banco (editar_tarefa) confere as mesmas regras
// e registra no histórico da atividade o que mudou e quem mudou.

let edtTarefaId = null;

function edtGarantirModal() {
  if (document.getElementById('modalEditarTarefa')) return;
  document.body.insertAdjacentHTML('beforeend', `
  <div id="modalEditarTarefa" class="fixed inset-0 bg-black bg-opacity-70 backdrop-blur-sm hidden z-[55] flex items-center justify-center p-4">
    <div class="bg-white rounded-xl max-w-lg w-full p-6 shadow-2xl border-t-4 border-red-600 max-h-[92vh] overflow-y-auto custom-scrollbar">
      <h3 class="text-base font-black text-neutral-900">Editar atividade</h3>
      <p id="edtSubtitulo" class="text-xs text-neutral-500 mb-4"></p>
      <form onsubmit="edtSalvar(event)" class="space-y-3 text-xs">
        <div>
          <label for="edtTitulo" class="block font-bold uppercase text-neutral-700 mb-1">Título *</label>
          <input id="edtTitulo" required maxlength="160" class="w-full border border-neutral-300 rounded p-2 outline-none focus:ring-2 focus:ring-red-600">
        </div>
        <div>
          <label for="edtDescricao" class="block font-bold uppercase text-neutral-700 mb-1">Descrição</label>
          <textarea id="edtDescricao" rows="3" maxlength="4000" class="w-full border border-neutral-300 rounded p-2 outline-none focus:ring-2 focus:ring-red-600"></textarea>
        </div>
        <div id="edtBlocoProjeto" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label for="edtProjeto" class="block font-bold uppercase text-neutral-700 mb-1">Projeto *</label>
            <select id="edtProjeto" onchange="edtPreencherPilares()" class="w-full border border-neutral-300 rounded p-2 outline-none focus:ring-2 focus:ring-red-600"></select>
          </div>
          <div>
            <label for="edtPilar" class="block font-bold uppercase text-neutral-700 mb-1">Frente de Trabalho *</label>
            <select id="edtPilar" class="w-full border border-neutral-300 rounded p-2 outline-none focus:ring-2 focus:ring-red-600"></select>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label for="edtPrioridade" class="block font-bold uppercase text-neutral-700 mb-1">Prioridade *</label>
            <select id="edtPrioridade" required class="w-full border border-neutral-300 rounded p-2 outline-none focus:ring-2 focus:ring-red-600"></select>
          </div>
          <div id="edtBlocoHoras">
            <label for="edtHoras" class="block font-bold uppercase text-neutral-700 mb-1">Horas previstas *</label>
            <input id="edtHoras" type="number" min="0.25" max="10000" step="0.25" class="w-full border border-neutral-300 rounded p-2 outline-none focus:ring-2 focus:ring-red-600">
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label for="edtInicio" class="block font-bold uppercase text-neutral-700 mb-1">Início previsto *</label>
            <input id="edtInicio" type="datetime-local" required class="w-full border border-neutral-300 rounded p-2 outline-none focus:ring-2 focus:ring-red-600">
          </div>
          <div>
            <label for="edtTermino" class="block font-bold uppercase text-neutral-700 mb-1">Término previsto *</label>
            <input id="edtTermino" type="datetime-local" required class="w-full border border-neutral-300 rounded p-2 outline-none focus:ring-2 focus:ring-red-600">
          </div>
        </div>
        <p class="text-[11px] text-neutral-500">A alteração fica registrada no histórico da atividade${'' /* e no log de auditoria */}.</p>
        <div class="flex justify-end gap-2 pt-3 border-t">
          <button type="button" onclick="edtFechar()" class="px-3 py-1.5 border rounded font-bold">Cancelar</button>
          <button type="submit" class="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded font-black">Salvar alterações</button>
        </div>
      </form>
    </div>
  </div>`);
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && !document.getElementById('modalEditarTarefa').classList.contains('hidden')
        && document.getElementById('modalDialogo').classList.contains('hidden')) edtFechar();
  });
}

// ISO → valor de <input type="datetime-local"> no horário local
function edtParaCampo(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function edtPreencherPilares(pilarId) {
  const projeto = projetos.find(p => p.id === document.getElementById('edtProjeto').value);
  const sel = document.getElementById('edtPilar');
  sel.innerHTML = '<option value="">Selecione a frente de trabalho...</option>' +
    (projeto ? projeto.pilares.map(p => `<option value="${p.id}">${escaparHtml(p.nome)}</option>`).join('') : '');
  if (pilarId) sel.value = pilarId;
}

function abrirEdicaoTarefa(id) {
  const t = tarefas.find(x => x.id === id);
  if (!t) return;
  if (!podeAlterarTarefa(t)) {
    notificar(t.status === 'Concluído' ? 'Atividades concluídas não podem ser editadas.' : 'Seu grupo não tem permissão para editar esta atividade.', 'erro');
    return;
  }
  edtGarantirModal();
  edtTarefaId = id;
  const principal = !t.tarefaPaiId;
  document.getElementById('edtSubtitulo').textContent = ehDeTerceiro(t)
    ? `Responsável: ${nomeUsuario(t.colaboradorId)} · a edição será registrada em seu nome.`
    : (principal ? 'Atividade principal' : 'Subatividade (projeto, frente de trabalho e horas seguem a atividade principal)');
  document.getElementById('edtTitulo').value = t.titulo || '';
  document.getElementById('edtDescricao').value = t.descricao || '';

  // Prioridades ativas do cadastro; mantém a atual mesmo se tiver sido desativada
  const prios = Object.keys(CORES_PRIORIDADE);
  if (t.prioridade && !prios.includes(t.prioridade)) prios.push(t.prioridade);
  document.getElementById('edtPrioridade').innerHTML = prios.map(n => `<option value="${escaparHtml(n)}">${escaparHtml(n)}</option>`).join('');
  document.getElementById('edtPrioridade').value = t.prioridade || prioridadePadrao();

  document.getElementById('edtBlocoProjeto').classList.toggle('hidden', !principal);
  if (principal) {
    document.getElementById('edtProjeto').innerHTML = projetos.map(p => `<option value="${p.id}">${escaparHtml(p.nome)}</option>`).join('');
    document.getElementById('edtProjeto').value = t.projetoId;
    edtPreencherPilares(t.pilarId);
  }
  const horas = principal && veHorasPrevistas();
  document.getElementById('edtBlocoHoras').classList.toggle('hidden', !horas);
  document.getElementById('edtHoras').required = horas;
  document.getElementById('edtHoras').value = t.tempo_estimado || '';

  document.getElementById('edtInicio').value = edtParaCampo(t.previsaoInicio);
  document.getElementById('edtTermino').value = edtParaCampo(t.previsaoTermino || `${t.prazo}T18:00`);
  document.getElementById('modalEditarTarefa').classList.remove('hidden');
  document.getElementById('edtTitulo').focus();
}

function edtFechar() {
  edtTarefaId = null;
  const m = document.getElementById('modalEditarTarefa');
  if (m) m.classList.add('hidden');
}

async function edtSalvar(e) {
  e.preventDefault();
  const t = tarefas.find(x => x.id === edtTarefaId);
  if (!t) { edtFechar(); return; }
  const v = id => document.getElementById(id).value;
  const dados = {};
  const titulo = v('edtTitulo').trim();
  const descricao = v('edtDescricao').trim();
  if (titulo !== (t.titulo || '')) dados.titulo = titulo;
  if (descricao !== (t.descricao || '')) dados.descricao = descricao;
  if (v('edtPrioridade') !== (t.prioridade || '')) dados.prioridade = v('edtPrioridade');

  const ini = v('edtInicio'), fim = v('edtTermino');
  if (!ini || !fim || new Date(fim) <= new Date(ini)) {
    notificar('A previsão de término precisa ser depois da previsão de início.', 'erro');
    return;
  }
  if (ini !== edtParaCampo(t.previsaoInicio) || fim !== edtParaCampo(t.previsaoTermino)) {
    dados.previsao_inicio = new Date(ini).toISOString();
    dados.previsao_termino = new Date(fim).toISOString();
  }
  if (!t.tarefaPaiId) {
    if (v('edtProjeto') !== t.projetoId || v('edtPilar') !== t.pilarId) {
      if (!v('edtPilar')) { notificar('Selecione a frente de trabalho.', 'erro'); return; }
      dados.projeto_id = v('edtProjeto');
      dados.pilar_id = v('edtPilar');
    }
    if (veHorasPrevistas()) {
      const horas = parseFloat(v('edtHoras'));
      if (!(horas > 0)) { notificar('Informe as horas previstas.', 'erro'); return; }
      if (Math.abs(horas - Number(t.tempo_estimado || 0)) > 0.0001) dados.tempo_estimado = horas;
    }
  }
  if (Object.keys(dados).length === 0) { notificar('Nenhuma alteração para salvar.'); edtFechar(); return; }

  await comBotaoOcupado(e, async () => {
    const { error } = await clienteSupabase.rpc('editar_tarefa', { p_tarefa_id: t.id, p_dados: dados });
    if (error) { notificar(`Não foi possível salvar: ${mensagemErro(error)}`, 'erro'); return; }
    edtFechar();
    notificar('Atividade atualizada.');
    await recarregarDados();
    if (tarefaDetalheAbertaId) await abrirDetalheTarefa(tarefaDetalheAbertaId);
  });
}
