/**
 * Ambiente local (Node 18+) que imita o que o código usa do Apps Script, para testar fora do Google:
 * Utilities (zip, base64, SHA-256, datas), Session, LockService, CacheService e um repositório em memória
 * no lugar das abas APP_*. Não faz parte do Apps Script (ignorado pelo .claspignore).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const crypto = require('crypto');

/** Arquivos de um .zip (.ods/.xlsx): [{ nome, dados: Buffer }]. */
function descompactar(buf) {
  let fim = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { fim = i; break; }
  }
  if (fim < 0) throw new Error('não é zip');
  const total = buf.readUInt16LE(fim + 10);
  let p = buf.readUInt32LE(fim + 16);
  const saida = [];
  for (let n = 0; n < total; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip corrompido');
    const metodo = buf.readUInt16LE(p + 10), tamComp = buf.readUInt32LE(p + 20);
    const tamNome = buf.readUInt16LE(p + 28), tamExtra = buf.readUInt16LE(p + 30), tamComent = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nome = buf.slice(p + 46, p + 46 + tamNome).toString('utf8');
    const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const bruto = buf.slice(ini, ini + tamComp);
    if (!nome.endsWith('/')) saida.push({ nome, dados: metodo === 0 ? bruto : zlib.inflateRawSync(bruto) });
    p += 46 + tamNome + tamExtra + tamComent;
  }
  return saida;
}

function formatarData(d, formato) {
  const z = n => String(n).padStart(2, '0');
  const mapa = { yyyy: d.getFullYear(), MM: z(d.getMonth() + 1), dd: z(d.getDate()), HH: z(d.getHours()), mm: z(d.getMinutes()), ss: z(d.getSeconds()) };
  return formato.replace(/yyyy|MM|dd|HH|mm|ss/g, k => mapa[k]);
}

/**
 * Carrega os .js do projeto num contexto com o repositório em memória.
 * @param {{manifestos?: Object[], terceiros?: Object[], usuario?: string, pronto?: boolean}} inicial
 */
