/**
 * Análise de motoboy (puro): para cada entrega dos motoboys no relatório do Santri (com local de entrega),
 * mostra se o pedido está ou não na planilha de frete ("ENTREGA & TONELADA 2"), quanto foi lançado e pago,
 * e o que está na planilha como motoboy mas não aparece no Santri. Nada aqui lê ou grava planilha.
 *
 * Os motoboys são identificados pelo código do motorista no Santri (CONFIG.MOTOBOY.CODIGOS), não pelo nome.
 * O arquivo é o relatório "Relação manifestos" exportado COM entregas: abaixo de cada manifesto vêm as
 * entregas (pedido, cliente, rota, logradouro, bairro, cidade) e os produtos.
 */

var TITULOS_ENTREGA_SANTRI_ = {
  entrega: 'Entrega', nota: 'Número nota', cliente: 'Cliente', retorno: 'Tipo retorno', pedido: 'Pedido', peso: 'Peso', valor: 'Valor produtos',
  origem: 'Local', rota: 'Rota', logradouro: 'Logradouro', numero: 'Número', complemento: 'Complemento', bairro: 'Bairro', cidade: 'Cidade', estado: 'Estado', cep: 'CEP'
};

function ehMotoboyDoSantri_(codigo) {
  return CONFIG.MOTOBOY.CODIGOS.indexOf(somenteDigitos(codigo)) >= 0;
}

/** Pedido comparável entre o Santri e a planilha de frete: "6.696.744", 6696744 e "6696744 " viram o mesmo texto. */
function chavePedido_(v) {
  var s = String(v == null ? '' : v).trim();
  var n = inteiroBR(s);
  if (n !== null && Math.round(n) === n && n > 0) return String(n);
  return normalizar(s);
}

/**
 * Lê o relatório e guarda só os manifestos dos motoboys e as entregas deles.
 * @param {Array<Array<string>>} linhas  linhas da primeira aba (com `.linha`)
 * @param {boolean=} todos  guarda os manifestos de todos os motoristas (cobertura de frete)
 * @return {{emitido: string, manifestos: Object[], entregas: Object[], outrosManifestos: number, temEntregas: boolean, avisos: string[]}}
 */
