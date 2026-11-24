/**
 * Testes da API de notas fora do Google: leitura por janela, cache da prévia, lista enxuta,
 * detalhe sob demanda e marcação de pagamento ao registrar. Usa manifestos sintéticos (caso da NF 118).
 * Rodado por `node tests/rodar.js`.
 */
const { criarAmbiente } = require('./ambiente');

module.exports = function testarApiNotas() {
  const falhas = [];
  const confere = (nome, ok, extra) => { console.log((ok ? '  ok  ' : '  FALHOU  ') + nome + (!ok && extra ? ' — ' + extra : '')); if (!ok) falhas.push(nome); };

  const terceiro = { apelido: 'Francisco', placas: 'JEU-1045', tipo: 'TRUCK', codigos: '287629', nomeSantri: 'FRANCISCO DAS CHAGAS DE SOUSA SILVA', ativo: true };
  const { ctx, base } = criarAmbiente({ terceiros: [terceiro] });
  const iso = txt => ctx.dataHoraBR(txt).iso;
  const man = (num, cad, baixa, valor, status) => ({
    manifesto: num, chave: 'k' + num, empresa: '1 - SIA', cadastro: cad, baixa, status: status || 'Baixado', adicionalManual: valor,
    veiculo: 'JEU-1045', codMotorista: '287629', motorista: 'FRANCISCO DAS CHAGAS DE SOUSA SILVA', semana: ctx.segundaDaSemana(iso(cad))
  });
  base.manifestos.push(
    man(175144, '16/11/2026 09:15:39', '17/11/2026 11:16:04', 1054), man(175162, '16/11/2026 15:35:28', '18/11/2026 13:32:10', 1440),
    man(175201, '17/11/2026 16:34:57', '24/11/2026 11:15:16', 1570), man(175296, '20/11/2026 13:23:40', '24/11/2026 11:21:18', 2027),
    man(175341, '23/11/2026 17:49:43', '', 1318, 'Definido pelo motorista'));
  base.importacoes.push({ filtros: 'Empresas: 1 - SIA | Data de cadastro de 01/11/2026 até 24/11/2026' });

  const nota = { terceiro: 'Francisco', numero: '118', emissao: '24/11/2026 11:28:33', valor: '6.355,00', inicio: '2026-11-23', fim: '2026-11-29' };
  const sel = [175162, 175201, 175296, 175341];

  const p = ctx.previaNota(Object.assign({}, nota, { selecionados: sel, extras: sel }));
  confere('prévia: manifestos escolhidos fora do período entram (leitura por janela)', p.conferencia.status === 'CONFERE' && p.conferencia.total === 6355, JSON.stringify([p.conferencia.status, p.conferencia.total]));
  confere('prévia: o não escolhido aparece na lista como fora da NF', p.conferencia.manifestos.every(m => m.incluido === (sel.indexOf(m.manifesto) >= 0)));
  const p2 = ctx.previaNota(Object.assign({}, nota, { selecionados: [], extras: sel }));
  confere('prévia: lista vazia de seleção = nenhum marcado', p2.conferencia.total === 0 && p2.conferencia.qtd === 0);

  const r = ctx.salvarNota(Object.assign({}, nota, { selecionados: sel, extras: sel }));
  confere('registrar: confere e grava', r.conferencia.status === 'CONFERE' && base.notas.length === 1);
  confere('registrar: só os escolhidos ficam pagos, na NF', base.pagamentos.length === 4 && base.pagamentos.every(x => x.pago === 'Sim' && x.nota === base.notas[0].chave));

  const lista = ctx.listarNotas();
  const c = lista.notas[0].conferencia;
  confere('lista: enxuta (sem manifestos) e ainda confere', !('manifestos' in c) && c.status === 'CONFERE' && c.total === 6355, JSON.stringify(Object.keys(c)));
  const det = ctx.detalheNota(base.notas[0].chave);
  confere('detalhe: traz manifestos da NF, inclusive fora do período gravado', det.conferencia.manifestos.filter(m => m.conta).length === 4 && det.conferencia.status === 'CONFERE');
  confere('detalhe: nota inexistente dá erro claro', (() => { try { ctx.detalheNota('nao-existe'); return false; } catch (e) { return /não encontrada/.test(e.message); } })());

  const velho = ctx.previaNota(Object.assign({}, nota, { numero: '119', selecionados: [175144], extras: [175144] }));
  confere('prévia: manifesto fora da NF anterior segue não pago', velho.conferencia.manifestos.filter(m => m.manifesto === 175144)[0].pago === false);
  return falhas;
};
