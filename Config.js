/**
 * Configuração fixa do Web App de Controle de Terceirizados.
 * Aqui ficam os nomes das abas e das colunas. Os dados ficam nas abas APP_* da própria planilha.
 */
var CONFIG = {
  /** Aparece no rodapé da tela: confirma qual código a implantação está rodando. Mude a cada push. */
  VERSAO: '2026-11-27 r27 (cobertura de frete)',
  ROTULO_VALOR: 'Valor a pagar',   // como a tela chama o Adicional manual do Santri (o nome técnico fica só na explicação)
  VERSAO_CACHE: 'c8',   // sobe quando muda o formato de uma resposta em cache (evita servir a resposta antiga após o deploy)

  NOME_APP: 'SR_dados/Controle de terceirizados',
  /** Dados que aparecem no cabeçalho e no rodapé do relatório de serviços. Campo vazio não aparece. Falta preencher `contato` (telefone/e-mail), se quiser que apareça. */
  EMPRESA: { nome: 'Soreparos', razaoSocial: 'SR ACABAMENTOS E MATERIAIS PARA CONSTRUCAO LTDA', cnpj: '26.443.804/0001-59', endereco: 'SIA Trecho 1, S/N, Lote 1010/1040, Zona Industrial (Guará), Brasília/DF · CEP 71.200-010', contato: '' },

  FAVICON_URL: 'https://cdn.soreparos.com.br/wp-content/uploads/2026/10/Ico-SR-PNG-300x300.png',

  /** ID da planilha. Vazio = planilha à qual o script está vinculado. Pode ser sobrescrito pela propriedade de script PLANILHA_ID. */
  PLANILHA_ID: '',

  /** Abas criadas pelo setup. Nenhuma aba existente é alterada. */
  ABA_MANIFESTOS: 'APP_MANIFESTOS',
  ABA_TERCEIROS: 'APP_TERCEIROS',
  ABA_IMPORTACOES: 'APP_IMPORTACOES',
  ABA_LOG: 'LOG_APP',
  /** Fase 2: notas fiscais dos terceiros (criada pelo setup). */
  ABA_NOTAS: 'APP_NOTAS',
  /** Pagamento de manifestos (trilha só de acréscimo: vale a última linha de cada manifesto). */
  ABA_PAGAMENTOS: 'APP_PAGAMENTOS',

  /** Fase 3: auditoria de frete. A planilha de frete é lida (só leitura) e copiada para as abas abaixo. */
  ABA_FRETES: 'APP_FRETES',
  ABA_FRETES_HIST: 'APP_FRETES_HIST',
  ABA_SINCRONIZACOES: 'APP_SINCRONIZACOES',
  /** Entregas dos motoboys vindas do Santri (uma linha por entrega do relatório), para a tela "Análise de motoboy" abrir sem novo envio. */
  ABA_MOTOBOY: 'APP_MOTOBOY',
  /** Frete cobrado do cliente por pedido (relatório "Relação de fretes sobre vendas" do Santri), para comparar com o frete pago ao motoboy. */
  ABA_FRETE_VENDAS: 'APP_FRETE_VENDAS',
  /** Tela "Cobertura de frete": pedidos de cada manifesto (todos os motoristas) e vendas com frete e custo. */
  ABA_COB_ENTREGAS: 'APP_COB_ENTREGAS',
  ABA_COB_VENDAS: 'APP_COB_VENDAS',

  FRETE: {
    /** ID da planilha de frete (a "[SR] Produção P.C.P."). Vem da propriedade de script FRETE_PLANILHA_ID. */
    ABA_ORIGEM: 'ENTREGA & TONELADA 2',
    /** Até quanto a diferença entre o Valor Pago e a soma da tabela é só arredondamento (o valor é fechado à mão). */
    TOLERANCIA_ARREDONDAMENTO: 10,
    /** Diferença aceita entre o Adicional manual do Santri e o Valor Pago da planilha. */
    TOLERANCIA_VALOR: 0.01,
    /**
     * Tarifa por vigência (a mais recente com `desde` <= data do pedido vale). TONELADA = R$ por tonelada;
     * ENTREGA = base, e até `entregaMax` conforme distância ou dificuldade: tudo acima da base precisa de Motivo.
     * `motoboyMinimo` = o mínimo por entrega quando o motorista do pedido é "MOTOBOY" (coluna Motorista da planilha de frete): abaixo
     * disso pede revisão; acima não exige motivo, porque é um mínimo e não uma base.
     * Antes da primeira vigência não há regra cadastrada (acrescente linhas aqui para auditar o período antigo).
     */
    TARIFAS: [
      { desde: '2026-09-01', tonelada: 110, entregaBase: 95, entregaMax: 150, motoboyMinimo: 55 }
    ],
    /** Se uma leitura fizer sumir mais que isto (e mais de 50 linhas), nada é gravado sem confirmação. */
    LIMITE_REMOCAO: 0.2,
    /** Cabeçalhos da aba de origem. As colunas são achadas pelo texto, nunca pela posição. */
    COLUNAS: {
      responsavel: 'Responsável', data: 'DATA', pedido: 'PEDIDO', peso: 'PESO', custo: 'Custo por', tipo: 'TIPO', valor: 'VALOR',
      manifesto: 'MANIFESTO', motorista: 'Motorista', valorPago: 'Valor Pago', extra: 'Extra Manual', motivo: 'Motivo'
    },
    OBRIGATORIAS: ['pedido', 'tipo', 'valor', 'manifesto', 'valorPago']
  },

  /**
   * Motoboys: motoristas do Santri que entregam de moto. A tela "Análise de motoboy" os reconhece pelo código do motorista
   * (o número antes do nome, ex.: "479.261 - VERTEX BRASIL"), sem pontos. Para incluir outro, acrescente o código aqui.
   */
  MOTOBOY: {
    CODIGOS: ['479261', '453504', '125577'],
    /** Até quanto o Adicional manual do Santri pode diferir do frete dos pedidos e ainda contar como arredondamento. Curta de propósito: no motoboy R$ 5 a menos por pedido já é diferença. */
    TOLERANCIA_ARREDONDAMENTO: 1,
    /** Pedido que não está no relatório de fretes só conta como "sem frete cobrado" a partir de tantos dias depois do início do período exportado (o pedido pode ter sido recebido antes da entrega). */
    MARGEM_COBERTURA_DIAS: 15
  },

  /** Coluna do relatório que vale como valor a pagar do manifesto (id em CAMPOS). */
  CAMPO_VALOR: 'adicionalManual',

  /**
   * Lojas que vendem com frete. Um relatório de fretes que não traga todas elas não permite dizer que um pedido ausente ficou sem
   * frete cobrado: o pedido pode ser de uma loja que ficou de fora.
   * A Liven não entra: as vendas dela não fazem parte desta análise.
   */
  LOJAS: ['SIA', 'ASA NORTE', 'ASA SUL'],

  /** Status do Santri que encerram o manifesto. Os demais contam como "em aberto". */
  STATUS_BAIXADO: 'Baixado',
  STATUS_CANCELADO: 'Cancelado',

  LIMITES: {
    arquivoBase64: 20 * 1024 * 1024,
    linhasPorArquivo: 5000,
    diasPorConsulta: 70,
    diasMotoboy: 120,   // a análise de motoboy aceita arquivos de até este período (contados entre o primeiro e o último manifesto)
    diasCobertura: 120,
    linhasCobertura: 80000,   // linhas já filtradas pelo navegador que um envio da cobertura aceita
    tamanhoTexto: 300
  }
};

