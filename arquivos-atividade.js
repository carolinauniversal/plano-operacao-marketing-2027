// Links de arquivos das atividades (OneDrive/SharePoint) para análise e aprovação.
// Os arquivos ficam no OneDrive corporativo; o sistema guarda o link, o nome e quem adicionou.
// Usa as globais de index.html: tarefas, usuarioLogado, clienteSupabase, abrirDialogo, notificar...

let arquivosTarefas = [];

async function arqCarregar() {
  const { data, error } = await clienteSupabase.from('tarefa_arquivos')
    .select('id,tarefa_id,titulo,url,adicionado_por,adicionado_por_nome,criado_em');
  // Sem a tabela (ou sem permissão) o restante do sistema segue funcionando
  arquivosTarefas = error ? [] : (data || []);
}

const arquivosDe = id => arquivosTarefas.filter(a => a.tarefa_id === id)
  .sort((a, b) => Date.parse(b.criado_em) - Date.parse(a.criado_em));

// Mesma validação do banco: só https (bloqueia "javascript:" e afins)
const arqUrlValida = url => /^https:\/\/\S+$/.test(url) && url.length <= 2000;

function arqOrigem(url) {
  try {
    const h = new URL(url).hostname.toLowerCase();
    if (h === '1drv.ms' || h.endsWith('onedrive.live.com') || h.includes('-my.sharepoint.com')) return 'OneDrive';
    if (h.endsWith('sharepoint.com')) return 'SharePoint';
    return h.replace(/^www\./, '');
  } catch (e) { return 'link'; }
}

function arqPodeAdicionar(t) {
  if (!usuarioLogado) return false;
  if (pode('atividades_equipe.alterar')) return true;
  if (!pode('atividades.receber')) return false;
  const job = typeof jobDe === 'function' ? jobDe(t) : t;
  return t.colaboradorId === usuarioLogado.id || (job && typeof participaDoJob === 'function' && participaDoJob(job));
}
const arqPodeRemover = a => !!usuarioLogado && (pode('atividades_equipe.alterar') || a.adicionado_por === usuarioLogado.id);

function arqLink(a, classe = '') {
  return `<a href="${escaparHtml(a.url)}" target="_blank" rel="noopener noreferrer" class="${classe}">${escaparHtml(a.titulo)} ↗</a>`;
}

// Cards (Kanban): atalho para abrir o arquivo mais recente
function htmlChipArquivos(t) {
  const lista = arquivosDe(t.id);
  if (!lista.length) return '';
  const destaque = t.status === 'Aprovação';
  return `<div class="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
    <a href="${escaparHtml(lista[0].url)}" target="_blank" rel="noopener noreferrer" title="${escaparHtml(lista[0].titulo)} (${arqOrigem(lista[0].url)})"
      class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${destaque ? 'bg-amber-50 border-amber-400 text-amber-900' : 'bg-sky-50 border-sky-200 text-sky-800'} hover:underline">📎 ${destaque ? 'Abrir arquivo para análise' : 'Abrir arquivo'} ↗</a>
    ${lista.length > 1 ? `<button type="button" onclick="abrirDetalheTarefa('${t.id}')" class="text-neutral-500 hover:text-red-600 hover:underline">+${lista.length - 1} arquivo(s)</button>` : ''}
  </div>`;
}

// Detalhe da atividade
function htmlArquivosDetalhe(t) {
  const lista = arquivosDe(t.id);
  const pode = arqPodeAdicionar(t);
  if (!lista.length && !pode) return '';
  const itens = lista.map((a, i) => `
    <li class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
      <div class="min-w-0">
        ${arqLink(a, 'text-xs font-bold text-sky-800 hover:underline break-words')}
        ${i === 0 && lista.length > 1 ? '<span class="ml-1 text-[9px] font-black uppercase px-1 rounded bg-sky-100 text-sky-800">mais recente</span>' : ''}
        <p class="text-[10px] text-neutral-500">${arqOrigem(a.url)} · ${escaparHtml(a.adicionado_por_nome)} · ${fmtDataHora(a.criado_em)}</p>
      </div>
      <span class="flex items-center gap-2 shrink-0">
        <button type="button" onclick="arqCopiar('${a.id}')" class="text-[10px] font-bold text-neutral-600 hover:underline">Copiar link</button>
        ${arqPodeRemover(a) ? `<button type="button" onclick="arqRemover('${a.id}')" class="text-[10px] font-bold text-red-600 hover:underline">Remover</button>` : ''}
      </span>
    </li>`).join('');
  const campo = 'border border-neutral-300 rounded p-2 text-xs outline-none focus:ring-2 focus:ring-red-600 min-w-0';
  return `
    <div class="rounded-lg border border-sky-200 bg-white p-3 space-y-2">
      <div class="flex flex-wrap justify-between items-baseline gap-2">
        <h4 class="text-xs font-black uppercase text-neutral-800">Arquivos para aprovação</h4>
        <span class="text-[10px] text-neutral-500">${lista.length ? `${lista.length} link(s)` : 'nenhum link ainda'}</span>
      </div>
      ${lista.length ? `<ul class="divide-y divide-neutral-100">${itens}</ul>` : ''}
      ${pode ? `
        <form onsubmit="arqAdicionar(event, '${t.id}')" class="grid grid-cols-1 sm:grid-cols-[1fr_2fr_auto] gap-2 pt-1">
          <label class="sr-only" for="arqTitulo">Nome do arquivo</label>
          <input id="arqTitulo" type="text" maxlength="200" placeholder="Nome (ex.: Banner v2)" class="${campo}">
          <label class="sr-only" for="arqUrl">Link do arquivo</label>
          <input id="arqUrl" type="url" required placeholder="Cole o link de compartilhamento do OneDrive" class="${campo}">
          <button type="submit" class="px-3 py-1.5 bg-black hover:bg-neutral-800 text-white rounded text-xs font-bold whitespace-nowrap">Adicionar link</button>
        </form>
        <p class="text-[10px] text-neutral-500">No OneDrive: clique em <strong>Compartilhar → Copiar link</strong>, com acesso para pessoas da empresa, e cole aqui.</p>` : ''}
    </div>`;
}

