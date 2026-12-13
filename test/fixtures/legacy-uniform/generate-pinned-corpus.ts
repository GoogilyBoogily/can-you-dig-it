import { writeFile, readFile, mkdir } from 'node:fs/promises';
import { resolve, relative, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import sourceProvenance from './baseline-source-provenance.json';
import type { legacyRank } from '../../../src/legacy-uniform';
type Options = Parameters<typeof legacyRank>[1];
if (Bun.argv.length !== 4) throw new Error('Usage: bun test/fixtures/legacy-uniform/generate-pinned-corpus.ts <clean-baseline-directory> <fresh-output-directory>');
const baselineRoot = resolve(Bun.argv[2]);
const outputRoot = resolve(Bun.argv[3]);
const sourceWithinTests = relative(resolve('test'), baselineRoot);
if (!sourceWithinTests.startsWith('..')) throw new Error('Export the historical source outside test/, for example under .slice/');
for (const [name, expectedHash] of Object.entries(sourceProvenance.files)) {
  const actualHash = createHash('sha256').update(await readFile(join(baselineRoot, name))).digest('hex');
  if (actualHash !== expectedHash) throw new Error(`Historical source mismatch: ${name}; use a clean archive of ${sourceProvenance.epoch}`);
}
await mkdir(outputRoot, { recursive: true });
const { fitSpace } = await import(pathToFileURL(join(baselineRoot, 'src/solver.ts')).href) as { fitSpace: typeof legacyRank };
const { DEFAULTS } = await import(pathToFileURL(join(baselineRoot, 'src/model.ts')).href) as { DEFAULTS: Options };
const tuple=(layout:ReturnType<typeof fitSpace>[number])=>({style:layout.style,tiers:layout.options.tiers,lanesWide:layout.options.lanesWide,length:layout.derived.L});
const shape=(list:ReturnType<typeof fitSpace>)=>list.map(layout=>({arrangement:tuple(layout),cans:layout.cans,footprint:layout.footprint,warnings:layout.warnings,derived:layout.derived}));
const cases:{name:string;space:{w:number;d:number;h:number;front:number};base:Options;cascade:boolean}[]=[];
for(const base of ['flat','feet','gridfinity']as const)for(const pattern of ['hex','circle','kumiko','slat','breeze']as const)for(const fit of [-.2,0,.3])for(const cascade of [false,true]) {
 cases.push({name:`${base}/${pattern}/${fit}/${cascade}`,space:{w:450,d:520,h:400,front:0},base:{...DEFAULTS,base,pattern,fit},cascade});
}
let randomState=317;
const random=()=>{randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;return randomState/4294967296;};
for(let index=0;index<2400;index++){
 const bed:[number,number,number]=index%7===0?[180,300,256]:index%11===0?[300,180,256]:[256,256,256];
 const base:Options={...DEFAULTS,bed,canD:Math.round((40+random()*65)*10)/10,canL:Math.round((70+random()*180)*10)/10,
  fit:[-.2,0,.3][index%3],slope:[0,3,5,10][index%4],rearLoad:index%13===0,stackable:index%17===0,cover:index%5!==0,
  left:['none','tongue','socket'][index%3]as Options['left'],right:['none','socket','tongue'][index%3]as Options['right'],
  base:['flat','feet','gridfinity'][index%3]as Options['base'],design:index%2?'standard':'minimal',
  bedKeepOut:index%19===0?[[0,0,18,28]]:index%23===0?[[0,0,100,100]]:[]};
 cases.push({name:`seed317/${index}`,space:{w:Math.round(150+random()*700),d:Math.round(150+random()*850),h:Math.round(150+random()*650),front:Math.round(random()*30)},base,cascade:index%2===0});
}

for(const bedKeepOut of [[],[[0,0,100,100]]]as Options['bedKeepOut'][])cases.push({name:`ambiguity/${bedKeepOut!.length}`,space:{w:160,d:305,h:200,front:0},base:{...DEFAULTS,bedKeepOut},cascade:true});
for(const base of ['flat','feet','gridfinity']as const)for(const slope of [0,10])for(const canD of [20,43,66])for(const canL of [40,122.5,400])for(const bedSize of [50,256,1000])cases.push({name:`extreme/${base}/${slope}/${canD}/${canL}/${bedSize}`,space:{w:2000,d:2000,h:2000,front:0},base:{...DEFAULTS,base,slope,canD,canL,bed:[bedSize,bedSize,bedSize]},cascade:true});
for(let index=0;index<120;index++)cases.push({name:`additional-fields/${index}`,space:{w:450,d:520,h:400,front:index%2?0:30},base:{...DEFAULTS,bed:[256,256,[50,180,1000][index%3]],lipGap:[3,5,10][index%3],wall:[6,7,8][index%3],magnets:index%2===0,hexR:[6,13,20][index%3],hexAuto:index%2===0,solid:index%4===0,pattern:['hex','circle','kumiko','slat','breeze'][index%5]as Options['pattern'],across:['left','centre','right'][index%3]as Options['across'],along:['front','centre','back'][Math.floor(index/3)%3]as Options['along'],base:['flat','feet','gridfinity'][index%3]as Options['base']},cascade:index%2===0});
const corpus={baseline:'053d00122ce247254bd734e9d979b3660a7e6592',source:'git archive of pinned commit; no working-tree imports',defaults:DEFAULTS,cases:cases.map(value=>({...value,expected:shape(fitSpace(value.space,structuredClone(value.base),{cascade:value.cascade}))}))};
const bytes=JSON.stringify(corpus);await writeFile(join(outputRoot, 'legacy-corpus.json'),bytes,{flag:'wx'});
const sha256=createHash('sha256').update(bytes).digest('hex');
await writeFile(join(outputRoot, 'legacy-corpus-provenance.json'),JSON.stringify({baseline:corpus.baseline,source:corpus.source,cases:cases.length,sha256,bytes:bytes.length,layouts:corpus.cases.reduce((total,value)=>total+value.expected.length,0),noFit:corpus.cases.filter(value=>!value.expected.length).length},null,2),{flag:'wx'});console.log(JSON.stringify({cases:cases.length,sha256,bytes:bytes.length}));
