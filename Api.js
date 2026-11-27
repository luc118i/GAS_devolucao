/**
 * Ponto de entrada do Web App e funções chamadas pela tela (google.script.run).
 * Toda função pública passa por `api_`: erros viram mensagem objetiva para a tela
 * e ficam registrados (LOG_APP + Stackdriver) com um código para localizar.
 */

function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle(CONFIG.NOME_APP)
    .setFaviconUrl(CONFIG.FAVICON_URL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

function incluir_(arquivo) {
  return HtmlService.createHtmlOutputFromFile(arquivo).getContent();
}

function executaComo_() {
  try { return Session.getEffectiveUser().getEmail() || ''; } catch (e) { return ''; }
}

function usuario_() {
  try { return Session.getActiveUser().getEmail() || ''; } catch (e) { return ''; }
}

function agoraTexto_(formato) {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), formato || 'dd/MM/yyyy HH:mm:ss');
}

function api_(nome, fn) {
  try {
    return fn();
  } catch (e) {
    var codigo = Utilities.getUuid().slice(0, 8);
    console.error('[' + codigo + '] ' + nome + ': ' + (e && e.stack || e));
    registrarLog_('ERRO ' + nome, usuario_(), '[' + codigo + '] ' + (e && e.message || e) + ' (versão ' + CONFIG.VERSAO + ', executa como ' + executaComo_() + ')');
    throw new Error((e && e.message ? e.message : String(e)) + ' (código ' + codigo + ')');
  }
}

/** Dados para abrir a tela. */
function iniciar() {
  return api_('iniciar', function () {
    var pronto = repoPronto_();
    return {
      usuario: usuario_(), versao: CONFIG.VERSAO, empresa: CONFIG.EMPRESA, hoje: agoraTexto_('yyyy-MM-dd'), pronto: pronto,
      campoValor: tituloCampo(CONFIG.CAMPO_VALOR), rotuloValor: CONFIG.ROTULO_VALOR, toleranciaFrete: CONFIG.FRETE.TOLERANCIA_ARREDONDAMENTO,
      motoboyCodigos: CONFIG.MOTOBOY.CODIGOS, rotulosFrete: ROTULOS_FRETE, rotulosPedido: ROTULO_SITUACAO_PEDIDO, explicacaoPedido: EXPLICACAO_SITUACAO_PEDIDO
    };
  });
}

// ── arquivo ─────────────────────────────────────────────────────────────────

/**
 * Abre o .ods ou .xlsx enviado em base64 e devolve as linhas da primeira aba,
 * com a assinatura (SHA-256) que identifica o arquivo.
 */
function linhasDoArquivo_(arquivo) {
  if (!arquivo || typeof arquivo.base64 !== 'string' || !arquivo.base64) throw new Error('Escolha o arquivo do relatório.');
  if (arquivo.base64.length > CONFIG.LIMITES.arquivoBase64) throw new Error('Arquivo grande demais para este relatório.');
  var bytes, partes;
  try {
    bytes = Utilities.base64Decode(arquivo.base64.replace(/^data:[^,]*,/, ''));
    partes = Utilities.unzip(Utilities.newBlob(bytes, 'application/zip', 'relatorio.zip'));
  } catch (e) {
    throw new Error('Não consegui abrir o arquivo. Envie a "Relação manifestos" exportada do Santri em .ods ou .xlsx (o formato antigo .xls não é aceito).');
  }
  var achar = function (re) { return partes.filter(function (b) { return re.test(b.getName()); }).sort(function (a, b) { return a.getName() < b.getName() ? -1 : 1; })[0]; };
  var hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');

  var ods = achar(/(^|\/)content\.xml$/);
  if (ods) return { linhas: lerTabelaOds(ods.getDataAsString('UTF-8')), hash: hash, formato: 'ods' };
  var aba = achar(/(^|\/)sheet1\.xml$/) || achar(/worksheets\/sheet\d+\.xml$/) || achar(/(^|\/)sheet\d+\.xml$/);
  if (aba) {
    var textos = achar(/(^|\/)sharedStrings\.xml$/);
    return { linhas: lerTabelaXlsx(aba.getDataAsString('UTF-8'), lerTextosXlsx(textos ? textos.getDataAsString('UTF-8') : '')), hash: hash, formato: 'xlsx' };
  }
  throw new Error('Este arquivo não é uma planilha .ods nem .xlsx.');
}

function analisarArquivo_(arquivo) {
  var lido = linhasDoArquivo_(arquivo);
  var relatorio = interpretarRelatorioManifestos(lido.linhas);
  if (relatorio.manifestos.length > CONFIG.LIMITES.linhasPorArquivo) {
    throw new Error('O arquivo tem ' + relatorio.manifestos.length + ' manifestos. Exporte um período menor (até ' + CONFIG.LIMITES.linhasPorArquivo + ' por arquivo).');
  }
  var analise = analisarImportacao(relatorio, repoLerManifestos_(), repoLerTerceiros_());
  return { lido: lido, relatorio: relatorio, analise: analise };
}

/**
 * Prévia da importação: lê o arquivo, valida e compara com a base. Não grava nada.
 * @param {{nome: string, base64: string}} arquivo
 */
function analisarArquivo(arquivo) {
  return api_('analisarArquivo', function () {
    if (!repoPronto_()) throw new Error('As abas do sistema ainda não existem. Rode a função "setup" no editor do Apps Script.');
    var r = analisarArquivo_(arquivo), a = r.analise;
    var anteriores = repoLerImportacoes_().filter(function (i) { return i.hash === r.lido.hash; });
    return {
      arquivo: String(arquivo.nome || '').slice(0, 150), formato: r.lido.formato, hash: r.lido.hash,
      titulo: r.relatorio.titulo, emitido: r.relatorio.emitido, filtros: r.relatorio.filtros, periodo: r.relatorio.periodo,
      linhas: a.linhas, resumo: a.resumo, conferencias: a.conferencias, semanas: a.semanas,
      terceirosNovos: a.gravar.terceirosNovos.map(function (t) { return { apelido: t.apelido, placas: t.placas, codigos: t.codigos }; }),
      vinculosNovos: a.gravar.terceirosAtualizar.map(function (t) { return { apelido: t.apelido, codigos: t.codigos, nomeSantri: t.nomeSantri }; }),
      jaImportado: anteriores.length ? { quando: anteriores[anteriores.length - 1].quando, usuario: anteriores[anteriores.length - 1].usuario, id: anteriores[anteriores.length - 1].id } : null,
      campoValor: tituloCampo(CONFIG.CAMPO_VALOR)
    };
  });
}

/**
 * Efetiva a importação que a pessoa conferiu na prévia. O arquivo é lido e validado de novo, sob trava;
 * se a base mudou desde a prévia (os números não batem com os que a pessoa viu), nada é gravado.
 * @param {{arquivo: {nome, base64}, idEnvio: string, esperado: {novos: number, atualizam: number, hash: string}}} pedido
 */
