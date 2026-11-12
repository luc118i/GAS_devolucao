/**
 * Testes das regras puras. Não tocam na planilha.
 *   No Apps Script: rode `testarRegras` no editor.
 *   No computador:  node tests/rodar.js  (roda estes e, com um arquivo, a importação de ponta a ponta)
 */
function testarRegras() {
  var ok = 0, falhas = [];
  function igual(nome, obtido, esperado) {
    var a = JSON.stringify(obtido), b = JSON.stringify(esperado);
    if (a === b) ok++; else falhas.push(nome + '\n    esperado: ' + b + '\n    obtido:   ' + a);
  }
  function lanca(nome, fn, trecho) {
    try { fn(); falhas.push(nome + ': deveria falhar'); }
    catch (e) { if (String(e.message).indexOf(trecho) >= 0) ok++; else falhas.push(nome + ': mensagem inesperada: ' + e.message); }
  }

  // ── datas e semanas ──
  igual('data com hora', dataHoraBR('07/11/2026 09:44:06'), { iso: '2026-11-07', texto: '07/11/2026 09:44:06' });
  igual('data sem hora', dataHoraBR('7/11/2026').texto, '07/11/2026 00:00:00');
  igual('data vazia', dataHoraBR('                   '), null);
  igual('data inválida', dataHoraBR('31/02/2026'), { invalida: true });
  igual('data série Excel', dataHoraBR('46333.5').texto, '07/11/2026 12:00:00');
  igual('semana de sábado', segundaDaSemana('2026-11-07'), '2026-11-02');
  igual('semana de domingo', segundaDaSemana('2026-11-08'), '2026-11-02');
  igual('semana de segunda', segundaDaSemana('2026-11-09'), '2026-11-09');
  igual('semana vira o mês', segundaDaSemana('2026-11-01'), '2026-10-26');
  igual('semana vira o ano', segundaDaSemana('2027-01-01'), '2026-12-28');
  igual('semanas do período', semanasDoPeriodo('2026-11-02', '2026-11-22'), ['2026-11-02', '2026-11-09', '2026-11-16']);

  // ── números, placas, códigos ──
  igual('número BR', numeroBR('1.040,00'), 1040);
  igual('número ponto', numeroBR('9326.711'), 9326.711);
  igual('número inválido', numeroBR('12abc'), null);
  igual('placa', placaChave(' jjz- 6732 '), 'JJZ6732');
  igual('placas da célula', listaDeCelula('4E35/9H16', placaChave), ['4E35', '9H16']);
  igual('código e nome', separarCodigoNome('11.177 - CARLOS JOSE GOMES MELO'), { codigo: '11177', nome: 'CARLOS JOSE GOMES MELO' });
  igual('empresa', separarCodigoNome('1 - SIA').codigo, '1');
  igual('texto que vira fórmula', textoSeguro('=SOMA(A1)'), "'=SOMA(A1)");

  // ── leitura do relatório ──
  var cab = ['Empresa', 'Manifesto', 'Data de cadastro', 'Status', 'Data de baixa', 'Motorista', '', 'Adicional manual', 'Veículo', 'Quantidade de entregas'];
  function linha(n, v) { v.linha = n; return v; }
  var linhas = [
    linha(1, ['Santri ADM', '', 'Emitido em 10/11/2026 17:19:25']),
    linha(3, ['Relação manifestos - Somente manifestos']),
    linha(5, cab),
    linha(6, ['1 - SIA', '174891', '07/11/2026 09:44:06', 'Baixado', '10/11/2026 09:38:14', '11.177 - CARLOS JOSE GOMES MELO', '', '1040', 'JHD-6019', '9']),
    linha(7, ['1 - SIA', '174928', '09/11/2026 13:06:34', 'Baixado', '10/11/2026 12:34:24', '11.177 - CARLOS JOSE GOMES MELO', '', '1086', 'JHD-6019', '13']),
    linha(8, ['1 - SIA', '174971', '10/11/2026 16:31:53', 'Em conferência', '   ', '11.177 - CARLOS JOSE GOMES MELO', '', '', 'JHD-6019', '7']),
    linha(9, ['1 - SIA', '174972', '10/11/2026 17:00:00', 'Cancelado', '', '20.001 - FULANO DE TAL', '', '500', 'ABC-1D23', '1']),
    linha(10, ['Subtotal qualquer']),
    linha(12, ['TOTAL GERAL']),
    linha(13, ['Quantidade de manifestos', '', '', '', '', '', '', 'Adicional manual']),
    linha(14, ['4', '', '', '', '', '', '2626', '29']),
    linha(16, ['F I L T R O S     S E L E C I O N A D O S']),
    linha(17, ['Motorista']),
    linha(18, ['  11.177 - CARLOS JOSE GOMES MELO']),
    linha(19, ['Data de cadastro de 07/11/2026 até 10/11/2026'])
  ];
  var rel = interpretarRelatorioManifestos(linhas);
  igual('manifestos lidos', rel.manifestos.length, 4);
  igual('linha do arquivo', rel.manifestos[1].linha, 7);
  igual('linha ignorada', rel.ignoradas.map(function (i) { return i.linha; }), [10]);
  igual('emitido', rel.emitido, '10/11/2026 17:19:25');
  igual('total geral', rel.totais, { quantidade: 4, valores: [2626, 29] });
  igual('filtros', rel.filtros, ['Motorista: 11.177 - CARLOS JOSE GOMES MELO', 'Data de cadastro de 07/11/2026 até 10/11/2026']);
  igual('período', rel.periodo, { de: '2026-11-07', ate: '2026-11-10' });
  igual('colunas ausentes', rel.colunasAusentes.indexOf('RPA') >= 0, true);
  lanca('arquivo errado', function () { interpretarRelatorioManifestos([linha(1, ['Qualquer coisa']), linha(2, ['A', 'B'])]); }, 'não é a "Relação manifestos"');
  lanca('layout mudou', function () {
    interpretarRelatorioManifestos([linha(1, ['Empresa', 'Manifesto', 'Data de cadastro', 'Status', 'Motorista', 'Veículo'])]);
  }, 'Adicional manual');

  // ── normalização e validação ──
  var n1 = normalizarManifesto(rel.manifestos[0]);
  igual('chave', n1.m.chave, '1-174891');
  igual('semana do manifesto', [n1.m.semana, n1.m.semanaFim], ['2026-11-02', '2026-11-08']);
  igual('motorista', [n1.m.codMotorista, n1.m.nomeMotorista], ['11177', 'CARLOS JOSE GOMES MELO']);
  igual('valor', n1.m.adicionalManual, 1040);
  igual('sem erro nem aviso', [n1.erros, n1.avisos], [[], []]);
  igual('em aberto avisa', normalizarManifesto(rel.manifestos[2]).avisos.length, 1);
  igual('cancelado avisa', normalizarManifesto(rel.manifestos[3]).avisos[0].indexOf('cancelado') >= 0, true);
  var ruim = normalizarManifesto({ linha: 9, bruto: { empresa: '1 - SIA', manifesto: '5', cadastro: '32/13/2026', status: 'Baixado', motorista: '', adicionalManual: 'abc', veiculo: '' } });
  igual('erros de data e valor', ruim.erros.length, 2);

  // ── análise contra a base ──
  var terceiros = [{ _linha: 2, apelido: 'Carlão', placas: 'JHD-6019', tipo: 'TOCO', codigos: '', nomeSantri: '', ativo: true }];
  var a1 = analisarImportacao(rel, [], terceiros);
  igual('tudo novo', [a1.resumo.novos, a1.resumo.atualizam, a1.resumo.iguais, a1.resumo.erros], [4, 0, 0, 0]);
  igual('valor sem o cancelado', a1.resumo.valorArquivo, 2126);
  igual('aprende o código pela placa', a1.gravar.terceirosAtualizar, [{ _linha: 2, apelido: 'Carlão', codigos: '11177', nomeSantri: 'CARLOS JOSE GOMES MELO' }]);
  igual('terceiro novo', a1.gravar.terceirosNovos.map(function (t) { return t.placas; }), ['ABC-1D23']);
  igual('conferências', a1.conferencias.map(function (c) { return c.tipo; }), ['ok', 'ok', 'aviso', 'aviso']);
  igual('semanas do arquivo', a1.semanas.map(function (s) { return [s.inicio, s.total, s.qtd]; }), [['2026-11-02', 1040, 1], ['2026-11-09', 1086, 3]]);
  igual('terceiro na prévia', a1.linhas[0].terceiro, 'Carlão');

  // Reimportação: o que já está igual não muda; o que mudou aparece campo a campo.
  var base = a1.gravar.novos.map(function (m, i) { return Object.assign({}, m, { _linha: i + 2 }); });
  var a2 = analisarImportacao(rel, base, terceiros);
  igual('reimportar não duplica', [a2.resumo.novos, a2.resumo.atualizam, a2.resumo.iguais], [0, 0, 4]);
  var depois = JSON.parse(JSON.stringify(linhas)).map(function (l, i) { l.linha = linhas[i].linha; return l; });
  depois[5][3] = 'Baixado'; depois[5][7] = '900,50'; depois[4][7] = '1100';
  var a3 = analisarImportacao(interpretarRelatorioManifestos(depois), base, terceiros);
  igual('atualiza os alterados', [a3.resumo.novos, a3.resumo.atualizam, a3.resumo.iguais], [0, 2, 2]);
  igual('mudanças campo a campo', a3.gravar.alterados[1].mudancas.map(function (c) { return c.campo; }), ['status', 'adicionalManual']);
  igual('linha da planilha a alterar', a3.gravar.alterados[1]._linha, 4);
  igual('avisa valor de baixado', a3.linhas[1].avisos[0].indexOf('já baixado mudou') >= 0, true);

  // Duplicado dentro do arquivo: a segunda ocorrência é recusada.
  var dup = linhas.slice(0, 5).concat([linha(8, linhas[3].slice())]);
  var a4 = analisarImportacao(interpretarRelatorioManifestos(dup), [], terceiros);
  igual('duplicado no arquivo', [a4.resumo.novos, a4.resumo.erros, a4.linhas[2].erros[0].indexOf('linha 6') >= 0], [2, 1, true]);

  // ── vínculo com o cadastro ──
  var idx = indexarTerceiros([
    { apelido: 'Carlão', placas: 'JHD-6019', codigos: '11177', nomeSantri: 'CARLOS', ativo: true },
    { apelido: 'Hiltner', placas: '4E35 / 9H16', codigos: '', ativo: true }
  ]);
  igual('placa manda', vincularTerceiro({ veiculo: 'JHD-6019', codMotorista: '999' }, idx).terceiro.apelido, 'Carlão');
  igual('outro motorista avisa', !!vincularTerceiro({ veiculo: 'JHD-6019', codMotorista: '999' }, idx).aviso, true);
  igual('pelo código', vincularTerceiro({ veiculo: 'ZZZ-0000', codMotorista: '11177' }, idx).por, 'codigo');
  igual('várias placas', vincularTerceiro({ veiculo: '9H16', codMotorista: '' }, idx).terceiro.apelido, 'Hiltner');
  igual('sem cadastro', vincularTerceiro({ veiculo: 'QQQ-1111', codMotorista: '5' }, idx).terceiro, null);

  // ── totais por semana ──
  var sem = resumirSemanas(base, terceiros.concat([{ apelido: 'Ismael', placas: 'JIQ-6C66', tipo: 'HR', codigos: '', ativo: true }, { apelido: 'Inativo', placas: 'XXX-0000', ativo: false }]), '2026-11-09', '2026-11-15', true);
  igual('uma semana', sem.length, 1);
  igual('linhas da semana', sem[0].linhas.map(function (g) { return [g.apelido, g.qtd, g.valor, g.abertos, g.cancelados]; }),
    [['Carlão', 2, 1086, 1, 0], ['Ismael', 0, 0, 0, 0], ['FULANO DE TAL', 1, 0, 0, 1]]);
  igual('total da semana', sem[0].total, 1086);

  // ── cadastro a partir da aba mensal ──
  igual('aba mensal mais recente', abaMensalMaisRecente(['Relatórios 2026', 'Outubro 2026', 'Novembro 2026', 'Março 2026', 'dados']), 'Novembro 2026');
  igual('terceiros da aba mensal', terceirosDaAbaMensal([
    ['Tercerizados', '', ''], ['', '', ''], ['Motorista', 'Placa ', 'Tipo de veículo'],
    ['Ismael ', 'JIQ-6C66', 'HR'], ['Pedro Felix', 'jjz- 6732', 'TOCO'], ['Kayhan', '', ''], ['Notas Fiscais', '', ''], ['Outro', 'AAA-0000', 'HR']
  ]), [{ apelido: 'Ismael', placas: 'JIQ-6C66', tipo: 'HR' }, { apelido: 'Pedro Felix', placas: 'JJZ-6732', tipo: 'TOCO' }, { apelido: 'Kayhan', placas: '', tipo: '' }]);

  // ── Fase 2: nota fiscal x manifestos (caso real: NF 13 do Carlão, emitida em 10/11/2026 08:42) ──
  var rn = normalizarNota({ terceiro: 'Carlão', numero: '0013', emissao: '10/11/2026 08:42:41', valor: '5.030,00', cnpj: '68.646.994/0001-51' });
  igual('NF: sem erro', rn.erros, []);
  igual('NF: número sem zeros', rn.n.numero, '13');
  igual('NF: período padrão = semana anterior à emissão', [rn.n.inicio, rn.n.fim], ['2026-11-02', '2026-11-08']);
  igual('NF: avisa que assumiu o período', rn.avisos.some(function (a) { return a.indexOf('Período não informado') >= 0; }), true);
  igual('NF: valor e CNPJ', [rn.n.valor, rn.n.cnpj], [5030, '68646994000151']);
  igual('NF: valor inválido', normalizarNota({ terceiro: 'X', numero: '1', emissao: '10/11/2026', valor: 'abc' }).erros.length >= 1, true);
  igual('NF: fim antes do início', normalizarNota({ terceiro: 'X', numero: '1', emissao: '10/11/2026', valor: '1', inicio: '2026-11-08', fim: '2026-11-02' }).erros, ['O fim do período é anterior ao início.']);

  var carlao = [{ apelido: 'Carlão', placas: 'JHD-6019', tipo: 'TOCO', codigos: '11177', nomeSantri: 'CARLOS JOSE GOMES MELO', ativo: true }];
  var man = function (num, cad, baixa, valor, status) {
    return { manifesto: num, empresa: '1 - SIA', cadastro: cad, baixa: baixa, status: status || 'Baixado', adicionalManual: valor, veiculo: 'JHD-6019', codMotorista: '11177' };
  };
  var nf13 = rn.n;
  // Só o relatório de 07 a 10/11 foi importado: a conferência não pode concluir.
  var soRecente = [man(174891, '07/11/2026 09:44:06', '10/11/2026 09:38:14', 1040), man(174928, '09/11/2026 13:06:34', '10/11/2026 12:34:24', 1086)];
  var impRecente = [{ filtros: 'Motorista: 11.177 - CARLOS JOSE GOMES MELO | Empresas: 1 - SIA | Data de cadastro de 07/11/2026 até 10/11/2026' }];
  var c1 = conferirNota(nf13, soRecente, carlao, impRecente);
  igual('NF 13 com a base atual: inconclusivo', [c1.status, c1.total, c1.diferenca, c1.qtd], ['INCONCLUSIVO', 1040, 3990, 1]);
  igual('NF 13: dias sem relatório', c1.diasSemCobertura, ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']);
  igual('NF 13: 174891 foi baixado depois da emissão', [c1.depoisDaEmissao, c1.valorDepoisDaEmissao, c1.totalNaEmissao], [1, 1040, 0]);
  igual('NF 13: manifesto de 09/11 fica fora da semana', c1.manifestos.map(function (x) { return x.manifesto; }), [174891]);
  igual('faixas de dias', faixasDeDias_(['2026-11-02', '2026-11-03', '2026-11-06']), '02/11 a 03/11, 06/11');
  igual('relatório de outro motorista não cobre', diasSemCobertura_('2026-11-02', '2026-11-03', intervalosCobertos_([{ filtros: 'Motorista: 2.030 - FULANO | Data de cadastro de 01/11/2026 até 10/11/2026' }], carlao[0])).length, 2);
  igual('relatório sem filtro de motorista cobre', diasSemCobertura_('2026-11-02', '2026-11-03', intervalosCobertos_([{ filtros: 'Empresas: 1 - SIA | Data de cadastro de 01/11/2026 até 10/11/2026' }], carlao[0])).length, 0);

  // Semana completa importada: 5 manifestos que somam R$ 5.030.
  var impSemana = [{ filtros: 'Data de cadastro de 26/10/2026 até 10/11/2026' }];
  var semana = [
    man(1, '02/11/2026 08:00:00', '03/11/2026 09:00:00', 1006), man(2, '03/11/2026 08:00:00', '04/11/2026 09:00:00', 1006),
    man(3, '04/11/2026 08:00:00', '05/11/2026 09:00:00', 1006), man(4, '05/11/2026 08:00:00', '06/11/2026 09:00:00', 1006),
    man(5, '07/11/2026 09:44:06', '09/11/2026 09:38:14', 1006), man(6, '03/11/2026 10:00:00', '', null, 'Cancelado')
  ];
  var c2 = conferirNota(nf13, semana, carlao, impSemana);
  igual('NF bate com a semana', [c2.status, c2.total, c2.diferenca, c2.qtd, c2.cancelados], ['CONFERE', 5030, 0, 5, 1]);
  var tardio = semana.slice(); tardio[4] = man(5, '07/11/2026 09:44:06', '10/11/2026 09:38:14', 1006);
  var c3 = conferirNota(Object.assign({}, nf13, { valor: 4024 }), tardio, carlao, impSemana);
  igual('NF bate só até a emissão', [c3.status, c3.totalNaEmissao, c3.depoisDaEmissao], ['CONFERE_NA_EMISSAO', 4024, 1]);
  igual('NF maior que os manifestos', [conferirNota(Object.assign({}, nf13, { valor: 5100 }), semana, carlao, impSemana).status, conferirNota(Object.assign({}, nf13, { valor: 5100 }), semana, carlao, impSemana).diferenca], ['NF_MAIOR', 70]);
  igual('NF menor que os manifestos', conferirNota(Object.assign({}, nf13, { valor: 4000 }), semana, carlao, impSemana).status, 'NF_MENOR');
  igual('NF sem manifestos', conferirNota(nf13, [], carlao, impSemana).status, 'SEM_MANIFESTOS');
  var aberto = semana.slice(); aberto[3] = man(4, '05/11/2026 08:00:00', '', null, 'Em conferência');
  igual('manifesto aberto avisa', conferirNota(Object.assign({}, nf13, { valor: 4024 }), aberto, carlao, impSemana).avisos.some(function (a) { return a.indexOf('ainda não foi baixado') >= 0; }), true);

  // Duplicidade e sobreposição
  var gravada = Object.assign({}, nf13, { chave: 'CARLAO-13' });
  igual('mesma NF duas vezes', validarNotaContraExistentes(Object.assign({}, nf13, { chave: 'CARLAO-13' }), [gravada]).erros.length, 1);
  var outra = normalizarNota({ terceiro: 'Carlão', numero: '14', emissao: '17/11/2026 09:00', valor: '100', inicio: '2026-11-08', fim: '2026-11-14' }).n;
  igual('período sobreposto avisa', validarNotaContraExistentes(outra, [gravada]).avisos.length, 1);

  var texto = (falhas.length ? 'FALHOU ' + falhas.length + ' de ' : '') + (ok + falhas.length) + (falhas.length ? '' : '/' + ok) + ' testes' + (falhas.length ? ':\n  ' + falhas.join('\n  ') : ' OK');
  console.log(texto);
  if (falhas.length) throw new Error(texto);
  return texto;
}
