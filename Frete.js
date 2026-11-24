/**
 * Fase 3 (puro): auditoria de frete. Compara o manifesto do Santri com a planilha de frete
 * ("ENTREGA & TONELADA 2", uma linha por pedido) e guarda a trilha do que mudou na planilha.
 * Nada aqui lê ou grava planilha.
 *
 * Como a planilha de frete funciona (confirmado nos dados):
 *  - VALOR é a tabela: ENTREGA = custo por entrega; TONELADA = peso/1000 × custo; NOTURNA e INTER ESTADUAL = custo fixo.
 *  - Valor Pago fica numa linha do manifesto e é o que foi pago de fato (fechado à mão, por isso difere um pouco da soma).
 *  - Extra Manual e Motivo justificam o que passou da tabela (fora de rota, escada, motoboy, combinado…).
 * A auditoria separa: arredondamento, acréscimo justificado (motivo + extra), acréscimo só com motivo escrito,
 * acréscimo sem justificativa, e valor pago diferente do Adicional manual do Santri.
 */

// ── leitura da aba de origem ────────────────────────────────────────────────

/** Procura a linha de cabeçalho (nas primeiras 15) e mapeia as colunas pelo texto. */
function acharCabecalhoFrete(valores) {
  var titulos = CONFIG.FRETE.COLUNAS, melhor = null;
  for (var i = 0; i < Math.min(valores.length, 15); i++) {
    var r = mapearCabecalhos(valores[i].map(function (c) { return String(c == null ? '' : c); }), titulos);
    var faltam = CONFIG.FRETE.OBRIGATORIAS.filter(function (id) { return !r.mapa[id]; });
    if (!faltam.length) return { linha: i + 1, mapa: r.mapa, faltando: [] };
    if (!melhor || faltam.length < melhor.faltando.length) melhor = { linha: i + 1, mapa: r.mapa, faltando: faltam.map(function (id) { return titulos[id]; }) };
  }
  return melhor || { linha: 0, mapa: {}, faltando: CONFIG.FRETE.OBRIGATORIAS.map(function (id) { return titulos[id]; }) };
}

function celulaFrete_(linha, mapa, id) {
  var c = mapa[id];
  return c ? linha[c - 1] : '';
}

/** O pedido é de motoboy? A planilha de frete identifica pelo nome na coluna Motorista ("MOTOBOY"). */
function ehMotoboy_(l) {
  return /\bMOTO ?BOY\b/.test(normalizar(l && l.motorista));
}

/** O texto do Motivo explica de fato? "-", ".", "0", "x" ou "ok" são só preenchimento e não justificam nada (exige ao menos 3 letras). */
function temMotivo_(texto) {
  return normalizar(texto).replace(/[^A-Z]/g, '').length >= 3;
}

/** Valor da tabela de uma linha: a coluna VALOR; se estiver vazia, o cálculo pelo tipo, peso e custo. */
function valorTabelaLinha_(l) {
  if (typeof l.valor === 'number') return l.valor;
  var calc = valorDaTabela(l.tipo, l.peso, l.custo);
  return calc === null ? 0 : calc;
}

/** Valor esperado pela tabela, quando dá para calcular. ENTREGA/NOTURNA/INTER = custo; TONELADA = peso/1000 × custo. */
function valorDaTabela(tipo, peso, custo) {
  if (custo === null || custo === undefined) return null;
  var t = normalizar(tipo);
  if (t === 'ENTREGA' || t === 'NOTURNA' || /^INTER/.test(t)) return arredondar2(custo);
  if (t === 'TONELADA') return peso === null || peso === undefined ? null : arredondar2(peso / 1000 * custo);
  return null;
}

/**
 * Converte a aba de origem (matriz de valores) em linhas de frete.
 * Datas já devem vir como texto "yyyy-MM-dd" (quem lê a planilha converte).
 * @param {string} [desde] yyyy-MM-dd: só entram os pedidos com data a partir daí (sincronização do mês atual). Sem data, entra tudo.
 * @return {{linhas: Object[], ignoradas: number, reservadas: number, avisos: string[], linhaCabecalho: number, foraDaJanela: number}}
 */
function interpretarOrigemFrete(valores, desde) {
  var cab = acharCabecalhoFrete(valores);
  if (cab.faltando.length) {
    throw new Error('A aba de frete não tem as colunas: ' + cab.faltando.join(', ') + '. Confira se a planilha ou o layout mudou (CONFIG.FRETE.COLUNAS).');
  }
  var linhas = [], contagem = {}, ignoradas = 0, reservadas = 0, avisos = [], datasRuins = 0, foraDaJanela = 0;
  for (var i = cab.linha; i < valores.length; i++) {
    var v = valores[i], c = function (id) { return celulaFrete_(v, cab.mapa, id); };
    var vazio = function (x) { return x === '' || x === null || x === undefined; };
    var manifesto = inteiroBR(c('manifesto'));
    var pedidoBruto = String(c('pedido') == null ? '' : c('pedido')).trim();
    var algumDado = !vazio(c('pedido')) || !vazio(c('valor')) || !vazio(c('valorPago')) || !vazio(c('data')) || !vazio(c('tipo'));
    if (manifesto === null || manifesto <= 0 || Math.round(manifesto) !== manifesto) {
      if (algumDado) ignoradas++;
      continue;
    }
    if (!algumDado) { reservadas++; continue; } // número de manifesto digitado antes de existirem pedidos
    var dia = dataHoraBR(c('data')), pedidoNum = inteiroBR(pedidoBruto);
    if (dia && dia.invalida) datasRuins++;
    var peso = numeroBR(c('peso')), custo = numeroBR(c('custo'));
    var l = {
      manifesto: manifesto,
      pedido: pedidoNum !== null ? String(Math.round(pedidoNum)) : textoSeguro(pedidoBruto, 40),
      data: dia && !dia.invalida ? dia.iso : '',
      peso: peso, custo: custo, tipo: textoSeguro(c('tipo'), 40).toUpperCase(),
      valor: numeroBR(c('valor')), motorista: textoSeguro(c('motorista'), 150),
      valorPago: numeroBR(c('valorPago')), extra: numeroBR(c('extra')), motivo: textoSeguro(c('motivo'), 300),
      responsavel: textoSeguro(c('responsavel'), 100), linhaOrigem: i + 1
    };
    if (desde && l.data && l.data < desde) { foraDaJanela++; continue; }
    var base = manifesto + '|' + (l.pedido || 'L' + l.linhaOrigem);
    contagem[base] = (contagem[base] || 0) + 1;
    l.chave = base + '|' + contagem[base];
    linhas.push(l);
  }
  if (ignoradas) avisos.push(ignoradas + ' linha(s) com dados mas sem número de manifesto válido ficaram de fora.');
  if (datasRuins) avisos.push(datasRuins + ' linha(s) com data inválida na planilha de frete.');
  return { linhas: linhas, ignoradas: ignoradas, reservadas: reservadas, avisos: avisos, linhaCabecalho: cab.linha, foraDaJanela: foraDaJanela };
}

// ── sincronização: o que mudou na planilha de frete desde a última leitura ──

