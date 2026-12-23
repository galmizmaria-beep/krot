const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
(async()=>{
 const executablePath=process.env.CHROMIUM_PATH||'/tmp/chromium';
 const root=path.resolve(__dirname,'..'),base=process.env.KROT_URL||'http://127.0.0.1:8796/';
 const {defaultProject}=await import('../src/defaults.js');
 const project=process.env.KROT_PROJECT?JSON.parse(fs.readFileSync(process.env.KROT_PROJECT)):structuredClone(defaultProject);
 const pic='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
 const object=project.playfield.objects[0]||{id:'one',name:'Яйцо',image:pic,size:15,reward:null};
 Object.assign(project.hitItem.reward,{enabled:true,images:project.hitItem.reward.images.length?project.hitItem.reward.images:[pic],effect:'hatch'});
 project.screens.showTitle=false;project.questions=[project.questions[0]];project.game.duration=60;
 project.hitItem.duration=360;project.hitItem.reward.duration=600;
 project.editorLayout.hammer={x:87,y:81,size:14};project.spawnSettings.mode='timeline';project.spawnSettings.visibleFor=20000;
 project.spawnTimeline=[{time:0.1,hole:0,character:'mole'},{time:2,hole:0,character:'mole'}];
 project.holes[0]={x:23,y:40,size:16};
 project.playfield.objects=[{...object,x:20,y:36,questionId:project.questions[0].id,after:'keep'},{...object,id:'second',x:52,y:20,questionId:project.questions[0].id,after:'hide'}];
 const b=await chromium.launch({executablePath,headless:true,args:['--no-sandbox']});
 const ctx=await b.newContext({viewport:{width:1440,height:940},acceptDownloads:true});
 const errors=[];
 function track(p){p.setDefaultTimeout(7500);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());}
 await ctx.route('https://raw.githubusercontent.com/galmizmaria-beep/krot/**',async r=>{let file=path.resolve(root,'assets',r.request().url().split('/').pop());if(fs.existsSync(file))await r.fulfill({path:file,headers:{'access-control-allow-origin':'*'}});else await r.abort()});
 for(const u of ['https://cdn.jsdelivr.net/**','https://fonts.googleapis.com/**','https://fonts.gstatic.com/**'])await ctx.route(u,r=>r.abort());
 async function importGame(p,mode){const j={...project,playfield:{...project.playfield,mode}};await p.locator('[data-action=project]').click();await p.locator('#importJ').setInputFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(j))});await p.locator('#overlay .dialog').waitFor({state:'hidden'});await p.locator('[data-action=test]').click();}
 async function drag(p,target){let hammer=p.locator('[data-hammer-control]');await hammer.waitFor();await target.waitFor();let h=await hammer.boundingBox(),t=await target.boundingBox();await p.mouse.move(h.x+h.width/2,h.y+h.height/2);await p.mouse.down();await p.mouse.move(t.x+t.width/2,t.y+t.height/2,{steps:24});await p.mouse.up();await p.locator('.question-card').waitFor();let a=await p.locator('#stage').boundingBox(),q=await p.locator('.question-card').boundingBox();assert(Math.abs(q.x+q.width/2-(a.x+a.width/2))<3,'question not centered X');assert(Math.abs(q.y+q.height/2-(a.y+a.height/2))<3,'question not centered Y');assert.equal(await p.locator('.at-target').count(),0);assert.equal(await p.locator('[data-hammer-control]').count(),0);}
 async function answer(p,v){await p.locator('[data-answer="'+v+'"]').click();await p.locator('[data-action=check]').click()}
 let p=await ctx.newPage();track(p);await p.goto(base);
 for(const mode of ['holes','hidden','free']){
   await importGame(p,mode);assert.equal(await p.locator('[data-hammer-control]').count(),1);
   if(mode!=='holes')assert.equal(await p.locator('.hole-image').count(),0);
   let target=p.locator('[data-hit]').first();await drag(p,target);
   if(mode==='free'){
     await answer(p,'48');await p.locator('.question-card').waitFor();let a=await p.locator('#stage').boundingBox(),q=await p.locator('.question-card').boundingBox();assert(Math.abs(q.x+q.width/2-a.x-a.width/2)<3);await p.locator('[data-hit]').first().waitFor();assert.equal(await p.locator('.stage-reward').count(),0);await drag(p,p.locator('[data-hit]').first());
   }
   await answer(p,'56');let reward=p.locator('.stage-reward');await reward.waitFor();assert.match(await reward.getAttribute('class'),/hatch/);if(mode==='free'){assert.equal(await reward.evaluate(e=>e.style.left),'20%');assert.equal(await reward.evaluate(e=>e.style.top),'36%');await p.locator('.free-opened').waitFor();assert.equal(await p.locator('[data-hammer-control]').count(),1);await drag(p,p.locator('[data-hit=second]'));await answer(p,'56');await reward.waitFor();}
   await p.locator('.end-screen').waitFor();console.log('PASS actual drag, center task, reward',mode);await p.locator('[data-action=test]').click();
 }
 // Test the same exported runtime offline.
 const [d]=await Promise.all([p.waitForEvent('download',{timeout:30000}),p.locator('[data-action=download]').click()]);const file='/tmp/krot-hammer-export.html';await d.saveAs(file);
 const off=await b.newContext({offline:true,viewport:{width:1440,height:940}});const st=await off.newPage();track(st);await st.goto('file://'+file);await drag(st,st.locator('[data-hit]').first());await answer(st,'56');await st.locator('.stage-reward').waitFor();await st.locator('.free-opened').waitFor();console.log('PASS offline player drag and reward');
 assert.deepEqual(errors,[]);await b.close()
})().catch(e=>{console.error(e);process.exit(1)});
