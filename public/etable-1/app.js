"use strict";
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const paths={
 barn:"M2 21V9l4-5 6-2 6 2 4 5v12H2Zm5 0V11h10v10M7 11l10 10M7 21l10-10M11 7h2",
 next:"m9 5 7 7-7 7",prev:"m15 5-7 7 7 7",search:"M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-2.2 5.3L21 21",
 x:"m6 6 12 12M6 18 18 6",lab:"M9 3h6m-5 0v6L4 19q-1 2 1.5 2h13q2.5 0 1.5-2L14 9V3M8 14h8",
 cube:"M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5",plan:"M3 3h18v18H3ZM3 10h6m4 0h8M9 3v7m5 5v6",
 minus:"M5 12h14",plus:"M5 12h14M12 5v14",rotate:"M3 10a9 9 0 1 1 1 7M3 4v6h6",
 fit:"M9 3H5a2 2 0 0 0-2 2v4m12-6h4a2 2 0 0 1 2 2v4M3 15v4a2 2 0 0 0 2 2h4m6 0h4a2 2 0 0 0 2-2v-4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
 full:"M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5",small:"M9 4v5H4m16 0h-5V4M4 15h5v5m6 0v-5h5",
 list:"M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5",
 cow:"M6 8Q2 7 2 3q2 2 6 2a13 13 0 0 1 8 0q4 0 6-2 0 4-4 5M6 8q-3-1-5 1 1 4 5 3m12-4q3-1 5 1-1 4-5 3M6 8l1 9m11-9-1 9M9 11v.4m6-.4v.4M9 15a3 3 0 0 0 0 6h6a3 3 0 0 0 0-6ZM10 18h.1m3.9 0h.1",
 alert:"M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3ZM12 9v4m0 3.5v.2",
 grid:"M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z",
 tag:"M3 3h9l10 10-9 9L3 12ZM8 7v.2"
};
const svg=i=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[i]+'"/></svg>', icon=i=>'<i>'+svg(i)+'</i>';
$$('[data-i]').forEach(el=>el.innerHTML=svg(el.dataset.i));
const barn=$('#barn'),stage=$('#stage'),model=$('#model'),map=$('#map'),labels=$('#labels'),panel=$('#panel'),tip=$('#tip'),workspace=$('#workspace'),query=$('#query'),results=$('#results');
const pens=[],animals=[],byID={},statusNames={ok:'Occupé',warn:'À surveiller',empty:'Vide'};
// Registre Melifera (voir registre.js) : bovins présents, rangés par enclos.
// Nomenclature Melifera : enclos G1, G2 à gauche et D1, D2 à droite en entrant ; box BG1…BG7 (gauche) et BD1…BD7 (droite), numérotés depuis l'entrée.
const NOMS={P1:'G1',P2:'G2',P3A:'D1',P3B:'D2'};for(let i=1;i<=7;i++){NOMS['A0'+i]='BG'+i;NOMS['B0'+i]='BD'+i}
const REG=window.REGISTRE,CAT={veau:'Veau',boeuf:'Bœuf d’engraissement',vache_laitiere:'Vache laitière'};
const PESE={veau:true,boeuf:true};
const jours=d=>d?Math.floor((Date.now()-Date.parse(d))/864e5):null;
const dateFr=d=>d?new Date(d).toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'}):'—';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const nBov=n=>n+' bovin'+(n>1?'s':'');
const pad=n=>('0'+n).slice(-2);
const when=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.toLocaleDateString('fr-FR',{day:'numeric',month:'short'})};
const num=n=>n.toLocaleString('fr-FR',{maximumFractionDigits:1});
function registrePen(z){
 const {id}=z,park=id.startsWith('P');
 const code=NOMS[id]||id,pen={...z,park,code,name:park?'Enclos '+code:'Box '+code,animals:[],alert:null,mid:z.focus[0]};
 for(const ix of z.members){
   const b=REG.bovins[ix],late=PESE[b.categorie]&&(jours(b.date_poids)??99)>30;
   const a={pen,id:b.id,tag:b.boucle,breed:CAT[b.categorie]||b.categorie,categorie:b.categorie,race:b.race||'',
     weight:b.poids,date:b.date_poids,entree:b.poids_entree,dateEntree:b.date_entree,lot:b.lot,
     alert:late?'Pas de pesée depuis plus de 30 jours':null};
   pen.animals.push(a);animals.push(a)
 }
 const late=pen.animals.filter(a=>a.alert).length;
 if(late)pen.alert=late+(late>1?' bovins sans pesée':' bovin sans pesée')+' depuis plus de 30 jours';
 pen.count=pen.animals.length;pen.status=!pen.count?'empty':pen.alert?'warn':'ok';
 pens.push(pen);byID[id]=pen
}
geometry.zones.forEach(registrePen);
const np=pens.filter(p=>p.park).length;
let covered=false;
const roof=$('#roof');
const summary=$('#summary');
summary.innerHTML='<span>'+icon('cow')+nBov(animals.length)+'</span><span>'+icon('grid')+(pens.length-np)+' box et '+np+' enclos</span><button id="alerts">'+icon('alert')+(n=>n+' alerte'+(n>1?'s':''))(pens.filter(p=>p.alert).length)+'</button>';
let mode='3d',reverse=false,zoom=1,dx=0,dy=0,selected=null,filter='',hover=null,tab='all',page='',view='',picture='',base=1,ww,hh,tx,ty,vertical=false;
const clip=(x,a,b)=>Math.max(a,Math.min(b,x));
const pt=(x,y,z=1)=>{
 if(mode==='2d')return [30/15.5-y,-x-32.5/15.5];
 const [a,e]=geometry.views[view];
 x+=1.9;y-=1.95;
 return [x*Math.cos(a)-y*Math.sin(a),-(x*Math.sin(a)+y*Math.cos(a))*Math.sin(e)-(z-1.1)*Math.cos(e)]
};
function coord(p,x,y,z){return pt(x,(p.side?-1:1)*y,z)}
function center(p){
 if(!p.park)return coord(p,...p.focus);
 return [0,1].map(i=>{
  const axes=p.poly.map(v=>coord(p,...v)[i]);
  return (Math.min(...axes)+Math.max(...axes))/2
 })
}
function fitZone(p){
 if(!p)return 1;
 if(!p.park)return sheet()?4.4:2.6;
 const q=p.poly.map(v=>coord(p,...v)),c=center(p);
 return clip(Math.min(...[0,1].map(i=>.45*(i?Math.max(180,(sheet()?panel.offsetTop:stage.clientHeight)-150):stage.clientWidth)/base/Math.max(...q.map(v=>Math.abs(v[i]-c[i]))))),1,2.3)
}
function plan(){
 const line=(x1,y1,x2,y2,w=2,color='#81978c')=>'<path d="M'+x1+' '+y1+'L'+x2+' '+y2+'" stroke="'+color+'" stroke-width="'+w+'"/>';
 const rect=(x,y,w,h,c,stroke='none',sw=1)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'" stroke="'+stroke+'" stroke-width="'+sw+'"/>';
 const txt=(x,y,t,size=19,a=0)=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" fill="#526c5f" font-size="'+size+'" font-weight="700" transform="rotate('+a+' '+x+' '+y+')">'+t+'</text>';
 let g='<g transform="scale('+1/15.5+') translate(-350.5 -919)"><defs><pattern id="grate" patternUnits="userSpaceOnUse" width="10" height="7">'+rect(0,0,10,7,'#839b93')+line(0,2,10,2,3,'#cddcd1')+'</pattern></defs>';
 g+=rect(61,250,578,1278,'#ffffff','#537568',4)+rect(63,252,574,71,'#e9efeb')+line(61,324,639,324,5,'#365c4f');
 g+=line(270,313,490,313,6)+rect(260,304,20,20,'#9cb5a4','#465f53',3)+rect(481,304,20,20,'#9cb5a4','#465f53',3);
 for(const p of pens){
  const points=p.poly.map(([x,y])=>[380.5+(p.side?1:-1)*15.5*y,886.5-x*15.5]);
  const fill=p.park?(p.id==='P3B'?'#e3d4b5':'#eee2c9'):({ok:'#d7f0df',warn:'#feebc2',empty:'#f1f3f2'})[p.status];
  g+='<path d="M'+points.join(' L')+' Z" fill="'+fill+'" stroke="#476959" stroke-width="3"/>';
 }
 g+=rect(263,324,12,1125,'url(#grate)')+rect(486,324,12,1125,'url(#grate)')+rect(360,325,40,1124,'#e1e9e4');
 const leftWall=886.5-byID.P2.poly[0][0]*15.5;
 g+=line(61,leftWall,360,leftWall,6,'#32574d');
 for(const x of [62,163,278,359])g+=rect(x-4,leftWall-4,8,8,'#fff','#32574d',2);
 const wall=886.5-byID.P3B.poly[0][0]*15.5;
 g+=line(401,wall,639,wall,6,'#32574d');
 for(const x of [402,484,560,638])g+=rect(x-4,wall-4,8,8,'#fff','#32574d',2);
 g+=txt(380,886,'ALLÉE CENTRALE',18,-90);
 for(const [x,y] of [[70,366],[70,leftWall+42],[610,403],[610,1190]])g+=rect(x,y,20,70,'#94cfc6','#fff',4);
 g+=rect(360,1524,42,9,'#fff')+txt(381,1501,'Entrée',22)+rect(45,1528,36,66,'#e6ece5','#729080',3)+txt(155,1574,'Local chiens',17);
 g+=txt(380,290,'Étable 1 et extension',22);
 return g+'</g>'
}
const dims=()=>mode==='2d'?[46,90]:geometry.views[view].slice(2);
const sheet=()=>!panel.hidden && panel.clientWidth>=innerWidth-3;
function layout(){
 const w=stage.clientWidth,h=stage.clientHeight;
 vertical=w/h<1.02;
 view=vertical?(reverse?'inverse':'portrait'):(reverse?'retour':'large');
 [ww,hh]=dims();
 const up=$('.top').getBoundingClientRect().bottom-stage.getBoundingClientRect().top;
 const low=sheet()?panel.offsetTop:Math.min(h-14,...[$('.tools'),$('.legend')].filter(el=>el.offsetWidth).map(el=>el.getBoundingClientRect().top-stage.getBoundingClientRect().top));
 const narrow=mode==='2d'||vertical;
 const top=narrow?up+6:Math.min(up-11,$('.modes').offsetTop+$('.modes').offsetHeight+$('.top').offsetTop+5);
 const bottom=narrow?low-7:Math.min(h-16,low+13);
 base=Math.min((w-(narrow?16:Math.max(22,w*.026)))/ww,Math.max(h*.32,bottom-top)/hh);
 tx=w/2;ty=(top+bottom)/2+(mode==='3d'&&!vertical?base*.56:0);
 const src=(covered?'roof-':'')+view;
 if(mode==='3d'&&picture!==src){barn.src=src+'.webp?v=5';picture=src}
 roof.hidden=mode!=='3d';roof.setAttribute('aria-pressed',covered);
 roof.querySelector('span').textContent=covered?'Retirer le toit':'Voir le toit';
 barn.hidden=mode!=='3d';
 $('#flip').hidden=mode!=='3d';
 if(selected&&!(selected.park&&zoom<=1.2&&!sheet())){
   const p=center(selected);
   dx=-p[0]*zoom*base;dy=-p[1]*zoom*base
 }else if(selected){dx=dy=0}
 draw();
}
function draw(){
 workspace.classList.toggle('shift',zoom>1||Math.abs(dx)+Math.abs(dy)>1);const scale=base*zoom,wide=mode==='3d'&&!vertical;
 dx=clip(dx,-ww*scale*.5,ww*scale*.5);dy=clip(dy,-hh*scale*.5,hh*scale*.5);
 const width=ww*scale,height=hh*scale;
 model.style.width=width+'px';model.style.height=height+'px';
 model.style.transform='translate('+(tx-width/2+dx)+'px,'+(ty-height/2+dy)+'px)';
 map.setAttribute('viewBox',[-ww/2,-hh/2,ww,hh].join(' '));
 let markup=mode==='2d'?plan():'',leads='',pins='';
 const font=clip(wide?scale*.94:scale*(mode==='2d'?1.33:1.6),9,14);
 const lid=covered&&mode==='3d';
 for(const p of pens){
   if(lid&&!p.park)continue;
   const poly=lid?[p.poly[0],...p.poly.slice(-3)]:p.poly;
   const corners=poly.map(([u,v])=>coord(p,u,v,lid&&v<7?3.7:.76));
   const sign=(p.side?-1:1)*(reverse&&mode==='3d'?-1:1);
   let [x,y]=coord(p,p.mid,p.park?p.poly.at(-1)[1]:7.13,1);
   const start=[x,y];
   if(p.park){
    if(wide)y-=sign*(2.3+14/scale);
    else if(mode==='2d'){[x,y]=coord(p,...p.focus);if(p.id==='P3B'||p.id==='P2')x+=sign*0.45}
    else x-=sign*1.85;
   }else if(mode==='2d')[x,y]=center(p);
   else if(wide)y-=sign*.42;
   else x-=sign*.56;
   let cls=p.status+(p===selected?' picked':'')+(filter&&p!==selected?(p.status===filter?' match':' fade'):'');
   markup+='<polygon data-id="'+p.id+'" points="'+corners.join(' ')+'" class="'+cls+'"/>';
   if(p.park&&mode==='3d')leads+='<line class="lead" x1="'+start[0]+'" y1="'+start[1]+'" x2="'+x+'" y2="'+y+'"/>';
   const compact=wide?scale<7.7:scale<4.9;
   const label=p.park?((wide||mode==='2d'&&scale>10?p.name:p.code)+' <strong>'+p.count+'</strong>'):p.code;
   pins+='<button style="left:'+((x+ww/2)*scale)+'px;top:'+((y+hh/2)*scale)+'px;font-size:'+(p.park?clip(scale*1.25,11,15):font)+'px" data-id="'+p.id+'" class="pin '+(p.park?'park ':compact?'dot ':'')+cls+'" aria-label="'+p.name+', '+nBov(p.animals.length)+', '+statusNames[p.status]+'" aria-pressed="'+(p===selected)+'"><em></em>'+label+'</button>'
 }
 if(lid){
  const boundary=[[-37,-7.56,3.8],[37,-7.56,3.8],[37,0,5.52],[37,7.56,3.8],[-37,7.56,3.8],[-37,0,5.52]];
  markup+='<polygon data-lid="true" points="'+boundary.map(v=>pt(...v)).join(' ')+'"><title>Retirer le toit</title></polygon>'
 }
 map.innerHTML=markup+leads;labels.innerHTML=pins;
 document.dispatchEvent(new Event('herd-layout'));
 $('#percent').textContent=Math.round(zoom*100)+' %';
 $('#less').disabled=zoom<=1;$('#more').disabled=zoom>=5;
 $$('.legend button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.filter===filter));
}
function clearTip(){
 tip.hidden=true;hover=null;$$('.hot').forEach(el=>el.classList.remove('hot'))
}
function tipFor(p,e){
 if(hover!==p){
  clearTip();hover=p;
  $$('[data-id="'+p.id+'"]').forEach(el=>el.classList.add('hot'));
  tip.innerHTML='<b>'+p.name+' · '+(p.animals.length?nBov(p.animals.length):'Vide')+'</b>'+(p.animals.length?'<small>'+p.animals.slice(0,3).map(a=>esc(a.tag)).join(' · ')+(p.count>3?' et '+(p.count-3)+' autres':'')+'</small>':'')+(p.alert?'<small>'+p.alert+'</small>':'');
  tip.hidden=false;
 }
 const r=stage.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
 tip.style.left=clip(x-tip.offsetWidth/2,9,r.width-tip.offsetWidth-9)+'px';tip.style.top=(y>tip.offsetHeight+18?y-tip.offsetHeight-13:y+22)+'px'
}
function reset(){zoom=1;dx=dy=0;clearTip();draw()}
function zoomAt(z,x=tx,y=ty){
 clearTip();const target=clip(z,1,5),ratio=target/zoom;
 dx=(dx-(x-tx))*ratio+x-tx;dy=(dy-(y-ty))*ratio+y-ty;
 zoom=target;if(zoom===1)dx=dy=0;draw()
}
$('#more').onclick=()=>zoomAt(zoom*1.3);$('#less').onclick=()=>zoomAt(zoom/1.3);
$('#fit').onclick=$('#percent').onclick=reset;
roof.onclick=()=>{clearTip();covered=!covered;filter='';if(selected)closePanel();zoom=1;dx=dy=0;layout()};
$('#flip').onclick=()=>{reverse=!reverse;dx=dy=0;layout()};
$$('.modes button').forEach(btn=>btn.onclick=()=>{
 mode=btn.dataset.mode;$$('.modes button').forEach(b=>b.setAttribute('aria-pressed',b===btn));clearTip();dx=dy=0;zoom=1;layout();zoom=fitZone(selected);layout()
});
$$('.legend button').forEach(btn=>btn.onclick=()=>{filter=filter===btn.dataset.filter?'':btn.dataset.filter;if(filter)covered=false;layout()});
$('#full').onclick=async()=>{
 try{
 if(document.fullscreenElement)await document.exitFullscreen();
 else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();
 else toggleFull()
 }catch{toggleFull()}
};
function toggleFull(){document.body.classList.toggle('expand');updateFull()}
function updateFull(){
 const active=Boolean(document.fullscreenElement)||document.body.classList.contains('expand');
 $('#full').innerHTML=icon(active?'small':'full');$('#full').title=active?'Quitter le plein écran':'Plein écran';$('#full').setAttribute('aria-label',$('#full').title);layout()
}
document.addEventListener('fullscreenchange',updateFull);
$('#demo').onclick=()=>$('#info').showModal();$('#closeInfo').onclick=()=>$('#info').close();
stage.addEventListener('wheel',e=>{
 e.preventDefault();const r=stage.getBoundingClientRect();
 zoomAt(zoom*Math.exp(-clip(e.deltaY,-120,120)*.0027),e.clientX-r.left,e.clientY-r.top)
},{passive:false});
let touches=new Map(),origin,dragging=false,skip=false;
function metrics(){
 const [a,b]=[...touches.values()],r=stage.getBoundingClientRect();
 return {x:(a.x+(b||a).x)/2-r.left,y:(a.y+(b||a).y)/2-r.top,d:b?Math.hypot(a.x-b.x,a.y-b.y):0}
}
stage.onpointerdown=e=>{
 if(e.button!==0)return;
 clearTip();touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(touches.size===1){skip=false;origin=metrics()}else skip=true
};
stage.onpointermove=e=>{
 if(!touches.has(e.pointerId)){
  if(e.pointerType!=='mouse')return;
  const p=byID[e.target.closest('[data-id]')?.dataset.id];
  if(p)tipFor(p,e);else clearTip();return
 }
 const last=metrics();
 touches.set(e.pointerId,{x:e.clientX,y:e.clientY});const now=metrics();
 if(!dragging&&(touches.size>1||Math.hypot(now.x-origin.x,now.y-origin.y)>5)){
  dragging=skip=true;stage.classList.add('drag');stage.setPointerCapture(e.pointerId)
 }
 if(!dragging)return;workspace.classList.add('shift');
 dx+=now.x-last.x;dy+=now.y-last.y;
 if(last.d&&now.d)zoomAt(zoom*now.d/last.d,now.x,now.y);
 else model.style.transform='translate('+(tx-ww*base*zoom/2+dx)+'px,'+(ty-hh*base*zoom/2+dy)+'px)'
};
function endPointer(e){
 touches.delete(e.pointerId);
 if(!touches.size){
   if(dragging)draw();
   dragging=false;stage.classList.remove('drag')
 }
}
stage.onpointerup=stage.onpointercancel=endPointer;
stage.onpointerleave=e=>{clearTip();if(!dragging)endPointer(e)};
stage.onclick=e=>{
 if(skip&&e.detail){skip=false;return}
 const p=byID[e.target.closest('[data-id]')?.dataset.id];
 if(e.target.closest('[data-lid]')){roof.click();return}
 if(p)showPen(p);else if(!panel.hidden)closePanel()
};
const chip=p=>'<span class="chip '+p.status+'"><em></em>'+statusNames[p.status]+'</span>';
const back=(text,action)=>'<button class="back" data-act="'+action+'">'+icon('prev')+text+'</button>';
const close='<button class="icon" aria-label="Fermer le volet" data-act="close">'+icon('x')+'</button>';
function header(nav,title,sub){
 return '<div class="paneltop"><div class="spread">'+nav+close+'</div><h2>'+title+'</h2>'+sub+'</div>'
}
function display(html,type,p=null){
 clearTip();closeSearch();page=type;
 const focus=p!==selected||panel.hidden;
 if(p&&p!==selected&&parent!==window&&/^https?:$/.test(location.protocol)){
  parent.postMessage({type:'melifera:selection',zone:p.id},location.origin)
 }
 selected=p;panel.hidden=false;panel.innerHTML=html;
 panel.classList.toggle('tall',type!=='pen');workspace.classList.add('shrink');
 if(p)covered=false;
 if(focus||!p){dx=dy=0;zoom=1;layout();zoom=fitZone(p)}
 layout();panel.querySelector('[data-act=close]').focus({preventScroll:true})
}
function closePanel(){
 const id=selected?.id;
 panel.hidden=true;workspace.classList.remove('shrink');selected=null;page='';zoom=1;dx=dy=0;layout();
 (id?$('.pin[data-id="'+id+'"]'):$('#list'))?.focus({preventScroll:true})
}
function showList(t='all'){
 tab=t;
 const chosen=pens.filter(p=>t==='all'||p.status===t);
 const buttons=[['all','Tous'],['warn','Alertes'],['empty','Vides']].map(([key,name])=>'<button data-tab="'+key+'" aria-pressed="'+(key===tab)+'">'+name+' ('+pens.filter(p=>key==='all'||p.status===key).length+')</button>').join('');
 display(header('<b class="muted">Étable 1 · Registre</b>','Liste des enclos','<div class="tabs">'+buttons+'</div>')+
 '<div class="scroll">'+chosen.map(p=>'<button class="row" data-pen="'+p.id+'"><div>'+p.name+'<small>'+nBov(p.animals.length)+'</small></div><div class="right">'+chip(p)+'</div>'+icon('next')+'</button>'+(t==='warn'?'<p class="alert">'+p.alert+'</p>':'')).join('')+'</div>','list')
}
function showPen(p){
 const index=pens.indexOf(p),prev=pens[(index+pens.length-1)%pens.length],next=pens[(index+1)%pens.length];
 const nav=back('Liste des enclos','list');
 const description=p.park?(p.side?'À droite en entrant':'À gauche en entrant')+(p.id==='P1'||p.id==='P3A'?', côté entrée':', côté fond'):'Box '+(p.side?'droite':'gauche')+', n° '+p.id.slice(-1)+' depuis l’entrée';
 const h=header(nav,p.name,'<div class="subtitle">'+chip(p)+' '+nBov(p.animals.length)+' · '+description+'</div>');
 const rows=p.animals.map(a=>'<button class="row" data-tag="'+esc(a.tag)+'"><i class="badge">'+svg('cow')+'</i><div>'+esc(a.tag)+'<small>'+esc(a.breed)+'</small></div><div class="right">'+(a.weight!=null?num(a.weight)+' kg':'—')+'<small class="'+(a.alert?'warn':'')+'">'+dateFr(a.date)+'</small></div>'+icon('next')+'</button>').join('');
 const footer='<div class="panelbottom spread"><button class="bottom-btn" data-pen="'+prev.id+'">'+icon('prev')+prev.code+'</button><small>Étable 1 · Registre</small><button class="bottom-btn" data-pen="'+next.id+'">'+next.code+icon('next')+'</button></div>';
 const content=rows?((p.alert?'<div class="alert">'+icon('alert')+esc(p.alert)+'</div>':'')+'<h3>Bovins présents</h3>'+rows+'<p class="muted" style="padding:16px 6px">Emplacement dans l’étable indicatif : '+esc([...new Set(p.animals.map(a=>a.lot||'sans enclos'))].join(', '))+' au registre.</p>'):'<div class="blank">'+icon('barn')+'Aucun bovin dans cet enclos.</div>';
 display(h+'<div class="scroll">'+content+'</div>'+footer,'pen',p)
}
function showAnimal(a){
 const p=a.pen;
 const h=header(back(p.name,'pen'),esc(a.tag),'<div class="subtitle">'+esc(a.breed)+(a.race?' · '+esc(a.race):'')+'</div>');
 const kg=v=>v!=null?num(v)+' kg':'—';
 const facts=[['Dernier poids',PESE[a.categorie]?kg(a.weight):'Non pesée'],['Date',PESE[a.categorie]?dateFr(a.date):'—'],['Poids d’entrée',kg(a.entree)],['Entré le',dateFr(a.dateEntree)],['Enclos au registre',esc(a.lot||'—')],['Dans la maquette',p.name]];
 const fiche=window.FICHE?'<button class="bottom-btn" data-fiche="'+esc(a.id)+'" style="margin:18px 0">'+icon('next')+'Ouvrir la fiche complète</button>':'';
 const content=(a.alert?'<div class="alert">'+icon('alert')+esc(a.alert)+'</div>':'')+'<div class="facts">'+facts.map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('')+'</div>'+fiche;
 display(h+'<div class="scroll">'+content+'</div><div class="panelbottom muted">Registre Melifera · mis à jour à '+REG.recu.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})+'</div>','animal',p)
}
$('#list').onclick=()=>showList();$('#alerts').onclick=()=>showList('warn');
panel.onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 const d=b.dataset;
 if(d.act==='close')closePanel();
 if(d.act==='list')showList(tab);
 if(d.act==='pen')showPen(selected);
 if(d.fiche&&parent!==window)parent.postMessage({type:'melifera:fiche',id:d.fiche},location.origin);if(d.pen)showPen(byID[d.pen]);if(d.tab)showList(d.tab);if(d.tag)showAnimal(animals.find(a=>a.tag===d.tag))
};
let matches=[],cursor=0;
function closeSearch(){
 results.hidden=true;query.value='';query.blur();$('#clear').hidden=true;$('kbd').hidden=false
}
function search(){clearTip();
 const clean=s=>s.toLowerCase().replace(/[\s-]/g,'');
 const q=clean(query.value);
 cursor=0;
 matches=[...pens.filter(p=>clean(p.name).includes(q)||clean(p.code).startsWith(q)),...animals.filter(a=>clean(a.tag).includes(q)||clean(a.breed).includes(q))];
 if(!q)matches=[...pens.slice(-np),...pens.slice(0,2),...animals.slice(0,4)];
 $('#clear').hidden=false;$('kbd').hidden=true;
 results.innerHTML='<div style="padding:8px 10px" class="muted">'+(q?matches.length+' résultat'+(matches.length>1?'s':''):'Suggestions')+'</div>'+matches.map((m,i)=>'<button class="'+(i?'':'active')+'" data-result="'+i+'">'+(m.id?'<em class="'+m.status+'"></em>'+m.name+'<small>'+nBov(m.animals.length)+'</small>':icon('tag')+esc(m.tag)+'<small>'+esc(m.breed)+' · '+m.pen.code+'</small>')+'</button>').join('')+(matches.length?'':'<p class="blank">Essayez « BG1 »'+(animals[0]?' ou « '+esc(animals[0].tag)+' »':'')+'.</p>');
 results.hidden=false;results.scrollTop=0
}
function choose(i){
 const m=matches[i];if(!m)return;
 closeSearch();tab='all';filter='';m.id?showPen(m):showAnimal(m)
}
query.onfocus=query.oninput=search;
$('#clear').onclick=closeSearch;
results.onclick=e=>{const btn=e.target.closest('button');if(btn)choose(+btn.dataset.result)};
query.onkeydown=e=>{
 if(e.key==='Enter'){e.preventDefault();choose(cursor)}
 if(['ArrowDown','ArrowUp'].includes(e.key)&&matches.length){
  e.preventDefault();cursor=(cursor+(e.key==='ArrowDown'?1:-1)+matches.length)%matches.length;
  $$('#results button').forEach((b,i)=>b.classList.toggle('active',i===cursor));$('#results .active').scrollIntoView({block:'nearest'})
 }
};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#finder')&&!results.hidden)closeSearch()});
document.addEventListener('keydown',e=>{
 if($('#info').open)return;
 if(e.key==='Escape'){
  if(!results.hidden)closeSearch();else if(page==='animal')showPen(selected);else if(!panel.hidden)closePanel();else if(document.body.classList.contains('expand'))toggleFull();else reset();
  return
 }
 if(e.target===query)return;
 if(e.key==='/'){e.preventDefault();query.focus()}
 if(e.key==='+')$('#more').click();if(e.key==='-')$('#less').click();
 if(e.key==='0')reset()
});
function resize(){
 if(!selected){dx=dy=0}clearTip();layout();
 query.placeholder=innerWidth<=1220?'Boucle, box, enclos…':'Rechercher une boucle, un box, un enclos…'
}
window.addEventListener('resize',resize);
resize();document.fonts.ready.then(layout);
