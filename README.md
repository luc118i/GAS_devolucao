# Controle de terceirizados — Web App (Google Apps Script)

Substitui a digitação da planilha *[SR] Controle tercerizados*: importa a **Relação manifestos** do Santri,
guarda um manifesto por linha e calcula o total de cada terceiro por semana, que hoje é digitado à mão
em "Semana N / Valor" nas abas mensais.

**Fase 1 (esta versão):** importação, validação, prévia, gravação e consulta por semana e por mês.
**Fase 2 (primeira parte):** registro da NF do terceiro e conferência contra os manifestos da semana que ela cobre
(tela **Notas fiscais**, aba `APP_NOTAS`). Veja a seção "Fase 2" abaixo.
**Fase 3:** auditoria de frete: cada manifesto do Santri contra a planilha de frete (`[SR] Produção P.C.P.`), com a trilha do que mudou. Veja "Fase 3" abaixo.

## Propósito e limites

**Em uma frase:** o Santri registra a operação (o que foi entregue); este app controla o pagamento aos terceiros
(o que já foi pago, em qual nota, e se o valor está certo). É uma **camada de conciliação, auditoria e controle**
sobre o Santri, não um segundo Santri.

### O que o app faz que o Santri não faz

| Pergunta de controle | Santri | Este app |
|---|---|---|
| Este manifesto já foi pago? Em qual NF? | Não guarda | Guarda em `APP_PAGAMENTOS`, só com acréscimos (trilha completa) |
| A NF do terceiro bate com o que ele prestou? | Não recebe NF | Lê o PDF da nota, soma os manifestos escolhidos e dá o veredito |
| Quem é o favorecido do pagamento? | Só motorista e placa | Agrupa placas e códigos num **terceiro**; separa terceiro de motorista da casa |
| O frete pago está correto? | Só o "Adicional manual" | Cruza com a planilha de frete e as tarifas e aponta exceções |
| Corte por ciclo de pagamento (ex.: terça até hoje) | Filtros de data | Semana, mês, data de corte e escolha manual dos manifestos |
| O valor mudou depois que eu conferi? | Sobrescreve | Mostra o que mudou entre importações e o que ainda está em aberto |
| Documento para o contador emitir a nota | Relatório genérico | Relatório de serviços só com os manifestos que serão pagos |

### Fonte da verdade

- **Manifestos** (cadastro, baixa, status, Adicional manual): **o Santri manda**. O app só guarda uma cópia
  congelada, para conferir. Se divergirem, corrige-se no Santri e importa-se de novo. Não se edita manifesto no app.
- **Pagamentos, notas fiscais, terceiros e trilha de auditoria:** **o app manda**. O Santri não tem esses dados.
- **Frete pago:** a planilha de frete manda; o app lê e audita, sem alterá-la.

### O que o app não deve virar

- Uma réplica das telas do Santri (lista de manifestos por status sem objetivo de conferência).
- Um lugar para corrigir manifesto, valor ou status.
- Uma fonte de relatório operacional (entregas, roteirização, devoluções).

Antes de acrescentar uma tela ou um campo, a pergunta é: isso ajuda a **conferir, controlar um pagamento ou deixar
rastro de auditoria**? Se não, provavelmente é do Santri.

### Riscos conhecidos

- **Dependência de importação manual.** A base é tão atual quanto a última importação. Mitigação: a data da base
  aparece nas telas e a conferência de NF avisa dias que nenhum relatório importado cobre.
- **Valor que muda até a baixa.** Manifesto em aberto pode mudar de valor. Mitigação: é sinalizado como "em aberto"
  e a conferência avisa que o total pode mudar.
- **Pagamento marcado só no app.** Se alguém pagar fora do fluxo e não registrar, o app não sabe. Mitigação: o
  registro da NF marca os manifestos como pagos, e o aviso de "já consta como pago" evita pagar em dobro.

### Como saber se vale a pena (a definir com a operação)

Sugestão de medidas, a acompanhar por alguns ciclos de pagamento:

