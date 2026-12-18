(function(){
if(window.__moneyLoaded)return;
window.__moneyLoaded=true;

const oldAO=window.aO;
const m2=n=>Math.round((Number(n)||0)*100)/100;
const clean=s=>String(s==null?'':s).replace(/[<>&"]/g,'').trim();
const isAdm=()=>!!(CU&&CU.role==='admin');
const MN=['Cash','M-Pesa','Bank'];
const ICON={'Cash':'💵','M-Pesa':'📱','Bank':'🏦'};
let busy=false;

async function getAcct(n,t,c){
  const ac=await gA('accounts');
  let a=ac.find(x=>x.n===n);
  if(!a){const id=await oldAO('accounts',{c:c,n:n,t:t});a={id:id,c:c,n:n,t:t}}
  return a;
}
async function balOf(name){
  const ac=await gA('accounts'),jr=await gA('journal');
  const a=ac.find(x=>x.n===name);
  let b=0;
  if(a)jr.forEach(j=>j.lines.forEach(l=>{if(l.ai===a.id)b+=(l.dr||0)-(l.cr||0)}));
  return m2(b);
}
async function moneyBal(){
  const o={};
  for(const n of MN)o[n]=await balOf(n);
  o.total=m2(o.Cash+o['M-Pesa']+o.Bank);
  return o;
}
const colr=v=>v<0?'var(--rd)':'var(--gn)';

/* ---------- Sale: also post cost of goods (Dr Cost of Goods, Cr Inventory) ---------- */
async function postCogs(d){
  const rn=d.ref;
  const sale=(await gA('sales')).find(s=>s.rn===rn&&!s.reversalOf);
  if(!sale)return;
  const items=(await gA('saleItems')).filter(i=>i.saleId===sale.id);
  const pr=await gA('products');
  const cm={};pr.forEach(p=>cm[p.id]=Number(p.cost)||0);
  let cost=0;
  items.forEach(i=>{const u=i.cost!=null?Number(i.cost):(cm[i.productId]||0);cost+=u*i.qty});
  cost=m2(cost);
  if(cost<=0)return;
  const cg=await getAcct('Cost of Goods','Expense','5000');
  const inv=await getAcct('Inventory','Asset','1100');
  await oldAO('journal',{date:d.date,desc:'Sale cost '+rn,lines:[{ai:cg.id,an:cg.n,dr:cost,cr:0},{ai:inv.id,an:inv.n,dr:0,cr:cost}],ref:rn,by:d.by});
}
window.aO=async function(s,d){
  const id=await oldAO(s,d);
  if(s==='journal'&&d&&typeof d.desc==='string'&&/^Sale RCP-/.test(d.desc)){
    try{await postCogs(d)}catch(e){console.error(e)}
  }
  return id;
};

/* ---------- Stock In with cost and payment source ---------- */
const oldOSM=window.oSM;
window.oSM=async function(t,pid){
  if(t!=='in')return oldOSM(t,pid);
  const pr=await gA('products');
  if(!pr.length)return toast('Add a product first');
  const last=localStorage.getItem('mx_sp')||'Cash';
  const sc=typeof window.scanStockProd==='function'?'<button class="bp sm" style="font-size:16px;padding:6px 10px" onclick="scanStockProd()">📷</button>':'';
  oM('📥 Stock In',
   '<div class="f"><label>Product</label><div style="display:flex;gap:4px"><select id="sP" style="flex:1;min-width:0">'
  +pr.map(p=>'<option value="'+p.id+'"'+(p.id===pid?' selected':'')+'>'+clean(p.name)+' ('+p.stock+') cost '+(Number(p.cost)||0)+'</option>').join('')
  +'</select>'+sc+'</div></div>'
  +'<div class="fg"><div class="f"><label>Quantity</label><input type="number" inputmode="numeric" id="sQ" value="1" min="1"></div>'
  +'<div class="f"><label>Cost per unit (KSh)</label><input type="number" inputmode="decimal" id="sC" placeholder="product cost"></div></div>'
  +'<div style="font-size:10px;color:var(--tx2);margin:-2px 0 6px">Leave cost blank to use the product\'s current cost. A new cost updates the product.</div>'
  +'<div class="f"><label>Paid from</label><select id="sPay">'
  +['Cash','M-Pesa','Bank'].map(n=>'<option value="'+n+'"'+(last===n?' selected':'')+'>'+n+'</option>').join('')
  +'<option value="credit"'+(last==='credit'?' selected':'')+'>On credit (not paid yet)</option>'
  +'<option value="none"'+(last==='none'?' selected':'')+'>Do not record a payment</option></select></div>',
  '<button class="bp" onclick="mnSiDo()">OK</button><button class="bo" onclick="cM()">Cancel</button>');
};
const oldDSM=window.dSM;
window.dSM=function(t){
  if(t==='in'&&document.getElementById('sPay'))return window.mnSiDo();
  return oldDSM(t);
};
window.mnSiDo=async function(){
  if(busy)return;
  const pid=parseInt(document.getElementById('sP').value,10);
  const qty=parseInt(document.getElementById('sQ').value,10)||0;
  const raw=parseFloat(document.getElementById('sC').value);
  const src=document.getElementById('sPay').value;
  if(qty<=0)return toast('Enter a quantity');
  busy=true;
  try{
    const p=await gO('products',pid);
    if(!p)return;
    const entered=!isNaN(raw)&&raw>0;
    const unit=entered?raw:(Number(p.cost)||0);
    p.stock=(Number(p.stock)||0)+qty;
    if(entered)p.cost=unit;
    await pO('products',p);
    const now=new Date().toISOString();
    const total=m2(qty*unit);
    await aO('invLog',{productId:pid,pn:p.name,type:'in',qty:qty,date:now,user:CU.name,ref:'Stock in'+(total>0?' '+total:'')});
    localStorage.setItem('mx_sp',src);
    let msg='Stock updated';
    if(total>0&&src!=='none'){
      const inv=await getAcct('Inventory','Asset','1100');
      const pay=src==='credit'?await getAcct('Payables','Liability','2000'):await getAcct(src,'Asset',src==='Cash'?'1000':src==='Bank'?'1010':'1020');
      await oldAO('journal',{date:now,desc:'Stock in: '+clean(p.name)+' x'+qty,lines:[{ai:inv.id,an:inv.n,dr:total,cr:0},{ai:pay.id,an:pay.n,dr:0,cr:total}],ref:'STK',by:CU.name});
      msg+=src==='credit'?' (owed to supplier)':' ('+src+' reduced by '+fmt(total)+')';
    }else if(total<=0){
      msg+=' (no cost, so no payment recorded)';
    }
    cM();toast(msg);go('inventory');
  }catch(e){toast('Error: '+(e.message||e))}
  finally{busy=false}
};

/* ---------- Transfer between Cash / M-Pesa / Bank ---------- */
window.mnTr=async function(){
  const b=await moneyBal();
  const opt=sel=>MN.map((n,i)=>'<option value="'+n+'"'+(i===sel?' selected':'')+'>'+n+' ('+fmt(b[n])+')</option>').join('');
  oM('🔁 Transfer money',
   '<div class="fg"><div class="f"><label>From</label><select id="tF">'+opt(0)+'</select></div>'
  +'<div class="f"><label>To</label><select id="tT">'+opt(2)+'</select></div></div>'
  +'<div class="f"><label>Amount (KSh)</label><input type="number" inputmode="decimal" id="tA" placeholder="0.00"></div>'
  +'<div class="f"><label>Note (optional)</label><input id="tN" placeholder="e.g. Banked takings" autocomplete="off"></div>',
  '<button class="bp" onclick="mnTrDo()">Transfer</button><button class="bo" onclick="cM()">Cancel</button>');
};
window.mnTrDo=async function(){
  if(busy)return;
  const f=document.getElementById('tF').value,t=document.getElementById('tT').value;
  const a=m2(parseFloat(document.getElementById('tA').value));
  const note=clean(document.getElementById('tN').value);
  if(f===t)return toast('Choose two different accounts');
  if(!(a>0))return toast('Enter an amount');
  busy=true;
  try{
    const code={'Cash':'1000','Bank':'1010','M-Pesa':'1020'};
    const A=await getAcct(f,'Asset',code[f]),B=await getAcct(t,'Asset',code[t]);
    await oldAO('journal',{date:new Date().toISOString(),desc:'Transfer '+f+' to '+t+(note?' - '+note:''),lines:[{ai:B.id,an:B.n,dr:a,cr:0},{ai:A.id,an:A.n,dr:0,cr:a}],ref:'TRF',by:CU.name});
    cM();toast('Transferred '+fmt(a));go('finance');
  }catch(e){toast('Error: '+(e.message||e))}
  finally{busy=false}
};

/* ---------- Set / correct balances (Admin) ---------- */
window.mnSet=async function(){
  if(!isAdm())return toast('Only Admin can set balances');
  const b=await moneyBal();
  const pr=await gA('products');
  let sv=0;pr.forEach(p=>{const q=Number(p.stock)||0;if(q>0)sv+=q*(Number(p.cost)||0)});
  sv=m2(sv);
  const inv=await balOf('Inventory');
  oM('⚙️ Set balances',
   '<div class="al al-w">Type what you really have right now. The app records the difference against Equity. You can use this again any time to correct a figure. Leave a box empty to skip it.</div>'
  +MN.map((n,i)=>'<div class="f"><label>'+ICON[n]+' '+n+' (now '+fmt(b[n])+')</label><input type="number" inputmode="decimal" id="sb'+i+'" value="'+b[n]+'"></div>').join('')
  +'<div class="f"><label>📦 Stock value at cost (books show '+fmt(inv)+', stock x cost is '+fmt(sv)+')</label><input type="number" inputmode="decimal" id="sb3" value="'+sv+'"></div>',
  '<button class="bp" onclick="mnSetDo()">Save</button><button class="bo" onclick="cM()">Cancel</button>');
};
window.mnSetDo=async function(){
  if(busy)return;
  if(!isAdm())return toast('Only Admin can set balances');
  busy=true;
  try{
    const targets=[['Cash','Asset','1000'],['M-Pesa','Asset','1020'],['Bank','Asset','1010'],['Inventory','Asset','1100']];
    const lines=[];let net=0;
    for(let i=0;i<targets.length;i++){
      const raw=document.getElementById('sb'+i).value;
      if(raw==='')continue;
      const tg=m2(parseFloat(raw));
      if(isNaN(tg))continue;
      const cur=await balOf(targets[i][0]);
      const diff=m2(tg-cur);
      if(Math.abs(diff)<0.005)continue;
      const a=await getAcct(targets[i][0],targets[i][1],targets[i][2]);
      lines.push(diff>0?{ai:a.id,an:a.n,dr:diff,cr:0}:{ai:a.id,an:a.n,dr:0,cr:-diff});
      net+=diff;
    }
    if(!lines.length){cM();return toast('Nothing to change')}
    net=m2(net);
    const eq=await getAcct('Equity','Equity','3000');
    lines.push(net>0?{ai:eq.id,an:eq.n,dr:0,cr:net}:{ai:eq.id,an:eq.n,dr:-net,cr:0});
    await oldAO('journal',{date:new Date().toISOString(),desc:'Balance adjustment (set balances)',lines:lines,ref:'ADJ',by:CU.name});
    cM();toast('Balances saved');go('finance');
  }catch(e){toast('Error: '+(e.message||e))}
  finally{busy=false}
};

/* ---------- Dashboard cards ---------- */
const oldDash=window.rDash;
window.rDash=async function(el){
  await oldDash(el);
  try{
    const b=await moneyBal();
    const box=el.querySelector('.cds');
    if(box)box.insertAdjacentHTML('beforeend',
      MN.map(n=>'<div class="cd"><div class="cl">'+ICON[n]+' '+(n==='Cash'?'Cash at hand':n)+'</div><div class="cv" style="color:'+colr(b[n])+'">'+fmt(b[n])+'</div></div>').join('')
     +'<div class="cd"><div class="cl">Total money</div><div class="cv" style="color:'+colr(b.total)+'">'+fmt(b.total)+'</div></div>');
  }catch(e){}
};

/* ---------- Finance panel ---------- */
const oldFin=window.rFin;
window.rFin=async function(el){
  await oldFin(el);
  try{
    const b=await moneyBal();
    const h=el.querySelector('h2');
    if(!h)return;
    const row=(l,v,st)=>'<div class="sr" style="'+(st||'')+'"><span>'+l+'</span><b style="color:'+colr(v)+'">'+fmt(v)+'</b></div>';
    h.insertAdjacentHTML('afterend',
      '<div class="sec"><h3>💵 Money summary</h3>'
     +row('💵 Cash at hand',b.Cash)+row('📱 M-Pesa',b['M-Pesa'])+row('🏦 Bank',b.Bank)
     +row('Total money',b.total,'font-weight:700')
     +'<div style="display:flex;gap:4px;margin-top:6px;flex-wrap:wrap"><button class="bp sm" onclick="mnTr()">🔁 Transfer</button>'
     +(isAdm()?'<button class="bo sm" onclick="mnSet()">⚙️ Set balances</button>':'')+'</div></div>');
  }catch(e){}
};
})();
