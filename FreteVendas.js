/**
 * Frete cobrado do cliente (puro): leitura do relatório "Relação de Fretes sobre Vendas" (analítico) do Santri, guarda por pedido
 * e cálculo de quando o pedido "foi cobrado" ou "não teve frete cobrado". Serve à análise de motoboy: frete pago ao motoboy × frete cobrado.
 * Nada aqui lê ou grava planilha.
 *
 * O relatório é exportado com o filtro "Omitir pedidos sem frete": pedido que não aparece nele, dentro do período exportado, não teve frete
 * cobrado. Por isso cada importação guarda o período que cobriu (e se omitiu os sem frete): fora dele não dá para afirmar nada.
 */

var TITULOS_FRETE_VENDA_ = {
  tipo: 'Tipo', id: 'Id', cliente: 'Cliente', nome: 'Nome', data: 'Dt.receb.', valorPedido: 'Vlr.líq.pedido', tipoFrete: 'Tipo frete',
  valorFrete: 'Vlr. frete', pct: '%Frete', vendedor: 'Vendedor', empresa: 'Empresa'
};

/** É a "Relação de fretes sobre vendas"? Procura as colunas Tipo frete e Vlr. frete nas primeiras linhas. */
function ehRelatorioFreteVendas(linhas) {
  for (var i = 0; i < Math.min(linhas.length, 40); i++) {
    var chaves = linhas[i].map(chaveCabecalho);
    if (chaves.indexOf('TIPOFRETE') >= 0 && chaves.indexOf('VLRFRETE') >= 0) return true;
  }
  return false;
}

/**
 * @return {{emitido: string, pedidos: Object[], devolucoes: number, repetidos: number, periodo: {de: string, ate: string}|null, omitiuSemFrete: boolean, avisos: string[]}}
 */
function interpretarFretesSobreVendas(linhas) {
  var iCab = -1;
  for (var i = 0; i < Math.min(linhas.length, 40); i++) {
    var chaves = linhas[i].map(chaveCabecalho);
    if (chaves.indexOf('TIPOFRETE') >= 0 && chaves.indexOf('VLRFRETE') >= 0 && chaves.indexOf('ID') >= 0) { iCab = i; break; }
  }
  if (iCab < 0) throw new Error('Este arquivo não é a "Relação de fretes sobre vendas" do Santri: não achei as colunas Id, Tipo frete e Vlr. frete.');
  var m = mapearCabecalhos(linhas[iCab], TITULOS_FRETE_VENDA_), mapa = m.mapa;
  var faltam = ['tipo', 'id', 'data', 'valorFrete'].filter(function (id) { return !mapa[id]; }).map(function (id) { return TITULOS_FRETE_VENDA_[id]; });
  if (faltam.length) throw new Error('O layout do relatório mudou: não achei a coluna ' + faltam.join(', ') + '. Nada foi lido.');
  var topo = linhas.slice(0, iCab).map(function (r) { return r.join(' '); }).join(' ');
  var emitido = (/Emitido em\s+(\d{2}\/\d{2}\/\d{4}(?: \d{2}:\d{2}(?::\d{2})?)?)/.exec(topo) || [])[1] || '';
  var cel = function (r, id) { return mapa[id] ? String(r[mapa[id] - 1] == null ? '' : r[mapa[id] - 1]).replace(/ /g, ' ').trim() : ''; };

  var porPedido = {}, ordem = [], devolucoes = 0, repetidos = 0, periodo = null, omitiu = false, filtros = false, invalidos = 0;
  for (var j = iCab + 1; j < linhas.length; j++) {
    var r = linhas[j], primeira = String(r[0] == null ? '' : r[0]).trim(), pn = normalizar(primeira);
    if (/^FILTROS SELECIONADOS$/.test(pn) || /^F ?I ?L ?T ?R ?O ?S ?S ?E ?L ?E ?C ?I ?O ?N ?A ?D ?O ?S$/.test(pn)) { filtros = true; continue; }
    if (filtros) {
      var p = /Data de recebimento de\s+(\d{2}\/\d{2}\/\d{4})\s+at[ée]\s+(\d{2}\/\d{2}\/\d{4})/i.exec(primeira);
      if (p) periodo = { de: dataHoraBR(p[1]).iso, ate: dataHoraBR(p[2]).iso };
      if (/OMITIR PEDIDOS SEM FRETE/.test(pn)) omitiu = true;
      continue;
    }
    if (pn === 'DEV') { devolucoes++; continue; }
    if (pn !== 'PED') continue;
    var chave = chavePedido_(cel(r, 'id')), dia = dataHoraBR(cel(r, 'data')), valor = numeroBR(cel(r, 'valorFrete'));
    if (!chave || !dia || dia.invalida || valor === null) { invalidos++; continue; }
    if (porPedido[chave]) repetidos++; else ordem.push(chave);
    porPedido[chave] = {
      pedido: chave, data: dia.iso, cliente: textoSeguro(cel(r, 'nome') || cel(r, 'cliente'), 80), valorPedido: numeroBR(cel(r, 'valorPedido')), tipoFrete: textoSeguro(cel(r, 'tipoFrete'), 10),
      valorFrete: valor, pct: numeroBR(cel(r, 'pct')), vendedor: textoSeguro(cel(r, 'vendedor'), 80), empresa: textoSeguro(cel(r, 'empresa'), 20)
    };
  }
  var avisos = [];
  if (!ordem.length) avisos.push('Não achei nenhum pedido (linhas "PED") neste arquivo.');
  if (invalidos) avisos.push(invalidos + ' linha(s) de pedido sem número, data ou valor de frete válidos ficaram de fora.');
  if (ordem.length && !periodo) avisos.push('O arquivo não informa o período do filtro "Data de recebimento": o período será o das datas dos pedidos.');
  if (ordem.length && !omitiu) avisos.push('O relatório não foi exportado com "Omitir pedidos sem frete": pedido que não aparece nele não será tratado como "sem frete cobrado".');
  var datas = ordem.map(function (k) { return porPedido[k].data; }).sort();
  if (ordem.length && !periodo) periodo = { de: datas[0], ate: datas[datas.length - 1] };
  var lojas = {};
  ordem.forEach(function (k) { var e = porPedido[k].empresa; if (e) lojas[nomeLoja_(e)] = true; });
  var faltamLojas = CONFIG.LOJAS.filter(function (l) { return !lojas[nomeLoja_(l)]; });
  if (ordem.length && omitiu && faltamLojas.length) avisos.push('O arquivo não traz pedidos de ' + faltamLojas.join(', ') + ': pedido que não aparece nele não será tratado como "sem frete cobrado".');
  return { emitido: emitido, pedidos: ordem.map(function (k) { return porPedido[k]; }), devolucoes: devolucoes, repetidos: repetidos, periodo: periodo, omitiuSemFrete: omitiu, todasLojas: !faltamLojas.length, avisos: avisos };
}

