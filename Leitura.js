/**
 * Leitura do relatório "Relação manifestos" do Santri (.ods ou .xlsx). Funções puras:
 * recebem o XML já extraído do arquivo e devolvem linhas e manifestos, sem tocar na planilha.
 *
 * Cada linha é uma lista de textos com a propriedade `linha` = número da linha no arquivo,
 * guardado em cada manifesto para rastrear de onde veio.
 */

function decodificarXml_(s) {
  return s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, function (m, e) {
    var k = e.toLowerCase();
    if (k === 'lt') return '<';
    if (k === 'gt') return '>';
    if (k === 'amp') return '&';
    if (k === 'quot') return '"';
    if (k === 'apos') return "'";
    return String.fromCodePoint(k.charAt(1) === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10));
  });
}

function atributoXml_(attrs, nome) {
  var m = new RegExp('(?:^|\\s)' + nome + '="([^"]*)"').exec(attrs);
  return m ? decodificarXml_(m[1]) : '';
}

// ── .ods ────────────────────────────────────────────────────────────────────

/** Texto de uma célula: parágrafos separados por quebra de linha, sem as marcações internas. */
function textoCelulaOds_(corpo) {
  var partes = [], re = /<text:p\b[^>]*?(?:\/>|>([\s\S]*?)<\/text:p>)/g, m;
  while ((m = re.exec(corpo))) {
    partes.push(decodificarXml_(String(m[1] || '')
      .replace(/<text:s\b[^>]*?text:c="(\d+)"[^>]*\/>/g, function (x, n) { return new Array(Number(n) + 1).join(' '); })
      .replace(/<text:s\b[^>]*\/>/g, ' ')
      .replace(/<[^>]+>/g, '')));
  }
  return partes.join('\n');
}

/**
 * Linhas não vazias da primeira aba de um content.xml de .ods.
 * Células numéricas usam o valor exato do arquivo (office:value), não o texto formatado.
 */
function lerTabelaOds(xml) {
  var ini = xml.indexOf('<table:table ');
  if (ini < 0) return [];
  var fim = xml.indexOf('</table:table>', ini);
  var tabela = xml.slice(ini, fim < 0 ? xml.length : fim);
  var linhas = [], numero = 0;
  var reLinha = /<table:table-row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:table-row>)/g, l;
  while ((l = reLinha.exec(tabela))) {
    var vezes = Number(atributoXml_(l[1], 'table:number-rows-repeated')) || 1;
    var primeira = numero + 1;
    numero += vezes;
    if (!l[2]) continue;
    var celulas = [];
    var reCel = /<table:(?:covered-)?table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g, c;
    while ((c = reCel.exec(l[2]))) {
      var repete = Number(atributoXml_(c[1], 'table:number-columns-repeated')) || 1;
      var tipo = atributoXml_(c[1], 'office:value-type');
      var valor = /^(float|currency|percentage)$/.test(tipo) ? atributoXml_(c[1], 'office:value') : '';
      if (valor === '') valor = textoCelulaOds_(c[2] || '') || atributoXml_(c[1], 'office:date-value');
      if (repete > 50 && !valor) continue; // preenchimento até o fim da aba
      for (var i = 0; i < repete; i++) celulas.push(valor);
    }
    while (celulas.length && String(celulas[celulas.length - 1]).trim() === '') celulas.pop();
    if (!celulas.length) continue;
    for (var j = 0; j < (vezes > 50 ? 1 : vezes); j++) {
      var copia = celulas.slice();
      copia.linha = primeira + j;
      linhas.push(copia);
    }
  }
  return linhas;
}

// ── .xlsx ───────────────────────────────────────────────────────────────────

/** Textos compartilhados (xl/sharedStrings.xml), na ordem do índice. */
function lerTextosXlsx(xml) {
  var lista = [], re = /<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g, m;
  while ((m = re.exec(xml || ''))) lista.push(textoXlsx_(m[1] || ''));
  return lista;
}

