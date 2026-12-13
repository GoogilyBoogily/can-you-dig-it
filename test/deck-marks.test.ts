import {expect,test} from 'bun:test';
import {unzipSync,strFromU8} from 'fflate';
import {DEFAULTS} from '../src/model';
import {resolveMixedBuild} from '../src/solver';
import {buildMixedGeometry} from '../src/mixed-geometry';
import {markDeckParts,type DeckMark} from '../src/deck-marks';
import {meshDataOf,stlZip} from '../src/export';
import {geo,overhangArea} from './geo';
import type {Manifold} from 'manifold-3d';

function decodeDigits(original:Manifold,marked:Manifold,mark:DeckMark){
  const masks=[0x3f,0x06,0x5b,0x4f,0x66,0x6d,0x7d,0x07,0x7f,0x6f];
  const centres=[[1.5,4.5],[2.5,3.5],[2.5,1.5],[1.5,0.5],[0.5,1.5],[0.5,3.5],[1.5,2.5]];
  const sectionHeight=original.boundingBox().min[2]+0.1;
  const removed=original.slice(sectionHeight).subtract(marked.slice(sectionHeight));
  const width=[...mark.code].reduce((sum,character)=>sum+(character==='.'?2.2:4.2),0)-1.2;
  const site=mark.site!;let cursor=0;
  const at=(x:number,y:number,radius:number)=>{
    const point=[width/2-cursor-x,y-2.5];
    const world=site.rotation===90?[-point[1]+site.centre[0],point[0]+site.centre[1]]:[point[0]+site.centre[0],point[1]+site.centre[1]];
    return geo.circle(radius,32).translate(world as [number,number]);
  };
  for(const character of mark.code){
    if(character==='.') {const probe=at(0.5,0.5,0.35);expect(removed.intersect(probe).area(),mark.code+' baseline dot').toBeCloseTo(probe.area(),6);cursor+=2.2;continue;}
    let decodedMask=0;
    for(const [index,[x,y]] of centres.entries()){
      const probe=at(x,y,0.05);const area=removed.intersect(probe).area();
      if(area>probe.area()/2)decodedMask|=1<<index;
      if(masks[Number(character)]&(1<<index)){const opening=at(x,y,0.39);expect(removed.intersect(opening).area(),mark.code+' readable groove').toBeCloseTo(opening.area(),6);}
      else expect(area,mark.code+' absent segment').toBeLessThan(1e-7);
    }
    expect(decodedMask,mark.code+' decoded digit').toBe(masks[Number(character)]);cursor+=4.2;
  }
}

test('base codes pair sections, reuse interchangeable stacks, and survive STL legend export',()=>geo.arena(()=>{
 const layout=resolveMixedBuild({w:600,d:500,h:400,front:0},{shared:{...DEFAULTS,base:'flat',cascade:false},stacks:[122.5,122.5,170].map(canHeight=>({canDiameter:66,canHeight,depth:300,tiers:2,cascade:false}))});
 const originals=buildMixedGeometry(geo,layout),build={mode:'mixed' as const,layout},marked=markDeckParts(geo,build,originals),again=markDeckParts(geo,build,originals);
 expect(marked.legend).toEqual(again.legend);
 const byName=new Map(marked.legend.map(mark=>[mark.sourceId,mark]));
 expect(byName.get('stack-1-lane-deck-front')!.code).toBe('1.1');
 expect(byName.get('stack-1-lane-deck-rear')!.code).toBe('1.2');
 expect(byName.get('stack-2-lane-deck-front')!.code).toBe('1.1');
 expect(byName.get('stack-3-lane-deck-front')!.code).toBe('2.1');
 expect(byName.get('stack-1-lane-deck-front')!.uses).toEqual(['Stack 1 · tiers 1, 2']);
 for(const mark of marked.legend){
  expect(mark.site).not.toBeNull();const original=originals.find(part=>part.name===mark.sourceId)!.mesh,part=marked.parts.find(part=>part.name===mark.sourceId)!.mesh;
  expect(part.status()).toBe('NoError');expect(part.decompose().length).toBe(1);expect(part.boundingBox()).toEqual(original.boundingBox());
  expect(Math.abs(geo.diff(part,[original]).volume())).toBeLessThan(1e-7);expect(overhangArea(part)).toBeLessThan(1e-6);decodeDigits(original,part,mark);
 }
 for(const part of marked.parts.filter(part=>!byName.has(part.name)))expect(part.mesh).toBe(originals.find(original=>original.name===part.name)!.mesh);
 const files=unzipSync(stlZip(marked.parts.map(part=>meshDataOf(part.name,part.mesh.getMesh())),marked.legend));
 expect(Object.keys(files).filter(name=>name.endsWith('.stl')).length).toBe(originals.length);
 expect(strFromU8(files['base-marks.txt'])).toContain('stack-2-lane-deck-front.stl: 1.1 — Stack 2 · tiers 1, 2');
}));