function confirmarImportacao(pedido) {
  return api_('confirmarImportacao', function () {
    if (!pedido || !pedido.arquivo || !pedido.esperado) throw new Error('Pedido de importação incompleto. Confira o arquivo de novo.');
    var idEnvio = String(pedido.idEnvio || '').replace(/[^\w-]/g, '').slice(0, 64);
    if (!idEnvio) throw new Error('Pedido de importação sem identificador. Recarregue a página.');
    var cache = CacheService.getScriptCache();
    var feito = cache.get('envio_' + idEnvio);
    if (feito) return JSON.parse(feito);

    var trava = LockService.getScriptLock();
    if (!trava.tryLock(25000)) throw new Error('Outra importação está sendo gravada agora. Aguarde alguns segundos e tente de novo.');
    try {
      feito = cache.get('envio_' + idEnvio);
      if (feito) return JSON.parse(feito);

      var r = analisarArquivo_(pedido.arquivo), a = r.analise, g = a.gravar;
      if (r.lido.hash !== pedido.esperado.hash) throw new Error('O arquivo enviado não é o mesmo da prévia. Confira o arquivo de novo.');
      if (a.resumo.novos !== Number(pedido.esperado.novos) || a.resumo.atualizam !== Number(pedido.esperado.atualizam)) {
        throw new Error('A base mudou desde a prévia (agora seriam ' + a.resumo.novos + ' novos e ' + a.resumo.atualizam + ' atualizados). Nada foi gravado: confira o arquivo de novo.');
      }
      if (!g.novos.length && !g.alterados.length) throw new Error('Não há nada para gravar: todos os manifestos válidos deste arquivo já estão na base, sem alteração.');

      var quando = agoraTexto_(), usuario = usuario_();
      var id = 'IMP-' + agoraTexto_('yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().slice(0, 4);
      var nome = textoSeguro(pedido.arquivo.nome, 150);
      var registro = {
        id: id, quando: quando, usuario: usuario, arquivo: nome, emitido: r.relatorio.emitido, filtros: r.relatorio.filtros.join(' | ').slice(0, 1500),
        lidas: a.resumo.lidas, novos: a.resumo.novos, atualizados: a.resumo.atualizam, iguais: a.resumo.iguais, erros: a.resumo.erros,
        valor: a.resumo.valorArquivo, hash: r.lido.hash
      };
      repoGravar_(g, { id: id, quando: quando, usuario: usuario, arquivo: nome }, registro);
      novaVersaoDados_();

      registrarLog_('IMPORTOU', usuario, JSON.stringify(registro));
      g.alterados.slice(0, 200).forEach(function (x) {
        registrarLog_('ATUALIZOU', usuario, JSON.stringify({ importacao: id, manifesto: x.m.chave, linha: x._linha, mudancas: x.mudancas.map(function (c) { return c.titulo + ': ' + c.de + ' → ' + c.para; }) }));
      });
      if (g.terceirosNovos.length) registrarLog_('TERCEIROS NOVOS', usuario, JSON.stringify({ importacao: id, terceiros: g.terceirosNovos.map(function (t) { return t.apelido + ' · ' + t.placas + ' · ' + t.codigos; }) }));
      a.linhas.filter(function (l) { return l.situacao === 'ERRO'; }).slice(0, 100).forEach(function (l) {
        registrarLog_('LINHA RECUSADA', usuario, JSON.stringify({ importacao: id, arquivo: nome, linha: l.linha, manifesto: l.manifesto, erros: l.erros }));
      });

      var resultado = {
        id: id, quando: quando, novos: a.resumo.novos, atualizados: a.resumo.atualizam, iguais: a.resumo.iguais, erros: a.resumo.erros,
        valor: a.resumo.valorArquivo, terceirosNovos: g.terceirosNovos.length,
        semanas: a.semanas.map(function (s) { return { inicio: s.inicio, fim: s.fim, total: s.total, qtd: s.qtd }; })
      };
      cache.put('envio_' + idEnvio, JSON.stringify(resultado), 21600);
      return resultado;
    } finally {
      trava.releaseLock();
    }
  });
}

// ── consultas ───────────────────────────────────────────────────────────────

/**
 * Totais por semana e por terceiro no período (de/até em yyyy-MM-dd).
 * @return {{semanas: Object[], ultimaSemana: string, totalBase: number}}
 */
function consultarSemanas(de, ate) {
  return api_('consultarSemanas', function () {
    if (!isoValida(de) || !isoValida(ate) || ate < de) throw new Error('Período inválido.');
    if (diasEntre(de, ate) > CONFIG.LIMITES.diasPorConsulta) throw new Error('Período grande demais: consulte até ' + CONFIG.LIMITES.diasPorConsulta + ' dias por vez.');
    var manifestos = repoLerManifestos_(), ultima = '';
    manifestos.forEach(function (m) { if (m.semana > ultima) ultima = m.semana; });
    return {
      semanas: resumirSemanas(manifestos, repoLerTerceiros_(), de, ate, true),
      ultimaSemana: ultima, totalBase: manifestos.length, lidoEm: agoraTexto_('dd/MM/yyyy HH:mm')
    };
  });
}

/**
 * Totais por terceiro num período de corte (de qualquer data a qualquer data, pela Data de cadastro). Mesmo formato de consultarSemanas,
 * com uma única "semana" cujo início e fim são as datas escolhidas.
 */
function consultarPeriodo(de, ate) {
  return api_('consultarPeriodo', function () {
    validarRecorte_(de, ate);
    var manifestos = repoLerManifestos_(), ultima = '';
    manifestos.forEach(function (m) { if (m.semana > ultima) ultima = m.semana; });
    return {
      semanas: [resumirPeriodo(manifestos, repoLerTerceiros_(), de, ate, true)],
      ultimaSemana: ultima, totalBase: manifestos.length, lidoEm: agoraTexto_('dd/MM/yyyy HH:mm'), personalizado: true
    };
  });
}

function validarRecorte_(de, ate) {
  if (!isoValida(de) || !isoValida(ate) || ate < de) throw new Error('Período inválido: a data final precisa ser igual ou depois da inicial.');
  if (diasEntre(de, ate) > CONFIG.LIMITES.diasPorConsulta) throw new Error('Período grande demais: consulte até ' + CONFIG.LIMITES.diasPorConsulta + ' dias por vez.');
}

/** O recorte é um período de corte (e não uma semana de segunda a domingo)? */
function periodoPersonalizado_(inicio, fim) {
  return !!fim && !(inicio === segundaDaSemana(inicio) && fim === somarDias(inicio, 6));
}

/**
 * As "semanas" de um terceiro: as anteriores (para o histórico e o calendário) e, por último, a semana pedida ou o período de corte.
 * @param {string} desde  primeira segunda-feira a considerar
 */
function semanasDoRecorte_(manifestos, terceiros, desde, inicio, fim, personalizado) {
  if (!personalizado) return resumirSemanas(manifestos, terceiros, desde, fim, false);
  var anteriores = resumirSemanas(manifestos, terceiros, desde, somarDias(segundaDaSemana(inicio), -1), false);
  return anteriores.concat([resumirPeriodo(manifestos, terceiros, inicio, fim, false)]);
}

// ── notas fiscais (Fase 2) ──────────────────────────────────────────────────

function exigirNotas_() {
  if (!repoPronto_() || !repoNotasPronto_()) throw new Error('A aba ' + CONFIG.ABA_NOTAS + ' ainda não existe. Rode a função "setup" no editor do Apps Script.');
}

/** Valida a nota digitada e confere contra a base, sem gravar. */
function prepararNota_(bruta) {
  var r = normalizarNota(bruta);
  var terceiros = repoLerTerceiros_();
  var alvo = normalizar(r.n.terceiro);
  var cad = terceiros.filter(function (t) { return normalizar(t.apelido) === alvo; })[0];
  if (r.n.terceiro && !cad) r.erros.push('"' + r.n.terceiro + '" não está no cadastro de terceiros (aba ' + CONFIG.ABA_TERCEIROS + ').');
  if (cad) { r.n.terceiro = cad.apelido; r.n.chave = normalizar(cad.apelido).replace(/ /g, '_') + '-' + r.n.numero; }
  var v = validarNotaContraExistentes(r.n, repoLerNotas_());
  r.erros = r.erros.concat(v.erros); r.avisos = r.avisos.concat(v.avisos);
  if (Array.isArray(bruta && bruta.extras)) r.n.extras = bruta.extras.map(Number).filter(function (x) { return x > 0; }).slice(0, 200);
  if (Array.isArray(bruta && bruta.selecionados)) r.n.selecionados = bruta.selecionados.map(Number).filter(function (x) { return x > 0; }).slice(0, 500);
  var pagamentos = estadoPagamentos(repoLerPagamentos_());
  var conferencia = null;
  if (r.n.inicio && r.n.valor) {
    // só a janela do período e os manifestos escolhidos/já cobertos pela NF: não a aba inteira a cada conferência
    var numeros = (r.n.selecionados || []).concat(r.n.extras || [], Object.keys(pagamentos.porNota[r.n.chave] || {}).map(Number));
    var manifestos = repoLerManifestosDe_(repoLerManifestosLeves_(), segundaDaSemana(r.n.inicio), r.n.fim, numeros);
    conferencia = conferirNota(r.n, manifestos, terceiros, repoLerImportacoes_(), pagamentos);
  }
  return { n: r.n, erros: r.erros, avisos: r.avisos, conferencia: conferencia, pagamentos: repoPagamentosPronto_() };
}

/** Terceiros ativos (para o formulário) e as notas já registradas, cada uma com a sua conferência. */
function listarNotas() {
  return api_('listarNotas', function () {
    if (!repoPronto_()) throw new Error('As abas do sistema ainda não existem. Rode a função "setup" no editor do Apps Script.');
    if (!repoNotasPronto_()) return { pronto: false, notas: [], terceiros: [] };
    return comCache_('notas_lista', calcularListaNotas_);
  });
}

/** Detalhe de uma NF registrada (manifestos e dias): buscado só quando a nota é aberta, para a lista carregar leve. */
function detalheNota(chave) {
  return api_('detalheNota', function () {
    exigirNotas_();
    var n = repoLerNotas_().filter(function (x) { return x.chave === chave; })[0];
    if (!n) throw new Error('Nota não encontrada. Atualize a lista.');
    var pagamentos = estadoPagamentos(repoLerPagamentos_());
    var numeros = Object.keys(pagamentos.porNota[n.chave] || {}).map(Number);
    var manifestos = repoLerManifestosDe_(repoLerManifestosLeves_(), segundaDaSemana(n.inicio), n.fim, numeros);
    return { n: n, conferencia: conferirNota(n, manifestos, repoLerTerceiros_(), repoLerImportacoes_(), pagamentos) };
  });
}

function calcularListaNotas_() {
  var terceiros = repoLerTerceiros_(), manifestos = repoLerManifestos_(), importacoes = repoLerImportacoes_(), pagamentos = estadoPagamentos(repoLerPagamentos_());
  var notas = repoLerNotas_().sort(function (a, b) { return chaveDataHora_(b.emissao) < chaveDataHora_(a.emissao) ? -1 : 1; }).slice(0, 200).map(function (n) {
    var c = conferirNota(n, manifestos, terceiros, importacoes, pagamentos);
    // a lista só precisa do resumo; manifestos e dias vêm no detalhe
    return Object.assign({}, n, { conferencia: { status: c.status, resumo: c.resumo, total: c.total, diferenca: c.diferenca, qtd: c.qtd, abertos: c.abertos, semCobertura: c.diasSemCobertura.length } });
  });
  return {
    pronto: true, pagamentos: repoPagamentosPronto_(), notas: notas, hoje: agoraTexto_('yyyy-MM-dd'),
    terceiros: terceiros.filter(function (t) { return t.ativo !== false && t.apelido; }).map(function (t) { return { apelido: t.apelido, placas: t.placas }; }),
    campoValor: tituloCampo(CONFIG.CAMPO_VALOR)
  };
}

/** Lê o texto extraído do PDF da nota e sugere o terceiro. Não grava. */
function lerNotaPdf(texto) {
  return api_('lerNotaPdf', function () {
    exigirNotas_();
    texto = String(texto || '').slice(0, 200000);
    var lido = lerTextoNota(texto);
    return { lido: lido, terceiro: terceiroNoTexto(texto, repoLerTerceiros_()), temTexto: texto.replace(/\s/g, '').length > 30 };
  });
}

/** Confere uma nota digitada antes de registrar. Não grava. */
function previaNota(bruta) {
  return api_('previaNota', function () {
    exigirNotas_();
    var b = bruta || {};
    var chave = 'pv_' + hashCurto_(JSON.stringify([b.terceiro, b.numero, b.emissao, b.valor, b.inicio, b.fim, b.selecionados, b.extras]));
    return comCache_(chave, function () { return prepararNota_(bruta); });
  });
}

/** Resumo curto e estável de um texto, para chaves de cache. */
function hashCurto_(texto) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(texto));
  return bytes.slice(0, 12).map(function (x) { return ('0' + ((x < 0 ? x + 256 : x)).toString(16)).slice(-2); }).join('');
}