function interpretarEntregasMotoboy(linhas, todos) {
  var todas = {};
  CAMPOS.forEach(function (c) { todas[c.id] = c.titulo; });
  var iCab = -1;
  for (var i = 0; i < Math.min(linhas.length, 40); i++) {
    var chaves = linhas[i].map(chaveCabecalho);
    if (chaves.indexOf('MANIFESTO') >= 0 && chaves.indexOf('DATADECADASTRO') >= 0) { iCab = i; break; }
  }
  if (iCab < 0) throw new Error('Este arquivo não é a "Relação manifestos" do Santri: não achei as colunas Manifesto e Data de cadastro.');
  var mapaM = mapearCabecalhos(linhas[iCab], todas).mapa;
  if (!mapaM.manifesto || !mapaM.cadastro || !mapaM.motorista) throw new Error('O layout do relatório mudou: não achei as colunas Manifesto, Data de cadastro e Motorista. Nada foi lido.');
  var topo = linhas.slice(0, iCab).map(function (r) { return r.join(' '); }).join(' ');
  var emitido = (/Emitido em\s+(\d{2}\/\d{2}\/\d{4}(?: \d{2}:\d{2}(?::\d{2})?)?)/.exec(topo) || [])[1] || '';

  var mapaE = null, atual = null, manifestos = [], entregas = [], outros = 0, temEntregas = false, avisos = [];
  var celula = function (r, mapa, id) { return mapa && mapa[id] ? String(r[mapa[id] - 1] == null ? '' : r[mapa[id] - 1]).replace(/ /g, ' ').trim() : ''; };
  for (var j = iCab + 1; j < linhas.length; j++) {
    var r = linhas[j], primeira = String(r[0] == null ? '' : r[0]).trim(), pn = normalizar(primeira);
    if (pn === 'TOTAL GERAL' || /^F ?I ?L ?T ?R ?O ?S ?S ?E ?L ?E ?C ?I ?O ?N ?A ?D ?O ?S$/.test(pn)) break;
    if (chaveCabecalho(primeira) === 'ENTREGA' && r.map(chaveCabecalho).indexOf('PEDIDO') >= 0) {
      mapaE = mapearCabecalhos(r, TITULOS_ENTREGA_SANTRI_).mapa; temEntregas = true; continue;
    }
    // Seção "Devolução" do manifesto (coleta no cliente): outras colunas, e o número da devolução não é entrega. Fica de fora.
    if (chaveCabecalho(primeira) === 'DEVOLUCAO') { mapaE = null; continue; }
    // Manifesto: número inteiro na coluna Manifesto e uma data válida em Data de cadastro (a linha de entrega tem o cliente nesse lugar).
    var numero = inteiroBR(celula(r, mapaM, 'manifesto')), dia = dataHoraBR(celula(r, mapaM, 'cadastro'));
    if (numero !== null && numero > 0 && Math.round(numero) === numero && dia && !dia.invalida) {
      var mot = separarCodigoNome(celula(r, mapaM, 'motorista'));
      if (!todos && !ehMotoboyDoSantri_(mot.codigo)) { atual = null; outros++; continue; }
      var emp = separarCodigoNome(celula(r, mapaM, 'empresa'));
      atual = {
        manifesto: Math.round(numero), empresa: emp.codigo || '', cadastro: dia.texto, data: dia.iso, status: textoSeguro(celula(r, mapaM, 'status'), 60),
        codMotorista: mot.codigo, motorista: textoSeguro(mot.nome, 80), veiculo: textoSeguro(celula(r, mapaM, 'veiculo'), 20).toUpperCase(),
        adicionalManual: numeroBR(celula(r, mapaM, 'adicionalManual')), qtdEntregas: numeroBR(celula(r, mapaM, 'qtdEntregas')), qtdEnderecos: numeroBR(celula(r, mapaM, 'qtdEnderecos')),
        pesoProdutos: numeroBR(celula(r, mapaM, 'pesoProdutos')), linha: r.linha
      };
      manifestos.push(atual);
      continue;
    }
    if (atual && mapaE && /^\d+$/.test(primeira)) {
      var pedido = celula(r, mapaE, 'pedido');
      if (!pedido) continue;
      entregas.push({
        entrega: primeira, manifesto: atual.manifesto, data: atual.data, motorista: atual.motorista, pedido: chavePedido_(pedido), pedidoTexto: textoSeguro(pedido, 40), nota: textoSeguro(celula(r, mapaE, 'nota'), 20),
        cliente: textoSeguro(separarCodigoNome(celula(r, mapaE, 'cliente')).nome || celula(r, mapaE, 'cliente'), 80), retorno: textoSeguro(celula(r, mapaE, 'retorno'), 30), origem: textoSeguro(celula(r, mapaE, 'origem'), 40),
        peso: numeroBR(celula(r, mapaE, 'peso')), valorProdutos: numeroBR(celula(r, mapaE, 'valor')),
        rota: textoSeguro(celula(r, mapaE, 'rota'), 40), logradouro: textoSeguro(celula(r, mapaE, 'logradouro'), 100), numero: textoSeguro(celula(r, mapaE, 'numero'), 20),
        complemento: textoSeguro(celula(r, mapaE, 'complemento'), 80), bairro: textoSeguro(celula(r, mapaE, 'bairro'), 60), cidade: textoSeguro(celula(r, mapaE, 'cidade'), 60),
        estado: textoSeguro(celula(r, mapaE, 'estado'), 4), cep: textoSeguro(celula(r, mapaE, 'cep'), 12), linha: r.linha
      });
    }
  }
  if (!manifestos.length) avisos.push(outros ? 'O arquivo tem ' + outros + ' manifesto(s), mas nenhum de motoboy (códigos ' + CONFIG.MOTOBOY.CODIGOS.join(', ') + ').' : 'Não achei nenhum manifesto no arquivo.');
  else if (!temEntregas || !entregas.length) avisos.push('O arquivo não traz as entregas (pedido e local). No Santri, exporte a "Relação manifestos" incluindo entregas.');
  return { emitido: emitido, manifestos: manifestos, entregas: entregas, outrosManifestos: outros, temEntregas: temEntregas, avisos: avisos };
}

