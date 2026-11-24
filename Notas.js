/**
 * Fase 2 (puro): validação da nota fiscal do terceiro e conferência contra os manifestos.
 * Nada aqui lê ou grava a planilha.
 *
 * A nota é comparada com a soma do valor dos manifestos do terceiro cadastrados dentro do período
 * da nota (segunda a domingo). O resultado separa o que é diferença de verdade do que só falta no
 * sistema (dias que nenhum relatório importado cobriu) ou do momento da emissão (manifesto baixado
 * depois da nota).
 */

/** "10/11/2026 08:42:41" → "20261110084241" (compara data e hora como texto). */
function chaveDataHora_(texto) {
  var m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(String(texto || ''));
  return m ? m[3] + m[2] + m[1] + m[4] + m[5] + m[6] : '';
}

/**
 * Valida e normaliza a nota digitada. Erro = não grava. Aviso = grava, mas aparece.
 * @param {Object} b  {terceiro, numero, emissao, valor, inicio, fim, cnpj, chaveAcesso, arquivo, obs}
 * @return {{n: Object, erros: string[], avisos: string[]}}
 */
function normalizarNota(b) {
  b = b || {};
  var erros = [], avisos = [], n = {};
  n.terceiro = textoSeguro(b.terceiro, 150);
  n.numero = somenteDigitos(b.numero).replace(/^0+(?=\d)/, '');
  n.cnpj = somenteDigitos(b.cnpj);
  n.chaveAcesso = somenteDigitos(b.chaveAcesso);
  n.arquivo = textoSeguro(b.arquivo, 200);
  n.obs = textoSeguro(b.obs, 500);

  if (!n.terceiro) erros.push('Escolha o terceiro.');
  if (!n.numero) erros.push('Informe o número da NF.');
  if (n.cnpj && n.cnpj.length !== 14) avisos.push('CNPJ com ' + n.cnpj.length + ' dígitos (esperado 14).');
  if (n.chaveAcesso && n.chaveAcesso.length !== 50) avisos.push('Chave de acesso com ' + n.chaveAcesso.length + ' dígitos (esperado 50).');

  var valor = numeroBR(b.valor);
  if (valor === null || !(valor > 0)) { erros.push('Valor da NF deve ser um número maior que zero.'); n.valor = null; }
  else n.valor = arredondar2(valor);

  var bruta = String(b.emissao == null ? '' : b.emissao).trim(), em = dataHoraBR(bruta);
  var temHora = /\d{1,2}:\d{2}/.test(bruta);
  if (!em) { erros.push('Informe a data de emissão.'); n.emissao = ''; }
  else if (em.invalida) { erros.push('Data de emissão inválida.'); n.emissao = ''; }
  else {
    n.emissao = em.texto;
    n.emissaoSemHora = !temHora;
    if (!temHora) avisos.push('Emissão sem hora: um manifesto baixado no mesmo dia da emissão será considerado dentro da nota.');
  }

  var ini = String(b.inicio || '').trim(), fim = String(b.fim || '').trim();
  if (!ini && !fim && n.emissao) {
    // A NFS-e não traz período. A rotina da planilha é emitir a nota na semana seguinte à trabalhada.
    var seg = somarDias(segundaDaSemana(dataHoraBR(n.emissao).iso), -7);
    ini = seg; fim = somarDias(seg, 6);
    avisos.push('Período não informado: considerei a semana anterior à emissão (' + isoParaBR(ini) + ' a ' + isoParaBR(fim) + ').');
  }
  if (!isoValida(ini) || !isoValida(fim)) { if (ini || fim || n.emissao) erros.push('Informe o período coberto pela nota (início e fim).'); n.inicio = ''; n.fim = ''; }
  else if (fim < ini) { erros.push('O fim do período é anterior ao início.'); n.inicio = ''; n.fim = ''; }
  else {
    n.inicio = ini; n.fim = fim;
    if (diasEntre(ini, fim) + 1 > 70) erros.push('Período maior que 70 dias.');
    else {
      if (segundaDaSemana(ini) !== ini || somarDias(ini, 6) !== fim) avisos.push('O período não é uma semana de segunda a domingo (' + isoParaBR(ini) + ' a ' + isoParaBR(fim) + ').');
      if (n.emissao && dataHoraBR(n.emissao).iso < fim) avisos.push('A nota foi emitida antes do fim do período que ela cobre.');
    }
  }

  n.chave = normalizar(n.terceiro).replace(/ /g, '_') + '-' + n.numero;
  return { n: n, erros: erros, avisos: avisos };
}

