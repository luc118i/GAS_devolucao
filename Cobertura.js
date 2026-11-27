/**
 * Cobertura de frete (puro): em cada manifesto, o frete cobrado do cliente e o lucro dos pedidos contra o que foi pago pela entrega
 * (Adicional manual). Vale para todos os motoristas. Nada aqui lê ou grava planilha.
 *
 * Pedido que vai em mais de uma viagem tem o frete e o lucro divididos pelo peso levado em cada uma, para o valor não contar duas vezes.
 * A divisão considera só as viagens recebidas aqui: passe o relatório inteiro e filtre o período depois.
 *
 * O lucro é o do pedido em reais, já com o frete cobrado somado (o %Lucro do Santri parte dessa conta).
 */

var ROTULO_COBERTURA = {
  SE_PAGA: 'Frete se paga', COBERTO_LUCRO: 'Falta frete · lucro cobre', PREJUIZO: 'Falta frete · lucro não cobre', FALTA_FRETE: 'Falta frete (lucro não informado)',
  SEM_CUSTO: 'Sem custo informado', SEM_VENDA: 'Pago sem venda ligada', INCOMPLETO: 'Dados incompletos'
};

/**
 * Parte de cada pedido em cada viagem: { 'manifesto|pedido': {parte: 0..1, viagens: n, porIgual: boolean} }.
 * Sem o peso de alguma das viagens (ou com peso total zero) divide por igual.
 */
function ratearPedidosPorPeso_(entregas) {
  var pedidos = {};
  entregas.forEach(function (e) {
    var viagens = pedidos[e.pedido] || (pedidos[e.pedido] = {});
    var v = viagens[e.manifesto] || (viagens[e.manifesto] = { peso: 0, semPeso: false });
    // o Santri divide o pedido em uma linha por local de estoque: o peso da viagem é a soma delas
    if (typeof e.peso === 'number') v.peso += e.peso; else v.semPeso = true;
  });
  var partes = {};
  Object.keys(pedidos).forEach(function (p) {
    var viagens = pedidos[p], ms = Object.keys(viagens);
    var total = ms.reduce(function (s, m) { return s + viagens[m].peso; }, 0);
    var porIgual = ms.length > 1 && (total <= 0 || ms.some(function (m) { return viagens[m].semPeso; }));
    ms.forEach(function (m) {
      partes[m + '|' + p] = { parte: ms.length === 1 ? 1 : porIgual ? 1 / ms.length : viagens[m].peso / total, viagens: ms.length, porIgual: porIgual };
    });
  });
  return partes;
}

/** Situação do manifesto. `cobrado` é a soma do que se conhece; frete desconhecido só poderia aumentá-la. */
function situacaoCobertura_(pago, qtdPedidos, cobrado, semDado, lucro) {
  if (typeof pago !== 'number' || pago <= 0) return 'SEM_CUSTO';
  if (!qtdPedidos) return 'SEM_VENDA';
  if (cobrado - pago >= -CONFIG.FRETE.TOLERANCIA_VALOR) return 'SE_PAGA';
  if (semDado) return 'INCOMPLETO';
  if (lucro === null) return 'FALTA_FRETE';
  return lucro - pago >= -CONFIG.FRETE.TOLERANCIA_VALOR ? 'COBERTO_LUCRO' : 'PREJUIZO';
}

/**
 * @param {{manifestos: Object[], entregas: Object[]}} rel  manifestos com entregas, de todos os motoristas
 * @param {Object} vendas  saída de indexarFreteVendas (frete cobrado do cliente)
 * @param {Object=} lucros  pedido → lucro em R$ já com o frete; sem ele (ou sem o pedido) o lucro fica desconhecido
 * @return {{manifestos: Object[], pedidos: Object[], resumo: Object}}  cancelados ficam de fora
 */
