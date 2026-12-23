const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
(async()=>{
 const root=path.resolve(__dirname,'..'),base=process.env.KROT_URL||'http://127.0.0.1:8796/';
 const {defaultProject}=await import('../src/defaults.js');
 const j=process.env.KROT_PROJECT?JSON.parse(fs.readFileSync(process.env.KROT_PROJECT)):structuredClone(defaultProject);
 j.playfield.mode='free';
 if(!j.playfield.objects.length)j.playfield.objects=[{id:'one',name:'Egg',x:38,y:56,size:15,questionId:j.questions[0].id,reward:null,after:'keep'},{id:'two',name:'Egg 2',x:65,y:72,size:13,questionId:j.questions[1].id,reward:null,after:'keep'}];
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',headless:true,args:['--no-sandbox']});
 const ctx=await b.newContext({viewport:{width:1440,height:940},acceptDownloads:true});
 const errors=[];
 await ctx.route('https://raw.githubusercontent.com/galmizmaria-beep/krot/**',async r=>{let file=path.resolve(root,'assets',r.request().url().split('/').pop());if(fs.existsSync(file))await r.fulfill({path:file});else await r.abort()});
 for(const u of ['https://cdn.jsdelivr.net/**','https://fonts.googleapis.com/**','https://fonts.gstatic.com/**'])await ctx.route(u,r=>r.abort());
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());p.setDefaultTimeout(10000);await p.goto(base);
 async function imp(mode){let data={...j,playfield:{...j.playfield,mode}};await p.locator('[data-action=project]').click();await p.locator('#importJ').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.locator('#overlay .dialog').waitFor({state:'hidden'});await p.locator('[data-tab=game]').click()}
 const screen=s=>p.locator('[data-screen="'+s+'"]').click();
 const handles=()=>p.locator('#stage .selection-box,#stage .resize-handle,#stage .hole-resize,#stage .hole-delete,#stage .free-object-caption,#stage .hidden-point-label').count();
 await imp('free');const id=j.playfield.objects[0].id;await p.locator('[data-feature-action=select-object][data-feature-scope="'+id+'"]').click();
 let selected=p.locator('[data-free-object="'+id+'"]');assert.equal(await selected.locator('[data-free-resize]').count(),1);const position=await selected.getAttribute('style');
 for(const s of ['question','correct','wrong','hud','title','win','lose','timeout']){
  await screen(s);assert.equal(await p.locator('[data-free-object]').count(),0,s+' editor object');assert.equal(await handles(),0,s+' authoring handles');
  let scenery=p.locator('.free-preview-object');
  if(['question','correct','wrong','hud'].includes(s)){assert.equal(await scenery.count(),j.playfield.objects.length);assert.equal(await scenery.first().evaluate(e=>getComputedStyle(e).pointerEvents),'none');if(s!=='hud'){let z=await p.locator('.question-modal').evaluate(e=>Number(getComputedStyle(e).zIndex));assert(Number(await scenery.first().evaluate(e=>getComputedStyle(e).zIndex))<z);const rect=await scenery.first().boundingBox();assert(await p.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('.question-modal'),{x:rect.x+rect.width/2,y:rect.y+rect.height/2}));}}
  else assert.equal(await scenery.count(),0);
 }
 await screen('game');assert.equal(await selected.getAttribute('style'),position);assert.equal(await selected.locator('[data-free-resize]').count(),1);assert.match(await selected.getAttribute('class'),/selected/);console.log('PASS all eight previews hide controls, retain same selected item at same coordinates');
 // Automatic preview change while adjusting window size also hides handles.
 await p.locator('[data-tab=screens]').click();await p.locator('[data-window-size="question.width"]').evaluate(el=>{el.value='80';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))});assert.equal(await handles(),0);assert.equal(await p.locator('.free-preview-object').count(),j.playfield.objects.length);await screen('game');assert.equal(await selected.locator('[data-free-resize]').count(),1);console.log('PASS size slider preview hides editor selection');
 await p.locator('[data-action=project]').click();const [d]=await Promise.all([p.waitForEvent('download'),p.locator('#exportJ').click()]);await d.saveAs('/tmp/krot-preview-roundtrip.json');let round=JSON.parse(fs.readFileSync('/tmp/krot-preview-roundtrip.json'));assert.deepEqual(round.playfield,j.playfield);await p.locator('#overlay [data-close]').click();
 for(const mode of ['holes','hidden']){
  await imp(mode);assert(await handles()>0);await screen('question');assert.equal(await handles(),0);assert.equal(await p.locator('.hole.edit').count(),0);assert.equal(await p.locator('.hole-image').count(),mode==='holes'?j.holes.length:0);
  await screen('game');assert(await handles()>0);await p.locator('[data-object=danger]').click();assert.equal(await p.locator('[data-selection=danger]').count(),1);await screen('question');assert.equal(await p.locator('[data-selection=danger]').count(),0);console.log('PASS '+mode+' markers and obstacle edit controls');
 }
 assert.deepEqual(errors,[]);await b.close()
})().catch(e=>{console.error(e.message);process.exit(1)});