test('all ten digits decode from the actual underside grooves of twenty-four different base classes',()=>geo.arena(()=>{
 const layout=resolveMixedBuild({w:2000,d:600,h:600,front:0},{shared:{...DEFAULTS,base:'flat',cascade:true},stacks:Array.from({length:8},(_,index)=>({canDiameter:66,canHeight:80+index*10,depth:480,tiers:3,cascade:true}))});
 const originals=buildMixedGeometry(geo,layout),marked=markDeckParts(geo,{mode:'mixed',layout},originals);
 const characters=new Set(marked.legend.flatMap(mark=>[...mark.code]));expect([...characters].filter(character=>character!=='.').sort().join('')).toBe('0123456789');
 for(const mark of marked.legend){expect(mark.site,mark.sourceId).not.toBeNull();decodeDigits(originals.find(part=>part.name===mark.sourceId)!.mesh,marked.parts.find(part=>part.name===mark.sourceId)!.mesh,mark);}
}));

test('a shallow real void rejects its marking site while preserving a usable base',()=>geo.arena(()=>{
 const layout=resolveMixedBuild({w:600,d:500,h:400,front:0},{shared:{...DEFAULTS,base:'flat',cascade:false},stacks:[122.5,170].map(canHeight=>({canDiameter:66,canHeight,depth:300,tiers:2,cascade:false}))});
 const originals=buildMixedGeometry(geo,layout),build={mode:'mixed' as const,layout},marked=markDeckParts(geo,build,originals);
 const first=marked.legend[0];expect(first.code).toBe('1.1');expect(first.site!.rotation).toBe(0);
 const site=first.site!;
 const damaged=originals.map(part=>part.name===first.sourceId?{...part,mesh:geo.diff(part.mesh,[geo.box(0.4,0.4,0.0005,site.centre[0]+2.2,site.centre[1]+1,0.00025)])}:part);
 const replacement=markDeckParts(geo,build,damaged);
 const replacementMark=replacement.legend.find(mark=>mark.sourceId===first.sourceId)!;
 expect(replacementMark.site).not.toBeNull();expect(replacementMark.site!.centre).not.toEqual(site.centre);
 decodeDigits(damaged.find(part=>part.name===first.sourceId)!.mesh,replacement.parts.find(part=>part.name===first.sourceId)!.mesh,replacementMark);
}));

test('the owner print configuration keeps every base marked with shared walls, 5 degree slope and decimal depth',()=>geo.arena(()=>{
 const layout=resolveMixedBuild({w:600,d:400,h:400,front:0},{shared:{...DEFAULTS,base:'flat',design:'minimal',slope:5,pattern:'hex',hexAuto:false,hexR:13},shareCompatibleWalls:true,
  stacks:[122.5,122.5,170].map(canHeight=>({canDiameter:79,canHeight,depth:292.1,tiers:2,cascade:false,slope:5,lipGap:5,cover:true,rearLoad:false,stackable:false}))});
 const originals=buildMixedGeometry(geo,layout),marked=markDeckParts(geo,{mode:'mixed',layout},originals);
 expect(marked.legend.length).toBe(6);
 for(const mark of marked.legend){expect(mark.site,mark.sourceId).not.toBeNull();const part=marked.parts.find(part=>part.name===mark.sourceId)!.mesh,original=originals.find(part=>part.name===mark.sourceId)!.mesh;expect(part.decompose().length).toBe(1);expect(part.boundingBox()).toEqual(original.boundingBox());expect(overhangArea(part)).toBeLessThan(1e-6);decodeDigits(original,part,mark);}
}));
