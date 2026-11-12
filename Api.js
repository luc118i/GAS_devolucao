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
      usuario: usuario_(), versao: CONFIG.VERSAO, hoje: agoraTexto_('yyyy-MM-dd'), pronto: pronto,
      campoValor: tituloCampo(CONFIG.CAMPO_VALOR)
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
  var conferencia = r.n.inicio && r.n.valor ? conferirNota(r.n, repoLerManifestos_(), terceiros, repoLerImportacoes_()) : null;
  return { n: r.n, erros: r.erros, avisos: r.avisos, conferencia: conferencia };
}

/** Terceiros ativos (para o formulário) e as notas já registradas, cada uma com a sua conferência. */
function listarNotas() {
  return api_('listarNotas', function () {
    if (!repoPronto_()) throw new Error('As abas do sistema ainda não existem. Rode a função "setup" no editor do Apps Script.');
    if (!repoNotasPronto_()) return { pronto: false, notas: [], terceiros: [] };
    var terceiros = repoLerTerceiros_(), manifestos = repoLerManifestos_(), importacoes = repoLerImportacoes_();
    var notas = repoLerNotas_().sort(function (a, b) { return chaveDataHora_(b.emissao) < chaveDataHora_(a.emissao) ? -1 : 1; }).slice(0, 200).map(function (n) {
      return Object.assign({}, n, { conferencia: conferirNota(n, manifestos, terceiros, importacoes) });
    });
    return {
      pronto: true, notas: notas, hoje: agoraTexto_('yyyy-MM-dd'),
      terceiros: terceiros.filter(function (t) { return t.ativo !== false && t.apelido; }).map(function (t) { return { apelido: t.apelido, placas: t.placas }; }),
      campoValor: tituloCampo(CONFIG.CAMPO_VALOR)
    };
  });
}

/** Confere uma nota digitada antes de registrar. Não grava. */
function previaNota(bruta) {
  return api_('previaNota', function () { exigirNotas_(); return prepararNota_(bruta); });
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
      var usuario = usuario_();
      var nota = Object.assign({}, p.n, { registradoEm: agoraTexto_(), usuario: usuario });
      repoGravarNota_(nota);
      registrarLog_('NOTA REGISTRADA', usuario, JSON.stringify({ chave: nota.chave, valor: nota.valor, periodo: nota.inicio + ' a ' + nota.fim, status: p.conferencia && p.conferencia.status }));
      return { n: nota, avisos: p.avisos, conferencia: p.conferencia };
    } finally {
      trava.releaseLock();
    }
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
