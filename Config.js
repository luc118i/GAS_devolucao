/**
 * Configuração fixa do Web App de Controle de Terceirizados.
 * Aqui ficam os nomes das abas e das colunas. Os dados ficam nas abas APP_* da própria planilha.
 */
var CONFIG = {
  /** Aparece no rodapé da tela: confirma qual código a implantação está rodando. Mude a cada push. */
  VERSAO: '2026-11-11 r1 (fase 2: notas fiscais)',

  NOME_APP: 'SR_dados/Controle de terceirizados',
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

  /** Coluna do relatório que vale como valor a pagar do manifesto (id em CAMPOS). */
  CAMPO_VALOR: 'adicionalManual',

  /** Status do Santri que encerram o manifesto. Os demais contam como "em aberto". */
  STATUS_BAIXADO: 'Baixado',
  STATUS_CANCELADO: 'Cancelado',

  LIMITES: {
    arquivoBase64: 20 * 1024 * 1024,
    linhasPorArquivo: 5000,
    diasPorConsulta: 70,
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