- Tempo para fechar um ciclo de pagamento (do arquivo do Santri às notas conferidas).
- Pagamentos em dobro evitados (R$ e quantidade).
- Divergências de frete encontradas e corrigidas (R$).
- Notas que não batiam e foram acertadas antes do pagamento.

### Pontos em aberto

- Existe forma de trazer os dados do Santri sem exportação manual (API, relatório agendado por e-mail, acesso à base)?
  É a mudança que mais aumentaria o valor do app.
- Quem é o dono do pagamento: quem registra a NF e marca os manifestos como pagos?

## Regras confirmadas

| Regra | Como ficou |
|---|---|
| Valor do manifesto | Coluna **Adicional manual** do relatório (`CONFIG.CAMPO_VALOR`). |
| Valor da semana | Soma do Adicional manual dos manifestos **não cancelados** do terceiro na semana. |
| Semana | **Segunda a domingo**, pela **Data de cadastro** do manifesto. |
| Onde grava | Só nas abas novas `APP_*`. As abas mensais e as demais não são tocadas. |
| Terceiro do manifesto | Pela **placa** (coluna Veículo); sem placa cadastrada, pelo código do motorista no Santri. |

## Fluxo da importação

1. **Arquivo:** arraste a Relação manifestos em `.ods` ou `.xlsx` (o `.xls` antigo não é aceito).
2. **Conferência:** nada é gravado ainda. A tela mostra:
   - cada linha como **Novo**, **Atualiza** (com o que mudou, campo a campo), **Sem alteração** ou **Erro**;
   - se a quantidade e a soma do Adicional manual batem com o **Total geral** do próprio relatório;
   - os totais por semana e por terceiro que o arquivo produz;
   - terceiros que entrarão no cadastro e códigos do Santri reconhecidos pela placa.
3. **Confirmar:** grava os novos, atualiza os que mudaram e registra a importação.

### O que recusa uma linha (erro)
- Data de cadastro vazia ou inválida (sem ela não há semana).
- Adicional manual que não é número.
- Manifesto repetido dentro do mesmo arquivo (a segunda ocorrência).

### O que só avisa
- Manifesto ainda não baixado (o valor pode mudar: importe de novo depois da baixa).
- Manifesto cancelado (não entra no total).
- Baixado sem Adicional manual, valor negativo, sem placa, sem motorista.
- Valor de manifesto já baixado que mudou em relação ao que estava gravado.
- Motorista diferente do cadastrado para a placa, ou placa fora do cadastro.
- Linhas do arquivo que não são manifestos, colunas que não vieram, datas fora do período filtrado.

### Duplicidade
- A chave é **código da empresa + número do manifesto** (ex.: `1-174891`).
- Importar o mesmo arquivo de novo não duplica: tudo aparece como "Sem alteração" e nada é gravado.
- Clique repetido em Confirmar não grava duas vezes (identificador do envio, 6 h).
- A gravação roda sob trava e relê o arquivo. Se a base mudou desde a prévia, nada é gravado.
- Se a gravação falhar no meio, importe o mesmo arquivo de novo: entra só o que faltou.

### Rastreio
Cada linha da `APP_MANIFESTOS` guarda a importação, o arquivo, a **linha no arquivo** e a data. Na tela,
o detalhe do terceiro mostra essa origem em cada manifesto. Alterações ficam na `LOG_APP` com antes e depois.

## Abas criadas pelo `setup`

| Aba | Conteúdo |
|---|---|
| `APP_MANIFESTOS` | Um manifesto por linha: as 33 colunas do Santri, chave, código e nome do motorista, semana e rastreio. |
| `APP_TERCEIROS` | Terceiro, Placa(s), Tipo de veículo, Cód. Santri, Nome no Santri, Ativo, Origem. Editável à mão. |
| `APP_IMPORTACOES` | Uma linha por arquivo gravado: quem, quando, filtros do relatório, contagens e assinatura do arquivo. |
| `LOG_APP` (oculta) | Importações, alterações de manifesto, linhas recusadas e erros com código. |

