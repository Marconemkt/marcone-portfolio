import test from 'node:test';
import assert from 'node:assert/strict';
import {dayLabel, financeChartData, financeInPeriod, monthGrid, summarize} from '../../central/model.mjs';
import {shiftMonth} from '../../central/period-picker.mjs';

const ledger = [
  {entry_on:'2026-12-01', direction:'income', state:'pending', amount_cents:40000, month_only:true},
  {entry_on:'2026-12-01', direction:'income', state:'pending', amount_cents:25000, month_only:false},
  {entry_on:'2026-12-01', direction:'income', state:'settled', amount_cents:50000},
  {entry_on:'2026-12-01', direction:'expense', state:'settled', amount_cents:10000, category:'Transporte'},
  {entry_on:'2026-12-01', direction:'expense', state:'pending', amount_cents:23000, category:'Transporte'},
  {entry_on:'2026-12-02', direction:'expense', state:'settled', amount_cents:15000, category:'Alimentação'},
  {entry_on:'2026-11-30', direction:'income', state:'settled', amount_cents:75000},
];

test('dia filtra pela data civil e não trata competência mensal como vencimento no primeiro dia',()=>{
  assert.equal(financeInPeriod(ledger[0],'2026-12'),true);
  assert.equal(financeInPeriod(ledger[0],'2026-12','2026-12-01'),false);
  assert.deepEqual(ledger.filter(row=>financeInPeriod(row,'2026-12','2026-12-01')),ledger.slice(1,5));
  assert.deepEqual(summarize(ledger,'2026-12','2026-12-01'),{received:50000,spent:10000,pending:25000,balance:40000});
  assert.deepEqual(summarize(ledger,'2026-12'),{received:50000,spent:25000,pending:65000,balance:25000});
});

test('colunas e categorias usam o dia selecionado, e o histórico mensal é preservado',()=>{
  const daily=financeChartData(ledger,'2026-12','2026-12-01');
  assert.deepEqual(daily.flow,[{day:'2026-12-01',received:50000,spent:10000,pending:25000,balance:40000}]);
  assert.deepEqual(daily.expenses,[{category:'Transporte',amount:10000}]);
  const monthly=financeChartData(ledger,'2026-12');
  assert.equal(monthly.flow.length,6);
  assert.equal(monthly.flow.at(-2).received,75000);
  assert.equal(monthly.flow.at(-1).spent,25000);
  assert.deepEqual(financeChartData(ledger,'2026-12','2026-11-30'),{flow:[],expenses:[]});
});

test('grade e rótulo aceitam o dia bissexto sem desvio de fuso',()=>{
  assert.equal(monthGrid('2028-02').filter(Boolean).length,29);
  assert.equal(monthGrid('2027-02').filter(Boolean).length,28);
  assert.equal(dayLabel('2028-02-29'),'29 de fevereiro de 2028');
});

test('navegação mensal e anual cruza a virada do ano sem sair do intervalo da Central',()=>{
  assert.equal(shiftMonth('2026-12',1),'2027-01');
  assert.equal(shiftMonth('2026-01',-1),'2025-12');
  assert.equal(shiftMonth('2026-12',12),'2027-12');
  assert.equal(shiftMonth('2000-01',-1),null);
  assert.equal(shiftMonth('2099-12',1),null);
  assert.equal(shiftMonth('2026-13',1),null);
});
