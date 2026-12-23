// ===== SOLICITAÇÃO DE AÇÃO DE TRADE MARKETING (Universal Trade Hub) =====
// Formulário em passos, com campos condicionais conforme o tipo de ação.
// • Público (tela de entrada, sem login): grava pela função trade_solicitar e devolve o código da solicitação.
// • Interno (aba Campanhas Trade): cria ou edita pela função campanha_salvar.
// As definições dos campos (TF_SECOES) também montam a visualização da solicitação no detalhe da campanha (campanhas.js).

let tfOpcoes = {};          // listas do cadastro: { trade_tipo_acao: [{ nome, config }], ... }
let tfModo = 'publico';     // 'publico' | 'interno'
let tfCampanha = null;      // campanha em edição (modo interno)
let tfPasso = 0;
let tfVisitado = 0;
let tfTimerRascunho = null;
const TF_RASCUNHO = 'universal-trade-rascunho';

const TF_UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
const TF_SIM_NAO = [['sim', 'Sim'], ['nao', 'Não']];
const TF_TERMO = 'Declaro que as informações desta solicitação são verdadeiras e foram alinhadas com o cliente e com o gerente regional. '
  + 'Estou ciente de que o envio não garante a aprovação: a ação será analisada pelo Marketing conforme os critérios de priorização, '
  + 'o orçamento disponível e os prazos mínimos de antecedência, e os resultados obtidos deverão ser informados ao final para a mensuração do retorno.';

// Modelos de detalhamento (configurados em cada tipo de ação no cadastro)
const TF_MODELOS = {
  treinamento: 'Treinamento', brindes: 'Brindes', uniformes: 'Uniformes', incentivo: 'Incentivo e premiação',
  pdv: 'PDV e comunicação visual', evento: 'Eventos e ativações', outros: 'Outros'
};

// ---------- Regras de exibição ----------
function tfConfigTipo(nome) {
  const it = (tfOpcoes.trade_tipo_acao || []).find(o => o.nome === nome);
  return (it && it.config) || null;
}
function tfTiposEscolhidos(v) {
  const comp = Array.isArray(v.tipos_complementares) ? v.tipos_complementares : [];
  return [v.tipo_acao, ...comp].filter(Boolean);
}
function tfModelos(v) {
  return new Set(tfTiposEscolhidos(v).map(n => { const c = tfConfigTipo(n); return (c && c.modelo) || 'outros'; }));
}
const tfTem = (v, modelo) => tfModelos(v).has(modelo);
const tfSim = (v, campo) => v[campo] === 'sim';
const tfObjetivo = (v, re) => (Array.isArray(v.objetivos) ? v.objetivos : []).some(o => re.test(o));
const TF_RE_FAT = /fatur|sell|particip|recupera|fideliza|conquista|estoque|espa[çc]o/i;
const TF_RE_MIX = /mix|lan[çc]amento/i;
const TF_RE_PESSOAS = /capacita|prefer|balconista|aplicador|treinamento/i;
const tfMateriais = v => tfTem(v, 'brindes') || tfTem(v, 'uniformes') || tfTem(v, 'pdv');

// Antecedência mínima: a maior entre os tipos escolhidos (padrão 30 dias úteis)
function tfAntecedenciaMinima(v) {
  const dias = tfTiposEscolhidos(v).map(n => { const c = tfConfigTipo(n); return c && Number.isFinite(Number(c.dias)) ? Number(c.dias) : null; }).filter(d => d !== null);
  return dias.length ? Math.max(...dias) : 30;
}
// Dias úteis (segunda a sexta) depois de "de" até "ate", como no banco
function tfDiasUteis(deISO, ateISO) {
  const d = new Date(`${deISO}T12:00:00`);
  const fim = new Date(`${ateISO}T12:00:00`);
  let n = 0;
  for (let i = 0; d < fim && i < 3000; i++) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) n++;
  }
  return n;
}
function tfDataBase() {
  return tfCampanha && tfCampanha.criado_em ? dataLocalISO(new Date(tfCampanha.criado_em)) : dataLocalISO();
}
function tfPrazoCurto(v) {
  if (!v.data_inicio || !v.tipo_acao) return false;
  return tfDiasUteis(tfDataBase(), v.data_inicio) < tfAntecedenciaMinima(v);
}