/**
 * Colunas do relatório "Relação manifestos" do Santri, na ordem em que saem.
 * `titulo` é o texto do cabeçalho no arquivo e também o cabeçalho na aba APP_MANIFESTOS:
 * as colunas são achadas pelo texto, nunca pela posição.
 * `obrigatorio` = sem ela o arquivo é recusado. As demais são guardadas quando vêm.
 */
var CAMPOS = [
  { id: 'empresa', titulo: 'Empresa', tipo: 'texto', obrigatorio: true },
  { id: 'manifesto', titulo: 'Manifesto', tipo: 'inteiro', obrigatorio: true },
  { id: 'cadastro', titulo: 'Data de cadastro', tipo: 'datahora', obrigatorio: true },
  { id: 'status', titulo: 'Status', tipo: 'texto', obrigatorio: true },
  { id: 'baixa', titulo: 'Data de baixa', tipo: 'datahora' },
  { id: 'motorista', titulo: 'Motorista', tipo: 'texto', obrigatorio: true },
  { id: 'ciencia', titulo: 'Data/hora ciência motorista', tipo: 'datahora' },
  { id: 'tempoVida', titulo: 'Tempo de vida do manifesto', tipo: 'texto' },
  { id: 'doca', titulo: 'Doca', tipo: 'texto' },
  { id: 'adicionalManual', titulo: 'Adicional manual', tipo: 'numero', obrigatorio: true },
  { id: 'adicionalVenda', titulo: 'Adicional da venda', tipo: 'numero' },
  { id: 'rpa', titulo: 'RPA', tipo: 'numero' },
  { id: 'valorProdutos', titulo: 'Valor produtos', tipo: 'numero' },
  { id: 'valorRetornado', titulo: 'Valor retornado', tipo: 'numero' },
  { id: 'pesoRetornado', titulo: 'Peso retornado', tipo: 'numero' },
  { id: 'capacidade', titulo: 'Capacidade', tipo: 'numero' },
  { id: 'pesoProdutos', titulo: 'Peso dos produtos', tipo: 'numero' },
  { id: 'lotacao', titulo: '% lotação', tipo: 'numero' },
  { id: 'volumeProdutos', titulo: 'Volume dos produtos', tipo: 'numero' },
  { id: 'ocupacao', titulo: '% ocupação', tipo: 'numero' },
  { id: 'kmInicial', titulo: 'Km inicial', tipo: 'numero' },
  { id: 'kmFinal', titulo: 'Km final', tipo: 'numero' },
  { id: 'kmRodados', titulo: 'Km rodados', tipo: 'numero' },
  { id: 'veiculo', titulo: 'Veículo', tipo: 'texto', obrigatorio: true },
  { id: 'qtdEnderecos', titulo: 'Quantidade de endereços', tipo: 'numero' },
  { id: 'qtdEntregas', titulo: 'Quantidade de entregas', tipo: 'numero' },
  { id: 'qtdRetornos', titulo: 'Quantidade de retornos', tipo: 'numero' },
  { id: 'pctRetornadas', titulo: '% entregas retornadas', tipo: 'numero' },
  { id: 'transportadora', titulo: 'Empresa de transporte', tipo: 'texto' },
  { id: 'usuarioInsercao', titulo: 'Usuário de inserção', tipo: 'texto' },
  { id: 'usuarioBaixa', titulo: 'Usuário de baixa', tipo: 'texto' },
  { id: 'inicioEntrega', titulo: 'Data/hora início entrega', tipo: 'datahora' },
  { id: 'terminoEntrega', titulo: 'Data/hora término entrega', tipo: 'datahora' }
];

