/**
 * Roda os testes fora do Google (Node 18+).
 *   node tests/rodar.js                       → testarRegras()
 *   node tests/rodar.js <relatorio.ods|xlsx>  → também importa o arquivo de ponta a ponta, numa base em memória
 *   node tests/rodar.js <relatorio> <controle.json>  → usa o cadastro de terceiros do JSON ([{apelido, placas, tipo}])
 * Não faz parte do Apps Script (ignorado pelo .claspignore).
 */
const fs = require('fs');
const path = require('path');
const { criarAmbiente } = require('./ambiente');

let falhou = false;
try { criarAmbiente().ctx.testarRegras(); } catch (e) { console.error(e.message); falhou = true; }

const arquivo = process.argv[2];
if (arquivo) {
  const terceiros = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3], 'utf8')) : [];
  const { ctx, base } = criarAmbiente({ terceiros: terceiros.map(t => Object.assign({ codigos: '', nomeSantri: '', ativo: true }, t)) });
  const envio = { nome: path.basename(arquivo), base64: fs.readFileSync(arquivo).toString('base64') };
  const confere = (nome, cond, extra) => { console.log((cond ? '  ok  ' : '  FALHOU  ') + nome + (extra ? ' — ' + extra : '')); if (!cond) falhou = true; };
  const moeda = n => 'R$ ' + Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2 });

  console.log('\nArquivo real: ' + envio.nome);
  const p = ctx.analisarArquivo(envio);
  console.log('  ' + p.titulo + ' · emitido em ' + p.emitido + ' · formato ' + p.formato);
  console.log('  filtros: ' + p.filtros.join(' | '));
  console.log('  lidas ' + p.resumo.lidas + ' · novos ' + p.resumo.novos + ' · atualizam ' + p.resumo.atualizam + ' · iguais ' + p.resumo.iguais +
    ' · erros ' + p.resumo.erros + ' · com aviso ' + p.resumo.comAviso + ' · total ' + moeda(p.resumo.valorArquivo));
  p.conferencias.forEach(c => console.log('  [' + c.tipo + '] ' + c.texto));
  p.linhas.slice(0, 8).forEach(l => console.log('  linha ' + l.linha + ' · ' + l.situacao + ' · ' + l.manifesto + ' · ' + l.cadastro + ' · ' + l.status + ' · ' +
    l.veiculo + ' · ' + (l.valor === null ? '—' : moeda(l.valor)) + ' · semana ' + l.semana + ' · ' + l.terceiro + (l.avisos.length ? '\n      aviso: ' + l.avisos.join(' | ') : '') +
    (l.erros.length ? '\n      erro: ' + l.erros.join(' | ') : '')));
  p.semanas.forEach(s => console.log('  semana ' + s.inicio + ' a ' + s.fim + ': ' + s.qtd + ' manifestos · ' + moeda(s.total) + ' · ' +
    s.linhas.map(g => g.apelido + ' ' + moeda(g.valor)).join(', ')));

  confere('a prévia não gravou nada', base.manifestos.length === 0 && base.importacoes.length === 0);
  confere('quantidade confere com o total geral do Santri', p.conferencias.some(c => c.tipo === 'ok' && /Quantidade confere/.test(c.texto)));
  confere('nenhum erro de leitura nas linhas', p.resumo.erros === 0);

  const pedido = { arquivo: envio, idEnvio: 'teste-1', esperado: { novos: p.resumo.novos, atualizam: p.resumo.atualizam, hash: p.hash } };
  const r = ctx.confirmarImportacao(pedido);
  confere('importação gravada', base.manifestos.length === p.resumo.novos && base.importacoes.length === 1, r.id);
  confere('rastreio em cada manifesto', base.manifestos.every(m => m.importacao === r.id && m.arquivo === envio.nome && m.linhaArquivo > 0 && m.importadoEm));
  const soma = base.manifestos.filter(m => !ctx.ehCancelado(m.status)).reduce((s, m) => s + (m.adicionalManual || 0), 0);
  confere('soma gravada = total da prévia', Math.abs(soma - p.resumo.valorArquivo) < 0.005, moeda(soma));

  const r2 = ctx.confirmarImportacao(pedido);
  confere('clique repetido não grava de novo', r2.id === r.id && base.importacoes.length === 1);

  const p2 = ctx.analisarArquivo(envio);
  confere('reimportar o mesmo arquivo: tudo "sem alteração"', p2.resumo.novos === 0 && p2.resumo.atualizam === 0 && p2.resumo.iguais === p.resumo.novos);
  confere('avisa que o arquivo já foi importado', !!p2.jaImportado && p2.jaImportado.id === r.id);
  let recusou = '';
  try { ctx.confirmarImportacao({ arquivo: envio, idEnvio: 'teste-2', esperado: { novos: 0, atualizam: 0, hash: p2.hash } }); } catch (e) { recusou = e.message; }
  confere('sem novidade, nada é gravado', /nada para gravar/.test(recusou));
  try { recusou = ''; ctx.confirmarImportacao({ arquivo: envio, idEnvio: 'teste-3', esperado: { novos: 99, atualizam: 0, hash: p2.hash } }); } catch (e) { recusou = e.message; }
  confere('base diferente da prévia é recusada', /base mudou/.test(recusou));

  const semana = p.semanas[0];
  const c = ctx.consultarSemanas(semana.inicio, semana.fim);
  confere('consulta da semana = prévia', c.semanas.length === 1 && c.semanas[0].total === semana.total, moeda(c.semanas[0].total));
  console.log('  log: ' + base.log.map(l => l.tipo).join(', '));
  console.log('  terceiros na base: ' + base.terceiros.map(t => t.apelido + ' [' + t.placas + ' · ' + (t.codigos || 'sem código') + ']').join('; '));
}
// API de notas (manifestos sintéticos, sem arquivo)
try {
  const falhasNotas = require('./notas_api')();
  if (falhasNotas.length) { console.error('FALHOU (API de notas): ' + falhasNotas.join('; ')); falhou = true; }
} catch (e) { console.error('FALHOU (API de notas): ' + e.message); falhou = true; }
process.exit(falhou ? 1 : 0);

