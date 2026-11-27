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

  // Motorista da casa: fora do cadastro e sem Adicional manual não é gravado nem cria terceiro.
  var bc = function (n, vei, valor) { return { linha: 30 + n, bruto: { empresa: '1 - SIA', manifesto: String(900 + n), cadastro: '10/11/2026 08:00:00', status: 'Baixado', motorista: '5.5' + n + ' - CASA ' + n, adicionalManual: valor, veiculo: vei } }; };
  var rc = { manifestos: [bc(1, 'AAA-1A11', ''), bc(2, 'JHD-6019', ''), bc(3, 'BBB-2B22', '150')], ignoradas: [], totais: null, colunasAusentes: [], periodo: null, filtros: [] };
  var ac = analisarImportacao(rc, [], terceiros);
  igual('casa: ignora só quem não é terceiro e não tem valor', ac.linhas.map(function (l) { return l.situacao; }), ['IGNORADO', 'NOVO', 'NOVO']);
  igual('casa: não grava nem cria terceiro', [ac.resumo.ignorados, ac.gravar.novos.length, ac.gravar.terceirosNovos.map(function (t) { return t.placas; })], [1, 2, ['BBB-2B22']]);
  // Motorista que dirige também para um terceiro: manifesto de placa fora do cadastro e sem valor é da casa.
  var tr = [{ _linha: 2, apelido: 'Roberto', placas: 'TUY8A00', tipo: '', codigos: '31215', nomeSantri: 'ROBERTO', ativo: true }];
  var br = function (n, vei, valor) { return { linha: 40 + n, bruto: { empresa: '1 - SIA', manifesto: String(950 + n), cadastro: '10/11/2026 08:00:00', status: 'Baixado', motorista: '31.215 - ROBERTO', adicionalManual: valor, veiculo: vei } }; };
  var ar = analisarImportacao({ manifestos: [br(1, 'TUY8A00', ''), br(2, 'OVT-3323', ''), br(3, 'OVT-3323', '110')], ignoradas: [], totais: null, colunasAusentes: [], periodo: null, filtros: [] }, [], tr);
  igual('casa: placa fora do cadastro e sem valor, mesmo com motorista conhecido', ar.linhas.map(function (l) { return l.situacao; }), ['NOVO', 'IGNORADO', 'NOVO']);
  // Lista por semana: terceiro vindo de importação antiga e sempre sem frete é da casa e sai da lista; o da aba mensal fica.
  var tc = [{ _linha: 2, apelido: 'Casa', placas: 'AAA-1A11', tipo: '', codigos: '', nomeSantri: '', ativo: true, origem: 'Importação IMP-1' },
            { _linha: 3, apelido: 'Real', placas: 'BBB-2B22', tipo: '', codigos: '', nomeSantri: '', ativo: true, origem: 'Aba NOVEMBRO' }];
  var mc = function (n, vei, valor) { return { chave: '1-' + n, manifesto: n, empresa: '1 - SIA', cadastro: '10/11/2026 08:00:00', status: 'Baixado', semana: '2026-11-09', semanaFim: '2026-11-15', veiculo: vei, motorista: 'X', nomeMotorista: 'X', adicionalManual: valor }; };
  var sc = resumirSemanas([mc(1, 'AAA-1A11', null), mc(2, 'BBB-2B22', null), mc(3, 'BBB-2B22', 100)], tc, '2026-11-09', '2026-11-15', true)[0];
  igual('casa sai da lista, real fica', [sc.linhas.map(function (g) { return g.apelido; }), sc.casaGrupos, sc.casaQtd, sc.qtd], [['Real'], 1, 1, 2]);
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

  // Período de corte: de quinta até a segunda seguinte, pela data de cadastro (não pela semana de segunda a domingo).
  var mp = function (n, cad, valor) { return Object.assign(mc(n, 'BBB-2B22', valor), { cadastro: cad, semana: segundaDaSemana(String(cad).split(' ')[0].split('/').reverse().join('-')) }); };
  var corte = resumirPeriodo([mp(11, '11/11/2026 08:00:00', 100), mp(12, '12/11/2026 08:00:00', 200), mp(13, '16/11/2026 18:00:00', 300), mp(14, '17/11/2026 08:00:00', 400), mp(15, '10/11/2026 23:59:00', 500)], tc, '2026-11-12', '2026-11-16', false);
  igual('corte: de quinta a segunda entra só o que cai nas datas (mesmo cruzando a semana)', [corte.inicio, corte.fim, corte.qtd, corte.total, corte.linhas.map(function (g) { return g.qtd; })], ['2026-11-12', '2026-11-16', 2, 500, [2]]);
  igual('corte: período sem manifesto não quebra', resumirPeriodo([], tc, '2026-11-12', '2026-11-16', true).qtd, 0);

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

  // leitura do texto de uma NFS-e em PDF
  var nfsA = 'PREFEITURA MUNICIPAL\nNOTA FISCAL DE SERVIÇOS ELETRÔNICA - NFS-e\nNúmero da NFS-e: 13\nData e Hora de Emissão: 10/11/2026 08:42:41\nPrestador: CARLOS JOSE GOMES MELO CNPJ 68.646.994/0001-51\nValor dos Serviços R$ 5.030,00\nValor Líquido da NFS-e R$ 5.030,00\nBase de Cálculo 5.030,00';
  var la = lerTextoNota(nfsA);
  igual('PDF NF: número, valor e emissão', [la.numero, la.valor, la.emissao, la.hora, la.cnpj], ['13', '5.030,00', '2026-11-10', '08:42', '68646994000151']);
  var nfsB = 'Número da NFS-e Competência Data e Hora da emissão\n2041 01/11/2026 10/11/2026 08:42:41\nValor Líquido da NFS-e\nR$ 1.250,50';
  var lb = lerTextoNota(nfsB);
  igual('PDF NF: rótulos em linha e valores abaixo', [lb.numero, lb.valor, lb.emissao], ['2041', '1.250,50', '2026-11-10']);
  var nfsC = 'NÚMERO DA NFS-e COMPETÊNCIA DA NFS-e DATA E HORA DA EMISSÃO DA NFS-e\n118 24/11/2026 24/11/2026 11:28:33\nVALOR TOTAL DA NFS-e VALOR DA OPERAÇÃO / SERVIÇO Desconto Incondicionado\nR$ 0,00 R$ 6.355,00 VALOR LÍQUIDO DA NFS-e R$ 6.355,00 Total do IBS/CBS R$ 0,00';
  var lc = lerTextoNota(nfsC);
  igual('PDF NF (OCR de nota nacional): número, valor sem zero, emissão', [lc.numero, lc.valor, lc.emissao, lc.hora], ['118', '6.355,00', '2026-11-24', '11:28']);
  igual('PDF NF: texto vazio não quebra', lerTextoNota('').numero, '');
  igual('PDF NF: terceiro pelo nome no Santri', terceiroNoTexto(nfsA, [{ apelido: 'Carlão', nomeSantri: 'CARLOS JOSE GOMES MELO', ativo: true }, { apelido: 'Outro', nomeSantri: 'FULANO DE TAL', ativo: true }]), 'Carlão');
  igual('PDF NF: nome ambíguo não sugere', terceiroNoTexto(nfsA, [{ apelido: 'Carlão', nomeSantri: 'CARLOS JOSE GOMES MELO' }, { apelido: 'Carlos', nomeSantri: 'CARLOS JOSE GOMES MELO' }]), '');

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

  // NF 118 do Francisco: a nota cobre 175162, 175201, 175296 e 175341; o 175144 já foi pago na nota anterior.
  var fran = [{ apelido: 'Francisco', placas: 'JEU-1045', tipo: 'TRUCK', codigos: '287629', nomeSantri: 'FRANCISCO DAS CHAGAS DE SOUSA SILVA', ativo: true }];
  var mf = function (num, cad, baixa, valor, status) { return { manifesto: num, empresa: '1 - SIA', cadastro: cad, baixa: baixa, status: status || 'Baixado', adicionalManual: valor, veiculo: 'JEU-1045', codMotorista: '287629' }; };
  var mansF = [mf(175144, '16/11/2026 09:15:39', '17/11/2026 11:16:04', 1054), mf(175162, '16/11/2026 15:35:28', '18/11/2026 13:32:10', 1440), mf(175201, '17/11/2026 16:34:57', '18/11/2026 09:00:00', 1570), mf(175296, '20/11/2026 13:23:40', '24/11/2026 11:21:18', 2027), mf(175341, '23/11/2026 17:49:43', '', 1318, 'Definido pelo motorista')];
  var impF = [{ filtros: 'Motorista: 287.629 - X | Empresas: 1 - SIA | Data de cadastro de 01/11/2026 até 24/11/2026' }];
  var nf118 = normalizarNota({ terceiro: 'Francisco', numero: '118', emissao: '24/11/2026 11:28:33', valor: '6.355,00', inicio: '2026-11-16', fim: '2026-11-24' }).n;
  var pagAnt = estadoPagamentos([{ manifesto: 175144, pago: 'Sim', nota: 'FRANCISCO-117', numeroNf: '117', registradoEm: '17/11/2026 12:00:00' }]);
  var cF = conferirNota(nf118, mansF, fran, impF, pagAnt);
  igual('NF 118: sem escolha, já pago fica fora e o resto bate', [cF.status, cF.total, cF.diferenca, cF.qtd, cF.fora], ['CONFERE', 6355, 0, 4, 1]);
  igual('NF 118: o pago aparece marcado na lista', cF.manifestos.filter(function (x) { return x.pago; }).map(function (x) { return [x.manifesto, x.notaPaga, x.incluido]; }), [[175144, '117', false]]);
  var cT = conferirNota(Object.assign({}, nf118, { selecionados: [175144, 175162, 175201, 175296, 175341] }), mansF, fran, impF, pagAnt);
  igual('NF 118: marcar também o já pago passa a somar e avisa pagamento em dobro', [cT.total, cT.diferenca, cT.avisos.some(function (a) { return a.indexOf('já consta') >= 0 || a.indexOf('já constam') >= 0; })], [7409, -1054, true]);
  var cS = conferirNota(Object.assign({}, nf118, { selecionados: [175201, 175296] }), mansF, fran, impF, pagAnt);
  igual('NF 118: só os escolhidos entram', [cS.total, cS.qtd, cS.fora], [3597, 2, 3]);
  var pagDepois = estadoPagamentos([{ manifesto: 175162, pago: 'Sim', nota: 'FRANCISCO-118', numeroNf: '118' }, { manifesto: 175201, pago: 'Sim', nota: 'FRANCISCO-118', numeroNf: '118' }, { manifesto: 175201, pago: 'Não', nota: '' }]);
  igual('pagamento: a última linha vale e a NF lembra o que cobriu', [pagDepois.porManifesto[175201].pago, pagDepois.porManifesto[175162].pago, Object.keys(pagDepois.porNota['FRANCISCO-118']).length], [false, true, 2]);
  var gravadaF = Object.assign({}, nf118, { chave: 'FRANCISCO-118' });
  igual('NF registrada usa os manifestos que ela cobriu', conferirNota(gravadaF, mansF, fran, impF, pagDepois).manifestos.filter(function (x) { return x.conta; }).map(function (x) { return x.manifesto; }), [175162, 175201]);

  var nf118b = normalizarNota({ terceiro: 'Francisco', numero: '118', emissao: '24/11/2026 11:28:33', valor: '6.355,00', inicio: '2026-11-17', fim: '2026-11-24' }).n;
  var cSem = conferirNota(nf118b, mansF, fran, impF, pagAnt);
  igual('período 17/11 a 24/11 sem extras: falta o 175162 (cadastrado dia 16)', [cSem.total, cSem.diferenca], [4915, 1440]);
  var cExtra = conferirNota(Object.assign({}, nf118b, { extras: [175162] }), mansF, fran, impF, pagAnt);
  igual('manifesto pedido pelo número entra mesmo fora do período', [cExtra.status, cExtra.total, cExtra.diferenca], ['CONFERE', 6355, 0]);

  // NF registrada: os manifestos que ela cobriu continuam contando mesmo fora do período gravado (era o "NF menor/maior" na lista)
  var nf118c = Object.assign({}, nf118, { chave: 'FRANCISCO-118', inicio: '2026-11-23', fim: '2026-11-29' });
  var pagReg = estadoPagamentos([175162, 175201, 175296, 175341].map(function (n) { return { manifesto: n, pago: 'Sim', nota: 'FRANCISCO-118', numeroNf: '118' }; }));
  var cReg = conferirNota(nf118c, mansF, fran, impF, pagReg);
  igual('NF registrada com manifestos fora do período gravado continua conferindo', [cReg.status, cReg.total, cReg.diferenca, cReg.qtd], ['CONFERE', 6355, 0, 4]);

  // Duplicidade e sobreposição
  var gravada = Object.assign({}, nf13, { chave: 'CARLAO-13' });
  igual('mesma NF duas vezes', validarNotaContraExistentes(Object.assign({}, nf13, { chave: 'CARLAO-13' }), [gravada]).erros.length, 1);
  var outra = normalizarNota({ terceiro: 'Carlão', numero: '14', emissao: '17/11/2026 09:00', valor: '100', inicio: '2026-11-08', fim: '2026-11-14' }).n;
  igual('período sobreposto avisa', validarNotaContraExistentes(outra, [gravada]).avisos.length, 1);

  // ── Fase 3: frete ──
  igual('tabela entrega', valorDaTabela('ENTREGA', 45, 85), 85);
  igual('tabela tonelada', valorDaTabela('TONELADA', 2025, 90), 182.25);
  igual('tabela noturna é fixa', valorDaTabela('NOTURNA', 3772, 1800), 1800);
  igual('tabela tipo desconhecido', valorDaTabela('XPTO', 10, 5), null);

  var cabF = ['Responsável', 'DATA', 'MÊS', 'PEDIDO', 'PESO', 'Custo por', 'TIPO', 'VALOR', 'MANIFESTO', 'Motorista', '', 'Valor Pago', 'Extra Manual', 'Motivo'];
  var origem = [
    [',', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    cabF,
    ['', '2026-11-02', 'nov.', 6001, 2000, 90, 'TONELADA', 180, 200001, 'Carlão', '', 1000, '', ''],
    ['', '2026-11-02', 'nov.', 6002, 45, 85, 'ENTREGA', 85, 200001, 'Carlão', '', '', '', ''],
    ['', '2026-11-03', 'nov.', 6003, 10, 85, 'ENTREGA', 85, 200002, 'Ismael', '', 85, '', ''],
    ['', '', '', '', '', '', '', '', 200003, '', '', '', '', ''],
    ['', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ['', '2026-11-03', 'nov.', 6003, 10, 85, 'ENTREGA', 85, 200002, 'Ismael', '', '', '', '']
  ];
  var lf = interpretarOrigemFrete(origem);
  igual('frete: linhas lidas', lf.linhas.length, 4);
  igual('frete: reservada não conta', [lf.reservadas, lf.ignoradas], [1, 0]);
  igual('frete: linha na origem', lf.linhas[0].linhaOrigem, 3);
  igual('frete: chave repetida ganha ocorrência', lf.linhas[2].chave + ' ' + lf.linhas[3].chave, '200002|6003|1 200002|6003|2');
  var comPonto = interpretarOrigemFrete([cabF, ['', '2026-11-19', 'nov.', '6.699.304', 500, 150, 'ENTREGA', 150, '175.259', 'Nivaldo', '', 150, '', '']]);
  igual('frete: manifesto e pedido escritos com ponto de milhar não são descartados', [comPonto.linhas.length, comPonto.ignoradas, comPonto.linhas[0] && comPonto.linhas[0].manifesto, comPonto.linhas[0] && comPonto.linhas[0].pedido], [1, 0, 175259, '6699304']);
  var janela = interpretarOrigemFrete(origem, '2026-11-03');
  igual('frete: janela de datas lê só o período pedido', [janela.linhas.length, janela.foraDaJanela], [2, 2]);
  var gravadas = interpretarOrigemFrete(origem).linhas.map(function (l, i) { return Object.assign({}, l, { _linha: i + 2, situacao: 'Ativo', primeiraLeitura: 'x', ultimaLeitura: 'x', alteradoEm: '', sincronizacao: 'S0' }); });
  var rj = aplicarSincronizacaoFrete(janela.linhas, gravadas, { id: 'S1', quando: 'q', usuario: 't' }, '2026-11-03');
  igual('frete: sincronização do mês não remove o que é anterior à janela', [rj.resumo.removidas, rj.finais.filter(function (f) { return f.situacao === 'Removido'; }).length], [0, 0]);
  lanca('frete: layout mudou', function () { interpretarOrigemFrete([['A', 'B'], [1, 2]]); }, 'não tem as colunas');

  var meta = function (id) { return { id: id, quando: '18/11/2026 10:00:00', usuario: 't' }; };
  var s1 = aplicarSincronizacaoFrete(lf.linhas, [], meta('S1'));
  igual('sync inicial: tudo novo, sem trilha', [s1.resumo.novos, s1.resumo.baseInicial, s1.hist.length], [4, true, 0]);
  var gravadas = s1.finais.map(function (f, i) { return Object.assign({}, f, { _linha: i + 2 }); });
  var s2 = aplicarSincronizacaoFrete(lf.linhas, gravadas, meta('S2'));
  igual('sync igual não muda nada', [s2.resumo.mudou, s2.resumo.iguais, s2.hist.length], [false, 4, 0]);
  var alt = JSON.parse(JSON.stringify(lf.linhas)); alt[0].valorPago = 1100; alt[1].motivo = 'noturna'; alt.splice(2, 1);
  alt.push({ manifesto: 200004, pedido: '7001', data: '2026-11-04', peso: 5, custo: 100, tipo: 'ENTREGA', valor: 100, valorPago: 100, linhaOrigem: 20, chave: '200004|7001|1' });
  var s3 = aplicarSincronizacaoFrete(alt, gravadas, meta('S3'));
  igual('sync: contagens', [s3.resumo.alteradas, s3.resumo.removidas, s3.resumo.novos], [2, 1, 1]);
  igual('sync: trilha com antes e depois', s3.hist.filter(function (h) { return h.evento === 'ALTERADO'; }).map(function (h) { return [h.campo, h.de, h.para]; }),
    [['Valor pago', '1000', '1100'], ['Motivo', '(vazio)', 'noturna']]);
  igual('sync: removido fica marcado, não some', s3.finais.filter(function (f) { return f.situacao === 'Removido'; }).map(function (f) { return f.chave; }), ['200002|6003|1']);
  igual('sync: preserva a primeira leitura', s3.finais[0].primeiraLeitura, '18/11/2026 10:00:00');
  var gravadas3 = s3.finais.map(function (f, i) { return Object.assign({}, f, { _linha: i + 2 }); });
  igual('sync: reaparece', aplicarSincronizacaoFrete(lf.linhas.concat([alt[alt.length - 1]]), gravadas3, meta('S4')).hist.some(function (h) { return h.evento === 'REAPARECEU'; }), true);

  // auditoria de um manifesto
  var mS = function (v, st) { return { manifesto: 200001, status: st || 'Baixado', adicionalManual: v, cadastro: '02/11/2026 08:00:00', nomeMotorista: 'CARLOS', motorista: '1 - CARLOS', qtdEntregas: 2, semana: '2026-11-02' }; };
  var fl = function (o) { return Object.assign({ manifesto: 200001, pedido: '1', data: '2026-11-02', tipo: 'ENTREGA', custo: 85, peso: 10, valor: 85, motorista: 'Carlão', valorPago: null, extra: null, motivo: '' }, o); };
  var ctxF = { tolerancia: 10, pedidoEmOutros: {}, terceiro: { apelido: 'Carlão', nomeSantri: 'CARLOS' }, baseCobre: true };
  var linhas2 = [fl({ pedido: '1', tipo: 'TONELADA', peso: 2000, custo: 90, valor: 180, valorPago: 270 }), fl({ pedido: '2', valor: 85 })];
  igual('frete: arredondamento confere', [auditarManifestoFrete(mS(270), linhas2, ctxF).status, auditarManifestoFrete(mS(270), linhas2, ctxF).residual], ['OK', 5]);
  var a1f = auditarManifestoFrete(mS(270), [fl({ valorPago: 270, tipo: 'ENTREGA', valor: 85 }), fl({ pedido: '2', valor: 85 })], ctxF);
  igual('frete: acréscimo sem motivo', [a1f.status, a1f.nivel, a1f.acrescimo], ['ACRESCIMO_SEM_MOTIVO', 'erro', 100]);
  var a2f = auditarManifestoFrete(mS(270), [fl({ valorPago: 270, extra: 100, motivo: 'FORA DE ROTA' }), fl({ pedido: '2', valor: 85 })], ctxF);
  igual('frete: acréscimo justificado', [a2f.status, a2f.nivel], ['ACRESCIMO_JUSTIFICADO', 'ok']);
  var a3f = auditarManifestoFrete(mS(270), [fl({ valorPago: 270, motivo: 'combinado' }), fl({ pedido: '2', valor: 85 })], ctxF);
  igual('frete: só motivo escrito', [a3f.status, a3f.nivel], ['ACRESCIMO_COM_MOTIVO', 'aviso']);
  igual('frete: valor diverge do Santri', [auditarManifestoFrete(mS(300), linhas2, ctxF).status, auditarManifestoFrete(mS(300), linhas2, ctxF).nivel], ['VALOR_DIVERGENTE', 'erro']);
  igual('frete: baixado sem frete', auditarManifestoFrete(mS(270), [], ctxF).status, 'SEM_FRETE');
  igual('frete: aberto com valor e sem frete é só aviso', auditarManifestoFrete(mS(150, 'Em conferência'), [], ctxF).nivel, 'aviso');
  igual('frete: sem valor e sem frete não há o que conferir', [auditarManifestoFrete(mS(null), [], ctxF).status, auditarManifestoFrete(mS(null, 'Em conferência'), [], ctxF).status], ['SEM_FRETE_A_PAGAR', 'SEM_FRETE_A_PAGAR']);
  igual('frete: cancelado sem frete não é "frete não lançado"', [auditarManifestoFrete(mS(150, 'Cancelado'), [], ctxF).status, auditarManifestoFrete(mS(150, 'Cancelado'), [], ctxF).nivel], ['CANCELADO_SEM_FRETE', 'neutro']);
  // Valor da tabela vazio na planilha: usa o cálculo, em vez de contar zero e inventar acréscimo.
  var sv = auditarManifestoFrete(mS(100), [fl({ pedido: '1', valor: null, custo: 100, valorPago: 100 })], ctxF);
  igual('frete: pedido sem VALOR usa o cálculo', [sv.tabela, sv.status, sv.acrescimo, sv.achados.map(function (a) { return a.codigo; }).filter(function (c) { return c !== 'ENTREGAS_DIVERGEM'; })], [100, 'OK', 0, ['TABELA_AUSENTE']]);
  // Motivo de enchimento não justifica.
  igual('motivo: "-" e "ok" não valem, texto de verdade vale', [temMotivo_('-'), temMotivo_('.'), temMotivo_('0'), temMotivo_('ok'), temMotivo_(''), temMotivo_('escada 3º andar'), temMotivo_('Fora de rota')], [false, false, false, false, false, true, true]);

  igual('frete: só na planilha, base cobre', auditarManifestoFrete(null, linhas2, ctxF).status, 'SEM_SANTRI');
  igual('frete: só na planilha, base não cobre', auditarManifestoFrete(null, linhas2, Object.assign({}, ctxF, { baseCobre: false })).status, 'FORA_DA_BASE');
  igual('frete: cancelado com pagamento', auditarManifestoFrete(mS(0, 'Cancelado'), linhas2, ctxF).status, 'CANCELADO_COM_PAGAMENTO');
  igual('frete: pago abaixo da tabela', auditarManifestoFrete(mS(100), [fl({ valorPago: 100 }), fl({ pedido: '2', valor: 85 })], ctxF).status, 'PAGO_A_MENOS');
  igual('frete: tabela que não bate com o cálculo', auditarManifestoFrete(mS(null), [fl({ tipo: 'TONELADA', peso: 1000, custo: 90, valor: 50, valorPago: 50 })], ctxF).achados.some(function (a) { return a.codigo === 'TABELA_DIVERGE'; }), true);
  var fr = function (man, resp, ln, ped) { return { manifesto: man, pedido: ped, data: '2026-11-09', tipo: 'ENTREGA', custo: 95, peso: 100, valor: 95, motivo: '', responsavel: resp, linhaOrigem: ln, situacao: 'Ativo' }; };
  var lp = listarPedidosFrete([fr(1, '', 12, 'b'), fr(1, 'Joao Paulo', 11, 'a'), fr(2, '', 13, 'c'), fr(3, 'Lucas', 14, 'd'), fr(3, '', 15, 'e')], {}, '2026-11-01', '2026-11-30');
  igual('frete: responsável vale para o manifesto todo', lp.map(function (r) { return r.responsavel; }), ['Joao Paulo', 'Joao Paulo', '', 'Lucas', 'Lucas']);
  igual('frete: motivos agrupados', [categoriaDoMotivo('entrega fora de rota').id, categoriaDoMotivo('motoboy').id, categoriaDoMotivo('').id, categoriaDoMotivo('xyz').id], ['ROTA', 'MOTOBOY', 'SEM_MOTIVO', 'OUTROS']);

  // auditoria do período: 3 manifestos do Santri, 1 só na planilha de frete
  var baseF = [Object.assign(mS(1000), { chave: '1-200001', veiculo: 'AAA-0001', codMotorista: '1' }),
    Object.assign(mS(85), { chave: '1-200002', manifesto: 200002, veiculo: 'AAA-0001', codMotorista: '1' }),
    Object.assign(mS(500), { chave: '1-200003', manifesto: 200003, veiculo: 'AAA-0001', codMotorista: '1' })];
  var fretesF = lf.linhas.map(function (l) { return Object.assign({}, l, { situacao: 'Ativo' }); }).filter(function (l) { return l.chave !== '200002|6003|2'; });
  fretesF.push({ manifesto: 200009, pedido: '9', data: '2026-11-04', tipo: 'ENTREGA', custo: 85, peso: 1, valor: 85, valorPago: 85, situacao: 'Ativo', motorista: 'Ismael', linhaOrigem: 30 });
  fretesF.push({ manifesto: 200001, pedido: '9', data: '2026-11-04', tipo: 'ENTREGA', custo: 85, peso: 1, valor: 85, valorPago: null, situacao: 'Ativo', motorista: 'Carlão', linhaOrigem: 31, chave: '200001|9|1' });
  var per = auditarFretePeriodo(baseF, fretesF, [{ apelido: 'Carlão', placas: 'AAA-0001', codigos: '1', nomeSantri: 'CARLOS', ativo: true }], [{ filtros: 'Data de cadastro de 01/11/2026 até 30/11/2026' }], '2026-11-02', '2026-11-08');
  igual('período: manifestos auditados', per.resumo.manifestos, 4);
  igual('período: status por manifesto', per.itens.map(function (i) { return i.manifesto + ':' + i.status; }).sort(), ['200001:ACRESCIMO_SEM_MOTIVO', '200002:OK', '200003:SEM_FRETE', '200009:SEM_SANTRI']);
  igual('período: pedido repetido entre manifestos é achado', per.itens.length > 0 && auditarManifestoFrete(baseF[0], fretesF.filter(function (l) { return l.manifesto === 200001; }), { pedidoEmOutros: { '9': [200009] }, baseCobre: true }).achados.some(function (a) { return a.codigo === 'PEDIDO_EM_OUTRO_MANIFESTO'; }), true);
  igual('período: acréscimo total', [per.resumo.acrescimo, per.resumo.acrescimoSemMotivo, per.resumo.valorPago, per.resumo.erros], [650, 650, 1170, 2]);

  // ── tarifa por pedido (tonelada R$ 110; entrega R$ 95 a R$ 150; acima da base exige motivo) ──
  var pd = function (o) { return avaliarPedidoFrete(Object.assign({ data: '2026-11-10', tipo: 'ENTREGA', custo: 95, peso: 100, valor: 95, motivo: '' }, o)); };
  igual('tarifa: vigência', [tarifaVigente('2026-08-31'), tarifaVigente('2026-09-01').tonelada], [null, 110]);
  igual('tarifa: tonelada na tabela', pd({ tipo: 'TONELADA', custo: 110, peso: 2000, valor: 220 }).situacao, 'NA_TABELA');
  igual('tarifa: entrega na base', pd({}).situacao, 'NA_TABELA');
  igual('tarifa: entrega acima da base sem motivo', [pd({ custo: 120, valor: 120 }).situacao, pd({ custo: 120, valor: 120 }).nivel, pd({ custo: 120, valor: 120 }).excesso], ['SEM_JUSTIFICATIVA', 'erro', 25]);
  igual('tarifa: entrega acima da base com motivo', [pd({ custo: 120, valor: 120, motivo: 'fora de rota' }).situacao, pd({ custo: 120, valor: 120, motivo: 'fora de rota' }).nivel], ['JUSTIFICADO', 'ok']);
  igual('tarifa: entrega acima do teto', pd({ custo: 160, valor: 160, motivo: 'distância' }).situacao, 'ACIMA_DO_TETO');
  igual('tarifa: entrega no teto', pd({ custo: 150, valor: 150 }).situacao, 'SEM_JUSTIFICATIVA');
  igual('tarifa: entrega abaixo da base', pd({ custo: 55, valor: 55 }).situacao, 'ABAIXO_DA_BASE');
  // motoboy: mínimo de R$ 55 por entrega (coluna Motorista da planilha de frete = "MOTOBOY")
  var pm = function (o) { return pd(Object.assign({ motorista: 'MOTOBOY', custo: 55, valor: 55 }, o)); };
  igual('motoboy: R$ 55 é o mínimo e está na tabela', [pm().situacao, pm().nivel], ['NA_TABELA', 'ok']);
  igual('motoboy: abaixo do mínimo pede revisão', [pm({ custo: 45, valor: 45 }).situacao, pm({ custo: 45, valor: 45 }).nivel], ['MOTOBOY_ABAIXO_DO_MINIMO', 'aviso']);
  igual('motoboy: acima do mínimo não exige motivo', [pm({ custo: 60, valor: 60 }).situacao, pm({ custo: 60, valor: 60 }).nivel], ['MOTOBOY_ACIMA_DO_MINIMO', 'neutro']);
  igual('motoboy: acima do mínimo com motivo fica justificado', pm({ custo: 60, valor: 60, motivo: 'escada' }).situacao, 'JUSTIFICADO');
  igual('motoboy: o teto de R$ 150 continua valendo', pm({ custo: 160, valor: 160 }).situacao, 'ACIMA_DO_TETO');
  igual('motoboy: reconhece "Moto Boy" e não confunde com outro motorista', [ehMotoboy_({ motorista: 'Moto Boy' }), ehMotoboy_({ motorista: 'Carlão' }), ehMotoboy_({ motorista: '' })], [true, false, false]);
  igual('motoboy: tonelada de motoboy segue a regra da tonelada', pm({ tipo: 'TONELADA', custo: 110, peso: 1000, valor: 110 }).situacao, 'NA_TABELA');
  igual('motoboy: antes da vigência não julga', pm({ data: '2026-08-01', custo: 45, valor: 45 }).situacao, 'SEM_TARIFA');
  var am = auditarManifestoFrete(mS(45), [fl({ motorista: 'MOTOBOY', custo: 45, valor: 45, valorPago: 45 })], ctxF);
  igual('motoboy: pedido abaixo do mínimo vira aviso do manifesto', [am.status, am.nivel, am.pedidos[0].alertas.length], ['MOTOBOY_ABAIXO_DO_MINIMO', 'aviso', 1]);
  igual('tarifa: tonelada fora da tarifa, em reais', [pd({ tipo: 'TONELADA', custo: 120, peso: 2000, valor: 240 }).situacao, pd({ tipo: 'TONELADA', custo: 120, peso: 2000, valor: 240 }).excesso], ['SEM_JUSTIFICATIVA', 20]);
  igual('tarifa: noturna é especial', pd({ tipo: 'NOTURNA', custo: 1800, valor: 1800 }).situacao, 'ESPECIAL');
  igual('tarifa: antes da vigência não julga', pd({ data: '2026-08-15', custo: 120, valor: 120 }).situacao, 'SEM_TARIFA');
  igual('tarifa: sem custo', pd({ custo: null }).situacao, 'SEM_CUSTO');
  igual('tarifa: VALOR vazio usa o cálculo no excesso', pd({ custo: 120, valor: null, motivo: '' }).excesso, 25);
  igual('motivo vazio de enchimento = sem justificativa', [pd({ custo: 120, valor: 120, motivo: '-' }).situacao, pd({ custo: 120, valor: 120, motivo: 'escada' }).situacao], ['SEM_JUSTIFICATIVA', 'JUSTIFICADO']);
  var pl = listarPedidosFrete([
    { manifesto: 1, pedido: '10', data: '2026-11-10', tipo: 'ENTREGA', custo: 120, peso: 5, valor: 120, motivo: 'escada', situacao: 'Ativo', linhaOrigem: 5, motorista: 'X' },
    { manifesto: 1, pedido: '11', data: '2026-11-10', tipo: 'TONELADA', custo: 110, peso: 1000, valor: 110, motivo: '', situacao: 'Ativo', linhaOrigem: 6, motorista: 'X' },
    { manifesto: 2, pedido: '12', data: '2026-10-01', tipo: 'ENTREGA', custo: 95, peso: 5, valor: 95, motivo: '', situacao: 'Ativo', linhaOrigem: 7 },
    { manifesto: 3, pedido: '13', data: '2026-11-10', tipo: 'ENTREGA', custo: 95, peso: 5, valor: 95, motivo: '', situacao: 'Removido', linhaOrigem: 8 }
  ], { 1: { terceiro: 'Carlão', rotulo: 'Confere', nivel: 'ok' } }, '2026-11-01', '2026-11-30');
  igual('planilha de pedidos: filtra período e removidos', pl.map(function (x) { return x.pedido; }), ['10', '11']);
  igual('planilha de pedidos: terceiro e categoria', [pl[0].terceiro, pl[0].categoria, pl[0].situacao, pl[0].statusManifesto], ['Carlão', 'Escada / andar / vão', 'JUSTIFICADO', 'Confere']);

  // ── nomes das classificações e casos de duplicidade ──
  var codigosUsados = ['TABELA_AUSENTE', 'CANCELADO_SEM_FRETE', 'SEM_FRETE_A_PAGAR', 'SEM_FRETE', 'SEM_SANTRI', 'FORA_DA_BASE', 'PEDIDO_REPETIDO', 'PAGAMENTO_DIVIDIDO', 'VALOR_PAGO_MULTIPLO', 'SEM_VALOR_PAGO', 'CANCELADO_COM_PAGAMENTO', 'VALOR_DIVERGENTE', 'ARREDONDAMENTO',
    'ACRESCIMO_JUSTIFICADO', 'ACRESCIMO_COM_MOTIVO', 'ACRESCIMO_SEM_MOTIVO', 'PAGO_A_MENOS', 'TABELA_DIVERGE', 'PEDIDO_EM_OUTRO_MANIFESTO', 'EXTRA_SEM_MOTIVO', 'ENTREGAS_DIVERGEM', 'MOTORISTA_DIVERGE', 'DATA_DIVERGE', 'MANIFESTO_SUSPEITO', 'OK'];
  igual('toda classificação tem nome e explicação', codigosUsados.filter(function (c) { return !ROTULOS_FRETE[c] || !ROTULOS_FRETE[c].rotulo || !ROTULOS_FRETE[c].explicacao || /^[A-Z_]+$/.test(ROTULOS_FRETE[c].rotulo); }), []);
  igual('nenhum achado sai com o código no lugar do nome', auditarManifestoFrete(null, [fl({ valorPago: 100 }), fl({ pedido: '2', manifesto: 5 })], ctxF).achados.every(function (a) { return a.rotulo && !/^[A-Z_]+$/.test(a.rotulo); }), true);

  // Caso real (manifesto 174903): os mesmos pedidos lançados duas vezes, com Valor Pago em duas linhas.
  var dobro = [fl({ pedido: '1', valor: 100, custo: 100, valorPago: 150 }), fl({ pedido: '2', valor: 50, custo: 50, custo: 50 }), fl({ pedido: '1', valor: 100, custo: 100, valorPago: 150 }), fl({ pedido: '2', valor: 50, custo: 50, custo: 50 })];
  var ad = auditarManifestoFrete(mS(null), dobro, ctxF);
  igual('duplicidade: pedido repetido no mesmo manifesto', [ad.status, ad.nivel, ad.valorRepetido, ad.tabela], ['PEDIDO_REPETIDO', 'erro', 150, 150]);
  igual('duplicidade: não confunde com "valor pago múltiplo"', ad.achados.some(function (a) { return a.codigo === 'VALOR_PAGO_MULTIPLO'; }), false);
  igual('pagamento dividido (soma bate com a tabela)', auditarManifestoFrete(mS(150), [fl({ pedido: '1', valor: 100, custo: 100, valorPago: 60 }), fl({ pedido: '2', valor: 50, custo: 50, valorPago: 90 })], ctxF).status, 'OK');
  igual('valor pago em duas linhas que não fecha', auditarManifestoFrete(mS(null), [fl({ pedido: '1', valor: 100, custo: 100, valorPago: 200 }), fl({ pedido: '2', valor: 50, custo: 50, valorPago: 200 })], ctxF).achados.some(function (a) { return a.codigo === 'VALOR_PAGO_MULTIPLO'; }), true);

  igual('duplicidade: o valor a mais não vira segundo problema', ad.achados.filter(function (a) { return /^ACRESCIMO/.test(a.codigo); }).every(function (a) { return a.nivel === 'info'; }), true);

  // ── página do terceiro ──
  var mT = function (n, status, valor, extra) { return Object.assign({ manifesto: n, status: status, valor: valor, entregas: 5, enderecos: 4, veiculo: 'ABC1D23', cadastro: '10/11/2026 08:00:00' }, extra || {}); };
  var grupoT = function (ms, extra) {
    var validos = ms.filter(function (m) { return m.status !== 'Cancelado'; });
    return Object.assign({ chave: 't|0', apelido: 'FULANO', cadastrado: true, tipo: 'TRUCK', placas: ['ABC1D23'], motoristas: ['FULANO'], qtd: ms.length, cancelados: ms.length - validos.length,
      valor: validos.reduce(function (t, m) { return t + (m.valor || 0); }, 0), abertos: validos.filter(function (m) { return m.status !== 'Baixado'; }).length, semValor: 0, manifestos: ms }, extra || {});
  };
  var semT = function (inicio, g) { return { inicio: inicio, fim: somarDias(inicio, 6), linhas: g ? [g] : [] }; };
  var histT = [semT('2026-10-19', grupoT([mT(1, 'Baixado', 1000, { cadastro: '20/10/2026 08:00:00' })])), semT('2026-10-26', grupoT([mT(2, 'Baixado', 1000, { cadastro: '27/10/2026 08:00:00' })])), semT('2026-11-02', null)];
  var okT = montarAuditoriaTerceiro(histT.concat([semT('2026-11-09', grupoT([mT(3, 'Baixado', 1000), mT(4, 'Baixado', 100)]))]), 't|0', null, []);
  igual('terceiro: valor, entregas e média', [okT.resumo.valor, okT.resumo.entregas, okT.comparativo.mediaValor, okT.comparativo.semanasBase], [1100, 10, 1000, 2]);
  igual('terceiro: calendário soma entregas por dia (sem cancelados) e o histórico segue com 9 semanas',
    [okT.calendario.dias, okT.calendario.totalEntregas, okT.calendario.maxEntregas, okT.calendario.inicio, okT.historico.length],
    [[{ d: '2026-10-20', entregas: 5, manifestos: 1 }, { d: '2026-10-27', entregas: 5, manifestos: 1 }, { d: '2026-11-10', entregas: 10, manifestos: 2 }], 20, 10, '2026-10-19', 4]);
  igual('terceiro: sem frete configurado não inventa conferência', [okT.frete, okT.manifestos[0].frete], [null, null]);
  igual('terceiro: sem NF vira informação, não problema', okT.pontos.map(function (p) { return p.nivel + ':' + p.titulo; }), ['info:Sem nota fiscal registrada']);
  var corteT = montarAuditoriaTerceiro(histT.concat([Object.assign(semT('2026-11-12', grupoT([mT(3, 'Baixado', 1000)])), { fim: '2026-11-16' })]), 't|0', null, [], { personalizado: true });
  igual('terceiro: período de corte vem marcado e não compara com a média semanal', [corteT.semana.personalizado, corteT.semana.fim, corteT.comparativo.variacao, corteT.pontos.some(function (p) { return /fora do padrão/.test(p.titulo); })], [true, '2026-11-16', null, false]);
  igual('terceiro: sem manifestos na semana devolve nulo', montarAuditoriaTerceiro(histT, 't|0', null, []), null);
  var altoT = montarAuditoriaTerceiro(histT.slice(0, 2).concat([semT('2026-11-09', grupoT([mT(3, 'Baixado', 2000), mT(4, 'Em conferência', null)]))]), 't|0', null, [{ numero: '9', valor: 500, inicio: '2026-11-09', fim: '2026-11-15', conferencia: { status: 'NF_MAIOR', resumo: 'A NF cobra mais.' } }]);
  igual('terceiro: variação, em aberto e NF que não bate', [altoT.comparativo.variacao, altoT.pontos.some(function (p) { return /em aberto/.test(p.titulo); }), altoT.pontos.some(function (p) { return p.nivel === 'erro' && /NF 9/.test(p.titulo); }), altoT.veredito.nivel], [100, true, true, 'erro']);
  igual('terceiro: em aberto aponta para os manifestos da lista; NF ausente leva ao registro',
    [altoT.pontos.filter(function (p) { return /em aberto/.test(p.titulo); })[0].acao, okT.pontos[0].acao.tipo, okT.pontos[0].acao.terceiro],
    [{ tipo: 'filtro', manifestos: [4], rotulo: 'Ver na lista' }, 'registrarNota', 'FULANO']);
  var audT = { itens: [{ manifesto: 3, noSantri: true, status: 'ACRESCIMO_SEM_MOTIVO', rotulo: 'Acréscimo sem motivo', nivel: 'erro', resumo: 'x', tabela: 900, valorPago: 1000, valorSantri: 1000, acrescimo: 100, qtdPedidos: 2, residual: 100 }] };
  var frT = montarAuditoriaTerceiro([semT('2026-11-09', grupoT([mT(3, 'Baixado', 1000)]))], 't|0', audT, []);
  igual('terceiro: problema de frete leva direto ao dossiê do manifesto', frT.pontos.filter(function (p) { return p.titulo === 'Acréscimo sem motivo'; })[0].acao, { tipo: 'dossie', manifestos: [3], rotulo: 'Abrir o manifesto' });
  igual('terceiro: frete somado e acréscimo sem motivo vira problema', [frT.frete.valorPago, frT.frete.acrescimoSemMotivo, frT.manifestos[0].frete.rotulo, frT.pontos.some(function (p) { return p.titulo === 'Acréscimo sem motivo'; })], [1000, 100, 'Acréscimo sem motivo', true]);

  // ── análise de motoboy ──
  var cabM = ['Empresa', 'Manifesto', 'Data de cadastro', 'Status', 'Data de baixa', 'Motorista', '', 'Adicional manual', 'Veículo', 'Quantidade de entregas'];
  var cabE = ['Entrega', 'Número nota', 'Cliente', 'Tipo retorno', 'Pedido', 'Peso', 'Rota', 'Logradouro', 'Bairro', 'Cidade', 'Estado'];
  var linMoto = [
    ['Santri', '', 'Emitido em 23/11/2026 11:25:15'], cabM,
    ['1 - SIA', '900001', '17/11/2026 12:35:10', 'Baixado', '', '479.261 - VERTEX BRASIL', '', '165', 'AAA1A11', '3'], cabE,
    ['1001', '501', '275.037 - HOSPITAL', 'Aberto', '6.696.744', '19,67', 'NORTE', 'SETOR SHLN', 'ASA NORTE', 'BRASILIA', 'DF'], ['', 'Produto', 'Nome'],
    ['1002', '502', '9 - CLIENTE B', 'Aberto', '6696728', '26', 'NORTE', 'QUADRA 1', 'ASA NORTE', 'BRASILIA', 'DF'],
    ['1003', '503', '9 - CLIENTE C', 'Aberto', '6696999', '4', 'SUL', 'QUADRA 2', 'GUARA', 'BRASILIA', 'DF'],
    ['1 - SIA', '900002', '17/11/2026 13:00:00', 'Baixado', '', '777 - CARLAO', '', '500', 'BBB2B22', '1'], cabE,
    ['1004', '504', '9 - CLIENTE D', 'Aberto', '6600000', '10', 'SUL', 'QUADRA 3', 'GUARA', 'BRASILIA', 'DF'],
    ['TOTAL GERAL']
  ].map(function (l, i) { l.linha = i + 1; return l; });
  var relM = interpretarEntregasMotoboy(linMoto);
  igual('motoboy: fica só com o motorista de código cadastrado e conta os outros', [relM.manifestos.length, relM.outrosManifestos, relM.entregas.length, relM.emitido], [1, 1, 3, '23/11/2026 11:25:15']);
  igual('motoboy: entrega com local, pedido normalizado e manifesto', [relM.entregas[0].pedido, relM.entregas[0].manifesto, relM.entregas[0].bairro, relM.entregas[0].rota, relM.entregas[0].peso], ['6696744', 900001, 'ASA NORTE', 'NORTE', 19.67]);
  var frM = [
    { manifesto: 900001, pedido: '6696744', data: '2026-11-17', tipo: 'ENTREGA', custo: 55, valor: 55, valorPago: 110, motorista: 'MOTOBOY', linhaOrigem: 10, situacao: 'Ativo' },
    { manifesto: 900001, pedido: '6696999', data: '2026-11-17', tipo: 'ENTREGA', custo: 40, valor: 40, valorPago: null, motorista: 'MOTOBOY', linhaOrigem: 11, situacao: 'Ativo' },
    { manifesto: 900050, pedido: '6696728', data: '2026-11-17', tipo: 'ENTREGA', custo: 95, valor: 95, valorPago: 95, motorista: 'Fulano', linhaOrigem: 12, situacao: 'Ativo' },
    { manifesto: 900001, pedido: '6611111', data: '2026-11-17', tipo: 'ENTREGA', custo: 55, valor: 55, valorPago: null, motorista: 'MOTOBOY', linhaOrigem: 13, situacao: 'Ativo' },
    { manifesto: 900060, pedido: '6622222', data: '2026-11-18', tipo: 'ENTREGA', custo: 55, valor: 55, valorPago: 55, motorista: 'MOTOBOY', linhaOrigem: 14, situacao: 'Ativo' },
    { manifesto: 900061, pedido: '6633333', data: '2026-11-18', tipo: 'ENTREGA', custo: 95, valor: 95, valorPago: 95, motorista: 'Fulano', linhaOrigem: 15, situacao: 'Ativo' },
    { manifesto: 900001, pedido: '6644444', data: '2026-11-17', tipo: 'ENTREGA', custo: 55, valor: 55, valorPago: null, motorista: 'MOTOBOY', linhaOrigem: 16, situacao: 'Removido' }
  ];
  var cruzM = cruzarMotoboyComFrete(relM, frM);
  var linAg = linMoto.slice(0, 5).concat([['1005', '501', '275.037 - HOSPITAL', 'Retorno Total', '6.696.744', '0,5', 'NORTE', 'SETOR SHLN', 'ASA NORTE', 'BRASILIA', 'DF']]).map(function (l, i) { l.linha = i + 1; return l; });
  var cruzAg = cruzarMotoboyComFrete(interpretarEntregasMotoboy(linAg), []);
  igual('motoboy: partes do mesmo pedido viram uma linha só, com peso somado e retorno sinalizado', [cruzAg.entregas.length, cruzAg.resumo.linhasSantri, cruzAg.entregas[0].linhasSantri, cruzAg.entregas[0].peso, cruzAg.entregas[0].temRetorno, cruzAg.resumo.comRetorno], [1, 2, 2, 20.17, true, 1]);
  igual('motoboy: com frete, em outro manifesto e sem frete', cruzM.entregas.map(function (e) { return e.status; }), ['COM_FRETE', 'OUTRO_MANIFESTO', 'COM_FRETE']);
  igual('motoboy: pedido em outro manifesto diz qual', cruzM.entregas[1].manifestosFrete, [900050]);
  igual('motoboy: custo, tarifa e a abaixo do mínimo de R$ 55', [cruzM.entregas[0].custo, cruzM.entregas[0].situacaoTarifa, cruzM.entregas[2].situacaoTarifa], [55, 'NA_TABELA', 'MOTOBOY_ABAIXO_DO_MINIMO']);
  igual('motoboy: manifesto soma o frete pago e compara com o Adicional manual do Santri', [cruzM.manifestos[0].valorPago, cruzM.manifestos[0].adicionalManual, cruzM.manifestos[0].diferencaSantri, cruzM.manifestos[0].comFrete, cruzM.manifestos[0].outroManifesto], [110, 165, -55, 2, 1]);
  // base guardada: gravar, voltar e juntar
  var metaM = { quando: '25/11/2026 10:00:00', usuario: 'a@b', arquivo: 'm.ods' };
  var gravM = linhasMotoboyDoRelatorio(relM, metaM);
  igual('motoboy base: uma linha por entrega do relatório, com chave manifesto|entrega', [gravM.length, gravM[0].chave, gravM[0].pedido, gravM[0].adicionalManual], [3, '900001|1001', '6696744', 165]);
  var voltaM = cruzarMotoboyComFrete(relatorioDeLinhasMotoboy(gravM), frM);
  igual('motoboy base: gravar e voltar dá o mesmo cruzamento', [voltaM.resumo.entregas, voltaM.resumo.comFrete, voltaM.manifestos[0].comparativo, voltaM.entregas[0].peso], [cruzM.resumo.entregas, cruzM.resumo.comFrete, cruzM.manifestos[0].comparativo, cruzM.entregas[0].peso]);
  var semEntM = linhasMotoboyDoRelatorio({ manifestos: [relM.manifestos[0]], entregas: [] }, metaM);
  igual('motoboy base: manifesto sem entregas guarda uma linha de pedido vazio e volta sem entrega', [semEntM.length, semEntM[0].chave, relatorioDeLinhasMotoboy(semEntM).manifestos.length, relatorioDeLinhasMotoboy(semEntM).entregas.length], [1, '900001|0', 1, 0]);
  var m1 = mesclarMotoboy([], gravM);
  igual('motoboy base: primeira importação é tudo novo', [m1.resumo.novos, m1.resumo.atualizados, m1.resumo.iguais, m1.mudou, m1.finais.length], [1, 0, 0, true, 3]);
  var m2 = mesclarMotoboy(gravM, linhasMotoboyDoRelatorio(relM, { quando: '26/11/2026 09:00:00', usuario: 'c@d', arquivo: 'outro.ods' }));
  igual('motoboy base: reimportar o mesmo manifesto não muda nada e mantém a importação original', [m2.resumo.iguais, m2.mudou, m2.finais[0].arquivo], [1, false, 'm.ods']);
  var relAlt = JSON.parse(JSON.stringify(relM)); relAlt.manifestos[0].adicionalManual = 200; relAlt.manifestos[0].status = 'Baixado';
  var m3 = mesclarMotoboy(gravM, linhasMotoboyDoRelatorio(relAlt, { quando: '26/11/2026 09:00:00', usuario: 'c@d', arquivo: 'outro.ods' }));
  igual('motoboy base: manifesto que mudou no Santri substitui as linhas antigas', [m3.resumo.atualizados, m3.mudou, m3.finais.length, m3.finais[0].adicionalManual, m3.finais[0].arquivo], [1, true, 3, 200, 'outro.ods']);
  var m4 = mesclarMotoboy(gravM, linhasMotoboyDoRelatorio({ manifestos: [Object.assign({}, relM.manifestos[0], { manifesto: 900009 })], entregas: [] }, metaM));
  igual('motoboy base: manifesto de outro período é somado e o antigo continua', [m4.resumo.novos, m4.finais.length], [1, 4]);
  // frete cobrado do cliente (Relação de fretes sobre vendas)
  var linFV = [
    ['Santri', '', 'Emitido em 25/11/2026 11:51:01'], ['Relação de Fretes sobre Vendas'],
    ['Tipo', 'Id', 'Cliente', 'Nome', 'Dt.receb.', 'Vlr.líq.pedido', 'Tipo frete', 'Vlr. frete', '%Frete', '%Frete CIF', 'Vendedor', 'Empresa'],
    ['PED', '6.696.744', '1', 'HOSPITAL', '17/11/2026', '2.200,00', 'FOB', '60,00', '2,73', '', 'FULANO', 'SIA'],
    ['PED', '6696728', '2', 'CLIENTE B', '17/11/2026', '900,00', 'FOB', '0,00', '0', '', 'FULANO', 'SIA'],
    ['DEV', '531.531', '3', 'DEVOLUCAO', '18/11/2026', '10,00', 'FOB', '5,00', '', '', 'X', 'SIA'],
    ['Filtros selecionados'], ['Data de recebimento de 01/11/2026 até 25/11/2026'], ['Omitir pedidos sem frete']
  ].map(function (l, i) { l.linha = i + 1; return l; });
  var relFV = interpretarFretesSobreVendas(linFV);
  igual('frete cobrado: lê só pedidos (PED), normaliza o número e pega período e "omitir sem frete"', [ehRelatorioFreteVendas(linFV), relFV.pedidos.length, relFV.devolucoes, relFV.pedidos[0].pedido, relFV.pedidos[0].valorFrete, relFV.pedidos[0].data, relFV.periodo, relFV.omitiuSemFrete, relFV.emitido],
    [true, 2, 1, '6696744', 60, '2026-11-17', { de: '2026-11-01', ate: '2026-11-25' }, true, '25/11/2026 11:51:01']);
  igual('frete cobrado: o relatório de manifestos não é confundido com ele', ehRelatorioFreteVendas(linMoto), false);
  var vFV = indexarFreteVendas(linhasFreteVendas(relFV, { quando: 'q', usuario: 'u', arquivo: 'a' }), [{ de: '2026-11-01', ate: '2026-11-25', omitiu: true, todasLojas: true }]);
  igual('frete cobrado: cobrado, frete zero, fora do relatório coberto, perto do início do período e sem base',
    [cobrancaDoPedido('6696744', '2026-11-17', vFV).status, cobrancaDoPedido('6696728', '2026-11-17', vFV).status, cobrancaDoPedido('999', '2026-11-20', vFV).status, cobrancaDoPedido('999', '2026-11-05', vFV).status, cobrancaDoPedido('999', '2026-10-20', vFV).status, cobrancaDoPedido('1', '2026-11-20', null).status],
    ['COBRADO', 'NAO_COBRADO', 'NAO_COBRADO', 'SEM_DADO', 'SEM_DADO', 'SEM_BASE']);
  var linhasSia = linhasFreteVendas(relFV, { quando: 'q', usuario: 'u', arquivo: 'a' });
  var statusCom = function (cob) { return cobrancaDoPedido('999', '2026-11-20', indexarFreteVendas(linhasSia, [cob])).status; };
  igual('frete cobrado: relatório sem todas as lojas (ou cobertura antiga) não transforma ausência em "sem frete"',
    [relFV.todasLojas, statusCom({ de: '2026-11-01', ate: '2026-11-25', omitiu: true, todasLojas: false }), statusCom({ de: '2026-11-01', ate: '2026-11-25', omitiu: true })],
    [false, 'SEM_DADO', 'SEM_DADO']);
  var fvGrav = linhasFreteVendas(relFV, { quando: 'q', usuario: 'u', arquivo: 'a' });
  var mFV = mesclarFreteVendas(fvGrav, linhasFreteVendas({ pedidos: [Object.assign({}, relFV.pedidos[0], { valorFrete: 70 }), relFV.pedidos[1], { pedido: '777', data: '2026-11-19', cliente: 'Z', valorPedido: 1, tipoFrete: 'FOB', valorFrete: 10, pct: 1, vendedor: '', empresa: 'SIA' }] }, { quando: 'q2', usuario: 'u', arquivo: 'b' }));
  igual('frete cobrado: reimportar substitui o pedido que mudou, mantém o igual e soma o novo', [mFV.resumo.atualizados, mFV.resumo.iguais, mFV.resumo.novos, mFV.finais.length, mFV.finais.filter(function (l) { return l.chave === '6696744'; })[0].valorFrete], [1, 1, 1, 3, 70]);
  // margem: pedido 6696744 (cobrado 60) pago 55; 6696728 sem frete cobrado e pago 40; 6696999 cobrado e sem lançamento
  var relMg = { manifestos: [{ manifesto: 900001, data: '2026-11-17', cadastro: '17/11/2026 10:00:00', status: 'Baixado', codMotorista: '125577', motorista: 'MOTOBOY', veiculo: 'X', adicionalManual: 95, qtdEntregas: 3, qtdEnderecos: 3 }],
    entregas: ['6696744', '6696728', '6696999'].map(function (p, i) { return { entrega: String(i), manifesto: 900001, data: '2026-11-17', motorista: 'MOTOBOY', pedido: p, pedidoTexto: p, cliente: 'C' + i, peso: 1, bairro: 'ASA SUL', cidade: 'BRASILIA' }; }) };
  var frMg = [{ manifesto: 900001, pedido: '6696744', data: '2026-11-17', tipo: 'ENTREGA', custo: 55, valor: 55, motorista: 'MOTOBOY', linhaOrigem: 1, situacao: 'Ativo' },
    { manifesto: 900001, pedido: '6696728', data: '2026-11-17', tipo: 'ENTREGA', custo: 40, valor: 40, motorista: 'MOTOBOY', linhaOrigem: 2, situacao: 'Ativo' }];
  var vMg = indexarFreteVendas(fvGrav.concat(linhasFreteVendas({ pedidos: [{ pedido: '6696999', data: '2026-11-17', cliente: 'D', valorPedido: 1, tipoFrete: 'FOB', valorFrete: 60, pct: 1, vendedor: '', empresa: 'SIA' }] }, { quando: 'q', usuario: 'u', arquivo: 'a' })), [{ de: '2026-11-01', ate: '2026-11-25', omitiu: true, todasLojas: true }]);
  var cMg = cruzarMotoboyComFrete(relMg, frMg, vMg);
  igual('frete cobrado: cobrança, frete pago e margem por pedido', cMg.entregas.map(function (e) { return [e.cobranca, e.freteCobrado, e.fretePago, e.margem].join('/'); }), ['COBRADO/60/55/5', 'NAO_COBRADO/0/40/-40', 'COBRADO/60//']);
  igual('frete cobrado: resumo da margem e dos pontos de auditoria', [cMg.resumo.vendasBase, cMg.resumo.margemQtd, cMg.resumo.margemTotal, cMg.resumo.qtdPagoSemCobrar, cMg.resumo.valorPagoSemCobrar, cMg.resumo.qtdPagoAcima, cMg.resumo.qtdCobradoSemFrete, cMg.resumo.valorCobradoSemFrete], [true, 2, -35, 1, 40, 0, 1, 60]);
  igual('frete cobrado: sem a base importada nada é afirmado', [cruzarMotoboyComFrete(relMg, frMg, null).resumo.vendasBase, cruzarMotoboyComFrete(relMg, frMg, null).entregas[0].cobranca, cruzarMotoboyComFrete(relMg, frMg, null).entregas[0].margem], [false, 'SEM_BASE', null]);
  igual('motoboy: frete do manifesto só conta pedidos do Santri (95); o pedido 6611111 fica à parte (55) e o adicional 165 é pago a mais em R$ 70', [cruzM.manifestos[0].tabela, cruzM.manifestos[0].linhasExtras, cruzM.manifestos[0].valorExtras, cruzM.manifestos[0].comparativo, cruzM.manifestos[0].diferencaAdicional, cruzM.resumo.aMais, cruzM.resumo.qtdAMais], [95, 1, 55, 'PAGO_A_MAIS', 70, 70, 1]);
  // caso real: o manifesto tem 2 pedidos no Santri (adicional 110) e a planilha lançou outro pedido (tonelada) nele
  var relR = { manifestos: [{ manifesto: 174439, data: '2026-10-21', cadastro: '21/10/2026 10:39:05', status: 'Baixado', codMotorista: '453504', motorista: 'PONTO CERTO', veiculo: 'TUY8A00', adicionalManual: 110, qtdEntregas: 2, qtdEnderecos: 2, pesoProdutos: 3.6 }],
    entregas: [6672595, 6675987].map(function (p) { return { entrega: 'e' + p, manifesto: 174439, data: '2026-10-21', motorista: 'PONTO CERTO', pedido: String(p), pedidoTexto: String(p), cliente: 'X', peso: 1, bairro: 'ASA SUL', cidade: 'BRASILIA' }; }) };
  var frR = [{ manifesto: 174439, pedido: '6676317', data: '2026-10-21', tipo: 'TONELADA', peso: 10961, custo: 110, valor: 1205.71, valorPago: 1200, motorista: 'Joao Duarte', linhaOrigem: 11136, situacao: 'Ativo' }];
  var cruzR = cruzarMotoboyComFrete(relR, frR);
  igual('motoboy: pedido de outro tipo lançado no manifesto não vira frete dos pedidos do Santri',
    [cruzR.entregas.map(function (e) { return e.status; }), cruzR.manifestos[0].naPlanilha, cruzR.manifestos[0].tabela, cruzR.manifestos[0].comparativo, cruzR.manifestos[0].valorExtras, cruzR.manifestos[0].pedidosForaDoSantri], [['SEM_FRETE', 'SEM_FRETE'], false, 0, 'SEM_FRETE', 1205.71, ['6676317']]);
  var frR2 = frR.concat([6672595, 6675987].map(function (p, i) { return { manifesto: 174439, pedido: String(p), data: '2026-10-21', tipo: 'ENTREGA', custo: 60, valor: 60, valorPago: null, motorista: 'MOTOBOY', linhaOrigem: 20 + i, situacao: 'Ativo' }; }));
  var cruzR2 = cruzarMotoboyComFrete(relR, frR2);
  igual('motoboy: com os dois pedidos lançados (60 cada) e adicional 110, o manifesto fica a menos em R$ 10 e o pedido extra aparece à parte',
    [cruzR2.entregas.map(function (e) { return e.status; }), cruzR2.manifestos[0].tabela, cruzR2.manifestos[0].comparativo, cruzR2.manifestos[0].diferencaAdicional, cruzR2.manifestos[0].linhasExtras], [['COM_FRETE', 'COM_FRETE'], 120, 'PAGO_A_MENOS', -10, 1]);
  igual('motoboy: comparativo cobre confere, arredondamento, a menos, sem adicional e sem frete',
    [compararAdicionalComFrete_(110, 110).codigo, compararAdicionalComFrete_(110.5, 110).codigo, compararAdicionalComFrete_(109.2, 110).codigo, compararAdicionalComFrete_(80, 110).codigo, compararAdicionalComFrete_(80, 110).diferenca,
     compararAdicionalComFrete_(null, 110).codigo, compararAdicionalComFrete_(110, null).codigo, compararAdicionalComFrete_(null, null).codigo],
    ['CONFERE', 'ARREDONDAMENTO', 'ARREDONDAMENTO', 'PAGO_A_MENOS', -30, 'SEM_ADICIONAL', 'SEM_FRETE', 'SEM_DADOS']);
  igual('motoboy: só na planilha traz o pedido do manifesto fora das entregas e o motoboy do período, sem linha removida nem outro motorista',
    cruzM.soNaPlanilha.map(function (x) { return x.pedido; }), ['6611111', '6622222']);
  igual('motoboy: resumo e agrupamento por local', [cruzM.resumo.entregas, cruzM.resumo.comFrete, cruzM.resumo.outroManifesto, cruzM.locais[0].local, cruzM.locais[0].entregas], [3, 2, 1, 'ASA NORTE · BRASILIA', 2]);
  igual('motoboy: arquivo sem motoboy avisa em vez de falhar', interpretarEntregasMotoboy(linMoto.slice(0, 2).concat([linMoto[5]])).avisos.length, 1);

  // ── cobertura de frete (todos os motoristas) ──
  var man = function (n, adicional, status) { return { manifesto: n, data: '2026-11-20', status: status || 'Baixado', adicionalManual: adicional }; };
  var ent = function (m, p, peso) { return { manifesto: m, pedido: p, data: '2026-11-20', peso: peso }; };
  var vCb = { tem: true, cobertura: [{ de: '2026-10-01', ate: '2026-11-25', omitiu: true }], porPedido: { A: { valorFrete: 100 }, B: { valorFrete: 60 }, C: { valorFrete: 10 }, D: { valorFrete: 10 } } };
  var relCb = { manifestos: [man(1, 70), man(2, 50), man(3, 80), man(4, 80), man(5, null), man(6, 40), man(7, 90, 'Cancelado')],
    entregas: [ent(1, 'A', 200), ent(1, 'A', 100), ent(2, 'A', 100), ent(7, 'A', 999), ent(2, 'B', 5), ent(3, 'C', 1), ent(4, 'D', 1), ent(5, 'E', 1)] };
  var cb = auditarCoberturaFrete(relCb, vCb, { A: 40, B: 0, C: 500, D: -20 });
  igual('cobertura: pedido em duas viagens divide pelo peso (linhas do mesmo manifesto somam; cancelado não entra)',
    cb.pedidos.filter(function (p) { return p.pedido === 'A'; }).map(function (p) { return [p.manifesto, p.parte, p.freteCobrado, p.lucro, p.viagens]; }), [[1, 0.75, 75, 30, 2], [2, 0.25, 25, 10, 2]]);
  igual('cobertura: situação de cada manifesto', cb.manifestos.map(function (m) { return m.situacao; }), ['SE_PAGA', 'SE_PAGA', 'COBERTO_LUCRO', 'PREJUIZO', 'SEM_CUSTO', 'SEM_VENDA']);
  igual('cobertura: saldo do frete, resultado depois de pagar e lucro que já era negativo',
    [cb.manifestos[0].saldoFrete, cb.manifestos[0].resultado, cb.manifestos[2].saldoFrete, cb.manifestos[2].resultado, cb.manifestos[3].resultado, cb.manifestos[3].lucroJaNegativo], [5, -40, -70, 420, -100, true]);
  igual('cobertura: totais só do que dá para comparar', [cb.resumo.cancelados, cb.resumo.qtdComSaldo, cb.resumo.cobrado, cb.resumo.pago, cb.resumo.saldoFrete, cb.resumo.qtdComResultado, cb.resumo.resultado], [1, 4, 180, 280, -100, 4, 240]);
  var cbSemLucro = auditarCoberturaFrete(relCb, vCb);
  igual('cobertura: sem o lucro não afirma prejuízo', [cbSemLucro.manifestos[2].situacao, cbSemLucro.manifestos[2].resultado, cbSemLucro.manifestos[0].situacao], ['FALTA_FRETE', null, 'SE_PAGA']);
  var cbSemBase = auditarCoberturaFrete({ manifestos: [man(1, 70)], entregas: [ent(1, 'A', 1)] }, null);
  igual('cobertura: sem o frete cobrado fica incompleto, sem saldo', [cbSemBase.manifestos[0].situacao, cbSemBase.manifestos[0].saldoFrete, cbSemBase.resumo.qtdComSaldo], ['INCOMPLETO', null, 0]);
  var cbIgual = auditarCoberturaFrete({ manifestos: [man(1, 10), man(2, 10)], entregas: [ent(1, 'A', null), ent(2, 'A', 3)] }, vCb);
  igual('cobertura: sem o peso de uma viagem divide por igual e avisa', cbIgual.pedidos.map(function (p) { return [p.parte, p.rateioPorIgual]; }), [[0.5, true], [0.5, true]]);

  var linVL = [['Santri ADM'], ['Tipo', 'Id', 'Data/hora recebimento', 'Frete', 'Vlr. líquido', 'Custo', 'Empresa', 'Pedido da devolução'],
    ['PED', '6551614', '01/08/26 08:24:15', '90', '2200', '2255.2709', '1 - SIA', ''], ['', '193743', 'PORTA', '', '1'],
    ['Tipo', 'Id', 'Data/hora recebimento'], ['PED', '6.495.854', '01/08/26 12:11:02', '', '30', '27.1571', '3 - LIVEN', ''],
    ['DEV', '521370', '02/08/26 06:46:58', '', '265.22', '279.0024', '1 - SIA', '6.551.614']];
  var vl = interpretarVendasLucro(linVL);
  igual('vendas: lucro é líquido menos custo, frete vazio é zero e a devolução fica à parte',
    [vl.pedidos.map(function (p) { return [p.pedido, p.data, p.valorFrete, p.lucro]; }), vl.devolucoes.map(function (d) { return d.pedidoOrigem; }), vl.periodo, vl.invalidos],
    [[['6551614', '2026-08-01', 90, -55.27], ['6495854', '2026-08-01', 0, 2.84]], ['6551614'], { de: '2026-08-01', ate: '2026-08-01' }, 0]);
  var fcv = freteCobradoDasVendas(interpretarVendasLucro(linVL.concat([['PED', '7000001', '02/08/26 10:00:00', '', '10', '5', '4 - LIVEN', '']])), { '6495854': true });
  igual('vendas como frete cobrado: guarda quem tem frete e o sem frete que está nas entregas, sem deduzir nada por ausência',
    [ehRelatorioVendasLucro(linVL), ehRelatorioFreteVendas(linVL), fcv.pedidos.map(function (p) { return [p.pedido, p.valorFrete, p.pct]; }), fcv.omitiuSemFrete, fcv.devolucoes],
    [true, false, [['6551614', 90, 4.09], ['6495854', 0, 0]], false, 1]);
  lanca('vendas: outro arquivo é recusado', function () { interpretarVendasLucro([['Entrada', 'Fornecedor']]); }, 'vendas e devoluções');

  var linDv = [['Empresa', 'Manifesto', 'Data de cadastro', 'Status', 'Motorista'], ['1 - SIA', '1001', '10/11/2026 08:00:00', 'Baixado', '125.577 - MOTOBOY'],
    ['Entrega', 'Cliente', 'Pedido'], ['1', 'A', '6000001'], ['Devolução', 'Número nota', 'Cliente', 'Pedido'], ['530030', '9', 'B', '6000002'],
    ['1 - SIA', '1002', '10/11/2026 09:00:00', 'Baixado', '125.577 - MOTOBOY'], ['Entrega', 'Cliente', 'Pedido'], ['2', 'C', '6000003']];
  igual('motoboy: a seção Devolução do manifesto não vira entrega e a seguinte volta a ser lida',
    interpretarEntregasMotoboy(linDv).entregas.map(function (e) { return [e.manifesto, e.pedido]; }), [[1001, '6000001'], [1002, '6000003']]);

  var relG = { manifestos: relCb.manifestos, entregas: relCb.entregas };
  var linG = linhasCoberturaEntregas(relG, { quando: 'q', arquivo: 'a' });
  var vendaG = function (p, frete, lucro) { return { tipo: 'PED', pedido: p, data: '2026-11-19', empresa: 'SIA', frete: frete, liquido: 1000 + lucro, custo: 1000 }; };
  var vendasG = [vendaG('A', 100, 40), vendaG('B', 60, 0), vendaG('C', 10, 500), vendaG('D', 10, -20), { tipo: 'DEV', pedido: '9', pedidoOrigem: 'C' }];
  var mc = montarCobertura(linG, vendasG, [], '2026-11-01', '2026-11-30');
  igual('cobertura guardada: ida e volta dá o mesmo resultado, soma o peso por viagem e marca a devolução',
    [linG.length, mc.manifestos.map(function (m) { return m.situacao; }), mc.resumo.saldoFrete, mc.resumo.resultado, mc.comDevolucao, mc.manifestos[2].devolucoes],
    [8, ['SE_PAGA', 'SE_PAGA', 'COBERTO_LUCRO', 'PREJUIZO', 'SEM_CUSTO', 'SEM_VENDA'], -100, 240, 1, 1]);
  var mesc = mesclarCobertura(linG, linhasCoberturaEntregas({ manifestos: [man(1, 99), man(2, 50)], entregas: [ent(1, 'A', 300), ent(2, 'A', 100), ent(2, 'B', 5)] }, { quando: 'q2', arquivo: 'b' }), CAMPOS_COB_ENTREGA, 'manifesto');
  igual('cobertura guardada: o manifesto reimportado substitui o antigo e o igual não muda',
    [mesc.resumo, mesc.finais.length, mesc.finais.filter(function (l) { return l.manifesto === 2; })[0].importadoEm], [{ novos: 0, atualizados: 1, iguais: 1 }, 8, 'q']);
  igual('cobertura: tipo de custo vem do rodapé', [tipoCustoDoRelatorio([['x'], ['Tipo de custo de compra: Custo comercial']]), tipoCustoDoRelatorio([['x']])], ['Custo comercial', '']);

  var texto = (falhas.length ? 'FALHOU ' + falhas.length + ' de ' : '') + (ok + falhas.length) + (falhas.length ? '' : '/' + ok) + ' testes' + (falhas.length ? ':\n  ' + falhas.join('\n  ') : ' OK');
  console.log(texto);
  if (falhas.length) throw new Error(texto);
  return texto;
}