var CAMPOS_COMPARAVEIS_FRETE = ['manifesto', 'pedido', 'data', 'peso', 'custo', 'tipo', 'valor', 'motorista', 'valorPago', 'extra', 'motivo', 'responsavel'];

function textoFrete_(v) {
  if (v === null || v === undefined || v === '') return '(vazio)';
  return typeof v === 'number' ? String(v).replace('.', ',') : String(v);
}

function mudancasDeFrete_(novo, antigo) {
  var lista = [];
  CAMPOS_COMPARAVEIS_FRETE.forEach(function (id) {
    var a = antigo[id], n = novo[id], numerico = typeof n === 'number' || typeof a === 'number' || id === 'manifesto' || ['peso', 'custo', 'valor', 'valorPago', 'extra'].indexOf(id) >= 0;
    var igual;
    if (numerico) {
      var va = a === '' || a === undefined ? null : a, vn = n === '' || n === undefined ? null : n;
      igual = (va === null && vn === null) || (va !== null && vn !== null && Math.abs(Number(va) - Number(vn)) < 0.005);
    } else igual = String(a == null ? '' : a).trim() === String(n == null ? '' : n).trim();
    if (!igual) lista.push({ campo: id, de: textoFrete_(a), para: textoFrete_(n) });
  });
  return lista;
}

var TITULO_CAMPO_FRETE_ = (function () {
  var o = {};
  CAMPOS_FRETE.forEach(function (c) { o[c.id] = c.titulo; });
  return o;
})();

/**
 * Compara a leitura nova com o que está gravado e devolve o estado final da APP_FRETES e a trilha.
 * @param {Object[]} lidas   linhas de interpretarOrigemFrete
 * @param {Object[]} atuais  linhas gravadas (com `_linha`)
 * @param {{id: string, quando: string, usuario: string}} meta
 * @param {string} [desde] yyyy-MM-dd: leitura só do período a partir desta data. O que é anterior não foi lido, então nunca vira "Removido".
 * @return {{finais: Object[], hist: Object[], resumo: Object}}
 */
function aplicarSincronizacaoFrete(lidas, atuais, meta, desde) {
  var porChave = {}, vistas = {};
  atuais.forEach(function (a) { porChave[a.chave] = a; });
  var baseInicial = !atuais.length;
  var resumo = { lidas: lidas.length, novos: 0, alteradas: 0, removidas: 0, iguais: 0, voltaram: 0, baseInicial: baseInicial };
  var hist = [], finais = [];
  var evento = function (tipo, l, campo, de, para) {
    hist.push({ quando: meta.quando, sincronizacao: meta.id, evento: tipo, manifesto: l.manifesto, pedido: l.pedido, campo: campo || '', de: de || '', para: para || '', linhaOrigem: l.linhaOrigem || '', usuario: meta.usuario });
  };

  lidas.forEach(function (l) {
    vistas[l.chave] = true;
    var a = porChave[l.chave];
    if (!a) {
      resumo.novos++;
      if (!baseInicial) evento('NOVO', l, 'linha', '', 'tipo ' + (l.tipo || '—') + ' · tabela ' + textoFrete_(l.valor) + ' · pago ' + textoFrete_(l.valorPago));
      finais.push(Object.assign({}, l, { situacao: 'Ativo', primeiraLeitura: meta.quando, ultimaLeitura: meta.quando, alteradoEm: '', sincronizacao: meta.id }));
      return;
    }
    var mud = mudancasDeFrete_(l, a), voltou = a.situacao === 'Removido';
    if (voltou) { resumo.voltaram++; evento('REAPARECEU', l, 'situação', 'Removido', 'Ativo'); }
    if (mud.length) {
      resumo.alteradas++;
      mud.forEach(function (m) { evento('ALTERADO', l, TITULO_CAMPO_FRETE_[m.campo] || m.campo, m.de, m.para); });
    } else if (!voltou) resumo.iguais++;
    finais.push(Object.assign({}, a, l, {
      situacao: 'Ativo', ultimaLeitura: meta.quando,
      alteradoEm: mud.length || voltou ? meta.quando : a.alteradoEm, sincronizacao: mud.length || voltou ? meta.id : a.sincronizacao,
      primeiraLeitura: a.primeiraLeitura
    }));
  });

  atuais.forEach(function (a) {
    if (vistas[a.chave]) return;
    if (a.situacao === 'Removido') { finais.push(a); return; }
    if (desde && a.data && a.data < desde) { finais.push(a); return; }   // fora da janela lida: não dá para saber se sumiu
    resumo.removidas++;
    evento('REMOVIDO', a, 'linha', 'tipo ' + (a.tipo || '—') + ' · tabela ' + textoFrete_(a.valor) + ' · pago ' + textoFrete_(a.valorPago), '(não está mais na planilha)');
    finais.push(Object.assign({}, a, { situacao: 'Removido', ultimaLeitura: a.ultimaLeitura, alteradoEm: meta.quando, sincronizacao: meta.id }));
  });

  resumo.ativas = finais.filter(function (f) { return f.situacao !== 'Removido'; }).length;
  resumo.mudou = resumo.novos > 0 && !baseInicial || resumo.alteradas > 0 || resumo.removidas > 0 || resumo.voltaram > 0 || baseInicial;
  return { finais: finais, hist: hist, resumo: resumo };
}

// ── motivos do acréscimo ────────────────────────────────────────────────────

var CATEGORIAS_MOTIVO = [
  { id: 'NOTURNA', rotulo: 'Entrega noturna', re: /NOTURN/ },
  { id: 'MOTOBOY', rotulo: 'Motoboy', re: /MOTOBOY|MOTO BOY/ },
  { id: 'ESCADA', rotulo: 'Escada / andar / vão', re: /ESCADA|ANDAR|VAO|VAOS|ELEVADOR|PREDIO/ },
  { id: 'ROTA', rotulo: 'Fora de rota / distância', re: /ROTA|DISTANCIA|LONGE|FORA DO|INTERIOR|LOCALIDADE/ },
  { id: 'ACESSO', rotulo: 'Acesso / rampa / endereço', re: /ACESSO|RAMPA|ENDERECO|DIFICIL|CHUVA|OBRA/ },
  { id: 'COMBINADO', rotulo: 'Combinado / autorizado', re: /COMBINAD|AUTORIZ|CIENTE|ACORDO|ACRESCIMO/ },
  { id: 'EXPRESSO', rotulo: 'Expresso / urgência', re: /EXPRESS|URGEN/ }
];

/** Agrupa o texto livre do motivo numa categoria para o ranking de justificativas. */
function categoriaDoMotivo(texto) {
  var t = normalizar(texto);
  if (!t) return { id: 'SEM_MOTIVO', rotulo: 'Sem motivo informado' };
  for (var i = 0; i < CATEGORIAS_MOTIVO.length; i++) if (CATEGORIAS_MOTIVO[i].re.test(t)) return { id: CATEGORIAS_MOTIVO[i].id, rotulo: CATEGORIAS_MOTIVO[i].rotulo };
  return { id: 'OUTROS', rotulo: 'Outros motivos' };
}

// ── regra da tarifa por pedido ──────────────────────────────────────────────