/** "1 - SIA" e "SIA" são a mesma loja. */
function nomeLoja_(v) { return normalizar(separarCodigoNome(v).nome); }

/**
 * O "Relação de vendas e devoluções" no formato do frete cobrado. Ele traz também os pedidos sem frete, então nada é deduzido por ausência.
 * Para a aba não crescer à toa, guarda os pedidos com frete e, entre os sem frete, só os de `manter` (entregas guardadas e o que já estava na base).
 * @param {Object} rel  saída de interpretarVendasLucro
 * @param {Object} manter  pedido → true
 */
function freteCobradoDasVendas(rel, manter) {
  var pedidos = rel.pedidos.filter(function (p) { return p.valorFrete > 0.005 || manter[p.pedido]; }).map(function (p) {
    return {
      pedido: p.pedido, data: p.data, cliente: p.cliente, valorPedido: p.liquido, tipoFrete: '', valorFrete: p.valorFrete,
      pct: p.liquido ? arredondar2(p.valorFrete / p.liquido * 100) : null, vendedor: p.vendedor, empresa: p.empresa
    };
  });
  var avisos = [];
  if (!rel.pedidos.length) avisos.push('Não achei nenhum pedido (linhas "PED") neste arquivo.');
  if (rel.invalidos) avisos.push(rel.invalidos + ' linha(s) sem número, data, valor líquido ou custo válidos ficaram de fora.');
  return { emitido: rel.emitido, pedidos: pedidos, devolucoes: rel.devolucoes.length, repetidos: 0, periodo: rel.periodo, omitiuSemFrete: false, todasLojas: false, avisos: avisos };
}