var ROTULO_FRETE_ENTREGA = {
  COM_FRETE: 'Com frete', OUTRO_MANIFESTO: 'Frete em outro manifesto', SEM_FRETE: 'Sem frete'
};

var ROTULO_COMPARATIVO = {
  CONFERE: 'Confere', ARREDONDAMENTO: 'Diferença de arredondamento', PAGO_A_MAIS: 'Pago a mais', PAGO_A_MENOS: 'Pago a menos',
  SEM_ADICIONAL: 'Sem adicional manual no Santri', SEM_FRETE: 'Sem frete na planilha', SEM_DADOS: 'Sem adicional e sem frete'
};

/**
 * Adicional manual do Santri (o que foi registrado como pago ao motoboy no manifesto) contra o frete lançado nos pedidos da planilha.
 * Diferença = adicional − frete dos pedidos: positiva = pago a mais do que os pedidos justificam; negativa = pago a menos.
 * Até R$ 0,01 confere; até CONFIG.MOTOBOY.TOLERANCIA_ARREDONDAMENTO (R$ 1) é só arredondamento; acima disso é pago a mais ou a menos.
 */
function compararAdicionalComFrete_(adicional, freteDosPedidos) {
  var tem = function (v) { return typeof v === 'number'; };
  var r = function (codigo, nivel, dif) { return { codigo: codigo, rotulo: ROTULO_COMPARATIVO[codigo], nivel: nivel, diferenca: dif === undefined ? null : dif }; };
  if (!tem(adicional) && !tem(freteDosPedidos)) return r('SEM_DADOS', 'neutro');
  if (!tem(adicional)) return r('SEM_ADICIONAL', 'aviso');
  if (!tem(freteDosPedidos)) return r('SEM_FRETE', 'erro');
  var dif = arredondar2(adicional - freteDosPedidos), abs = Math.abs(dif);
  if (abs <= CONFIG.FRETE.TOLERANCIA_VALOR) return r('CONFERE', 'ok', 0);
  if (abs <= CONFIG.MOTOBOY.TOLERANCIA_ARREDONDAMENTO) return r('ARREDONDAMENTO', 'info', dif);
  return dif > 0 ? r('PAGO_A_MAIS', 'erro', dif) : r('PAGO_A_MENOS', 'aviso', dif);
}

/**
 * Cruza as entregas dos motoboys com as linhas da planilha de frete.
 * @param {{manifestos: Object[], entregas: Object[]}} rel  saída de interpretarEntregasMotoboy
 * @param {Object[]} fretes  linhas de frete (APP_FRETES), qualquer situação
 * @param {Object} [vendas]  saída de indexarFreteVendas (frete cobrado do cliente); sem ela as colunas de cobrança ficam vazias
 * @return {{entregas: Object[], manifestos: Object[], soNaPlanilha: Object[], locais: Object[], resumo: Object}}
 */
