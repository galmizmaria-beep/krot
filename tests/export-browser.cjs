const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const os=require('node:os');const {spawn}=require('node:child_process');const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'krot-export-test-'));
const input=process.env.KROT_PROJECT;
async function fixtureProject(){if(input&&fs.existsSync(input))return JSON.parse(fs.readFileSync(input));const {defaultProject}=await import(pathToFileURL(path.join(root,'src/defaults.js')));const p=JSON.parse(JSON.stringify(defaultProject)),image=f=>'data:'+mime(f)+';base64,'+fs.readFileSync(path.join(root,'assets',f)).toString('base64');p.meta.title='Проверка экспорта';p.background.custom=image('bg-adventure-single-v3.jpg');p.characters[0].image=image('mole-premium-v3.png');p.characters[1].image=image('hero-mage-v3.png');p.hitItem.image=image('hammer-premium-v3.png');return p}
const bin=process.env.CHROMIUM_PATH||'/tmp/krot-export-browser/chrome-headless-shell-linux64/chrome-headless-shell';
const mime=p=>p.endsWith('.png')?'image/png':p.endsWith('.jpg')?'image/jpeg':'application/octet-stream';
(async()=>{const server=spawn('python',['-m','http.server','8791','-d',root],{stdio:'ignore'});try{
 const browser=await chromium.launch({executablePath:bin,args:['--no-sandbox']});
 try{
 const ctx=await browser.newContext({acceptDownloads:true,viewport:{width:1440,height:900}});
 await ctx.route('https://raw.githubusercontent.com/galmizmaria-beep/krot/**',r=>{const f=path.join(root,'assets',new URL(r.request().url()).pathname.split('/').pop());return fs.existsSync(f)?r.fulfill({path:f,contentType:mime(f),headers:{'access-control-allow-origin':'*'}}):r.abort()});
 await ctx.route('https://galmizmaria-beep.github.io/krot/**',r=>r.fulfill({path:path.join(root,'index.html'),contentType:'text/html'}));
 await ctx.route('https://cdn.jsdelivr.net/**',r=>r.abort());await ctx.route('https://fonts.googleapis.com/**',r=>r.abort());await ctx.route('https://fonts.gstatic.com/**',r=>r.abort());
 const ed=await ctx.newPage(),errs=[];ed.on('pageerror',e=>errs.push(e.message));await new Promise(r=>setTimeout(r,500));await ed.goto('http://127.0.0.1:8791/');
 await ed.locator('[data-action="download"]').waitFor();let once=ed.waitForEvent('download');await ed.locator('[data-action="download"]').click();const stock=path.join(out,'stock.html');await (await once).saveAs(stock);
 const offline=await browser.newContext({viewport:{width:1440,height:900},offline:true});const stockPage=await offline.newPage();stockPage.on('pageerror',e=>errs.push(e.message));await stockPage.goto('file://'+stock);await stockPage.locator('#stage [data-action="play"]').waitFor();assert.equal(await stockPage.locator('.sidebar').count(),0);assert.ok(await stockPage.locator('.title-mascot img').evaluate(i=>i.complete&&i.naturalWidth>0));assert.ok(await stockPage.locator('#stage').evaluate(x=>x.style.backgroundImage.includes('data:image/')));await stockPage.locator('#stage [data-action="play"]').click();await stockPage.locator('.hole-image').first().waitFor();await stockPage.waitForFunction(()=>[...document.querySelectorAll('.hole-image')].every(i=>i.complete&&i.naturalWidth>0));assert.equal(await stockPage.locator('.hole-image').count(),6);
 // Real imported assets preserved byte for byte, plus custom GIF and question/finals.
 const p=await fixtureProject();
 const gif='data:image/gif;base64,R0lGODlhAgACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQADwAAACwAAAAAAgACAAAIBgABCAQQEAAh+QQBDwABACwAAAAAAgACAIEAAP8AAAAAAAAAAAAIBgABCAQQEAA7',png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf5sAAAAASUVORK5CYII=';
 p.screens.showTitle=true;p.screens.winImage=p.characters[0].image;p.screens.loseImage=p.characters[1].image;p.questions.forEach(q=>q.image=png);p.characters[2].image=gif;p.hitItem.image=p.hitItem.image||gif;
 const fixture=path.join(out,'project.json');fs.writeFileSync(fixture,JSON.stringify(p));
 await ed.locator('[data-action="project"]').click();await ed.locator('#importJ').setInputFiles(fixture);await ed.waitForTimeout(600);
 const before=await ed.evaluate(()=>JSON.parse(localStorage.getItem('whackProject')));
 assert.equal(before.meta.title,p.meta.title);
 once=ed.waitForEvent('download');await ed.locator('[data-action="download"]').click();const custom=path.join(out,'custom.html');await(await once).saveAs(custom);
 const customPage=await offline.newPage();customPage.on('pageerror',e=>errs.push(e.message));await customPage.goto('file://'+custom);await customPage.locator('#stage [data-action="play"]').waitFor();const inline=await customPage.evaluate(()=>window.KROT_EMBEDDED_PROJECT);assert.deepEqual(inline.characters.map(c=>c.image),p.characters.map(c=>c.image));assert.equal(inline.background.custom,p.background.custom);assert.deepEqual(inline.questions.map(q=>q.image),p.questions.map(q=>q.image));assert.equal(inline.screens.winImage,p.screens.winImage);
 await ed.locator('[data-action="lighten"]').click();await ed.locator('.toast').filter({hasText:'Медиа сохранены'}).waitFor();assert.deepEqual(await ed.evaluate(()=>JSON.parse(localStorage.getItem('whackProject'))),before);
 once=ed.waitForEvent('download');await ed.locator('[data-action="download"]').click();const compact=path.join(out,'compact.html');await(await once).saveAs(compact);
 assert.ok(fs.statSync(compact).size<fs.statSync(custom).size);
 const compactPage=await offline.newPage();compactPage.on('pageerror',e=>errs.push(e.message));await compactPage.goto('file://'+compact);await compactPage.locator('#stage [data-action="play"]').waitFor();assert.deepEqual(await compactPage.evaluate(()=>window.KROT_EMBEDDED_PROJECT),inline);
 // Old plain #p hash remains readable; compressed #z produced via the actual preview button.
 const old=await ctx.newPage();old.on('pageerror',e=>errs.push(e.message));await old.goto('http://127.0.0.1:8791/?mode=game#p='+Buffer.from(JSON.stringify(p)).toString('base64'));await old.locator('#stage [data-action="play"]').waitFor();assert.equal(await old.locator('.hero-card h2').innerText(),p.meta.title);
 await ed.locator('[data-action="genially"]').click();const popupPromise=ed.waitForEvent('popup');await ed.locator('#previewCode').click();const popup=await popupPromise;popup.on('pageerror',e=>errs.push(e.message));await popup.locator('#stage [data-action="play"]').waitFor();assert.ok(popup.url().includes('#z='));assert.equal(await popup.locator('.hero-card h2').innerText(),p.meta.title);
 // file:// editor export with referenced stock mocked exactly to local repo versions.
 const fileEd=await ctx.newPage();fileEd.on('pageerror',e=>errs.push(e.message));await fileEd.goto('file://'+path.join(root,'index.html'));await fileEd.locator('[data-action="download"]').waitFor();once=fileEd.waitForEvent('download');await fileEd.locator('[data-action="download"]').click();await(await once).saveAs(path.join(out,'from-file.html'));
 assert.deepEqual(errs,[]);console.log('PASS default stock offline, custom PNG/WebP/GIF bytes, no teacher DOM, compact export smaller/non-destructive, legacy #p, compact Genially #z, file:// editor download. Artifacts:',out);
 await offline.close();await ctx.close();
 }finally{await browser.close()}
 }finally{server.kill()}})().catch(e=>{console.error(e);process.exit(1)});