/** Tarifa em vigor na data (yyyy-MM-dd), ou null se a data é anterior a todas as vigências cadastradas. */
function tarifaVigente(iso) {
  var t = null;
  CONFIG.FRETE.TARIFAS.forEach(function (x) { if (iso && x.desde <= iso && (!t || x.desde > t.desde)) t = x; });
  return t;
}

var ROTULO_SITUACAO_PEDIDO = {
  NA_TABELA: 'Na tabela', JUSTIFICADO: 'Acima da base, com motivo', SEM_JUSTIFICATIVA: 'Acima da base, sem motivo', ACIMA_DO_TETO: 'Acima do teto (R$ 150)',
  ABAIXO_DA_BASE: 'Abaixo da base', MOTOBOY_ABAIXO_DO_MINIMO: 'Motoboy abaixo do mínimo', MOTOBOY_ACIMA_DO_MINIMO: 'Motoboy acima do mínimo', ESPECIAL: 'Valor fixo (noturna / interestadual)', SEM_TARIFA: 'Anterior à tarifa atual', SEM_CUSTO: 'Custo não informado'
};

/** Explicação de cada justificativa de pedido, para a tela. `nivel`: erro = problema, ok = sem pendência, neutro = informativo. */
var EXPLICACAO_SITUACAO_PEDIDO = {
  NA_TABELA: 'O custo do pedido é igual à tarifa (tonelada R$ 110; entrega R$ 95; motoboy, o mínimo de R$ 55 por entrega).',
  JUSTIFICADO: 'A entrega custa mais que a base de R$ 95 (distância ou dificuldade) e a coluna Motivo explica o porquê.',
  SEM_JUSTIFICATIVA: 'O custo está acima da tarifa e a coluna Motivo está vazia. Precisa de justificativa.',
  ACIMA_DO_TETO: 'A entrega custa mais que R$ 150, o limite normal. Exige atenção mesmo com motivo.',
  ABAIXO_DA_BASE: 'O custo é menor que a tarifa (por exemplo, entregas simples de R$ 55). Não exige justificativa.',
  MOTOBOY_ABAIXO_DO_MINIMO: 'Entrega de motoboy com custo menor que o mínimo (R$ 55 por entrega). Peça para conferir se o valor está certo.',
  MOTOBOY_ACIMA_DO_MINIMO: 'Entrega de motoboy com custo acima do mínimo de R$ 55. Por ser um mínimo, não exige motivo; se houver motivo escrito, o pedido aparece como justificado.',
  ESPECIAL: 'Entregas noturnas e interestaduais têm valor fixo e não seguem a tarifa de tonelada e entrega.',
  SEM_TARIFA: 'A data do pedido é anterior à tarifa cadastrada (a partir de 01/09/2026): não há regra para conferir.',
  SEM_CUSTO: 'O pedido não tem o custo da tabela (coluna "Custo por").'
};

/**
 * Avalia um pedido contra a tarifa: TONELADA é R$ 110 por tonelada; ENTREGA parte de R$ 95 e pode ir até R$ 150
 * (distância, dificuldade). Tudo acima da base precisa de Motivo; acima do teto sempre pede atenção.
 * @return {{situacao: string, rotulo: string, nivel: string, referencia: number|null, diferenca: number|null, excesso: number, texto: string}}
 */
function avaliarPedidoFrete(l) {
  var tar = tarifaVigente(l.data), tipo = normalizar(l.tipo);
  var r = function (situacao, nivel, texto, ref, dif, excesso) {
    return { situacao: situacao, rotulo: ROTULO_SITUACAO_PEDIDO[situacao], nivel: nivel, texto: texto, referencia: ref === undefined ? null : ref, diferenca: dif === undefined ? null : dif, excesso: excesso || 0 };
  };
  if (!tar) return r('SEM_TARIFA', 'neutro', 'A data do pedido é anterior à primeira tarifa cadastrada (' + isoParaBR(CONFIG.FRETE.TARIFAS[0].desde) + '): sem regra para conferir.');
  var ehTon = tipo === 'TONELADA', ehEnt = tipo === 'ENTREGA';
  if (!ehTon && !ehEnt) return r('ESPECIAL', 'neutro', 'Tipo ' + (l.tipo || 'não informado') + ': valor fixo fora da tabela de tonelada e entrega.');
  if (typeof l.custo !== 'number') return r('SEM_CUSTO', 'aviso', 'Pedido sem o custo da tabela (coluna "Custo por").');
  // Motoboy: a referência é o mínimo por entrega, não a base de R$ 95.
  var motoboy = ehEnt && ehMotoboy_(l) && typeof tar.motoboyMinimo === 'number';
  var ref = ehTon ? tar.tonelada : motoboy ? tar.motoboyMinimo : tar.entregaBase, dif = arredondar2(l.custo - ref);
  var valorRef = valorDaTabela(l.tipo, l.peso, ref), excesso = valorRef !== null ? Math.max(0, arredondar2(valorTabelaLinha_(l) - valorRef)) : 0;
  if (Math.abs(dif) < 0.005) return r('NA_TABELA', 'ok', (motoboy ? 'Custo igual ao mínimo do motoboy (' : 'Custo igual à tarifa (') + moedaBR_(ref) + (ehTon ? ' por tonelada' : ' por entrega') + ').', ref, 0, 0);
  if (dif < 0 && motoboy) return r('MOTOBOY_ABAIXO_DO_MINIMO', 'aviso', 'Motoboy: custo ' + moedaBR_(l.custo) + ' abaixo do mínimo de ' + moedaBR_(ref) + ' por entrega.', ref, dif, 0);
  if (dif < 0) return r('ABAIXO_DA_BASE', 'neutro', 'Custo ' + moedaBR_(l.custo) + ' abaixo da tarifa (' + moedaBR_(ref) + ').', ref, dif, 0);
  if (ehEnt && l.custo > tar.entregaMax + 0.005) return r('ACIMA_DO_TETO', 'erro', 'Custo ' + moedaBR_(l.custo) + ' acima do teto da entrega (' + moedaBR_(tar.entregaMax) + ')' + (temMotivo_(l.motivo) ? '. Motivo informado: ' + l.motivo : ', sem motivo') + '.', ref, dif, excesso);
  if (temMotivo_(l.motivo)) return r('JUSTIFICADO', 'ok', 'Custo ' + moedaBR_(l.custo) + ', ' + moedaBR_(dif) + ' acima da ' + (ehTon ? 'tarifa' : motoboy ? 'mínimo' : 'base') + '. Motivo: ' + l.motivo + '.', ref, dif, excesso);
  if (motoboy) return r('MOTOBOY_ACIMA_DO_MINIMO', 'neutro', 'Motoboy: custo ' + moedaBR_(l.custo) + ', ' + moedaBR_(dif) + ' acima do mínimo de ' + moedaBR_(ref) + '. Por ser um mínimo, não exige motivo.', ref, dif, excesso);
  return r('SEM_JUSTIFICATIVA', 'erro', 'Custo ' + moedaBR_(l.custo) + ', ' + moedaBR_(dif) + ' acima da ' + (ehTon ? 'tarifa' : 'base') + ' (' + moedaBR_(ref) + '), sem motivo registrado.', ref, dif, excesso);
}

/**
 * Uma linha por pedido do período, já avaliada, para a visão em planilha (filtrar e ordenar no navegador).
 * @param {Object[]} fretes  APP_FRETES
 * @param {Object} porManifesto  manifesto → {terceiro, rotulo, nivel} (da auditoria do período), opcional
 */
