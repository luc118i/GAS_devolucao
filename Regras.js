/**
 * Regras da importação (puras): normalização e validação de cada manifesto, duplicidade,
 * vínculo com o cadastro de terceiros, comparação com o que já está gravado e totais por semana.
 * Nada aqui lê ou grava a planilha.
 */

function ehCancelado(status) { return normalizar(status) === normalizar(CONFIG.STATUS_CANCELADO); }
function ehBaixado(status) { return normalizar(status) === normalizar(CONFIG.STATUS_BAIXADO); }

function tituloCampo(id) {
  var c = CAMPOS.filter(function (x) { return x.id === id; })[0];
  return c ? c.titulo : id;
}

/**
 * Converte a linha lida do arquivo no registro do sistema e aponta o que impede ou merece atenção.
 * Erro = a linha não é importada. Aviso = importa, mas fica sinalizada na prévia.
 * @param {{linha: number, bruto: Object}} item
 * @return {{m: Object, erros: string[], avisos: string[]}}
 */
function normalizarManifesto(item) {
  var b = item.bruto, m = { linhaArquivo: item.linha }, erros = [], avisos = [];
  var isoCadastro = '';

  CAMPOS.forEach(function (c) {
    var v = b[c.id] == null ? '' : String(b[c.id]).trim();
    if (c.tipo === 'texto') { m[c.id] = textoSeguro(v, CONFIG.LIMITES.tamanhoTexto); return; }
    if (c.tipo === 'datahora') {
      var d = dataHoraBR(v);
      if (d && d.invalida) {
        (c.id === 'cadastro' ? erros : avisos).push(c.titulo + ' com data inválida: "' + v.slice(0, 30) + '"');
        m[c.id] = '';
      } else {
        m[c.id] = d ? d.texto : '';
        if (c.id === 'cadastro' && d) isoCadastro = d.iso;
      }
      return;
    }
    if (v === '') { m[c.id] = null; return; }
    var n = numeroBR(v);
    if (n === null) {
      (c.id === CONFIG.CAMPO_VALOR ? erros : avisos).push(c.titulo + ' não é um número: "' + v.slice(0, 30) + '"');
      m[c.id] = null;
      return;
    }
    m[c.id] = c.tipo === 'inteiro' ? Math.round(n) : n;
  });

  var emp = separarCodigoNome(m.empresa), mot = separarCodigoNome(m.motorista);
  m.chave = (emp.codigo || normalizar(m.empresa).replace(/ /g, '_')) + '-' + m.manifesto;
  m.codMotorista = mot.codigo;
  m.nomeMotorista = mot.nome;
  m.veiculo = m.veiculo.toUpperCase();
  m.semana = isoCadastro ? segundaDaSemana(isoCadastro) : '';
  m.semanaFim = m.semana ? somarDias(m.semana, 6) : '';

  if (!m.cadastro && !erros.length) erros.push('Sem Data de cadastro: não dá para saber a semana do manifesto');
  if (!m.empresa) avisos.push('Sem Empresa');
  if (!m.status) avisos.push('Sem Status');
  if (!m.motorista) avisos.push('Sem Motorista');
  if (!m.veiculo) avisos.push('Sem Veículo (placa)');

  var valor = m[CONFIG.CAMPO_VALOR];
  if (ehCancelado(m.status)) avisos.push('Manifesto cancelado: não entra no total da semana');
  else if (!ehBaixado(m.status) && m.status) avisos.push('Ainda não baixado (' + m.status + '): o valor pode mudar. Importe de novo depois da baixa');
  else if (ehBaixado(m.status) && (valor === null || valor === 0)) avisos.push('Baixado sem ' + tituloCampo(CONFIG.CAMPO_VALOR));
  if (valor !== null && valor < 0) avisos.push(tituloCampo(CONFIG.CAMPO_VALOR) + ' negativo');

  return { m: m, erros: erros, avisos: avisos };
}

function textoDeValor_(v) {
  if (v === null || v === undefined || v === '') return '(vazio)';
  return typeof v === 'number' ? String(v).replace('.', ',') : String(v);
}