function auditarCoberturaFrete(rel, vendas, lucros) {
  var validos = rel.manifestos.filter(function (m) { return !ehCancelado(m.status); });
  var ativo = {};
  validos.forEach(function (m) { ativo[m.manifesto] = m; });
  var entregas = rel.entregas.filter(function (e) { return ativo[e.manifesto]; });
  var partes = ratearPedidosPorPeso_(entregas);

  var vistos = {}, pedidos = [], porManifesto = {};
  entregas.forEach(function (e) {
    var k = e.manifesto + '|' + e.pedido;
    if (vistos[k]) return;
    vistos[k] = true;
    var r = partes[k], cob = cobrancaDoPedido(e.pedido, e.data, vendas);
    var lucroPedido = lucros && typeof lucros[e.pedido] === 'number' ? lucros[e.pedido] : null;
    var p = {
      manifesto: e.manifesto, pedido: e.pedido, data: e.data, cliente: e.cliente, bairro: e.bairro, cidade: e.cidade,
      parte: r.parte, viagens: r.viagens, rateioPorIgual: r.porIgual, cobranca: cob.status,
      freteCobrado: cob.valor === null ? null : cob.valor * r.parte, lucro: lucroPedido === null ? null : lucroPedido * r.parte
    };
    pedidos.push(p);
    (porManifesto[e.manifesto] = porManifesto[e.manifesto] || []).push(p);
  });

  var manifestos = validos.map(function (m) {
    var ps = porManifesto[m.manifesto] || [], cobrado = 0, lucro = 0, semDado = 0, semLucro = 0;
    ps.forEach(function (p) {
      if (p.freteCobrado === null) semDado++; else cobrado += p.freteCobrado;
      if (p.lucro === null) semLucro++; else lucro += p.lucro;
    });
    cobrado = arredondar2(cobrado);
    lucro = ps.length && !semLucro ? arredondar2(lucro) : null;
    var pago = typeof m.adicionalManual === 'number' ? m.adicionalManual : null;
    var situacao = situacaoCobertura_(pago, ps.length, cobrado, semDado, lucro);
    return {
      manifesto: m.manifesto, data: m.data, status: m.status, codMotorista: m.codMotorista, motorista: m.motorista, veiculo: m.veiculo,
      pedidos: ps.length, semDado: semDado, semLucro: semLucro, rateado: ps.some(function (p) { return p.viagens > 1; }),
      cobrado: cobrado, pago: pago, saldoFrete: pago === null || semDado ? null : arredondar2(cobrado - pago),
      lucro: lucro, resultado: pago === null || lucro === null ? null : arredondar2(lucro - pago),
      lucroJaNegativo: lucro !== null && lucro < 0, situacao: situacao, rotulo: ROTULO_COBERTURA[situacao]
    };
  });

  return { manifestos: manifestos, pedidos: pedidos, resumo: resumirCobertura_(manifestos, rel.manifestos.length - validos.length) };
}

/** Totais só do que dá para comparar: com valor pago, com venda ligada e (no resultado) com o lucro de todos os pedidos. */
function resumirCobertura_(manifestos, cancelados) {
  var contagem = {};
  Object.keys(ROTULO_COBERTURA).forEach(function (c) { contagem[c] = 0; });
  manifestos.forEach(function (m) { contagem[m.situacao]++; });
  var soma = function (lista, campo) { return arredondar2(lista.reduce(function (s, m) { return s + (m[campo] || 0); }, 0)); };
  var comSaldo = manifestos.filter(function (m) { return m.pago > 0 && m.pedidos && m.saldoFrete !== null; });
  var comResultado = manifestos.filter(function (m) { return m.pago > 0 && m.resultado !== null; });
  return {
    manifestos: manifestos.length, cancelados: cancelados, situacoes: contagem,
    qtdComSaldo: comSaldo.length, cobrado: soma(comSaldo, 'cobrado'), pago: soma(comSaldo, 'pago'), saldoFrete: soma(comSaldo, 'saldoFrete'),
    qtdSePagam: comSaldo.filter(function (m) { return m.situacao === 'SE_PAGA'; }).length,
    qtdComResultado: comResultado.length, resultado: soma(comResultado, 'resultado'),
    pagoTotal: soma(manifestos.filter(function (m) { return m.pago > 0; }), 'pago')
  };
}

// ── base guardada (APP_COB_ENTREGAS e APP_COB_VENDAS) ───────────────────────

