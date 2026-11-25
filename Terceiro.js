/**
 * Página de auditoria de um terceiro numa semana: junta o que o Santri registra, o que a planilha de frete pagou,
 * as notas fiscais e o histórico das semanas anteriores, e aponta o que merece conferência.
 * Funções puras (não tocam na planilha): a leitura dos dados fica em Api.js (auditoriaTerceiro).
 */

/** Quantas semanas anteriores entram na comparação. */
var SEMANAS_HISTORICO_TERCEIRO = 8;
/** Quantas semanas o calendário de entregas mostra (a semana em análise é a última). */
var SEMANAS_CALENDARIO_TERCEIRO = 26;
/** Variação do valor da semana, contra a média das anteriores, a partir da qual vale olhar (em %). */
var VARIACAO_ATENCAO_TERCEIRO = 30;

/**
 * @param {Object[]} semanas   saída de resumirSemanas (ordem crescente; a última é a semana em análise)
 * @param {string} chave       chave do grupo do terceiro (g.chave)
 * @param {Object|null} auditoria  saída de auditarFretePeriodo da semana (null = frete não configurado)
 * @param {Object[]} notas     [{numero, emissao, valor, inicio, fim, arquivo, conferencia}] que tocam a semana
 * @param {{personalizado: boolean}} [opcoes] personalizado = a última "semana" é um período de corte (não tem 7 dias): não compara com a média semanal
 * @return {Object|null} null se o terceiro não tem manifestos na semana
 */