function cruzarMotoboyComFrete(rel, fretes, vendas) {
  var ativos = fretes.filter(function (l) { return l.situacao !== 'Removido'; });
  var porPedido = {}, porManifesto = {};
  ativos.forEach(function (l) {
    var k = chavePedido_(l.pedido);
    (porPedido[k] = porPedido[k] || []).push(l);
    (porManifesto[l.manifesto] = porManifesto[l.manifesto] || []).push(l);
  });
  var numerosSantri = {}, pedidosSantri = {};
  rel.manifestos.forEach(function (m) { numerosSantri[m.manifesto] = true; });
  rel.entregas.forEach(function (e) { pedidosSantri[e.pedido] = true; });

  // O Santri divide o mesmo pedido em várias linhas de entrega (uma por local de estoque de onde o item sai, com a mesma nota e o mesmo endereço).
  // O frete é lançado por pedido e a parada é uma só, então cada pedido de cada manifesto vira uma linha, com as partes guardadas.
  var grupos = {}, ordem = [];
  rel.entregas.forEach(function (e) {
    var k = e.manifesto + '|' + e.pedido, g = grupos[k];
    if (!g) { g = grupos[k] = Object.assign({}, e, { peso: null, valorProdutos: null, partes: [], notas: [], temRetorno: false }); ordem.push(g); }
    g.partes.push({ entrega: e.entrega, nota: e.nota, origem: e.origem, peso: e.peso, valorProdutos: e.valorProdutos, retorno: e.retorno });
    if (e.peso !== null) g.peso = (g.peso || 0) + e.peso;
    if (e.valorProdutos !== null) g.valorProdutos = (g.valorProdutos || 0) + e.valorProdutos;
    if (e.nota && g.notas.indexOf(e.nota) < 0) g.notas.push(e.nota);
    if (/^RETORNO/.test(normalizar(e.retorno))) g.temRetorno = true;
  });
  ordem.forEach(function (g) { g.peso = g.peso === null ? null : arredondar2(g.peso); g.valorProdutos = g.valorProdutos === null ? null : arredondar2(g.valorProdutos); g.linhasSantri = g.partes.length; });

  var entregas = ordem.map(function (e) {
    var achadas = porPedido[e.pedido] || [], doManifesto = achadas.filter(function (l) { return l.manifesto === e.manifesto; });
    var status = doManifesto.length ? 'COM_FRETE' : achadas.length ? 'OUTRO_MANIFESTO' : 'SEM_FRETE';
    var ref = doManifesto[0] || achadas[0] || null, av = ref ? avaliarPedidoFrete(ref) : null;
    var onde = achadas.map(function (l) { return l.manifesto; }).filter(function (x, i, a) { return a.indexOf(x) === i; });
    // frete cobrado do cliente (Santri) e a margem em relação ao que a planilha lançou para o pedido
    var cob = cobrancaDoPedido(e.pedido, e.data, vendas);
    var fretePago = status === 'COM_FRETE' && ref ? (typeof ref.valor === 'number' ? ref.valor : arredondar2(valorTabelaLinha_(ref))) : null;
    var margem = fretePago !== null && cob.valor !== null ? arredondar2(cob.valor - fretePago) : null;
    return Object.assign({}, e, {
      cobranca: cob.status, rotuloCobranca: ROTULO_COBRANCA[cob.status], freteCobrado: cob.valor, tipoFreteCobrado: cob.linha ? cob.linha.tipoFrete : '', dataRecebimento: cob.linha ? cob.linha.data : '',
      valorPedidoVenda: cob.linha ? cob.linha.valorPedido : null, pctFrete: cob.linha ? cob.linha.pct : null, fretePago: fretePago, margem: margem,
      status: status, rotuloStatus: ROTULO_FRETE_ENTREGA[status], manifestosFrete: onde, linhasFrete: achadas.length, repetido: doManifesto.length > 1,
      tipo: ref ? ref.tipo : '', custo: ref && typeof ref.custo === 'number' ? ref.custo : null, valorTabela: ref && typeof ref.valor === 'number' ? ref.valor : null,
      extra: ref && typeof ref.extra === 'number' ? ref.extra : null, motivo: ref ? ref.motivo || '' : '', motoristaPlanilha: ref ? ref.motorista || '' : '',
      dataFrete: ref ? ref.data || '' : '', linhaOrigem: ref ? ref.linhaOrigem : null,
      motoboyNaPlanilha: ref ? ehMotoboy_(ref) : false,
      situacaoTarifa: av ? av.situacao : '', rotuloTarifa: av ? av.rotulo : '', nivelTarifa: av ? av.nivel : ''
    });
  });

  // por manifesto: o que o Santri tem, o que a planilha lançou e pagou
  var manifestos = rel.manifestos.map(function (m) {
    var linhas = porManifesto[m.manifesto] || [], es = entregas.filter(function (e) { return e.manifesto === m.manifesto; });
    var comValor = linhas.filter(function (l) { return typeof l.valorPago === 'number'; });
    var pago = comValor.length ? arredondar2(comValor.reduce(function (s, l) { return s + l.valorPago; }, 0)) : null;
    // O frete do manifesto só conta os pedidos que o Santri tem nele. Pedido que a planilha lançou nesse manifesto mas que o Santri não tem
    // (número de manifesto digitado errado, por exemplo) fica à parte: não entra na comparação e é mostrado como "pedido fora do Santri".
    var doSantri = {}; es.forEach(function (e) { doSantri[e.pedido] = true; });
    var vistosLinha = {}, linhasSantri = [], extras = [];
    linhas.forEach(function (l) {
      var k = chavePedido_(l.pedido);
      if (!doSantri[k]) { extras.push(l); return; }
      if (vistosLinha[k]) return;   // pedido repetido na planilha: conta uma vez
      vistosLinha[k] = true; linhasSantri.push(l);
    });
    var tabela = arredondar2(linhasSantri.reduce(function (s, l) { return s + valorTabelaLinha_(l); }, 0));
    var valorExtras = arredondar2(extras.reduce(function (s, l) { return s + valorTabelaLinha_(l); }, 0));
    var pedidosFrete = {}; linhas.forEach(function (l) { pedidosFrete[chavePedido_(l.pedido)] = true; });
    var foraDoSantri = Object.keys(pedidosFrete).filter(function (p) { return !pedidosSantri[p]; });
    var comp = compararAdicionalComFrete_(m.adicionalManual, linhasSantri.length ? tabela : null);
    return {
      comparativo: comp.codigo, rotuloComparativo: comp.rotulo, nivelComparativo: comp.nivel, diferencaAdicional: comp.diferenca,
      manifesto: m.manifesto, data: m.data, cadastro: m.cadastro, status: m.status, motorista: m.motorista, codMotorista: m.codMotorista, veiculo: m.veiculo,
      adicionalManual: m.adicionalManual, entregasSantri: es.length, entregasNoSantri: m.qtdEntregas, enderecos: m.qtdEnderecos, pesoProdutos: m.pesoProdutos,
      comFrete: es.filter(function (e) { return e.status === 'COM_FRETE'; }).length,
      outroManifesto: es.filter(function (e) { return e.status === 'OUTRO_MANIFESTO'; }).length,
      semFrete: es.filter(function (e) { return e.status === 'SEM_FRETE'; }).length,
      naPlanilha: linhasSantri.length > 0, pedidosPlanilha: linhasSantri.length, linhasExtras: extras.length, valorExtras: valorExtras, tabela: tabela, valorPago: pago,
      diferencaSantri: pago !== null && typeof m.adicionalManual === 'number' ? arredondar2(pago - m.adicionalManual) : null,
      pedidosForaDoSantri: foraDoSantri
    };
  });

  // na planilha como motoboy, dentro do período do arquivo, mas sem entrega correspondente no Santri
  var datas = rel.manifestos.map(function (m) { return m.data; }).sort();
  var de = datas.length ? somarDias(datas[0], -2) : '', ate = datas.length ? somarDias(datas[datas.length - 1], 2) : '';
  var soNaPlanilha = [];
  ativos.forEach(function (l) {
    if (pedidosSantri[chavePedido_(l.pedido)]) return;
    var doManifesto = !!numerosSantri[l.manifesto];
    if (!doManifesto && !(ehMotoboy_(l) && l.data && l.data >= de && l.data <= ate)) return;
    var av = avaliarPedidoFrete(l);
    soNaPlanilha.push({
      data: l.data, manifesto: l.manifesto, pedido: l.pedido, tipo: l.tipo, custo: typeof l.custo === 'number' ? l.custo : null, valorTabela: typeof l.valor === 'number' ? l.valor : null,
      valorPago: typeof l.valorPago === 'number' ? l.valorPago : null, motorista: l.motorista || '', motivo: l.motivo || '', linhaOrigem: l.linhaOrigem, rotuloTarifa: av.rotulo, nivelTarifa: av.nivel,
      motivoLista: doManifesto ? 'Está no manifesto do Santri, mas o pedido não aparece nas entregas dele' : 'Motoboy na planilha sem manifesto de motoboy no arquivo'
    });
  });
  soNaPlanilha.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : (a.manifesto - b.manifesto) || String(a.pedido).localeCompare(String(b.pedido)); });

  // por local (bairro + cidade): quantas entregas e quantas têm frete
  var mapaLocal = {}, locais = [];
  entregas.forEach(function (e) {
    var nome = [e.bairro || '(sem bairro)', e.cidade].filter(String).join(' · '), k = normalizar(nome);
    var g = mapaLocal[k];
    if (!g) { g = mapaLocal[k] = { local: nome, bairro: e.bairro, cidade: e.cidade, estado: e.estado, rotas: {}, entregas: 0, comFrete: 0, semFrete: 0, outroManifesto: 0, custo: 0, peso: 0 }; locais.push(g); }
    g.entregas++; g.peso += e.peso || 0;
    if (e.rota) g.rotas[e.rota] = true;
    if (e.status === 'COM_FRETE') { g.comFrete++; g.custo += e.custo || 0; } else if (e.status === 'OUTRO_MANIFESTO') g.outroManifesto++; else g.semFrete++;
  });
  locais.forEach(function (g) { g.rotas = Object.keys(g.rotas).join(', '); g.custo = arredondar2(g.custo); g.peso = arredondar2(g.peso); });
  locais.sort(function (a, b) { return b.entregas - a.entregas || a.local.localeCompare(b.local); });

  var comparaveis = manifestos.filter(function (m) { return ['CONFERE', 'ARREDONDAMENTO', 'PAGO_A_MAIS', 'PAGO_A_MENOS'].indexOf(m.comparativo) >= 0; });
  var com = entregas.filter(function (e) { return e.status === 'COM_FRETE'; });
  // margem do frete: só onde se sabe o que foi cobrado e o que foi lançado como pago
  var casados = entregas.filter(function (e) { return e.margem !== null; });
  var soma = function (lista, f) { return arredondar2(lista.reduce(function (t, e) { return t + f(e); }, 0)); };
  var pagoSemCobrar = casados.filter(function (e) { return e.cobranca === 'NAO_COBRADO' && e.fretePago > 0.005; });
  var pagoAcima = casados.filter(function (e) { return e.cobranca === 'COBRADO' && e.margem < -0.005; });
  var cobradoSemFrete = entregas.filter(function (e) { return e.cobranca === 'COBRADO' && e.status === 'SEM_FRETE'; });
  var resumo = {
    vendasBase: !!(vendas && vendas.tem), cobrancaConhecida: entregas.filter(function (e) { return e.cobranca === 'COBRADO' || e.cobranca === 'NAO_COBRADO'; }).length,
    qtdCobrados: entregas.filter(function (e) { return e.cobranca === 'COBRADO'; }).length, semDadoCobranca: entregas.filter(function (e) { return e.cobranca === 'SEM_DADO'; }).length,
    margemQtd: casados.length, margemCobrado: soma(casados, function (e) { return e.freteCobrado; }), margemPago: soma(casados, function (e) { return e.fretePago; }),
    margemTotal: soma(casados, function (e) { return e.margem; }),
    qtdPagoSemCobrar: pagoSemCobrar.length, valorPagoSemCobrar: soma(pagoSemCobrar, function (e) { return e.fretePago; }),
    qtdPagoAcima: pagoAcima.length, valorPagoAcima: soma(pagoAcima, function (e) { return -e.margem; }),
    qtdCobradoSemFrete: cobradoSemFrete.length, valorCobradoSemFrete: soma(cobradoSemFrete, function (e) { return e.freteCobrado; }),
    manifestos: manifestos.length, entregas: entregas.length, linhasSantri: rel.entregas.length, comRetorno: entregas.filter(function (e) { return e.temRetorno; }).length, comFrete: com.length,
    outroManifesto: entregas.filter(function (e) { return e.status === 'OUTRO_MANIFESTO'; }).length,
    semFrete: entregas.filter(function (e) { return e.status === 'SEM_FRETE'; }).length,
    soNaPlanilha: soNaPlanilha.length, locais: locais.length,
    custoLancado: arredondar2(com.reduce(function (s, e) { return s + (e.custo || 0); }, 0)),
    valorPago: arredondar2(manifestos.reduce(function (s, m) { return s + (m.valorPago || 0); }, 0)),
    adicionalManual: arredondar2(manifestos.reduce(function (s, m) { return s + (m.adicionalManual || 0); }, 0)),
    aMais: arredondar2(manifestos.filter(function (m) { return m.comparativo === 'PAGO_A_MAIS'; }).reduce(function (t, m) { return t + m.diferencaAdicional; }, 0)),
    aMenos: arredondar2(manifestos.filter(function (m) { return m.comparativo === 'PAGO_A_MENOS'; }).reduce(function (t, m) { return t + m.diferencaAdicional; }, 0)),
    qtdAMais: manifestos.filter(function (m) { return m.comparativo === 'PAGO_A_MAIS'; }).length,
    qtdAMenos: manifestos.filter(function (m) { return m.comparativo === 'PAGO_A_MENOS'; }).length,
    freteDosPedidos: arredondar2(manifestos.reduce(function (t, m) { return t + (m.naPlanilha ? m.tabela : 0); }, 0)),
    qtdComparaveis: comparaveis.length,
    adicionalComparavel: arredondar2(comparaveis.reduce(function (t, m) { return t + m.adicionalManual; }, 0)),
    freteComparavel: arredondar2(comparaveis.reduce(function (t, m) { return t + m.tabela; }, 0)),
    qtdPagoDiferente: manifestos.filter(function (m) { return m.diferencaSantri !== null && Math.abs(m.diferencaSantri) > 0.01; }).length,
    difPagoAdicional: arredondar2(manifestos.reduce(function (t, m) { return t + (m.diferencaSantri || 0); }, 0)),
    manifestosSemPlanilha: manifestos.filter(function (m) { return !m.naPlanilha; }).length,
    periodo: datas.length ? { de: datas[0], ate: datas[datas.length - 1] } : null
  };
  return { entregas: entregas, manifestos: manifestos, soNaPlanilha: soNaPlanilha, locais: locais, resumo: resumo };
}