/** Uma linha por pedido de cada manifesto (o peso das linhas do Santri é somado). Manifesto sem entrega vira uma linha de pedido vazio. */
function linhasCoberturaEntregas(rel, meta) {
  var porManifesto = {};
  rel.entregas.forEach(function (e) {
    var g = porManifesto[e.manifesto] || (porManifesto[e.manifesto] = { ordem: [], pedidos: {} }), p = g.pedidos[e.pedido];
    if (!p) { p = g.pedidos[e.pedido] = { pedido: e.pedido, cliente: e.cliente, bairro: e.bairro, cidade: e.cidade, peso: 0, semPeso: false }; g.ordem.push(e.pedido); }
    if (typeof e.peso === 'number') p.peso += e.peso; else p.semPeso = true;
  });
  var linhas = [];
  rel.manifestos.forEach(function (m) {
    var base = {
      manifesto: m.manifesto, data: m.data, status: m.status, codMotorista: m.codMotorista, motorista: m.motorista, veiculo: m.veiculo,
      adicionalManual: m.adicionalManual, importadoEm: meta.quando, arquivo: meta.arquivo
    };
    var g = porManifesto[m.manifesto];
    if (!g) { linhas.push(Object.assign({ chave: m.manifesto + '|0', pedido: '', cliente: '', bairro: '', cidade: '', peso: null }, base)); return; }
    g.ordem.forEach(function (k) {
      var p = g.pedidos[k];
      linhas.push(Object.assign({ chave: m.manifesto + '|' + k, pedido: k, cliente: p.cliente, bairro: p.bairro, cidade: p.cidade, peso: p.semPeso ? null : arredondar2(p.peso) }, base));
    });
  });
  return linhas;
}

function relDeLinhasCobertura(linhas) {
  var manifestos = [], entregas = [], vistos = {};
  linhas.forEach(function (l) {
    if (!vistos[l.manifesto]) {
      vistos[l.manifesto] = true;
      manifestos.push({ manifesto: l.manifesto, data: l.data, status: l.status, codMotorista: String(l.codMotorista || ''), motorista: l.motorista, veiculo: l.veiculo, adicionalManual: l.adicionalManual });
    }
    if (l.pedido) entregas.push({ manifesto: l.manifesto, data: l.data, pedido: String(l.pedido), cliente: l.cliente, bairro: l.bairro, cidade: l.cidade, peso: l.peso });
  });
  return { manifestos: manifestos, entregas: entregas };
}

function linhasCoberturaVendas(rel, meta) {
  var converte = function (tipo) {
    return function (p) {
      return {
        chave: tipo + '|' + p.pedido, tipo: tipo, pedido: p.pedido, data: p.data, empresa: p.empresa, cliente: p.cliente, frete: p.valorFrete,
        liquido: p.liquido, custo: p.custo, pedidoOrigem: p.pedidoOrigem || '', importadoEm: meta.quando, arquivo: meta.arquivo
      };
    };
  };
  return rel.pedidos.map(converte('PED')).concat(rel.devolucoes.map(converte('DEV')));
}

/** "Tipo de custo de compra: Custo comercial", no rodapé do relatório de vendas. */
function tipoCustoDoRelatorio(linhas) {
  for (var i = linhas.length - 1; i >= 0 && i >= linhas.length - 60; i--) {
    var m = /Tipo de custo de compra:\s*(.+)/i.exec(linhas[i].join(' '));
    if (m) return m[1].trim();
  }
  return '';
}

/**
 * O grupo que veio no arquivo (o manifesto, ou o pedido) substitui o guardado; os outros ficam.
 * Grupo igual ao guardado mantém a data e o arquivo da importação original.
 */
function mesclarCobertura(existentes, novas, campos, grupo) {
  var assinatura = function (lista) {
    return lista.map(function (l) {
      return campos.filter(function (c) { return c.id !== 'importadoEm' && c.id !== 'arquivo'; })
        .map(function (c) { var v = l[c.id]; return v === undefined || v === null ? '' : String(v); }).join('\u0001');
    }).sort().join('\u0002');
  };
  var agrupar = function (lista) { var o = {}; lista.forEach(function (l) { (o[l[grupo]] = o[l[grupo]] || []).push(l); }); return o; };
  var ant = agrupar(existentes), nov = agrupar(novas), resumo = { novos: 0, atualizados: 0, iguais: 0 }, finais = [];
  existentes.forEach(function (l) { if (!nov[l[grupo]]) finais.push(l); });
  Object.keys(nov).forEach(function (k) {
    var igual = ant[k] && assinatura(ant[k]) === assinatura(nov[k]);
    resumo[!ant[k] ? 'novos' : igual ? 'iguais' : 'atualizados']++;
    (igual ? ant[k] : nov[k]).forEach(function (l) { finais.push(l); });
  });
  return { finais: finais, mudou: resumo.novos > 0 || resumo.atualizados > 0, resumo: resumo };
}