function listarPedidosFrete(fretes, porManifesto, de, ate) {
  porManifesto = porManifesto || {};
  var linhas = [], respDe = {};
  // Na planilha o Responsável só é escrito na primeira linha do manifesto; as demais ficam em branco e valem o mesmo.
  fretes.slice().sort(function (a, b) { return a.linhaOrigem - b.linhaOrigem; }).forEach(function (l) {
    if (l.situacao !== 'Removido' && l.responsavel && !respDe[l.manifesto]) respDe[l.manifesto] = l.responsavel;
  });
  fretes.forEach(function (l) {
    if (l.situacao === 'Removido' || !l.data || l.data < de || l.data > ate) return;
    var av = avaliarPedidoFrete(l), man = porManifesto[l.manifesto] || {}, cat = categoriaDoMotivo(l.motivo);
    linhas.push({
      data: l.data, manifesto: l.manifesto, pedido: l.pedido, terceiro: man.terceiro || l.motorista || '', motorista: l.motorista || '', tipo: l.tipo || '', temMotivo: temMotivo_(l.motivo),
      peso: l.peso, custo: l.custo, referencia: av.referencia, diferenca: av.diferenca, valor: l.valor, excesso: av.excesso, extra: l.extra, motivo: l.motivo || '',
      categoria: temMotivo_(l.motivo) ? cat.rotulo : '', situacao: av.situacao, rotulo: av.rotulo, nivel: av.nivel, texto: av.texto,
      statusManifesto: man.rotulo || '', nivelManifesto: man.nivel || '', valorPago: l.valorPago, responsavel: l.responsavel || respDe[l.manifesto] || '', linhaOrigem: l.linhaOrigem
    });
  });
  linhas.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : (a.manifesto - b.manifesto) || (a.linhaOrigem - b.linhaOrigem); });
  return linhas;
}

// ── auditoria de um manifesto ───────────────────────────────────────────────

var GRAVIDADE_FRETE = { erro: 3, aviso: 2, justificado: 1, info: 0 };

/**
 * Dicionário único das classificações da auditoria: nome curto para a tag e explicação em linguagem simples.
 * `nivel` é o padrão (cada conferência pode ajustar): erro = problema, aviso = revisar, info = informativo, ok = sem pendência.
 */
var ROTULOS_FRETE = {
  OK: { rotulo: 'Confere', nivel: 'ok', explicacao: 'O valor pago bate com a soma da tabela (diferença só de arredondamento) e, quando o manifesto do Santri está importado, com o Adicional manual.' },
  ACRESCIMO_JUSTIFICADO: { rotulo: 'Acréscimo justificado', nivel: 'ok', explicacao: 'Foi pago mais do que a tabela, e o Extra manual cobre a diferença e tem motivo escrito.' },
  ACRESCIMO_COM_MOTIVO: { rotulo: 'Acréscimo com motivo, valor não fecha', nivel: 'aviso', explicacao: 'Foi pago mais do que a tabela e existe um motivo escrito, mas o Extra manual lançado não explica toda a diferença.' },
  ACRESCIMO_SEM_MOTIVO: { rotulo: 'Acréscimo sem motivo', nivel: 'erro', explicacao: 'Foi pago mais do que a tabela e nenhum motivo foi registrado. Precisa de justificativa.' },
  PAGO_A_MENOS: { rotulo: 'Pago abaixo da tabela', nivel: 'aviso', explicacao: 'O valor pago é menor que a soma da tabela, além da folga de arredondamento. Pode ser desconto combinado ou falta de pagamento.' },
  VALOR_DIVERGENTE: { rotulo: 'Valor diferente do Santri', nivel: 'erro', explicacao: 'O Valor Pago na planilha de frete não é igual ao Adicional manual do mesmo manifesto no Santri.' },
  PEDIDO_REPETIDO: { rotulo: 'Pedido lançado em duplicidade', nivel: 'erro', explicacao: 'O mesmo pedido aparece mais de uma vez dentro do mesmo manifesto. A soma da tabela fica inflada e, se o Valor Pago também foi lançado duas vezes, pode ter havido pagamento em dobro.' },
  SEM_FRETE: { rotulo: 'Frete não lançado', nivel: 'erro', explicacao: 'O manifesto existe no Santri, mas nenhum pedido dele foi lançado na planilha de frete. Se ainda não foi baixado, é normal.' },
  SEM_SANTRI: { rotulo: 'Não está no Santri', nivel: 'aviso', explicacao: 'Há frete lançado, mas o manifesto não aparece no relatório do Santri importado para essa data. Pode ser número digitado errado ou relatório incompleto.' },
  SEM_VALOR_PAGO: { rotulo: 'Valor pago não informado', nivel: 'aviso', explicacao: 'Os pedidos estão lançados, mas a coluna Valor Pago está vazia.' },
  CANCELADO_COM_PAGAMENTO: { rotulo: 'Cancelado, mas com pagamento', nivel: 'erro', explicacao: 'O manifesto foi cancelado no Santri e mesmo assim há valor pago na planilha de frete.' },
  FORA_DA_BASE: { rotulo: 'Santri não importado', nivel: 'neutro', explicacao: 'Nenhum relatório do Santri importado cobre essa data, então não dá para conferir este manifesto. Importe o relatório do período.' },
  VALOR_PAGO_MULTIPLO: { rotulo: 'Valor pago em mais de uma linha', nivel: 'aviso', explicacao: 'O Valor Pago aparece em mais de uma linha do manifesto e a soma não bate com a tabela. Confira se não foi pago duas vezes.' },
  PAGAMENTO_DIVIDIDO: { rotulo: 'Pagamento dividido', nivel: 'info', explicacao: 'O Valor Pago está em mais de uma linha, mas a soma bate com a tabela: provavelmente foi pago em partes.' },
  MOTOBOY_ABAIXO_DO_MINIMO: { rotulo: 'Motoboy abaixo do mínimo', nivel: 'aviso', explicacao: 'Um pedido de motoboy tem custo menor que o mínimo de R$ 55 por entrega. Confira se o valor lançado está certo.' },
  TABELA_DIVERGE: { rotulo: 'Tabela fora do cálculo', nivel: 'aviso', explicacao: 'O Valor da tabela de um pedido difere do cálculo (entrega = custo fixo; tonelada = peso ÷ 1000 × custo).' },
  PEDIDO_EM_OUTRO_MANIFESTO: { rotulo: 'Pedido em outro manifesto', nivel: 'info', explicacao: 'O mesmo pedido também foi lançado em outro manifesto. Pode ser nova tentativa de entrega, ou cobrança em duplicidade.' },
  EXTRA_SEM_MOTIVO: { rotulo: 'Extra manual sem motivo', nivel: 'info', explicacao: 'Há Extra manual lançado em um pedido, mas a coluna Motivo está vazia.' },
  ENTREGAS_DIVERGEM: { rotulo: 'Nº de entregas diferente do Santri', nivel: 'info', explicacao: 'O Santri registra uma quantidade de entregas diferente da quantidade de pedidos lançados na planilha de frete.' },
  MOTORISTA_DIVERGE: { rotulo: 'Motorista diferente do Santri', nivel: 'info', explicacao: 'O nome do motorista na planilha de frete não combina com o do Santri.' },
  DATA_DIVERGE: { rotulo: 'Data diferente do Santri', nivel: 'info', explicacao: 'A data do pedido na planilha de frete e a data de cadastro no Santri estão a mais de 2 dias de distância.' },
  MANIFESTO_SUSPEITO: { rotulo: 'Número de manifesto estranho', nivel: 'info', explicacao: 'O número do manifesto está fora do padrão (6 dígitos): possível erro de digitação.' },
  TABELA_AUSENTE: { rotulo: 'Pedido sem valor da tabela', nivel: 'info', explicacao: 'A coluna VALOR do pedido está vazia na planilha de frete. A conferência usou o cálculo (tipo, peso e custo) no lugar.' },
  CANCELADO_SEM_FRETE: { rotulo: 'Cancelado, sem frete', nivel: 'neutro', explicacao: 'O manifesto foi cancelado no Santri e não tem frete lançado: nada a conferir.' },
  SEM_FRETE_A_PAGAR: { rotulo: 'Sem frete a pagar', nivel: 'neutro', explicacao: 'O Santri não tem Adicional manual neste manifesto e a planilha de frete não tem pedidos dele: não há frete a conferir (motorista da casa, ou ainda sem valor).' },
  ARREDONDAMENTO: { rotulo: 'Diferença de arredondamento', nivel: 'info', explicacao: 'O valor pago difere da tabela por poucos reais, dentro da folga de arredondamento (o valor é fechado à mão).' }
};