/** Campos do Santri que mudaram entre o registro gravado e o que veio no arquivo. */
function compararManifesto(novo, antigo) {
  var mudancas = [];
  CAMPOS.forEach(function (c) {
    var a = antigo[c.id], n = novo[c.id], igual;
    if (c.tipo === 'numero' || c.tipo === 'inteiro') {
      var va = a === '' || a === undefined ? null : a, vn = n === '' || n === undefined ? null : n;
      igual = (va === null && vn === null) || (va !== null && vn !== null && Math.abs(Number(va) - Number(vn)) < 0.0005);
    } else {
      var sa = String(a == null ? '' : a).trim(), sn = String(n == null ? '' : n).trim();
      igual = c.id === 'veiculo' ? sa.toUpperCase() === sn.toUpperCase() : sa === sn;
    }
    if (!igual) mudancas.push({ campo: c.id, titulo: c.titulo, de: textoDeValor_(a), para: textoDeValor_(n) });
  });
  return mudancas;
}

// ── terceiros ───────────────────────────────────────────────────────────────

/** Índices do cadastro: por placa e por código do motorista no Santri. */
function indexarTerceiros(terceiros) {
  var idx = { placa: {}, codigo: {}, lista: terceiros.slice() };
  terceiros.forEach(function (t) { registrarTerceiro_(idx, t); });
  return idx;
}

function registrarTerceiro_(idx, t) {
  listaDeCelula(t.placas, placaChave).forEach(function (p) { if (!idx.placa[p]) idx.placa[p] = t; });
  listaDeCelula(t.codigos, somenteDigitos).forEach(function (c) { if (!idx.codigo[c]) idx.codigo[c] = t; });
}

/**
 * Terceiro de um manifesto. A placa manda (a linha da planilha é o veículo do terceiro);
 * sem placa cadastrada, vale o código do motorista.
 * @return {{terceiro: Object|null, por: 'placa'|'codigo'|null, aviso: string}}
 */
function vincularTerceiro(m, idx) {
  var porPlaca = m.veiculo ? idx.placa[placaChave(m.veiculo)] : null;
  var porCodigo = m.codMotorista ? idx.codigo[m.codMotorista] : null;
  if (porPlaca) {
    var codigos = listaDeCelula(porPlaca.codigos, somenteDigitos);
    var outro = m.codMotorista && codigos.length && codigos.indexOf(m.codMotorista) < 0;
    return {
      terceiro: porPlaca, por: 'placa',
      aviso: outro ? 'Motorista diferente do cadastrado para a placa ' + m.veiculo + ' (cadastro: ' + (porPlaca.nomeSantri || porPlaca.apelido) + '). Fica no terceiro ' + porPlaca.apelido : ''
    };
  }
  if (porCodigo) {
    return {
      terceiro: porCodigo, por: 'codigo',
      aviso: m.veiculo ? 'Placa ' + m.veiculo + ' não está no cadastro de ' + porCodigo.apelido + ': vinculado pelo motorista' : ''
    };
  }
  return { terceiro: null, por: null, aviso: '' };
}

function chaveGrupoSemCadastro_(m) {
  return 'x|' + (placaChave(m.veiculo) || 'cod' + m.codMotorista || 'sem');
}

// ── análise do arquivo ──────────────────────────────────────────────────────

/**
 * Confere o relatório contra a base e o cadastro, sem gravar nada.
 * @param {Object} relatorio  saída de interpretarRelatorioManifestos
 * @param {Object[]} existentes  manifestos já gravados (com `_linha` da planilha)
 * @param {Object[]} terceiros  cadastro (com `_linha`)
 * @return {{linhas: Object[], resumo: Object, conferencias: Object[], semanas: Object[], gravar: Object}}
 */