/** Registra a nota (se não houver erro) e devolve a conferência. */
function salvarNota(bruta) {
  return api_('salvarNota', function () {
    exigirNotas_();
    var trava = LockService.getScriptLock();
    if (!trava.tryLock(25000)) throw new Error('Outra gravação está em andamento. Aguarde alguns segundos e tente de novo.');
    try {
      var p = prepararNota_(bruta);
      if (p.erros.length) throw new Error(p.erros.join(' '));
      if (!repoPagamentosPronto_()) throw new Error('A aba ' + CONFIG.ABA_PAGAMENTOS + ' ainda não existe (ela guarda quais manifestos foram pagos). Rode a função "setup" no editor do Apps Script e tente de novo.');
      var usuario = usuario_();
      var nota = Object.assign({}, p.n, { registradoEm: agoraTexto_(), usuario: usuario });
      delete nota.selecionados; delete nota.extras;
      repoGravarNota_(nota);
      // os manifestos que entraram na NF passam a constar como pagos nela
      var quando = nota.registradoEm;
      var pagos = p.conferencia ? p.conferencia.manifestos.filter(function (m) { return m.conta; }) : [];
      repoGravarPagamentos_(pagos.map(function (m) { return { manifesto: m.manifesto, pago: 'Sim', nota: nota.chave, numeroNf: nota.numero, valor: m.valor, registradoEm: quando, usuario: usuario }; }));
      novaVersaoDados_();
      registrarLog_('NOTA REGISTRADA', usuario, JSON.stringify({ chave: nota.chave, valor: nota.valor, periodo: nota.inicio + ' a ' + nota.fim, status: p.conferencia && p.conferencia.status }));
      return { n: nota, avisos: p.avisos, conferencia: conferirNota(nota, repoLerManifestos_(), repoLerTerceiros_(), repoLerImportacoes_(), estadoPagamentos(repoLerPagamentos_())) };
    } finally {
      trava.releaseLock();
    }
  });
}

/** Marca manifestos como pagos (opcionalmente numa NF) ou desfaz. Só acrescenta linhas: a trilha fica na aba. */
function marcarPagamento(manifestos, pago, notaChave) {
  return api_('marcarPagamento', function () {
    exigirNotas_();
    if (!repoPagamentosPronto_()) throw new Error('A aba ' + CONFIG.ABA_PAGAMENTOS + ' ainda não existe. Rode a função "setup" no editor do Apps Script.');
    var lista = (Array.isArray(manifestos) ? manifestos : []).map(Number).filter(function (x) { return x > 0; }).slice(0, 500);
    if (!lista.length) throw new Error('Nenhum manifesto informado.');
    var trava = LockService.getScriptLock();
    if (!trava.tryLock(25000)) throw new Error('Outra gravação está em andamento. Aguarde alguns segundos e tente de novo.');
    try {
      var nota = pago && notaChave ? repoLerNotas_().filter(function (n) { return n.chave === notaChave; })[0] : null;
      var porNumero = {};
      repoLerManifestos_().forEach(function (m) { porNumero[m.manifesto] = m; });
      var usuario = usuario_(), quando = agoraTexto_();
      repoGravarPagamentos_(lista.map(function (n) {
        var m = porNumero[n], v = m ? m[CONFIG.CAMPO_VALOR] : null;
        return { manifesto: n, pago: pago ? 'Sim' : 'Não', nota: nota ? nota.chave : '', numeroNf: nota ? nota.numero : '', valor: typeof v === 'number' ? v : '', registradoEm: quando, usuario: usuario };
      }));
      novaVersaoDados_();
      registrarLog_(pago ? 'MANIFESTOS PAGOS' : 'PAGAMENTO DESFEITO', usuario, JSON.stringify({ manifestos: lista, nota: nota ? nota.numero : '' }));
      return { ok: true, manifestos: lista, pago: !!pago };
    } finally {
      trava.releaseLock();
    }
  });
}