function criarAmbiente(inicial) {
  inicial = inicial || {};
  const base = {
    manifestos: (inicial.manifestos || []).slice(), terceiros: (inicial.terceiros || []).slice(), importacoes: [], notas: [], pagamentos: [], log: [], fretes: [], fretesHist: [], sincronizacoes: [], origemFrete: inicial.origemFrete || null, props: Object.assign({ FRETE_PLANILHA_ID: 'planilha-frete-teste' }, inicial.props || {}),
    pronto: inicial.pronto !== false
  };
  const cache = {};
  const Utilities = {
    DigestAlgorithm: { SHA_256: 'sha256' },
    base64Decode: s => Buffer.from(s, 'base64'),
    newBlob: (bytes) => ({ bytes }),
    unzip: blob => descompactar(Buffer.from(blob.bytes)).map(a => ({ getName: () => a.nome, getDataAsString: () => a.dados.toString('utf8') })),
    gzip: blob => ({ getBytes: () => zlib.gzipSync(Buffer.from(blob.bytes)) }),
    ungzip: blob => ({ getDataAsString: () => zlib.gunzipSync(Buffer.from(blob.bytes)).toString('utf8') }),
    base64Encode: bytes => Buffer.from(bytes).toString('base64'),
    computeDigest: (alg, bytes) => Array.from(crypto.createHash(alg).update(Buffer.from(bytes)).digest()).map(b => (b > 127 ? b - 256 : b)),
    getUuid: () => crypto.randomUUID(),
    formatDate: (d, fuso, formato) => formatarData(d, formato)
  };
  const ctx = vm.createContext({
    console, Utilities,
    Session: { getScriptTimeZone: () => 'America/Sao_Paulo', getActiveUser: () => ({ getEmail: () => inicial.usuario || 'teste@local' }), getEffectiveUser: () => ({ getEmail: () => 'app@local' }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in base.props ? base.props[k] : null), setProperty: (k, v) => { base.props[k] = v; } }) },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create: () => {} }) }) }), deleteTrigger: () => {} },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) }
  });
  const raiz = path.join(__dirname, '..');
  fs.readdirSync(raiz).filter(f => f.endsWith('.js')).sort().forEach(f => {
    vm.runInContext(fs.readFileSync(path.join(raiz, f), 'utf8'), ctx, { filename: f });
  });

  // Repositório em memória: mesma fronteira de Planilha.js.
  const clonar = o => JSON.parse(JSON.stringify(o));
  ctx.repoPronto_ = () => base.pronto;
  ctx.repoLerManifestos_ = () => base.manifestos.map((m, i) => Object.assign(clonar(m), { _linha: i + 2 }));
  ctx.repoLerTerceiros_ = () => base.terceiros.map((t, i) => Object.assign(clonar(t), { _linha: i + 2 }));
  ctx.repoLerImportacoes_ = () => clonar(base.importacoes);
  ctx.repoNotasPronto_ = () => true;
  ctx.repoLerNotas_ = () => clonar(base.notas);
  ctx.repoGravarNota_ = n => { base.notas.push(clonar(n)); };
  ctx.repoPagamentosPronto_ = () => true;
  ctx.repoLerPagamentos_ = () => clonar(base.pagamentos);
  ctx.repoGravarPagamentos_ = linhas => { linhas.forEach(l => base.pagamentos.push(clonar(l))); };
  ctx.repoFreteVendasPronto_ = () => true;
  ctx.repoLerFreteVendas_ = () => (base.freteVendas || []).map(x => clonar(x));
  ctx.repoGravarFreteVendas_ = finais => { base.freteVendas = clonar(finais); };
  ctx.repoCoberturaPronto_ = () => true;
  ctx.repoLerCobEntregas_ = () => clonar(base.cobEntregas || []);
  ctx.repoGravarCobEntregas_ = finais => { base.cobEntregas = clonar(finais); };
  ctx.repoLerCobVendas_ = () => clonar(base.cobVendas || []);
  ctx.repoGravarCobVendas_ = finais => { base.cobVendas = clonar(finais); };
  ctx.repoMotoboyPronto_ = () => true;
  ctx.repoLerMotoboy_ = () => (base.motoboy || []).map(x => clonar(x));
  ctx.repoGravarMotoboy_ = finais => { base.motoboy = clonar(finais); };
  ctx.repoFretePronto_ = () => true;
  ctx.repoLerOrigemFrete_ = () => {
    if (!base.origemFrete) throw new Error('A planilha de frete não está configurada.');
    return { valores: clonar(base.origemFrete), planilhaId: 'planilha-frete-teste', gid: '123', aba: 'ENTREGA & TONELADA 2', titulo: 'Frete (teste)' };
  };
  ctx.repoLerFretes_ = () => base.fretes.map((f, i) => Object.assign(clonar(f), { _linha: i + 2 }));
  // Mesma semântica da leitura por janela de Planilha.js (leves: todas as linhas; janela: período + manifestos pedidos).
  ctx.repoLerFretesLeves_ = () => base.fretes.map((f, i) => ({ _linha: i + 2, manifesto: f.manifesto, pedido: String(f.pedido || ''), data: f.data || '', situacao: f.situacao || '' }));
  ctx.repoLerFretesDe_ = (leves, de, ate, manifestos) => {
    const quer = {}, alvo = {};
    (manifestos || []).forEach(m => { quer[m] = true; });
    leves.forEach(x => { if (quer[x.manifesto] || (de && x.data >= de && x.data <= ate && x.situacao !== 'Removido')) alvo[x.manifesto] = true; });
    return leves.filter(x => alvo[x.manifesto]).map(x => Object.assign(clonar(base.fretes[x._linha - 2]), { _linha: x._linha }));
  };
  ctx.repoLerManifestosLeves_ = () => base.manifestos.map((m, i) => ({ _linha: i + 2, manifesto: m.manifesto, semana: m.semana || '' }));
  ctx.repoLerManifestosDe_ = (leves, de, ate, numeros) => {
    const quer = {}; (numeros || []).forEach(n => { quer[n] = true; });
    return leves.filter(x => quer[x.manifesto] || (de && x.semana >= de && x.semana <= ate)).map(x => Object.assign(clonar(base.manifestos[x._linha - 2]), { _linha: x._linha }));
  };
  ctx.repoLerFreteHist_ = () => clonar(base.fretesHist);
  ctx.repoLerSincronizacoes_ = () => clonar(base.sincronizacoes);
  ctx.repoGravarFretes_ = (finais, hist, registro) => {
    base.fretes = clonar(finais); base.fretesHist = base.fretesHist.concat(clonar(hist)); base.sincronizacoes.push(clonar(registro));
  };
  ctx.registrarLog_ =(tipo, usuario, detalhe) => { base.log.push({ tipo, usuario, detalhe: String(detalhe) }); };
  ctx.repoGravar_ = (pacote, meta, registro) => {
    pacote.alterados.forEach(a => {
      const atual = base.manifestos[a._linha - 2];
      if (!atual || atual.chave !== a.m.chave) throw new Error('linha mudou');
      base.manifestos[a._linha - 2] = Object.assign({}, atual, clonar(a.m), {
        importacao: atual.importacao, arquivo: atual.arquivo, linhaArquivo: atual.linhaArquivo, importadoEm: atual.importadoEm,
        atualizadoEm: meta.quando, ultimaImportacao: meta.id
      });
    });
    pacote.novos.forEach(m => base.manifestos.push(Object.assign(clonar(m), { importacao: meta.id, arquivo: meta.arquivo, importadoEm: meta.quando, atualizadoEm: '', ultimaImportacao: meta.id })));
    pacote.terceirosAtualizar.forEach(u => Object.assign(base.terceiros[u._linha - 2], { codigos: u.codigos, nomeSantri: u.nomeSantri }));
    pacote.terceirosNovos.forEach(n => base.terceiros.push({ apelido: n.apelido, placas: n.placas, tipo: n.tipo, codigos: n.codigos, nomeSantri: n.nomeSantri, ativo: true, origem: 'Importação ' + meta.id }));
    base.importacoes.push(clonar(registro));
  };
  return { ctx, base, descompactar };
}

module.exports = { criarAmbiente, descompactar };