function analisarImportacao(relatorio, existentes, terceiros) {
  var porChave = {};
  existentes.forEach(function (e) { porChave[e.chave] = e; });
  var idx = indexarTerceiros(terceiros);
  var vistos = {}, linhas = [], validos = [];
  var gravar = { novos: [], alterados: [], terceirosNovos: [], terceirosAtualizar: [] };
  var aprendidos = {};
  var resumo = { lidas: relatorio.manifestos.length, novos: 0, atualizam: 0, iguais: 0, ignorados: 0, erros: 0, comAviso: 0, valorArquivo: 0, valorNovos: 0 };
  var somaColuna = 0;

  relatorio.manifestos.forEach(function (item) {
    var r = normalizarManifesto(item), m = r.m, erros = r.erros, avisos = r.avisos;
    if (m[CONFIG.CAMPO_VALOR] !== null) somaColuna += m[CONFIG.CAMPO_VALOR];

    if (!erros.length) {
      if (vistos[m.chave]) erros.push('Manifesto repetido no arquivo (já aparece na linha ' + vistos[m.chave] + ')');
      else vistos[m.chave] = m.linhaArquivo;
    }

    var situacao = 'ERRO', mudancas = [], nomeTerceiro = '';
    if (!erros.length) {
      var antigo = porChave[m.chave];
      if (!antigo) situacao = 'NOVO';
      else {
        mudancas = compararManifesto(m, antigo);
        situacao = mudancas.length ? 'ATUALIZA' : 'IGUAL';
        var mudouValor = mudancas.filter(function (x) { return x.campo === CONFIG.CAMPO_VALOR; })[0];
        if (mudouValor && ehBaixado(antigo.status)) avisos.unshift('O valor de um manifesto já baixado mudou: de ' + mudouValor.de + ' para ' + mudouValor.para);
      }

      var v = vincularTerceiro(m, idx);
      // Motorista da casa: a placa não está no cadastro de terceiros (mesmo que o motorista conste lá, por dirigir também para um terceiro) e o manifesto não tem Adicional manual (frete zerado).
      // Não é gravado e não cria terceiro. Se já estava na base (importado antes), segue o fluxo normal.
      if (v.por !== 'placa' && m[CONFIG.CAMPO_VALOR] === null && !antigo) {
        resumo.ignorados++;
        linhas.push({
          linha: m.linhaArquivo, situacao: 'IGNORADO', chave: m.chave, manifesto: m.manifesto, empresa: m.empresa,
          cadastro: m.cadastro, status: m.status, motorista: m.nomeMotorista || m.motorista, codMotorista: m.codMotorista,
          veiculo: m.veiculo, valor: null, semana: m.semana, terceiro: '',
          erros: [], avisos: ['Fora do cadastro de terceiros e sem ' + tituloCampo(CONFIG.CAMPO_VALOR) + ': tratado como motorista da casa e não gravado'], mudancas: []
        });
        return;
      }
      if (v.aviso) avisos.push(v.aviso);
      if (!v.terceiro) {
        var novoT = {
          apelido: m.nomeMotorista || m.veiculo || 'Sem identificação', placas: m.veiculo, tipo: '',
          codigos: m.codMotorista, nomeSantri: m.nomeMotorista, ativo: true, novo: true
        };
        if (m.veiculo || m.codMotorista) {
          registrarTerceiro_(idx, novoT);
          idx.lista.push(novoT);
          gravar.terceirosNovos.push(novoT);
          avisos.push('Ainda não está no cadastro de terceiros: será incluído como "' + novoT.apelido + '"');
          nomeTerceiro = novoT.apelido;
        }
      } else {
        nomeTerceiro = v.terceiro.apelido;
        // Primeira vez que a placa aparece: guarda o código e o nome do Santri no cadastro.
        if (v.por === 'placa' && !v.terceiro.novo && m.codMotorista && !listaDeCelula(v.terceiro.codigos, somenteDigitos).length && !aprendidos[v.terceiro._linha]) {
          aprendidos[v.terceiro._linha] = true;
          v.terceiro.codigos = m.codMotorista;
          if (!v.terceiro.nomeSantri) v.terceiro.nomeSantri = m.nomeMotorista;
          registrarTerceiro_(idx, v.terceiro);
          gravar.terceirosAtualizar.push({ _linha: v.terceiro._linha, apelido: v.terceiro.apelido, codigos: m.codMotorista, nomeSantri: v.terceiro.nomeSantri });
        }
      }

      validos.push(m);
      if (situacao === 'NOVO') { gravar.novos.push(m); resumo.novos++; }
      else if (situacao === 'ATUALIZA') { gravar.alterados.push({ _linha: antigo._linha, m: m, antigo: antigo, mudancas: mudancas }); resumo.atualizam++; }
      else resumo.iguais++;
      if (!ehCancelado(m.status) && m[CONFIG.CAMPO_VALOR] !== null) {
        resumo.valorArquivo += m[CONFIG.CAMPO_VALOR];
        if (situacao === 'NOVO') resumo.valorNovos += m[CONFIG.CAMPO_VALOR];
      }
    } else resumo.erros++;
    if (avisos.length && situacao !== 'ERRO') resumo.comAviso++;

    linhas.push({
      linha: m.linhaArquivo, situacao: situacao, chave: m.chave, manifesto: m.manifesto, empresa: m.empresa,
      cadastro: m.cadastro, status: m.status, motorista: m.nomeMotorista || m.motorista, codMotorista: m.codMotorista,
      veiculo: m.veiculo, valor: m[CONFIG.CAMPO_VALOR], semana: m.semana, terceiro: nomeTerceiro,
      erros: erros, avisos: avisos, mudancas: mudancas
    });
  });

  resumo.valorArquivo = arredondar2(resumo.valorArquivo);
  resumo.valorNovos = arredondar2(resumo.valorNovos);
  resumo.terceirosNovos = gravar.terceirosNovos.length;
  resumo.vinculosNovos = gravar.terceirosAtualizar.length;

  var inicio = '', fim = '';
  validos.forEach(function (m) {
    if (!inicio || m.semana < inicio) inicio = m.semana;
    if (!fim || m.semanaFim > fim) fim = m.semanaFim;
  });

  return {
    linhas: linhas, resumo: resumo,
    conferencias: conferirArquivo_(relatorio, linhas, arredondar2(somaColuna)),
    semanas: inicio ? resumirSemanas(validos, idx.lista, inicio, fim, false) : [],
    gravar: gravar
  };
}