/**
 * Colunas de controle na APP_MANIFESTOS, depois das do Santri.
 * Chave = código da empresa + número do manifesto (o que impede duplicidade).
 * As de rastreio dizem de qual arquivo e de qual linha veio cada registro.
 */
var CAMPOS_SISTEMA = [
  { id: 'chave', titulo: 'Chave', tipo: 'texto' },
  { id: 'codMotorista', titulo: 'Cód. motorista', tipo: 'texto' },
  { id: 'nomeMotorista', titulo: 'Nome motorista', tipo: 'texto' },
  { id: 'semana', titulo: 'Semana (início)', tipo: 'data' },
  { id: 'semanaFim', titulo: 'Semana (fim)', tipo: 'data' },
  { id: 'importacao', titulo: 'Importação', tipo: 'texto' },
  { id: 'arquivo', titulo: 'Arquivo', tipo: 'texto' },
  { id: 'linhaArquivo', titulo: 'Linha no arquivo', tipo: 'numero' },
  { id: 'importadoEm', titulo: 'Importado em', tipo: 'datahora' },
  { id: 'atualizadoEm', titulo: 'Atualizado em', tipo: 'datahora' },
  { id: 'ultimaImportacao', titulo: 'Última importação', tipo: 'texto' }
];

/** Cadastro de terceiros (APP_TERCEIROS). Placas e códigos aceitam vários valores separados por "/". */
var CAMPOS_TERCEIRO = [
  { id: 'apelido', titulo: 'Terceiro', tipo: 'texto' },
  { id: 'placas', titulo: 'Placa(s)', tipo: 'texto' },
  { id: 'tipo', titulo: 'Tipo de veículo', tipo: 'texto' },
  { id: 'codigos', titulo: 'Cód. Santri', tipo: 'texto' },
  { id: 'nomeSantri', titulo: 'Nome no Santri', tipo: 'texto' },
  { id: 'ativo', titulo: 'Ativo', tipo: 'texto' },
  { id: 'origem', titulo: 'Origem', tipo: 'texto' }
];

