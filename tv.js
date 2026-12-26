// =============================================================================
// PAINEL DA TV (tela cheia, sem menus) — permissão painel_tv.ver
// O grupo "Acesso Dashboard" só tem esta permissão: ao entrar, vai direto para cá.
// Quem tem outras telas (ex.: administração) abre pelo menu "Modo TV".
// Tudo numa tela só, sem rolagem: números do dia, agenda por pessoa (atrasadas,
// hoje e os próximos dias úteis), atrasos por pessoa e projetos em andamento.
// Dados: rpc painel_tv_dados a cada 30 s; relógio e cronômetros a cada segundo.
// =============================================================================

const TV_INTERVALO = 30000;
const TV_FUSO = 'America/Sao_Paulo';
const TV_DIAS_FRENTE = 3; // dias úteis depois de hoje na agenda
const TV_STATUS = {
  'A Fazer': { rotulo: 'A fazer', classe: 'fazer', cor: '#a1a1aa' },
  'Em Produção': { rotulo: 'Em produção', classe: 'producao', cor: '#ef4444' },
  'Em Pausa': { rotulo: 'Em pausa', classe: 'pausa', cor: '#52525b' },
  'Aprovação': { rotulo: 'Em aprovação', classe: 'aprovacao', cor: '#f59e0b' },
  'Concluído': { rotulo: 'Concluída', classe: 'concluido', cor: '#10b981' }
};
const TV_ORDEM_PRIORIDADE = { 'Urgente': 0, 'Alta': 1, 'Média': 2, 'Baixa': 3 };

const tv = {
  aberto: false, somente: false, dados: null, erro: '', atualizadoEm: 0, desvio: 0, hoje: '',
  timerDados: null, timerRelogio: null, timerCursor: null, timerSair: null, wake: null, carregando: false
};

// Só o painel: tem a permissão e nenhuma outra tela do menu
function tvSomente() {
  return pode('painel_tv.ver') && !Object.keys(ABAS_MENU).some(abaPermitida);
}

