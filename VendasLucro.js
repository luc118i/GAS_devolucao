/**
 * Leitura (pura) do "Relação de vendas e devoluções - Analítico" do Santri: frete e lucro de cada pedido, para a cobertura de frete.
 * Cada pedido é uma linha PED (as linhas de produto não são usadas) e cada devolução uma linha DEV.
 *
 * Vlr. líquido já inclui o frete cobrado; o %Lucro do Santri é (líquido − custo) ÷ líquido, então o lucro em reais é líquido − custo.
 * A devolução não é abatida do pedido: sai em lista à parte, com o pedido de origem, para ser sinalizada.
 */

var TITULOS_VENDA_LUCRO_ = {
  tipo: 'Tipo', id: 'Id', recebimento: 'Data/hora recebimento', frete: 'Frete', liquido: 'Vlr. líquido', custo: 'Custo', empresa: 'Empresa', cliente: 'Cliente', vendedor: 'Vendedor', pedidoOrigem: 'Pedido da devolução'
};

/** É o "Relação de vendas e devoluções"? Procura o cabeçalho Tipo com as colunas Custo e Data/hora recebimento. */
function ehRelatorioVendasLucro(linhas) {
  for (var i = 0; i < Math.min(linhas.length, 40); i++) {
    var chaves = linhas[i].map(chaveCabecalho);
    if (chaves[0] === 'TIPO' && chaves.indexOf('CUSTO') >= 0 && chaves.indexOf('DATAHORARECEBIMENTO') >= 0) return true;
  }
  return false;
}

/**
 * @param {Array<Array<string>>} linhas  linhas da primeira aba
 * @return {{pedidos: Object[], devolucoes: Object[], periodo: {de: string, ate: string}|null, invalidos: number}}
 */
function interpretarVendasLucro(linhas) {
  var mapa = null, pedidos = {}, ordem = [], devolucoes = [], invalidos = 0, de = '', ate = '';
  var cel = function (r, id) { return mapa[id] ? String(r[mapa[id] - 1] == null ? '' : r[mapa[id] - 1]).trim() : ''; };
  for (var i = 0; i < linhas.length; i++) {
    var r = linhas[i], primeira = String(r[0] == null ? '' : r[0]).trim();
    if (!mapa) {   // o cabeçalho se repete antes de cada pedido: o primeiro vale para todos
      if (primeira === 'Tipo') {
        var m = mapearCabecalhos(r, TITULOS_VENDA_LUCRO_);
        var faltam = ['id', 'recebimento', 'frete', 'liquido', 'custo'].filter(function (id) { return !m.mapa[id]; });
        if (faltam.length) throw new Error('O layout do relatório mudou: não achei a coluna ' + faltam.map(function (id) { return TITULOS_VENDA_LUCRO_[id]; }).join(', ') + '. Nada foi lido.');
        mapa = m.mapa;
      }
      continue;
    }
    if (primeira !== 'PED' && primeira !== 'DEV') continue;
    var id = chavePedido_(cel(r, 'id'));
    // "16/11/26 11:11:49": o ano vem com dois dígitos
    var dia = dataHoraBR(cel(r, 'recebimento').replace(/^(\d{2}\/\d{2}\/)(\d{2})(?!\d)/, '$120$2'));
    var liquido = numeroBR(cel(r, 'liquido')), custo = numeroBR(cel(r, 'custo'));
    if (!id || !dia || dia.invalida || liquido === null || custo === null) { invalidos++; continue; }
    var item = {
      pedido: id, data: dia.iso, empresa: textoSeguro(cel(r, 'empresa'), 30), cliente: textoSeguro(separarCodigoNome(cel(r, 'cliente')).nome, 80), vendedor: textoSeguro(cel(r, 'vendedor'), 80), valorFrete: numeroBR(cel(r, 'frete')) || 0,
      liquido: liquido, custo: custo, lucro: arredondar2(liquido - custo)
    };
    if (primeira === 'DEV') { item.pedidoOrigem = chavePedido_(cel(r, 'pedidoOrigem')); devolucoes.push(item); continue; }
    if (!pedidos[id]) ordem.push(id);
    pedidos[id] = item;
    if (!de || dia.iso < de) de = dia.iso;
    if (!ate || dia.iso > ate) ate = dia.iso;
  }
  if (!mapa) throw new Error('Este arquivo não é a "Relação de vendas e devoluções" do Santri: não achei o cabeçalho que começa com Tipo.');
  var emitido = '';
  for (var t = 0; t < Math.min(linhas.length, 10) && !emitido; t++) emitido = (/Emitido em\s+(\d{2}\/\d{2}\/\d{4}(?: \d{2}:\d{2}(?::\d{2})?)?)/.exec(linhas[t].join(' ')) || [])[1] || '';
  return { emitido: emitido, pedidos: ordem.map(function (k) { return pedidos[k]; }), devolucoes: devolucoes, periodo: de ? { de: de, ate: ate } : null, invalidos: invalidos };
}