// ── auditoria de frete (Fase 3) ─────────────────────────────────────────────

function exigirFrete_() {
  if (!repoPronto_() || !repoFretePronto_()) throw new Error('As abas do frete (' + CONFIG.ABA_FRETES + ', ' + CONFIG.ABA_FRETES_HIST + ', ' + CONFIG.ABA_SINCRONIZACOES + ') ainda não existem. Rode a função "setup" no editor do Apps Script.');
}

/** Muda sempre que a base muda (importação ou sincronização): invalida as respostas guardadas em cache. */
function versaoDados_() { return propriedadeScript_('VERSAO_DADOS') || '0'; }
function novaVersaoDados_() { return propriedadeScript_('VERSAO_DADOS', String(Date.now())); }

/** Resposta de consulta guardada (compactada) até a base mudar. Se não couber no cache, só calcula. */
function comCache_(chave, calcular) {
  var cache = CacheService.getScriptCache(), k = 'q_' + CONFIG.VERSAO_CACHE + '_' + versaoDados_() + '_' + chave;
  try {
    var guardado = cache.get(k);
    if (guardado) { var r = JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(guardado), 'application/x-gzip', 'q.gz')).getDataAsString()); r.doCache = true; return r; }
  } catch (e) { /* cache ilegível: recalcula */ }
  var inicio = Date.now(), res = calcular();
  res.ms = Date.now() - inicio;
  try {
    var txt = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(res), 'application/json', 'q.json')).getBytes());
    if (txt.length < 95000) cache.put(k, txt, 21600);
  } catch (e) { /* grande demais ou sem cache: segue sem */ }
  return res;
}

function numerosDe_(leves) { var o = {}; leves.forEach(function (x) { o[x.manifesto] = true; }); return o; }

function propriedadeScript_(chave, valor) {
  var p = PropertiesService.getScriptProperties();
  if (valor === undefined) return p.getProperty(chave) || '';
  p.setProperty(chave, valor);
  return valor;
}

/**
 * Lê a planilha de frete, compara com a cópia gravada e registra o que mudou (a planilha de origem não é alterada).
 * Rodar de novo sem mudança na origem não grava nada.
 */
function sincronizarFrete_(usuario, forcar, modo) {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(25000)) throw new Error('Outra gravação está em andamento. Aguarde alguns segundos e tente de novo.');
  try {
    exigirFrete_();
    var origem = repoLerOrigemFrete_();
    var atuais = repoLerFretes_();
    // 'mes' = só o mês atual (a semana que contém o dia 1 entra inteira, porque a semana vai de segunda a domingo). Base vazia: lê tudo.
    var desde = modo === 'mes' && atuais.length ? segundaDaSemana(agoraTexto_('yyyy-MM-01')) : '';
    var lido = interpretarOrigemFrete(origem.valores, desde);
    if (!lido.linhas.length) throw new Error('A planilha de frete foi lida, mas não achei nenhum pedido com manifesto' + (desde ? ' desde ' + isoParaBR(desde) : '') + '. Nada foi gravado.');
    var quando = agoraTexto_(), id = 'SYNC-' + agoraTexto_('yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().slice(0, 4);
    var r = aplicarSincronizacaoFrete(lido.linhas, atuais, { id: id, quando: quando, usuario: usuario }, desde);
    var ativasAntes = atuais.filter(function (a) { return a.situacao !== 'Removido'; }).length;
    if (!forcar && r.resumo.removidas > 50 && r.resumo.removidas > ativasAntes * CONFIG.FRETE.LIMITE_REMOCAO) {
      throw new Error('A leitura faria sumir ' + r.resumo.removidas + ' de ' + ativasAntes + ' linhas de frete. Parece que a aba foi apagada ou filtrada. Nada foi gravado: confira a planilha de frete (ou confirme a sincronização forçada).');
    }
    propriedadeScript_('FRETE_ULTIMA_LEITURA', quando);
    if (r.resumo.mudou) novaVersaoDados_();
    var manifestos = {}, pago = 0;
    lido.linhas.forEach(function (l) { manifestos[l.manifesto] = true; if (typeof l.valorPago === 'number') pago += l.valorPago; });
    var resultado = {
      id: id, quando: quando, gravou: !!r.resumo.mudou, lidas: lido.linhas.length, novos: r.resumo.novos, alteradas: r.resumo.alteradas,
      removidas: r.resumo.removidas, voltaram: r.resumo.voltaram, iguais: r.resumo.iguais, ignoradas: lido.ignoradas, reservadas: lido.reservadas,
      manifestos: Object.keys(manifestos).length, valorPago: arredondar2(pago), avisos: lido.avisos, baseInicial: r.resumo.baseInicial,
      desde: desde, foraDaJanela: lido.foraDaJanela
    };
    if (!r.resumo.mudou) return resultado;
    repoGravarFretes_(r.finais, r.hist, {
      id: id, quando: quando, usuario: usuario, origem: origem.aba, planilhaId: origem.planilhaId, gid: origem.gid, lidas: resultado.lidas,
      novos: r.resumo.novos, alteradas: r.resumo.alteradas, removidas: r.resumo.removidas, iguais: r.resumo.iguais, ignoradas: lido.ignoradas,
      manifestos: resultado.manifestos, valorPago: resultado.valorPago, avisos: lido.avisos.join(' | ').slice(0, 1000)
    });
    registrarLog_('FRETE SINCRONIZADO', usuario, JSON.stringify({ id: id, novos: r.resumo.novos, alteradas: r.resumo.alteradas, removidas: r.resumo.removidas }));
    return resultado;
  } finally {
    trava.releaseLock();
  }
}

/** Botão "Sincronizar" (barra do app e tela de frete): lê só o mês atual, que é onde as conferências acontecem. */
function sincronizarFrete(forcar) {
  return api_('sincronizarFrete', function () { return sincronizarFrete_(usuario_() || 'tela', forcar === true, 'mes'); });
}

/** Chamada pelo gatilho de tempo (veja instalarSincronizacaoFrete). */
function sincronizarFreteAgendado() {
  return api_('sincronizarFreteAgendado', function () { return sincronizarFrete_('gatilho (automático)', false, 'tudo'); });
}

/** Rode uma vez no editor: cria o gatilho que lê a planilha de frete a cada hora. */
function instalarSincronizacaoFrete() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'sincronizarFreteAgendado') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sincronizarFreteAgendado').timeBased().everyHours(1).create();
  var msg = 'Gatilho criado: a planilha de frete será lida a cada hora (função sincronizarFreteAgendado).';
  console.log(msg);
  return msg;
}

function origemFrete_(sincs) {
  var ult = sincs[sincs.length - 1];
  if (!ult || !ult.planilhaId) return null;
  return { url: 'https://docs.google.com/spreadsheets/d/' + ult.planilhaId + '/edit#gid=' + ult.gid, aba: ult.origem };
}

/** Auditoria do período: manifestos do Santri × planilha de frete, com acréscimos e alertas. */
function consultarFrete(de, ate) {
  return api_('consultarFrete', function () {
    if (!isoValida(de) || !isoValida(ate) || ate < de) throw new Error('Período inválido.');
    if (diasEntre(de, ate) > CONFIG.LIMITES.diasPorConsulta) throw new Error('Período grande demais: consulte até ' + CONFIG.LIMITES.diasPorConsulta + ' dias por vez.');
    if (!repoPronto_()) throw new Error('As abas do sistema ainda não existem. Rode a função "setup" no editor do Apps Script.');
    if (!repoFretePronto_()) return { pronto: false };
    return auditoriaFreteCache_(de, ate);
  });
}