// ── base guardada (APP_MOTOBOY) ─────────────────────────────────────────────

/**
 * Linhas da APP_MOTOBOY para o que o relatório trouxe: uma por entrega, com os dados do manifesto repetidos.
 * Manifesto sem nenhuma entrega vira uma linha de pedido vazio, para não se perder o adicional manual dele.
 * @param {{manifestos: Object[], entregas: Object[]}} rel  saída de interpretarEntregasMotoboy
 * @param {{quando: string, usuario: string, arquivo: string}} meta
 */
function linhasMotoboyDoRelatorio(rel, meta) {
  var linhas = [];
  rel.manifestos.forEach(function (m) {
    var base = {
      manifesto: m.manifesto, data: m.data, cadastro: m.cadastro, status: m.status, codMotorista: m.codMotorista, motorista: m.motorista, veiculo: m.veiculo,
      adicionalManual: m.adicionalManual, qtdEntregas: m.qtdEntregas, qtdEnderecos: m.qtdEnderecos, pesoProdutos: m.pesoProdutos,
      importadoEm: meta.quando, usuario: meta.usuario, arquivo: meta.arquivo
    };
    var es = rel.entregas.filter(function (e) { return e.manifesto === m.manifesto; });
    if (!es.length) { linhas.push(Object.assign({ chave: m.manifesto + '|0' }, base)); return; }
    es.forEach(function (e) {
      linhas.push(Object.assign({ chave: m.manifesto + '|' + e.entrega }, base, {
        entrega: e.entrega, nota: e.nota, pedido: e.pedido, cliente: e.cliente, retorno: e.retorno, origem: e.origem, peso: e.peso, valorProdutos: e.valorProdutos,
        rota: e.rota, logradouro: e.logradouro, numero: e.numero, complemento: e.complemento, bairro: e.bairro, cidade: e.cidade, estado: e.estado, cep: e.cep
      }));
    });
  });
  return linhas;
}

