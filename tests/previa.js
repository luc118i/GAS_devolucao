/**
 * Prévia local da tela (Node 18+): serve o Index.html com o mesmo código do servidor rodando em memória,
 * para testar a interface e a importação sem publicar no Apps Script. Nada é gravado em planilha nenhuma:
 * a "base" some quando o processo termina.
 *
 *   node tests/previa.js [--porta 8765] [--controle "<[SR] Controle tercerizados.xlsx>"] [--amostra "<relatorio.ods>"]
 *
 *   --controle  copia o cadastro de terceiros da aba mensal mais recente da planilha exportada em .xlsx
 *   --frete     matriz de valores (JSON) da aba de frete, no lugar da leitura da planilha do Google
 *   --amostra   deixa o arquivo disponível em /amostra (usado nos testes automáticos da tela)
 *   --nf        deixa um PDF de nota disponível em /nf (testar a leitura da nota)
 *   --nfdir     pasta com PDFs de nota, servidos em /nf/<arquivo.pdf>
 * Não faz parte do Apps Script (ignorado pelo .claspignore).
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { criarAmbiente, descompactar } = require('./ambiente');

const args = process.argv.slice(2);
const opcao = nome => { const i = args.indexOf('--' + nome); return i >= 0 ? args[i + 1] : ''; };
const porta = Number(opcao('porta') || process.env.PORT || 8765);
const raiz = path.join(__dirname, '..');

/** Terceiros da aba mensal mais recente de um .xlsx da planilha de controle. */
function terceirosDoControle(arquivo, ctx) {
  const partes = {};
  descompactar(fs.readFileSync(arquivo)).forEach(a => { partes[a.nome] = a.dados.toString('utf8'); });
  const abas = {};
  (partes['xl/workbook.xml'].match(/<sheet\b[^>]*>/g) || []).forEach(t => { abas[ctx.atributoXml_(t, 'name')] = ctx.atributoXml_(t, 'r:id'); });
  const nome = ctx.abaMensalMaisRecente(Object.keys(abas));
  if (!nome) return { nome: '', lista: [] };
  const rel = (partes['xl/_rels/workbook.xml.rels'].match(/<Relationship\b[^>]*>/g) || []).filter(t => ctx.atributoXml_(t, 'Id') === abas[nome])[0];
  const xml = partes['xl/' + ctx.atributoXml_(rel, 'Target').replace(/^\/?xl\//, '')];
  const linhas = ctx.lerTabelaXlsx(xml, ctx.lerTextosXlsx(partes['xl/sharedStrings.xml']));
  return { nome, lista: ctx.terceirosDaAbaMensal(linhas.map(l => Array.from(l))) };
}

const amb = criarAmbiente({ usuario: 'previa@local', origemFrete: opcao('frete') ? JSON.parse(fs.readFileSync(opcao('frete'), 'utf8')) : null });
if (opcao('controle')) {
  const t = terceirosDoControle(opcao('controle'), amb.ctx);
  t.lista.forEach(x => amb.base.terceiros.push({ apelido: x.apelido, placas: x.placas, tipo: x.tipo, codigos: '', nomeSantri: '', ativo: true, origem: 'Aba ' + t.nome }));
  console.log('Cadastro: ' + t.lista.length + ' terceiros da aba "' + t.nome + '"');
}

const PONTE = `<script>
window.google = { script: { run: (function () {
  function criar(ok, falha) {
    return new Proxy({}, { get: function (_, nome) {
      if (nome === 'withSuccessHandler') return function (f) { return criar(f, falha); };
      if (nome === 'withFailureHandler') return function (f) { return criar(ok, f); };
      return function () {
        fetch('/api/' + nome, { method: 'POST', body: JSON.stringify([].slice.call(arguments)) })
          .then(function (r) { return r.json().then(function (j) { if (r.ok) { if (ok) ok(j.r); } else if (falha) falha(new Error(j.erro)); }); })
          .catch(function (e) { if (falha) falha(e); });
      };
    } });
  }
  return criar(null, null);
})() } };
</script>`;

function pagina() {
  const ler = nome => fs.readFileSync(path.join(raiz, nome + '.html'), 'utf8');
  return ler('Index')
    .replace(/<\?!=\s*incluir_\('(\w+)'\);?\s*\?>/g, (m, nome) => ler(nome))
    .replace(/<\?=\s*CONFIG\.(\w+)\s*\?>/g, (m, chave) => String(amb.ctx.CONFIG[chave]).replace(/</g, '&lt;'))
    .replace('</head>', PONTE + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>' + amb.ctx.CONFIG.NOME_APP + ' (prévia local)</title></head>');
}

http.createServer((req, res) => {
  const enviar = (codigo, tipo, corpo) => { res.writeHead(codigo, { 'Content-Type': tipo, 'Cache-Control': 'no-store' }); res.end(corpo); };
  if (req.method === 'GET' && req.url.split('?')[0] === '/') return enviar(200, 'text/html; charset=utf-8', pagina());
  if (req.method === 'GET' && req.url.startsWith('/nf/') && opcao('nfdir')) {
    const nome = path.basename(decodeURIComponent(req.url.slice(4)));
    const arq = path.join(opcao('nfdir'), nome);
    if (/.pdf$/i.test(nome) && fs.existsSync(arq)) return enviar(200, 'application/pdf', fs.readFileSync(arq));
  }
  if (req.method === 'GET' && req.url === '/nf' && opcao('nf')) return enviar(200, 'application/pdf', fs.readFileSync(opcao('nf')));
  if (req.method === 'GET' && req.url === '/amostra' && opcao('amostra')) return enviar(200, 'application/octet-stream', fs.readFileSync(opcao('amostra')));
  const m = /^\/api\/(\w+)$/.exec(req.url);
  if (req.method === 'POST' && m) {
    const pedacos = [];
    req.on('data', p => pedacos.push(p));
    req.on('end', () => {
      try {
        const fn = amb.ctx[m[1]];
        if (typeof fn !== 'function' || /_$/.test(m[1])) throw new Error('Função desconhecida: ' + m[1]);
        enviar(200, 'application/json', JSON.stringify({ r: fn.apply(null, JSON.parse(Buffer.concat(pedacos).toString('utf8') || '[]')) }));
      } catch (e) {
        enviar(500, 'application/json', JSON.stringify({ erro: e.message }));
      }
    });
    return;
  }
  enviar(404, 'text/plain', 'não encontrado');
}).listen(porta, () => console.log('Prévia local em http://localhost:' + porta + ' (base em memória)'));
