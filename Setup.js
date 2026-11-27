/**
 * Instalação: rode `setup` uma vez pelo editor do Apps Script (Executar → setup).
 * Cria as abas do sistema, sem alterar nenhuma aba existente:
 *   APP_MANIFESTOS   um manifesto por linha (colunas do Santri + semana + rastreio da importação)
 *   APP_TERCEIROS    cadastro: terceiro, placa(s), tipo de veículo, código e nome no Santri
 *   APP_IMPORTACOES  uma linha por arquivo importado
 *   APP_NOTAS        notas fiscais dos terceiros (Fase 2)
 *   APP_PAGAMENTOS   quais manifestos já foram pagos e em qual NF
 *   APP_FRETES, APP_FRETES_HIST, APP_SINCRONIZACOES   cópia da planilha de frete e a trilha do que mudou (Fase 3)
 *   APP_MOTOBOY      entregas dos motoboys vindas do Santri (tela Análise de motoboy)
 *   APP_COB_ENTREGAS, APP_COB_VENDAS   manifestos de todos os motoristas e vendas (tela Cobertura de frete)
 *   APP_FRETE_VENDAS frete cobrado do cliente por pedido, vindo do Santri (compara com o frete pago ao motoboy)
 *   LOG_APP          quem gravou o quê, alterações e erros (oculta)
 * Rodar de novo só cria o que faltar; nada que já foi gravado é apagado.
 */
function setup() {
  var ss = planilha_(), msg = [];
  var criar = function (nome, campos, oculta) {
    if (ss.getSheetByName(nome)) return false;
    criarAba_(nome, campos, oculta);
    msg.push('Aba ' + nome + ' criada.');
    return true;
  };
  criar(CONFIG.ABA_MANIFESTOS, CAMPOS.concat(CAMPOS_SISTEMA));
  criar(CONFIG.ABA_IMPORTACOES, CAMPOS_IMPORTACAO);
  criar(CONFIG.ABA_LOG, [{ titulo: 'Quando', tipo: 'datahora' }, { titulo: 'Evento', tipo: 'texto' }, { titulo: 'Usuário', tipo: 'texto' }, { titulo: 'Detalhe', tipo: 'texto' }], true);
  criar(CONFIG.ABA_TERCEIROS, CAMPOS_TERCEIRO);
  criar(CONFIG.ABA_NOTAS, CAMPOS_NOTA);
  criar(CONFIG.ABA_PAGAMENTOS, CAMPOS_PAGAMENTO);
  criar(CONFIG.ABA_FRETES, CAMPOS_FRETE);
  criar(CONFIG.ABA_FRETES_HIST, CAMPOS_FRETE_HIST);
  criar(CONFIG.ABA_SINCRONIZACOES, CAMPOS_SINCRONIZACAO);
  criar(CONFIG.ABA_MOTOBOY, CAMPOS_MOTOBOY);
  criar(CONFIG.ABA_FRETE_VENDAS, CAMPOS_FRETE_VENDA);
  criar(CONFIG.ABA_COB_ENTREGAS, CAMPOS_COB_ENTREGA);
  criar(CONFIG.ABA_COB_VENDAS, CAMPOS_COB_VENDA);
  if (!idPlanilhaFrete_()) msg.push('Frete: defina a propriedade de script FRETE_PLANILHA_ID (ID da planilha de frete) e rode "instalarSincronizacaoFrete".');

  // Cadastro vazio: copia Motorista, Placa e Tipo de veículo da aba mensal mais recente.
  var t = lerAba_(CONFIG.ABA_TERCEIROS, CAMPOS_TERCEIRO);
  if (!t.objetos.length) {
    var nomeAba = abaMensalMaisRecente(ss.getSheets().map(function (s) { return s.getName(); }));
    if (nomeAba) {
      var lista = terceirosDaAbaMensal(ss.getSheetByName(nomeAba).getDataRange().getDisplayValues());
      anexarLinhas_(t.sheet, lista.map(function (x) {
        return linhaDeObjeto_({ apelido: x.apelido, placas: x.placas, tipo: x.tipo, codigos: '', nomeSantri: '', ativo: 'Sim', origem: 'Aba ' + nomeAba },
          CAMPOS_TERCEIRO, t.mapa, t.largura);
      }), formatosDaLinha_(CAMPOS_TERCEIRO, t.mapa, t.largura));
      msg.push('Cadastro de terceiros: ' + lista.length + ' linhas copiadas da aba "' + nomeAba + '".');
    } else {
      msg.push('Cadastro de terceiros vazio: não achei aba mensal (ex.: "Novembro 2026"). Os terceiros entram na primeira importação.');
    }
  }
  if (!msg.length) msg.push('Nada a criar: as abas do sistema já existem.');
  msg.push('Manifestos na base: ' + repoLerManifestos_().length + ' | Terceiros: ' + repoLerTerceiros_().length);
  novaVersaoDados_();   // respostas guardadas em cache passam a refletir as abas recém-criadas
  console.log(msg.join('\n'));
  return msg.join('\n');
}

function criarAba_(nome, campos, oculta) {
  var ss = planilha_();
  var sh = ss.insertSheet(nome, ss.getNumSheets());
  sh.getRange(1, 1, 1, campos.length).setNumberFormat('@').setValues([campos.map(function (c) { return c.titulo; })])
    .setFontWeight('bold').setBackground('#EDF1F7').setFontColor('#2A4063');
  campos.forEach(function (c, i) {
    sh.getRange(2, i + 1, sh.getMaxRows() - 1, 1).setNumberFormat(FORMATO_CELULA[c.tipo] || '@');
  });
  sh.setFrozenRows(1);
  if (oculta) sh.hideSheet();
  return sh;
}

var MESES_ABA = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];

/** Entre os nomes de aba no formato "Novembro 2026", o mês mais recente. */
function abaMensalMaisRecente(nomes) {
  var melhor = null;
  nomes.forEach(function (n) {
    var m = /^([A-Z]+) (\d{4})$/.exec(normalizar(n));
    if (!m || MESES_ABA.indexOf(m[1]) < 0) return;
    var ordem = Number(m[2]) * 12 + MESES_ABA.indexOf(m[1]);
    if (!melhor || ordem > melhor.ordem) melhor = { nome: n, ordem: ordem };
  });
  return melhor ? melhor.nome : '';
}

/**
 * Terceiros da tabela "Motorista | Placa | Tipo de veículo" de uma aba mensal
 * (da linha de títulos até a primeira linha sem nome ou o bloco "Notas Fiscais").
 */
function terceirosDaAbaMensal(valores) {
  var ini = -1;
  for (var i = 0; i < Math.min(valores.length, 15); i++) {
    if (normalizar(valores[i][0]) === 'MOTORISTA' && normalizar(valores[i][1]) === 'PLACA') { ini = i; break; }
  }
  if (ini < 0) return [];
  var lista = [], vistos = {};
  for (var j = ini + 1; j < valores.length; j++) {
    var nome = String(valores[j][0] == null ? '' : valores[j][0]).replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
    if (!nome || normalizar(nome) === 'NOTAS FISCAIS') break;
    var placas = String(valores[j][1] == null ? '' : valores[j][1]).split('/').map(function (p) { return p.replace(/\s+/g, '').toUpperCase(); }).filter(String).join(' / ');
    var chave = normalizar(nome) + '|' + placaChave(placas);
    if (vistos[chave]) continue;
    vistos[chave] = true;
    lista.push({ apelido: nome, placas: placas, tipo: String(valores[j][2] == null ? '' : valores[j][2]).trim() });
  }
  return lista;
}