/** Volta das linhas guardadas para o formato que o cruzamento usa (manifestos e entregas). */
function relatorioDeLinhasMotoboy(linhas) {
  var manifestos = [], entregas = [], vistos = {};
  linhas.forEach(function (l) {
    if (!vistos[l.manifesto]) {
      vistos[l.manifesto] = true;
      manifestos.push({
        manifesto: l.manifesto, empresa: '', cadastro: l.cadastro, data: l.data, status: l.status, codMotorista: l.codMotorista, motorista: l.motorista, veiculo: l.veiculo,
        adicionalManual: l.adicionalManual, qtdEntregas: l.qtdEntregas, qtdEnderecos: l.qtdEnderecos, pesoProdutos: l.pesoProdutos, linha: l._linha || 0
      });
    }
    if (!l.pedido) return;
    entregas.push({
      entrega: l.entrega, manifesto: l.manifesto, data: l.data, motorista: l.motorista, pedido: l.pedido, pedidoTexto: l.pedido, nota: l.nota, cliente: l.cliente, retorno: l.retorno,
      origem: l.origem, peso: l.peso, valorProdutos: l.valorProdutos, rota: l.rota, logradouro: l.logradouro, numero: l.numero, complemento: l.complemento,
      bairro: l.bairro, cidade: l.cidade, estado: l.estado, cep: l.cep, linha: l._linha || 0
    });
  });
  manifestos.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : a.manifesto - b.manifesto; });
  return { manifestos: manifestos, entregas: entregas };
}