O cadastro de terceiros nasce da aba mensal mais recente (Motorista, Placa, Tipo de veículo). O código do
Santri é preenchido na primeira importação em que a placa aparece. Placas e códigos aceitam vários valores
separados por `/`. Para tirar um terceiro da lista sem apagar, escreva `Não` em **Ativo**.

## Telas

- **Manifestos por semana:** navegação por semana, total, manifestos, terceiros e em aberto. Uma linha por
  terceiro do cadastro, inclusive os sem manifesto. Clicar abre os manifestos e a origem de cada um.
- **Mês:** terceiros × semanas que começam no mês, no formato da aba mensal, com totais.
- **Relatório de serviços (para o contador):** na página do terceiro, "Gerar relatório para a nota" monta uma folha A4 (logo, título, dados do prestador, resumo com o valor total, lista de manifestos, observações e rodapé com empresa/CNPJ) para imprimir ou salvar em PDF. Usa o período aberto e exclui cancelados. Antes da folha há uma lista para escolher quais manifestos serão pagos (padrão: os baixados que ainda não foram pagos, com a indicação "PAGO na NF x" nos que já foram; botões Todos, Só a pagar e Nenhum); o total e a folha se refazem na hora. A tabela traz o peso de cada manifesto (Peso dos produtos, do Santri) e o peso total no resumo; o relatório não tem campo de observações. No celular (até 640 px de largura) o relatório se reorganiza: cabeçalho empilhado, dados em pares e a tabela de manifestos vira uma lista de cartões, sem rolagem lateral; a impressão e o PDF seguem em A4. Avisa se houver manifesto em aberto marcado. Os dados do rodapé ficam em `CONFIG.EMPRESA` (Config.js).
- **Calendário de análise (navbar):** um único período (semana, mês ou data de corte) que vale para a lista de manifestos e para a auditoria de frete; mudar o período numa tela vale para a outra. A posição do calendário (semana, mês ou data de corte) fica guardada no navegador (localStorage) e volta ao reabrir o app.
- **Período com data de corte:** no calendário do navbar, "Período com data de corte" aceita de qualquer data a qualquer data (até 70 dias),
  pela Data de cadastro do manifesto. Serve para pagamento que não segue a semana de segunda a domingo, como de quinta até a segunda seguinte
  (ao escolher uma quinta, a segunda seguinte já vem preenchida). A lista, os avisos e a página do terceiro valem para o período, e as setas
  andam o mesmo número de dias. Não compara com a média semanal. A tela de Auditoria de frete continua por semana ou mês.