/** Auditoria do período, guardada em cache (a tela de frete e a página do terceiro usam a mesma resposta). */
function auditoriaFreteCache_(de, ate) {
  return comCache_('man_' + de + '_' + ate, function () {
    var leves = repoLerFretesLeves_(), sincs = repoLerSincronizacoes_();
    var mLeves = repoLerManifestosLeves_(), manifestos = repoLerManifestosDe_(mLeves, segundaDaSemana(de), ate, []);
    var fretes = repoLerFretesDe_(leves, de, ate, manifestos.map(function (m) { return m.manifesto; }));
    var res = auditarFretePeriodo(manifestos, fretes, repoLerTerceiros_(), repoLerImportacoes_(), de, ate, leves, numerosDe_(mLeves));
    var ult = sincs[sincs.length - 1] || null;
    res.pronto = true;
    res.configurado = !!idPlanilhaFrete_();
    res.base = { pedidos: leves.filter(function (f) { return f.situacao !== 'Removido'; }).length, removidos: leves.filter(function (f) { return f.situacao === 'Removido'; }).length };
    res.ultimaLeitura = propriedadeScript_('FRETE_ULTIMA_LEITURA');
    res.ultimaMudanca = ult ? { quando: ult.quando, usuario: ult.usuario, novos: ult.novos, alteradas: ult.alteradas, removidas: ult.removidas } : null;
    res.origem = origemFrete_(sincs);
    res.tolerancia = CONFIG.FRETE.TOLERANCIA_ARREDONDAMENTO;
    return res;
  });
}

/** NFs do terceiro que tocam a semana, cada uma com a sua conferência. `todas` = notas já lidas da aba (vazio se a aba não existe). */
function notasDoTerceiro_(apelido, seg, fim, manifestos, terceiros, todas, importacoes) {
  var alvo = normalizar(apelido), lista = [];
  todas.forEach(function (n) {
    if (normalizar(n.terceiro) !== alvo || n.inicio > fim || n.fim < seg) return;
    lista.push(Object.assign({}, n, { conferencia: conferirNota(n, manifestos, terceiros, importacoes) }));
  });
  return lista;
}

/**
 * Avisos de cada terceiro da semana, para a lista da tela inicial (a bolinha de notificação).
 * Usa a mesma conta da página do terceiro: o número é o de pontos com problema ou para revisar (o que é só informação não conta).
 * @return {Object} chave do terceiro → { erros, avisos, nivel, titulos: [pontos de erro e aviso, do mais grave ao menos] }
 */
function alertasSemana(inicio, fimPedido) {
  return api_('alertasSemana', function () {
    if (!isoValida(inicio)) throw new Error('Semana inválida.');
    if (!repoPronto_()) return { semana: '', alertas: {} };
    var pers = periodoPersonalizado_(inicio, fimPedido);
    if (pers) validarRecorte_(inicio, fimPedido);
    var seg = pers ? inicio : segundaDaSemana(inicio), fim = pers ? fimPedido : somarDias(seg, 6), desde = somarDias(segundaDaSemana(seg), -7 * SEMANAS_HISTORICO_TERCEIRO);
    return comCache_('alt_' + seg + '_' + fim, function () {
      var manifestos = repoLerManifestos_(), terceiros = repoLerTerceiros_(), importacoes = repoLerImportacoes_();
      var semanas = semanasDoRecorte_(manifestos, terceiros, desde, seg, fim, pers);
      var atual = semanas[semanas.length - 1], alertas = {};
      if (!atual) return { semana: seg, alertas: alertas };
      var auditoria = repoFretePronto_() ? auditoriaFreteCache_(seg, fim) : null;
      var todas = repoNotasPronto_() ? repoLerNotas_() : [];
      atual.linhas.forEach(function (g) {
        if (!g.qtd) return;
        var r = montarAuditoriaTerceiro(semanas, g.chave, auditoria, notasDoTerceiro_(g.apelido, seg, fim, manifestos, terceiros, todas, importacoes), { personalizado: pers });
        if (!r) return;
        var graves = r.pontos.filter(function (p) { return p.nivel === 'erro'; }), medios = r.pontos.filter(function (p) { return p.nivel === 'aviso'; });
        if (!graves.length && !medios.length) return;
        alertas[g.chave] = { erros: graves.length, avisos: medios.length, nivel: graves.length ? 'erro' : 'aviso', titulos: graves.concat(medios).map(function (p) { return p.titulo; }) };
      });
      return { semana: seg, alertas: alertas };
    });
  });
}

/**
 * Página do terceiro: tudo o que importa para auditar um terceiro numa semana (Santri, frete pago, NFs, histórico e pontos de atenção).
 * @param {string} chave   chave do grupo (a mesma que a lista da Home usa)
 * @param {string} inicio  qualquer dia da semana (yyyy-MM-dd)
 */
function auditoriaTerceiro(chave, inicio, fimPedido) {
  return api_('auditoriaTerceiro', function () {
    if (!chave || typeof chave !== 'string' || chave.length > 80) throw new Error('Terceiro inválido.');
    if (!isoValida(inicio)) throw new Error('Semana inválida.');
    if (!repoPronto_()) throw new Error('As abas do sistema ainda não existem. Rode a função "setup" no editor do Apps Script.');
    var pers = periodoPersonalizado_(inicio, fimPedido);
    if (pers) validarRecorte_(inicio, fimPedido);
    var seg = pers ? inicio : segundaDaSemana(inicio), fim = pers ? fimPedido : somarDias(seg, 6), desde = somarDias(segundaDaSemana(seg), -7 * (SEMANAS_CALENDARIO_TERCEIRO - 1));
    return comCache_('ter_' + chave + '_' + seg + '_' + fim, function () {
      var manifestos = repoLerManifestos_(), terceiros = repoLerTerceiros_();
      var semanas = semanasDoRecorte_(manifestos, terceiros, desde, seg, fim, pers);
      var auditoria = repoFretePronto_() ? auditoriaFreteCache_(seg, fim) : null;

      var grupo = semanas[semanas.length - 1].linhas.filter(function (g) { return g.chave === chave; })[0];
      var notas = grupo ? notasDoTerceiro_(grupo.apelido, seg, fim, manifestos, terceiros, repoNotasPronto_() ? repoLerNotas_() : [], repoLerImportacoes_()) : [];
      var r = montarAuditoriaTerceiro(semanas, chave, auditoria, notas, { personalizado: pers });
      if (!r) throw new Error('Este terceiro não tem manifestos ' + (pers ? 'no período de ' + isoParaBR(seg) + ' a ' + isoParaBR(fim) : 'na semana de ' + isoParaBR(seg)) + '.');
      var pag = estadoPagamentos(repoLerPagamentos_());   // quais já foram pagos e em qual NF (entra na chave do cache: toda gravação muda a versão dos dados)
      r.manifestos.forEach(function (m) { var p = pag.porManifesto[m.manifesto]; m.pago = !!(p && p.pago); m.notaPaga = p && p.pago ? p.numeroNf : ''; });
      r.freteConfigurado = !!auditoria;
      r.lidoEm = agoraTexto_('dd/MM/yyyy HH:mm');
      return r;
    });
  });
}

/**
 * Planilha de pedidos do período: cada pedido da planilha de frete avaliado contra a tarifa (tonelada R$ 110; entrega a partir de R$ 95,
 * e o que passa da base precisa de motivo). O navegador filtra e ordena.
 */