function assinaturaMotoboy_(linhas) {
  return JSON.stringify(linhas.map(function (l) {
    var o = {};
    CAMPOS_MOTOBOY.forEach(function (c) { if (['importadoEm', 'usuario', 'arquivo'].indexOf(c.id) < 0) { var v = l[c.id]; o[c.id] = v === undefined || v === '' ? null : v; } });
    return o;
  }).sort(function (a, b) { return a.chave < b.chave ? -1 : a.chave > b.chave ? 1 : 0; }));
}

/**
 * Junta o que foi importado ao que já estava guardado. O manifesto que veio no arquivo substitui as linhas antigas dele
 * (o Santri pode ter mudado status, adicional ou entregas); o que não veio fica como está. Manifesto igual ao guardado mantém a data da importação original.
 * @return {{finais: Object[], mudou: boolean, resumo: {novos: number, atualizados: number, iguais: number}}}
 */
function mesclarMotoboy(existentes, novas) {
  var porM = function (lista) { var o = {}; lista.forEach(function (l) { (o[l.manifesto] = o[l.manifesto] || []).push(l); }); return o; };
  var ant = porM(existentes), nov = porM(novas), resumo = { novos: 0, atualizados: 0, iguais: 0 }, finais = [];
  existentes.forEach(function (l) { if (!nov[l.manifesto]) finais.push(l); });
  Object.keys(nov).forEach(function (m) {
    if (!ant[m]) { resumo.novos++; nov[m].forEach(function (l) { finais.push(l); }); return; }
    if (assinaturaMotoboy_(ant[m]) === assinaturaMotoboy_(nov[m])) { resumo.iguais++; ant[m].forEach(function (l) { finais.push(l); }); return; }
    resumo.atualizados++; nov[m].forEach(function (l) { finais.push(l); });
  });
  finais.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : (a.manifesto - b.manifesto) || (a.chave < b.chave ? -1 : a.chave > b.chave ? 1 : 0); });
  return { finais: finais, mudou: resumo.novos > 0 || resumo.atualizados > 0, resumo: resumo };
}