/**
 * Notas fiscais dos terceiros (APP_NOTAS), uma por linha. A NFS-e não traz período nem manifestos,
 * então o período coberto (`inicio` a `fim`, segunda a domingo) é informado junto com a nota.
 * `emissao` leva a hora porque o manifesto baixado depois da emissão não podia estar na nota.
 */
var CAMPOS_NOTA = [
  { id: 'chave', titulo: 'Chave', tipo: 'texto' },
  { id: 'terceiro', titulo: 'Terceiro', tipo: 'texto' },
  { id: 'numero', titulo: 'Número da NF', tipo: 'texto' },
  { id: 'emissao', titulo: 'Emissão', tipo: 'datahora' },
  { id: 'valor', titulo: 'Valor da NF', tipo: 'numero' },
  { id: 'inicio', titulo: 'Período (início)', tipo: 'data' },
  { id: 'fim', titulo: 'Período (fim)', tipo: 'data' },
  { id: 'cnpj', titulo: 'CNPJ do prestador', tipo: 'texto' },
  { id: 'chaveAcesso', titulo: 'Chave de acesso', tipo: 'texto' },
  { id: 'arquivo', titulo: 'Arquivo (PDF)', tipo: 'texto' },
  { id: 'obs', titulo: 'Observação', tipo: 'texto' },
  { id: 'registradoEm', titulo: 'Registrado em', tipo: 'datahora' },
  { id: 'usuario', titulo: 'Registrado por', tipo: 'texto' }
];

/**
 * Pagamento dos manifestos (APP_PAGAMENTOS). Só se acrescenta: o estado atual de um manifesto é a sua última linha.
 * `nota` guarda a chave da NF que o pagou (e também diz quais manifestos a NF cobriu); desfazer grava "Não" com a nota em branco.
 */
var CAMPOS_PAGAMENTO = [
  { id: 'manifesto', titulo: 'Manifesto', tipo: 'inteiro' },
  { id: 'pago', titulo: 'Pago', tipo: 'texto' },
  { id: 'nota', titulo: 'Chave da NF', tipo: 'texto' },
  { id: 'numeroNf', titulo: 'Número da NF', tipo: 'texto' },
  { id: 'valor', titulo: 'Valor', tipo: 'numero' },
  { id: 'registradoEm', titulo: 'Registrado em', tipo: 'datahora' },
  { id: 'usuario', titulo: 'Registrado por', tipo: 'texto' }
];

/**
 * Cópia do frete (APP_FRETES), uma linha por pedido da planilha de frete. Nada aqui é digitado:
 * a aba é escrita pela sincronização. Linhas que somem da origem ficam como "Removido" (trilha de auditoria).
 */
