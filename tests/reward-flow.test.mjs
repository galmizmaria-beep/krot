import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {defaultProject} from '../src/defaults.js';

const build=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const script=html=>html.match(/<script type="module" id="krot-runtime">([\s\S]*?)<\/script>/)[1];

async function runtime({html=build,storage={},hash='',player=false}={}){
  const timers=new Map(),nodes={},events={};
  for(const name of ['app','top','panel','preview','overlay','continueSaved','deleteSaved'])nodes['#'+name]={};
  const document={
    body:{classList:{add(){}},dataset:{},append(){}},
    createElement:()=>({remove(){}}),querySelectorAll:()=>[],querySelector:s=>nodes[s]||null,
    addEventListener:(name,fn)=>{events[name]=fn},
    getElementById:id=>id==='krot-runtime'?{textContent:script(html)}:id==='krot-styles'?{textContent:'/* test */'}:null
  };
  const timer=(fn,ms)=>{timers.set(fn,ms);return fn};
  const clear=fn=>timers.delete(fn);
  const scope={...storage,crypto:webcrypto,document,window:{},location:{hash,search:player?'?mode=game':'',reload(){}},
    URLSearchParams,atob,btoa,Blob,TextEncoder,Response,CompressionStream,DecompressionStream,
    setTimeout:timer,clearTimeout:clear,setInterval:timer,clearInterval:clear};
  const api=await vm.runInNewContext(`(async()=>{${script(html)}
    return {project,ui,hit,checkAnswer,stageHTML,startPlaying,spawn,save,flushAutosave,deleteAutosave,
      featureUpload,generateHTML,encodeCompactPayload,studentSnapshot};
  })()`,scope);
  function fire(ms){
    const task=[...timers.keys()].find(fn=>timers.get(fn)===ms);
    assert.ok(task,'missing timer '+ms);
    timers.delete(task);return task();
  }
  return {...api,fire,events,nodes};
}

function quotaFixture(){
  let local=JSON.stringify(defaultProject),large;
  const localStorage={
    getItem:()=>local,
    setItem(key,value){if(value.length>5*1024*1024)throw Error('QuotaExceededError');local=value},
    removeItem(){local=null}
  };
  const indexedDB={open(){
    const open={result:{close(){},transaction(){
      const tx={objectStore:()=>({
        get:()=>({result:large}),put:value=>{large=value;return {}},delete:()=>{large=undefined;return {}}
      })};
      queueMicrotask(()=>tx.oncomplete());
      return tx;
    }}};
    queueMicrotask(()=>open.onsuccess());return open;
  }};
  return {localStorage,indexedDB};
}

test('Autosave survives localStorage quota, reload, another edit and deletion',async()=>{
  const storage=quotaFixture(),ed=await runtime({storage});
  const image='data:image/gif;base64,'+'A'.repeat(6*1024*1024);
  ed.project.hitItem.reward={enabled:true,images:[image]};
  ed.save();await ed.flushAutosave();
  assert.equal(ed.ui.save,'Сохранено');
  assert.equal(storage.localStorage.getItem('whackProject'),null);
  const restored=await runtime({storage});
  assert.equal(restored.project.hitItem.reward.images[0],image);
  restored.project.meta.title='Обновлено';restored.save();await restored.flushAutosave();
  assert.equal((await runtime({storage})).project.meta.title,'Обновлено');
  await restored.deleteAutosave();
  assert.equal((await runtime({storage})).project.hitItem.reward.images.length,0);
});

test('Failed fallback preserves the previous save and reports failure',async()=>{
  const storage=quotaFixture();
  storage.indexedDB.open=()=>{throw Error('blocked')};
  const ed=await runtime({storage});
  ed.project.hitItem.reward.images=['A'.repeat(6*1024*1024)];
  ed.save();await ed.flushAutosave();
  assert.equal(ed.ui.save,'Ошибка сохранения');
  assert.equal(storage.localStorage.getItem('whackProject'),JSON.stringify(defaultProject));
});

for(const mode of ['holes','hidden'])test(mode+' uses the hit position including hero offsets',async()=>{
  const game=await runtime(),{project,ui}=game;
  project.playfield.mode=mode;project.questions=[project.questions[0]];
  project.spawnSettings.mode='timeline';project.spawnTimeline=[];
  project.objectOffsets.hero={x:3,y:-5};
  Object.assign(project.hitItem.reward,{enabled:true,images:['reward.png']});
  game.startPlaying();assert.match(game.stageHTML(),/data-hammer-control/);game.spawn(0,'mole');game.hit(ui.active[0].id);game.fire(project.hitItem.duration);
  assert.match(game.stageHTML(),/class="question-modal"/);assert.doesNotMatch(game.stageHTML(),/at-target|--target-x/);
  ui.selected=['56'];game.checkAnswer();
  assert.equal(ui.gameState,'REWARD');
  assert.match(game.stageHTML(),/stage-reward reward-rise.*left:23%;top:27%;.*reward.png/);
  game.fire(1500);assert.equal(ui.gameState,'WIN');
});

