"use strict";
(()=>{
 const canvas=document.getElementById('cattle'),ctx=canvas.getContext('2d');
 const sim=makeHerd(geometry.zones,placements);
 const toggle=document.getElementById('playback');
 const coats=[0,2,3,4,5,6],atlases={},tau=2*Math.PI;
 let paused=false,previous=0,painted=0,invalid=true,assets=null;
 function preload(label){
  if(atlases[label])return atlases[label];
  const sheets={};
  for(const k of coats){
   const im=new Image();sheets[k]=im;
   im.onload=()=>{invalid=true};im.src=label+k+'.webp'
  }
  return atlases[label]=sheets
 }
 function showControl(){
  const action=paused?'Reprendre les déplacements':'Suspendre les déplacements';
  toggle.setAttribute('aria-label',action);toggle.title=action;
  toggle.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">'+
    (paused?'<path d="M6 4 L20 12 L6 20Z"/>':'<rect x="5" y="4" width="5" height="16" rx="1.4"/><rect x="14" y="4" width="5" height="16" rx="1.4"/>')+'</svg>';
 }
 toggle.onclick=()=>{paused=!paused;invalid=true;previous=0;showControl()};
 showControl();
 function polygon(list){
  const path=new Path2D();
  list.forEach((p,i)=>path[i?'lineTo':'moveTo'](...pt(...p)));path.closePath();
  return path
 }
 function resizeLayer(){
  const res=Math.min(37,Math.max(10,base*zoom*Math.min(2,devicePixelRatio||1)));
  const size=Math.round(res*ww),height=Math.round(res*hh);
  if(canvas.width!==size||canvas.height!==height){canvas.width=size;canvas.height=height}
  canvas.style.zIndex=mode==='2d'?'2':'0';
  assets=preload(vertical?'top':'side');
  invalid=true
 }
 document.addEventListener('herd-layout',resizeLayer);
 barn.addEventListener('load',()=>{invalid=true});
 resizeLayer();
 // Reusable shadow profile, projected onto the floor along the current heading.
 const shadow=document.createElement('canvas');shadow.width=shadow.height=96;
 const sc=shadow.getContext('2d'),shade=sc.createRadialGradient(48,48,0,48,48,48);
 shade.addColorStop(0,'rgba(43,24,10,.54)');shade.addColorStop(.58,'rgba(46,25,17,.30)');shade.addColorStop(1,'rgba(42,21,11,0)');
 sc.fillStyle=shade;sc.fillRect(0,0,96,96);
 function paint(){
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.setTransform(canvas.width/ww,0,0,canvas.height/hh,canvas.width/2,canvas.height/2);
  ctx.imageSmoothingEnabled=true;
  if(mode==='2d'){
   // The plan retains its schematic style and labels.
   for(const c of sim.all){
    const [x,y]=pt(c.x,c.y*c.group.sign);
    ctx.fillStyle=c.group.z.id===selected?.id?'#005837':'#395e50b0';
    ctx.beginPath();ctx.ellipse(x,y,.63*c.k,.30*c.k,-Math.PI/2-c.a*c.group.sign,0,tau);ctx.fill()
   }
   return
  }
  if(!barn.complete||!barn.naturalWidth)return;
  const [az,el]=geometry.views[view],sinE=Math.sin(el);
  ctx.save();
  if(covered){
   const mask=polygon([[-37.1,-7.66,3.76],[37.1,-7.66,3.76],[37.1,0,5.53],[37.1,7.66,3.76],[-37.1,7.66,3.76],[-37.1,0,5.53]]);
   mask.rect(-ww/2,-hh/2,ww,hh);ctx.clip(mask,'evenodd')
  }
  const sorted=[];
  for(const c of sim.all){
   const y=c.y*c.group.sign;
   const [x0,y0]=pt(c.x,y,.255),[x1,y1]=pt(c.x,y,.255+c.k);
   const heading=az+c.a*c.group.sign;
   const sheet=assets[c.kind===1?5:c.kind];
   if(!sheet.complete||!sheet.naturalWidth)continue;
   const [sx,sy]=pt(c.x+.34,y-.32,.268);
   ctx.save();
   ctx.translate(sx,sy);ctx.scale(c.k,c.k*sinE);ctx.rotate(-heading);
   ctx.drawImage(shadow,-1.6,-.89,3.56,1.76);ctx.restore();
   ctx.save();ctx.translate(x0,y0);ctx.scale(c.k,c.k*sinE);ctx.rotate(-heading);
   ctx.globalAlpha=.68;ctx.drawImage(shadow,-1.45,-.62,2.92,1.24);ctx.restore();
   sorted.push({c,heading,x1,y1,y0,sheet})
  }
  sorted.sort((a,b)=>a.y0-b.y0);
  for(const {c,heading,x1,y1,sheet} of sorted){
   const index=Math.round(32*heading/tau),angle=(index%32+32)%32;
   const tile=Math.floor(c.walk*8)%8*32+angle;
   const size=4.2*c.k;
   ctx.save();ctx.translate(x1,y1);
   // Between successive camera directions compensate the projected yaw.
   ctx.rotate((index*tau/32-heading)*sinE);
   if(covered&&c.y<7.65)ctx.globalAlpha=.81;
   ctx.drawImage(sheet,(tile%16)*112,Math.floor(tile/16)*112,112,112,-size/2,-size/2,size,size);
   ctx.restore()
  }
  ctx.restore();
 }
 function frame(now){
  requestAnimationFrame(frame);
  if(document.hidden){previous=0;return}
  if(!invalid&&(paused||now-painted<1000/32))return;
  if(!paused&&previous){
   let dt=Math.min(.125,(now-previous)*.001);
   while(dt>.00001){const step=Math.min(.045,dt);sim.advance(step);dt-=step}
  }
  previous=painted=now;invalid=false;paint();
 }
 document.addEventListener('visibilitychange',()=>{previous=0;invalid=true});
 requestAnimationFrame(frame)
})();
