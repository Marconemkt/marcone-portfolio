import assert from 'node:assert/strict';
import test from 'node:test';
import {bankMethod,cardBillView,c6BillMonth,installmentPlan,parseC6Bill} from '../../central/finance-accounts.mjs';

const header='Data de Compra;Categoria;Descrição;Parcela;Valor (em R$)\r\n';
test('extrato separa Pix, débito e pagamento de fatura sem inferir Pix pelo título',()=>{
  assert.equal(bankMethod({category:'Pix enviados'}),'pix');
  assert.equal(bankMethod({category:'Pix recebidos'}),'pix');
  assert.equal(bankMethod({category:'Cartão de débito'}),'debit');
  assert.equal(bankMethod({category:'Fatura C6'}),'bill');
  assert.equal(bankMethod({title:'Pix de cliente'}),'other');
  assert.equal(bankMethod({payment_method:'other',category:'Pix enviados'}),'other');
});
test('parcelas preservam centavos e atravessam meses e anos',()=>{
  assert.deepEqual(installmentPlan('100,01','3','2026-12').map(x=>[x.bill_month,x.amount_cents]),[['2026-12-01',3334],['2027-01-01',3334],['2027-02-01',3333]]);
  assert.throws(()=>installmentPlan('0,01','2','2026-12'));
  assert.throws(()=>installmentPlan('12,00','3','2099-12'));
});
test('CSV C6 usa competência da fatura, mantém estorno e ignora duplicação de pagamento',()=>{
  const csv=header+'29/09/2026;Mercado;"Mercado; Loja";2/3;100.00\r\n09/11/2026;-;Inclusao de Pagamento;-;-300.00\r\n17/11/2026;Mercado;Estorno;-;-10,10';
  const bill=parseC6Bill(csv,'2026-12');
  assert.equal(c6BillMonth('Fatura_2026-12-10.csv'),'2026-12');
  assert.equal(bill.total,8990);
  assert.equal(bill.paymentsIgnored,1);
  assert.deepEqual(bill.items[0],['2026-09-29','Mercado; Loja','Mercado',10000,2,3]);
  assert.throws(()=>parseC6Bill(csv,'2026-10'));
  assert.throws(()=>parseC6Bill('outro;arquivo','2026-12'));
});
test('fatura real e parcelas previstas nunca compartilham total',()=>{
  const base={bill_month:'2026-12-01',purchased_on:'2026-11-24',title:'A'};
  const view=cardBillView([{...base,source:'c6',amount_cents:280},{...base,source:'c6',amount_cents:-30},{...base,source:'plan',amount_cents:280},{...base,bill_month:'2027-01-01',source:'plan',amount_cents:280}],'2026-12');
  assert.deepEqual([view.actualTotal,view.plannedTotal,view.actual.length,view.planned.length],[250,280,2,1]);
});
