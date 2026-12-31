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

export function financeLists(ledger, month, day = null, current = today()) {
  const lists={settled:[],receivable:[],payable:[],canceled:[]};
  const currentMonth=current.slice(0,7);
  for (const row of ledger) {
    if (row.state==='pending'&&row.direction==='income') {
      if (!validDay(row.entry_on)) continue;
      const originalMonth=row.entry_on.slice(0,7);
      const rolled=originalMonth<currentMonth;
      // Pendência atrasada muda só de previsão mensal, nunca de data no banco.
      if (rolled ? day===null&&month===currentMonth&&financeInPeriod(row,originalMonth) : financeInPeriod(row,month,day)) {
        lists.receivable.push(row);
      }
      continue;
    }
    if (!financeInPeriod(row,month,day)) continue;
    if (row.state==='settled') lists.settled.push(row);
    if (row.state==='pending'&&row.direction==='expense') lists.payable.push(row);
    if (row.state==='canceled'&&!row.job_receivable&&!row.contract_id) lists.canceled.push(row);
  }
  for (const entries of Object.values(lists)) entries.sort((a,b)=>b.entry_on.localeCompare(a.entry_on));
  return lists;
}
