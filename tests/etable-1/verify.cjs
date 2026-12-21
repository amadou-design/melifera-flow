const fs=require("fs"),assert=require("node:assert/strict");
const source=['geometry','placements','motion'].map(p=>fs.readFileSync(require('node:path').join(__dirname,'../../public/etable-1',p+'.js'),'utf8')).join('\n');
const sim=Function(source+';return makeHerd(geometry.zones,placements)')();
const original=sim.all.map(c=>[c.x,c.y]);let moved=0;
for(let i=0;i<900;i++){
 sim.advance(1/15)
 if(i===75)moved=sim.all.filter((c,j)=>Math.hypot(c.x-original[j][0],c.y-original[j][1])>.12).length;
 for(const c of sim.all)assert(sim.fits(c,c.x,c.y,c.a,c.group.list))
}
assert.equal(sim.all.length,98);assert.equal(moved,98);
console.log({moved,count:sim.all.length,short:sim.all.filter(c=>c.dist<2).map(c=>c.id),avg:sim.all.reduce((a,c)=>a+c.dist,0)/sim.all.length});