function textoXlsx_(corpo) {
  var s = '', re = /<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g, m;
  var semFonetica = corpo.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  while ((m = re.exec(semFonetica))) s += decodificarXml_(m[1] || '');
  return s;
}

function colunaXlsx_(ref) {
  var letras = /^[A-Z]+/.exec(String(ref).toUpperCase());
  if (!letras) return -1;
  var n = 0;
  for (var i = 0; i < letras[0].length; i++) n = n * 26 + (letras[0].charCodeAt(i) - 64);
  return n - 1;
}

/** Linhas não vazias de uma aba de .xlsx (xl/worksheets/sheetN.xml). */
function lerTabelaXlsx(xmlAba, textos) {
  var linhas = [], seq = 0;
  var reLinha = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, l;
  while ((l = reLinha.exec(xmlAba))) {
    seq = Number(atributoXml_(l[1], 'r')) || seq + 1;
    if (!l[2]) continue;
    var celulas = [], prox = 0;
    var reCel = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, c;
    while ((c = reCel.exec(l[2]))) {
      var ref = atributoXml_(c[1], 'r');
      var col = ref ? colunaXlsx_(ref) : prox;
      if (col < 0) col = prox;
      prox = col + 1;
      var tipo = atributoXml_(c[1], 't'), corpo = c[2] || '';
      var v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(corpo);
      var valor = '';
      if (tipo === 's') valor = v ? String(textos[Number(v[1])] == null ? '' : textos[Number(v[1])]) : '';
      else if (tipo === 'inlineStr') valor = textoXlsx_(corpo);
      else if (v) valor = decodificarXml_(v[1]);
      if (col > 2000) continue;
      while (celulas.length < col) celulas.push('');
      celulas[col] = valor;
    }
    while (celulas.length && String(celulas[celulas.length - 1]).trim() === '') celulas.pop();
    if (!celulas.length) continue;
    celulas.linha = seq;
    linhas.push(celulas);
  }
  return linhas;
}

// ── relatório ───────────────────────────────────────────────────────────────

/** "11.177 - CARLOS JOSE GOMES MELO" → { codigo: '11177', nome: 'CARLOS JOSE GOMES MELO' }. */
function separarCodigoNome(v) {
  var s = String(v == null ? '' : v).replace(/ /g, ' ').trim();
  var m = /^([\d.]+)\s*-\s*(.*)$/.exec(s);
  if (!m) return { codigo: '', nome: s };
  return { codigo: somenteDigitos(m[1]), nome: m[2].trim() };
}

/**
 * Estrutura o relatório. As colunas saem dos títulos: se o layout mudar, a mensagem diz o que
 * faltou em vez de ler a coluna errada.
 * @return {{manifestos: Object[], ignoradas: Object[], emitido: string, titulo: string, filtros: string[],
 *           periodo: {de: string, ate: string}|null, totais: {quantidade: number|null, valores: number[]}|null,
 *           colunasAusentes: string[]}}
 */