var CAMPOS_FRETE = [
  { id: 'chave', titulo: 'Chave', tipo: 'texto' },
  { id: 'manifesto', titulo: 'Manifesto', tipo: 'inteiro' },
  { id: 'pedido', titulo: 'Pedido', tipo: 'texto' },
  { id: 'data', titulo: 'Data', tipo: 'data' },
  { id: 'peso', titulo: 'Peso (kg)', tipo: 'numero' },
  { id: 'custo', titulo: 'Custo por', tipo: 'numero' },
  { id: 'tipo', titulo: 'Tipo', tipo: 'texto' },
  { id: 'valor', titulo: 'Valor da tabela', tipo: 'numero' },
  { id: 'motorista', titulo: 'Motorista (planilha)', tipo: 'texto' },
  { id: 'valorPago', titulo: 'Valor pago', tipo: 'numero' },
  { id: 'extra', titulo: 'Extra manual', tipo: 'numero' },
  { id: 'motivo', titulo: 'Motivo', tipo: 'texto' },
  { id: 'responsavel', titulo: 'Responsável', tipo: 'texto' },
  { id: 'linhaOrigem', titulo: 'Linha na planilha de frete', tipo: 'numero' },
  { id: 'situacao', titulo: 'Situação', tipo: 'texto' },
  { id: 'primeiraLeitura', titulo: 'Primeira leitura', tipo: 'datahora' },
  { id: 'ultimaLeitura', titulo: 'Última leitura', tipo: 'datahora' },
  { id: 'alteradoEm', titulo: 'Alterado em', tipo: 'datahora' },
  { id: 'sincronizacao', titulo: 'Sincronização', tipo: 'texto' }
];

/** Trilha de auditoria: cada mudança vista na planilha de frete entre uma leitura e outra. */
var CAMPOS_FRETE_HIST = [
  { id: 'quando', titulo: 'Quando', tipo: 'datahora' },
  { id: 'sincronizacao', titulo: 'Sincronização', tipo: 'texto' },
  { id: 'evento', titulo: 'Evento', tipo: 'texto' },
  { id: 'manifesto', titulo: 'Manifesto', tipo: 'inteiro' },
  { id: 'pedido', titulo: 'Pedido', tipo: 'texto' },
  { id: 'campo', titulo: 'Campo', tipo: 'texto' },
  { id: 'de', titulo: 'De', tipo: 'texto' },
  { id: 'para', titulo: 'Para', tipo: 'texto' },
  { id: 'linhaOrigem', titulo: 'Linha na planilha de frete', tipo: 'numero' },
  { id: 'usuario', titulo: 'Usuário', tipo: 'texto' }
];

/**
 * Entregas dos motoboys (APP_MOTOBOY), uma por linha do relatório "Relação manifestos" com entregas. Os dados do manifesto
 * (motorista, adicional manual, status) se repetem em cada linha dele; manifesto sem entregas fica com uma linha de pedido vazio.
 * Importar de novo o mesmo manifesto substitui as linhas dele.
 */
