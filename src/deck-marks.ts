import type { Manifold } from 'manifold-3d';
import type { Geo } from './kernel';
import { K } from './model';
import type { AuditBuild, AuditSource } from './audit';
import { createAuditAssembly } from './audit';
import type { PartSource } from './assembly';

export interface DeckMark {
  sourceId: string;
  code: string;
  uses: string[];
  site: { centre: [number,number]; rotation: number; depth: number } | null;
  reason?: string;
}
interface Printable { name: string; mesh: Manifold }
const depth = 0.6, strokeWidth = 1, digitWidth = 3, digitHeight = 5, pitch = 4.2;
const digitSegments = ['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
const segments: Record<string,[number,number,number,number]> = {
  a:[0.5,4.5,2.5,4.5], b:[2.5,2.5,2.5,4.5], c:[2.5,0.5,2.5,2.5],
  d:[0.5,0.5,2.5,0.5], e:[0.5,0.5,0.5,2.5], f:[0.5,2.5,0.5,4.5], g:[0.5,2.5,2.5,2.5],
};

/** V-grooves open on the bed face; the 0.6 / 0.5 roof slope exceeds 45 degrees.
 * Reflect X so the code reads upright in Inspect bottom, viewed from outside. */
function codeTool(geometry: Geo, code: string) {
  const pieces: Manifold[] = [];
  let cursor = 0;
  for (const character of code) {
    if (character === '.') {
      pieces.push(geometry.hull([[cursor,0,-0.01],[cursor+1,0,-0.01],[cursor+1,1,-0.01],[cursor,1,-0.01],[cursor+0.5,0.5,depth]]));
      cursor += 2.2;
      continue;
    }
    for (const name of digitSegments[Number(character)]) {
      const [firstX,firstY,lastX,lastY] = segments[name];
      const length = Math.hypot(lastX-firstX,lastY-firstY);
      const angle = Math.atan2(lastY-firstY,lastX-firstX) * 180 / Math.PI;
      const profile = geometry.poly([[-strokeWidth/2,-0.01],[strokeWidth/2,-0.01],[0,depth]]);
      pieces.push(geometry.prismX(profile,length,0).rotate([0,0,angle]).translate([cursor+firstX,firstY,0]));
    }
    cursor += pitch;
  }
  const width = cursor - (pitch - digitWidth);
  return { solid: geometry.union(pieces).translate([-width/2,-digitHeight/2,0]).mirror([1,0,0]), width, height: digitHeight };
}

function sourceLeaf(source: AuditSource['definition']): PartSource | null {
  if (source.kind === 'row-part' || source.kind === 'stack') return sourceLeaf(source.source);
  return source.kind === 'grid' || source.kind === 'lane' && source.plate?.startsWith('deck') ? source : null;
}
function parentSource(source: AuditSource['definition']): unknown {
  if (source.kind === 'row-part' || source.kind === 'stack') return {...source,source:parentSource(source.source)};
  const leaf = source as PartSource;
  return {...leaf,half:undefined,section:undefined};
}
function insideWidth(build: AuditBuild, source: AuditSource['definition']): number {
  if (build.mode === 'uniform') return build.derived.IW;
  if (build.mode === 'rows') {
    if (source.kind !== 'row-part') throw new Error('Deck mark needs a row part source');
    return insideWidth({mode:'mixed',layout:build.layout.rows[source.rowIndex].layout},source.source);
  }
  if (source.kind !== 'stack') throw new Error('Deck mark needs a stack source');
  return build.layout.stacks[source.stackIndex].derived.IW;
}
function partUses(build: AuditBuild, source: AuditSource, heights: number[]): string[] {
  if (build.mode === 'rows') {
    const definition=source.definition;
    if (definition.kind!=='row-part'||definition.source.kind!=='stack') throw new Error('Deck usage needs a row stack source');
    const levels=heights.map(height=>{
      const row=build.layout.rows.find(row=>Math.abs(row.origin[2]-height)<1e-6);
      if(!row)throw new Error(`Deck ${source.id}: no physical level at ${height}`);
      return row.index+1;
    });
    return [`Lane ${definition.source.stackIndex+1} · levels ${levels.join(', ')}`];
  }
  const stackIndex=source.definition.kind==='stack'?source.definition.stackIndex:0;
  const {options,derived}=build.mode==='uniform'?build:build.layout.stacks[stackIndex];
  const tiers=heights.map(height=>{
    const index=Array.from({length:options.tiers},(_,tier)=>options.cascade?(tier===0?0:derived.Hb+(tier-1)*derived.H):tier*derived.H).findIndex(value=>Math.abs(value-height)<1e-6);
    if(index<0)throw new Error(`Deck ${source.id}: no tier at ${height}`);
    return index+1;
  });
  return [`${build.mode==='mixed'?`Stack ${stackIndex+1} · `:''}tiers ${tiers.join(', ')}`];
}
function sameMesh(left: ReturnType<Manifold["getMesh"]>, right: ReturnType<Manifold["getMesh"]>) {
  return left.numProp===right.numProp && left.vertProperties.length===right.vertProperties.length
    && left.triVerts.length===right.triVerts.length
    && left.vertProperties.every((value,index)=>value===right.vertProperties[index])
    && left.triVerts.every((value,index)=>value===right.triVerts[index]);
}

/** A Boolean against the coincident bed face can retain a zero-thickness sheet.
 * Classify only that named boundary in native coordinates; any interior void fails. */
function isBedPlaneContact(remainder: Manifold, bed: number): boolean {
  let points=0, onPlane=true;
  remainder.warpBatch(coordinates=>{
    for(let offset=2;offset<coordinates.length;offset+=3) {
      points++;
      if(!Number.isFinite(coordinates[offset]) || Math.abs(coordinates[offset]-bed)>1e-9) onPlane=false;
    }
  }).boundingBox();
  return points>0 && onPlane;
}
function engrave(geometry: Geo, mesh: Manifold, code: string, width: number) {
  const tool=codeTool(geometry,code),bounds=mesh.boundingBox(),bed=bounds.min[2];
  const surface=mesh.slice(bed+0.001).intersect(mesh.slice(bed+depth+K.ligMin));
  for (const rotation of [0,90]) {
    const sizeX=(rotation ? tool.height : tool.width)+2*K.ligMin,sizeY=(rotation ? tool.width : tool.height)+2*K.ligMin;
    const minimumX=bounds.min[0]+sizeX/2,maximumX=bounds.max[0]-sizeX/2;
    const minimumY=Math.max(bounds.min[1],-width/2+1)+sizeY/2;
    const maximumY=Math.min(bounds.max[1],width/2-1)-sizeY/2;
    for (let centreX=maximumX;centreX>=minimumX;centreX-=2) for(let centreY=maximumY;centreY>=minimumY;centreY-=2) {
      const footprint=geometry.rect(centreX-sizeX/2,centreY-sizeY/2,centreX+sizeX/2,centreY+sizeY/2);
      const outsideFootprint=footprint.subtract(surface);
      const footprintFits=outsideFootprint.isEmpty();
      outsideFootprint.delete();footprint.delete();
      if (!footprintFits) continue;
      // Protect the full volume down to the bed and on every side of the grooves.
      const stock=geometry.box(sizeX,sizeY,depth+K.ligMin,centreX,centreY,bed+(depth+K.ligMin)/2);
      const missingStock=geometry.diff(stock,[mesh]);
      const stockFits=missingStock.isEmpty() || isBedPlaneContact(missingStock,bed);
      missingStock.delete();stock.delete();
      if (!stockFits) continue;
      const cuttingTool=tool.solid.rotate([0,0,rotation]).translate([centreX,centreY,bed]);
      const expectedRemoval=cuttingTool.trimByPlane([0,0,1],bed);
      const outsideStock=geometry.diff(expectedRemoval,[mesh]);
      if (!outsideStock.isEmpty() && !isBedPlaneContact(outsideStock,bed)) throw new Error(`Deck mark ${code}: groove leaves verified stock`);
      const marked=geometry.diff(mesh,[cuttingTool]);
      if (marked.status()!=='NoError'||marked.decompose().length!==1) throw new Error(`Deck mark ${code}: invalid or disconnected engraving`);
      if (JSON.stringify(marked.boundingBox())!==JSON.stringify(bounds)) throw new Error(`Deck mark ${code}: engraving changed print bounds`);
      if (Math.abs(mesh.volume()-marked.volume()-expectedRemoval.volume())>1e-6) throw new Error(`Deck mark ${code}: removed volume disagrees with its tool`);
      return {mesh:marked,site:{centre:[centreX,centreY] as [number,number],rotation,depth}};
    }
  }
  return null;
}

/** Assign job-local pairing codes before cutting. Sections share a parent number;
 * byte-identical exported section sets share it across stacks and repeated tiers.
 * Existing source IDs, quantities, poses and packing envelopes remain unchanged. */
export function markDeckParts<T extends Printable>(geometry: Geo, build: AuditBuild, parts: T[]): {parts:T[];legend:DeckMark[]} {
  const assembly=createAuditAssembly(build,{shelf:null,measuredCans:[],generator:{name:'can-you-dig-it',sourceDigest:null}});
  const catalogue=new Map(parts.map(part=>[part.name,part]));
  const parents=new Map<string,AuditSource[]>();
  const sourceMeshes=new Map<string,ReturnType<Manifold["getMesh"]>>();
  for(const source of assembly.sources) if(sourceLeaf(source.definition)) {
    const part=catalogue.get(source.id);if(!part)throw new Error(`Deck mark source ${source.id} has no printable mesh`);
    sourceMeshes.set(source.id,part.mesh.getMesh());
    const identity=JSON.stringify(parentSource(source.definition));
    const group=parents.get(identity)??[];group.push(source);parents.set(identity,group);
  }
  const classes:AuditSource[][]=[],legend:DeckMark[]=[],markedParts=new Map<string,Manifold>();
  for(const group of parents.values()) {
    group.sort((first,second)=>{const indexOf=(source:AuditSource)=>{const leaf=sourceLeaf(source.definition)!;return leaf.section??(leaf.half==='rear'?1:0);};return indexOf(first)-indexOf(second);});
    let classIndex=classes.findIndex(previous=>previous.length===group.length&&previous.every((source,index)=>sameMesh(sourceMeshes.get(source.id)!,sourceMeshes.get(group[index].id)!)));
    if(classIndex<0){classIndex=classes.length;classes.push(group);}
    for(const [section,source] of group.entries()) {
      const part=catalogue.get(source.id);if(!part)throw new Error(`Deck mark source ${source.id} has no printable mesh`);
      const code=`${classIndex+1}.${section+1}`;
      const result=engrave(geometry,part.mesh,code,insideWidth(build,source.definition));
      const heights=[...new Set(assembly.occurrences.filter(occurrence=>occurrence.sourceId===source.id).map(occurrence=>occurrence.pose.translate[2]))].sort((first,second)=>first-second);
      const uses=partUses(build,source,heights);
      if(!result)console.error(`Deck mark ${source.id} (${code}): no protected underside stock for a readable mark`);
      legend.push({sourceId:source.id,code,uses,site:result?.site??null,...(!result?{reason:'No protected underside stock'}:{})});
      if(result)markedParts.set(source.id,result.mesh);
    }
  }
  return {parts:parts.map(part=>markedParts.has(part.name)?{...part,mesh:markedParts.get(part.name)!}:part),legend};
}
