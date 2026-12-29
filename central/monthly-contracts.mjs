import {amountToCents, today, validDay, validMonth} from './model.mjs?v=periodo-1';

export function nextMonth(day=today()) {
  const [year,month]=day.split('-').map(Number);
  const candidate=new Date(Date.UTC(year,month,1)).toISOString().slice(0,7);
  return validMonth(candidate)?candidate:day.slice(0,7);
}

export function contractTerms(amount, start, end, hiddenCents=null) {
  const amount_cents=amount?amountToCents(amount):hiddenCents;
  if (!amount_cents) throw new Error('Informe o valor mensal, como 600,00.');
  if (!validMonth(start)) throw new Error('Informe o primeiro mês da cobrança.');
  if (end&&(!validMonth(end)||end<start)) throw new Error('O último mês não pode ser anterior ao primeiro.');
  return {amount_cents,starts_on:`${start}-01`,ends_on:end?`${end}-01`:null};
}

export function monthlyStatus(contracts, ledger, month) {
  const charges=new Map(), entries=new Map();
  for (const entry of ledger) {
    entries.set(entry.id,entry);
    if (entry.contract_id&&entry.contract_month===`${month}-01`) charges.set(entry.contract_id,entry);
  }
  return [...contracts].sort((a,b)=>a.title.localeCompare(b.title,'pt-BR')).map(contract=>{
    const charge=charges.get(contract.id);
    const payment=charge?.state==='settled'?charge:entries.get(charge?.monthly_paid_entry_id);
    const active=contract.starts_on<=`${month}-01`&&(!contract.ends_on||contract.ends_on>=`${month}-01`);
    return {contract,charge,payment,status:payment?'Recebido':charge?.state==='pending'?'Em aberto':active?'Programado':contract.starts_on>`${month}-01`?'Ainda não iniciado':'Encerrado'};
  });
}

export function existingMonthlyPayments(ledger, amount, day=today()) {
  const used=new Set(ledger.map(row=>row.monthly_paid_entry_id).filter(Boolean));
  return ledger.filter(r=>r.state==='settled'&&r.direction==='income'&&r.amount_cents===amount
      &&!r.job_id&&!r.contract_id&&!r.is_freelance&&!used.has(r.id)&&validDay(r.entry_on)&&r.entry_on<=day)
    .sort((a,b)=>b.entry_on.localeCompare(a.entry_on));
}
