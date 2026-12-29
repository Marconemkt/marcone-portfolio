import {amountToCents, financeInPeriod, today, validDay} from './model.mjs?v=periodo-1';

export function jobBilling(kind, stage, amount, deliveredOn, hiddenCents = null, current = today()) {
  if (kind==='task') return {billing_kind:'task',agreed_cents:null,delivered_on:null};
  if (kind!=='freelance') throw new Error('Escolha o tipo de trabalho.');
  const cents=amount?amountToCents(amount):hiddenCents;
  if (!cents) throw new Error('Informe o valor combinado do freela, como 350,00.');
  if (stage==='delivered'&&(!validDay(deliveredOn)||deliveredOn>current)) {
    throw new Error('Informe a data em que o trabalho foi entregue. Ela não pode estar no futuro.');
  }
  return {billing_kind:'freelance',agreed_cents:cents,delivered_on:stage==='delivered'?deliveredOn:null};
}

export function billingStatuses(ledger) {
  const statuses=new Map();
  for (const row of ledger) {
    if (!row.job_id || row.direction!=='income' || row.state==='canceled') continue;
    if (row.state==='settled') statuses.set(row.job_id,'Recebido');
    if (row.state==='pending' && !statuses.has(row.job_id)) statuses.set(row.job_id,'A receber');
  }
  return statuses;
}

export function financeLists(ledger, month, day = null) {
  const lists={settled:[],receivable:[],payable:[],canceled:[]};
  const rows=ledger.filter(row=>financeInPeriod(row,month,day)).sort((a,b)=>b.entry_on.localeCompare(a.entry_on));
  for (const row of rows) {
    if (row.state==='settled') lists.settled.push(row);
    if (row.state==='pending') (row.direction==='income'?lists.receivable:lists.payable).push(row);
    if (row.state==='canceled'&&!row.job_receivable&&!row.contract_id) lists.canceled.push(row);
  }
  return lists;
}