function consultarPedidosFrete(de, ate) {
  return api_('consultarPedidosFrete', function () {
    if (!isoValida(de) || !isoValida(ate) || ate < de) throw new Error('Período inválido.');
    if (diasEntre(de, ate) > CONFIG.LIMITES.diasPorConsulta) throw new Error('Período grande demais: consulte até ' + CONFIG.LIMITES.diasPorConsulta + ' dias por vez.');
    exigirFrete_();
    return comCache_('ped_' + de + '_' + ate, function () {
      var leves = repoLerFretesLeves_(), mLeves = repoLerManifestosLeves_(), manifestos = repoLerManifestosDe_(mLeves, segundaDaSemana(de), ate, []);
      var fretes = repoLerFretesDe_(leves, de, ate, manifestos.map(function (m) { return m.manifesto; }));
      var aud = auditarFretePeriodo(manifestos, fretes, repoLerTerceiros_(), repoLerImportacoes_(), de, ate, leves, numerosDe_(mLeves));
      var mapa = {};
      aud.itens.forEach(function (i) { mapa[i.manifesto] = { terceiro: i.terceiro, rotulo: i.rotulo, nivel: i.nivel }; });
      return { pronto: true, linhas: listarPedidosFrete(fretes, mapa, de, ate), tarifa: tarifaVigente(ate), tarifas: CONFIG.FRETE.TARIFAS, semData: fretes.filter(function (l) { return l.situacao !== 'Removido' && !l.data; }).length };
    });
  });
}

/**
 * Dossiê de um manifesto para justificar o frete: dados do Santri, cada pedido com o cálculo da tabela, o valor pago,
 * os acréscimos e seus motivos, a trilha de alterações na planilha de frete e as NFs que cobrem a semana.
 */
function dossieFrete(manifesto) {
  return api_('dossieFrete', function () {
    exigirFrete_();
    var num = Math.round(Number(manifesto));
    if (!num) throw new Error('Informe o número do manifesto.');
    return comCache_('dos_' + num, function () {
      var leves = repoLerFretesLeves_(), terceiros = repoLerTerceiros_(), importacoes = repoLerImportacoes_(), sincs = repoLerSincronizacoes_();
      var compartilham = pedidosEmVariosManifestos(leves), envolvidos = [num];
      leves.forEach(function (x) { if (x.manifesto === num && compartilham[x.pedido]) compartilham[x.pedido].forEach(function (n) { if (envolvidos.indexOf(n) < 0) envolvidos.push(n); }); });
      var todos = repoLerFretesDe_(leves, '', '', envolvidos);
      var doSantri = repoLerManifestosDe_(repoLerManifestosLeves_(), '', '', [num]);
      var m = doSantri.filter(function (x) { return !ehCancelado(x.status); })[0] || doSantri[0] || null;
      var linhas = todos.filter(function (l) { return l.manifesto === num && l.situacao !== 'Removido'; });
      var removidas = todos.filter(function (l) { return l.manifesto === num && l.situacao === 'Removido'; });
      if (!m && !linhas.length && !removidas.length) throw new Error('Manifesto ' + num + ' não existe no Santri importado nem na planilha de frete.');

      var idx = indexarTerceiros(terceiros), t = m ? vincularTerceiro(m, idx).terceiro : null;
      var emVarios = compartilham, outros = {};
      linhas.forEach(function (l) { if (emVarios[l.pedido]) outros[l.pedido] = emVarios[l.pedido].filter(function (x) { return x !== num; }); });
      var dia = m ? dataHoraBR(m.cadastro) : null, dataRef = dia && !dia.invalida ? dia.iso : (linhas[0] ? linhas[0].data : '');
      var cob = intervalosCobertos_(importacoes, null).some(function (r) { return dataRef >= r.de && dataRef <= r.ate; });
      var auditoria = auditarManifestoFrete(m, linhas, { pedidoEmOutros: outros, terceiro: t, baseCobre: cob });
      auditoria.pedidos.forEach(function (p, i) { var av = avaliarPedidoFrete(linhas[i]); p.situacao = av.situacao; p.rotuloSituacao = av.rotulo; p.nivelSituacao = av.nivel; p.textoSituacao = av.texto; });

      var pedidosOutros = {};
      Object.keys(outros).forEach(function (p) {
        pedidosOutros[p] = outros[p].map(function (n) {
          var ls = todos.filter(function (l) { return l.manifesto === n && l.pedido === p && l.situacao !== 'Removido'; });
          return { manifesto: n, data: ls[0] ? ls[0].data : '', valor: ls[0] ? ls[0].valor : null };
        });
      });

      var notas = [];
      if (t) {
        var alvo = normalizar(t.apelido), semana = m && m.semana ? m.semana : dataRef ? segundaDaSemana(dataRef) : '';
        repoNotasPronto_() && repoLerNotas_().forEach(function (n) {
          if (normalizar(n.terceiro) === alvo && semana && n.inicio <= semana && n.fim >= semana) notas.push({ numero: n.numero, emissao: n.emissao, valor: n.valor, inicio: n.inicio, fim: n.fim, arquivo: n.arquivo });
        });
      }
      return {
        manifesto: num, auditoria: auditoria, terceiro: t ? t.apelido : '',
        santri: m ? {
          empresa: m.empresa, status: m.status, cadastro: m.cadastro, baixa: m.baixa, motorista: m.motorista, veiculo: m.veiculo, valor: m[CONFIG.CAMPO_VALOR],
          campoValor: tituloCampo(CONFIG.CAMPO_VALOR), entregas: m.qtdEntregas, enderecos: m.qtdEnderecos, importacao: m.importacao, arquivo: m.arquivo, linhaArquivo: m.linhaArquivo,
          pesoProdutos: m.pesoProdutos, capacidade: m.capacidade, lotacao: m.lotacao, valorProdutos: m.valorProdutos, kmRodados: m.kmRodados
        } : null,
        removidas: removidas.map(function (l) { return { pedido: l.pedido, valor: l.valor, valorPago: l.valorPago, linhaOrigem: l.linhaOrigem, removidoEm: l.alteradoEm }; }),
        pedidosEmOutros: pedidosOutros, notas: notas, origem: origemFrete_(sincs)
      };
    });
  });
}

/** Histórico de alterações de um manifesto na planilha de frete. Carregado só quando a pessoa pede (a aba cresce a cada sincronização). */
function historicoFrete(manifesto) {
  return api_('historicoFrete', function () {
    exigirFrete_();
    var num = Math.round(Number(manifesto));
    if (!num) throw new Error('Informe o número do manifesto.');
    return comCache_('his_' + num, function () {
      var lista = repoLerFreteHist_().filter(function (h) { return h.manifesto === num; })
        .sort(function (a, b) { return chaveDataHora_(b.quando) < chaveDataHora_(a.quando) ? -1 : 1; }).slice(0, 100);
      return { manifesto: num, historico: lista };
    });
  });
}

// ── análise de motoboy ──────────────────────────────────────────────────────

function exigirMotoboy_() {
  exigirFrete_();
  if (!repoMotoboyPronto_()) throw new Error('A aba ' + CONFIG.ABA_MOTOBOY + ' ainda não existe. Rode a função "setup" no editor do Apps Script.');
}

/**
 * Guarda na APP_MOTOBOY as entregas dos motoboys (CONFIG.MOTOBOY.CODIGOS) do relatório "Relação manifestos" exportado com entregas.
 * O manifesto que já estava guardado é substituído pelo do arquivo; os demais ficam. Não mexe em mais nada.
 * @param {{nome: string, base64: string}} arquivo
 */