function tvAgora() { return Date.now() + tv.desvio; }
function tvDiaBR(iso) { return iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: TV_FUSO }) : null; }
function tvSomarDias(dia, n) {
  const d = new Date(dia + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function tvDiaSemana(dia) { return new Date(dia + 'T12:00:00Z').getUTCDay(); }
function tvRotuloDia(dia, curto = false) {
  const d = new Date(dia + 'T12:00:00Z');
  const sem = d.toLocaleDateString('pt-BR', { weekday: curto ? 'short' : 'long', timeZone: 'UTC' }).replace('.', '');
  return { semana: sem, data: d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' }) };
}
function tvIniciais(nome) {
  const p = String(nome || '?').trim().split(/\s+/);
  return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}
function tvNomeCurto(nome) {
  const p = String(nome || '').trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1]}` : (p[0] || '—');
}
function tvCronometro(desdeISO) {
  const s = Math.max(0, Math.floor((tvAgora() - Date.parse(desdeISO)) / 1000));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map(n => String(n).padStart(2, '0')).join(':');
}
function tvEsc(v) { return escaparHtml(v == null ? '' : String(v)); }

// ---------------------------------------------------------------------------
// Abrir / fechar
// ---------------------------------------------------------------------------
function tvAbrir(somente = false) {
  tv.somente = !!somente;
  if (!tv.aberto) {
    tv.aberto = true;
    tvInjetarEstilo();
    const raiz = document.createElement('div');
    raiz.id = 'tvPainel';
    raiz.setAttribute('role', 'region');
    raiz.setAttribute('aria-label', 'Painel de atividades da equipe');
    // Posição fixa por estilo próprio (não usa as classes de janela do app, que pausam a atualização)
    raiz.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:80;';
    document.body.appendChild(raiz);
    document.body.classList.add('tv-ativo');
    document.addEventListener('keydown', tvTecla);
    document.addEventListener('mousemove', tvMostrarCursor);
    document.addEventListener('visibilitychange', tvVisibilidade);
    window.addEventListener('resize', tvRedimensionar);
    document.addEventListener('fullscreenchange', tvAtualizarBotaoTela);
    tv.timerRelogio = setInterval(tvTique, 1000);
    tv.timerDados = setInterval(tvCarregar, TV_INTERVALO);
    tvMostrarCursor();
    tvPedirTelaAcesa();
  }
  tvDesenhar();
  tvCarregar();
}

function tvFechar() {
  if (!tv.aberto) return;
  tv.aberto = false;
  tv.animou = false;
  clearInterval(tv.timerRelogio); clearInterval(tv.timerDados); clearTimeout(tv.timerCursor); clearTimeout(tv.timerSair);
  document.removeEventListener('keydown', tvTecla);
  document.removeEventListener('mousemove', tvMostrarCursor);
  document.removeEventListener('visibilitychange', tvVisibilidade);
  window.removeEventListener('resize', tvRedimensionar);
  document.removeEventListener('fullscreenchange', tvAtualizarBotaoTela);
  if (tv.wake) { tv.wake.release().catch(() => { }); tv.wake = null; }
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => { });
  const raiz = document.getElementById('tvPainel');
  if (raiz) raiz.remove();
  document.body.classList.remove('tv-ativo');
  tv.dados = null; tv.erro = ''; tv.hoje = '';
}

function tvTecla(e) {
  if (e.key === 'Escape' && !tv.somente && !document.fullscreenElement) tvFechar();
  if (e.key === 'f' || e.key === 'F') tvAlternarTelaCheia();
}

function tvVisibilidade() {
  if (document.visibilityState === 'visible' && tv.aberto) { tvPedirTelaAcesa(); tvCarregar(); }
}

let tvTimerResize = null;
function tvRedimensionar() {
  clearTimeout(tvTimerResize);
  tvTimerResize = setTimeout(() => { if (tv.aberto) tvDesenhar(); }, 150);
}

// Esconde o cursor e os botões depois de alguns segundos parado
function tvMostrarCursor() {
  const raiz = document.getElementById('tvPainel');
  if (!raiz) return;
  raiz.classList.remove('tv-ocioso');
  clearTimeout(tv.timerCursor);
  tv.timerCursor = setTimeout(() => { const r = document.getElementById('tvPainel'); if (r) r.classList.add('tv-ocioso'); }, 4000);
}

async function tvPedirTelaAcesa() {
  try {
    if (navigator.wakeLock && document.visibilityState === 'visible' && !tv.wake) {
      tv.wake = await navigator.wakeLock.request('screen');
      tv.wake.addEventListener('release', () => { tv.wake = null; });
    }
  } catch (e) { tv.wake = null; }
}

function tvAlternarTelaCheia() {
  if (document.fullscreenElement) { if (document.exitFullscreen) document.exitFullscreen().catch(() => { }); }
  else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => { });
}
function tvAtualizarBotaoTela() {
  const b = document.getElementById('tvBtnTela');
  if (b) b.textContent = document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia';
}

// Sair: para o grupo da TV encerra a sessão (pede confirmação com um segundo clique)
function tvSair() {
  if (!tv.somente) { tvFechar(); return; }
  const b = document.getElementById('tvBtnSair');
  if (b && !b.dataset.confirmar) {
    b.dataset.confirmar = '1';
    b.textContent = 'Clique de novo para sair';
    clearTimeout(tv.timerSair);
    tv.timerSair = setTimeout(() => { if (b) { delete b.dataset.confirmar; b.textContent = 'Sair'; } }, 4000);
    return;
  }
  executarLogout();
}

// ---------------------------------------------------------------------------
// Dados
// ---------------------------------------------------------------------------
async function tvCarregar() {
  if (tv.carregando || !tv.aberto) return;
  tv.carregando = true;
  try {
    const { data, error } = await clienteSupabase.rpc('painel_tv_dados');
    if (error) throw error;
    // Virou o dia: no painel exclusivo recarrega a página (pega versões novas do sistema)
    if (tv.somente && tv.hoje && data && data.hoje && data.hoje !== tv.hoje) { location.reload(); return; }
    tv.dados = data || { usuarios: [], tarefas: [] };
    tv.hoje = (data && data.hoje) || tvDiaBR(new Date().toISOString());
    const servidor = data && data.agora ? Date.parse(data.agora) : NaN;
    tv.desvio = Number.isFinite(servidor) && Math.abs(servidor - Date.now()) > 60000 ? servidor - Date.now() : 0;
    tv.erro = '';
    tv.atualizadoEm = Date.now();
  } catch (e) {
    tv.erro = typeof mensagemErro === 'function' ? mensagemErro(e) : (e && e.message) || 'Falha ao carregar';
  } finally {
    tv.carregando = false;
  }
  if (tv.aberto) tvDesenhar();
}

function tvModelo() {
  const d = tv.dados || { usuarios: [], tarefas: [] };
  const hoje = tv.hoje || tvDiaBR(new Date(tvAgora()).toISOString());
  const tarefas = (d.tarefas || []).map(t => ({
    ...t,
    _prazo: t.prazo ? String(t.prazo).slice(0, 10) : null,
    _ini: tvDiaBR(t.inicio),
    _fim: tvDiaBR(t.termino)
  }));
  tarefas.forEach(t => { t._atrasada = t.status !== 'Concluído' && !!t._prazo && t._prazo < hoje; });
  const abertas = tarefas.filter(t => t.status !== 'Concluído');
  const concluidasHoje = tarefas.filter(t => t.status === 'Concluído');
  const producao = abertas.filter(t => t.status === 'Em Produção');

  // Dias da agenda: hoje + próximos dias úteis
  const dias = [hoje];
  for (let n = 1; dias.length < TV_DIAS_FRENTE + 1 && n < 15; n++) {
    const dia = tvSomarDias(hoje, n);
    const sem = tvDiaSemana(dia);
    if (sem !== 0 && sem !== 6) dias.push(dia);
  }

  // Pessoas: as do painel + quem tiver atividade sem estar na lista
  const pessoas = (d.usuarios || []).map(u => ({ id: u.id, nome: u.nome, cargo: u.cargo }));
  const ids = new Set(pessoas.map(p => p.id));
  const semResp = abertas.some(t => !t.colaborador_id || !ids.has(t.colaborador_id));
  if (semResp) pessoas.push({ id: '__sem', nome: 'Sem responsável', cargo: '', semResponsavel: true });
  const dono = t => (t.colaborador_id && ids.has(t.colaborador_id)) ? t.colaborador_id : '__sem';

  const ordenar = (a, b) =>
    (a.status === 'Em Produção' ? 0 : 1) - (b.status === 'Em Produção' ? 0 : 1)
    || (TV_ORDEM_PRIORIDADE[a.prioridade] ?? 9) - (TV_ORDEM_PRIORIDADE[b.prioridade] ?? 9)
    || String(a._prazo || '9999').localeCompare(String(b._prazo || '9999'))
    || String(a.titulo).localeCompare(String(b.titulo));

  // Uma atividade "é do dia" se o período previsto cobre o dia; sem previsão, vale o prazo.
  const EXECUCAO = ['A Fazer', 'Em Produção', 'Em Pausa'];
  const doDia = (t, dia) => {
    if (!EXECUCAO.includes(t.status) || t._atrasada) return false;
    if (dia === hoje && t.status === 'Em Produção') return true;
    if (t._ini && t._fim) {
      const fim = t._prazo && t._prazo < t._fim ? t._prazo : t._fim;
      return t._ini <= dia && dia <= fim;
    }
    if (t._prazo) return t._prazo === dia;
    if (t._fim) return t._fim === dia;
    return false;
  };

  pessoas.forEach(p => {
    const minhas = abertas.filter(t => dono(t) === p.id);
    p.abertas = minhas.length;
    p.producao = minhas.filter(t => t.status === 'Em Produção').sort((a, b) => String(a.sessao || '').localeCompare(String(b.sessao || '')));
    p.pausadas = minhas.filter(t => t.status === 'Em Pausa');
    p.atrasadas = minhas.filter(t => t._atrasada).sort(ordenar);
    p.dias = dias.map(dia => minhas.filter(t => doDia(t, dia)).sort(ordenar));
    p.concluidasHoje = concluidasHoje.filter(t => dono(t) === p.id).length;
  });
  // Quem está sem nada para mostrar fica no fim (a lista segue em ordem alfabética)
  const vazia = p => !p.abertas && !p.concluidasHoje;
  const lista = [...pessoas.filter(p => !vazia(p) && !p.semResponsavel), ...pessoas.filter(p => vazia(p) && !p.semResponsavel), ...pessoas.filter(p => p.semResponsavel)];

  // Projetos com atividades em andamento (em produção ou em pausa)
  const projetos = new Map();
  abertas.forEach(t => {
    const chave = t.projeto_id || '__sem';
    if (!projetos.has(chave)) projetos.set(chave, { nome: t.projeto || 'Sem projeto', tarefas: [], pessoas: new Set() });
    const pj = projetos.get(chave);
    pj.tarefas.push(t);
    if (t.status === 'Em Produção') pj.pessoas.add(dono(t));
  });
  const listaProjetos = [...projetos.values()].map(pj => {
    const c = s => pj.tarefas.filter(t => t.status === s).length;
    return { nome: pj.nome, total: pj.tarefas.length, producao: c('Em Produção'), pausa: c('Em Pausa'), fazer: c('A Fazer'), aprovacao: c('Aprovação'),
      atrasadas: pj.tarefas.filter(t => t._atrasada).length, pessoas: [...pj.pessoas] };
  }).filter(pj => pj.producao + pj.pausa > 0)
    .sort((a, b) => b.producao - a.producao || (b.producao + b.pausa) - (a.producao + a.pausa) || b.total - a.total || a.nome.localeCompare(b.nome));

  const porStatus = s => abertas.filter(t => t.status === s).length;
  return {
    hoje, dias, pessoas: lista, projetos: listaProjetos,
    nomes: new Map(pessoas.map(p => [p.id, p.nome])),
    kpi: {
      abertas: abertas.length,
      fazer: porStatus('A Fazer'), producao: producao.length, pausa: porStatus('Em Pausa'), aprovacao: porStatus('Aprovação'),
      pessoasProduzindo: new Set(producao.map(dono)).size,
      pessoasTotal: pessoas.filter(p => !p.semResponsavel).length,
      atrasadas: abertas.filter(t => t._atrasada).length,
      pessoasComAtraso: lista.filter(p => p.atrasadas.length).length,
      vencemHoje: abertas.filter(t => t._prazo === hoje).length,
      concluidasHoje: concluidasHoje.length
    }
  };
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
function tvDesenhar() {
  const raiz = document.getElementById('tvPainel');
  if (!raiz) return;
  const carregou = !!tv.dados;
  const m = tvModelo();
  const ocioso = raiz.classList.contains('tv-ocioso');
  // O vidro se forma só na primeira vez que os dados chegam (as atualizações de 30 s não piscam)
  const entrada = carregou && !tv.animou;
  if (entrada) tv.animou = true;
  raiz.className = 'tv-raiz' + (ocioso ? ' tv-ocioso' : '') + (entrada ? ' tv-entrada' : '');
  raiz.innerHTML = `
    ${tvHtmlTopo()}
    ${carregou ? `${tvHtmlKpis(m)}
    <div class="tv-corpo">
      ${tvHtmlAgenda(m)}
      <div class="tv-lateral">
        ${tvHtmlAtrasos(m)}
        ${tvHtmlProjetos(m)}
      </div>
    </div>` : `<div class="tv-carregando">${tv.erro ? `<p class="tv-erro-grande">${tvEsc(tv.erro)}</p><p>Tentando de novo a cada 30 segundos…</p>` : '<span class="tv-pulso"></span><p>Carregando o painel…</p>'}</div>`}
  `;
  tvTique();
  requestAnimationFrame(() => tvAjustarListas(raiz));
}

function tvHtmlTopo() {
  return `
    <header class="tv-topo">
      <div class="tv-marca">
        <img src="universal_logo.png" alt="Universal Soluções Automotivas" draggable="false">
        <div>
          <h1>Painel de Atividades</h1>
          <p>Marketing · ${tvEsc(tv.somente ? 'acompanhamento em tempo real' : 'modo TV')}</p>
        </div>
      </div>
      <div class="tv-relogio">
        <div><span id="tvHora">--:--</span><span id="tvSeg" class="tv-seg">:--</span></div>
        <p id="tvData">&nbsp;</p>
      </div>
      <div class="tv-estado">
        <div id="tvSinal" class="tv-sinal"><span class="tv-ponto"></span><span id="tvSinalTexto">Ao vivo</span></div>
        <div class="tv-controles">
          <button type="button" id="tvBtnTela" onclick="tvAlternarTelaCheia()">${document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia'}</button>
          <button type="button" id="tvBtnSair" onclick="tvSair()">${tv.somente ? 'Sair' : 'Voltar ao sistema'}</button>
        </div>
      </div>
    </header>`;
}

function tvHtmlKpis(m) {
  const k = m.kpi;
  const seg = (n, cor, rot) => n ? `<span style="flex:${n};background:${cor}" title="${rot}: ${n}"></span>` : '';
  const leg = (n, cor, rot) => `<span class="tv-leg"><i style="background:${cor}"></i>${n} ${rot}</span>`;
  return `
    <section class="tv-kpis" aria-label="Resumo">
      <div class="tv-kpi tv-kpi-largo">
        <p class="tv-kpi-rot">Atividades em aberto</p>
        <div class="tv-kpi-linha">
          <p class="tv-kpi-num">${k.abertas}</p>
          <div class="tv-kpi-dist">
            <div class="tv-barra">${k.abertas ? seg(k.producao, TV_STATUS['Em Produção'].cor, 'Em produção') + seg(k.fazer, TV_STATUS['A Fazer'].cor, 'A fazer') + seg(k.pausa, '#71717a', 'Em pausa') + seg(k.aprovacao, TV_STATUS['Aprovação'].cor, 'Em aprovação') : '<span style="flex:1;background:rgba(255,255,255,.08)"></span>'}</div>
            <div class="tv-legendas">${leg(k.producao, TV_STATUS['Em Produção'].cor, 'produção')}${leg(k.fazer, TV_STATUS['A Fazer'].cor, 'a fazer')}${leg(k.pausa, '#71717a', 'pausa')}${leg(k.aprovacao, TV_STATUS['Aprovação'].cor, 'aprovação')}</div>
          </div>
        </div>
      </div>
      <div class="tv-kpi tv-kpi-producao">
        <p class="tv-kpi-rot"><span class="tv-ponto tv-ponto-vermelho"></span>Em produção agora</p>
        <p class="tv-kpi-num">${k.producao}</p>
        <p class="tv-kpi-sub">${k.pessoasProduzindo} de ${k.pessoasTotal} ${k.pessoasTotal === 1 ? 'pessoa produzindo' : 'pessoas produzindo'}</p>
      </div>
      <div class="tv-kpi ${k.atrasadas ? 'tv-kpi-alerta' : 'tv-kpi-ok'}">
        <p class="tv-kpi-rot">Em atraso</p>
        <p class="tv-kpi-num">${k.atrasadas}</p>
        <p class="tv-kpi-sub">${k.atrasadas ? `${k.pessoasComAtraso} ${k.pessoasComAtraso === 1 ? 'pessoa' : 'pessoas'} com atraso` : 'Nenhuma atividade atrasada'}</p>
      </div>
      <div class="tv-kpi ${k.vencemHoje ? 'tv-kpi-atencao' : ''}">
        <p class="tv-kpi-rot">Vencem hoje</p>
        <p class="tv-kpi-num">${k.vencemHoje}</p>
        <p class="tv-kpi-sub">prazo de entrega hoje</p>
      </div>
      <div class="tv-kpi tv-kpi-feito">
        <p class="tv-kpi-rot">Concluídas hoje</p>
        <p class="tv-kpi-num">${k.concluidasHoje}</p>
        <p class="tv-kpi-sub">entregues desde 00h</p>
      </div>
    </section>`;
}

// futuro = dias depois de hoje: a atividade em produção continua, mas sem o destaque de "agora"
function tvChip(t, hoje, futuro = false) {
  const st = TV_STATUS[t.status] || TV_STATUS['A Fazer'];
  const urg = t.prioridade === 'Urgente' || t.prioridade === 'Alta';
  const info = t._atrasada && t._prazo
    ? `<b class="tv-chip-dias">${Math.round((Date.parse(hoje + 'T12:00:00Z') - Date.parse(t._prazo + 'T12:00:00Z')) / 86400000)}d</b>`
    : '';
  const classe = t._atrasada ? 'atraso' : (futuro && t.status === 'Em Produção' ? 'continua' : st.classe);
  const titulo = `${t.titulo}${t.projeto ? ' — ' + t.projeto : ''} (${st.rotulo}${t._prazo ? ', prazo ' + formatarData(t._prazo) : ''})`;
  return `<div class="tv-chip tv-chip-${classe}" title="${tvEsc(titulo)}">${urg && !t._atrasada ? '<i class="tv-chip-urg"></i>' : ''}<span>${tvEsc(t.titulo)}</span>${info}</div>`;
}

function tvHtmlAgenda(m) {
  const cab = m.dias.map((dia, i) => {
    const r = tvRotuloDia(dia, i > 0);
    const sem = r.semana.charAt(0).toUpperCase() + r.semana.slice(1);
    return `<div class="tv-col-cab ${i === 0 ? 'tv-col-hoje' : ''}"><b>${i === 0 ? 'Hoje' : tvEsc(sem)}</b><span>${tvEsc(i === 0 ? sem + ' · ' + r.data : r.data)}</span></div>`;
  }).join('');
  const linhas = m.pessoas.map(p => {
    const prod = p.producao[0];
    const estado = prod
      ? `<p class="tv-pessoa-agora tv-agora-producao"><span class="tv-ponto tv-ponto-vermelho"></span>${prod.sessao ? `<b data-tv-desde="${tvEsc(prod.sessao)}"></b>` : '<b>Produzindo</b>'}<span>${tvEsc(prod.titulo)}${p.producao.length > 1 ? ` <em>+${p.producao.length - 1}</em>` : ''}</span></p>`
      : `<p class="tv-pessoa-agora tv-agora-parado">${p.semResponsavel ? 'Atividades sem responsável definido' : (p.abertas ? `Nada em produção${p.pausadas.length ? ` · ${p.pausadas.length} em pausa` : ''}` : 'Sem atividades em aberto')}</p>`;
    const cel = (lista, extra = '', futuro = false) => `<div class="tv-cel ${extra}"><div class="tv-chips" data-tv-caber="chips" data-total="${lista.length}">${lista.slice(0, 8).map(t => tvChip(t, m.hoje, futuro)).join('')}</div></div>`;
    return `
      <div class="tv-linha ${prod ? 'tv-linha-ativa' : ''} ${!p.abertas && !p.semResponsavel ? 'tv-linha-vazia' : ''}">
        <div class="tv-pessoa">
          <div class="tv-avatar ${prod ? 'tv-avatar-ativo' : ''} ${p.semResponsavel ? 'tv-avatar-sem' : ''}">${p.semResponsavel ? '?' : tvEsc(tvIniciais(p.nome))}</div>
          <div class="tv-pessoa-txt">
            <p class="tv-pessoa-nome">${tvEsc(p.semResponsavel ? p.nome : tvNomeCurto(p.nome))}</p>
            ${estado}
          </div>
          <div class="tv-pessoa-nums">
            <span title="Atividades em aberto"><b>${p.abertas}</b>abertas</span>
            ${p.concluidasHoje ? `<span class="tv-num-ok" title="Concluídas hoje"><b>${p.concluidasHoje}</b>feitas</span>` : ''}
          </div>
        </div>
        ${cel(p.atrasadas, 'tv-cel-atraso' + (p.atrasadas.length ? ' tv-cel-com-atraso' : ''))}
        ${p.dias.map((l, i) => cel(l, i === 0 ? 'tv-col-hoje' : '', i > 0)).join('')}
      </div>`;
  }).join('');
  return `
    <section class="tv-cartao tv-agenda" aria-label="Agenda da equipe">
      <div class="tv-cartao-cab">
        <h2>Agenda da equipe <span>o que cada pessoa deve executar por dia</span></h2>
        <div class="tv-legendas">
          <span class="tv-leg"><i style="background:${TV_STATUS['Em Produção'].cor}"></i>em produção</span>
          <span class="tv-leg"><i style="background:rgba(255,255,255,.55)"></i>a fazer</span>
          <span class="tv-leg"><i style="background:#71717a"></i>em pausa</span>
          <span class="tv-leg"><i class="tv-leg-urg"></i>alta / urgente</span>
        </div>
      </div>
      <div class="tv-grade" style="--tv-linhas:${Math.max(1, m.pessoas.length)};--tv-dias:${m.dias.length}">
        <div class="tv-linha tv-linha-cab">
          <div class="tv-col-cab tv-col-pessoa"><b>Pessoa</b><span>agora</span></div>
          <div class="tv-col-cab tv-col-atraso"><b>Em atraso</b><span>prazo vencido</span></div>
          ${cab}
        </div>
        <div class="tv-linhas">${linhas || '<p class="tv-vazio">Nenhuma pessoa com atividades.</p>'}</div>
      </div>
    </section>`;
}

function tvHtmlAtrasos(m) {
  const com = m.pessoas.filter(p => p.atrasadas.length).sort((a, b) => b.atrasadas.length - a.atrasadas.length || a.nome.localeCompare(b.nome));
  const max = Math.max(1, ...com.map(p => p.atrasadas.length));
  const corpo = com.length
    ? `<div class="tv-barras" data-tv-caber data-total="${com.length}" data-rotulo="pessoa">${com.map(p => `
        <div class="tv-barra-linha">
          <span class="tv-barra-nome">${tvEsc(p.semResponsavel ? p.nome : tvNomeCurto(p.nome))}</span>
          <span class="tv-barra-trilho"><span style="width:${Math.max(6, p.atrasadas.length / max * 100)}%"></span></span>
          <b>${p.atrasadas.length}</b>
        </div>`).join('')}</div>`
    : `<div class="tv-tudo-certo"><span>✓</span><p>Nenhuma atividade em atraso</p></div>`;
  return `
    <section class="tv-cartao tv-atrasos" aria-label="Atrasos por pessoa">
      <div class="tv-cartao-cab"><h2>Atrasos por pessoa</h2><span class="tv-total ${com.length ? 'tv-total-alerta' : ''}">${m.kpi.atrasadas}</span></div>
      ${corpo}
    </section>`;
}

function tvHtmlProjetos(m) {
  const corpo = m.projetos.length
    ? `<div class="tv-projetos" data-tv-caber data-total="${m.projetos.length}" data-rotulo="projeto">${m.projetos.map(pj => {
        const seg = (n, cor) => n ? `<span style="flex:${n};background:${cor}"></span>` : '';
        const quem = pj.pessoas.filter(id => id !== '__sem').slice(0, 4).map(id => `<i class="tv-mini-avatar" title="${tvEsc(m.nomes.get(id) || '')}">${tvEsc(tvIniciais(m.nomes.get(id)))}</i>`).join('');
        return `
        <div class="tv-projeto">
          <div class="tv-projeto-topo">
            <span class="tv-projeto-nome">${tvEsc(pj.nome)}</span>
            <span class="tv-projeto-quem">${quem}</span>
          </div>
          <div class="tv-barra tv-barra-fina">${seg(pj.producao, TV_STATUS['Em Produção'].cor)}${seg(pj.fazer, TV_STATUS['A Fazer'].cor)}${seg(pj.pausa, '#71717a')}${seg(pj.aprovacao, TV_STATUS['Aprovação'].cor)}</div>
          <p class="tv-projeto-nums">
            ${pj.producao ? `<span class="tv-n-prod">${pj.producao} em produção</span>` : ''}
            ${pj.pausa ? `<span>${pj.pausa} em pausa</span>` : ''}
            ${pj.fazer ? `<span>${pj.fazer} a fazer</span>` : ''}
            ${pj.atrasadas ? `<span class="tv-n-atraso">${pj.atrasadas} ${pj.atrasadas === 1 ? 'atrasada' : 'atrasadas'}</span>` : ''}
          </p>
        </div>`;
      }).join('')}</div>`
    : `<p class="tv-vazio">Nenhum projeto com atividade em andamento.</p>`;
  return `
    <section class="tv-cartao tv-cartao-projetos" aria-label="Projetos em andamento">
      <div class="tv-cartao-cab"><h2>Projetos em andamento</h2><span class="tv-total">${m.projetos.length}</span></div>
      ${corpo}
    </section>`;
}

// Mostra só o que cabe em cada lista e resume o resto em "+N"
function tvAjustarListas(raiz) {
  raiz.querySelectorAll('[data-tv-caber]').forEach(caixa => {
    if (caixa.dataset.ajustado) return;
    caixa.dataset.ajustado = '1';
    const itens = [...caixa.children];
    // Células da agenda: o "+N" vai ao lado da última atividade visível (não gasta uma linha)
    if (caixa.dataset.tvCaber === 'chips') {
      const total = Number(caixa.dataset.total) || itens.length;
      let vis = itens.length;
      while (vis > 1 && caixa.scrollHeight > caixa.clientHeight + 1) { itens[vis - 1].remove(); vis--; }
      if (vis && total > vis) {
        const linha = document.createElement('div');
        linha.className = 'tv-chip-linha';
        const ultimo = itens[vis - 1];
        ultimo.replaceWith(linha);
        linha.appendChild(ultimo);
        const mais = document.createElement('b');
        mais.className = 'tv-chip-mais';
        mais.textContent = `+${total - vis}`;
        mais.title = `Mais ${total - vis} ${total - vis === 1 ? 'atividade' : 'atividades'}`;
        linha.appendChild(mais);
      }
      return;
    }
    const total = Number(caixa.dataset.total) || itens.length;
    const cabe = () => caixa.scrollHeight <= caixa.clientHeight + 1;
    if (itens.length === total && cabe()) return;
    const mais = document.createElement('div');
    mais.className = 'tv-mais';
    caixa.appendChild(mais);
    let visiveis = itens.length;
    const rot = caixa.dataset.rotulo || 'item';
    const escrever = () => {
      const resto = total - visiveis;
      mais.textContent = `+${resto} ${resto === 1 ? rot : (rot === 'pessoa' ? 'pessoas' : rot + 's')}`;
    };
    escrever();
    while (visiveis > 0 && !cabe()) { itens[visiveis - 1].remove(); visiveis--; escrever(); }
  });
}

// Relógio, cronômetros e "atualizado há"
function tvTique() {
  if (!tv.aberto) return;
  const agora = new Date(tvAgora());
  const hora = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: TV_FUSO });
  const elH = document.getElementById('tvHora');
  if (elH) {
    elH.textContent = hora.slice(0, 5);
    document.getElementById('tvSeg').textContent = hora.slice(5);
    const data = agora.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TV_FUSO });
    document.getElementById('tvData').textContent = data.charAt(0).toUpperCase() + data.slice(1);
  }
  document.querySelectorAll('#tvPainel [data-tv-desde]').forEach(el => { el.textContent = tvCronometro(el.dataset.tvDesde); });
  const sinal = document.getElementById('tvSinal');
  if (sinal) {
    const seg = tv.atualizadoEm ? Math.floor((Date.now() - tv.atualizadoEm) / 1000) : null;
    const atrasado = tv.erro || (seg != null && seg > TV_INTERVALO / 1000 * 3);
    sinal.classList.toggle('tv-sinal-falha', !!atrasado);
    document.getElementById('tvSinalTexto').textContent = tv.erro
      ? 'Sem conexão — tentando de novo'
      : (seg == null ? 'Conectando…' : `Ao vivo · atualizado há ${seg < 60 ? seg + ' s' : Math.floor(seg / 60) + ' min'}`);
  }
}

// ---------------------------------------------------------------------------
// Estilo (dimensionado pela altura da tela: pensado para TV 1920×1080, sem rolagem)
// ---------------------------------------------------------------------------
function tvInjetarEstilo() {
  if (document.getElementById('tvEstilo')) return;
  const css = `
body.tv-ativo { overflow: hidden !important; }
.tv-raiz { --u: min(1vh, 0.5625vw); box-sizing: border-box; height: 100vh; width: 100vw; overflow: hidden; color: #fafafa;
  display: grid; grid-template-rows: auto auto minmax(0, 1fr); gap: calc(var(--u) * 1.6); padding: calc(var(--u) * 2.2) calc(var(--u) * 3);
  background-color: #111113; background-image: radial-gradient(44vw 44vw at 4% -6%, rgba(220,38,38,.2), transparent 70%), radial-gradient(40vw 40vw at 102% 14%, rgba(124,58,237,.13), transparent 70%), radial-gradient(50vw 50vw at 44% 114%, rgba(14,165,233,.09), transparent 70%);
  font-family: inherit; -webkit-font-smoothing: antialiased; font-variant-numeric: tabular-nums; }
.tv-raiz *, .tv-raiz *::before, .tv-raiz *::after { box-sizing: border-box; }
.tv-raiz p, .tv-raiz h1, .tv-raiz h2 { margin: 0; }
.tv-raiz.tv-ocioso, .tv-raiz.tv-ocioso * { cursor: none !important; }
.tv-topo { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: calc(var(--u) * 3); }
.tv-marca { display: flex; align-items: center; gap: calc(var(--u) * 1.8); min-width: 0; }
.tv-marca img { height: calc(var(--u) * 7.5); width: auto; margin: calc(var(--u) * -1.5) 0; user-select: none; }
.tv-marca div { border-left: 1px solid rgba(255,255,255,.14); padding-left: calc(var(--u) * 1.8); min-width: 0; }
.tv-marca h1 { font-size: calc(var(--u) * 3); font-weight: 900; letter-spacing: -0.01em; line-height: 1.05; white-space: nowrap; }
.tv-marca p { font-size: calc(var(--u) * 1.5); color: rgba(255,255,255,.55); font-weight: 600; text-transform: uppercase; letter-spacing: .14em; margin-top: calc(var(--u) * .4); white-space: nowrap; }
.tv-relogio { text-align: center; line-height: 1; }
.tv-relogio div { font-size: calc(var(--u) * 6.6); font-weight: 900; letter-spacing: -0.03em; }
.tv-seg { font-size: .42em; color: rgba(255,255,255,.4); font-weight: 700; margin-left: .08em; letter-spacing: 0; }
.tv-relogio p { font-size: calc(var(--u) * 1.7); color: rgba(255,255,255,.65); font-weight: 600; margin-top: calc(var(--u) * .5); }
.tv-estado { display: flex; flex-direction: column; align-items: flex-end; gap: calc(var(--u) * .8); }
.tv-sinal { display: inline-flex; align-items: center; gap: calc(var(--u) * .9); font-size: calc(var(--u) * 1.5); font-weight: 700; color: rgba(255,255,255,.75);
  background: rgba(0,0,0,.28); border: 1px solid rgba(255,255,255,.1); border-radius: 999px; padding: calc(var(--u) * .7) calc(var(--u) * 1.6); }
.tv-sinal .tv-ponto { background: #34d399; box-shadow: 0 0 0 0 rgba(52,211,153,.6); }
.tv-sinal-falha { color: #fca5a5; border-color: rgba(248,113,113,.4); }
.tv-sinal-falha .tv-ponto { background: #f87171; animation: none; }
.tv-controles { display: flex; gap: calc(var(--u) * .8); transition: opacity .4s; }
.tv-controles button { font: inherit; font-size: calc(var(--u) * 1.3); font-weight: 700; color: rgba(255,255,255,.8); cursor: pointer;
  background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.12); border-radius: 999px; padding: calc(var(--u) * .5) calc(var(--u) * 1.4); }
.tv-controles button:hover { background: #dc2626; border-color: #dc2626; color: #fff; }
.tv-ocioso .tv-controles { opacity: 0; pointer-events: none; }
.tv-ponto { display: inline-block; width: calc(var(--u) * 1.1); height: calc(var(--u) * 1.1); border-radius: 999px; flex-shrink: 0; animation: tvPulso 2s infinite; }
.tv-ponto-vermelho { background: #ef4444; box-shadow: 0 0 0 0 rgba(239,68,68,.7); }
@keyframes tvPulso { 0% { box-shadow: 0 0 0 0 rgba(255,255,255,.35); } 70% { box-shadow: 0 0 0 calc(var(--u) * 1.1) rgba(255,255,255,0); } 100% { box-shadow: 0 0 0 0 rgba(255,255,255,0); } }

.tv-kpis { display: grid; grid-template-columns: 1.9fr 1fr 1fr 1fr 1fr; gap: calc(var(--u) * 1.6); }
.tv-kpi, .tv-cartao { background: linear-gradient(160deg, rgba(255,255,255,.07), rgba(255,255,255,.03)); border: 1px solid rgba(255,255,255,.1);
  border-radius: calc(var(--u) * 1.8); box-shadow: 0 calc(var(--u) * 2.2) calc(var(--u) * 5) calc(var(--u) * -2.2) rgba(0,0,0,.85), inset 0 1px 0 rgba(255,255,255,.08);
  -webkit-backdrop-filter: blur(22px) saturate(165%); backdrop-filter: blur(22px) saturate(165%); min-width: 0; min-height: 0; }
/* Indicadores em vidro colorido (mesmo estilo do app no tema escuro): a cor vem da situação */
.tv-kpi { --tinta: rgba(255,255,255,.55); background: linear-gradient(150deg, color-mix(in srgb, var(--tinta) 22%, transparent), color-mix(in srgb, var(--tinta) 6%, transparent));
  border-color: color-mix(in srgb, var(--tinta) 55%, transparent); box-shadow: inset 0 1px 0 rgba(255,255,255,.1), 0 calc(var(--u) * 1.8) calc(var(--u) * 4.4) calc(var(--u) * -2) color-mix(in srgb, var(--tinta) 70%, transparent); }
.tv-kpi { position: relative; overflow: hidden; padding: calc(var(--u) * 1.5) calc(var(--u) * 2.2); }
.tv-kpi::before { content: ''; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(115deg, rgba(255,255,255,.12), transparent 38%); }
.tv-kpi-rot { display: flex; align-items: center; gap: calc(var(--u) * .8); font-size: calc(var(--u) * 1.45); font-weight: 800; text-transform: uppercase; letter-spacing: .12em; color: rgba(255,255,255,.62); white-space: nowrap; }
.tv-kpi-num { font-size: calc(var(--u) * 7.4); font-weight: 900; line-height: .95; letter-spacing: -0.04em; margin-top: calc(var(--u) * .5) !important; }
.tv-kpi-sub { font-size: calc(var(--u) * 1.45); color: rgba(255,255,255,.6); font-weight: 600; margin-top: calc(var(--u) * .6) !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tv-kpi-linha { display: flex; align-items: flex-end; gap: calc(var(--u) * 2.4); }
.tv-kpi-dist { flex: 1; min-width: 0; padding-bottom: calc(var(--u) * .6); }
.tv-kpi-dist .tv-legendas { margin-top: calc(var(--u) * 1); }
.tv-kpi-producao { --tinta: #ef4444; }
.tv-kpi-producao .tv-kpi-num { color: #fff; }
.tv-kpi-alerta { --tinta: #ef4444; background: linear-gradient(150deg, rgba(239,68,68,.5), rgba(153,27,27,.38)); border-color: rgba(252,165,165,.6); }
.tv-kpi-alerta .tv-kpi-rot, .tv-kpi-alerta .tv-kpi-sub { color: rgba(255,255,255,.88); }
.tv-kpi-ok { --tinta: #10b981; }
.tv-kpi-atencao { --tinta: #f59e0b; }
.tv-kpi-atencao .tv-kpi-num { color: #fcd34d; }
.tv-kpi-feito { --tinta: #10b981; }
.tv-kpi-feito .tv-kpi-num { color: #6ee7b7; }
.tv-barra { display: flex; height: calc(var(--u) * 1.5); border-radius: 999px; overflow: hidden; gap: 2px; background: rgba(0,0,0,.25); }
.tv-barra span { display: block; min-width: 4px; }
.tv-barra-fina { height: calc(var(--u) * .9); }
.tv-legendas { display: flex; flex-wrap: wrap; gap: calc(var(--u) * .4) calc(var(--u) * 1.6); }
.tv-leg { display: inline-flex; align-items: center; gap: calc(var(--u) * .6); font-size: calc(var(--u) * 1.35); font-weight: 600; color: rgba(255,255,255,.7); white-space: nowrap; }
.tv-leg i { width: calc(var(--u) * 1.1); height: calc(var(--u) * 1.1); border-radius: 3px; display: inline-block; }
.tv-leg i.tv-leg-urg, .tv-chip-urg { background: #fbbf24; border-radius: 999px; box-shadow: 0 0 0 2px rgba(251,191,36,.25); }

.tv-corpo { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 29%); gap: calc(var(--u) * 1.6); min-height: 0; }
.tv-cartao { display: flex; flex-direction: column; padding: calc(var(--u) * 1.6) calc(var(--u) * 2); overflow: hidden; }
.tv-cartao-cab { display: flex; align-items: center; justify-content: space-between; gap: calc(var(--u) * 2); margin-bottom: calc(var(--u) * 1.2); flex-shrink: 0; }
.tv-cartao-cab h2 { font-size: calc(var(--u) * 2.1); font-weight: 900; letter-spacing: -0.01em; white-space: nowrap; }
.tv-cartao-cab h2 span { font-size: calc(var(--u) * 1.4); font-weight: 600; color: rgba(255,255,255,.5); margin-left: calc(var(--u) * 1); letter-spacing: 0; }
.tv-total { font-size: calc(var(--u) * 2.1); font-weight: 900; background: rgba(255,255,255,.1); border-radius: 999px; padding: 0 calc(var(--u) * 1.3); line-height: 1.5; }
.tv-total-alerta { background: #dc2626; }

.tv-grade { flex: 1; min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); --tv-colunas: minmax(0, 2.05fr) minmax(0, 1fr) repeat(var(--tv-dias), minmax(0, 1fr)); }
.tv-linhas { display: grid; grid-template-rows: repeat(var(--tv-linhas), minmax(0, 1fr)); min-height: 0; gap: calc(var(--u) * .6); }
.tv-linha { display: grid; grid-template-columns: var(--tv-colunas); gap: calc(var(--u) * .8); min-height: 0; }
.tv-linha:not(.tv-linha-cab) { background: rgba(0,0,0,.16); border-radius: calc(var(--u) * 1.1); border: 1px solid rgba(255,255,255,.05); }
.tv-linha-ativa:not(.tv-linha-cab) { background: linear-gradient(90deg, rgba(239,68,68,.2), rgba(0,0,0,.16) 40%); border-color: rgba(239,68,68,.25); }
.tv-linha-vazia { opacity: .5; }
.tv-linha-cab { padding-bottom: calc(var(--u) * .7); }
.tv-col-cab { display: flex; flex-direction: column; justify-content: flex-end; padding: 0 calc(var(--u) * .9); border-radius: calc(var(--u) * .8); min-width: 0; }
.tv-col-cab b { font-size: calc(var(--u) * 1.6); font-weight: 900; white-space: nowrap; }
.tv-col-cab span { font-size: calc(var(--u) * 1.25); color: rgba(255,255,255,.5); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tv-col-cab.tv-col-hoje b { color: #fff; }
.tv-col-cab.tv-col-hoje { background: rgba(220,38,38,.35); padding-top: calc(var(--u) * .5); padding-bottom: calc(var(--u) * .5); }
.tv-col-cab.tv-col-atraso b { color: #fca5a5; }
.tv-pessoa { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: calc(var(--u) * 1.1); padding: 0 calc(var(--u) * 1); min-width: 0; }
.tv-avatar { width: calc(var(--u) * 4.4); height: calc(var(--u) * 4.4); border-radius: 999px; display: grid; place-items: center; font-weight: 900; font-size: calc(var(--u) * 1.6);
  background: rgba(255,255,255,.1); color: rgba(255,255,255,.75); border: 2px solid rgba(255,255,255,.12); flex-shrink: 0; }
.tv-avatar-ativo { background: linear-gradient(135deg, #ef4444, #dc2626 45%, #991b1b); color: #fff; border-color: rgba(255,255,255,.55); box-shadow: 0 0 calc(var(--u) * 1.6) rgba(239,68,68,.6); }
.tv-avatar-sem { background: rgba(245,158,11,.2); color: #fcd34d; border-color: rgba(245,158,11,.4); }
.tv-pessoa-txt { min-width: 0; }
.tv-pessoa-nome { font-size: calc(var(--u) * 1.85); font-weight: 800; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tv-pessoa-agora { display: flex; align-items: center; gap: calc(var(--u) * .7); font-size: calc(var(--u) * 1.4); line-height: 1.3; min-width: 0; margin-top: calc(var(--u) * .2) !important; }
.tv-pessoa-agora span:last-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.tv-pessoa-agora em { font-style: normal; color: rgba(255,255,255,.6); }
.tv-agora-producao b { color: #fca5a5; font-weight: 800; flex-shrink: 0; }
.tv-agora-producao span:last-child { color: #fff; font-weight: 600; }
.tv-agora-parado { color: rgba(255,255,255,.45); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; }
.tv-pessoa-nums { display: flex; gap: calc(var(--u) * 1); }
.tv-pessoa-nums span { display: flex; flex-direction: column; align-items: center; font-size: calc(var(--u) * 1.05); color: rgba(255,255,255,.5); font-weight: 700; text-transform: uppercase; letter-spacing: .06em; white-space: nowrap; line-height: 1.1; }
.tv-pessoa-nums b { font-size: calc(var(--u) * 2.1); color: #fff; letter-spacing: 0; line-height: 1.05; }
.tv-pessoa-nums .tv-num-ok b, .tv-pessoa-nums .tv-num-ok { color: #6ee7b7; }
.tv-cel { min-width: 0; min-height: 0; padding: calc(var(--u) * .55) calc(var(--u) * .6); border-radius: calc(var(--u) * .8); display: flex; }
.tv-cel.tv-col-hoje { background: rgba(220,38,38,.14); }
.tv-cel-com-atraso { background: rgba(239,68,68,.12); }
.tv-chips { flex: 1; min-width: 0; min-height: 0; overflow: hidden; display: flex; flex-direction: column; gap: calc(var(--u) * .4); align-content: flex-start; }
.tv-chip { display: flex; align-items: center; gap: calc(var(--u) * .6); flex-shrink: 0; min-width: 0; border-radius: calc(var(--u) * .6); padding: calc(var(--u) * .35) calc(var(--u) * .8);
  font-size: calc(var(--u) * 1.35); font-weight: 600; line-height: 1.35; background: rgba(255,255,255,.1); color: #fff; border: 1px solid rgba(255,255,255,.08); }
.tv-chip span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 1; }
.tv-chip-urg { width: calc(var(--u) * .8); height: calc(var(--u) * .8); flex-shrink: 0; display: inline-block; }
.tv-chip-dias { flex-shrink: 0; font-size: .88em; font-weight: 800; opacity: .9; }
.tv-chip-producao { background: linear-gradient(135deg, #ef4444, #dc2626 50%, #b91c1c); border-color: rgba(255,255,255,.3); box-shadow: 0 0 calc(var(--u) * 1.2) rgba(239,68,68,.45); font-weight: 800; }
.tv-chip-continua { background: rgba(239,68,68,.16); border-color: rgba(248,113,113,.45); }
.tv-chip-pausa { background: rgba(0,0,0,.4); color: rgba(255,255,255,.62); border-color: rgba(255,255,255,.07); }
.tv-chip-fazer { background: rgba(255,255,255,.1); }
.tv-chip-aprovacao { background: rgba(245,158,11,.2); color: #fde68a; border-color: rgba(245,158,11,.35); }
.tv-chip-atraso { background: rgba(127,29,29,.55); color: #fecaca; border-color: rgba(248,113,113,.55); }
.tv-chip-atraso .tv-chip-dias { color: #fff; background: #dc2626; border-radius: 4px; padding: 0 calc(var(--u) * .45); }
.tv-chip-linha { display: flex; gap: calc(var(--u) * .4); min-width: 0; flex-shrink: 0; }
.tv-chip-linha .tv-chip { flex: 1; }
.tv-chip-mais { flex-shrink: 0; display: grid; place-items: center; font-size: calc(var(--u) * 1.3); font-weight: 900; color: #fff; background: rgba(255,255,255,.16);
  border-radius: calc(var(--u) * .6); padding: 0 calc(var(--u) * .7); }
.tv-mais { flex-shrink: 0; font-size: calc(var(--u) * 1.25); font-weight: 800; color: rgba(255,255,255,.6); padding: 0 calc(var(--u) * .4); line-height: 1.4; }

.tv-lateral { display: grid; grid-template-rows: minmax(0, .9fr) minmax(0, 1.1fr); gap: calc(var(--u) * 1.6); min-height: 0; }
.tv-barras, .tv-projetos { flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; gap: calc(var(--u) * 1); }
.tv-barra-linha { display: grid; grid-template-columns: minmax(0, 38%) minmax(0, 1fr) auto; align-items: center; gap: calc(var(--u) * 1.2); flex-shrink: 0; }
.tv-barra-nome { font-size: calc(var(--u) * 1.6); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tv-barra-trilho { height: calc(var(--u) * 1.6); background: rgba(0,0,0,.3); border-radius: 999px; overflow: hidden; }
.tv-barra-trilho span { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, #b91c1c, #ef4444 70%, #f87171); }
.tv-barra-linha b { font-size: calc(var(--u) * 2.1); font-weight: 900; color: #fca5a5; min-width: calc(var(--u) * 3); text-align: right; }
.tv-tudo-certo { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: calc(var(--u) * 1); color: #6ee7b7; }
.tv-tudo-certo span { width: calc(var(--u) * 7); height: calc(var(--u) * 7); border-radius: 999px; display: grid; place-items: center; font-size: calc(var(--u) * 3.6); font-weight: 900;
  background: rgba(16,185,129,.18); border: 2px solid rgba(110,231,183,.45); }
.tv-tudo-certo p { font-size: calc(var(--u) * 1.8); font-weight: 800; }
.tv-projeto { flex-shrink: 0; display: flex; flex-direction: column; gap: calc(var(--u) * .55); padding-bottom: calc(var(--u) * 1); border-bottom: 1px solid rgba(255,255,255,.07); }
.tv-projeto-topo { display: flex; align-items: center; justify-content: space-between; gap: calc(var(--u) * 1); min-width: 0; }
.tv-projeto-nome { font-size: calc(var(--u) * 1.6); font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.tv-projeto-quem { display: flex; flex-shrink: 0; }
.tv-mini-avatar { font-style: normal; width: calc(var(--u) * 2.6); height: calc(var(--u) * 2.6); border-radius: 999px; display: grid; place-items: center; margin-left: calc(var(--u) * -.5);
  font-size: calc(var(--u) * 1); font-weight: 900; background: #dc2626; color: #fff; border: 2px solid #111113; }
.tv-projeto-nums { display: flex; flex-wrap: wrap; gap: calc(var(--u) * .3) calc(var(--u) * 1.2); font-size: calc(var(--u) * 1.3); font-weight: 600; color: rgba(255,255,255,.6); }
.tv-n-prod { color: #fca5a5; font-weight: 800; }
.tv-n-atraso { color: #fff; background: rgba(220,38,38,.7); border-radius: 4px; padding: 0 calc(var(--u) * .5); font-weight: 800; }
.tv-vazio { color: rgba(255,255,255,.45); font-size: calc(var(--u) * 1.6); font-weight: 600; padding: calc(var(--u) * 2) 0; text-align: center; }
.tv-carregando { grid-row: 2 / span 2; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: calc(var(--u) * 1.6); font-size: calc(var(--u) * 2); color: rgba(255,255,255,.7); font-weight: 700; text-align: center; }
.tv-erro-grande { color: #fca5a5; font-size: calc(var(--u) * 2.4); max-width: 70vw; }
.tv-pulso { width: calc(var(--u) * 3); height: calc(var(--u) * 3); border-radius: 999px; background: #ef4444; animation: tvPulso 1.4s infinite; }
/* Abertura: cada bloco de vidro se forma em 3D, em sequência */
@keyframes tvVidro { 0% { opacity: 0; transform: perspective(1400px) rotateX(16deg) translate3d(0, calc(var(--u) * 3), -80px) scale(.95); filter: blur(14px); } 60% { opacity: 1; filter: blur(1px); } 100% { opacity: 1; transform: none; filter: none; } }
@keyframes tvBrilho { from { transform: translateX(-140%) skewX(-18deg); } to { transform: translateX(260%) skewX(-18deg); } }
.tv-entrada .tv-topo, .tv-entrada .tv-kpi, .tv-entrada .tv-cartao { animation: tvVidro .9s cubic-bezier(.32,.72,0,1) both; }
.tv-entrada .tv-kpi:nth-child(2) { animation-delay: .07s; } .tv-entrada .tv-kpi:nth-child(3) { animation-delay: .14s; } .tv-entrada .tv-kpi:nth-child(4) { animation-delay: .21s; } .tv-entrada .tv-kpi:nth-child(5) { animation-delay: .28s; }
.tv-entrada .tv-corpo > .tv-cartao { animation-delay: .32s; } .tv-entrada .tv-lateral .tv-cartao:nth-child(1) { animation-delay: .4s; } .tv-entrada .tv-lateral .tv-cartao:nth-child(2) { animation-delay: .48s; }
.tv-entrada .tv-kpi::after { content: ''; position: absolute; top: 0; bottom: 0; left: 0; width: 45%; pointer-events: none; background: linear-gradient(105deg, transparent, rgba(255,255,255,.3), transparent); animation: tvBrilho 1.1s .3s cubic-bezier(.32,.72,0,1) both; }
@media (prefers-reduced-motion: reduce) { .tv-ponto, .tv-pulso { animation: none; } .tv-entrada .tv-topo, .tv-entrada .tv-kpi, .tv-entrada .tv-cartao, .tv-entrada .tv-kpi::after { animation: none; } }
`;
  const el = document.createElement('style');
  el.id = 'tvEstilo';
  el.textContent = css;
  document.head.appendChild(el);
}