var ROTULO_STATUS_FRETE = (function () {
  var o = {};
  Object.keys(ROTULOS_FRETE).forEach(function (k) { o[k] = ROTULOS_FRETE[k].rotulo; });
  return o;
})();

function nomeSemTitulo_(s) { return normalizar(s).replace(/\b(DE|DA|DO|DOS|DAS)\b/g, '').replace(/\s+/g, ' ').trim(); }

/** O motorista da planilha de frete (primeiro nome ou apelido) aparece no nome do Santri / apelido do terceiro? */
function motoristaCombina_(nomePlanilha, candidatos) {
  var p = nomeSemTitulo_(nomePlanilha);
  if (!p) return true;
  var tokens = p.split(' ').filter(function (t) { return t.length > 1; });
  return candidatos.some(function (c) {
    var n = ' ' + nomeSemTitulo_(c) + ' ';
    return n.trim() && tokens.some(function (t) { return n.indexOf(' ' + t + ' ') >= 0 || n.indexOf(' ' + t) >= 0; });
  });
}

/**
 * Audita um manifesto: Santri × planilha de frete.
 * @param {Object|null} m        manifesto do Santri (null = só existe na planilha de frete)
 * @param {Object[]} linhas      linhas de frete ativas desse manifesto
 * @param {{tolerancia: number, toleranciaValor: number, pedidoEmOutros: Object, terceiro: Object|null, baseCobre: boolean}} ctx
 */