function interpretarRelatorioManifestos(linhas) {
  var obrig = {}, todas = {};
  CAMPOS.forEach(function (c) { todas[c.id] = c.titulo; if (c.obrigatorio) obrig[c.id] = c.titulo; });

  var iCab = -1;
  for (var i = 0; i < Math.min(linhas.length, 40); i++) {
    var chaves = linhas[i].map(chaveCabecalho);
    if (chaves.indexOf('MANIFESTO') >= 0 && chaves.indexOf('DATADECADASTRO') >= 0) { iCab = i; break; }
  }
  var topo = linhas.slice(0, iCab < 0 ? 8 : iCab).map(function (r) { return r.join(' '); }).join(' ');
  if (iCab < 0) {
    if (/BLOQUEIOS DE ESTOQUE/.test(normalizar(topo))) throw new Error('Este arquivo é a Relação de bloqueios de estoque. Envie a "Relação manifestos" do Santri.');
    throw new Error('Este arquivo não é a "Relação manifestos" do Santri: não achei as colunas Manifesto e Data de cadastro.');
  }
  var mapaObrig = mapearCabecalhos(linhas[iCab], obrig);
  if (mapaObrig.faltando.length) throw new Error('O layout do relatório mudou: não achei a coluna ' + mapaObrig.faltando.join(', ') + '. Nada foi lido.');
  var m = mapearCabecalhos(linhas[iCab], todas);
  var mapa = m.mapa;

  var emitido = (/Emitido em\s+(\d{2}\/\d{2}\/\d{4}(?: \d{2}:\d{2}(?::\d{2})?)?)/.exec(topo) || [])[1] || '';
  var titulo = '';
  linhas.slice(0, iCab).forEach(function (r) { if (!titulo && /MANIFESTO/.test(normalizar(r[0]))) titulo = String(r[0]).trim(); });

  var manifestos = [], ignoradas = [], totais = null, filtros = [], secao = null;
  var fase = 'dados';
  for (var j = iCab + 1; j < linhas.length; j++) {
    var r = linhas[j];
    var primeira = String(r[0] == null ? '' : r[0]);
    var pn = normalizar(primeira);

    if (fase === 'dados') {
      if (pn === 'TOTAL GERAL') { fase = 'totais'; continue; }
      if (/^F ?I ?L ?T ?R ?O ?S ?S ?E ?L ?E ?C ?I ?O ?N ?A ?D ?O ?S$/.test(pn)) { fase = 'filtros'; continue; }
      var bruto = {};
      CAMPOS.forEach(function (c) { bruto[c.id] = mapa[c.id] ? String(r[mapa[c.id] - 1] == null ? '' : r[mapa[c.id] - 1]).replace(/ /g, ' ').trim() : ''; });
      var numero = numeroBR(bruto.manifesto);
      if (numero === null || numero <= 0 || Math.floor(numero) !== numero) {
        ignoradas.push({ linha: r.linha, texto: r.filter(function (v) { return String(v).trim(); }).slice(0, 4).join(' · ').slice(0, 140) });
        continue;
      }
      manifestos.push({ linha: r.linha, bruto: bruto });
      continue;
    }
    if (pn.replace(/ /g, '') === 'FILTROSSELECIONADOS') { fase = 'filtros'; continue; }
    if (fase === 'totais') {
      if (/^QUANTIDADE DE MANIFESTOS/.test(pn)) continue;
      if (!totais && numeroBR(primeira.trim()) !== null) {
        totais = { quantidade: numeroBR(primeira.trim()), valores: [] };
        r.slice(1).forEach(function (v) { var n = numeroBR(String(v).trim()); if (n !== null) totais.valores.push(n); });
      }
      continue;
    }
    // Rodapé: um título por filtro e os valores recuados.
    if (primeira.trim() && r.filter(function (v) { return String(v).trim(); }).length === 1) {
      if (/^\s/.test(primeira) && secao) secao.valores.push(primeira.trim());
      else { secao = { nome: primeira.trim().replace(/:$/, ''), valores: [] }; filtros.push(secao); }
    }
  }

  var periodo = null;
  filtros.forEach(function (f) {
    var p = /Data de cadastro de\s+(\d{2}\/\d{2}\/\d{4})\s+at[ée]\s+(\d{2}\/\d{2}\/\d{4})/i.exec(f.nome);
    if (p) periodo = { de: dataHoraBR(p[1]).iso, ate: dataHoraBR(p[2]).iso };
  });

  return {
    manifestos: manifestos, ignoradas: ignoradas, emitido: emitido, titulo: titulo,
    filtros: filtros.map(function (f) { return f.valores.length ? f.nome + ': ' + f.valores.join(', ') : f.nome; }),
    periodo: periodo, totais: totais, colunasAusentes: m.faltando
  };
}