function importarMotoboy(arquivo) {
  return api_('importarMotoboy', function () {
    exigirMotoboy_();
    var lido = linhasDoArquivo_(arquivo);
    if (ehRelatorioVendasLucro(lido.linhas)) {
      var guardados = {};
      repoLerMotoboy_().forEach(function (l) { if (l.pedido) guardados[l.pedido] = true; });
      var semEntregas = !Object.keys(guardados).length;
      if (repoFreteVendasPronto_()) repoLerFreteVendas_().forEach(function (l) { guardados[l.chave] = true; });
      var vendas = freteCobradoDasVendas(interpretarVendasLucro(lido.linhas), guardados);
      if (semEntregas) vendas.avisos.push('Ainda não há entregas guardadas: importe a "Relação manifestos" e depois este relatório de novo, para os pedidos sem frete serem reconhecidos.');
      return importarFreteVendas_(vendas, arquivo);
    }
    if (ehRelatorioFreteVendas(lido.linhas)) return importarFreteVendas_(interpretarFretesSobreVendas(lido.linhas), arquivo);
    var rel = interpretarEntregasMotoboy(lido.linhas);
    var nome = String(arquivo.nome || '').slice(0, 150);
    if (!rel.manifestos.length || !rel.entregas.length) return { tipo: 'entregas', gravou: false, avisos: rel.avisos, emitido: rel.emitido, outrosManifestos: rel.outrosManifestos, arquivo: nome };
    var trava = LockService.getScriptLock();
    if (!trava.tryLock(25000)) throw new Error('Outra gravação está em andamento. Aguarde alguns segundos e tente de novo.');
    try {
      var quando = agoraTexto_(), usuario = usuario_() || 'tela';
      var r = mesclarMotoboy(repoLerMotoboy_(), linhasMotoboyDoRelatorio(rel, { quando: quando, usuario: usuario, arquivo: nome }));
      if (r.mudou) {
        repoGravarMotoboy_(r.finais);
        novaVersaoDados_();
        registrarLog_('MOTOBOY IMPORTADO', usuario, JSON.stringify({ arquivo: nome, manifestos: rel.manifestos.length, novos: r.resumo.novos, atualizados: r.resumo.atualizados }));
      }
      var datas = rel.manifestos.map(function (m) { return m.data; }).sort();
      var pedidos = {}; rel.entregas.forEach(function (e) { pedidos[e.manifesto + '|' + e.pedido] = true; });
      return {
        tipo: 'entregas', gravou: r.mudou, arquivo: nome, emitido: rel.emitido, manifestos: rel.manifestos.length, pedidos: Object.keys(pedidos).length, linhas: rel.entregas.length,
        novos: r.resumo.novos, atualizados: r.resumo.atualizados, iguais: r.resumo.iguais, outrosManifestos: rel.outrosManifestos, avisos: rel.avisos,
        periodo: { de: datas[0], ate: datas[datas.length - 1] }
      };
    } finally {
      trava.releaseLock();
    }
  });
}

/**
 * Guarda na APP_FRETE_VENDAS o frete cobrado do cliente por pedido e o período que o arquivo cobre.
 * `rel` vem da "Relação de fretes sobre vendas" ou do "Relação de vendas e devoluções".
 */
function importarFreteVendas_(rel, arquivo) {
  if (!repoFreteVendasPronto_()) throw new Error('A aba ' + CONFIG.ABA_FRETE_VENDAS + ' ainda não existe. Rode a função "setup" no editor do Apps Script.');
  var nome = String(arquivo.nome || '').slice(0, 150);
  if (!rel.pedidos.length) return { tipo: 'vendas', gravou: false, avisos: rel.avisos, arquivo: nome };
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(25000)) throw new Error('Outra gravação está em andamento. Aguarde alguns segundos e tente de novo.');
  try {
    var quando = agoraTexto_(), usuario = usuario_() || 'tela';
    var r = mesclarFreteVendas(repoLerFreteVendas_(), linhasFreteVendas(rel, { quando: quando, usuario: usuario, arquivo: nome }));
    if (r.mudou) repoGravarFreteVendas_(r.finais);
    var cob = [];
    try { cob = JSON.parse(propriedadeScript_('FRETE_VENDAS_COBERTURA') || '[]'); } catch (e) { cob = []; }
    propriedadeScript_('FRETE_VENDAS_COBERTURA', JSON.stringify(somarCoberturaFreteVendas(cob, { de: rel.periodo.de, ate: rel.periodo.ate, omitiu: rel.omitiuSemFrete, todasLojas: rel.todasLojas, arquivo: nome, quando: quando })));
    novaVersaoDados_();
    registrarLog_('FRETE SOBRE VENDAS IMPORTADO', usuario, JSON.stringify({ arquivo: nome, pedidos: rel.pedidos.length, novos: r.resumo.novos, atualizados: r.resumo.atualizados, periodo: rel.periodo }));
    return {
      tipo: 'vendas', gravou: r.mudou, arquivo: nome, emitido: rel.emitido, pedidos: rel.pedidos.length, devolucoes: rel.devolucoes, repetidos: rel.repetidos,
      novos: r.resumo.novos, atualizados: r.resumo.atualizados, iguais: r.resumo.iguais, periodo: rel.periodo, omitiuSemFrete: rel.omitiuSemFrete, avisos: rel.avisos
    };
  } finally {
    trava.releaseLock();
  }
}

/** Dados do que há guardado de frete cobrado do cliente (para o cartão da tela). Aba inexistente = pronta:false. */
function infoFreteVendas_(linhas) {
  if (!linhas) return { pronta: false, pedidos: 0 };
  if (!linhas.length) return { pronta: true, pedidos: 0 };
  var datas = linhas.map(function (l) { return l.data; }).filter(String).sort();
  var imp = linhas.map(function (l) { return l.importadoEm; }).filter(String).sort(function (a, b) { return chaveDataHora_(a) < chaveDataHora_(b) ? -1 : 1; });
  var ult = linhas.filter(function (l) { return l.importadoEm === imp[imp.length - 1]; })[0];
  return { pronta: true, pedidos: linhas.length, de: datas[0], ate: datas[datas.length - 1], ultimaImportacao: ult ? { quando: ult.importadoEm, usuario: ult.usuario, arquivo: ult.arquivo } : null };
}

function freteVendasParaCruzar_() {
  if (!repoFreteVendasPronto_()) return { linhas: null, vendas: null };
  var linhas = repoLerFreteVendas_(), cob = [];
  try { cob = JSON.parse(propriedadeScript_('FRETE_VENDAS_COBERTURA') || '[]'); } catch (e) { cob = []; }
  return { linhas: linhas, vendas: linhas.length ? indexarFreteVendas(linhas, cob) : null };
}

/**
 * Análise dos motoboys a partir da base guardada: cada pedido contra a planilha de frete (atual) e cada manifesto, adicional contra frete.
 * Sem datas, vale o fim da base (até CONFIG.LIMITES.diasMotoboy dias).
 */
