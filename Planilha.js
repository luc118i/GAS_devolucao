/**
 * Armazenamento: leitura e gravação das abas APP_* da planilha.
 * Só este arquivo (e o Setup) fala com o SpreadsheetApp. As colunas são achadas pelo cabeçalho.
 * As funções `repo…_` são a fronteira usada pela API (e trocadas por memória na prévia local).
 */

var FORMATO_CELULA = { texto: '@', datahora: 'dd/mm/yyyy hh:mm:ss', data: 'dd/mm/yyyy', numero: '#,##0.00##', inteiro: '0' };

function planilha_() {
  var id = PropertiesService.getScriptProperties().getProperty('PLANILHA_ID') || CONFIG.PLANILHA_ID;
  var ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Planilha não encontrada: vincule o script à planilha ou defina a propriedade PLANILHA_ID.');
  return ss;
}

function aba_(nome, obrigatoria) {
  var sh = planilha_().getSheetByName(nome);
  if (!sh && obrigatoria !== false) throw new Error('Aba "' + nome + '" não existe. Rode a função "setup" no editor do Apps Script.');
  return sh;
}

function fuso_() { return Session.getScriptTimeZone(); }

function doisDig_(n) { return (n < 10 ? '0' : '') + n; }

/** Date da planilha (no fuso do script) → texto. Evita Utilities.formatDate, que é lento em milhares de células. */
function dataIsoDeDate_(d) { return d.getFullYear() + '-' + doisDig_(d.getMonth() + 1) + '-' + doisDig_(d.getDate()); }
function dataHoraDeDate_(d) {
  return doisDig_(d.getDate()) + '/' + doisDig_(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + doisDig_(d.getHours()) + ':' + doisDig_(d.getMinutes()) + ':' + doisDig_(d.getSeconds());
}

/** Valor da célula → valor do sistema (datas como texto, números como número ou null). */
function deCelula_(v, tipo) {
  if (tipo === 'datahora') {
    if (v instanceof Date) return dataHoraDeDate_(v);
    var d = dataHoraBR(v);
    return d && !d.invalida ? d.texto : '';
  }
  if (tipo === 'data') {
    if (v instanceof Date) return dataIsoDeDate_(v);
    var e = dataHoraBR(v);
    return e && !e.invalida ? e.iso : '';
  }
  if (tipo === 'numero' || tipo === 'inteiro') {
    if (v === '' || v == null) return null;
    return typeof v === 'number' ? v : numeroBR(v);
  }
  if (v instanceof Date) return dataHoraDeDate_(v);
  return String(v == null ? '' : v).trim();
}

/** Valor do sistema → valor da célula. */
function paraCelula_(v, tipo) {
  if (v == null || v === '') return '';
  if (tipo === 'datahora' || tipo === 'data') {
    var d = dataHoraBR(v);
    if (!d || d.invalida) return '';
    var p = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(d.texto);
    return tipo === 'data' ? new Date(+p[3], +p[2] - 1, +p[1]) : new Date(+p[3], +p[2] - 1, +p[1], +p[4], +p[5], +p[6]);
  }
  if (tipo === 'numero' || tipo === 'inteiro') return typeof v === 'number' ? v : (numeroBR(v) === null ? '' : numeroBR(v));
  return textoSeguro(v, 2000);
}

/**
 * Lê uma aba APP_* inteira.
 * @return {{sheet, mapa: Object, largura: number, valores: Array[], objetos: Object[]}}  objetos com `_linha`
 */
function lerAba_(nomeAba, campos) {
  var sh = aba_(nomeAba);
  var larg = Math.max(sh.getLastColumn(), 1), ult = sh.getLastRow();
  var cab = sh.getRange(1, 1, 1, larg).getDisplayValues()[0];
  var r = mapearCabecalhos(cab, titulosDe(campos));
  if (r.faltando.length) throw new Error('A aba ' + nomeAba + ' está sem as colunas: ' + r.faltando.join(', ') + '. Rode "setup" para recriá-las.');
  var valores = ult >= 2 ? sh.getRange(2, 1, ult - 1, larg).getValues() : [];
  var objetos = valores.map(function (v, i) {
    var o = { _linha: i + 2 };
    campos.forEach(function (c) { o[c.id] = deCelula_(v[r.mapa[c.id] - 1], c.tipo); });
    return o;
  });
  return { sheet: sh, mapa: r.mapa, largura: larg, valores: valores, objetos: objetos };
}

function linhaDeObjeto_(o, campos, mapa, largura, base) {
  var linha = base ? base.slice() : new Array(largura).fill('');
  campos.forEach(function (c) { if (c.id in o) linha[mapa[c.id] - 1] = paraCelula_(o[c.id], c.tipo); });
  return linha;
}

function formatosDaLinha_(campos, mapa, largura) {
  var f = new Array(largura).fill('@');
  campos.forEach(function (c) { f[mapa[c.id] - 1] = FORMATO_CELULA[c.tipo] || '@'; });
  return f;
}

/** Acrescenta linhas no fim da aba, com o formato de cada coluna. */
function anexarLinhas_(sh, linhas, formatos) {
  if (!linhas.length) return 0;
  var inicio = sh.getLastRow() + 1;
  var falta = inicio + linhas.length - 1 - sh.getMaxRows();
  if (falta > 0) sh.insertRowsAfter(sh.getMaxRows(), falta);
  var rng = sh.getRange(inicio, 1, linhas.length, linhas[0].length);
  if (formatos) rng.setNumberFormats(linhas.map(function () { return formatos; }));
  rng.setValues(linhas);
  return inicio;
}

// ── repositório ─────────────────────────────────────────────────────────────

var CAMPOS_MANIFESTO_ABA = null;
function camposManifestoAba_() {
  if (!CAMPOS_MANIFESTO_ABA) CAMPOS_MANIFESTO_ABA = CAMPOS.concat(CAMPOS_SISTEMA);
  return CAMPOS_MANIFESTO_ABA;
}

/** As abas do sistema já foram criadas pelo setup? */
function repoPronto_() {
  var ss = planilha_();
  return [CONFIG.ABA_MANIFESTOS, CONFIG.ABA_TERCEIROS, CONFIG.ABA_IMPORTACOES].every(function (n) { return !!ss.getSheetByName(n); });
}

/** Leitura leve do Santri: só número e semana de todos os manifestos (2 colunas estreitas). */
function repoLerManifestosLeves_() {
  var sh = aba_(CONFIG.ABA_MANIFESTOS), ult = sh.getLastRow();
  if (ult < 2) return [];
  var larg = Math.max(sh.getLastColumn(), 1);
  var r = mapearCabecalhos(sh.getRange(1, 1, 1, larg).getDisplayValues()[0], titulosDe(camposManifestoAba_()));
  if (r.faltando.length) throw new Error('A aba ' + CONFIG.ABA_MANIFESTOS + ' está sem as colunas: ' + r.faltando.join(', ') + '. Rode "setup" para recriá-las.');
  var n = ult - 1;
  var man = sh.getRange(2, r.mapa.manifesto, n, 1).getValues(), sem = sh.getRange(2, r.mapa.semana, n, 1).getValues(), chave = sh.getRange(2, r.mapa.chave, n, 1).getValues();
  var lista = [];
  for (var i = 0; i < n; i++) {
    if (!String(chave[i][0]).trim()) continue;
    var s = sem[i][0];
    lista.push({ _linha: i + 2, manifesto: deCelula_(man[i][0], 'inteiro'), semana: s instanceof Date ? dataIsoDeDate_(s) : deCelula_(s, 'data') });
  }
  return lista;
}

/**
 * Manifestos completos só da semana (de/ate em yyyy-MM-dd, vazios = ignora) e dos números pedidos.
 * @param {Object[]} leves  saída de repoLerManifestosLeves_
 */
function repoLerManifestosDe_(leves, de, ate, numeros) {
  var quer = {};
  (numeros || []).forEach(function (n) { quer[n] = true; });
  var linhas = leves.filter(function (x) { return quer[x.manifesto] || (de && x.semana >= de && x.semana <= ate); }).map(function (x) { return x._linha; });
  if (!linhas.length) return [];
  var campos = camposManifestoAba_(), sh = aba_(CONFIG.ABA_MANIFESTOS), larg = Math.max(sh.getLastColumn(), 1);
  var r = mapearCabecalhos(sh.getRange(1, 1, 1, larg).getDisplayValues()[0], titulosDe(campos));
  var min = Math.min.apply(null, linhas), max = Math.max.apply(null, linhas);
  var valores = sh.getRange(min, 1, max - min + 1, larg).getValues();
  return linhas.map(function (l) {
    var v = valores[l - min], o = { _linha: l };
    campos.forEach(function (c) { o[c.id] = deCelula_(v[r.mapa[c.id] - 1], c.tipo); });
    return o;
  });
}

function repoLerManifestos_() {
  return lerAba_(CONFIG.ABA_MANIFESTOS, camposManifestoAba_()).objetos.filter(function (o) { return o.chave; });
}

function terceiroAtivo_(v) {
  return ['NAO', 'N', 'INATIVO', 'FALSE', 'FALSO', '0'].indexOf(normalizar(v)) < 0;
}

function repoLerTerceiros_() {
  return lerAba_(CONFIG.ABA_TERCEIROS, CAMPOS_TERCEIRO).objetos.filter(function (o) { return o.apelido || o.placas || o.codigos; })
    .map(function (o) { o.ativo = terceiroAtivo_(o.ativo); return o; });
}

function repoLerImportacoes_() {
  return lerAba_(CONFIG.ABA_IMPORTACOES, CAMPOS_IMPORTACAO).objetos.filter(function (o) { return o.id; });
}

/** A aba de notas (Fase 2) existe? Quem já instalou a Fase 1 precisa rodar "setup" de novo. */
function repoNotasPronto_() {
  return !!planilha_().getSheetByName(CONFIG.ABA_NOTAS);
}

function repoLerNotas_() {
  return lerAba_(CONFIG.ABA_NOTAS, CAMPOS_NOTA).objetos.filter(function (o) { return o.chave; });
}

/** A aba de pagamentos existe? Quem já instalou antes precisa rodar "setup" de novo. */
function repoPagamentosPronto_() {
  return !!planilha_().getSheetByName(CONFIG.ABA_PAGAMENTOS);
}

function repoLerPagamentos_() {
  if (!repoPagamentosPronto_()) return [];
  return lerAba_(CONFIG.ABA_PAGAMENTOS, CAMPOS_PAGAMENTO).objetos.filter(function (o) { return o.manifesto; });
}

/** Acrescenta linhas de pagamento no fim da APP_PAGAMENTOS. */
function repoGravarPagamentos_(linhas) {
  var aba = lerAba_(CONFIG.ABA_PAGAMENTOS, CAMPOS_PAGAMENTO);
  anexarLinhas_(aba.sheet, linhas.map(function (l) { return linhaDeObjeto_(l, CAMPOS_PAGAMENTO, aba.mapa, aba.largura); }), formatosDaLinha_(CAMPOS_PAGAMENTO, aba.mapa, aba.largura));
  SpreadsheetApp.flush();
}

/** Acrescenta uma nota no fim da APP_NOTAS. */
function repoGravarNota_(nota) {
  var aba = lerAba_(CONFIG.ABA_NOTAS, CAMPOS_NOTA);
  anexarLinhas_(aba.sheet, [linhaDeObjeto_(nota, CAMPOS_NOTA, aba.mapa, aba.largura)], formatosDaLinha_(CAMPOS_NOTA, aba.mapa, aba.largura));
  SpreadsheetApp.flush();
}

/**
 * Grava uma importação confirmada: manifestos novos no fim da aba, alterados na própria linha,
 * terceiros novos, códigos do Santri aprendidos e o registro da importação.
 * @param {{novos: Object[], alterados: Object[], terceirosNovos: Object[], terceirosAtualizar: Object[]}} pacote
 * @param {{id: string, quando: string, usuario: string, arquivo: string}} meta
 * @param {Object} registro  linha da APP_IMPORTACOES
 */
function repoGravar_(pacote, meta, registro) {
  var campos = camposManifestoAba_();
  var aba = lerAba_(CONFIG.ABA_MANIFESTOS, campos);
  var formatos = formatosDaLinha_(campos, aba.mapa, aba.largura);

  // Alterados: só as colunas do Santri e as de "última atualização". Origem e demais colunas da linha ficam como estão.
  var camposAtualizaveis = CAMPOS.concat(CAMPOS_SISTEMA.filter(function (c) {
    return ['chave', 'codMotorista', 'nomeMotorista', 'semana', 'semanaFim', 'atualizadoEm', 'ultimaImportacao'].indexOf(c.id) >= 0;
  }));
  pacote.alterados.forEach(function (a) {
    var atual = aba.valores[a._linha - 2];
    if (!atual || String(atual[aba.mapa.chave - 1]).trim() !== a.m.chave) {
      throw new Error('A linha ' + a._linha + ' da aba ' + CONFIG.ABA_MANIFESTOS + ' mudou enquanto a importação era gravada. Nada mais foi alterado: confira o arquivo de novo.');
    }
    var o = Object.assign({}, a.m, { atualizadoEm: meta.quando, ultimaImportacao: meta.id });
    aba.sheet.getRange(a._linha, 1, 1, aba.largura).setValues([linhaDeObjeto_(o, camposAtualizaveis, aba.mapa, aba.largura, atual)]);
  });

  var linhasNovas = pacote.novos.map(function (m) {
    var o = Object.assign({}, m, { importacao: meta.id, arquivo: meta.arquivo, importadoEm: meta.quando, atualizadoEm: '', ultimaImportacao: meta.id });
    return linhaDeObjeto_(o, campos, aba.mapa, aba.largura);
  });
  anexarLinhas_(aba.sheet, linhasNovas, formatos);

  if (pacote.terceirosNovos.length || pacote.terceirosAtualizar.length) {
    var t = lerAba_(CONFIG.ABA_TERCEIROS, CAMPOS_TERCEIRO);
    pacote.terceirosAtualizar.forEach(function (u) {
      t.sheet.getRange(u._linha, t.mapa.codigos).setNumberFormat('@').setValue(textoSeguro(u.codigos));
      t.sheet.getRange(u._linha, t.mapa.nomeSantri).setValue(textoSeguro(u.nomeSantri));
    });
    anexarLinhas_(t.sheet, pacote.terceirosNovos.map(function (n) {
      return linhaDeObjeto_({ apelido: n.apelido, placas: n.placas, tipo: n.tipo, codigos: n.codigos, nomeSantri: n.nomeSantri, ativo: 'Sim', origem: 'Importação ' + meta.id },
        CAMPOS_TERCEIRO, t.mapa, t.largura);
    }), formatosDaLinha_(CAMPOS_TERCEIRO, t.mapa, t.largura));
  }

  var imp = lerAba_(CONFIG.ABA_IMPORTACOES, CAMPOS_IMPORTACAO);
  anexarLinhas_(imp.sheet, [linhaDeObjeto_(registro, CAMPOS_IMPORTACAO, imp.mapa, imp.largura)], formatosDaLinha_(CAMPOS_IMPORTACAO, imp.mapa, imp.largura));
  SpreadsheetApp.flush();
}

// ── frete (Fase 3) ──────────────────────────────────────────────────────────

/** As abas do frete já foram criadas pelo setup? */
/** A aba APP_FRETE_VENDAS existe? Sem ela a análise de motoboy funciona, só sem o frete cobrado do cliente. */
function repoFreteVendasPronto_() {
  return !!planilha_().getSheetByName(CONFIG.ABA_FRETE_VENDAS);
}

function repoLerFreteVendas_() {
  return lerAba_(CONFIG.ABA_FRETE_VENDAS, CAMPOS_FRETE_VENDA).objetos.filter(function (o) { return o.chave; });
}

/** Reescreve a APP_FRETE_VENDAS com o estado final (o pedido reimportado já substituiu o antigo). Linhas que sobram no fim são limpas. */
function repoGravarFreteVendas_(finais) {
  var aba = lerAba_(CONFIG.ABA_FRETE_VENDAS, CAMPOS_FRETE_VENDA), antes = aba.valores.length;
  if (finais.length) {
    var falta = finais.length + 1 - aba.sheet.getMaxRows();
    if (falta > 0) aba.sheet.insertRowsAfter(aba.sheet.getMaxRows(), falta);
    var formatos = formatosDaLinha_(CAMPOS_FRETE_VENDA, aba.mapa, aba.largura);
    var linhas = finais.map(function (f) { return linhaDeObjeto_(f, CAMPOS_FRETE_VENDA, aba.mapa, aba.largura); });
    aba.sheet.getRange(2, 1, linhas.length, aba.largura).setNumberFormats(linhas.map(function () { return formatos; })).setValues(linhas);
  }
  if (antes > finais.length) aba.sheet.getRange(finais.length + 2, 1, antes - finais.length, aba.largura).clearContent();
  SpreadsheetApp.flush();
}

/** As abas da cobertura de frete existem? */
function repoCoberturaPronto_() {
  return !!planilha_().getSheetByName(CONFIG.ABA_COB_ENTREGAS) && !!planilha_().getSheetByName(CONFIG.ABA_COB_VENDAS);
}

function repoLerCobEntregas_() { return lerAba_(CONFIG.ABA_COB_ENTREGAS, CAMPOS_COB_ENTREGA).objetos.filter(function (o) { return o.chave; }); }
function repoLerCobVendas_() { return lerAba_(CONFIG.ABA_COB_VENDAS, CAMPOS_COB_VENDA).objetos.filter(function (o) { return o.chave; }); }
function repoGravarCobEntregas_(finais) { regravarAba_(CONFIG.ABA_COB_ENTREGAS, CAMPOS_COB_ENTREGA, finais); }
function repoGravarCobVendas_(finais) { regravarAba_(CONFIG.ABA_COB_VENDAS, CAMPOS_COB_VENDA, finais); }

/** Reescreve a aba com o estado final. Linhas que sobram no fim são limpas. */
function regravarAba_(nome, campos, finais) {
  var aba = lerAba_(nome, campos), antes = aba.valores.length;
  if (finais.length) {
    var falta = finais.length + 1 - aba.sheet.getMaxRows();
    if (falta > 0) aba.sheet.insertRowsAfter(aba.sheet.getMaxRows(), falta);
    var formatos = formatosDaLinha_(campos, aba.mapa, aba.largura);
    var linhas = finais.map(function (f) { return linhaDeObjeto_(f, campos, aba.mapa, aba.largura); });
    aba.sheet.getRange(2, 1, linhas.length, aba.largura).setNumberFormats(linhas.map(function () { return formatos; })).setValues(linhas);
  }
  if (antes > finais.length) aba.sheet.getRange(finais.length + 2, 1, antes - finais.length, aba.largura).clearContent();
  SpreadsheetApp.flush();
}

/** A aba APP_MOTOBOY existe? Quem já instalou antes precisa rodar "setup" de novo. */
function repoMotoboyPronto_() {
  return !!planilha_().getSheetByName(CONFIG.ABA_MOTOBOY);
}

function repoLerMotoboy_() {
  return lerAba_(CONFIG.ABA_MOTOBOY, CAMPOS_MOTOBOY).objetos.filter(function (o) { return o.chave; });
}

/** Reescreve a APP_MOTOBOY com o estado final (as linhas antigas dos manifestos reimportados já foram trocadas). Linhas que sobram no fim são limpas. */
function repoGravarMotoboy_(finais) {
  var aba = lerAba_(CONFIG.ABA_MOTOBOY, CAMPOS_MOTOBOY), antes = aba.valores.length;
  if (finais.length) {
    var falta = finais.length + 1 - aba.sheet.getMaxRows();
    if (falta > 0) aba.sheet.insertRowsAfter(aba.sheet.getMaxRows(), falta);
    var formatos = formatosDaLinha_(CAMPOS_MOTOBOY, aba.mapa, aba.largura);
    var linhas = finais.map(function (f) { return linhaDeObjeto_(f, CAMPOS_MOTOBOY, aba.mapa, aba.largura); });
    aba.sheet.getRange(2, 1, linhas.length, aba.largura).setNumberFormats(linhas.map(function () { return formatos; })).setValues(linhas);
  }
  if (antes > finais.length) aba.sheet.getRange(finais.length + 2, 1, antes - finais.length, aba.largura).clearContent();
  SpreadsheetApp.flush();
}

function repoFretePronto_() {
  var ss = planilha_();
  return [CONFIG.ABA_FRETES, CONFIG.ABA_FRETES_HIST, CONFIG.ABA_SINCRONIZACOES].every(function (n) { return !!ss.getSheetByName(n); });
}

function idPlanilhaFrete_() {
  return PropertiesService.getScriptProperties().getProperty('FRETE_PLANILHA_ID') || '';
}

/**
 * Lê (somente leitura) a aba de frete da outra planilha. Datas viram "yyyy-MM-dd"; o resto vem como está.
 * Só as colunas até a última que o app usa são lidas.
 * @return {{valores: Array[], planilhaId: string, gid: string, aba: string, titulo: string}}
 */
function repoLerOrigemFrete_() {
  var id = idPlanilhaFrete_();
  if (!id) throw new Error('A planilha de frete não está configurada. No editor do Apps Script: Configurações do projeto → Propriedades do script → FRETE_PLANILHA_ID (o ID que aparece na URL da planilha).');
  var ss;
  try { ss = SpreadsheetApp.openById(id); }
  catch (e) { throw new Error('Não consegui abrir a planilha de frete. Confira o FRETE_PLANILHA_ID e se a conta que executa o app (' + executaComo_() + ') tem acesso a ela.'); }
  var sh = ss.getSheetByName(CONFIG.FRETE.ABA_ORIGEM);
  if (!sh) throw new Error('A planilha de frete não tem a aba "' + CONFIG.FRETE.ABA_ORIGEM + '". Ela foi renomeada? (CONFIG.FRETE.ABA_ORIGEM)');
  var ult = sh.getLastRow(), larg = Math.min(sh.getLastColumn(), 40);
  if (ult < 2) throw new Error('A aba "' + CONFIG.FRETE.ABA_ORIGEM + '" está vazia.');
  var valores = sh.getRange(1, 1, ult, larg).getValues();
  var fuso = fuso_();
  for (var i = 0; i < valores.length; i++) {
    for (var j = 0; j < larg; j++) if (valores[i][j] instanceof Date) valores[i][j] = Utilities.formatDate(valores[i][j], fuso, 'yyyy-MM-dd');
  }
  return { valores: valores, planilhaId: id, gid: String(sh.getSheetId()), aba: sh.getName(), titulo: ss.getName() };
}

function repoLerFretes_() {
  return lerAba_(CONFIG.ABA_FRETES, CAMPOS_FRETE).objetos.filter(function (o) { return o.chave; });
}

/**
 * Leitura leve do frete: só manifesto, pedido, data e situação de TODAS as linhas (3 a 4 colunas estreitas, rápido).
 * Serve para contar pedidos, achar pedidos repetidos entre manifestos e saber quais linhas ler por inteiro.
 */
function repoLerFretesLeves_() {
  var sh = aba_(CONFIG.ABA_FRETES), ult = sh.getLastRow();
  if (ult < 2) return [];
  var larg = Math.max(sh.getLastColumn(), 1);
  var r = mapearCabecalhos(sh.getRange(1, 1, 1, larg).getDisplayValues()[0], titulosDe(CAMPOS_FRETE));
  if (r.faltando.length) throw new Error('A aba ' + CONFIG.ABA_FRETES + ' está sem as colunas: ' + r.faltando.join(', ') + '. Rode "setup" para recriá-las.');
  var n = ult - 1, cols = ['manifesto', 'pedido', 'data', 'situacao'], dados = {};
  // colunas vizinhas numa leitura só
  var lo = Math.min(r.mapa.manifesto, r.mapa.pedido, r.mapa.data), hi = Math.max(r.mapa.manifesto, r.mapa.pedido, r.mapa.data);
  var bloco = sh.getRange(2, lo, n, hi - lo + 1).getValues();
  var sit = sh.getRange(2, r.mapa.situacao, n, 1).getValues();
  var lista = new Array(n);
  for (var i = 0; i < n; i++) {
    var d = bloco[i][r.mapa.data - lo];
    lista[i] = {
      _linha: i + 2, manifesto: deCelula_(bloco[i][r.mapa.manifesto - lo], 'inteiro'), pedido: String(bloco[i][r.mapa.pedido - lo] == null ? '' : bloco[i][r.mapa.pedido - lo]).trim(),
      data: d instanceof Date ? dataIsoDeDate_(d) : deCelula_(d, 'data'), situacao: String(sit[i][0] == null ? '' : sit[i][0]).trim()
    };
  }
  return lista.filter(function (x) { return x.manifesto; });
}

/**
 * Linhas completas de frete só para o que a tela precisa: pedidos com data entre `de` e `ate` (se informadas)
 * e todos os pedidos dos manifestos em `manifestos`. Completa com os demais pedidos dos manifestos que apareceram.
 * @param {Object[]} leves  saída de repoLerFretesLeves_
 */
function repoLerFretesDe_(leves, de, ate, manifestos) {
  var alvo = {}, quer = {};
  (manifestos || []).forEach(function (m) { quer[m] = true; });
  leves.forEach(function (x) { if (quer[x.manifesto] || (de && x.data >= de && x.data <= ate && x.situacao !== 'Removido')) alvo[x.manifesto] = true; });
  var linhas = leves.filter(function (x) { return alvo[x.manifesto]; }).map(function (x) { return x._linha; });
  if (!linhas.length) return [];
  var sh = aba_(CONFIG.ABA_FRETES), larg = Math.max(sh.getLastColumn(), 1);
  var r = mapearCabecalhos(sh.getRange(1, 1, 1, larg).getDisplayValues()[0], titulosDe(CAMPOS_FRETE));
  var min = Math.min.apply(null, linhas), max = Math.max.apply(null, linhas);
  var valores = sh.getRange(min, 1, max - min + 1, larg).getValues();
  return linhas.map(function (l) {
    var v = valores[l - min], o = { _linha: l };
    CAMPOS_FRETE.forEach(function (c) { o[c.id] = deCelula_(v[r.mapa[c.id] - 1], c.tipo); });
    return o;
  });
}

function repoLerFreteHist_() {
  return lerAba_(CONFIG.ABA_FRETES_HIST, CAMPOS_FRETE_HIST).objetos.filter(function (o) { return o.evento; });
}

function repoLerSincronizacoes_() {
  return lerAba_(CONFIG.ABA_SINCRONIZACOES, CAMPOS_SINCRONIZACAO).objetos.filter(function (o) { return o.id; });
}

/**
 * Grava uma sincronização: reescreve a APP_FRETES por cima (o estado final sempre tem pelo menos as linhas
 * que já existiam, então nada sobra para apagar), acrescenta a trilha e registra a sincronização.
 */
function repoGravarFretes_(finais, hist, registro) {
  var aba = lerAba_(CONFIG.ABA_FRETES, CAMPOS_FRETE);
  var formatos = formatosDaLinha_(CAMPOS_FRETE, aba.mapa, aba.largura);
  if (finais.length) {
    var falta = finais.length + 1 - aba.sheet.getMaxRows();
    if (falta > 0) aba.sheet.insertRowsAfter(aba.sheet.getMaxRows(), falta);
    var linhas = finais.map(function (f) { return linhaDeObjeto_(f, CAMPOS_FRETE, aba.mapa, aba.largura); });
    aba.sheet.getRange(2, 1, linhas.length, aba.largura).setNumberFormats(linhas.map(function () { return formatos; })).setValues(linhas);
  }
  if (hist.length) {
    var h = lerAba_(CONFIG.ABA_FRETES_HIST, CAMPOS_FRETE_HIST);
    anexarLinhas_(h.sheet, hist.map(function (x) { return linhaDeObjeto_(x, CAMPOS_FRETE_HIST, h.mapa, h.largura); }), formatosDaLinha_(CAMPOS_FRETE_HIST, h.mapa, h.largura));
  }
  var s = lerAba_(CONFIG.ABA_SINCRONIZACOES, CAMPOS_SINCRONIZACAO);
  anexarLinhas_(s.sheet, [linhaDeObjeto_(registro, CAMPOS_SINCRONIZACAO, s.mapa, s.largura)], formatosDaLinha_(CAMPOS_SINCRONIZACAO, s.mapa, s.largura));
  SpreadsheetApp.flush();
}

// ── LOG_APP ─────────────────────────────────────────────────────────────────

/** Uma linha por evento: importações (quem gravou o quê), alterações de manifesto e erros. */
function registrarLog_(tipo, usuario, detalhe) {
  try {
    var sh = aba_(CONFIG.ABA_LOG, false);
    if (!sh) return;
    sh.appendRow([new Date(), tipo, usuario || '', String(detalhe).slice(0, 45000)]);
  } catch (e) {
    console.error('Falha ao gravar LOG_APP: ' + e);
  }
}