test('Free target retries, swaps once and stays open in editor, HTML and compressed iframe',async()=>{
  const ed=await runtime(),p=ed.project;
  p.screens.showTitle=false;p.background.custom=p.hitItem.image='data:image/png;base64,abc';
  p.playfield.mode='free';
  p.playfield.objects=[{id:'one',x:89,y:12,size:13,after:'keep',questionId:'q1',image:'data:image/png;base64,egg',
    reward:{...p.hitItem.reward,enabled:true,images:['data:image/png;base64,bird'],effect:'hatch'}},
    {id:'two',x:40,y:40,size:12,after:'hide',questionId:'q1'}];
  const html=await ed.generateHTML();
  const hash='#z='+await ed.encodeCompactPayload(ed.studentSnapshot(p));
  ed.startPlaying();
  for(const game of [ed,await runtime({html}),await runtime({hash,player:true})]){
    const {ui}=game;
    assert.match(game.stageHTML(),/data-hammer-control/);game.hit('one');game.fire(360);assert.match(game.stageHTML(),/class="question-modal"/);assert.doesNotMatch(game.stageHTML(),/at-target|--target-x/);
    ui.selected=['48'];game.checkAnswer();assert.equal(ui.reward,null);game.fire(900);
    assert.match(game.stageHTML(),/data-hit="one"/);
    game.hit('one');game.fire(360);ui.selected=['56'];game.checkAnswer();
    assert.match(game.stageHTML(),/stage-reward reward-hatch.*left:89%;top:12%;width:13%;.*base64,bird/);
    game.fire(1500);assert.match(game.stageHTML(),/free-opened.*base64,bird/);
    assert.doesNotMatch(game.stageHTML(),/data-hit="one"/);
    game.hit('one');assert.equal(ui.score,20);assert.equal(ui.gameState,'PLAYING');
    assert.match(game.stageHTML(),/Найдено: 1 из 2/);
  }
});

test('Pasting an image enables global rewards and a file upload can override one target',async()=>{
  class FileReader{readAsDataURL(file){this.result=file.data;this.onload()}}
  class Image{set src(value){this.onload()}}
  const ed=await runtime({storage:{Image,FileReader}});
  const file={type:'image/gif',data:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='};
  const input={dataset:{featureUpload:'reward',featureScope:'global'}};
  ed.nodes['[data-feature-upload="reward"]']=input;
  let handled=false;
  ed.events.paste({clipboardData:{files:[file]},preventDefault(){handled=true}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(handled);
  assert.equal(ed.project.hitItem.reward.enabled,true);
  assert.equal(ed.project.hitItem.reward.images[0],file.data);
  const object={id:'egg',reward:{...ed.project.hitItem.reward,enabled:false,images:[]}};
  ed.project.playfield.objects=[object];
  input.dataset.featureScope='egg';input.files=[file,file];
  await ed.featureUpload(input);
  assert.equal(object.reward.enabled,true);
  assert.equal(object.reward.images.length,2);
  assert.equal(ed.project.hitItem.reward.images.length,1);
});

test('Free-field timer expiration selects its own sized screen, without changing loss and win styles',async()=>{
 const game=await runtime(),p=game.project;
 p.game.duration=1;p.screens.showTitle=false;p.playfield.mode='free';
 p.playfield.objects=[{id:'one',x:20,y:30,size:15,questionId:'q1',after:'keep',reward:null}];
 p.design.windowSizes={title:{width:72,height:66},question:{width:60,height:70},win:{width:80,height:73},lose:{width:52,height:54},timeout:{width:91,height:84}};
 game.startPlaying();game.fire(1000);
 assert.equal(game.ui.gameState,'LOSE');assert.equal(game.ui.screen,'timeout');
 assert.match(game.stageHTML(),/data-window="timeout"[^>]*width:91%;height:84%/);
 assert.match(game.stageHTML(),/Время закончилось/);
 game.ui.screen='lose';assert.match(game.stageHTML(),/data-window="lose"[^>]*width:52%;height:54%/);
});

test('Non-game previews render scenery without authoring handles, preserving selection on return',async()=>{
 const game=await runtime(),p=game.project,ui=game.ui;
 p.playfield.mode='free';p.playfield.objects=[{id:'one',name:'Яйцо',image:'egg.png',x:20,y:33,size:15,after:'keep',reward:null}];ui.freeObjectId='one';
 ui.screen='game';assert.match(game.stageHTML(),/free-editor-object selected/);assert.match(game.stageHTML(),/data-free-resize/);
 for(const screen of ['question','correct','wrong','hud']){
  ui.screen=screen;const html=game.stageHTML();assert.match(html,/free-preview-object/);assert.doesNotMatch(html,/data-free-object|data-free-resize|selection-box|free-object-caption/);
 }
 assert.equal(ui.freeObjectId,'one');assert.equal(p.playfield.objects[0].x,20);
 ui.screen='game';assert.match(game.stageHTML(),/free-editor-object selected/);
 p.playfield.mode='hidden';ui.objectTool='holes';ui.screen='game';assert.match(game.stageHTML(),/hidden-point-label/);
 ui.screen='question';assert.doesNotMatch(game.stageHTML(),/hidden-point-label|data-hole-resize|data-hole-delete/);
 p.playfield.mode='holes';assert.match(game.stageHTML(),/hole-image/);assert.doesNotMatch(game.stageHTML(),/hole edit|data-hole-resize|data-hole-delete/);
 ui.objectTool='danger';assert.doesNotMatch(game.stageHTML(),/selection-box/);
 ui.screen='game';assert.match(game.stageHTML(),/selection-box/);
});