function montarAuditoriaTerceiro(semanas, chave, auditoria, notas, opcoes) {
  var personalizado = !!(opcoes && opcoes.personalizado);
  var atual = semanas[semanas.length - 1];
  var grupoDe = function (s) { return s.linhas.filter(function (g) { return g.chave === chave; })[0] || null; };
  var g = atual ? grupoDe(atual) : null;
  if (!g) return null;

  // ── a semana em números ──
  var itens = auditoria ? auditoria.itens : null;
  var itemDe = {};
  (itens || []).forEach(function (i) { if (i.noSantri) itemDe[i.manifesto] = i; });

  var entregas = 0, enderecos = 0, comEntrega = 0;
  g.manifestos.forEach(function (m) {
    if (ehCancelado(m.status)) return;
    if (typeof m.entregas === 'number') { entregas += m.entregas; comEntrega++; }
    if (typeof m.enderecos === 'number') enderecos += m.enderecos;
  });
  var validos = g.qtd - g.cancelados;

  var manifestos = g.manifestos.map(function (m) {
    var a = itemDe[m.manifesto] || null;
    return {
      manifesto: m.manifesto, status: m.status, cadastro: m.cadastro, baixa: m.baixa, valor: m.valor, veiculo: m.veiculo, motorista: m.motorista,
      entregas: m.entregas, enderecos: m.enderecos, pesoProdutos: m.pesoProdutos, empresa: m.empresa, importacao: m.importacao, ultimaImportacao: m.ultimaImportacao,
      arquivo: m.arquivo, linhaArquivo: m.linhaArquivo, importadoEm: m.importadoEm, atualizadoEm: m.atualizadoEm,
      frete: a ? {
        status: a.status, rotulo: a.rotulo, nivel: a.nivel, resumo: a.resumo, tabela: a.tabela, valorPago: a.valorPago, acrescimo: a.acrescimo,
        qtdPedidos: a.qtdPedidos, residual: a.residual
      } : null
    };
  });

  // ── frete pago ──
  var frete = null;
  if (auditoria) {
    frete = { valorPago: 0, tabela: 0, acrescimo: 0, acrescimoSemMotivo: 0, erros: 0, avisos: 0, conferem: 0, semFrete: 0, semLancamento: 0, santriComparavel: 0, pagoComparavel: 0, comparados: 0 };
    g.manifestos.forEach(function (m) {
      if (ehCancelado(m.status)) return;
      var a = itemDe[m.manifesto];
      if (!a) { frete.semLancamento++; return; }       // sem pedido na planilha e sem valor no Santri: nada a conferir
      if (a.valorPago !== null) { frete.valorPago += a.valorPago; frete.tabela += a.tabela; }
      if (a.valorPago === null && a.status === 'SEM_FRETE') frete.semFrete++;
      frete.acrescimo += a.acrescimo;
      if (a.status === 'ACRESCIMO_SEM_MOTIVO') frete.acrescimoSemMotivo += a.acrescimo;
      if (a.valorSantri !== null && a.valorPago !== null) { frete.comparados++; frete.santriComparavel += a.valorSantri; frete.pagoComparavel += a.valorPago; }
      if (a.nivel === 'erro') frete.erros++; else if (a.nivel === 'aviso') frete.avisos++; else if (a.nivel === 'ok') frete.conferem++;
    });
    ['valorPago', 'tabela', 'acrescimo', 'acrescimoSemMotivo', 'santriComparavel', 'pagoComparavel'].forEach(function (k) { frete[k] = arredondar2(frete[k]); });
    frete.diferencaSantri = arredondar2(frete.pagoComparavel - frete.santriComparavel);
  }

  // ── calendário: entregas por dia (data de cadastro), em todas as semanas recebidas ──
  var porDia = {}, totalCal = 0, maxCal = 0;
  semanas.forEach(function (s) {
    var x = grupoDe(s);
    if (!x) return;
    x.manifestos.forEach(function (m) {
      if (ehCancelado(m.status)) return;
      var r = dataHoraBR(m.cadastro);
      if (!r || r.invalida) return;
      var d = porDia[r.iso] || (porDia[r.iso] = { d: r.iso, entregas: 0, manifestos: 0 });
      d.manifestos++;
      if (typeof m.entregas === 'number') d.entregas += m.entregas;
    });
  });
  var dias = Object.keys(porDia).sort().map(function (k) {
    totalCal += porDia[k].entregas; maxCal = Math.max(maxCal, porDia[k].entregas);
    return porDia[k];
  });
  var calendario = { inicio: semanas[0].inicio, fim: atual.fim, dias: dias, totalEntregas: totalCal, maxEntregas: maxCal };

  // ── histórico: as semanas anteriores deste terceiro ──
  semanas = semanas.slice(-(SEMANAS_HISTORICO_TERCEIRO + 1));
  var historico = semanas.map(function (s) {
    var x = grupoDe(s);
    return { inicio: s.inicio, fim: s.fim, qtd: x ? x.qtd - x.cancelados : 0, valor: x ? x.valor : 0, abertos: x ? x.abertos : 0, atual: s === atual };
  });
  var anteriores = historico.filter(function (s) { return !s.atual && s.qtd > 0 && s.valor > 0; });
  var soma = anteriores.reduce(function (t, s) { return t + s.valor; }, 0), somaQtd = anteriores.reduce(function (t, s) { return t + s.qtd; }, 0);
  var comparativo = {
    semanasBase: anteriores.length,
    mediaValor: anteriores.length ? arredondar2(soma / anteriores.length) : null,
    mediaQtd: anteriores.length ? Math.round(somaQtd / anteriores.length * 10) / 10 : null,
    variacao: anteriores.length && soma > 0 ? Math.round((g.valor - soma / anteriores.length) / (soma / anteriores.length) * 1000) / 10 : null
  };

  if (personalizado) comparativo.variacao = null;   // período de corte não tem 7 dias: comparar com a média semanal enganaria

  // ── notas fiscais que cobrem a semana ──
  var listaNotas = (notas || []).map(function (n) {
    var c = n.conferencia || {};
    return { numero: n.numero, emissao: n.emissao, valor: n.valor, inicio: n.inicio, fim: n.fim, arquivo: n.arquivo || '', status: c.status || '', resumo: c.resumo || '', diferenca: c.diferenca, total: c.total, avisos: c.avisos || [] };
  });

  // ── pontos de atenção ──
  var pontos = [];
  // Cada ponto pode trazer uma `acao`: para onde a tela leva quem clica (filtrar a lista, abrir o dossiê, ir às notas...).
  var ponto = function (nivel, titulo, texto, acao) { pontos.push({ nivel: nivel, titulo: titulo, texto: texto, acao: acao || null }); };
  var validosM = g.manifestos.filter(function (m) { return !ehCancelado(m.status); });
  var numeros = function (lista) { return lista.map(function (m) { return m.manifesto; }); };
  var doFrete = function (teste) { return numeros(validosM.filter(function (m) { return itemDe[m.manifesto] && teste(itemDe[m.manifesto]); })); };
  var verLista = function (nums, rotulo) { return nums.length ? { tipo: 'filtro', manifestos: nums, rotulo: rotulo } : null; };
  var abrirDossie = function (nums) { return nums.length ? { tipo: 'dossie', manifestos: nums, rotulo: nums.length === 1 ? 'Abrir o manifesto' : 'Abrir os ' + nums.length + ' manifestos' } : null; };
  if (!g.cadastrado) ponto('aviso', 'Fora do cadastro de terceiros', 'Estes manifestos não estão ligados a nenhum terceiro cadastrado (placa ou código do motorista desconhecidos).');
  if (g.abertos) ponto('aviso', g.abertos === 1 ? '1 manifesto em aberto' : g.abertos + ' manifestos em aberto', 'Ainda não foram baixados no Santri: o valor a pagar da semana pode mudar.',
    verLista(numeros(validosM.filter(function (m) { return !ehBaixado(m.status); })), 'Ver na lista'));
  if (g.semValor && !g.abertos) ponto('aviso', 'Manifesto sem valor a pagar', g.semValor + ' manifesto(s) finalizado(s) sem Adicional manual no Santri.',
    verLista(numeros(validosM.filter(function (m) { return m.valor === null || m.valor === undefined || m.valor === 0; })), 'Ver na lista'));
  if (g.placas.length > 1) ponto('info', 'Mais de uma placa na semana', g.placas.join(' / ') + '. Confirme se são todos veículos deste terceiro.');
  if (g.cancelados) ponto('info', g.cancelados === 1 ? '1 manifesto cancelado' : g.cancelados + ' manifestos cancelados', 'Não entram no valor da semana.',
    verLista(numeros(g.manifestos.filter(function (m) { return ehCancelado(m.status); })), 'Ver na lista'));
  if (comparativo.variacao !== null && Math.abs(comparativo.variacao) >= VARIACAO_ATENCAO_TERCEIRO) {
    ponto('aviso', 'Valor da semana fora do padrão', 'O valor da semana está ' + Math.abs(comparativo.variacao).toLocaleString('pt-BR') + '% ' + (comparativo.variacao > 0 ? 'acima' : 'abaixo') +
      ' da média das ' + comparativo.semanasBase + ' semanas anteriores (' + moedaBR_(comparativo.mediaValor) + ').',
      { tipo: 'ancora', alvo: 'evolucao', rotulo: 'Ver a evolução' });
  }
  if (frete) {
    if (frete.erros) ponto('erro', frete.erros === 1 ? '1 manifesto com problema no frete' : frete.erros + ' manifestos com problema no frete', 'Veja a conferência de cada manifesto abaixo.',
      abrirDossie(doFrete(function (a) { return a.nivel === 'erro'; })));
    if (frete.avisos) ponto('aviso', frete.avisos === 1 ? '1 manifesto do frete para revisar' : frete.avisos + ' manifestos do frete para revisar', 'Veja a conferência de cada manifesto abaixo.',
      abrirDossie(doFrete(function (a) { return a.nivel === 'aviso'; })));
    if (frete.acrescimoSemMotivo) ponto('erro', 'Acréscimo sem motivo', moedaBR_(frete.acrescimoSemMotivo) + ' pagos acima da tabela sem nenhuma justificativa escrita.',
      abrirDossie(doFrete(function (a) { return a.status === 'ACRESCIMO_SEM_MOTIVO'; })));
    if (frete.comparados && Math.abs(frete.diferencaSantri) >= 0.01) ponto('erro', 'Pago diferente do Santri', 'Nos manifestos comparáveis, o frete pago foi ' + moedaBR_(Math.abs(frete.diferencaSantri)) + (frete.diferencaSantri > 0 ? ' a mais' : ' a menos') + ' que o Adicional manual do Santri.',
      abrirDossie(doFrete(function (a) { return a.valorSantri !== null && a.valorSantri !== undefined && a.valorPago !== null && Math.abs(a.valorPago - a.valorSantri) >= 0.01; })));
  }
  listaNotas.forEach(function (n) {
    if (n.status === 'NF_MAIOR' || n.status === 'NF_MENOR') ponto('erro', 'NF ' + n.numero + ' não bate', n.resumo, { tipo: 'notas', rotulo: 'Ver as notas fiscais' });
    else if (n.status === 'INCONCLUSIVO') ponto('aviso', 'NF ' + n.numero + ' inconclusiva', n.resumo, { tipo: 'notas', rotulo: 'Ver as notas fiscais' });
  });
  if (!listaNotas.length && validos) ponto('info', 'Sem nota fiscal registrada', 'Nenhuma NF registrada cobre esta semana para este terceiro.',
    { tipo: 'registrarNota', terceiro: g.apelido, inicio: atual.inicio, fim: atual.fim, rotulo: 'Registrar a NF' });

  var nivel = pontos.some(function (p) { return p.nivel === 'erro'; }) ? 'erro' : pontos.some(function (p) { return p.nivel === 'aviso'; }) ? 'aviso' : 'ok';
  var nErro = pontos.filter(function (p) { return p.nivel === 'erro'; }).length, nAviso = pontos.filter(function (p) { return p.nivel === 'aviso'; }).length;
  var resumo = nivel === 'ok' ? 'Nada a corrigir nesta semana: os valores conferem.'
    : (nErro ? nErro + (nErro === 1 ? ' problema' : ' problemas') : '') + (nErro && nAviso ? ' e ' : '') + (nAviso ? nAviso + (nAviso === 1 ? ' ponto para revisar' : ' pontos para revisar') : '') + ' nesta semana.';

  return {
    terceiro: { apelido: g.apelido, chave: g.chave, tipo: g.tipo, cadastrado: g.cadastrado, placas: g.placas, motoristas: g.motoristas },
    semana: { inicio: atual.inicio, fim: atual.fim, personalizado: personalizado },
    resumo: {
      qtd: g.qtd, validos: validos, valor: g.valor, abertos: g.abertos, cancelados: g.cancelados, semValor: g.semValor,
      entregas: comEntrega ? entregas : null, enderecos: comEntrega ? enderecos : null,
      valorPorManifesto: validos && g.valor ? arredondar2(g.valor / validos) : null,
      valorPorEntrega: entregas ? arredondar2(g.valor / entregas) : null
    },
    veredito: { nivel: nivel, texto: resumo },
    pontos: pontos, manifestos: manifestos, frete: frete, calendario: calendario, historico: historico, comparativo: comparativo, notas: listaNotas
  };
}