/** Conferências do arquivo inteiro: total geral do Santri, linhas ignoradas, colunas e período. */
function conferirArquivo_(relatorio, linhas, somaColuna) {
  var c = [], nomeValor = tituloCampo(CONFIG.CAMPO_VALOR);
  var moeda = function (n) { return 'R$ ' + arredondar2(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); };
  if (!relatorio.manifestos.length) c.push({ tipo: 'erro', texto: 'O arquivo não tem nenhum manifesto.' });
  if (relatorio.totais) {
    var q = relatorio.totais.quantidade;
    if (q === relatorio.manifestos.length) c.push({ tipo: 'ok', texto: 'Quantidade confere com o total geral do Santri: ' + q + (q === 1 ? ' manifesto.' : ' manifestos.') });
    else c.push({ tipo: 'erro', texto: 'O total geral do Santri diz ' + q + ' manifestos, mas li ' + relatorio.manifestos.length + '. O arquivo pode estar incompleto.' });
    if (somaColuna !== 0) {
      var achou = relatorio.totais.valores.some(function (v) { return Math.abs(v - somaColuna) < 0.005; });
      if (achou) c.push({ tipo: 'ok', texto: 'Soma de ' + nomeValor + ' confere com o total geral do Santri: ' + moeda(somaColuna) + '.' });
      else c.push({ tipo: 'aviso', texto: 'A soma de ' + nomeValor + ' das linhas (' + moeda(somaColuna) + ') não aparece no total geral do Santri. Confira o arquivo.' });
    }
  } else if (relatorio.manifestos.length) {
    c.push({ tipo: 'aviso', texto: 'Não achei o "Total geral" no fim do arquivo, então não deu para conferir se ele está completo.' });
  }
  var casa = linhas.filter(function (l) { return l.situacao === 'IGNORADO'; }).length;
  if (casa) c.push({ tipo: 'info', texto: casa + (casa === 1 ? ' manifesto de motorista da casa' : ' manifestos de motoristas da casa') + ' (fora do cadastro de terceiros e sem ' + nomeValor + ') ' + (casa === 1 ? 'não será gravado' : 'não serão gravados') + '. Se algum for de terceiro, cadastre a placa em APP_TERCEIROS e importe de novo.' });
  if (relatorio.ignoradas.length) {
    c.push({
      tipo: 'aviso',
      texto: relatorio.ignoradas.length + (relatorio.ignoradas.length === 1 ? ' linha não é manifesto e ficou de fora' : ' linhas não são manifestos e ficaram de fora') +
        ' (linha ' + relatorio.ignoradas.slice(0, 8).map(function (i) { return i.linha; }).join(', ') + (relatorio.ignoradas.length > 8 ? '…' : '') + ').'
    });
  }
  if (relatorio.colunasAusentes.length) c.push({ tipo: 'aviso', texto: 'Colunas que não vieram no arquivo e ficarão vazias: ' + relatorio.colunasAusentes.join(', ') + '.' });
  if (relatorio.periodo) {
    var fora = linhas.filter(function (l) {
      var d = dataHoraBR(l.cadastro);
      return d && !d.invalida && (d.iso < relatorio.periodo.de || d.iso > relatorio.periodo.ate);
    });
    if (fora.length) c.push({ tipo: 'aviso', texto: fora.length + ' manifesto(s) com Data de cadastro fora do período filtrado no relatório.' });
  }
  return c;
}