/** Linhas da APP_FRETE_VENDAS: uma por pedido (a chave é o número do pedido). */
function linhasFreteVendas(rel, meta) {
  return rel.pedidos.map(function (p) {
    return Object.assign({ chave: p.pedido }, p, { importadoEm: meta.quando, usuario: meta.usuario, arquivo: meta.arquivo });
  });
}

function assinaturaFreteVenda_(l) {
  return [l.data, l.valorPedido, l.tipoFrete, l.valorFrete, l.pct, l.cliente].map(function (v) { return v === undefined || v === '' ? null : v; }).join('|');
}

/** O pedido que veio no arquivo substitui o guardado; os outros ficam. Igual ao guardado mantém a importação original. */
function mesclarFreteVendas(existentes, novas) {
  var ant = {}, resumo = { novos: 0, atualizados: 0, iguais: 0 }, finais = [], vindos = {};
  existentes.forEach(function (l) { ant[l.chave] = l; });
  novas.forEach(function (n) {
    vindos[n.chave] = true;
    var a = ant[n.chave];
    if (!a) { resumo.novos++; finais.push(n); }
    else if (assinaturaFreteVenda_(a) === assinaturaFreteVenda_(n)) { resumo.iguais++; finais.push(a); }
    else { resumo.atualizados++; finais.push(n); }
  });
  existentes.forEach(function (l) { if (!vindos[l.chave]) finais.push(l); });
  finais.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : (a.chave < b.chave ? -1 : a.chave > b.chave ? 1 : 0); });
  return { finais: finais, mudou: resumo.novos > 0 || resumo.atualizados > 0, resumo: resumo };
}

/** Acrescenta o período coberto por uma importação à lista guardada (mantém as últimas 40). */
function somarCoberturaFreteVendas(lista, nova) {
  var l = (lista || []).filter(function (c) { return !(c.de === nova.de && c.ate === nova.ate && !!c.omitiu === !!nova.omitiu); }).concat([nova]);
  return l.slice(Math.max(0, l.length - 40));
}

/**
 * Índice para o cruzamento: pedido → linha, mais o período que as importações cobrem.
 * Sem registro de cobertura, usa do primeiro ao último pedido guardado, sem afirmar que os sem frete foram omitidos.
 */
function indexarFreteVendas(linhas, cobertura) {
  var porPedido = {}, datas = [];
  linhas.forEach(function (l) { porPedido[l.chave] = l; if (l.data) datas.push(l.data); });
  datas.sort();
  var cob = (cobertura && cobertura.length) ? cobertura : (datas.length ? [{ de: datas[0], ate: datas[datas.length - 1], omitiu: false }] : []);
  return { tem: linhas.length > 0, porPedido: porPedido, cobertura: cob };
}

var ROTULO_COBRANCA = { COBRADO: 'Cobrado do cliente', NAO_COBRADO: 'Sem frete cobrado', SEM_DADO: 'Fora do relatório de fretes', SEM_BASE: 'Relatório não importado' };

/**
 * Frete cobrado do cliente de um pedido entregue na data `dataEntrega` (yyyy-MM-dd).
 *  COBRADO: o pedido está no relatório com frete maior que zero.
 *  NAO_COBRADO: está com frete zero, ou não está e a data cai num período exportado com "Omitir pedidos sem frete" e todas as lojas (com a margem
 *    CONFIG.MOTOBOY.MARGEM_COBERTURA_DIAS no começo, porque o pedido pode ter sido recebido dias antes da entrega).
 *  SEM_DADO: não está e o período não garante; SEM_BASE: nenhum relatório de fretes foi importado.
 * @return {{status: string, valor: number|null, linha: Object|null}}
 */
function cobrancaDoPedido(pedido, dataEntrega, vendas) {
  if (!vendas || !vendas.tem) return { status: 'SEM_BASE', valor: null, linha: null };
  var l = vendas.porPedido[pedido];
  if (l) return l.valorFrete > 0.005 ? { status: 'COBRADO', valor: l.valorFrete, linha: l } : { status: 'NAO_COBRADO', valor: 0, linha: l };
  var margem = CONFIG.MOTOBOY.MARGEM_COBERTURA_DIAS;
  var coberto = vendas.cobertura.some(function (c) { return c.omitiu && c.todasLojas && dataEntrega && dataEntrega >= somarDias(c.de, margem) && dataEntrega <= c.ate; });
  return coberto ? { status: 'NAO_COBRADO', valor: 0, linha: null } : { status: 'SEM_DADO', valor: null, linha: null };
}
