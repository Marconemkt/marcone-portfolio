# Migrações da Central

## Freelas entregues

Antes de publicar a versão do site que usa `billing_kind`, aplique `20261229_freelas_entregues.sql` no SQL Editor do projeto Supabase privado já instalado. A migração roda em uma transação e não reclassifica lançamentos históricos. Os trabalhos que já existiam começam como tarefas sem cobrança; não é criado nenhum lançamento retroativo por padrão.

Valide em um ambiente de teste: uma tarefa entregue não deve gerar lançamento; um freela entregue deve aparecer só em **A receber**, pela data da entrega. Após a ação **Confirmar recebimento** no Financeiro, ele sai das pendências e aparece em **Movimentações**, com a data efetiva do pagamento. Se o Pix já estiver como realizado, vincule essa entrada de mesmo valor em **Financeiro → Trabalho relacionado**, sem criar outra entrada.

## Contratos mensais

Aplique `20261229_contratos_mensais.sql` **depois** da migração de freelas e antes de publicar o frontend com a seção **Financeiro → Contratos mensais**. Não há contratos pré-cadastrados. A abertura ou atualização do painel gera uma pendência por competência até o mês atual, sem criar agendamento ou data fictícia de vencimento. O primeiro mês é escolhido pelo titular; se a mensalidade já foi contabilizada, use **Vincular** na confirmação de recebimento em vez de lançar outra entrada.

Editar valor ou encerrar um contrato muda competências ainda não geradas, não o histórico. O status do contrato segue a competência; o caixa e os gráficos seguem a data real do recebimento. A baixa atual vincula ou registra o valor total da mensalidade, não parcelas.

## Lembretes de entrega (Web Push)

Aplique `20261229_lembretes_push.sql`, publique `central-deadline-push.edge.ts` como a função `central-deadline-push` (autenticação implementada na função) e só então aplique `20261229_lembretes_push_agendamento.sql`. O agendamento usa 12:00 UTC, equivalente a 09:00 em Sergipe. As chaves Web Push são geradas na infraestrutura e guardadas no Vault. O agendamento usa um identificador de uso único, que expira em 90 segundos; não há configuração de chaves no Git. O banco reserva no máximo um envio por dispositivo e data quando há trabalho não entregue nem cancelado com prazo naquele dia. A notificação não inclui dados de trabalhos na tela bloqueada.

No iPhone (iOS 16.4+), abra a Central pelo ícone adicionado à Tela de Início. No Mac, use o Safari compatível. Entre, abra **Notificações de entrega**, ative e envie um teste em cada dispositivo. O teste não altera trabalhos nem depende do prazo.

## Conta corrente e cartão de crédito

Aplique `20261230_conta_e_cartao.sql` antes do frontend com as duas visões do Financeiro. A migração não altera valores do extrato: os meios dos lançamentos antigos são exibidos com base nas categorias já registradas. O Geral considera apenas entradas e saídas realizadas; pendências ficam no Financeiro.

Os CSVs de detalhamento do C6 são importados por mês de vencimento, sem dados do titular, número do cartão ou linhas de pagamento. Créditos e estornos compõem o valor líquido da fatura. A mesma competência não pode ser importada duas vezes. Compras manuais têm de 1 a 48 parcelas, exibidas no mês da cobrança prevista, separadas da fatura importada e do extrato. Não se deve somar previsão e fatura fechada.

## Títulos do iCloud na Agenda privada

Aplique `20261230_agenda_icloud_privada.sql` e publique `central-agenda-sync.edge.ts` como `central-agenda-sync`. A função valida o token OIDC emitido pelo GitHub para o workflow `agenda.yml` da `main`; não usa autenticação JWT do gateway, pois o token é emitido pelo GitHub. A tabela é de leitura exclusiva da conta autorizada na Central, com gravação reservada à função.

O workflow usa o mesmo segredo `AGENDA_ICS` e envia apenas títulos, dias e horários ao Supabase. A execução manual sincroniza apenas a Central; a execução agendada também atualiza `disponibilidade.json`, sem títulos. Se faltarem dados privados recentes, a Central mostra os horários públicos sem nomes.

Apenas o código e as migrações vão ao repositório. Não coloque dados de produção, comprovantes nem credenciais no Git.
