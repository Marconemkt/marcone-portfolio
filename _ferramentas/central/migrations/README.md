# Migrações da Central

## Freelas entregues

Antes de publicar a versão do site que usa `billing_kind`, aplique `20261229_freelas_entregues.sql` no SQL Editor do projeto Supabase privado já instalado. A migração roda em uma transação e não reclassifica lançamentos históricos. Os trabalhos que já existiam começam como tarefas sem cobrança; não é criado nenhum lançamento retroativo por padrão.

Valide em um ambiente de teste: uma tarefa entregue não deve gerar lançamento; um freela entregue deve aparecer só em **A receber**, pela data da entrega. Após a ação **Confirmar recebimento** no Financeiro, ele sai das pendências e aparece em **Movimentações**, com a data efetiva do pagamento. Se o Pix já estiver como realizado, vincule essa entrada de mesmo valor em **Financeiro → Trabalho relacionado**, sem criar outra entrada.

## Contratos mensais

Aplique `20261229_contratos_mensais.sql` **depois** da migração de freelas e antes de publicar o frontend com a seção **Financeiro → Contratos mensais**. Não há contratos pré-cadastrados. A abertura ou atualização do painel gera uma pendência por competência até o mês atual, sem criar agendamento ou data fictícia de vencimento. O primeiro mês é escolhido pelo titular; se a mensalidade já foi contabilizada, use **Vincular** na confirmação de recebimento em vez de lançar outra entrada.

Editar valor ou encerrar um contrato muda competências ainda não geradas, não o histórico. O status do contrato segue a competência; o caixa e os gráficos seguem a data real do recebimento. A baixa atual vincula ou registra o valor total da mensalidade, não parcelas.

Apenas o código e as migrações vão ao repositório. Não coloque dados de produção, comprovantes nem credenciais no Git.
