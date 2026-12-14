(function(){
if(window.__reverseLoaded)return;
window.__reverseLoaded=true;

let rvBusy=false;
const rvx=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rvAdmin=()=>!!(CU&&CU.role==='admin');

async function openSalesLog(){
  oM('🧾 Sales log',
   '<div class="f"><input id="slQ" placeholder="🔍 Receipt no. or cashier" oninput="slRender()" autocomplete="off"></div><div id="slB"></div>',
   '<button class="bo" onclick="cM()">Close</button>');
  await slRender();
}
async function slRender(){
  const b=document.getElementById('slB');if(!b)return;
  const q=(document.getElementById('slQ')?document.getElementById('slQ').value:'').toLowerCase();
  const all=(await gA('sales')).slice().reverse();
  const list=all.filter(s=>!q||(String(s.rn)+' '+String(s.cashier)).toLowerCase().indexOf(q)>=0).slice(0,40);
  b.innerHTML=list.map(s=>{
    let tag='',btn='<button class="bo sm" onclick="rvView('+s.id+')">View</button>';
    if(s.reversed){
      tag='<div style="margin-top:3px"><span class="bg bg-r">Reversed</span> <span style="font-size:10px;color:var(--tx2)">by '+rvx(s.reversedBy)+' - '+rvx(s.reverseReason)+'</span></div>';
    }else if(s.reversalOf){
      tag='<div style="margin-top:3px"><span class="bg bg-o">Reversal entry</span></div>';
    }else if(rvAdmin()){
      btn+=' <button class="bd sm" onclick="rvAsk('+s.id+')">↩️ Reverse</button>';
    }
    return '<div style="padding:6px 4px;border-bottom:1px solid var(--b3);font-size:12px">'
      +'<div style="display:flex;justify-content:space-between"><b>'+rvx(s.rn)+'</b><b style="color:'+(s.total<0?'var(--rd)':'var(--tx)')+'">'+fmt(s.total)+'</b></div>'
      +'<div style="color:var(--tx2);font-size:11px">'+fD(s.date)+' · '+rvx(s.cashier)+' · '+rvx(s.pm)+'</div>'
      +tag+'<div style="margin-top:4px">'+btn+'</div></div>';
  }).join('')||'<div style="text-align:center;color:var(--tx2);padding:14px">No sales found</div>';
}
async function rvView(id){
  const s=await gO('sales',id);
  if(s)await shR(s);
}
async function rvAsk(id){
  if(!rvAdmin())return toast('Only Admin can reverse a sale');
  const s=await gO('sales',id);
  if(!s)return;
  oM('↩️ Reverse sale',
   '<div style="text-align:center;margin-bottom:8px"><div style="font-size:12px;color:var(--tx2)">'+rvx(s.rn)+' · '+fD(s.date)+'</div>'
  +'<div style="font-size:24px;font-weight:800;color:var(--rd)">'+fmt(s.total)+'</div>'
  +'<div style="font-size:11px;color:var(--tx2)">Paid by '+rvx(s.pm)+'</div></div>'
  +'<div class="al al-w">The items go back into stock and the sale is cancelled in the books. Give the customer their money back yourself.</div>'
  +'<div class="f"><label>Reason *</label><input id="rvR" placeholder="e.g. Wrong item, customer returned" autocomplete="off"></div>'
  +'<div class="f"><label>Your admin password *</label><input id="rvP" type="password" autocomplete="off"></div>',
  '<button class="bd" onclick="rvDo('+id+')">↩️ Reverse sale</button><button class="bo" onclick="openSalesLog()">Back</button>');
}
async function rvDo(id){
  if(rvBusy)return;
  if(!rvAdmin())return toast('Only Admin can reverse a sale');
  const reason=(document.getElementById('rvR').value||'').trim();
  const pw=document.getElementById('rvP').value;
  if(!reason)return toast('Enter a reason');
  if(pw!==CU.password)return toast('Wrong password');
  rvBusy=true;
  try{
    const o=await gO('sales',id);
    if(!o)return toast('Sale not found');
    if(o.reversed)return toast('Already reversed');
    if(o.reversalOf)return toast('This is already a reversal');
    const items=(await gA('saleItems')).filter(i=>i.saleId===id);
    const now=new Date().toISOString();
    const rrn='REV-'+o.rn;
    const rid=await aO('sales',{rn:rrn,date:now,cashier:CU.name,customer:o.customer,subtotal:-o.subtotal,tax:-o.tax,total:-o.total,pm:o.pm,ic:o.ic,reversalOf:id,reverseReason:reason});
    o.reversed=true;o.reversalId=rid;o.reversedBy=CU.name;o.reversedAt=now;o.reverseReason=reason;
    await pO('sales',o);
    let gone=0;
    for(const i of items){
      const line={saleId:rid,productId:i.productId,name:i.name,price:i.price,qty:-i.qty,total:-i.total};
      if(i.cost!=null)line.cost=i.cost;
      await aO('saleItems',line);
      const p=await gO('products',i.productId);
      if(p){
        p.stock=(Number(p.stock)||0)+i.qty;
        await pO('products',p);
        await aO('invLog',{productId:i.productId,pn:i.name,type:'in',qty:i.qty,date:now,user:CU.name,ref:'Reversal of '+o.rn});
      }else gone++;
    }
    const jr=(await gA('journal')).filter(j=>j.ref===o.rn&&String(j.desc).indexOf('Sale ')===0);
    for(const j of jr){
      await aO('journal',{date:now,desc:'Reversal of '+o.rn,lines:j.lines.map(l=>({ai:l.ai,an:l.an,dr:l.cr,cr:l.dr})),ref:rrn,by:CU.name});
    }
    toast('Sale reversed'+(gone?' ('+gone+' deleted product(s) not restocked)':''));
    go('finance');
    await openSalesLog();
  }catch(e){
    toast('Error: '+(e.message||e));
  }finally{
    rvBusy=false;
  }
}

function rvFixOrders(root,n){
  root.querySelectorAll('.cd').forEach(c=>{
    const l=c.querySelector('.cl'),v=c.querySelector('.cv');
    if(l&&v&&l.textContent==='Orders')v.textContent=n;
  });
}

const oldDash2=window.rDash;
window.rDash=async function(el){
  await oldDash2(el);
  try{
    const td=new Date().toDateString();
    const n=(await gA('sales')).filter(s=>!s.reversalOf&&!s.reversed&&new Date(s.date).toDateString()===td).length;
    rvFixOrders(el,n);
  }catch(e){}
};

const oldFin2=window.rFin;
window.rFin=async function(el){
  await oldFin2(el);
  try{
    const h=el.querySelector('h2');
    if(h&&rvAdmin())h.insertAdjacentHTML('afterend','<div style="margin-bottom:8px"><button class="bd sm" onclick="openSalesLog()">↩️ Reverse a sale</button></div>');
    const n=(await gA('sales')).filter(s=>!s.reversalOf&&!s.reversed).length;
    const f0=el.querySelector('#fT0');
    if(f0)rvFixOrders(f0,n);
  }catch(e){}
};

window.openSalesLog=openSalesLog;
window.slRender=slRender;
window.rvView=rvView;
window.rvAsk=rvAsk;
window.rvDo=rvDo;
})();