var CAMPOS_MOTOBOY = [
  { id: 'chave', titulo: 'Chave', tipo: 'texto' },
  { id: 'manifesto', titulo: 'Manifesto', tipo: 'inteiro' },
  { id: 'data', titulo: 'Data', tipo: 'data' },
  { id: 'cadastro', titulo: 'Data de cadastro', tipo: 'datahora' },
  { id: 'status', titulo: 'Status', tipo: 'texto' },
  { id: 'codMotorista', titulo: 'Cód. motorista', tipo: 'texto' },
  { id: 'motorista', titulo: 'Motorista', tipo: 'texto' },
  { id: 'veiculo', titulo: 'Veículo', tipo: 'texto' },
  { id: 'adicionalManual', titulo: 'Adicional manual', tipo: 'numero' },
  { id: 'qtdEntregas', titulo: 'Quantidade de entregas', tipo: 'numero' },
  { id: 'qtdEnderecos', titulo: 'Quantidade de endereços', tipo: 'numero' },
  { id: 'pesoProdutos', titulo: 'Peso dos produtos', tipo: 'numero' },
  { id: 'entrega', titulo: 'Entrega', tipo: 'texto' },
  { id: 'nota', titulo: 'Número nota', tipo: 'texto' },
  { id: 'pedido', titulo: 'Pedido', tipo: 'texto' },
  { id: 'cliente', titulo: 'Cliente', tipo: 'texto' },
  { id: 'retorno', titulo: 'Tipo retorno', tipo: 'texto' },
  { id: 'origem', titulo: 'Local de estoque', tipo: 'texto' },
  { id: 'peso', titulo: 'Peso', tipo: 'numero' },
  { id: 'valorProdutos', titulo: 'Valor produtos', tipo: 'numero' },
  { id: 'rota', titulo: 'Rota', tipo: 'texto' },
  { id: 'logradouro', titulo: 'Logradouro', tipo: 'texto' },
  { id: 'numero', titulo: 'Número', tipo: 'texto' },
  { id: 'complemento', titulo: 'Complemento', tipo: 'texto' },
  { id: 'bairro', titulo: 'Bairro', tipo: 'texto' },
  { id: 'cidade', titulo: 'Cidade', tipo: 'texto' },
  { id: 'estado', titulo: 'Estado', tipo: 'texto' },
  { id: 'cep', titulo: 'CEP', tipo: 'texto' },
  { id: 'importadoEm', titulo: 'Importado em', tipo: 'datahora' },
  { id: 'usuario', titulo: 'Importado por', tipo: 'texto' },
  { id: 'arquivo', titulo: 'Arquivo', tipo: 'texto' }
];

var CAMPOS_COB_ENTREGA = [
  { id: 'chave', titulo: 'Chave', tipo: 'texto' },
  { id: 'manifesto', titulo: 'Manifesto', tipo: 'inteiro' },
  { id: 'data', titulo: 'Data de cadastro', tipo: 'data' },
  { id: 'status', titulo: 'Status', tipo: 'texto' },
  { id: 'codMotorista', titulo: 'Código do motorista', tipo: 'texto' },
  { id: 'motorista', titulo: 'Motorista', tipo: 'texto' },
  { id: 'veiculo', titulo: 'Veículo', tipo: 'texto' },
  { id: 'adicionalManual', titulo: 'Adicional manual', tipo: 'numero' },
  { id: 'pedido', titulo: 'Pedido', tipo: 'texto' },
  { id: 'cliente', titulo: 'Cliente', tipo: 'texto' },
  { id: 'bairro', titulo: 'Bairro', tipo: 'texto' },
  { id: 'cidade', titulo: 'Cidade', tipo: 'texto' },
  { id: 'peso', titulo: 'Peso', tipo: 'numero' },
  { id: 'importadoEm', titulo: 'Importado em', tipo: 'datahora' },
  { id: 'arquivo', titulo: 'Arquivo', tipo: 'texto' }
];

/** Vendas e devoluções (APP_COB_VENDAS), uma linha por pedido ou devolução. */
var CAMPOS_COB_VENDA = [
  { id: 'chave', titulo: 'Chave', tipo: 'texto' },
  { id: 'tipo', titulo: 'Tipo', tipo: 'texto' },
  { id: 'pedido', titulo: 'Pedido ou devolução', tipo: 'texto' },
  { id: 'data', titulo: 'Data de recebimento', tipo: 'data' },
  { id: 'empresa', titulo: 'Empresa', tipo: 'texto' },
  { id: 'cliente', titulo: 'Cliente', tipo: 'texto' },
  { id: 'frete', titulo: 'Frete', tipo: 'numero' },
  { id: 'liquido', titulo: 'Valor líquido', tipo: 'numero' },
  { id: 'custo', titulo: 'Custo', tipo: 'numero' },
  { id: 'pedidoOrigem', titulo: 'Pedido de origem', tipo: 'texto' },
  { id: 'importadoEm', titulo: 'Importado em', tipo: 'datahora' },
  { id: 'arquivo', titulo: 'Arquivo', tipo: 'texto' }
];