- **Análise de motoboy:** botão na tela inicial, voltada à auditoria. Os motoboys são os motoristas do Santri com código `479.261`, `453.504` e `125.577` (`CONFIG.MOTOBOY.CODIGOS`). **Importar relatório** lê a "Relação manifestos" do Santri exportada **com entregas** (pedido, cliente, rota, logradouro, bairro, cidade), pode ser o arquivo com todos os motoristas, e guarda só as entregas dos motoboys na aba **`APP_MOTOBOY`** (rode `setup` para criá-la). O manifesto que vem no arquivo substitui as linhas dele; os outros ficam, então os períodos se somam e a tela abre sem novo envio. A análise é feita na hora, cruzando a base com a `APP_FRETES` (use "Sincronizar frete" se o pedido foi lançado há pouco); período por atalhos (Tudo, Este mês, Mês passado, 30 e 90 dias) ou datas, até 120 dias por consulta (`LIMITES.diasMotoboy`). A tela mostra um veredito, os **pontos de atenção** ordenados por gravidade (pago a mais e a menos, pedido sem frete, frete em outro manifesto, valor pago diferente do adicional, só na planilha, retorno, abaixo do mínimo de R$ 55), a **conciliação por mês** e as listas **Comparativo por manifesto** (frete dos pedidos × Adicional manual, com o valor pago), **Pedidos**, **Por local** e **Só na planilha**, com filtro, ordenação e painel de detalhes ao clicar. **Baixar Excel** gera um `.xlsx` com as cores da marca (`MotoboyExcel.html`; a biblioteca ExcelJS vem do cdnjs no primeiro clique): aba **Resumo** (indicadores, pontos de atenção e evolução mensal, com o frete mediano por pedido) e uma aba por lista, com cabeçalho fixo, filtro, totais que acompanham o filtro e cores de situação; a lista aberta na tela vai com o filtro, a busca e a ordem aplicados, e as outras vão completas. **Frete cobrado do cliente:** o mesmo botão importa também a "Relação de fretes sobre vendas" (analítico) do Santri, exportada com "Omitir pedidos sem frete"; ela fica na aba **`APP_FRETE_VENDAS`** (uma linha por pedido; as linhas de devolução são ignoradas) e o app detecta qual dos dois arquivos foi enviado. A tela ganha a coluna "Cobrado do cliente", a margem (cobrado − pago) por pedido, mês e total, os filtros e pontos de atenção **Frete pago sem frete cobrado**, **Frete pago acima do cobrado** e **Cobrado do cliente e sem frete lançado**. O botão também aceita a **Relação de vendas e devoluções** (dentro do limite de tamanho do envio): ela traz os pedidos sem frete, então nada é deduzido por ausência. O app guarda os pedidos com frete e os sem frete que já estão nas entregas (importe os manifestos antes). Pedido que não está na Relação de fretes só conta como "sem frete cobrado" se ela trouxer todas as lojas (`CONFIG.LOJAS`), dentro do período exportado com "Omitir pedidos sem frete" e a partir de 15 dias depois do início dele (`MOTOBOY.MARGEM_COBERTURA_DIAS`, porque o pedido pode ter sido recebido antes da entrega); fora disso fica "fora do relatório" e não entra na margem. Rode `setup` para criar a aba. O Santri divide um pedido em várias linhas de entrega (uma por local de estoque); aqui cada pedido de cada manifesto é uma linha. A planilha de frete não tem coluna de local, por isso o local vem do relatório do Santri. Arquivos: `Motoboy.js` (regras puras), `MotoboyTela.html`, `importarMotoboy` e `consultarMotoboy` em `Api.js`.
- **Cobertura de frete:** botão na tela inicial. Para **todos os motoristas**, compara em cada manifesto o frete cobrado do cliente e o lucro dos pedidos com o **Adicional manual**. Importe a **Relação manifestos com entregas** e a **Relação de vendas e devoluções** (Trazer itens desmarcado, Tipo de custo **Custo comercial**, que o app exige pelo rodapé; Status Pedido recebido; Tipo de movimento Não filtrar; a Liven fica de fora das vendas). O **navegador** abre o `.ods` (`CoberturaLeitor.html`) e envia só as linhas usadas, porque os arquivos passam de 100 MB abertos; o servidor interpreta com os leitores testados e guarda em `APP_COB_ENTREGAS` e `APP_COB_VENDAS` (rode `setup`). Resultado principal: **saldo do frete** (cobrado − pago). Apoio: **lucro − pago**, com lucro = valor líquido − Custo (composição a confirmar com o financeiro). Pedido em mais de uma viagem divide frete e lucro pelo peso (por igual se faltar peso). Só entram nas somas os manifestos com valor pago e todos os pedidos achados nas vendas. A tela separa motoboy, terceiros (cadastro) e outros motoristas, com pontos de atenção, listas por manifesto, pedido, terceiro, mês e local, detalhe ao clicar e **CSV**. Limites conhecidos: devoluções são só sinalizadas; pedido com viagem ainda não importada deixa o saldo otimista; dias que faltem nas importações não são detectados; manifesto cancelado depois de importado continua guardado se o relatório novo não o trouxer. Ainda não tem a comparação com a planilha de frete nem o Excel formatado. Arquivos: `Cobertura.js` e `VendasLucro.js` (regras puras), `CoberturaTela.html`.
- **Importar relatório:** envio, conferência e confirmação.
- **Importações:** histórico dos arquivos gravados.