// ── totais por semana ───────────────────────────────────────────────────────

/** Segundas-feiras de `de` até `ate` (limites em qualquer dia da semana). */
function semanasDoPeriodo(de, ate) {
  var lista = [], s = segundaDaSemana(de);
  while (s <= ate) { lista.push(s); s = somarDias(s, 7); }
  return lista;
}

/**
 * Totais por terceiro num período qualquer (data de corte): de `de` até `ate`, pela Data de cadastro do manifesto, sem seguir
 * a semana de segunda a domingo. Ex.: pagamento de quinta até a segunda seguinte. Devolve uma "semana" só, com inicio = de e fim = ate,
 * no mesmo formato de resumirSemanas (as telas tratam igual).
 */
function resumirPeriodo(manifestos, terceiros, de, ate, comAusentes) {
  var sem = segundaDaSemana(de);
  var dentro = manifestos.filter(function (m) {
    var d = dataHoraBR(m.cadastro);
    return d && !d.invalida && d.iso >= de && d.iso <= ate;
  }).map(function (m) { return Object.assign({}, m, { semana: sem }); });   // todos viram "da mesma semana": o corte é pela data, não pela semana
  var s = resumirSemanas(dentro, terceiros, sem, sem, comAusentes)[0];
  s.inicio = de; s.fim = ate;
  return s;
}

/**
 * Totais por semana (segunda a domingo, pela Data de cadastro) e por terceiro.
 * O valor da semana é a soma do Adicional manual dos manifestos não cancelados:
 * é o número que hoje é digitado em "Semana N / Valor" na aba do mês.
 * @param {boolean} comAusentes  inclui os terceiros ativos do cadastro sem manifesto na semana
 */