function tfCnpjValido(cnpj) {
  const d = String(cnpj || '').replace(/\D/g, '');
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const calc = n => {
    let soma = 0, peso = n - 7;
    for (let i = 0; i < n; i++) { soma += Number(d[i]) * peso--; if (peso < 2) peso = 9; }
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

// ---------- Definição dos campos ----------
// t: texto | area | email | num | moeda | data | lista (cadastro) | opcoes | multi | simnao | check | link | cnpj | uf | nota | aviso
// req: 'pub' (obrigatório no formulário público) | 'sempre' | função (v, modo) → boolean
// se: função (v) → boolean (campo condicional)
const TF_SECOES = [
  { id: 'solicitante', titulo: 'Identificação do solicitante', resumo: 'Quem está pedindo', campos: [
    { n: 'solicitante_nome', r: 'Nome do solicitante', t: 'lista', lista: 'trade_solicitante', req: 'pub' },
    { n: 'solicitante_email', r: 'E-mail para retorno', t: 'email', req: 'pub', ph: 'nome@empresa.com.br', max: 200 },
    { n: 'solicitante_cargo', r: 'Cargo', t: 'opcoes', op: ['Gerente regional', 'Coordenador regional', 'Outro'], req: 'pub' },
    { n: 'regional', r: 'Regional de vendas', t: 'lista', lista: 'trade_regional', req: 'pub' },
    { n: 'gerente_regional', r: 'Gerente regional responsável', t: 'texto', req: 'pub', max: 120 },
    { n: 'vendedor', r: 'Vendedor responsável pelo cliente', t: 'texto', req: 'pub', max: 120 },
    { n: '_data', r: 'A data da solicitação é registrada automaticamente no envio.', t: 'nota' }
  ] },
  { id: 'cliente', titulo: 'Cliente', resumo: 'Para quem é a ação', campos: [
    { n: 'cliente_razao', r: 'Razão social', t: 'texto', req: 'pub', max: 200 },
    { n: 'cliente_fantasia', r: 'Nome fantasia', t: 'texto', max: 200 },
    { n: 'cliente_codigo_erp', r: 'Código do cliente no ERP', t: 'texto', req: 'pub', max: 40 },
    { n: 'cliente_cnpj', r: 'CNPJ', t: 'cnpj', req: 'pub' },
    { n: 'cliente_cidade', r: 'Cidade', t: 'texto', req: 'pub', max: 120 },
    { n: 'cliente_uf', r: 'UF', t: 'uf', req: 'pub' },
    { n: 'cliente_perfil', r: 'Perfil do cliente', t: 'lista', lista: 'trade_perfil_cliente', req: 'pub' },
    { n: 'lojas_total', r: 'Total de lojas', t: 'num', req: 'pub', min: 0, passo: 1 },
    { n: 'lojas_contempladas', r: 'Lojas contempladas na ação', t: 'num', req: 'pub', min: 0, passo: 1 },
    { n: 'contato_nome', r: 'Responsável no cliente', t: 'texto', req: 'pub', max: 120 },
    { n: 'contato_telefone_email', r: 'Contato do responsável (telefone ou e-mail)', t: 'texto', req: 'pub', max: 160 }
  ] },
  { id: 'contexto', titulo: 'Contexto comercial', resumo: 'Histórico e potencial', campos: [
    { n: 'fat_12m', r: 'Faturamento dos últimos 12 meses (R$)', t: 'moeda', req: 'pub' },
    { n: 'media_6m', r: 'Média mensal dos últimos 6 meses (R$)', t: 'moeda', req: 'pub' },
    { n: 'potencial_mensal', r: 'Potencial de compra mensal estimado (R$)', t: 'moeda' },
    { n: 'marcas_adquiridas', r: 'Marcas e categorias que o cliente já compra', t: 'multi', lista: 'trade_marca', req: 'pub' },
    { n: 'expansao_mix', r: 'Potencial de expansão de mix', t: 'area', ph: 'Linhas ou categorias que o cliente ainda não compra e poderia comprar' },
    { n: 'concorrentes', r: 'Principais concorrentes presentes (opcional)', t: 'area' },
    { n: 'historico_acoes', r: 'O cliente já teve ações de trade com a Universal?', t: 'simnao', req: 'pub' },
    { n: 'resultados_anteriores', r: 'Quais ações e quais foram os resultados?', t: 'area', req: 'pub', se: v => tfSim(v, 'historico_acoes') },
    { n: 'jbp_vigente', r: 'Possui JBP (plano de negócios conjunto) vigente?', t: 'simnao', req: 'pub' },
    { n: 'jbp_descricao', r: 'Resumo do JBP vigente', t: 'area', se: v => tfSim(v, 'jbp_vigente') }
  ] },
  { id: 'tipo', titulo: 'Tipo de ação', resumo: 'O que será feito', campos: [
    { n: 'tipo_acao', r: 'Categoria principal da ação', t: 'lista', lista: 'trade_tipo_acao', req: 'sempre', dicaTipo: true },
    { n: 'tipos_complementares', r: 'Ações complementares (opcional)', t: 'multi', lista: 'trade_tipo_acao', ajuda: 'Marque se a ação combina mais de um tipo (ex.: treinamento com brindes). Cada tipo abre seus campos no detalhamento.' }
  ] },
  { id: 'justificativa', titulo: 'Objetivo e justificativa', resumo: 'Por que fazer', campos: [
    { n: 'titulo', r: 'Nome sugerido para a ação', t: 'texto', req: 'sempre', max: 160 },
    { n: 'descricao', r: 'Descrição da ação e justificativa comercial', t: 'area', req: 'pub', ph: 'O que será feito, para quem e por que é importante agora', max: 4000 },
    { n: 'objetivos', r: 'Objetivos principais', t: 'multi', lista: 'trade_objetivo', req: 'pub' },
    { n: 'marcas_envolvidas', r: 'Marcas e categorias envolvidas', t: 'multi', lista: 'trade_marca' },
    { n: 'skus', r: 'SKUs ou linhas prioritárias', t: 'area' },
    { n: 'publico', r: 'Público-alvo', t: 'multi', lista: 'trade_publico', req: 'pub' },
    { n: 'pessoas_impactadas', r: 'Quantidade estimada de pessoas impactadas', t: 'num', min: 0, passo: 1 },
    { n: 'consequencias', r: 'O que acontece se a ação não for realizada?', t: 'area', req: 'pub' }
  ] },
  { id: 'detalhamento', titulo: 'Detalhamento da ação', resumo: 'Conforme o tipo', campos: [
    { n: '_sem_tipo', r: 'Escolha o tipo de ação no passo "Tipo de ação" para ver os campos do detalhamento.', t: 'nota', se: v => !v.tipo_acao },
    { n: '_h_treinamento', r: 'Treinamento', t: 'titulo', se: v => tfTem(v, 'treinamento') },
    { n: 'det_treinamento_formato', r: 'Formato', t: 'opcoes', op: ['Presencial', 'Online', 'Híbrido'], req: 'pub', se: v => tfTem(v, 'treinamento') },
    { n: 'det_treinamento_participantes', r: 'Participantes previstos', t: 'num', req: 'pub', min: 0, passo: 1, se: v => tfTem(v, 'treinamento') },
    { n: 'det_treinamento_tema', r: 'Tema e conteúdo', t: 'area', req: 'pub', se: v => tfTem(v, 'treinamento') },
    { n: 'det_treinamento_carga', r: 'Carga horária (horas)', t: 'num', min: 0, passo: 0.5, se: v => tfTem(v, 'treinamento') },
    { n: 'det_treinamento_instrutor', r: 'Quem ministra', t: 'opcoes', op: ['Equipe técnica Universal', 'Fornecedor parceiro', 'A definir'], se: v => tfTem(v, 'treinamento') },
    { n: 'det_treinamento_local', r: 'Local do treinamento', t: 'texto', max: 200, se: v => tfTem(v, 'treinamento') && v.det_treinamento_formato !== 'Online' },
    { n: 'det_treinamento_estrutura', r: 'Estrutura necessária (sala, equipamentos, coffee break, certificados)', t: 'area', se: v => tfTem(v, 'treinamento') },
    { n: '_h_brindes', r: 'Brindes', t: 'titulo', se: v => tfTem(v, 'brindes') },
    { n: 'det_brindes_itens', r: 'Itens e quantidades', t: 'area', req: 'pub', se: v => tfTem(v, 'brindes') },
    { n: 'det_brindes_origem', r: 'Os itens são', t: 'opcoes', op: ['Do estoque do Marketing', 'Personalizados (produção)', 'Não sei'], req: 'pub', se: v => tfTem(v, 'brindes') },
    { n: 'det_brindes_personalizacao', r: 'Personalização (logos, arte)', t: 'area', se: v => tfTem(v, 'brindes') },
    { n: 'det_brindes_distribuicao', r: 'Como os brindes serão distribuídos', t: 'area', se: v => tfTem(v, 'brindes') },
    { n: '_h_uniformes', r: 'Uniformes', t: 'titulo', se: v => tfTem(v, 'uniformes') },
    { n: 'det_uniformes_pecas', r: 'Peças e quantidades por tamanho', t: 'area', req: 'pub', ph: 'Ex.: 10 camisetas P, 20 M, 15 G; 8 bonés', se: v => tfTem(v, 'uniformes') },
    { n: 'det_uniformes_personalizacao', r: 'Personalização (logos, cores, bordado ou silk)', t: 'area', se: v => tfTem(v, 'uniformes') },
    { n: 'det_uniformes_quem', r: 'Quem vai usar', t: 'texto', max: 200, se: v => tfTem(v, 'uniformes') },
    { n: '_h_incentivo', r: 'Incentivo e premiação', t: 'titulo', se: v => tfTem(v, 'incentivo') },
    { n: 'det_incentivo_mecanica', r: 'Mecânica da campanha', t: 'area', req: 'pub', se: v => tfTem(v, 'incentivo') },
    { n: 'det_incentivo_meta', r: 'Metas e critérios de apuração', t: 'area', req: 'pub', se: v => tfTem(v, 'incentivo') },
    { n: 'det_incentivo_premiacao', r: 'Premiação', t: 'area', req: 'pub', se: v => tfTem(v, 'incentivo') },
    { n: 'det_incentivo_participantes', r: 'Participantes', t: 'num', min: 0, passo: 1, se: v => tfTem(v, 'incentivo') },
    { n: 'det_incentivo_apuracao', r: 'Período de apuração', t: 'texto', max: 120, se: v => tfTem(v, 'incentivo') },
    { n: '_h_pdv', r: 'PDV e comunicação visual', t: 'titulo', se: v => tfTem(v, 'pdv') },
    { n: 'det_pdv_materiais', r: 'Materiais e quantidades', t: 'area', req: 'pub', se: v => tfTem(v, 'pdv') },
    { n: 'det_pdv_medidas', r: 'Medidas e especificações', t: 'area', se: v => tfTem(v, 'pdv') },
    { n: 'det_pdv_local', r: 'Local de instalação ou exposição', t: 'area', se: v => tfTem(v, 'pdv') },
    { n: 'det_pdv_instalacao', r: 'Precisa de instalação?', t: 'simnao', se: v => tfTem(v, 'pdv') },
    { n: '_h_evento', r: 'Eventos e ativações', t: 'titulo', se: v => tfTem(v, 'evento') },
    { n: 'det_evento_descricao', r: 'Descrição do evento ou ativação', t: 'area', req: 'pub', se: v => tfTem(v, 'evento') },
    { n: 'det_evento_local', r: 'Local', t: 'texto', req: 'pub', max: 200, se: v => tfTem(v, 'evento') },
    { n: 'det_evento_publico', r: 'Público esperado', t: 'num', min: 0, passo: 1, se: v => tfTem(v, 'evento') },
    { n: 'det_evento_estrutura', r: 'Estrutura e materiais necessários', t: 'area', se: v => tfTem(v, 'evento') },
    { n: 'det_evento_participacao', r: 'Participação da Universal (stand, palestra, brindes, equipe)', t: 'area', se: v => tfTem(v, 'evento') },
    { n: '_h_outros', r: 'Outras ações', t: 'titulo', se: v => tfTem(v, 'outros') },
    { n: 'det_outros_descricao', r: 'Detalhamento da ação', t: 'area', req: 'pub', se: v => tfTem(v, 'outros') }
  ] },
  { id: 'investimento', titulo: 'Investimento', resumo: 'Quanto custa e quem participa', campos: [
    { n: 'valor_estimado', r: 'Valor estimado do investimento (R$)', t: 'moeda', req: (v, modo) => modo === 'publico' && v.precisa_cotacao !== true },
    { n: 'precisa_cotacao', r: 'Não sei o valor: é necessária cotação pelo Marketing', t: 'check' },
    { n: 'cotacao_previa', r: 'Já existe cotação prévia?', t: 'simnao' },
    { n: 'orcamento_link', r: 'Link do orçamento (Drive, OneDrive, SharePoint...)', t: 'link', se: v => tfSim(v, 'cotacao_previa') },
    { n: 'participacao_cliente', r: 'O cliente participa do investimento?', t: 'simnao', req: 'pub' },
    { n: 'valor_participacao', r: 'Valor da participação do cliente (R$)', t: 'moeda', req: 'pub', se: v => tfSim(v, 'participacao_cliente') },
    { n: 'contrapartida', r: 'Há contrapartida do cliente?', t: 'simnao', req: 'pub' },
    { n: 'contrapartidas', r: 'Quais contrapartidas', t: 'multi', lista: 'trade_contrapartida', se: v => tfSim(v, 'contrapartida') },
    { n: 'contrapartida_desc', r: 'Descreva a contrapartida', t: 'area', se: v => tfSim(v, 'contrapartida') },
    { n: 'compromisso_compra', r: 'Há compromisso de compra?', t: 'simnao', req: 'pub' },
    { n: 'valor_compromisso', r: 'Valor do compromisso de compra (R$)', t: 'moeda', req: 'pub', se: v => tfSim(v, 'compromisso_compra') },
    { n: 'outros_fornecedores', r: 'Outros fornecedores ou patrocinadores envolvidos', t: 'area' }
  ] },
  { id: 'resultados', titulo: 'Resultados esperados', resumo: 'Como medir o sucesso', campos: [
    { n: '_nota_obj', r: 'Os campos abaixo aparecem conforme os objetivos escolhidos. Os quatro últimos definem como os resultados serão medidos ao final da campanha.', t: 'nota' },
    { n: 'fat_referencia', r: 'Faturamento mensal de referência, antes da ação (R$)', t: 'moeda', req: 'pub', se: v => tfObjetivo(v, TF_RE_FAT) },
    { n: 'fat_esperado', r: 'Faturamento mensal esperado com a ação (R$)', t: 'moeda', req: 'pub', se: v => tfObjetivo(v, TF_RE_FAT) },
    { n: 'crescimento_pct', r: 'Crescimento esperado (%)', t: 'num', passo: 0.1, se: v => tfObjetivo(v, TF_RE_FAT), ajuda: 'Calculado a partir dos faturamentos quando ficar em branco.' },
    { n: 'meta_sellout', r: 'Meta de sell-out', t: 'texto', max: 200, se: v => tfObjetivo(v, TF_RE_FAT) },
    { n: 'novos_skus', r: 'Novos SKUs a incluir no mix', t: 'num', min: 0, passo: 1, se: v => tfObjetivo(v, TF_RE_MIX) },
    { n: 'participantes_impactados', r: 'Participantes a capacitar ou impactar', t: 'num', min: 0, passo: 1, se: v => tfObjetivo(v, TF_RE_PESSOAS) },
    { n: 'indicador_principal', r: 'Indicador principal de sucesso', t: 'texto', req: 'pub', max: 200, ph: 'Ex.: crescimento do faturamento mensal da linha X' },
    { n: 'fonte_dados', r: 'Fonte dos dados', t: 'texto', req: 'pub', max: 200, ph: 'Ex.: ERP, sell-out do cliente, lista de presença' },
    { n: 'periodo_acompanhamento', r: 'Período de acompanhamento', t: 'texto', req: 'pub', max: 120, ph: 'Ex.: 90 dias após a ação' },
    { n: 'responsavel_resultados', r: 'Responsável por enviar os resultados', t: 'texto', req: 'pub', max: 120 }
  ] },
  { id: 'cronograma', titulo: 'Cronograma e logística', resumo: 'Quando e onde', campos: [
    { n: 'data_inicio', r: 'Início desejado', t: 'data', req: 'sempre' },
    { n: 'data_fim', r: 'Encerramento desejado', t: 'data', req: 'sempre' },
    { n: '_aviso_prazo', r: '', t: 'aviso' },
    { n: 'justificativa_prazo', r: 'Justificativa do prazo', t: 'area', req: v => tfPrazoCurto(v), se: v => tfPrazoCurto(v), ph: 'Por que a ação precisa acontecer antes da antecedência mínima?' },
    { n: 'flexibilidade', r: 'Flexibilidade das datas', t: 'opcoes', op: ['Datas fixas', 'Pode ser ajustada em alguns dias', 'Totalmente flexível'], req: 'pub' },
    { n: 'data_limite_materiais', r: 'Data limite para receber os materiais', t: 'data', se: tfMateriais },
    { n: 'endereco_recebimento', r: 'Endereço de recebimento dos materiais', t: 'area', req: 'pub', se: tfMateriais },
    { n: 'responsavel_recebimento', r: 'Responsável pelo recebimento', t: 'texto', req: 'pub', max: 120, se: tfMateriais },
    { n: 'desloc_marketing', r: 'Requer deslocamento da equipe de Marketing?', t: 'simnao', req: 'pub' },
    { n: 'desloc_tecnica', r: 'Requer deslocamento da equipe técnica?', t: 'simnao', req: 'pub' },
    { n: 'obs_logistica', r: 'Observações de logística', t: 'area' }
  ] },
  { id: 'documentacao', titulo: 'Documentação, prazos e termo', resumo: 'Anexos, SLAs e ciência', campos: [
    { n: '_slas', r: '', t: 'slas' },
    { n: '_nota_links', r: 'Anexe os arquivos por link (Google Drive, OneDrive, SharePoint, WeTransfer...). Verifique se o link está liberado para o Marketing.', t: 'nota' },
    { n: 'fotos_link', r: 'Fotos do local ou do PDV', t: 'link', se: v => tfTem(v, 'pdv') || tfTem(v, 'evento') },
    { n: 'proposta_cliente_link', r: 'Proposta do cliente', t: 'link' },
    { n: 'orcamentos_link', r: 'Orçamentos de fornecedores', t: 'link' },
    { n: 'logos_link', r: 'Logotipos e artes', t: 'link' },
    { n: 'regulamento_link', r: 'Regulamento da campanha', t: 'link', se: v => tfTem(v, 'incentivo') },
    { n: 'obs_complementares', r: 'Observações complementares', t: 'area' },
    { n: 'aprovacao_gerente', r: 'Confirmo que o gerente regional aprovou previamente esta solicitação', t: 'check', req: 'pub', soPublico: true },
    { n: 'termo', r: TF_TERMO, t: 'check', req: 'pub', soPublico: true, termo: true }
  ] }
];
const TF_CAMPOS = TF_SECOES.flatMap(s => s.campos);
const TF_ENTRADAS = TF_CAMPOS.filter(c => !['nota', 'aviso', 'titulo', 'slas'].includes(c.t));

// ---------- SLAs do pedido (Admin → SLAs de campanhas) ----------
const TF_REFERENCIA_SLA = { envio: 'após o envio da solicitação', antes_inicio: 'antes do início da ação', apos_fim: 'após o encerramento da ação' };

function tfTextoDias(dias, contagem) {
  const n = Number(dias);
  return contagem === 'corridos' ? `${n} ${n === 1 ? 'dia corrido' : 'dias corridos'}` : `${n} ${n === 1 ? 'dia útil' : 'dias úteis'}`;
}

// Lista de prazos: p = { slas: [...], antecedencia_minima, antecedencia_dias_uteis }
function tfHtmlSlas(p, { titulo = 'Prazos (SLAs) do seu pedido', compacto = false } = {}) {
  const slas = (p && Array.isArray(p.slas)) ? p.slas : [];
  if (!slas.length && !(p && p.antecedencia_minima != null)) return '';
  const linha = (rotulo, quem, regra, direita, descricao) => `
    <li class="py-2 flex flex-wrap items-start gap-x-3 gap-y-0.5">
      <div class="flex-1 min-w-[12rem]">
        <p class="font-bold text-neutral-900">${escaparHtml(rotulo)}
          <span class="ml-1 text-[9px] font-black px-1.5 py-0.5 rounded ${quem === 'solicitante' ? 'bg-amber-100 text-amber-800' : 'bg-neutral-200 text-neutral-700'}">${quem === 'solicitante' ? 'SUA PARTE' : 'MARKETING'}</span></p>
        ${descricao && !compacto ? `<p class="text-[10px] text-neutral-500">${escaparHtml(descricao)}</p>` : ''}
      </div>
      <div class="text-right">
        <p class="text-[11px] text-neutral-700">${escaparHtml(regra)}</p>
        <p class="font-black text-neutral-900 tabular-nums">${direita}</p>
      </div>
    </li>`;
  const ate = prazo => prazo ? `até ${escaparHtml(formatarData(prazo))}` : '<span class="text-[10px] font-semibold text-neutral-400">informe as datas da ação</span>';
  let antecedencia = '';
  if (p && p.antecedencia_minima != null) {
    const tem = p.antecedencia_dias_uteis;
    const curto = tem != null && tem < p.antecedencia_minima;
    antecedencia = linha('Antecedência mínima para o início', 'solicitante', `${p.antecedencia_minima} dias úteis antes do início`,
      tem == null ? ate(null) : `<span class="${curto ? 'text-red-700' : 'text-emerald-700'}">${curto ? 'fora do prazo' : 'dentro do prazo'}</span>`,
      tem == null ? '' : `Seu pedido tem ${tem} dias úteis de antecedência${curto ? ' — abaixo do mínimo: será analisado como fora do prazo.' : '.'}`);
  }
  return `<div class="rounded-lg border border-neutral-300 bg-white">
    <div class="px-3 py-2 bg-neutral-900 text-white rounded-t-lg">
      <p class="text-xs font-black">⏱ ${escaparHtml(titulo)}</p>
      <p class="text-[10px] text-neutral-300">Conforme o tipo de ação escolhido e as datas informadas. Dias úteis: segunda a sexta.</p>
    </div>
    <ul class="px-3 divide-y divide-neutral-100 text-xs">
      ${antecedencia}
      ${slas.map(s => linha(s.etapa, s.responsavel, `${tfTextoDias(s.dias, s.contagem)} ${TF_REFERENCIA_SLA[s.referencia] || ''}`, ate(s.prazo), s.descricao)).join('')}
    </ul>
  </div>`;
}

async function tfBuscarSlas(dados) {
  const { data, error } = await clienteSupabase.rpc('trade_slas_previa', { p_dados: dados });
  if (error) { console.warn('SLAs:', error.message); return null; }
  return data;
}

async function tfAtualizarSlas() {
  const alvo = document.getElementById('tfSlas');
  if (!alvo) return;
  const v = tfValores(true);
  if (!v.tipo_acao) { alvo.innerHTML = ''; return; }
  const p = await tfBuscarSlas({ tipo_acao: v.tipo_acao, tipos_complementares: v.tipos_complementares || [], data_inicio: v.data_inicio || '', data_fim: v.data_fim || '' });
  alvo.innerHTML = p ? tfHtmlSlas(p) : '';
}

function tfObrigatorio(c, v) {
  if (!c.req) return false;
  if (typeof c.req === 'function') return !!c.req(v, tfModo);
  return c.req === 'sempre' || (c.req === 'pub' && tfModo === 'publico');
}

// ---------- HTML do formulário ----------
const tfCls = 'w-full border border-neutral-300 rounded-lg p-2 text-xs outline-none focus:ring-2 focus:ring-red-600 bg-white';

function tfOpcoesDe(c) {
  if (c.op) return c.op.map(o => Array.isArray(o) ? o : [o, o]);
  if (c.t === 'uf') return TF_UFS.map(u => [u, u]);
  return (tfOpcoes[c.lista] || []).map(o => [o.nome, o.nome]);
}

function tfHtmlCampo(c) {
  const id = `tf_${c.n}`;
  const largo = ['area', 'multi', 'check', 'nota', 'aviso', 'titulo'].includes(c.t);
  const envolver = (miolo, rotulo = true) => `
    <div data-campo="${c.n}" class="${largo ? 'sm:col-span-2' : ''}">
      ${rotulo ? `<label for="${id}" class="block text-[11px] font-bold text-neutral-800 mb-1">${escaparHtml(c.r)} <span data-ast="${c.n}" class="text-red-600 hidden">*</span></label>` : ''}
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
      return `<div data-campo="${c.n}" id="tfAvisoPrazo" class="sm:col-span-2 hidden text-[11px] rounded-lg p-2.5 border"></div>`;
    case 'slas':
      return `<div data-campo="${c.n}" id="tfSlas" class="sm:col-span-2" aria-live="polite"></div>`;
    case 'area':
      return envolver(`<textarea id="${id}" name="${c.n}" rows="3" ${c.max ? `maxlength="${c.max}"` : 'maxlength="2000"'} ${ph} class="${tfCls}"></textarea>`);
    case 'email':
      return envolver(`<input id="${id}" name="${c.n}" type="email" ${max} ${ph} autocomplete="email" class="${tfCls}">`);
    case 'num':
      return envolver(`<input id="${id}" name="${c.n}" type="number" inputmode="decimal" ${c.min !== undefined ? `min="${c.min}"` : ''} step="${c.passo || 'any'}" class="${tfCls}">`);
    case 'moeda':
      return envolver(`<input id="${id}" name="${c.n}" type="number" inputmode="decimal" min="0" max="100000000" step="0.01" placeholder="0,00" class="${tfCls}">`);
    case 'data':
      return envolver(`<input id="${id}" name="${c.n}" type="date" class="${tfCls}">`);
    case 'link':
      return envolver(`<input id="${id}" name="${c.n}" type="url" maxlength="1000" placeholder="https://..." pattern="https?://.+" class="${tfCls}">`);
    case 'cnpj':
      return envolver(`<input id="${id}" name="${c.n}" inputmode="numeric" maxlength="18" placeholder="00.000.000/0000-00" oninput="tfMascaraCnpj(this)" class="${tfCls}">`);
    case 'lista':
    case 'opcoes':
    case 'uf': {
      // No modo interno o solicitante pode ser qualquer pessoa: texto com sugestões do cadastro
      if (c.n === 'solicitante_nome' && tfModo === 'interno') {
        return envolver(`<input id="${id}" name="${c.n}" list="tfListaSolicitantes" maxlength="120" class="${tfCls}">
          <datalist id="tfListaSolicitantes">${tfOpcoesDe(c).map(([v]) => `<option value="${escaparHtml(v)}">`).join('')}</datalist>`);
      }
      const ops = tfOpcoesDe(c).map(([v, r]) => {
        const dias = c.dicaTipo ? (tfConfigTipo(v) || {}).dias : null;
        return `<option value="${escaparHtml(v)}">${escaparHtml(r)}${dias != null ? ` (mín. ${dias} dias úteis)` : ''}</option>`;
      }).join('');
      return envolver(`<select id="${id}" name="${c.n}" class="${tfCls}"><option value="">Selecione...</option>${ops}</select>`);
    }
    case 'multi': {
      const ops = tfOpcoesDe(c);
      if (!ops.length) return envolver(`<textarea id="${id}" name="${c.n}" rows="2" maxlength="1000" class="${tfCls}"></textarea>`);
      return envolver(`<div id="${id}" data-multi="${c.n}" data-rotulo="${escaparHtml(c.r)}" role="group" aria-label="${escaparHtml(c.r)}" class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        ${ops.map(([v, r], i) => `<label class="flex items-start gap-2 p-1.5 rounded border border-neutral-200 hover:bg-neutral-50 cursor-pointer">
          <input type="checkbox" name="${c.n}" value="${escaparHtml(v)}" ${i === 0 ? `id="${id}_0"` : ''} class="mt-0.5 accent-red-600"><span>${escaparHtml(r)}</span></label>`).join('')}
      </div>`);
    }
    case 'simnao':
      return envolver(`<div class="flex gap-2" role="radiogroup" aria-label="${escaparHtml(c.r)}">
        ${TF_SIM_NAO.map(([v, r], i) => `<label class="flex items-center gap-2 px-3 py-1.5 rounded border border-neutral-300 cursor-pointer hover:bg-neutral-50">
          <input type="radio" name="${c.n}" value="${v}" ${i === 0 ? `id="${id}"` : ''} class="accent-red-600"><span class="font-semibold">${r}</span></label>`).join('')}
      </div>`);
    case 'check':
      return `<div data-campo="${c.n}" class="sm:col-span-2">
        <label class="flex items-start gap-2 p-2.5 rounded-lg border ${c.termo ? 'border-red-200 bg-red-50' : 'border-neutral-200 bg-neutral-50'} cursor-pointer">
          <input id="${id}" type="checkbox" name="${c.n}" value="true" class="mt-0.5 accent-red-600">
          <span class="${c.termo ? 'text-[11px] text-neutral-800' : 'font-semibold text-neutral-800'}">${c.termo ? '<strong class="block mb-0.5 text-red-800">Termo de ciência e responsabilidade</strong>' : ''}${escaparHtml(c.r)} <span data-ast="${c.n}" class="text-red-600 hidden">*</span></span>
        </label></div>`;
    default:
      return envolver(`<input id="${id}" name="${c.n}" type="text" ${max} ${ph} class="${tfCls}">`);
  }
}

function tfHtmlPassos() {
  return TF_SECOES.map((s, i) => `
    <section data-passo="${i}" class="${i === 0 ? '' : 'hidden'} space-y-3" aria-labelledby="tfTituloPasso${i}">
      <div>
        <p class="text-[10px] font-black uppercase tracking-widest text-red-600">Passo ${i + 1} de ${TF_SECOES.length}</p>
        <h3 id="tfTituloPasso${i}" class="text-sm font-black text-neutral-900">${escaparHtml(s.titulo)}</h3>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        ${s.campos.filter(c => !(c.soPublico && tfModo !== 'publico')).map(tfHtmlCampo).join('')}
      </div>
    </section>`).join('');
}

function tfGarantirModal() {
  if (document.getElementById('tfModal')) return;
  document.body.insertAdjacentHTML('beforeend', `
  <div id="tfModal" class="fixed inset-0 bg-black bg-opacity-70 backdrop-blur-sm hidden z-[57] flex items-start sm:items-center justify-center p-2 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="tfTitulo">
    <div class="bg-white rounded-xl w-full max-w-3xl shadow-2xl border-t-4 border-red-600 max-h-[97vh] flex flex-col">
      <div class="shrink-0 px-5 pt-4 pb-3 border-b border-neutral-200 flex justify-between items-start gap-3">
        <div>
          <p class="text-[10px] font-black uppercase tracking-widest text-neutral-500">Universal Trade Hub</p>
          <h2 id="tfTitulo" class="text-base font-black text-neutral-900 leading-tight">Solicitação de ação de Trade Marketing</h2>
          <p id="tfSubtitulo" class="text-[11px] text-neutral-500"></p>
        </div>
        <button type="button" onclick="tfFechar()" aria-label="Fechar" class="text-neutral-400 hover:text-black text-xl leading-none px-1">×</button>
      </div>
      <nav id="tfEtapas" class="shrink-0 px-3 py-2 border-b border-neutral-100 flex gap-1 overflow-x-auto custom-scrollbar text-[10px] font-bold" aria-label="Passos do formulário"></nav>
      <form id="tfForm" novalidate onsubmit="tfEnviar(event)" oninput="tfAoMudar(event)" onchange="tfAoMudar(event)" class="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 text-xs"></form>
      <div id="tfRodape" class="shrink-0 px-5 py-3 border-t border-neutral-200 flex flex-wrap items-center gap-2"></div>
    </div>
  </div>`);
}

// ---------- Abertura ----------
async function tfCarregarOpcoes() {
  const { data, error } = await clienteSupabase.rpc('trade_opcoes_publicas');
  if (error) throw error;
  tfOpcoes = data || {};
}

async function tfAbrirPublico() {
  tfModo = 'publico';
  tfCampanha = null;
  try {
    await tfCarregarOpcoes();
  } catch (erro) {
    notificar(`Não foi possível abrir o formulário: ${mensagemErro(erro)}`, 'erro');
    return;
  }
  tfMontar();
  // Rascunho salvo neste aparelho
  let rascunho = null;
  try { rascunho = JSON.parse(localStorage.getItem(TF_RASCUNHO) || 'null'); } catch (e) { rascunho = null; }
  if (rascunho && typeof rascunho === 'object') {
    tfPreencher(rascunho);
    tfAtualizar();
    notificar('Rascunho recuperado: continue de onde parou.');
  }
}

async function tfAbrirInterno(campanha = null) {
  if (campanha ? !pode('campanhas.alterar') : !pode('campanhas.inserir')) {
    notificar('Seu grupo não tem permissão para esta ação.', 'erro');
    return;
  }
  tfModo = 'interno';
  tfCampanha = campanha;
  try {
    await tfCarregarOpcoes();
  } catch (erro) {
    notificar(`Não foi possível abrir o formulário: ${mensagemErro(erro)}`, 'erro');
    return;
  }
  tfMontar();
  if (campanha) {
    tfPreencher({
      ...(campanha.dados || {}),
      titulo: campanha.titulo, tipo_acao: campanha.tipo_acao, tipos_complementares: campanha.tipos_complementares || [],
      regional: campanha.regional || '', solicitante_nome: campanha.solicitante_nome || '', solicitante_email: campanha.solicitante_email || '',
      cliente_razao: campanha.cliente_razao || '', cliente_fantasia: campanha.cliente_fantasia || '', cliente_cnpj: tfFormatarCnpj(campanha.cliente_cnpj || ''),
      cliente_codigo_erp: campanha.cliente_codigo_erp || '', cliente_cidade: campanha.cliente_cidade || '', cliente_uf: campanha.cliente_uf || '',
      valor_estimado: campanha.valor_estimado ?? '', data_inicio: campanha.data_inicio, data_fim: campanha.data_fim
    });
  } else {
    tfPreencher({ solicitante_nome: usuarioLogado ? usuarioLogado.nome : '', solicitante_email: usuarioLogado ? (usuarioLogado.email || '') : '' });
  }
  tfAtualizar();
}

function tfMontar() {
  tfGarantirModal();
  tfPasso = 0;
  tfVisitado = tfModo === 'interno' ? TF_SECOES.length - 1 : 0;
  document.getElementById('tfTitulo').textContent = tfModo === 'publico' ? 'Solicitação de ação de Trade Marketing'
    : (tfCampanha ? `Editar campanha ${tfCampanha.codigo}` : 'Nova campanha de Trade Marketing');
  document.getElementById('tfSubtitulo').textContent = tfModo === 'publico'
    ? 'Preencha os passos abaixo. Campos com * são obrigatórios. O rascunho fica salvo neste aparelho até o envio.'
    : 'Criação pela equipe de Marketing: só o nome, o tipo e as datas são obrigatórios. A campanha entra direto em análise.';
  const form = document.getElementById('tfForm');
  form.innerHTML = tfHtmlPassos() + `
    <div class="absolute -left-[9999px] w-px h-px overflow-hidden" aria-hidden="true">
      <label for="tf_site">Não preencha este campo</label><input id="tf_site" name="site" type="text" tabindex="-1" autocomplete="off">
    </div>`;
  form.classList.add('relative');
  if (tfModo === 'publico') tfAvisoConfiguracao(form);
  const inicio = document.getElementById('tf_data_inicio');
  if (inicio && !tfCampanha) inicio.min = dataLocalISO();
  document.getElementById('tfModal').classList.remove('hidden');
  tfAtualizar();
  tfMostrar(0);
}

// Formulário público sem solicitantes ou regionais cadastrados não consegue ser enviado
function tfAvisoConfiguracao(form) {
  const faltam = [['trade_solicitante', 'solicitantes'], ['trade_regional', 'regionais'], ['trade_tipo_acao', 'tipos de ação']]
    .filter(([l]) => !(tfOpcoes[l] || []).length).map(([, r]) => r);
  if (!faltam.length) return;
  form.insertAdjacentHTML('afterbegin', `<div class="mb-3 p-3 rounded-lg border border-amber-300 bg-amber-50 text-[11px] text-amber-900 font-semibold">
    O formulário ainda está em configuração pelo Marketing (faltam ${faltam.join(', ')}). Se o seu nome ou a sua regional não aparecerem, fale com o Marketing.</div>`);
}

function tfFechar() {
  const m = document.getElementById('tfModal');
  if (m) m.classList.add('hidden');
  if (location.hash === '#solicitar-trade') history.replaceState(null, '', location.pathname + location.search);
}

// ---------- Leitura, preenchimento e regras dinâmicas ----------
function tfLer(c, somenteAtivos) {
  const form = document.getElementById('tfForm');
  const els = [...form.querySelectorAll(`[name="${c.n}"]`)];
  if (!els.length) return undefined;
  if (somenteAtivos && els[0].disabled) return undefined;
  if (els[0].type === 'checkbox' && els[0].closest('[data-multi]')) return els.filter(e => e.checked).map(e => e.value);
  if (els[0].type === 'checkbox') return els[0].checked;
  if (els[0].type === 'radio') { const s = els.find(e => e.checked); return s ? s.value : ''; }
  return els[0].value.trim();
}

function tfValores(somenteAtivos = false) {
  const v = {};
  TF_ENTRADAS.forEach(c => { const x = tfLer(c, somenteAtivos); if (x !== undefined) v[c.n] = x; });
  return v;
}

function tfPreencher(obj) {
  const form = document.getElementById('tfForm');
  TF_ENTRADAS.forEach(c => {
    if (!(c.n in obj)) return;
    const val = obj[c.n];
    const els = [...form.querySelectorAll(`[name="${c.n}"]`)];
    if (!els.length) return;
    if (els[0].type === 'checkbox' && els[0].closest('[data-multi]')) {
      const arr = Array.isArray(val) ? val : [];
      els.forEach(e => { e.checked = arr.includes(e.value); });
    } else if (els[0].type === 'checkbox') {
      els[0].checked = val === true;
    } else if (els[0].type === 'radio') {
      els.forEach(e => { e.checked = e.value === val; });
    } else {
      const texto = Array.isArray(val) ? val.join(', ') : (val === null || val === undefined ? '' : String(val));
      // Opção que saiu do cadastro (renomeada ou desativada) continua visível na edição
      if (els[0].tagName === 'SELECT' && texto && ![...els[0].options].some(o => o.value === texto)) {
        els[0].insertAdjacentHTML('beforeend', `<option value="${escaparHtml(texto)}">${escaparHtml(texto)}</option>`);
      }
      els[0].value = texto;
    }
  });
}

function tfAtualizar() {
  const form = document.getElementById('tfForm');
  if (!form) return;
  const v = tfValores();
  TF_CAMPOS.forEach(c => {
    const caixa = form.querySelector(`[data-campo="${c.n}"]`);
    if (!caixa) return;
    const visivel = !c.se || !!c.se(v);
    caixa.classList.toggle('hidden', !visivel);
    caixa.querySelectorAll('input,select,textarea').forEach(el => { el.disabled = !visivel; });
    const obrig = visivel && tfObrigatorio(c, v);
    const ast = caixa.querySelector(`[data-ast="${c.n}"]`);
    if (ast) ast.classList.toggle('hidden', !obrig);
    const grupo = caixa.querySelector('[data-multi]');
    if (grupo) grupo.dataset.obrig = obrig ? '1' : '';
    else {
      const el = caixa.querySelector(`[name="${c.n}"]`);
      if (el) el.required = obrig;
    }
  });

  // Ações complementares: o tipo principal não aparece como complementar
  form.querySelectorAll('input[name="tipos_complementares"]').forEach(el => {
    const ehPrincipal = el.value === v.tipo_acao;
    el.closest('label').classList.toggle('hidden', ehPrincipal);
    if (ehPrincipal) el.checked = false;
  });

  // Validações que o navegador não faz sozinho
  const cnpj = form.querySelector('[name="cliente_cnpj"]');
  if (cnpj) cnpj.setCustomValidity(cnpj.value && !tfCnpjValido(cnpj.value) ? 'CNPJ inválido: confira os 14 dígitos.' : '');
  const fim = form.querySelector('[name="data_fim"]');
  if (fim) fim.setCustomValidity(v.data_inicio && v.data_fim && v.data_fim < v.data_inicio ? 'O encerramento precisa ser no mesmo dia ou depois do início.' : '');
  const ini = form.querySelector('[name="data_inicio"]');
  if (ini) {
    const mudouData = !tfCampanha || v.data_inicio !== tfCampanha.data_inicio;
    ini.setCustomValidity(v.data_inicio && mudouData && v.data_inicio < dataLocalISO() ? 'O início não pode estar no passado.' : '');
  }
  const contempladas = form.querySelector('[name="lojas_contempladas"]');
  if (contempladas) contempladas.setCustomValidity(v.lojas_total !== '' && v.lojas_contempladas !== '' && Number(v.lojas_contempladas) > Number(v.lojas_total)
    ? 'As lojas contempladas não podem passar do total de lojas.' : '');
  const valor = form.querySelector('[name="valor_estimado"]');
  if (valor && v.precisa_cotacao === true && tfModo === 'publico') valor.placeholder = 'Opcional (cotação pelo Marketing)';

  // Antecedência mínima
  const aviso = document.getElementById('tfAvisoPrazo');
  if (aviso) {
    if (v.data_inicio && v.tipo_acao) {
      const minimo = tfAntecedenciaMinima(v);
      const dias = tfDiasUteis(tfDataBase(), v.data_inicio);
      const curto = dias < minimo;
      aviso.className = `sm:col-span-2 text-[11px] rounded-lg p-2.5 border font-semibold ${curto ? 'bg-red-50 border-red-300 text-red-800' : 'bg-emerald-50 border-emerald-300 text-emerald-800'}`;
      aviso.textContent = curto
        ? `Atenção: faltam ${dias} dias úteis até o início, e a antecedência mínima para este tipo de ação é de ${minimo} dias úteis. Justifique o prazo abaixo; a solicitação será analisada como fora do prazo.`
        : `Prazo adequado: ${dias} dias úteis de antecedência (mínimo de ${minimo} para este tipo de ação).`;
    } else {
      aviso.className = 'hidden';
    }
  }
  tfRenderEtapas();
}

function tfAoMudar(e) {
  tfAtualizar();
  if (e && e.target && e.target.name === 'site') return;
  if (tfModo !== 'publico') return;
  clearTimeout(tfTimerRascunho);
  tfTimerRascunho = setTimeout(() => {
    try { localStorage.setItem(TF_RASCUNHO, JSON.stringify(tfValores())); } catch (err) { /* armazenamento indisponível */ }
  }, 600);
}

function tfFormatarCnpj(valor) {
  const d = String(valor || '').replace(/\D/g, '').slice(0, 14);
  return d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
}
function tfMascaraCnpj(el) { el.value = tfFormatarCnpj(el.value); }

// ---------- Passos ----------
function tfRenderEtapas() {
  const nav = document.getElementById('tfEtapas');
  if (!nav) return;
  nav.innerHTML = TF_SECOES.map((s, i) => {
    const atual = i === tfPasso;
    const liberado = i <= tfVisitado;
    return `<button type="button" ${liberado ? `onclick="tfIr(${i})"` : 'disabled'} ${atual ? 'aria-current="step"' : ''}
      class="px-2 py-1 rounded whitespace-nowrap border ${atual ? 'bg-red-600 text-white border-red-600' : liberado ? 'border-neutral-300 text-neutral-700 hover:bg-neutral-100' : 'border-neutral-200 text-neutral-300 cursor-not-allowed'}">${i + 1}. ${escaparHtml(s.titulo)}</button>`;
  }).join('');
  const ativo = nav.querySelector('[aria-current]');
  if (ativo && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = Math.max(0, ativo.offsetLeft - nav.clientWidth / 2);
  tfRenderRodape();
}

function tfRenderRodape() {
  const r = document.getElementById('tfRodape');
  if (!r) return;
  const ultimo = tfPasso === TF_SECOES.length - 1;
  const btn = 'px-4 py-2 rounded-lg text-xs font-black';
  r.innerHTML = `
    ${tfPasso > 0 ? `<button type="button" onclick="tfIr(${tfPasso - 1})" class="${btn} border border-neutral-300 text-neutral-800 hover:bg-neutral-100">← Voltar</button>` : ''}
    ${tfModo === 'publico' ? `<button type="button" onclick="tfLimpar()" class="text-[11px] font-bold text-neutral-500 hover:text-red-600 underline">Limpar formulário</button>` : ''}
    <span class="flex-1"></span>
    ${!ultimo ? `<button type="button" onclick="tfProximo()" class="${btn} ${tfModo === 'publico' ? 'bg-red-600 hover:bg-red-700 text-white' : 'border border-neutral-300 text-neutral-800 hover:bg-neutral-100'}">Próximo →</button>` : ''}
    ${ultimo || tfModo === 'interno' ? `<button type="submit" form="tfForm" class="${btn} bg-red-600 hover:bg-red-700 text-white">${tfModo === 'publico' ? 'Enviar solicitação' : (tfCampanha ? 'Salvar alterações' : 'Criar campanha')}</button>` : ''}`;
}

function tfMostrar(i) {
  tfPasso = i;
  tfVisitado = Math.max(tfVisitado, i);
  document.querySelectorAll('#tfForm [data-passo]').forEach(s => s.classList.toggle('hidden', Number(s.dataset.passo) !== i));
  document.getElementById('tfForm').scrollTop = 0;
  tfRenderEtapas();
  if (i === TF_SECOES.length - 1) tfAtualizarSlas();
}

function tfValidarPasso(i) {
  const passo = document.querySelector(`#tfForm [data-passo="${i}"]`);
  if (!passo) return true;
  for (const el of passo.querySelectorAll('input,select,textarea')) {
    if (el.disabled || el.name === 'site' || el.closest('[data-multi]')) continue;
    if (!el.checkValidity()) {
      tfMostrar(i);
      el.reportValidity();
      return false;
    }
  }
  for (const grupo of passo.querySelectorAll('[data-multi]')) {
    if (grupo.dataset.obrig !== '1' || grupo.querySelector('input:checked')) continue;
    tfMostrar(i);
    notificar(`Marque ao menos uma opção em "${grupo.dataset.rotulo}".`, 'erro');
    const primeiro = grupo.querySelector('input:not(:disabled)');
    if (primeiro) primeiro.focus();
    return false;
  }
  return true;
}

function tfIr(i) {
  if (i < 0 || i >= TF_SECOES.length) return;
  if (i > tfPasso && tfModo === 'publico') {
    for (let p = tfPasso; p < i; p++) if (!tfValidarPasso(p)) return;
  }
  tfMostrar(i);
}
function tfProximo() { tfIr(tfPasso + 1); }

async function tfLimpar() {
  const r = await abrirDialogo({
    titulo: 'Limpar o formulário?', mensagem: 'Tudo o que foi preenchido será apagado deste aparelho.',
    botoes: [{ rotulo: 'Cancelar', valor: null }, { rotulo: 'Limpar', valor: 'ok', estilo: 'vermelho' }]
  });
  if (r.valor !== 'ok') return;
  try { localStorage.removeItem(TF_RASCUNHO); } catch (e) { /* sem armazenamento */ }
  tfMontar();
}

// ---------- Envio ----------
function tfColetar() {
  const v = tfValores(true);
  const d = {};
  TF_ENTRADAS.forEach(c => {
    if (!(c.n in v)) return;
    const x = v[c.n];
    if (Array.isArray(x)) { if (x.length) d[c.n] = x; return; }
    if (c.t === 'check') { d[c.n] = x === true; return; }
    if (x === '' || x === null) return;
    if (c.t === 'moeda' || c.t === 'num') { const n = Number(x); if (Number.isFinite(n)) d[c.n] = n; return; }
    d[c.n] = x;
  });
  if (d.cliente_cnpj) d.cliente_cnpj = d.cliente_cnpj.replace(/\D/g, '');
  if (d.crescimento_pct === undefined && d.fat_referencia > 0 && d.fat_esperado !== undefined) {
    d.crescimento_pct = Math.round(((d.fat_esperado - d.fat_referencia) / d.fat_referencia) * 1000) / 10;
  }
  d.modelos = [...tfModelos(d)];
  const site = document.getElementById('tf_site');
  if (site && site.value) d.site = site.value;
  return d;
}

async function tfEnviar(e) {
  e.preventDefault();
  // Enter num campo do meio do formulário público avança em vez de enviar
  if (tfModo === 'publico' && tfPasso < TF_SECOES.length - 1) { tfProximo(); return; }
  for (let i = 0; i < TF_SECOES.length; i++) if (!tfValidarPasso(i)) return;
  const dados = tfColetar();

  await comBotaoOcupado(e, async () => {
    if (tfModo === 'publico') {
      const { data, error } = await clienteSupabase.rpc('trade_solicitar', { p_dados: dados });
      if (error) { notificar(mensagemErro(error), 'erro'); return; }
      try { localStorage.removeItem(TF_RASCUNHO); } catch (err) { /* sem armazenamento */ }
      const slas = await tfBuscarSlas(dados);
      tfMostrarSucesso(data, dados, slas);
      return;
    }
    const { data, error } = await clienteSupabase.rpc('campanha_salvar', { p_campanha_id: tfCampanha ? tfCampanha.id : null, p_dados: dados });
    if (error) { notificar(mensagemErro(error), 'erro'); return; }
    const editando = !!tfCampanha;
    tfFechar();
    notificar(editando ? 'Campanha atualizada.' : 'Campanha criada e enviada para análise.');
    await recarregarDados();
    if (typeof cpAbrirDetalhe === 'function' && data) cpAbrirDetalhe(data);
  });
}

function tfMostrarSucesso(codigo, dados, slas = null) {
  document.getElementById('tfEtapas').innerHTML = '';
  document.getElementById('tfRodape').innerHTML = `<span class="flex-1"></span>
    <button type="button" onclick="tfMontar()" class="px-4 py-2 rounded-lg text-xs font-black border border-neutral-300 hover:bg-neutral-100">Nova solicitação</button>
    <button type="button" onclick="tfFechar()" class="px-4 py-2 rounded-lg text-xs font-black bg-red-600 hover:bg-red-700 text-white">Concluir</button>`;
  document.getElementById('tfForm').innerHTML = `
    <div class="text-center py-6 space-y-3">
      <div class="text-4xl" aria-hidden="true">✅</div>
      <h3 class="text-base font-black text-neutral-900">Solicitação enviada!</h3>
      <p class="text-xs text-neutral-600">Guarde o código para acompanhar com o Marketing:</p>
      <p class="inline-block text-lg font-black font-mono tracking-wider bg-neutral-900 text-white px-4 py-2 rounded-lg">${escaparHtml(codigo || '')}</p>
      <p class="text-[11px] text-neutral-500 max-w-md mx-auto">
        "${escaparHtml(dados.titulo || '')}" foi recebida e passa agora pela triagem e análise do Marketing
        (validação, matriz de priorização e decisão). O retorno será enviado para ${escaparHtml(dados.solicitante_email || 'o seu e-mail')}.
      </p>
      ${slas ? `<div class="text-left max-w-xl mx-auto pt-2">${tfHtmlSlas(slas, { titulo: `Prazos (SLAs) do pedido ${codigo || ''}` })}
        <p class="text-[10px] text-neutral-500 mt-1">Anote ou faça uma captura desta tela: os itens "SUA PARTE" dependem de você para a ação acontecer no prazo.</p></div>` : ''}
    </div>`;
}

// ---------- Visualização da solicitação (detalhe da campanha) ----------
function tfFormatarValor(c, x) {
  if (x === null || x === undefined || x === '' || (Array.isArray(x) && !x.length)) return '';
  if (Array.isArray(x)) return x.map(escaparHtml).join(', ');
  if (c.t === 'moeda') return escaparHtml(formatarMoeda(Number(x)));
  if (c.t === 'data') return escaparHtml(formatarData(x));
  if (c.t === 'simnao') return x === 'sim' ? 'Sim' : x === 'nao' ? 'Não' : escaparHtml(x);
  if (c.t === 'check') return x === true ? 'Sim' : 'Não';
  if (c.t === 'cnpj') return escaparHtml(tfFormatarCnpj(x));
  if (c.t === 'num') return escaparHtml(Number(x).toLocaleString('pt-BR'));
  if (c.t === 'link') {
    const url = String(x);
    return /^https?:\/\//i.test(url)
      ? `<a href="${escaparHtml(url)}" target="_blank" rel="noopener noreferrer" class="text-red-700 underline break-all">${escaparHtml(url)}</a>`
      : escaparHtml(url);
  }
  return `<span class="whitespace-pre-line">${escaparHtml(String(x))}</span>`;
}

// Seções da solicitação com os valores preenchidos (para a campanha c)
function tfHtmlResumo(c) {
  const d = { ...(c.dados || {}) };
  ['titulo', 'tipo_acao', 'regional', 'solicitante_nome', 'solicitante_email', 'cliente_razao', 'cliente_fantasia', 'cliente_cnpj',
    'cliente_codigo_erp', 'cliente_cidade', 'cliente_uf', 'valor_estimado', 'data_inicio', 'data_fim'].forEach(k => { if (c[k] !== null && c[k] !== undefined) d[k] = c[k]; });
  d.tipos_complementares = c.tipos_complementares || [];
  d.termo = d.termo_aceito === true;
  return TF_SECOES.map((s, i) => {
    const linhas = s.campos.filter(f => !['nota', 'aviso', 'titulo', 'slas'].includes(f.t))
      .map(f => ({ f, valor: tfFormatarValor(f, d[f.n]) })).filter(x => x.valor !== '');
    if (!linhas.length) return '';
    return `<details class="border border-neutral-200 rounded-lg" ${i < 2 ? 'open' : ''}>
      <summary class="px-3 py-2 cursor-pointer text-xs font-black text-neutral-900 bg-neutral-50 rounded-lg">${i + 1}. ${escaparHtml(s.titulo)}</summary>
      <dl class="p-3 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs">
        ${linhas.map(({ f, valor }) => `<div class="${['area', 'multi', 'check'].includes(f.t) ? 'sm:col-span-2' : ''}">
          <dt class="text-[10px] uppercase font-bold text-neutral-500">${f.termo ? 'Termo de ciência aceito' : escaparHtml(f.r)}</dt>
          <dd class="font-semibold text-neutral-900 break-words">${valor}</dd></div>`).join('')}
      </dl>
    </details>`;
  }).join('');
}

// Link direto para o formulário: …/#solicitar-trade
function tfVerificarLink() {
  if (location.hash === '#solicitar-trade') tfAbrirPublico();
}
window.addEventListener('DOMContentLoaded', tfVerificarLink);
window.addEventListener('hashchange', tfVerificarLink);
document.addEventListener('keydown', ev => {
  const m = document.getElementById('tfModal');
  const dialogo = document.getElementById('modalDialogo');
  if (ev.key === 'Escape' && m && !m.classList.contains('hidden') && (!dialogo || dialogo.classList.contains('hidden'))) tfFechar();
});
