# Migrações da Central

## Freelas entregues

Antes de publicar a versão do site que usa `billing_kind`, aplique `20261229_freelas_entregues.sql` no SQL Editor do projeto Supabase privado já instalado. A migração roda em uma transação e não reclassifica lançamentos históricos. Os trabalhos que já existiam começam como tarefas sem cobrança; não é criado nenhum lançamento retroativo por padrão.

Valide em um ambiente de teste: uma tarefa entregue não deve gerar lançamento; um freela entregue deve aparecer só em **A receber**, pela data da entrega. Após a ação **Confirmar recebimento** no Financeiro, ele sai das pendências e aparece em **Movimentações**, com a data efetiva do pagamento. Se o Pix já estiver como realizado, vincule essa entrada de mesmo valor em **Financeiro → Trabalho relacionado**, sem criar outra entrada.

Apenas o código e a migração vão ao repositório. Não coloque dados de produção, comprovantes nem credenciais no Git.
