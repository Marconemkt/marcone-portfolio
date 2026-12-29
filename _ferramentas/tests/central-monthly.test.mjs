import test from 'node:test';
import assert from 'node:assert/strict';
import {contractTerms, existingMonthlyPayments, monthlyStatus, nextMonth} from '../../central/monthly-contracts.mjs';
import {financeLists} from '../../central/work-billing.mjs';
import {summarize} from '../../central/model.mjs';

const plan={id:'m',title:'Contrato exemplo',starts_on:'2026-11-01',amount_cents:60000};
const charge={id:'c',contract_id:'m',contract_month:'2026-11-01',entry_on:'2026-11-01',state:'pending',direction:'income',amount_cents:60000,month_only:true};
const existing={id:'p',entry_on:'2026-12-04',state:'settled',direction:'income',amount_cents:60000};

test('cadastro usa competências válidas e sugere começar no mês seguinte',()=>{
  assert.equal(nextMonth('2026-12-29'),'2027-01');
  assert.deepEqual(contractTerms('600,00','2026-11','2027-03'),{amount_cents:60000,starts_on:'2026-11-01',ends_on:'2027-03-01'});
  assert.equal(contractTerms('','2026-11','',60000).amount_cents,60000);
  assert.throws(()=>contractTerms('600,00','2026-11','2026-10'),/anterior/);
});

test('mensalidade fica em aberto, não é caixa do dia nem entra em Movimentações',()=>{
  assert.equal(monthlyStatus([plan],[charge],'2026-11')[0].status,'Em aberto');
  assert.equal(monthlyStatus([plan],[charge],'2026-12')[0].status,'Programado');
  assert.equal(summarize([charge],'2026-11').pending,60000);
  assert.equal(summarize([charge],'2026-11','2026-11-01').pending,0);
  assert.equal(financeLists([charge],'2026-11').settled.length,0);
});

test('vínculo com entrada existente quita a competência e preserva a data e o caixa sem duplicar',()=>{
  const rows=[{...charge,state:'canceled',month_only:false,monthly_paid_entry_id:'p'},existing];
  const item=monthlyStatus([plan],rows,'2026-11')[0];
  assert.equal(item.status,'Recebido');
  assert.equal(item.payment.entry_on,'2026-12-04');
  assert.equal(summarize(rows,'2026-11').pending,0);
  assert.equal(summarize(rows,'2026-12').received,60000);
  assert.equal(financeLists(rows,'2026-11').canceled.length,0);
});

test('sugestão de vínculo exclui freelas, Pix já vinculados, saídas e entradas futuras',()=>{
  const rows=[existing,{...existing,id:'linked'},{...charge,monthly_paid_entry_id:'linked'},
    {...existing,id:'freela',is_freelance:true},{...existing,id:'saída',direction:'expense'}, {...existing,id:'futuro',entry_on:'2027-01-01'}];
  assert.deepEqual(existingMonthlyPayments(rows,60000,'2026-12-29').map(r=>r.id),['p']);
});