// ── leitura do texto de uma NFS-e em PDF ────────────────────────────────────

var RE_DINHEIRO_ = /(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/;

/**
 * Procura número, valor, emissão, CNPJ e chave de acesso no texto de uma nota (extraído do PDF no navegador).
 * O leiaute muda de prefeitura para prefeitura, então devolve também os outros valores achados no documento
 * (`valores`) para o usuário trocar o valor lido com um clique. Nunca grava nada.
 * @param {string} texto
 * @return {{numero: string, valor: string, valores: string[], emissao: string, hora: string, cnpj: string, chaveAcesso: string}}
 */
function lerTextoNota(texto) {
  var t = String(texto || '').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ');
  var plano = t.replace(/\s+/g, ' ');
  var r = { numero: '', valor: '', valores: [], emissao: '', hora: '', cnpj: '', chaveAcesso: '' };

  var rotulosNumero = [/N[úu]mero\s+da\s+NFS-?e[^0-9]{0,90}?(\d{1,10})(?![\d\/:.,])/i, /NFS-?e\s*(?:n[ºo°.]*|n[úu]mero)?\s*[:\-]?\s*(\d{1,10})(?![\d\/:.,])/i,
    /N[úu]mero\s+(?:da\s+)?Nota[^0-9]{0,40}?(\d{1,10})(?![\d\/:.,])/i, /Nota\s+Fiscal[^0-9]{0,60}?N[ºo°.]*\s*[:\-]?\s*(\d{1,10})(?![\d\/:.,])/i];
  for (var i = 0; i < rotulosNumero.length && !r.numero; i++) { var mn = rotulosNumero[i].exec(plano); if (mn) r.numero = mn[1].replace(/^0+(?=\d)/, ''); }

  var rotulosValor = [/Valor\s+L[íi]quido(?:\s+da\s+NFS-?e)?/ig, /Valor\s+(?:Total\s+)?(?:da|do)\s+(?:NFS-?e|Nota|Servi[çc]o)s?/ig, /Valor\s+(?:Total\s+)?dos\s+Servi[çc]os/ig, /Valor\s+Total/ig, /Valor\s+do\s+Servi[çc]o/ig];
  var vistos = {};
  var junta = function (v) { if (!vistos[v]) { vistos[v] = true; r.valores.push(v); } };
  rotulosValor.forEach(function (re) {
    var m;
    while ((m = re.exec(plano))) {
      var d = RE_DINHEIRO_.exec(plano.slice(m.index + m[0].length, m.index + m[0].length + 160));
      if (d && numeroBR(d[1]) > 0) { if (!r.valor) r.valor = d[1]; junta(d[1]); }
    }
  });
  var todos = plano.match(/(?:R\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2}\b/g) || [];
  todos.forEach(function (x) { var d = RE_DINHEIRO_.exec(x); if (d && numeroBR(d[1]) > 0) junta(d[1]); });
  if (!r.valor && r.valores.length) r.valor = r.valores[0];
  r.valores = r.valores.slice(0, 8);

  var dh = /(\d{2}\/\d{2}\/\d{4})\s*(?:[àa]s\s*)?(\d{2}:\d{2}(?::\d{2})?)?/g, escolhido = null, mm;
  var posEmissao = plano.search(/Emiss[ãa]o/i);
  while ((mm = dh.exec(plano))) {
    var perto = posEmissao >= 0 && mm.index >= posEmissao && mm.index - posEmissao < 160;
    // vale a data com hora perto do rótulo "Emissão"; sem isso, a primeira data do documento
    if (!escolhido || (perto && mm[2] && !escolhido.hora)) escolhido = { data: mm[1], hora: mm[2] || '', perto: perto };
    if (escolhido.perto && escolhido.hora) break;
  }
  if (escolhido) {
    var dt = dataHoraBR(escolhido.data);
    if (dt && !dt.invalida) { r.emissao = dt.iso; r.hora = escolhido.hora ? escolhido.hora.slice(0, 5) : ''; }
  }

  var cj = /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/.exec(plano) || /\b\d{14}\b/.exec(plano);
  if (cj) r.cnpj = somenteDigitos(cj[0]);
  var ch = /\b\d{44,50}\b/.exec(plano);
  if (ch) r.chaveAcesso = ch[0];
  return r;
}

/** Terceiro do cadastro cujo apelido ou nome no Santri aparece no texto da nota. Só devolve se for um só. */
function terceiroNoTexto(texto, terceiros) {
  var alvo = ' ' + normalizar(texto) + ' ', achados = [];
  terceiros.forEach(function (t) {
    if (t.ativo === false) return;
    var nomes = [t.apelido, t.nomeSantri].map(function (x) { return normalizar(x); }).filter(function (x) { return x.length >= 4; });
    if (nomes.some(function (x) { return alvo.indexOf(' ' + x + ' ') >= 0; })) achados.push(t.apelido);
  });
  return achados.length === 1 ? achados[0] : '';
}

/** Duplicidade (mesmo terceiro e número) e sobreposição de período com outra nota do mesmo terceiro. */
function validarNotaContraExistentes(n, existentes) {
  var erros = [], avisos = [];
  existentes.forEach(function (e) {
    if (e.chave === n.chave) erros.push('A NF ' + n.numero + ' de ' + n.terceiro + ' já está registrada (emitida em ' + String(e.emissao).slice(0, 10) + ').');
    else if (n.inicio && e.inicio && normalizar(e.terceiro) === normalizar(n.terceiro) && e.inicio <= n.fim && e.fim >= n.inicio) {
      avisos.push('O período se sobrepõe ao da NF ' + e.numero + ' (' + isoParaBR(e.inicio) + ' a ' + isoParaBR(e.fim) + '): possível cobrança em dobro.');
    }
  });
  return { erros: erros, avisos: avisos };
}

/** Importações cujo filtro de data de cadastro e de motorista cobrem o terceiro. Devolve os intervalos {de, ate}. */
function intervalosCobertos_(importacoes, terceiro) {
  var codigos = terceiro ? listaDeCelula(terceiro.codigos, somenteDigitos) : [];
  var lista = [];
  (importacoes || []).forEach(function (i) {
    var f = String(i.filtros || '');
    var p = /Data de cadastro de (\d{2}\/\d{2}\/\d{4}) até (\d{2}\/\d{2}\/\d{4})/.exec(f);
    if (!p) return;
    var mot = /Motorista:\s*([\d.]+)/.exec(f);
    if (mot && codigos.indexOf(somenteDigitos(mot[1])) < 0) return;
    var de = dataHoraBR(p[1]), ate = dataHoraBR(p[2]);
    if (de && ate && !de.invalida && !ate.invalida) lista.push({ de: de.iso, ate: ate.iso });
  });
  return lista;
}

/** Dias do período que nenhuma importação cobriu. */
function diasSemCobertura_(inicio, fim, intervalos) {
  var falta = [];
  for (var d = inicio; d <= fim; d = somarDias(d, 1)) {
    var coberto = intervalos.some(function (r) { return d >= r.de && d <= r.ate; });
    if (!coberto) falta.push(d);
  }
  return falta;
}

/** Junta dias seguidos: ['2026-11-02','2026-11-03','2026-11-04'] → '02/11 a 04/11'. */
function faixasDeDias_(dias) {
  var partes = [], ini = null, ant = null;
  var fecha = function () { if (ini) partes.push(ini === ant ? isoParaBR(ini).slice(0, 5) : isoParaBR(ini).slice(0, 5) + ' a ' + isoParaBR(ant).slice(0, 5)); };
  dias.forEach(function (d) {
    if (ant && somarDias(ant, 1) === d) { ant = d; return; }
    fecha(); ini = d; ant = d;
  });
  fecha();
  return partes.join(', ');
}

/**
 * Estado de pagamento a partir das linhas de APP_PAGAMENTOS (na ordem da aba: a última de cada manifesto vale).
 * @return {{porManifesto: Object, porNota: Object}} porNota: chave da NF → {manifesto: true} dos que ela cobriu (mesmo se depois desfeitos).
 */
function estadoPagamentos(linhas) {
  var porManifesto = {}, porNota = {};
  (linhas || []).forEach(function (l) {
    var n = Number(l.manifesto);
    if (!n) return;
    porManifesto[n] = { pago: l.pago === 'Sim', nota: l.nota || '', numeroNf: l.numeroNf || '', quando: l.registradoEm || '' };
    if (l.nota) (porNota[l.nota] = porNota[l.nota] || {})[n] = true;
  });
  return { porManifesto: porManifesto, porNota: porNota };
}

/**
 * Confere uma nota contra os manifestos.
 * @param {Object} nota  normalizada (terceiro, numero, emissao, valor, inicio, fim)
 * @param {Object[]} manifestos  base inteira
 * @param {Object[]} terceiros  cadastro
 * @param {Object[]} importacoes  histórico (para saber que dias a base cobre)
 * @param {{porManifesto: Object, porNota: Object}=} pagamentos  estado de pagamento; com `nota.selecionados` (lista de números) só estes entram na conta.
 *   Sem seleção: a NF já registrada usa os manifestos que ela cobriu; uma nova usa todos os não pagos.
 * @return {Object} status: CONFERE | CONFERE_NA_EMISSAO | INCONCLUSIVO | NF_MAIOR | NF_MENOR | SEM_MANIFESTOS
 */
function conferirNota(nota, manifestos, terceiros, importacoes, pagamentos) {
  var pag = pagamentos || { porManifesto: {}, porNota: {} };
  var escolha = null;
  if (nota.selecionados) { escolha = {}; nota.selecionados.forEach(function (n) { escolha[Number(n)] = true; }); }
  else if (nota.chave && pag.porNota[nota.chave]) escolha = pag.porNota[nota.chave];
  var idx = indexarTerceiros(terceiros), alvo = normalizar(nota.terceiro);
  var cadastro = idx.lista.filter(function (t) { return normalizar(t.apelido) === alvo; })[0] || null;
  var limiteEmissao = nota.emissao ? chaveDataHora_(nota.emissao) : '';
  if (limiteEmissao && (nota.emissaoSemHora || /00:00:00$/.test(nota.emissao))) limiteEmissao = limiteEmissao.slice(0, 8) + '235959';

  var doPeriodo = [];
  manifestos.forEach(function (m) {
    var d = dataHoraBR(m.cadastro);
    var pedido = nota.extras && nota.extras.indexOf(Number(m.manifesto)) >= 0;   // escolhido pelo número: entra mesmo fora do período
    if (!d || d.invalida || ((d.iso < nota.inicio || d.iso > nota.fim) && !pedido)) return;
    var t = vincularTerceiro(m, idx).terceiro;
    if (t && normalizar(t.apelido) === alvo) doPeriodo.push({ m: m, dia: d.iso });
  });

  var total = 0, naEmissao = 0, abertos = 0, semValor = 0, cancelados = 0, depois = 0, valorDepois = 0, porDia = {}, fora = 0, jaPagos = 0;
  var lista = doPeriodo.map(function (x) {
    var m = x.m, valor = m[CONFIG.CAMPO_VALOR];
    var info = { manifesto: m.manifesto, empresa: m.empresa, cadastro: m.cadastro, baixa: m.baixa || '', status: m.status, valor: valor === undefined ? null : valor, veiculo: m.veiculo, depoisDaEmissao: false, conta: true };
    var pg = pag.porManifesto[m.manifesto] || null;
    info.pago = !!(pg && pg.pago); info.notaPaga = pg && pg.pago ? pg.numeroNf : '';
    if (ehCancelado(m.status)) { cancelados++; info.conta = false; return info; }
    // entra na NF: o que foi escolhido; sem escolha, tudo que ainda não foi pago
    info.incluido = escolha ? !!escolha[m.manifesto] : !info.pago;
    if (!info.incluido) { fora++; info.conta = false; return info; }
    if (info.pago && !(pag.porNota[nota.chave] && pag.porNota[nota.chave][m.manifesto])) jaPagos++;
    var v = valor === null || valor === undefined || valor === '' ? null : Number(valor);
    if (v === null) semValor++; else total += v;
    if (!porDia[x.dia]) porDia[x.dia] = { dia: x.dia, qtd: 0, valor: 0 };
    porDia[x.dia].qtd++; porDia[x.dia].valor += v || 0;
    if (!ehBaixado(m.status)) { abertos++; return info; }
    var baixa = chaveDataHora_(m.baixa);
    if (limiteEmissao && baixa && baixa > limiteEmissao) { depois++; valorDepois += v || 0; info.depoisDaEmissao = true; }
    else naEmissao += v || 0;
    return info;
  }).sort(function (a, b) { return a.manifesto - b.manifesto; });

  total = arredondar2(total); naEmissao = arredondar2(naEmissao); valorDepois = arredondar2(valorDepois);
  var dif = arredondar2(nota.valor - total), difNaEmissao = arredondar2(nota.valor - naEmissao);
  var semCobertura = diasSemCobertura_(nota.inicio, nota.fim, intervalosCobertos_(importacoes, cadastro));
  var ativos = lista.filter(function (x) { return x.conta; }).length;

  var status, resumo, avisos = [];
  if (Math.abs(dif) < 0.005 && ativos) { status = 'CONFERE'; resumo = 'A NF bate com a soma dos manifestos.'; }
  else if (ativos && depois && Math.abs(difNaEmissao) < 0.005) {
    status = 'CONFERE_NA_EMISSAO';
    resumo = 'A NF bate com o que estava baixado na hora da emissão. ' + (depois === 1 ? '1 manifesto foi baixado depois' : depois + ' manifestos foram baixados depois') + ' (' + moedaBR_(valorDepois) + ') e ficará para a próxima nota.';
  } else if (semCobertura.length) {
    status = 'INCONCLUSIVO';
    resumo = 'Não dá para concluir: nenhum relatório importado cobre ' + faixasDeDias_(semCobertura) + '. Importe o relatório do período inteiro.';
  } else if (!ativos) { status = 'SEM_MANIFESTOS'; resumo = 'Não há manifestos deste terceiro no período, mas a nota existe.'; }
  else if (dif > 0) { status = 'NF_MAIOR'; resumo = 'A NF cobra ' + moedaBR_(dif) + ' a mais do que os manifestos somam.'; }
  else { status = 'NF_MENOR'; resumo = 'A NF cobra ' + moedaBR_(-dif) + ' a menos do que os manifestos somam.'; }

  if (jaPagos) avisos.push(jaPagos + (jaPagos === 1 ? ' manifesto marcado já consta como pago em outra NF' : ' manifestos marcados já constam como pagos em outra NF') + ': confira para não pagar em dobro.');
  if (!cadastro) avisos.push('O terceiro "' + nota.terceiro + '" não está no cadastro: nenhum manifesto foi associado.');
  if (abertos) avisos.push(abertos + (abertos === 1 ? ' manifesto ainda não foi baixado' : ' manifestos ainda não foram baixados') + ': o total pode mudar.');
  if (semValor && !abertos) avisos.push(semValor + ' manifesto(s) sem ' + tituloCampo(CONFIG.CAMPO_VALOR) + '.');
  if (depois && status !== 'CONFERE_NA_EMISSAO') avisos.push(depois + ' manifesto(s) baixado(s) depois da emissão (' + moedaBR_(valorDepois) + ').');
  if (semCobertura.length && status !== 'INCONCLUSIVO') avisos.push('Nenhum relatório importado cobre ' + faixasDeDias_(semCobertura) + '.');

  return {
    status: status, resumo: resumo, avisos: avisos, valorNota: nota.valor, total: total, diferenca: dif,
    totalNaEmissao: naEmissao, diferencaNaEmissao: difNaEmissao, qtd: ativos, abertos: abertos, cancelados: cancelados,
    semValor: semValor, fora: fora, depoisDaEmissao: depois, valorDepoisDaEmissao: valorDepois,
    diasSemCobertura: semCobertura, porDia: Object.keys(porDia).sort().map(function (k) { porDia[k].valor = arredondar2(porDia[k].valor); return porDia[k]; }),
    manifestos: lista, cadastrado: !!cadastro
  };
}

function moedaBR_(n) {
  return 'R$ ' + arredondar2(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