function resumirSemanas(manifestos, terceiros, de, ate, comAusentes) {
  var idx = indexarTerceiros(terceiros);
  var ordem = {};
  idx.lista.forEach(function (t, i) { t._ordem = i; ordem[i] = t; });
  var porSemana = {};
  semanasDoPeriodo(de, ate).forEach(function (s) { porSemana[s] = {}; });

  manifestos.forEach(function (m) {
    var grupos = porSemana[m.semana];
    if (!grupos) return;
    var t = vincularTerceiro(m, idx).terceiro;
    var chave = t ? 't|' + t._ordem : chaveGrupoSemCadastro_(m);
    var g = grupos[chave];
    if (!g) {
      g = grupos[chave] = {
        chave: chave, apelido: t ? t.apelido : (m.nomeMotorista || m.veiculo || 'Sem identificação'), cadastrado: !!t && !t.novo,
        tipo: t ? t.tipo : '', ativo: t ? t.ativo !== false : true, ordem: t ? t._ordem : 100000,
        origem: t ? String(t.origem || '') : '', semTerceiro: !t,
        placas: [], motoristas: [], qtd: 0, valor: 0, abertos: 0, cancelados: 0, semValor: 0, manifestos: []
      };
    }
    if (m.veiculo && g.placas.indexOf(m.veiculo) < 0) g.placas.push(m.veiculo);
    var nome = m.nomeMotorista || m.motorista;
    if (nome && g.motoristas.indexOf(nome) < 0) g.motoristas.push(nome);
    var valor = m[CONFIG.CAMPO_VALOR];
    g.qtd++;
    if (ehCancelado(m.status)) g.cancelados++;
    else {
      if (valor !== null && valor !== '' && valor !== undefined) g.valor += Number(valor); else g.semValor++;
      if (!ehBaixado(m.status)) g.abertos++;
    }
    g.manifestos.push({
      manifesto: m.manifesto, empresa: m.empresa, cadastro: m.cadastro, baixa: m.baixa, status: m.status, valor: valor === undefined ? null : valor,
      veiculo: m.veiculo, motorista: m.motorista, enderecos: m.qtdEnderecos, entregas: m.qtdEntregas, pesoProdutos: m.pesoProdutos, valorProdutos: m.valorProdutos,
      importacao: m.importacao || '', ultimaImportacao: m.ultimaImportacao || '', arquivo: m.arquivo || '', linhaArquivo: m.linhaArquivo || '',
      importadoEm: m.importadoEm || '', atualizadoEm: m.atualizadoEm || ''
    });
  });

  return Object.keys(porSemana).sort().map(function (s) {
    var grupos = porSemana[s];
    if (comAusentes) {
      idx.lista.forEach(function (t) {
        if (t.ativo === false || grupos['t|' + t._ordem]) return;
        grupos['t|' + t._ordem] = {
          chave: 't|' + t._ordem, apelido: t.apelido, cadastrado: true, tipo: t.tipo, ativo: true, ordem: t._ordem,
          placas: String(t.placas || '').split('/').map(function (p) { return p.trim(); }).filter(String), motoristas: t.nomeSantri ? [t.nomeSantri] : [],
          qtd: 0, valor: 0, abertos: 0, cancelados: 0, semValor: 0, manifestos: []
        };
      });
    }
    // Motorista da casa que entrou no cadastro por importações antigas: veio do relatório (não da aba mensal) e nunca teve frete.
    var casaGrupos = 0, casaQtd = 0;
    if (comAusentes) {
      Object.keys(grupos).forEach(function (k) {
        var g = grupos[k], validos = g.qtd - g.cancelados;
        if (validos > 0 && g.semValor === validos && g.valor === 0 && (g.semTerceiro || /^Importa/i.test(g.origem))) { casaGrupos++; casaQtd += g.qtd; delete grupos[k]; }
      });
    }
    var linhas = Object.keys(grupos).map(function (k) { return grupos[k]; }).sort(function (a, b) {
      return a.ordem - b.ordem || (a.apelido < b.apelido ? -1 : a.apelido > b.apelido ? 1 : 0);
    });
    var total = 0, qtd = 0, abertos = 0;
    linhas.forEach(function (g) {
      g.valor = arredondar2(g.valor);
      g.manifestos.sort(function (a, b) { return a.manifesto - b.manifesto; });
      total += g.valor; qtd += g.qtd; abertos += g.abertos;
    });
    return { inicio: s, fim: somarDias(s, 6), linhas: linhas, total: arredondar2(total), qtd: qtd, abertos: abertos, casaGrupos: casaGrupos, casaQtd: casaQtd };
  });
}
