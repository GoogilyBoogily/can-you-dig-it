import {afterAll,beforeAll,expect,test} from 'bun:test';
import {chromium,type Browser,type Page} from 'playwright';
import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate';
import {serveDist} from '../dev';
import {uniformFixtureUrl} from './uniform-fixtures';
let browser:Browser,server:ReturnType<typeof serveDist>,address:string;
beforeAll(async()=>{if(await Bun.spawn(['bun','run','build.ts'],{stdout:'ignore',stderr:'inherit'}).exited)throw new Error('Mark UI build failed');server=serveDist(0);address=`http://localhost:${server.port}/index.html`;browser=await chromium.launch();});
afterAll(async()=>{await browser?.close();server?.stop(true);});
async function download(page:Page,button:string){const event=page.waitForEvent('download');await page.click(button);const stream=await(await event).createReadStream();if(!stream)throw new Error('Missing download stream');const chunks:Buffer[]=[];for await(const chunk of stream)chunks.push(Buffer.from(chunk));return new Uint8Array(Buffer.concat(chunks));}
for(const mode of ['uniform','mixed','rows'] as const)test(`${mode} base marks agree across parts table, STL legend and imported 3MF`,async()=>{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 try{
  const shared={w:'600',d:'520',h:'400',front:'0',base:'flat',shareWalls:'off'};
  const url=mode==='uniform'?uniformFixtureUrl(`${address}#w=600&d=520&h=400&base=flat`,{style:'flat',tiers:2,lanesWide:2,length:300}):mode==='mixed'?`${address}#${new URLSearchParams({...shared,v:'4',mode,stacks:JSON.stringify([122.5,122.5,170].map(canHeight=>({canDiameter:66,canHeight,depth:300,tiers:2,cascade:false})))})}`:`${address}#${new URLSearchParams({...shared,v:'5',mode,topCover:'on',rows:JSON.stringify([{lanes:[{canDiameter:66,canHeight:122.5,depth:300,slope:0,lipGap:5}],repeat:2,rowHeight:'auto',rowSpan:'auto',alignment:'centre',rearLoad:false}])})}`;
  await page.goto(url);await page.waitForSelector('#dl3mf:not([disabled])',{timeout:90000});
  await page.locator('#quantityDetails > summary').click();expect(await page.locator('#quantityDetails').textContent()).toContain('Base mark');
  const bytes=await download(page,'#dl3mf'),archive=unzipSync(bytes),document=JSON.parse(strFromU8(archive['Metadata/can-you-dig-it.audit.json']));
  const marks=document.deckMarks;expect(marks.length).toBeGreaterThan(0);expect(marks.every((mark:any)=>mark.site!==null)).toBe(true);
  for(const mark of marks)expect(await page.locator('#quantityDetails').textContent()).toContain(mark.code+' · '+mark.uses.join('; '));
  const stls=unzipSync(await download(page,'#dlstl'));for(const mark of marks)expect(strFromU8(stls['base-marks.txt'])).toContain(mark.sourceId+'.stl: '+mark.code);
  if(!await page.locator('#viewer-inspect').evaluate(element=>(element as HTMLDetailsElement).open))await page.locator('#viewer-inspect > summary').click();
  const hash=await page.evaluate(()=>location.hash);await page.click('#inspectFileOpen');
  await page.setInputFiles('#inspectionFile',{name:'marked.3mf',mimeType:'model/3mf',buffer:Buffer.from(bytes)});
  await page.waitForFunction(()=>document.getElementById('inspectionFileStatus')!.textContent!.includes('Recorded assembly available.'));
  for(const mark of marks)expect(await page.locator('#inspectionFileMarks').textContent()).toContain(`Recorded base mark ${mark.code}: ${mark.sourceId}`);
  expect(await page.evaluate(()=>location.hash)).toBe(hash);
  document.deckMarks[0].sourceId='missing-deck';archive['Metadata/can-you-dig-it.audit.json']=strToU8(JSON.stringify(document));
  await page.setInputFiles('#inspectionFile',{name:'invalid-marks.3mf',mimeType:'model/3mf',buffer:Buffer.from(zipSync(archive))});
  await page.waitForFunction(()=>document.getElementById('inspectionFileStatus')!.textContent!.includes('Unknown, duplicate or invalid base mark'));
  expect(await page.locator('#inspectionFileName').textContent()).toBe('marked.3mf');expect(errors).toEqual([]);
 }finally{await page.close();}
},120000);
