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

/** Valor da célula → valor do sistema (datas como texto, números como número ou null). */
function deCelula_(v, tipo) {
  if (tipo === 'datahora') {
    if (v instanceof Date) return Utilities.formatDate(v, fuso_(), 'dd/MM/yyyy HH:mm:ss');
    var d = dataHoraBR(v);
    return d && !d.invalida ? d.texto : '';
  }
  if (tipo === 'data') {
    if (v instanceof Date) return Utilities.formatDate(v, fuso_(), 'yyyy-MM-dd');
    var e = dataHoraBR(v);
    return e && !e.invalida ? e.iso : '';
  }
  if (tipo === 'numero' || tipo === 'inteiro') {
    if (v === '' || v == null) return null;
    return typeof v === 'number' ? v : numeroBR(v);
  }
  if (v instanceof Date) return Utilities.formatDate(v, fuso_(), 'dd/MM/yyyy HH:mm:ss');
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