function consultarMotoboy(de, ate) {
  return api_('consultarMotoboy', function () {
    exigirMotoboy_();
    var todas = repoLerMotoboy_();
    var fv = freteVendasParaCruzar_(), infoVendas = infoFreteVendas_(fv.linhas);
    if (!todas.length) return { pronto: true, base: null, freteVendas: infoVendas };
    var datas = todas.map(function (l) { return l.data; }).filter(String).sort(), min = datas[0], max = datas[datas.length - 1];
    var importadas = todas.map(function (l) { return l.importadoEm; }).filter(String).sort(function (a, b) { return chaveDataHora_(a) < chaveDataHora_(b) ? -1 : 1; });
    var ultima = todas.filter(function (l) { return l.importadoEm === importadas[importadas.length - 1]; })[0];
    var numeros = {}; todas.forEach(function (l) { numeros[l.manifesto] = true; });
    var base = { de: min, ate: max, manifestos: Object.keys(numeros).length, ultimaImportacao: ultima ? { quando: ultima.importadoEm, usuario: ultima.usuario, arquivo: ultima.arquivo } : null, limiteDias: CONFIG.LIMITES.diasMotoboy };
    if (!isoValida(ate)) ate = max;
    if (!isoValida(de)) de = somarDias(ate, -CONFIG.LIMITES.diasMotoboy) > min ? somarDias(ate, -CONFIG.LIMITES.diasMotoboy) : min;
    if (ate < de) throw new Error('Período inválido: a data final é anterior à inicial.');
    if (diasEntre(de, ate) > CONFIG.LIMITES.diasMotoboy) throw new Error('Período grande demais: escolha até ' + CONFIG.LIMITES.diasMotoboy + ' dias por vez.');
    var rel = relatorioDeLinhasMotoboy(todas.filter(function (l) { return l.data >= de && l.data <= ate; }));
    if (!rel.manifestos.length) return { pronto: true, base: base, vazio: true, periodo: { de: de, ate: ate }, freteVendas: infoVendas };

    // Manifestos que a planilha de frete usa para os pedidos (podem ser outros que não os do Santri).
    var pedidos = {}, manifestos = rel.manifestos.map(function (m) { return m.manifesto; });
    rel.entregas.forEach(function (e) { pedidos[e.pedido] = true; });
    var leves = repoLerFretesLeves_();
    leves.forEach(function (x) { if (pedidos[chavePedido_(x.pedido)] && manifestos.indexOf(x.manifesto) < 0) manifestos.push(x.manifesto); });
    var datasM = rel.manifestos.map(function (m) { return m.data; }).sort();
    var fretes = repoLerFretesDe_(leves, somarDias(datasM[0], -2), somarDias(datasM[datasM.length - 1], 2), manifestos);
    var r = cruzarMotoboyComFrete(rel, fretes, fv.vendas);
    var sincs = repoLerSincronizacoes_(), ult = sincs[sincs.length - 1] || null;
    r.pronto = true; r.vazio = false; r.base = base; r.freteVendas = infoVendas; r.periodo = { de: de, ate: ate }; r.codigos = CONFIG.MOTOBOY.CODIGOS;
    r.ultimaLeitura = propriedadeScript_('FRETE_ULTIMA_LEITURA'); r.baseFrete = leves.filter(function (f) { return f.situacao !== 'Removido'; }).length;
    r.origem = origemFrete_(sincs); r.ultimaMudanca = ult ? ult.quando : '';
    r.tarifa = tarifaVigente(datasM[datasM.length - 1]);
    return r;
  });
}

// ── cobertura de frete ──────────────────────────────────────────────────────

function exigirCobertura_() {
  if (!repoPronto_() || !repoCoberturaPronto_()) throw new Error('As abas ' + CONFIG.ABA_COB_ENTREGAS + ' e ' + CONFIG.ABA_COB_VENDAS + ' ainda não existem. Rode a função "setup" no editor do Apps Script.');
}

/**
 * Guarda um relatório do Santri já lido no navegador (os arquivos são grandes demais para abrir aqui): a "Relação manifestos"
 * com entregas ou o "Relação de vendas e devoluções" exportado com Custo comercial.
 * @param {{nome: string, linhas: Array<Array<string>>}} pacote  só as linhas que o leitor do app usa
 */
function importarCobertura(pacote) {
  return api_('importarCobertura', function () {
    exigirCobertura_();
    var linhas = pacote && pacote.linhas;
    if (!Array.isArray(linhas) || !linhas.length || !linhas.every(Array.isArray)) throw new Error('Escolha o arquivo do relatório.');
    if (linhas.length > CONFIG.LIMITES.linhasCobertura) throw new Error('Arquivo grande demais para um envio. Exporte um período menor.');
    var nome = String(pacote.nome || '').slice(0, 150), usuario = usuario_() || 'tela', meta = { quando: agoraTexto_(), arquivo: nome };
    var vendas = ehRelatorioVendasLucro(linhas), rel, novas, avisos = [], datas;
    if (vendas) {
      var custo = tipoCustoDoRelatorio(linhas);
      if (normalizar(custo) !== 'CUSTO COMERCIAL') throw new Error('Exporte o relatório de vendas com o Tipo de custo "Custo comercial" (' + (custo ? 'este está com "' + custo + '"' : 'não achei o tipo de custo no rodapé: o arquivo pode estar incompleto') + '). Misturar bases de custo mudaria o lucro. Nada foi gravado.');
      rel = interpretarVendasLucro(linhas);
      if (rel.invalidos) avisos.push(rel.invalidos + ' linha(s) sem número, data, valor líquido ou custo válidos ficaram de fora.');
      novas = linhasCoberturaVendas(rel, meta);
      datas = rel.pedidos.map(function (p) { return p.data; });
    } else {
      rel = interpretarEntregasMotoboy(linhas, true);
      avisos = rel.avisos;
      novas = rel.entregas.length ? linhasCoberturaEntregas(rel, meta) : [];
      datas = rel.manifestos.map(function (m) { return m.data; });
    }
    if (!novas.length) return { tipo: vendas ? 'vendas' : 'entregas', gravou: false, avisos: avisos.length ? avisos : ['Não achei nada para guardar neste arquivo.'], arquivo: nome };
    var trava = LockService.getScriptLock();
    if (!trava.tryLock(25000)) throw new Error('Outra gravação está em andamento. Aguarde alguns segundos e tente de novo.');
    try {
      var r = vendas
        ? mesclarCobertura(repoLerCobVendas_(), novas, CAMPOS_COB_VENDA, 'chave')
        : mesclarCobertura(repoLerCobEntregas_(), novas, CAMPOS_COB_ENTREGA, 'manifesto');
      if (r.mudou) {
        if (vendas) repoGravarCobVendas_(r.finais); else repoGravarCobEntregas_(r.finais);
        registrarLog_('COBERTURA IMPORTADA', usuario, JSON.stringify({ arquivo: nome, tipo: vendas ? 'vendas' : 'entregas', resumo: r.resumo }));
      }
      datas.sort();
      return {
        tipo: vendas ? 'vendas' : 'entregas', gravou: r.mudou, arquivo: nome, avisos: avisos, periodo: { de: datas[0], ate: datas[datas.length - 1] },
        quantidade: vendas ? rel.pedidos.length : rel.manifestos.length, devolucoes: vendas ? rel.devolucoes.length : 0,
        novos: r.resumo.novos, atualizados: r.resumo.atualizados, iguais: r.resumo.iguais
      };
    } finally {
      trava.releaseLock();
    }
  });
}

/** Cobertura de frete do período. Sem datas, vale o fim da base (até CONFIG.LIMITES.diasCobertura dias). */
function consultarCobertura(de, ate) {
  return api_('consultarCobertura', function () {
    exigirCobertura_();
    var entregas = repoLerCobEntregas_(), vendas = repoLerCobVendas_();
    var dv = vendas.filter(function (v) { return v.tipo === 'PED'; }).map(function (v) { return v.data; }).sort();
    var infoVendas = dv.length ? { de: dv[0], ate: dv[dv.length - 1], pedidos: dv.length } : null;
    if (!entregas.length) return { base: null, vendas: infoVendas };
    var datas = entregas.map(function (l) { return l.data; }).filter(String).sort(), min = datas[0], max = datas[datas.length - 1];
    var base = { de: min, ate: max };
    if (!isoValida(ate)) ate = max;
    if (!isoValida(de)) de = somarDias(ate, -CONFIG.LIMITES.diasCobertura) > min ? somarDias(ate, -CONFIG.LIMITES.diasCobertura) : min;
    if (ate < de) throw new Error('Período inválido: a data final é anterior à inicial.');
    if (diasEntre(de, ate) > CONFIG.LIMITES.diasCobertura) throw new Error('Período grande demais: escolha até ' + CONFIG.LIMITES.diasCobertura + ' dias por vez.');
    var r = montarCobertura(entregas, vendas, repoLerTerceiros_(), de, ate);
    r.base = base; r.periodo = { de: de, ate: ate }; r.rotulos = ROTULO_COBERTURA;
    return r;
  });
}

/** Últimas importações, da mais recente para a mais antiga. */
function listarImportacoes() {
  return api_('listarImportacoes', function () {
    return repoLerImportacoes_().slice(-60).reverse().map(function (i) {
      return {
        id: i.id, quando: i.quando, usuario: i.usuario, arquivo: i.arquivo, emitido: i.emitido, filtros: i.filtros,
        lidas: i.lidas, novos: i.novos, atualizados: i.atualizados, iguais: i.iguais, erros: i.erros, valor: i.valor
      };
    });
  });
}
