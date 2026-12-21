"use strict";
// Coordinates and distances are expressed in the same space as the Blender model.
// Each body is a short chain of discs. The nearest wall, rail, animal or trough
// limits the next step, including turns. No random teleportation during playback.
function makeHerd(zones,starts) {
 const {cos,sin,PI,abs,min,max}=Math;
 let seed=19393,time=0;
 function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 const all=[];
 const groups=zones.map(z=>{
  const paddock=z.id.startsWith('P'),sign=z.side?-1:1;
  const left=z.poly[0][0],right=z.poly[paddock?3:1][0],far=paddock?z.poly.at(-1)[1]:6.65;
  const corner=paddock?z.poly[1][0]:left;
  const obstacles=[];
  if(paddock){
   // Posts and feed troughs, mirrored from model.py.
   const start=z.side?-41.25:left,end=z.side?36.29032:right;
   for(const x of [start+6,end-9])obstacles.push([x,8.61,.92,.47]);
   obstacles.push([max(start,-1.06452)+1.37,5.85,.89,.45]);
   for(const x of [-26.29032,-11.25806,4.09677,21.3871,36.29032])obstacles.push([x,far-4.95,.155,.155]);
   for(const x of [end-5,...(z.side?[-22]:[])])obstacles.push([x,far-.94,2.36,.72]);
   for(const x of [-35.49,37.09])obstacles.push([x,7.2,.7,.7]);
   for(const x of zones.filter(p=>p.side===z.side&&!p.id.startsWith('P')).map(p=>p.poly[0][0]).concat([-1.06452,4.09677,11.12903,16.35484,21.3871,26.41935,31.32258,36.29032]))obstacles.push([x,6.65,.13,.13]);
  }
  const group={z,paddock,sign,left,right,corner,far,obstacles,list:[]};
  for(const id of z.members){
   const [x,y,a,k,kind]=starts[id];
   const cow={id,x,y:sign*y,a:sign*a,k,kind,group,walk:rand(),v:0,w:0,targetV:0,targetW:0,
      cruise:(paddock?.48:.24)+rand()*(paddock?.49:.16),turn:rand()<.5?-1:1,
      rhythm:rand()*2*PI,think:rand()*.28,dist:0,back:0};
   cow.shape=[[-.83*k,.48*k],[0,.50*k],[.76*k,.47*k],[1.42*k,.375*k]];
   cow.body=[];
   if(!fits(cow,cow.x,cow.y,cow.a,group.list)){
    const initialX=cow.x,initialY=cow.y;
    let placed=false;
    for(let step=1;step<=3000;step++){
     const radius=.079*Math.sqrt(step),angle=step*2.4;
     const u=initialX+radius*cos(angle),v=initialY+radius*sin(angle);
     if(fits(cow,u,v,cow.a,group.list)){cow.x=u;cow.y=v;placed=true;break}
    }
    // Registre : si le point de départ est trop serré, on cherche une place
    // libre au hasard dans l'enclos ; sans place, le bovin reste compté mais
    // n'est pas dessiné.
    for(let step=0;!placed&&step<4000;step++){
     const u=left+.9+rand()*(right-left-1.8),v=(paddock?7.2:2.6)+rand()*((paddock?far-.9:6.1)-(paddock?7.2:2.6)),w=rand()*2*PI;
     if(fits(cow,u,v,w,group.list)){cow.x=u;cow.y=v;cow.a=w;placed=true}
    }
    if(!placed)continue
   }
   update(cow);
   group.list.push(cow);all.push(cow)
  }
  return group;
 });
 function update(c){
  const u=cos(c.a),v=sin(c.a);
  c.body=c.shape.map(([d,r])=>[c.x+d*u,c.y+d*v,r])
 }
 function fits(c,x,y,a,others,margin=0){
  const g=c.group,u=cos(a),v=sin(a);
  for(const [d,r0] of c.shape){
   const px=x+d*u,py=y+d*v,r=r0+margin;
   if(px<g.left+r+.055||px>g.right-r-.055||py<1.98+r||py>g.far-r-.055)return false;
   if(px<g.corner+r && py<6.77+r)return false;
   for(const [ox,oy,rx,ry] of g.obstacles){
    if(abs(px-ox)<r+rx && abs(py-oy)<r+ry)return false;
   }
   for(const other of others){
    if(other===c||abs(px-other.x)>2.85||abs(py-other.y)>2.85)continue;
    for(const [bx,by,br] of other.body){
     const dx=px-bx,dy=py-by;
     if(dx*dx+dy*dy<(r+br+.035)**2)return false;
    }
   }
  }
  return true;
 }
 function decide(c){
  const g=c.group,near=g.list.filter(o=>o!==c&&abs(o.x-c.x)<5&&abs(o.y-c.y)<5);
  let best=-1e9,move=0,spin=0;
  const bend=.18*sin(time*.49+c.rhythm)+.08*sin(time*1.3+c.id);
  const pace=c.cruise*(.87+.15*sin(time*.65+c.rhythm));
  const choices=[[pace,bend],[pace,.38],[pace,-.38],[pace*.74,.76],[pace*.74,-.76],
                 [.11,1.03],[.11,-1.03],[-.29,.34],[-.29,-.34],[-.3,0],[0,.82],[0,-.82]];
  for(const [speed,rate] of choices){
   let x=c.x,y=c.y,a=c.a,horizon=0;
   for(let i=0;i<6;i++){
    const dt=i===0?.11:.275;
    a+=rate*dt;
    x+=cos(a)*dt*speed;y+=sin(a)*dt*speed;
    if(!fits(c,x,y,a,near,.016*i))break;
    horizon++
   }
   if(!horizon)continue;
   const score=horizon*.91+speed*1.6-abs(rate)*.26-abs(rate-c.targetW)*.27
      +(rate*c.turn>0?.13:0)+(speed<0?(c.back>0?1.36:-.64):0)
      -(!speed?.6:0)+rand()*.07;
   if(score>best){best=score;move=speed;spin=rate}
  }
  if(move<0&&c.targetV>=0)c.back=.85+rand()*.65;
  if(abs(spin)>.25)c.turn=Math.sign(spin);
  c.targetV=move;c.targetW=spin;
  c.think=.31+rand()*.26
 }
 function advance(dt){
  time+=dt;
  for(const c of all){
   c.think-=dt;c.back-=dt;
   if(c.think<=0)decide(c);
   const f=min(1,dt*5);
   c.v+=f*(c.targetV-c.v);c.w+=f*(c.targetW-c.w);
   let a=c.a+c.w*dt,d=c.v*dt;
   let x=c.x+cos(a)*d,y=c.y+sin(a)*d;
   if(!fits(c,x,y,a,c.group.list)){
    c.v=0;d=0;x=c.x;y=c.y;
    if(!fits(c,x,y,a,c.group.list)){a=c.a;c.w=0}
    c.think=0
   }
   c.walk=(c.walk+(abs(d)+.48*abs(c.a-a))/(1.11*c.k)+dt*.033)%1;
   c.dist+=abs(d);c.x=x;c.y=y;c.a=a;update(c)
  }
 }
 return {all,groups,advance,fits}
}