var GRUPOS_COBERTURA = { MOTOBOY: 'Motoboy', TERCEIRO: 'Terceiro', OUTRO: 'Outros motoristas' };

/**
 * A análise de um período: a divisão por peso usa TODAS as viagens guardadas; o período filtra depois.
 * @param {Object[]} linhasEntregas  APP_COB_ENTREGAS inteira
 * @param {Object[]} linhasVendas  APP_COB_VENDAS inteira
 * @param {Object[]} terceiros  cadastro (a placa ou o código do motorista dizem quem é terceiro)
 */
function montarCobertura(linhasEntregas, linhasVendas, terceiros, de, ate) {
  var porPedido = {}, lucros = {}, devolvidos = {}, datasVenda = [];
  linhasVendas.forEach(function (v) {
    if (v.tipo === 'DEV') { if (v.pedidoOrigem) devolvidos[v.pedidoOrigem] = true; return; }
    porPedido[v.pedido] = { valorFrete: v.frete || 0, empresa: v.empresa };
    lucros[v.pedido] = arredondar2(v.liquido - v.custo);
    if (v.data) datasVenda.push(v.data);
  });
  datasVenda.sort();
  var a = auditarCoberturaFrete(relDeLinhasCobertura(linhasEntregas), { tem: datasVenda.length > 0, porPedido: porPedido, cobertura: [] }, lucros);
  var idx = indexarTerceiros(terceiros);
  var dentro = a.manifestos.filter(function (m) { return m.data >= de && m.data <= ate; }), numeros = {};
  var pedidos = a.pedidos.filter(function (p) { return p.data >= de && p.data <= ate; });
  pedidos.forEach(function (p) {
    p.devolucao = !!devolvidos[p.pedido];
    p.empresa = porPedido[p.pedido] ? porPedido[p.pedido].empresa : '';
    p.freteCobrado = p.freteCobrado === null ? null : arredondar2(p.freteCobrado);
    p.lucro = p.lucro === null ? null : arredondar2(p.lucro);
    if (p.devolucao) numeros[p.manifesto] = (numeros[p.manifesto] || 0) + 1;
  });
  dentro.forEach(function (m) {
    var t = vincularTerceiro(m, idx).terceiro;
    m.grupo = ehMotoboyDoSantri_(m.codMotorista) ? 'MOTOBOY' : t ? 'TERCEIRO' : 'OUTRO';
    m.quem = m.grupo === 'TERCEIRO' ? t.apelido : m.motorista || m.veiculo || 'Sem identificação';
    m.devolucoes = numeros[m.manifesto] || 0;
  });
  dentro.sort(function (x, y) { return x.data < y.data ? -1 : x.data > y.data ? 1 : x.manifesto - y.manifesto; });
  var grupos = Object.keys(GRUPOS_COBERTURA).map(function (g) {
    return Object.assign({ grupo: g, nome: GRUPOS_COBERTURA[g] }, resumirCobertura_(dentro.filter(function (m) { return m.grupo === g; }), 0));
  });
  return {
    manifestos: dentro, pedidos: pedidos, resumo: resumirCobertura_(dentro, 0), grupos: grupos,
    ligacoes: pedidos.length, semVenda: pedidos.filter(function (p) { return p.cobranca !== 'COBRADO' && p.cobranca !== 'NAO_COBRADO'; }).length,
    rateioPorIgual: pedidos.filter(function (p) { return p.rateioPorIgual; }).length, comDevolucao: pedidos.filter(function (p) { return p.devolucao; }).length,
    vendas: datasVenda.length ? { de: datasVenda[0], ate: datasVenda[datasVenda.length - 1], pedidos: datasVenda.length } : null
  };
}