/** Frete cobrado do cliente (APP_FRETE_VENDAS), uma linha por pedido do relatório "Relação de fretes sobre vendas" (linhas PED; as devoluções não entram). */
var CAMPOS_FRETE_VENDA = [
  { id: 'chave', titulo: 'Chave', tipo: 'texto' },
  { id: 'pedido', titulo: 'Pedido', tipo: 'texto' },
  { id: 'data', titulo: 'Data de recebimento', tipo: 'data' },
  { id: 'cliente', titulo: 'Cliente', tipo: 'texto' },
  { id: 'valorPedido', titulo: 'Valor líquido do pedido', tipo: 'numero' },
  { id: 'tipoFrete', titulo: 'Tipo de frete', tipo: 'texto' },
  { id: 'valorFrete', titulo: 'Valor do frete', tipo: 'numero' },
  { id: 'pct', titulo: '% frete', tipo: 'numero' },
  { id: 'vendedor', titulo: 'Vendedor', tipo: 'texto' },
  { id: 'empresa', titulo: 'Empresa', tipo: 'texto' },
  { id: 'importadoEm', titulo: 'Importado em', tipo: 'datahora' },
  { id: 'usuario', titulo: 'Importado por', tipo: 'texto' },
  { id: 'arquivo', titulo: 'Arquivo', tipo: 'texto' }
];

var CAMPOS_SINCRONIZACAO = [
  { id: 'id', titulo: 'Sincronização', tipo: 'texto' },
  { id: 'quando', titulo: 'Quando', tipo: 'datahora' },
  { id: 'usuario', titulo: 'Usuário', tipo: 'texto' },
  { id: 'origem', titulo: 'Aba de origem', tipo: 'texto' },
  { id: 'planilhaId', titulo: 'ID da planilha de frete', tipo: 'texto' },
  { id: 'gid', titulo: 'ID da aba (gid)', tipo: 'texto' },
  { id: 'lidas', titulo: 'Linhas lidas', tipo: 'numero' },
  { id: 'novos', titulo: 'Novas', tipo: 'numero' },
  { id: 'alteradas', titulo: 'Alteradas', tipo: 'numero' },
  { id: 'removidas', titulo: 'Removidas', tipo: 'numero' },
  { id: 'iguais', titulo: 'Sem alteração', tipo: 'numero' },
  { id: 'ignoradas', titulo: 'Ignoradas', tipo: 'numero' },
  { id: 'manifestos', titulo: 'Manifestos', tipo: 'numero' },
  { id: 'valorPago', titulo: 'Total valor pago', tipo: 'numero' },
  { id: 'avisos', titulo: 'Avisos', tipo: 'texto' }
];

var CAMPOS_IMPORTACAO = [
  { id: 'id', titulo: 'Importação', tipo: 'texto' },
  { id: 'quando', titulo: 'Quando', tipo: 'datahora' },
  { id: 'usuario', titulo: 'Usuário', tipo: 'texto' },
  { id: 'arquivo', titulo: 'Arquivo', tipo: 'texto' },
  { id: 'emitido', titulo: 'Emitido no Santri', tipo: 'texto' },
  { id: 'filtros', titulo: 'Filtros do relatório', tipo: 'texto' },
  { id: 'lidas', titulo: 'Linhas lidas', tipo: 'numero' },
  { id: 'novos', titulo: 'Novos', tipo: 'numero' },
  { id: 'atualizados', titulo: 'Atualizados', tipo: 'numero' },
  { id: 'iguais', titulo: 'Sem alteração', tipo: 'numero' },
  { id: 'erros', titulo: 'Com erro', tipo: 'numero' },
  { id: 'valor', titulo: 'Total adicional manual', tipo: 'numero' },
  { id: 'hash', titulo: 'Assinatura do arquivo', tipo: 'texto' }
];