async function arqGravar(tarefaId, titulo, url) {
  const { error } = await clienteSupabase.rpc('adicionar_arquivo_tarefa', { p_tarefa_id: tarefaId, p_titulo: titulo, p_url: url });
  if (error) { notificar(`Não foi possível adicionar o link: ${mensagemErro(error)}`, 'erro'); return false; }
  await arqCarregar();
  return true;
}

async function arqAdicionar(e, tarefaId) {
  e.preventDefault();
  const url = document.getElementById('arqUrl').value.trim();
  const titulo = document.getElementById('arqTitulo').value.trim();
  if (!arqUrlValida(url)) { notificar('Cole um link válido, começando com https://.', 'erro'); return; }
  await comBotaoOcupado(e, async () => {
    if (!(await arqGravar(tarefaId, titulo || 'Arquivo', url))) return;
    notificar('Link do arquivo adicionado.');
    if (typeof renderizarKanbanGeral === 'function' && usuarioLogado) renderizarKanbanGeral();
    if (tarefaDetalheAbertaId === tarefaId) await abrirDetalheTarefa(tarefaId);
  });
}

async function arqRemover(id) {
  const a = arquivosTarefas.find(x => x.id === id);
  if (!a) return;
  const r = await abrirDialogo({
    titulo: 'Remover link do arquivo?',
    mensagem: `"${a.titulo}" deixa de aparecer na atividade. O arquivo continua no OneDrive.`,
    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Remover', valor: 'ok', estilo: 'vermelho' }]
  });
  if (r.valor !== 'ok') return;
  const { error } = await clienteSupabase.rpc('remover_arquivo_tarefa', { p_arquivo_id: id });
  if (error) { notificar(`Não foi possível remover: ${mensagemErro(error)}`, 'erro'); return; }
  await arqCarregar();
  notificar('Link removido.');
  renderizarKanbanGeral();
  if (tarefaDetalheAbertaId === a.tarefa_id) await abrirDetalheTarefa(a.tarefa_id);
}

async function arqCopiar(id) {
  const a = arquivosTarefas.find(x => x.id === id);
  if (!a) return;
  try { await navigator.clipboard.writeText(a.url); notificar('Link copiado.'); }
  catch (e) { notificar('Não foi possível copiar. Abra o arquivo e copie o endereço.', 'erro'); }
}

// Antes de enviar para aprovação sem nenhum arquivo: pede o link (pode seguir sem)
// Retorna false se a pessoa cancelou
async function arqPedirAntesDaAprovacao(t) {
  if (arquivosDe(t.id).length) return true;
  while (true) {
    const r = await abrirDialogo({
      titulo: 'Link do arquivo para a gestão analisar',
      mensagem: `"${t.titulo}" ainda não tem arquivo anexado.\nCole o link do OneDrive (Compartilhar → Copiar link) para a gestão abrir e aprovar. Se não houver arquivo, envie sem link.`,
      campoTexto: { rotulo: 'Link do arquivo (https://...)', placeholder: 'https://...sharepoint.com/...' },
      botoes: [
        { rotulo: 'Cancelar', valor: null },
        { rotulo: 'Enviar sem arquivo', valor: 'sem' },
        { rotulo: 'Adicionar e enviar', valor: 'com', estilo: 'ambar' }
      ]
    });
    if (r.valor === null) return false;
    if (r.valor === 'sem') return true;
    const url = r.texto.trim();
    if (!arqUrlValida(url)) { notificar('Cole um link válido, começando com https://.', 'erro'); continue; }
    if (await arqGravar(t.id, 'Arquivo para aprovação', url)) return true;
  }
}