O visual usa o design system de *[SR] Devoluções - Logística* (`Estilo.html`, `Logo.html`). As regras próprias
deste app ficam no fim do `Estilo.html`.

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `Config.js` | Abas, colunas do relatório (`CAMPOS`), colunas de controle, limites. |
| `Util.js` | Funções puras: números, datas, semana, placas, cabeçalhos. |
| `Leitura.js` | Leitura do `.ods` e do `.xlsx` e interpretação do relatório (puro). |
| `Regras.js` | Validação, duplicidade, vínculo com o cadastro, comparação com a base, totais por semana (puro). |
| `Planilha.js` | Único arquivo que lê e grava as abas `APP_*`, além da `LOG_APP`. |
| `Api.js` | `doGet` e as funções chamadas pela tela. |
| `Setup.js` | `setup`: cria as abas e semeia o cadastro. |
| `Testes.js` | `testarRegras()`. |
| `Index.html`, `App.html`, `Home.html`, `Importar.html` | Estrutura, utilitários e navegação, tela inicial, importação e histórico. |
| `tests/` | Testes e prévia local em Node. Não vão para o Apps Script. |

## Instalação

1. Na planilha *[SR] Controle tercerizados* do Google: *Extensões → Apps Script*.
2. Publique o código. Com o [clasp](https://github.com/google/clasp), crie o `.clasp.json` com o ID do script
   (*Configurações do projeto → ID do script*) e rode:

```bash
clasp push
```

   Ou copie cada `.js` (como `.gs`) e `.html` para o editor, com os mesmos nomes, e substitua o `appsscript.json`.
3. No editor, rode **`setup`** e autorize o acesso à planilha.
4. Rode **`testarRegras`**: precisa terminar com "136/136 testes OK".
5. *Implantar → Nova implantação → App da Web*: executar como **Eu**, acesso **qualquer pessoa em soreparos.com.br**.

Para testar sem sujar a planilha real, faça numa **cópia**: defina a propriedade de script `PLANILHA_ID` com o ID
da cópia e remova depois.

## Testes no computador

```bash
node tests/rodar.js
```

Com um arquivo, importa de ponta a ponta numa base em memória (nada é gravado em planilha):

```bash
node tests/rodar.js "C:\Users\Só Reparos\Downloads\Relação de manifestos - 10-11-2026.ods"
```

Prévia da tela em `http://localhost:8765`, com o cadastro lido do `.xlsx` da planilha de controle:

```bash
node tests/previa.js --controle "C:\Users\Só Reparos\Downloads\[SR] Controle tercerizados.xlsx"
```

## Manutenção

| Quero… | Onde |
|---|---|
| Trocar a coluna que vale como valor | `CONFIG.CAMPO_VALOR` em `Config.js`. |
| O Santri renomeou uma coluna | `titulo` do campo em `CAMPOS`. Se faltar uma obrigatória, o app avisa qual e não lê nada. |
| Corrigir nome, placa ou tipo de um terceiro | Aba `APP_TERCEIROS`. |
| Investigar um erro | A tela mostra "(código xxxxxxxx)". Procure o código na `LOG_APP`. |

## Fase 2: conferência da nota fiscal

A NFS-e do terceiro **não traz período nem manifestos**: só número, emissão e valor. Por isso a nota é registrada
com o **período que cobre** (segunda a domingo). Em branco, vale a semana anterior à emissão (é a rotina da planilha:
a NF 13 do Carlão, emitida em 10/11/2026, cobre 02 a 08/11).

**Como usar:** *Notas fiscais* → arraste o PDF da nota. O número, o valor e a emissão são lidos no navegador (pdf.js, carregado do cdnjs; o arquivo não sobe para o servidor) e o terceiro é reconhecido pelo nome. O período é o do calendário de análise da barra de cima. A conferência roda sozinha e *Registrar NF* grava. PDF escaneado (imagem) é lido por reconhecimento de texto (Tesseract.js, carregado do jsdelivr; na primeira vez baixa o idioma, alguns MB; leva 10 a 30 s) e os campos vêm marcados "lido da imagem: confira". Se o leitor falhar, "Prefiro preencher sem o PDF".
**Manifestos da NF e pagamento:** na conferência cada manifesto do período tem uma caixa "entra nesta NF" (por padrão entram os ainda não pagos) e o selo Pago/Não pago, com o botão Marcar pago / Desfazer pago. Só a soma dos marcados é comparada com o valor da NF. Ao registrar, os marcados ficam pagos naquela NF (aba `APP_PAGAMENTOS`, só de acréscimo; rode `setup` para criá-la). Manifesto já pago em outra NF avisa para não pagar em dobro. Com muitos manifestos (importação de vários dias de uma vez) há um filtro por número ou data, "Marcar à vista" e "Desmarcar à vista"; e dá para incluir manifestos digitando o número (mesmo fora do período): ao digitar, só os números digitados ficam marcados. O relatório de serviços tem o mesmo filtro. A tabela de manifestos da página do terceiro tem a coluna Pagamento (Pago · NF x / Não pago). A NF registrada continua conferindo os manifestos que ela cobriu, mesmo fora do período gravado nela.
**Tela de notas (comportamento):** a conferência não recarrega a tela a cada clique: marcar manifestos atualiza na hora a soma e a diferença no navegador e uma única conferência confirma o veredito em segundo plano (as linhas, o foco e a rolagem são preservados). A barra com o resultado e o botão Registrar NF fica fixa no topo durante a rolagem. Marcar/desfazer pago também é imediato (sem tela de carregamento). No servidor, a prévia lê só a janela do período e os manifestos escolhidos e é guardada em cache; a lista de notas é enxuta e em cache, e o detalhe de cada NF (manifestos) é buscado só ao abrir. Reabrir a tela mostra a lista na hora e a atualiza por baixo. Leitura do arquivo: etapas visíveis, botão Cancelar, mensagens específicas (arquivo que não é PDF, vazio, grande demais, corrompido, com senha). Período fora de segunda a domingo (data de corte) deixou de gerar aviso.
*Conferir* mostra o resultado sem gravar; *Registrar NF* grava na `APP_NOTAS`. Quem já tinha a Fase 1 instalada
precisa rodar `setup` de novo (só cria a aba que falta).

**Regra:** NF × soma do Adicional manual dos manifestos não cancelados do terceiro cadastrados no período.

| Resultado | Quando |
|---|---|
| Confere | NF = soma dos manifestos. |
| Confere na emissão | NF = soma só do que estava baixado até a hora da emissão (o resto foi baixado depois e fica para a próxima NF). |
| Inconclusivo | Diferença, mas algum dia do período não foi coberto por nenhum relatório importado (lido do filtro "Data de cadastro" de cada importação, e do filtro de motorista). Importe o período inteiro. |
| NF maior / NF menor | Diferença com o período todo coberto. |
| Sem manifestos | Há NF, mas nenhum manifesto do terceiro no período. |

Também avisa: manifesto em aberto (o total pode mudar), baixado depois da emissão, período que não é uma semana,
NF emitida antes do fim do período, **NF repetida** (recusada) e **período sobreposto** a outra NF do mesmo terceiro.

Arquivos: `Notas.js` (regras puras), `NotasTela.html` (tela), `repoLerNotas_`/`repoGravarNota_` em `Planilha.js`,
`listarNotas`/`previaNota`/`salvarNota` em `Api.js`.

## Fase 3: auditoria de frete

A planilha de frete (aba **`ENTREGA & TONELADA 2`**, uma linha por pedido) é lida **automaticamente** e comparada com os manifestos
do Santri. A planilha de origem nunca é alterada.

**Como a planilha de frete funciona** (confirmado nos 12 mil pedidos de maio/2025 a nov/2026): `VALOR` é a tabela (ENTREGA = custo por
entrega; TONELADA = peso ÷ 1000 × custo; NOTURNA e INTER ESTADUAL = custo fixo); `Valor Pago` é o que foi pago no manifesto, fechado
à mão (por isso difere um pouco da soma); `Extra Manual` e `Motivo` justificam o que passou da tabela.

**Instalação:** rode `setup` (cria `APP_FRETES`, `APP_FRETES_HIST`, `APP_SINCRONIZACOES`); crie a propriedade de script
`FRETE_PLANILHA_ID` com o ID da planilha de frete (a conta que executa o app precisa de acesso); rode `instalarSincronizacaoFrete`
(gatilho de 1 em 1 hora; pede o escopo `script.scriptapp`, então reautorize). A tela tem o botão **Sincronizar agora**.

**Sincronização:** lê as colunas pelo cabeçalho (`CONFIG.FRETE.COLUNAS`), copia para a `APP_FRETES` e registra na `APP_FRETES_HIST` tudo que
mudou depois da primeira leitura (novo, alterado com antes e depois, removido, reapareceu). Linha que some da origem fica como
**Removido**, nunca é apagada. Se uma leitura fizer sumir mais de 20% das linhas, nada é gravado sem confirmação.

**O que a auditoria confere por manifesto**

| Resultado | Quando |
|---|---|
| Confere | Valor pago = tabela (até R$ 10 de arredondamento, `TOLERANCIA_ARREDONDAMENTO`) e = Adicional manual do Santri. |
| Acréscimo justificado | Pago acima da tabela, coberto pelo Extra Manual e com Motivo. |
| Acréscimo com motivo | Há motivo escrito, mas o Extra Manual não fecha com o acréscimo. |
| Acréscimo sem justificativa | Pago acima da tabela sem motivo. |
| Valor diverge do Santri | Valor Pago ≠ Adicional manual (manifesto baixado). |
| Sem lançamento de frete | Manifesto baixado no Santri sem pedido na planilha. |
| Não está no Santri | Há frete lançado, mas o manifesto não existe no relatório importado do período. |
| Pago abaixo da tabela, Sem valor pago, Cancelado com pagamento | Também sinalizados. |

**Tarifa e justificativa por pedido** (`CONFIG.FRETE.TARIFAS`, em vigor desde 01/09/2026): TONELADA = R$ 110 por tonelada;
ENTREGA = R$ 95 de base, podendo chegar a R$ 150 conforme distância ou dificuldade. Tudo acima da base precisa de **Motivo** na planilha de frete.

| Justificativa do pedido | Quando |
|---|---|
| Na tabela | Custo igual à tarifa. |
| Acima da base, justificado | Custo acima da tarifa e com Motivo. |
| Acima da base, sem justificativa | Custo acima da tarifa e sem Motivo. |
| Acima do teto | Entrega acima de R$ 150 (sempre pede atenção, mesmo com motivo). |
| Abaixo da base | Custo menor que a tarifa (ex.: R$ 55). |
| Tipo especial | NOTURNA e INTER ESTADUAL (valor fixo). |
| Motoboy na tabela | Entrega de **motoboy** (coluna Motorista da planilha de frete = "MOTOBOY") com custo igual ao **mínimo de R$ 55 por entrega** (`motoboyMinimo` em `TARIFAS`). |
| Motoboy abaixo do mínimo | Custo menor que R$ 55. Pede revisão e vira aviso no manifesto, na página do terceiro e na lista. |
| Motoboy acima do mínimo | Custo maior que R$ 55. Por ser um mínimo, não exige motivo (com motivo escrito, aparece como justificado). O teto de R$ 150 continua valendo. |
| Sem tarifa na data | Pedido anterior à primeira vigência cadastrada: o app não julga. Para auditar o período antigo, acrescente as tarifas antigas em `TARIFAS`. |

**Planilha de pedidos** (aba da tela *Auditoria de frete*): uma linha por pedido, com filtro por coluna (lista de valores com contagem e busca,
mais faixa mínimo/máximo nas colunas numéricas) e ordenação por qualquer coluna (clique no nome; Shift + clique soma critérios).
Atalhos: sem justificativa, acima da tarifa, acima do teto, justificados, na tabela, abaixo da base. O resumo acompanha o filtro
(pedidos, tabela, acima da tarifa em R$, sem justificativa) e há **Baixar CSV** do que está filtrado.

Observações de apoio no dossiê: pedido lançado em mais de um manifesto, tabela que não bate com o cálculo, Extra sem motivo, quantidade de
entregas diferente do Santri, motorista ou data divergentes, número de manifesto fora do padrão.

**Telas:** *Auditoria de frete* (semana ou mês): indicadores, acréscimos por motivo e por terceiro, filtros e lista. Clicar num manifesto abre o
**dossiê em página inteira**, pensado para análise:
1. **Veredito** no topo (a classificação e uma frase), com "O que isso significa?" recolhido.
2. **A conta do valor**: pela tabela + acima da tabela (ou arredondamento) = pago, ao lado do valor no Santri (igual, a mais ou a menos).
3. **Pedidos** como área principal: cada um com o cálculo, a situação do valor, extra e motivo, link para a linha da planilha de frete; pedidos repetidos
   em destaque e a opção de mostrar só os que têm alerta.
4. **Coluna lateral** só com o que importa: outros pontos para verificar, pedidos que estão em outro manifesto (com link), dados do Santri, NFs da semana,
   observações informativas (recolhidas) e o histórico de alterações (carregado sob demanda).
Os botões *Anterior* e *Próximo* (e as setas do teclado) percorrem os manifestos da lista de onde se veio, respeitando o filtro; *Voltar* mantém o filtro e a posição na lista.
Quando há pedido em duplicidade, o valor pago a mais aparece como observação (efeito da duplicação) em vez de virar um segundo problema.

**Nomes das classificações:** ficam num dicionário só (`ROTULOS_FRETE` em `Frete.js`), com nome curto e explicação em linguagem simples. A tela mostra a
explicação ao passar o mouse na tag e traz o painel **Entenda as classificações**. Todo código novo precisa de nome e explicação (há teste para isso).
Duas mudanças de regra vieram dessa revisão: o antigo "valor pago múltiplo" virou **Pedido lançado em duplicidade** quando o mesmo pedido aparece duas vezes no
mesmo manifesto (era o caso real do manifesto 174903: 4 pedidos lançados duas vezes, tabela e Valor Pago dobrados), e **Pagamento dividido** quando o Valor Pago
está em várias linhas mas a soma bate com a tabela.

**Desempenho:** a `APP_FRETES` tem milhares de linhas, então as telas leem só 3 colunas estreitas de toda a base (manifesto, pedido, data) e as
linhas completas apenas do período e dos manifestos que ele envolve. As respostas ficam em cache (compactadas) até a base mudar
(importação, sincronização ou NF nova), e a própria tela guarda em memória o que já abriu (períodos e dossiês). O dossiê abre na hora e
consulta em segundo plano ao passar o mouse sobre o manifesto; o histórico de alterações só é buscado quando se clica em *Carregar histórico*.
O Santri também é lido por janela (só a semana pedida). A barra da tela mostra se a resposta veio do cache ou quanto levou para calcular.

Arquivos: `Frete.js` (regras puras), `FreteTela.html` (tela por manifesto), `FretePlanilha.html` (planilha de pedidos), `repo…Frete…_` em `Planilha.js`, `sincronizarFrete`, `consultarFrete` e
`dossieFrete` em `Api.js`. Prévia local com dados reais: `node tests/previa.js --frete <matriz.json>`.

## Pontos em aberto para a Fase 2

- Leitura automática do PDF (a NF vem escaneada, sem texto: exigiria OCR ou consulta pela chave de acesso).
  Hoje a NF é digitada.
- Cruzar a NF também com o valor pago do frete (NF × Santri × planilha de frete) e importar o frete de meses anteriores como histórico.
- Semana pela data de cadastro ou pela de baixa: a conferência já mostra o que foi baixado depois da emissão.
- Importar as NFs antigas (nomes `NF 39 06-01-2025.pdf` das abas de relatórios) para conferir o histórico.
- A caixa de seleção das abas mensais (relatório entregue) ainda não tem equivalente no sistema.
- A numeração "Semana 1…5" das abas mensais não segue uma regra fixa de calendário. O sistema mostra sempre
  as datas da semana; vale conferir um mês já fechado contra a aba antes de aposentar a digitação.