function auditarManifestoFrete(m, linhas, ctx) {
  ctx = ctx || {};
  var tol = ctx.tolerancia != null ? ctx.tolerancia : CONFIG.FRETE.TOLERANCIA_ARREDONDAMENTO;
  var tolValor = ctx.toleranciaValor != null ? ctx.toleranciaValor : CONFIG.FRETE.TOLERANCIA_VALOR;
  var achados = [];
  var achar = function (codigo, nivel, texto) { achados.push({ codigo: codigo, rotulo: ROTULOS_FRETE[codigo] ? ROTULOS_FRETE[codigo].rotulo : codigo, nivel: nivel, texto: texto }); };
  var num = m ? m.manifesto : (linhas[0] ? linhas[0].manifesto : null);

  var soma = function (campo) { return arredondar2(linhas.reduce(function (s, l) { return s + (typeof l[campo] === 'number' ? l[campo] : 0); }, 0)); };
  var comValor = linhas.filter(function (l) { return typeof l.valorPago === 'number'; });
  var valorPago = comValor.length ? soma('valorPago') : null;
  var tabelaBruta = arredondar2(linhas.reduce(function (s, l) { return s + valorTabelaLinha_(l); }, 0)), extras = soma('extra');
  var motivos = [];
  linhas.forEach(function (l) { if (temMotivo_(l.motivo) && motivos.indexOf(l.motivo) < 0) motivos.push(l.motivo); });

  // Pedido que aparece mais de uma vez no mesmo manifesto: a tabela conta só a primeira ocorrência.
  var vistos = {}, repetidos = [], valorRepetido = 0, ehRepetida = [];
  linhas.forEach(function (l, i) {
    ehRepetida[i] = false;
    if (!l.pedido) return;
    if (vistos[l.pedido]) { ehRepetida[i] = true; valorRepetido += valorTabelaLinha_(l); if (repetidos.indexOf(l.pedido) < 0) repetidos.push(l.pedido); }
    else vistos[l.pedido] = true;
  });
  valorRepetido = arredondar2(valorRepetido);
  var tabela = arredondar2(tabelaBruta - valorRepetido);

  var pedidos = linhas.map(function (l, i) {
    var calc = valorDaTabela(l.tipo, l.peso, l.custo), alertas = [];
    if (ehRepetida[i]) alertas.push({ codigo: 'PEDIDO_REPETIDO', texto: 'Pedido repetido neste manifesto' });
    if (calc !== null && typeof l.valor === 'number' && Math.abs(calc - l.valor) > 0.02) alertas.push({ codigo: 'TABELA_DIVERGE', texto: 'Valor da tabela (' + moedaBR_(l.valor) + ') difere do cálculo ' + l.tipo.toLowerCase() + ' (' + moedaBR_(calc) + ')' });
    if (l.pedido && ctx.pedidoEmOutros && ctx.pedidoEmOutros[l.pedido] && ctx.pedidoEmOutros[l.pedido].length) {
      alertas.push({ codigo: 'PEDIDO_EM_OUTRO_MANIFESTO', texto: 'Pedido também está no(s) manifesto(s) ' + ctx.pedidoEmOutros[l.pedido].join(', ') });
    }
    if (avaliarPedidoFrete(l).situacao === 'MOTOBOY_ABAIXO_DO_MINIMO') alertas.push({ codigo: 'MOTOBOY_ABAIXO_DO_MINIMO', texto: 'Motoboy com custo ' + moedaBR_(l.custo) + ', abaixo do mínimo de ' + moedaBR_(tarifaVigente(l.data).motoboyMinimo) + ' por entrega' });
    if (typeof l.valor !== 'number' && calc !== null) alertas.push({ codigo: 'TABELA_AUSENTE', texto: 'Sem valor da tabela na planilha (usado o cálculo: ' + moedaBR_(calc) + ')' });
    if (typeof l.extra === 'number' && l.extra !== 0 && !temMotivo_(l.motivo)) alertas.push({ codigo: 'EXTRA_SEM_MOTIVO', texto: 'Extra manual sem motivo' });
    return {
      pedido: l.pedido, data: l.data, tipo: l.tipo, peso: l.peso, custo: l.custo, valor: l.valor, valorCalculado: calc, extra: l.extra,
      motivo: l.motivo, motorista: l.motorista, valorPago: l.valorPago, linhaOrigem: l.linhaOrigem, repetido: ehRepetida[i], alertas: alertas
    };
  });

  var valorSantri = m && typeof m[CONFIG.CAMPO_VALOR] === 'number' ? m[CONFIG.CAMPO_VALOR] : null;
  var cancelado = !!m && ehCancelado(m.status), baixado = !!m && ehBaixado(m.status);

  // 1. Existência dos dois lados
  if (!linhas.length) {
    if (m && cancelado) achar('CANCELADO_SEM_FRETE', 'info', 'Manifesto cancelado no Santri e sem frete lançado: nada a conferir.');
    else if (m && valorSantri === null) achar('SEM_FRETE_A_PAGAR', 'info', 'O Santri não tem ' + tituloCampo(CONFIG.CAMPO_VALOR) + ' neste manifesto e a planilha de frete não tem pedidos dele: não há frete a conferir.');
    else if (m) achar('SEM_FRETE', baixado ? 'erro' : 'aviso', baixado
      ? 'Manifesto baixado no Santri' + (valorSantri !== null ? ' (' + moedaBR_(valorSantri) + ')' : '') + ' sem nenhum pedido lançado na planilha de frete.'
      : 'Manifesto ainda não baixado e sem pedido na planilha de frete: normal se ainda está em rota.');
  } else if (!m) {
    if (ctx.baseCobre) achar('SEM_SANTRI', 'aviso', 'Está na planilha de frete (' + moedaBR_(valorPago || 0) + '), mas não existe no Santri importado para esse período: número digitado errado ou relatório incompleto.');
    else achar('FORA_DA_BASE', 'info', 'Nenhum relatório do Santri importado cobre a data deste manifesto: não dá para conferir.');
  }

  if (linhas.length) {
    // 2. Pedido lançado duas vezes no mesmo manifesto
    if (repetidos.length) {
      achar('PEDIDO_REPETIDO', 'erro', (repetidos.length === 1 ? 'Pedido lançado mais de uma vez neste manifesto: ' : 'Pedidos lançados mais de uma vez neste manifesto: ') + repetidos.join(', ') + '. ' +
        moedaBR_(valorRepetido) + ' da tabela estão contados em dobro' + (comValor.length > 1 ? ' e o valor pago aparece em ' + comValor.length + ' linhas (total ' + moedaBR_(valorPago) + '): confirme se não houve pagamento em dobro' : '') + '. Os cálculos abaixo já descontam as repetições.');
    }

    // 3. Valor pago × Adicional manual do Santri
    if (comValor.length > 1 && !repetidos.length) {
      if (Math.abs(valorPago - tabela) <= tol) achar('PAGAMENTO_DIVIDIDO', 'info', 'O Valor Pago está em ' + comValor.length + ' linhas (somado: ' + moedaBR_(valorPago) + ') e a soma bate com a tabela: provável pagamento em partes.');
      else achar('VALOR_PAGO_MULTIPLO', 'aviso', 'O Valor Pago está em ' + comValor.length + ' linhas (somado: ' + moedaBR_(valorPago) + ') e não bate com a tabela (' + moedaBR_(tabela) + '). Confira se não foi pago duas vezes.');
    }
    if (valorPago === null) achar('SEM_VALOR_PAGO', baixado || !m ? 'aviso' : 'info', 'Os pedidos estão na planilha de frete, mas nenhum tem Valor Pago.');
    if (cancelado && valorPago) achar('CANCELADO_COM_PAGAMENTO', 'erro', 'Manifesto cancelado no Santri, mas a planilha de frete registra ' + moedaBR_(valorPago) + ' pagos.');
    if (m && !cancelado && valorPago !== null && baixado) {
      if (valorSantri === null) achar('VALOR_DIVERGENTE', 'aviso', 'O Santri não tem ' + tituloCampo(CONFIG.CAMPO_VALOR) + ' neste manifesto, mas a planilha pagou ' + moedaBR_(valorPago) + '.');
      else if (Math.abs(valorSantri - valorPago) > tolValor) {
        achar('VALOR_DIVERGENTE', 'erro', tituloCampo(CONFIG.CAMPO_VALOR) + ' no Santri: ' + moedaBR_(valorSantri) + ' · Valor Pago na planilha: ' + moedaBR_(valorPago) + ' (diferença de ' + moedaBR_(valorPago - valorSantri) + ').');
      }
    }

    // 4. Valor pago × tabela: arredondamento, acréscimo (e a justificativa) ou pago a menos
    if (valorPago !== null && !cancelado) {
      var residual = arredondar2(valorPago - tabela);
      if (Math.abs(residual) <= tol) {
        if (Math.abs(residual) > 0.005) achar('ARREDONDAMENTO', 'info', 'Valor pago ' + (residual > 0 ? 'acima' : 'abaixo') + ' da tabela em ' + moedaBR_(Math.abs(residual)) + ': dentro da folga de arredondamento (' + moedaBR_(tol) + ').');
      } else if (residual > 0) {
        var cobre = extras > 0 && Math.abs(residual - extras) <= tol, temMotivo = motivos.length > 0;
        // Com pedidos repetidos, o valor pago a mais é, em geral, o próprio efeito da duplicação: vira informação, não um segundo problema.
        var efeitoDup = repetidos.length ? ' Provável efeito dos pedidos repetidos.' : '';
        var nv = function (n) { return repetidos.length ? 'info' : n; };
        if (cobre && temMotivo) achar('ACRESCIMO_JUSTIFICADO', nv('justificado'), 'Pago ' + moedaBR_(residual) + ' acima da tabela, coberto pelo Extra manual (' + moedaBR_(extras) + '). Motivo: ' + motivos.join('; ') + '.' + efeitoDup);
        else if (temMotivo) achar('ACRESCIMO_COM_MOTIVO', nv('aviso'), 'Pago ' + moedaBR_(residual) + ' acima da tabela' + (extras > 0 ? ', mas o Extra manual lançado é ' + moedaBR_(extras) + ' (faltam ' + moedaBR_(residual - extras) + ' para fechar)' : ' sem Extra manual lançado') + '. Motivo escrito: ' + motivos.join('; ') + '.' + efeitoDup);
        else achar('ACRESCIMO_SEM_MOTIVO', nv('erro'), 'Pago ' + moedaBR_(residual) + ' acima da tabela (' + moedaBR_(tabela) + ') sem motivo registrado' + (extras > 0 ? ' (há Extra manual de ' + moedaBR_(extras) + ', também sem motivo)' : '') + '.' + efeitoDup);
      } else {
        achar('PAGO_A_MENOS', 'aviso', 'Pago ' + moedaBR_(-residual) + ' abaixo da tabela (' + moedaBR_(tabela) + ')' + (motivos.length ? '. Motivo escrito: ' + motivos.join('; ') : '') + '.');
      }
    }

    // 5. Cruzamentos de apoio
    var vistoAlerta = {};
    pedidos.forEach(function (p) {
      p.alertas.forEach(function (a) {
        if (a.codigo === 'PEDIDO_REPETIDO') return; // já descrito acima, uma vez só
        var k = a.codigo + '|' + p.pedido; if (vistoAlerta[k]) return; vistoAlerta[k] = true;
        achar(a.codigo, ROTULOS_FRETE[a.codigo].nivel, 'Pedido ' + p.pedido + ': ' + a.texto + '.');
      });
    });
    if (m) {
      var distintos = {};
      linhas.forEach(function (l) { if (l.pedido) distintos[l.pedido] = true; });
      var qtdPedidos = Object.keys(distintos).length;
      if (typeof m.qtdEntregas === 'number' && m.qtdEntregas > 0 && qtdPedidos !== m.qtdEntregas) {
        achar('ENTREGAS_DIVERGEM', 'info', 'O Santri registra ' + m.qtdEntregas + ' entrega(s); a planilha de frete lista ' + qtdPedidos + ' pedido(s).');
      }
      var nomes = [m.nomeMotorista, m.motorista].concat(ctx.terceiro ? [ctx.terceiro.apelido, ctx.terceiro.nomeSantri] : []).filter(String);
      var estranhos = [];
      linhas.forEach(function (l) { if (l.motorista && !motoristaCombina_(l.motorista, nomes) && estranhos.indexOf(l.motorista) < 0) estranhos.push(l.motorista); });
      if (estranhos.length) achar('MOTORISTA_DIVERGE', 'info', 'Motorista na planilha de frete (' + estranhos.join(', ') + ') não combina com o do Santri (' + (m.nomeMotorista || m.motorista || '—') + ').');
      var dm = dataHoraBR(m.cadastro);
      var datas = linhas.map(function (l) { return l.data; }).filter(String).sort();
      if (dm && !dm.invalida && datas.length && (diasEntre(dm.iso, datas[0]) > 2 || diasEntre(datas[datas.length - 1], dm.iso) > 2)) {
        achar('DATA_DIVERGE', 'info', 'Data de cadastro no Santri (' + isoParaBR(dm.iso) + ') e data na planilha de frete (' + isoParaBR(datas[0]) + ') estão a mais de 2 dias.');
      }
    }
    if (num !== null && (num < 100000 || num > 999999)) achar('MANIFESTO_SUSPEITO', 'info', 'Número de manifesto fora do padrão (' + num + '): possível erro de digitação.');
  }

  // status = o achado mais grave; sem achado relevante, confere
  var principal = null;
  achados.forEach(function (a) { if (!principal || GRAVIDADE_FRETE[a.nivel] > GRAVIDADE_FRETE[principal.nivel]) principal = a; });
  var fora = achados.some(function (a) { return a.codigo === 'FORA_DA_BASE'; });
  var status = principal && principal.nivel !== 'info' ? principal.codigo : (fora ? 'FORA_DA_BASE' : 'OK');
  var semFrete = achados.filter(function (a) { return a.codigo === 'CANCELADO_SEM_FRETE' || a.codigo === 'SEM_FRETE_A_PAGAR'; })[0];
  if (status === 'OK' && !linhas.length) status = semFrete ? semFrete.codigo : 'SEM_FRETE';
  var nivel = semFrete && status === semFrete.codigo ? 'neutro' : status === 'OK' ? 'ok' : status === 'FORA_DA_BASE' ? 'neutro' : (principal ? ({ erro: 'erro', aviso: 'aviso', justificado: 'ok', info: 'neutro' })[principal.nivel] : 'ok');
  var arred = achados.filter(function (a) { return a.codigo === 'ARREDONDAMENTO'; })[0];
  var textoResumo = principal && principal.nivel !== 'info' ? principal.texto
    : fora ? achados.filter(function (a) { return a.codigo === 'FORA_DA_BASE'; })[0].texto
    : semFrete && status === semFrete.codigo ? semFrete.texto
    : arred ? arred.texto : 'O valor pago confere com a tabela' + (valorSantri !== null ? ' e com o Santri' : '') + '.';
  var difPaga = valorPago !== null && !cancelado ? arredondar2(valorPago - tabela) : 0;
  var acrescimo = difPaga > tol ? difPaga : 0;          // só o que passa da folga de arredondamento é acréscimo
  var arredondamento = Math.abs(difPaga) <= tol ? difPaga : 0;

  pedidos.forEach(function (p) { p.alertas = p.alertas.map(function (x) { return x.texto; }); });
  return {
    manifesto: num, status: status, rotulo: ROTULO_STATUS_FRETE[status] || status, explicacao: ROTULOS_FRETE[status] ? ROTULOS_FRETE[status].explicacao : '', nivel: nivel,
    resumo: textoResumo,
    achados: achados, pedidos: pedidos, motivos: motivos,
    valorSantri: valorSantri, valorPago: valorPago, tabela: tabela, extras: extras, acrescimo: acrescimo, arredondamento: arredondamento, valorRepetido: valorRepetido,
    residual: valorPago !== null ? arredondar2(valorPago - tabela) : null,
    qtdPedidos: linhas.length, statusSantri: m ? m.status : '', cancelado: cancelado
  };
}

