import {amountToCents, validDay, validMonth} from './model.mjs?v=periodo-1';
import {shiftMonth} from './period-picker.mjs?v=agenda-1';

export const bankMethods={pix:'Pix',debit:'Cartão de débito',bill:'Pagamento de fatura',other:'Outras movimentações'};
export function bankMethod(row) {
  if (Object.hasOwn(bankMethods,row.payment_method)) return row.payment_method;
  const category=row.category?.trim().toLowerCase();
  if (category==='pix enviados'||category==='pix recebidos') return 'pix';
  if (category==='cartão de débito') return 'debit';
  if (category==='fatura c6') return 'bill';
  return 'other';
}

export function installmentPlan(amount, count, firstMonth) {
  const cents=amountToCents(amount), parts=Number(count);
  if (!cents) throw new Error('Informe o valor total da compra.');
  if (!/^\d{1,2}$/.test(count)||parts<1||parts>48||cents<parts) throw new Error('Informe de 1 a 48 parcelas, com pelo menos um centavo em cada.');
  if (!validMonth(firstMonth)||!shiftMonth(firstMonth,parts-1)) throw new Error('Informe um mês válido para a primeira fatura.');
  const base=Math.floor(cents/parts), extra=cents%parts;
  return Array.from({length:parts},(_,i)=>({bill_month:`${shiftMonth(firstMonth,i)}-01`,amount_cents:base+(i<extra?1:0),part_no:i+1,parts_total:parts}));
}

export function cardBillView(rows,month) {
  const items=rows.filter(row=>row.bill_month===`${month}-01`).sort((a,b)=>b.purchased_on.localeCompare(a.purchased_on)||a.title.localeCompare(b.title,'pt-BR'));
  const actual=items.filter(row=>row.source==='c6'), planned=items.filter(row=>row.source==='plan');
  const sum=items=>items.reduce((v,row)=>v+row.amount_cents,0);
  return {actual,planned,actualTotal:sum(actual),plannedTotal:sum(planned)};
}

function csvRows(input) {
  const rows=[];
  let row=[], cell='', quoted=false;
  const push=()=>{row.push(cell.trim());cell='';};
  for(let i=0;i<input.length;i++) {
    const c=input[i];
    if(c==='"') {
      if(quoted&&input[i+1]==='"'){cell+='"';i++;}
      else if(quoted||!cell.trim())quoted=!quoted;
      else cell+=c;
    } else if(!quoted&&c===';')push();
    else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&input[i+1]==='\n')i++;push();if(row.some(Boolean))rows.push(row);row=[];}
    else cell+=c;
  }
  if(quoted)throw new Error('O CSV tem aspas sem fechamento.');
  push();if(row.some(Boolean))rows.push(row);
  return rows;
}
export const c6BillMonth=filename=>filename.match(/fatura_(20\d\d-(?:0[1-9]|1[0-2]))-\d\d\.csv$/i)?.[1]??'';
export function parseC6Bill(csv,month) {
  if(!validMonth(month))throw new Error('Informe o mês de vencimento da fatura.');
  const [headers,...lines]=csvRows(csv.replace(/^\uFEFF/,''));
  const norm=s=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  const indexes=['data de compra','categoria','descricao','parcela','valor (em r$)'].map(name=>headers?.findIndex(h=>norm(h)===name)??-1);
  if(indexes.some(i=>i<0)||!lines.length||lines.length>1000) throw new Error('Selecione o CSV de detalhamento de uma fatura do C6 (até 1.000 linhas).');
  const items=[];let paymentsIgnored=0;
  for(const [i,line] of lines.entries()) {
    const [date,category,title,part,value]=indexes.map(pos=>line[pos]??'');
    const d=date.match(/^(\d{2})\/(\d{2})\/(20\d{2})$/);
    const purchased=d?`${d[3]}-${d[2]}-${d[1]}`:'';
    const amt=value.match(/^(-?)(\d+)([.,]\d{1,2})?$/);
    const cents=amt?amountToCents(amt[2]+(amt[3]??'')):null;
    const pair=part.match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/);
    const [n,total]=pair?[Number(pair[1]),Number(pair[2])]:[1,1];
    if(!validDay(purchased)||purchased.slice(0,7)>month||!title||title.length>120||category.length>120||!cents||n<1||total<n||total>99||(!pair&&!['','-','unica'].includes(norm(part)))) throw new Error(`Confira a linha ${i+2} do CSV: data, valor ou parcela inválida.`);
    if(amt[1]==='-'&&norm(title)==='inclusao de pagamento'){paymentsIgnored++;continue;}
    items.push([purchased,title,category==='-'?'':category,amt[1]?-cents:cents,n,total]);
  }
  if(!items.length) throw new Error('A fatura não contém compras ou créditos para importar.');
  return {items,paymentsIgnored,total:items.reduce((sum,row)=>sum+row[3],0)};
}