// ── auditoria de um período ─────────────────────────────────────────────────

/** Pedidos que aparecem em mais de um manifesto: pedido → [outros manifestos]. */
function pedidosEmVariosManifestos(fretes) {
  var por = {};
  fretes.forEach(function (l) {
    if (!l.pedido || l.situacao === 'Removido') return;
    (por[l.pedido] = por[l.pedido] || {})[l.manifesto] = true;
  });
  var saida = {};
  Object.keys(por).forEach(function (p) { var ms = Object.keys(por[p]); if (ms.length > 1) saida[p] = ms.map(Number); });
  return saida;
}

/**
 * Audita todos os manifestos do período (segunda a domingo pela data de cadastro, como no resto do app).
 * @param {Object[]} manifestos  base do Santri
 * @param {Object[]} fretes      APP_FRETES
 * @param {Object[]} terceiros   cadastro
 * @param {Object[]} importacoes histórico (cobertura do Santri)
 * @param {Object} [numerosSantri] mapa dos números de manifesto de toda a base do Santri (evita ler a base inteira)
 * @param {Object[]} [todosLeves] manifesto, pedido e situação de toda a base (para achar pedido em mais de um manifesto)
 */
function auditarFretePeriodo(manifestos, fretes, terceiros, importacoes, de, ate, todosLeves, numerosSantri) {
  var idx = indexarTerceiros(terceiros);
  var ativos = fretes.filter(function (l) { return l.situacao !== 'Removido'; });
  var porManifesto = {};
  ativos.forEach(function (l) { (porManifesto[l.manifesto] = porManifesto[l.manifesto] || []).push(l); });
  var emVarios = pedidosEmVariosManifestos(todosLeves || ativos);
  var cobertura = intervalosCobertos_(importacoes, null);
  var coberto = function (iso) { return cobertura.some(function (r) { return iso >= r.de && iso <= r.ate; }); };

  var doSantri = {};
  var itens = [];
  var ctxDe = function (num, t, baseCobre) {
    var outros = {};
    (porManifesto[num] || []).forEach(function (l) { if (emVarios[l.pedido]) outros[l.pedido] = emVarios[l.pedido].filter(function (x) { return x !== num; }); });
    return { pedidoEmOutros: outros, terceiro: t, baseCobre: baseCobre };
  };

  manifestos.forEach(function (m) {
    if (m.semana < segundaDaSemana(de) || m.semana > ate) return;
    var dm0 = dataHoraBR(m.cadastro);
    if (dm0 && !dm0.invalida && (dm0.iso < de || dm0.iso > ate)) return;   // período que não começa na segunda (data de corte): vale a data do manifesto
    doSantri[m.manifesto] = true;
    // Sem Adicional manual no Santri e sem nenhum pedido na planilha de frete: não há frete a conferir (motorista da casa ou ainda sem baixa).
    var vSantri = m[CONFIG.CAMPO_VALOR];
    if (!(porManifesto[m.manifesto] || []).length && (vSantri === null || vSantri === undefined || vSantri === '')) return;
    var t = vincularTerceiro(m, idx).terceiro;
    var a = auditarManifestoFrete(m, porManifesto[m.manifesto] || [], ctxDe(m.manifesto, t, true));
    a.terceiro = t ? t.apelido : (m.nomeMotorista || m.veiculo || 'Sem identificação');
    a.cadastro = m.cadastro; a.veiculo = m.veiculo; a.empresa = m.empresa; a.noSantri = true;
    itens.push(a);
  });

  var soNaPlanilha = 0, foraDaBase = 0;
  Object.keys(porManifesto).forEach(function (k) {
    var num = Number(k);
    if (doSantri[num]) return;
    var linhas = porManifesto[k];
    var datas = linhas.map(function (l) { return l.data; }).filter(String).sort();
    if (!datas.length || datas[0] < de || datas[0] > ate) return;
    var existeFora = numerosSantri ? !!numerosSantri[num] : manifestos.some(function (m) { return m.manifesto === num; }); // está no Santri, mas em outra semana
    if (existeFora) return;
    var baseCobre = coberto(datas[0]);
    var a = auditarManifestoFrete(null, linhas, ctxDe(num, null, baseCobre));
    a.terceiro = linhas[0].motorista || 'Sem identificação'; a.cadastro = datas[0]; a.noSantri = false;
    if (baseCobre) soNaPlanilha++; else foraDaBase++;   // conta pela cobertura do Santri, não pelo status (que pode ser outro problema)
    itens.push(a);
  });

  var contagem = {}, resumo = {
    manifestos: itens.length, valorSantri: 0, valorPago: 0, tabela: 0, acrescimo: 0, arredondamento: 0, acrescimoJustificado: 0, acrescimoComMotivo: 0, acrescimoSemMotivo: 0,
    soNaPlanilha: soNaPlanilha, foraDaBase: foraDaBase, erros: 0, avisos: 0, ok: 0,
    comparados: 0, santriComparavel: 0, pagoComparavel: 0, acrescimoOutros: 0   // só os manifestos que têm valor no Santri e valor pago: comparação justa entre os dois lados
  };
  var porTerceiro = {}, motivos = {};
  itens.forEach(function (a) {
    contagem[a.status] = (contagem[a.status] || 0) + 1;
    if (a.nivel === 'erro') resumo.erros++; else if (a.nivel === 'aviso') resumo.avisos++; else if (a.nivel === 'ok') resumo.ok++;
    if (a.noSantri && a.valorSantri !== null && !a.cancelado) resumo.valorSantri += a.valorSantri;
    if (a.noSantri && a.valorSantri !== null && a.valorPago !== null && !a.cancelado) { resumo.comparados++; resumo.santriComparavel += a.valorSantri; resumo.pagoComparavel += a.valorPago; }
    if (a.valorPago !== null && !a.cancelado) { resumo.valorPago += a.valorPago; resumo.tabela += a.tabela; }
    resumo.acrescimo += a.acrescimo; resumo.arredondamento += a.arredondamento || 0;
    if (a.acrescimo > 0) {
      var cat = a.status === 'ACRESCIMO_JUSTIFICADO' ? 'acrescimoJustificado' : a.status === 'ACRESCIMO_COM_MOTIVO' ? 'acrescimoComMotivo' : a.status === 'ACRESCIMO_SEM_MOTIVO' ? 'acrescimoSemMotivo' : '';
      if (cat) resumo[cat] += a.acrescimo;
      var c = categoriaDoMotivo(a.motivos.join(' '));
      var g = motivos[c.id] = motivos[c.id] || { id: c.id, rotulo: c.rotulo, qtd: 0, valor: 0, exemplos: [] };
      g.qtd++; g.valor += a.acrescimo;
      a.motivos.forEach(function (x) { if (g.exemplos.length < 4 && g.exemplos.indexOf(x) < 0) g.exemplos.push(x); });
    }
    var t = porTerceiro[a.terceiro] = porTerceiro[a.terceiro] || { apelido: a.terceiro, qtd: 0, valorPago: 0, tabela: 0, acrescimo: 0, erros: 0, avisos: 0 };
    t.qtd++;
    if (a.valorPago !== null && !a.cancelado) { t.valorPago += a.valorPago; t.tabela += a.tabela; }
    t.acrescimo += a.acrescimo;
    if (a.nivel === 'erro') t.erros++; else if (a.nivel === 'aviso') t.avisos++;
  });
  ['valorSantri', 'valorPago', 'tabela', 'acrescimo', 'arredondamento', 'acrescimoJustificado', 'acrescimoComMotivo', 'acrescimoSemMotivo', 'santriComparavel', 'pagoComparavel'].forEach(function (k) { resumo[k] = arredondar2(resumo[k]); });
  // O que passou da tabela mas não cabe em nenhuma das três faixas acima (pedido repetido, valor diferente do Santri…).
  resumo.acrescimoOutros = Math.max(0, arredondar2(resumo.acrescimo - resumo.acrescimoJustificado - resumo.acrescimoComMotivo - resumo.acrescimoSemMotivo));

  var ordem = { erro: 0, aviso: 1, neutro: 2, ok: 3 };
  itens.sort(function (a, b) { return (ordem[a.nivel] - ordem[b.nivel]) || b.acrescimo - a.acrescimo || a.manifesto - b.manifesto; });
  return {
    de: de, ate: ate, resumo: resumo, contagem: contagem,
    itens: itens.map(function (a) { // a lista leva só o necessário; o detalhe vem do dossiê
      return {
        manifesto: a.manifesto, status: a.status, rotulo: a.rotulo, nivel: a.nivel, resumo: a.resumo, terceiro: a.terceiro, cadastro: a.cadastro, veiculo: a.veiculo || '',
        noSantri: a.noSantri, valorSantri: a.valorSantri, valorPago: a.valorPago, tabela: a.tabela, acrescimo: a.acrescimo, qtdPedidos: a.qtdPedidos, achados: a.achados.length
      };
    }),
    porTerceiro: Object.keys(porTerceiro).map(function (k) {
      var t = porTerceiro[k]; t.valorPago = arredondar2(t.valorPago); t.tabela = arredondar2(t.tabela); t.acrescimo = arredondar2(t.acrescimo); return t;
    }).sort(function (a, b) { return b.acrescimo - a.acrescimo || (a.apelido < b.apelido ? -1 : 1); }),
    motivos: Object.keys(motivos).map(function (k) { motivos[k].valor = arredondar2(motivos[k].valor); return motivos[k]; }).sort(function (a, b) { return b.valor - a.valor; })
  };
}
