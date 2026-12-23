import {defaultProject,holeLayouts} from './defaults.js';
import {translations,languageNames,phraseTranslations} from './i18n.js';

const clone=o=>JSON.parse(JSON.stringify(o));
const BUILD_VERSION='2026.12.23.25';
const ART=window.GAME_ART||{};
const embedded=Boolean(window.KROT_EMBEDDED_PROJECT||window.KROT_PLAYER)||new URLSearchParams(location.search).get('mode')==='game';
// Keep existing small saves readable. Switch to IndexedDB only after the
// project outgrows localStorage, and keep using it for subsequent edits.
let useIndexedSave=false,saveRevision=0,saveQueue=Promise.resolve();
function indexedSave(action,raw){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('krot-editor',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('projects');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      try{
        const tx=db.transaction('projects',action==='get'?'readonly':'readwrite');
        const store=tx.objectStore('projects');
        const request=action==='put'?store.put(raw,'whackProject'):store[action]('whackProject');
        tx.oncomplete=()=>resolve(request.result);
        tx.onabort=()=>reject(tx.error);
      }catch(error){reject(error)}
      finally{db.close()}
    };
  });
}
async function loadAutosave(){
  try{
    const raw=localStorage.getItem('whackProject');
    if(raw)return raw;
  }catch{useIndexedSave=true}
  try{
    const raw=await indexedSave('get');
    if(raw)useIndexedSave=true;
    return raw||null;
  }catch{return null}
}
async function storeAutosave(raw){
  if(!useIndexedSave){
    try{localStorage.setItem('whackProject',raw);return}catch{}
  }
  await indexedSave('put',raw);
  // The last working copy stays intact until the new transaction commits.
  if(!useIndexedSave)localStorage.removeItem('whackProject');
  useIndexedSave=true;
}
async function deleteAutosave(){
  if(useIndexedSave)await indexedSave('delete');
  else localStorage.removeItem('whackProject');
  location.reload();
}
const savedRaw=embedded?null:await loadAutosave();
const incomingProject=window.KROT_EMBEDDED_PROJECT||(location.hash.startsWith('#z=')?await decodeCompactPayload(location.hash.slice(3)):null);
let project=(()=>{try{return {...clone(defaultProject),...(incomingProject||JSON.parse(savedRaw))}}catch{return clone(defaultProject)}})();
project.design.screens.title.windowOpacity??=defaultProject.design.screens.title.windowOpacity;
project.design.screens.title.slideOverlayOpacity??=defaultProject.design.screens.title.slideOverlayOpacity;
project.design.screens.question.answerSize??=defaultProject.design.screens.question.answerSize;
try{if(location.hash.startsWith('#p='))project={...clone(defaultProject),...JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(3)))))} }catch{}
project.design={...clone(defaultProject.design),...(project.design||{}),hud:{...clone(defaultProject.design.hud),...(project.design?.hud||{})},screens:{...clone(defaultProject.design.screens),...(project.design?.screens||{})}};
Object.assign(project.design.screens.title,{subtitleSize:project.design.screens.title.subtitleSize??20,instructionSize:project.design.screens.title.instructionSize??12,subtitleColor:project.design.screens.title.subtitleColor||'#c1c7dd',instructionColor:project.design.screens.title.instructionColor||'#c1c7dd'});
project.design.hud.scale??=1;
if(!['tech','jungle','lava','crystal'].includes(project.design.holeStyle))project.design.holeStyle='tech';
Object.keys(defaultProject.design.screens).forEach(k=>project.design.screens[k]={...clone(defaultProject.design.screens[k]),...(project.design.screens[k]||{})});
if(!project.game.lifeIcon)project.game.lifeIcon='❤️';
project.screens={...clone(defaultProject.screens),...(project.screens||{})};
project.sounds={...clone(defaultProject.sounds),...(project.sounds||{})};
project.integrations={...clone(defaultProject.integrations),...(project.integrations||{})};
if(!['adventure','tropics','desert','space','water','fantasy'].includes(project.background?.preset)){project.background={...(project.background||{}),preset:'adventure'}}
if(project.characters?.[0]?.emoji==='🦫')project.characters[0].emoji='🐹';
if(project.characters?.[0]&&project.characters[0].artIndex===undefined)project.characters[0].artIndex=0;
if(project.characters?.[1]&&project.characters[1].artIndex===undefined)project.characters[1].artIndex=1;
if(project.characters?.[2]&&project.characters[2].toolArtIndex===undefined)project.characters[2].toolArtIndex=0;
project.characters?.forEach(c=>delete c.teenIndex);
if(project.hitItem.toolArtIndex===undefined)project.hitItem.toolArtIndex=3;
if(!project.hitItem.exitAnimation)project.hitItem.exitAnimation='sink';
project.editorLayout={...clone(defaultProject.editorLayout),...(project.editorLayout||{}),hero:{...clone(defaultProject.editorLayout.hero),...(project.editorLayout?.hero||{})},danger:{...clone(defaultProject.editorLayout.danger),...(project.editorLayout?.danger||{})},hammer:{...clone(defaultProject.editorLayout.hammer),...(project.editorLayout?.hammer||{})}};
project.objectOffsets={...clone(defaultProject.objectOffsets),...(project.objectOffsets||{}),hero:{...clone(defaultProject.objectOffsets.hero),...(project.objectOffsets?.hero||{})},danger:{...clone(defaultProject.objectOffsets.danger),...(project.objectOffsets?.danger||{})}};
project.holes=(project.holes||clone(holeLayouts[6])).map(h=>({...h,size:+h.size||16}));
normalizeFeatureProject(project);
project.characters?.forEach(c=>{if(typeof c.image==='string')c.image=c.image.replace(/hero-(robot|ninja|astronaut|mage)-v[12]\.png/,'hero-$1-v3.png')});
let ui={tab:'design',objectTool:'hero',screen:project.screens.showTitle?'title':'game',previewQuestionId:null,testing:false,gameState:'TITLE',score:0,lives:project.game.lives,time:project.game.duration,active:[],question:null,questionQueue:[],questionsAnswered:0,selected:[],lastQuestionPoints:0,fx:null,hammer:null,hammerCursor:{x:88,y:82},hammerHeld:false,heroAnimationPreview:false,save:'Сохранено',emojiCatalog:[],emojiResults:[],emojiLoading:false,emojiError:''};
let history=[clone(project)],historyIndex=0,spawnTimer,countdown;
if(embedded)document.body.classList.add('embedded');
const $=s=>document.querySelector(s);

const t=k=>translations.ru[k]||k;
const gt=k=>(translations[project.meta.language]||translations.ru)[k]||translations.ru[k]||k;
const tabs=[['design','🎨','design'],['game','🎮','game'],['characters','🦫','characters'],['hammer','🔨','hammer'],['spawn','⏱','spawn'],['questions','❓','questions'],['screens','🖥','screens'],['settings','⚙','settings']];
const backgrounds={adventure:['Приключение','#142815'],tropics:['Тропики','#137ca0'],desert:['Пустыня','#b96c2a'],space:['Космос','#21104f'],water:['Подводный мир','#087f9e'],fantasy:['Фантазия','#6c52b9']};
const notoGif=code=>`https://fonts.gstatic.com/s/e/notoemoji/latest/${code}/512.gif`;
const animatedEmojis={hero:[['Лягушка','1f438'],['Лиса','1f98a'],['Медведь','1f43b'],['Лев','1f981'],['Черепаха','1f422'],['Панда','1f43c'],['Корова','1f42e'],['Единорог','1f984'],['Волк','1f43a'],['Дракон','1f409'],['Динозавр','1f996'],['Кролик','1f407'],['Крыса','1f400'],['Собака','1f415'],['Лошадь','1f40e'],['Козлёнок','1f410'],['Ленивец','1f9a5'],['Кенгуру','1f998'],['Тигр','1f405'],['Обезьяна','1f412'],['Горилла','1f98d'],['Енот','1f99d'],['Ёжик','1f994'],['Выдра','1f9a6'],['Сова','1f989'],['Пингвин','1f427'],['Дельфин','1f42c'],['Акула','1f988']],danger:[['Бомба','1f4a3'],['Огонь','1f525'],['Молния','26a1'],['Череп','1f480'],['Привидение','1f47b'],['Пришелец','1f47d'],['Монстр','1f47e'],['Злой демон','1f47f'],['Вулкан','1f30b'],['Торнадо','1f32a_fe0f'],['Циклон','1f300'],['Гроза','1f329_fe0f'],['Комета','2604_fe0f'],['Кактус','1f335'],['Крокодил','1f40a'],['Змея','1f40d'],['Тираннозавр','1f996'],['Огр','1f479']]};
function backgroundPreview(key,fallback){return ART.backgrounds?.[key]?`url(${ART.backgrounds[key]}) center/cover`:fallback}
function stageBackground(){if(project.background.custom)return `background-image:url(${project.background.custom});background-size:${project.background.fit};background-position:center`;const image=ART.backgrounds?.[project.background.preset];return image?`background-image:url(${image});background-size:cover;background-position:center`:''}
const holePalettes={stones:['#a77a52','#52351f','#160e0a'],neon:['#c66cff','#44226f','#050313'],grass:['#76d94f','#326f31','#160d08'],portal:['#50daf4','#704bff','#04051e'],snow:['#f2fdff','#86cee7','#183044'],lava:['#ffb000','#df3b00','#190300']};
function holeAsset(style){if(ART.holes?.[style])return ART.holes[style];const [rim,mid,dark]=holePalettes[style]||holePalettes.stones,svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 170"><ellipse cx="150" cy="86" rx="145" ry="76" fill="${rim}"/><ellipse cx="150" cy="84" rx="105" ry="49" fill="${mid}"/><ellipse cx="150" cy="80" rx="82" ry="34" fill="${dark}"/></svg>`;return `data:image/svg+xml,${encodeURIComponent(svg)}`}
function atlasStyle(kind,index){const col=index%3,row=Math.floor(index/3),x=col*50,y=row*100;return `background-image:url(${ART[kind]});background-size:300% 200%;background-position:${x}% ${y}%;background-repeat:no-repeat`}

function save(push=true){
  if(push){history=history.slice(0,historyIndex+1);history.push(clone(project));historyIndex=history.length-1}
  ui.save='Сохранение…';
  renderTop();
  saveRevision++;
  clearTimeout(save.t);
  save.t=setTimeout(flushAutosave,450);
}
function flushAutosave(){
  clearTimeout(save.t);
  save.t=null;
  const revision=saveRevision;
  saveQueue=saveQueue.then(async()=>{
    if(revision!==saveRevision)return;
    try{
      await storeAutosave(JSON.stringify(project));
      if(revision===saveRevision)ui.save='Сохранено';
    }catch{
      if(revision!==saveRevision)return;
      ui.save='Ошибка сохранения';
      toast('Не удалось сохранить в браузере. Сохраните проект через «Проект» → «Экспорт JSON».');
    }
    renderTop();
  });
  return saveQueue;
}
if(!embedded)document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&save.t)flushAutosave();
});
function set(path,value,push=true){let o=project;const keys=path.split('.');keys.slice(0,-1).forEach(k=>o=o[k]);o[keys.at(-1)]=value;save(push);render()}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function field(label,path,type='text',extra=''){const value=path.split('.').reduce((o,k)=>o[k],project);return `<label class="field"><span>${label}</span><input type="${type}" data-path="${path}" value="${esc(value)}" ${extra}></label>`}
function toggle(label,path){const v=path.split('.').reduce((o,k)=>o[k],project);return `<div class="toggle-row"><span>${label}</span><button class="toggle ${v?'on':''}" data-toggle="${path}"></button></div>`}
function card(title,body){return `<section class="card"><div class="card-head">${title}</div><div class="card-body">${body}</div></section>`}
function exitOptions(){return `<label class="field"><span>Анимация цели после удара</span><select data-path="hitItem.exitAnimation"><option value="sink" ${project.hitItem.exitAnimation==='sink'?'selected':''}>Провалиться в лунку</option><option value="spin" ${project.hitItem.exitAnimation==='spin'?'selected':''}>Закрутиться</option><option value="pop" ${project.hitItem.exitAnimation==='pop'?'selected':''}>Лопнуть</option><option value="fly" ${project.hitItem.exitAnimation==='fly'?'selected':''}>Улететь вверх</option><option value="shake" ${project.hitItem.exitAnimation==='shake'?'selected':''}>Встряхнуться</option><option value="fade" ${project.hitItem.exitAnimation==='fade'?'selected':''}>Раствориться</option></select></label>`}
// Optional reward and free-field editor settings. All coordinates and sizes
// are percentages of the stage, so desktop and exported layouts agree.
function featureRewardDefaults(){return {enabled:false,images:[],selection:'ordered',effect:'rise',duration:1500,scale:1,offsetX:0,offsetY:0,sound:true,counter:false}}
function featureClamp(v,min,max,fallback){return Number.isFinite(Number(v))&&v!==null&&v!==''?Math.max(min,Math.min(max,Number(v))):fallback}
function featureNormalizeReward(value){
  const r={...featureRewardDefaults(),...(value&&typeof value==='object'?value:{})};
  r.enabled=!!r.enabled;r.images=Array.isArray(r.images)?r.images.filter(x=>typeof x==='string'&&x):[];
  r.selection=r.selection==='random'?'random':'ordered';
  if(!['hatch','rise','flash','fly','transform','fade'].includes(r.effect))r.effect='rise';
  r.duration=featureClamp(r.duration,300,6000,1500);r.scale=featureClamp(r.scale,.3,3,1);
  r.offsetX=featureClamp(r.offsetX,-45,45,0);r.offsetY=featureClamp(r.offsetY,-45,45,0);
  r.sound=r.sound!==false;r.counter=!!r.counter;return r;
}
function featureId(){return crypto.randomUUID?.()||'object-'+Date.now()+'-'+Math.random().toString(36).slice(2)}
function normalizeWindowSizes(p){
  p.design??=clone(defaultProject.design);
  const old=p.design.windowSizes||{};
  p.design.windowSizes=Object.fromEntries(Object.keys(defaultProject.design.windowSizes).map(name=>[name,{
    width:featureClamp(old[name]?.width,30,96,null),
    height:featureClamp(old[name]?.height,30,94,null)
  }]));
}
function normalizeFeatureProject(p){
  normalizeWindowSizes(p);
  p.hitItem={...clone(defaultProject.hitItem),...(p.hitItem||{})};
  p.hitItem.reward=featureNormalizeReward(p.hitItem.reward);
  const old=p.playfield&&typeof p.playfield==='object'?p.playfield:{};
  const ids=new Set(),qs=new Set((p.questions||[]).map(q=>q.id));
  const objects=Array.isArray(old.objects)?old.objects.filter(o=>o&&typeof o==='object').map((o,i)=>{
    const id=typeof o.id==='string'&&o.id&&o.id!=='global'&&!ids.has(o.id)?o.id:featureId();ids.add(id);
    return {id,name:String(o.name??'Предмет '+(i+1)),image:typeof o.image==='string'?o.image:'',x:featureClamp(o.x,3,97,50),y:featureClamp(o.y,8,96,50),size:featureClamp(o.size,5,60,15),questionId:qs.has(o.questionId)?o.questionId:null,reward:o.reward==null?null:featureNormalizeReward(o.reward),after:o.after==='keep'?'keep':'hide'};
  }):[];
  p.playfield={mode:['holes','hidden','free'].includes(old.mode)?old.mode:'holes',objects};
}
const FEATURE_EFFECTS={hatch:'Вылупление',rise:'Появление снизу',flash:'Вспышка',fly:'Вылет вверх',transform:'Превращение',fade:'Плавное появление'};
function featureSelected(){const list=project.playfield.objects;let o=list.find(x=>x.id===ui.freeObjectId);if(!o){o=list[0];ui.freeObjectId=o?.id||null}return o}
function featureReward(scope){return scope==='global'?project.hitItem.reward:project.playfield.objects.find(o=>o.id===scope)?.reward}
function featureSelect(label,key,scope,value,options){return `<label class="field"><span>${label}</span><select data-feature-key="${key}" data-feature-scope="${esc(scope)}">${Object.entries(options).map(([v,name])=>`<option value="${esc(v)}" ${String(value)===v?'selected':''}>${esc(name)}</option>`).join('')}</select></label>`}
function featureNumber(label,key,scope,value,min,max,step=1){return `<label class="field"><span>${label}</span><input type="number" data-feature-key="${key}" data-feature-scope="${esc(scope)}" value="${value}" min="${min}" max="${max}" step="${step}"></label>`}
function featureToggle(label,key,scope,value){return `<label class="feature-check"><input type="checkbox" data-feature-key="${key}" data-feature-scope="${esc(scope)}" ${value?'checked':''}>${label}</label>`}
function featureRewardControls(r,scope){
  const id=esc(scope),preview=!!(r.enabled&&r.images.length);
  return `${featureToggle('Показывать награду на месте предмета','enabled',scope,r.enabled)}
  <p class="library-status">После удара задание откроется по центру игрового поля. При верном ответе картинка появится на месте предмета. Для точного совпадения оставьте оба сдвига равными нулю.</p>
  <div class="feature-image-list">${r.images.map((image,i)=>`<div class="feature-image"><img src="${esc(image)}" alt="Награда ${i+1}" loading="lazy"><button class="mini" data-feature-action="remove-image" data-feature-scope="${id}" data-feature-index="${i}" title="Удалить награду">×</button></div>`).join('')}</div>
  <label class="upload reward-upload" tabindex="0">＋ Добавить награду<small>PNG, JPG, WebP или GIF · Вставка — Ctrl+V или ⌘V</small><input hidden type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif" data-feature-upload="reward" data-feature-scope="${id}"></label>
  ${featureSelect('Порядок показа','selection',scope,r.selection,{ordered:'По порядку',random:'Случайно'})}
  ${featureSelect('Эффект появления','effect',scope,r.effect,FEATURE_EFFECTS)}
  <div class="row">${featureNumber('Продолжительность, мс','duration',scope,r.duration,300,6000,100)}${featureNumber('Масштаб награды','scale',scope,r.scale,.3,3,.1)}</div>
  <div class="row">${featureNumber('Сдвиг X, %','offsetX',scope,r.offsetX,-45,45)}${featureNumber('Сдвиг Y, %','offsetY',scope,r.offsetY,-45,45)}</div>
  ${featureToggle('Звук награды','sound',scope,r.sound)}${featureToggle('Счётчик наград в игре','counter',scope,r.counter)}
  <button class="btn" data-feature-action="preview-reward" data-feature-scope="${id}" ${preview?'':'disabled'}>▶ Предпросмотр награды</button>`;
}
function featureFieldModePanel(){
  return card('Режим игрового поля',`<div class="feature-mode-buttons">${[['holes','Лунки'],['hidden','Без лунок'],['free','Свободные предметы']].map(([mode,label])=>`<button class="btn ${project.playfield.mode===mode?'primary':''}" data-feature-action="mode" data-feature-mode="${mode}">${label}</button>`).join('')}</div><p class="library-status">${({holes:'Герои появляются в видимых лунках.',hidden:'Герои появляются в прежних точках, но в самой игре лунки скрыты.',free:'Предметы стоят на фоне. Игрок перетаскивает инструмент и отпускает над предметом, чтобы выполнить задание. При неверном ответе можно попробовать ещё раз.'})[project.playfield.mode]}</p>`);
}
function featureFreeObjectsPanel(){
  const o=featureSelected(),objects=project.playfield.objects;
  if(!objects.length)return card('Свободные предметы','<p class="library-status">Добавьте первый объект и разместите его на игровом поле.</p><button class="btn primary" data-feature-action="add-object">＋ Предмет</button>');
  const scope=esc(o.id),mode=o.reward===null?'global':'custom';
  const options={'':'Случайное задание',...Object.fromEntries(project.questions.map((q,i)=>[q.id,'№'+(i+1)+' · '+String(q.text||'').slice(0,70)]))};
  return card('Свободные предметы',`<div class="feature-object-list">${objects.map((item,i)=>`<button class="btn ${item.id===o.id?'primary':''}" data-feature-action="select-object" data-feature-scope="${esc(item.id)}" title="${esc(item.name)}">${item.image?`<img src="${esc(item.image)}" alt="">`:'📦'} <span>${esc(item.name||'Предмет '+(i+1))}</span></button>`).join('')}</div>
  <button class="btn primary" data-feature-action="add-object">＋ Предмет</button>
  <label class="field"><span>Название предмета</span><input data-feature-object-key="name" data-feature-scope="${scope}" value="${esc(o.name)}" maxlength="80"></label>
  <div class="feature-object-image">${o.image?`<img src="${esc(o.image)}" alt="Предмет">`:'📦'}</div>
  <label class="upload">＋ Загрузить PNG, WebP или GIF<input hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-feature-upload="object" data-feature-scope="${scope}"></label>
  ${o.image?`<button class="btn" data-feature-action="clear-object-image" data-feature-scope="${scope}">Удалить картинку</button>`:''}
  <p class="library-status">Перетаскивайте предмет на игровом поле. Потяните угол рамки, чтобы изменить размер.</p>
  <div class="row">${featureNumber('По горизонтали, %','object.x',o.id,o.x,3,97)}${featureNumber('По вертикали, %','object.y',o.id,o.y,8,96)}</div>
  ${featureNumber('Размер, %','object.size',o.id,o.size,5,60)}
  ${featureSelect('Задание','object.questionId',o.id,o.questionId||'',options)}
  ${featureSelect('После верного ответа','object.after',o.id,o.after,{hide:'Скрыть предмет',keep:'Оставить открытым / показать награду'})}
  ${featureSelect('Награда предмета','object.rewardMode',o.id,mode,{global:'Общая награда героя',custom:'Своя награда, звук и эффект'})}
  ${o.reward?featureRewardControls(o.reward,o.id):'<p class="library-status">Используются настройки из «Герой» → «Анимации героя».</p>'}
  <div class="row"><button class="btn" data-feature-action="copy-object" data-feature-scope="${scope}">⧉ Копировать</button><button class="btn" data-feature-action="delete-object" data-feature-scope="${scope}">Удалить</button></div>`);
}
function featureNewObject(from){
  const p=project.playfield.objects,o=from?{...clone(from),id:featureId(),name:from.name+' (копия)',x:Math.min(97,from.x+5),y:Math.min(96,from.y+5)}:{id:featureId(),name:'Предмет '+(p.length+1),image:'',x:Math.min(90,20+(p.length%4)*20),y:Math.min(85,30+Math.floor(p.length/4)%3*25),size:15,questionId:null,reward:null,after:'keep'};p.push(o);ui.freeObjectId=o.id;return o;
}
function featureStopPreview(){
  clearTimeout(ui.featurePreviewTimer);
  ui.featurePreview=null;
  document.querySelector('.feature-reward-preview')?.remove();
  document.querySelector('.preview-replaced')?.classList.remove('preview-replaced');
}
function featureClick(el){
  const a=el.dataset.featureAction;if(!a)return false;
  const scope=el.dataset.featureScope,o=project.playfield.objects.find(o=>o.id===scope);
  if(ui.testing){toast('Остановите тест игры, чтобы изменить настройки.');return true}
  if(a==='preview-reward'){
    const r=featureReward(scope);if(!r?.enabled||!r.images.length)return true;
    featureStopPreview();ui.screen='game';ui.featurePreview={scope,image:r.images[r.selection==='random'?Math.floor(Math.random()*r.images.length):(ui.featurePreviewIndex||0)%r.images.length]};ui.featurePreviewIndex=(ui.featurePreviewIndex||0)+1;
    renderPreview();if(r.sound)sound('reward');ui.featurePreviewTimer=setTimeout(featureStopPreview,r.duration);return true;
  }
  featureStopPreview();
  if(a==='mode'){project.playfield.mode=el.dataset.featureMode;ui.tab='game';ui.screen='game';ui.objectTool=project.playfield.mode==='free'?'free':'holes'}
  else if(a==='add-object')featureNewObject();
  else if(a==='select-object'){ui.freeObjectId=scope;ui.screen='game';render();return true}
  else if(a==='copy-object'&&o)featureNewObject(o);
  else if(a==='delete-object'&&o){project.playfield.objects=project.playfield.objects.filter(x=>x!==o);featureSelected()}
  else if(a==='clear-object-image'&&o)o.image='';
  else if(a==='remove-image'){const r=featureReward(scope);r?.images.splice(+el.dataset.featureIndex,1)}
  else return true;
  save();render();return true;
}
function featureChange(el){
  const key=el.dataset.featureKey||el.dataset.featureObjectKey;if(!key)return false;
  if(ui.testing){toast('Остановите тест игры, чтобы изменить настройки.');renderPanel();return true}
  let v=el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):el.value;
  const scope=el.dataset.featureScope,o=project.playfield.objects.find(o=>o.id===scope);
  if(el.dataset.featureObjectKey==='name'&&o)o.name=String(v);
  else if(key.startsWith('object.')&&o){
    const k=key.slice(7);if(k==='rewardMode')o.reward=v==='custom'?featureRewardDefaults():null;
    else if(k==='questionId')o.questionId=v||null;
    else if(k==='after')o.after=v==='keep'?'keep':'hide';
    else if(k==='x')o.x=featureClamp(v,3,97,50);
    else if(k==='y')o.y=featureClamp(v,8,96,50);
    else if(k==='size')o.size=featureClamp(v,5,60,15);
  }else{
    const r=featureReward(scope);if(r){r[key]=v;Object.assign(r,featureNormalizeReward(r))}
  }
  featureStopPreview();save();if(el.type==='number'||el.dataset.featureObjectKey==='name'){if(o&&el.dataset.featureObjectKey==='name'){const b=[...document.querySelectorAll('[data-feature-action="select-object"]')].find(x=>x.dataset.featureScope===o.id);if(b){b.title=o.name;b.querySelector('span').textContent=o.name}}renderPreview()}else render();return true;
}
async function featureUpload(el,files=Array.from(el.files||[])){
  if(el.disabled||!files.length)return;
  if(ui.testing){toast('Остановите тест игры перед загрузкой изображений.');return}
  const scope=el.dataset.featureScope,kind=el.dataset.featureUpload,owner=project,object=project.playfield.objects.find(o=>o.id===scope),reward=kind==='reward'?featureReward(scope):null;
  el.value='';el.disabled=true;toast('Загрузка изображений…');
  try{
    const images=[];
    for(const file of files){if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type))throw Error('Нужен PNG, JPG, WebP или GIF');
      images.push(await compressImage(file,1200,true));
    }
    if(project!==owner||kind==='object'&&!project.playfield.objects.includes(object)||kind==='reward'&&featureReward(scope)!==reward)return;
    if(kind==='reward'&&reward){
      reward.images.push(...images);reward.enabled=true;
    }else if(object)object.image=images[0];
    save();render();toast('Изображения загружены');
  }catch(error){toast(error.message||'Не удалось загрузить изображение')}finally{el.disabled=false}
}
function bindFeaturePreview(){
  const stage=$('#stage');if(!stage||ui.testing)return;
  if(ui.featurePreview&&ui.screen==='game'){
    const r=featureReward(ui.featurePreview.scope);
    const object=fieldMode()==='free'?featureSelected():null;
    const origin=object||project.editorLayout.hero;
    if(r?.enabled){
      const target=object?[...stage.querySelectorAll('[data-free-object]')].find(el=>el.dataset.freeObject===object.id):stage.querySelector('[data-selection="hero"]');
      target?.classList.add('preview-replaced');
      const reward=rewardAt(origin,r,ui.featurePreview.image);
      stage.insertAdjacentHTML('beforeend',rewardArtwork(reward,true));
    }
  }
  if(project.playfield.mode!=='free'||ui.screen!=='game')return;
  stage.querySelectorAll('[data-free-object]').forEach(box=>{
    const o=project.playfield.objects.find(x=>x.id===box.dataset.freeObject);if(!o)return;
    const select=()=>{ui.freeObjectId=o.id;ui.tab='game';ui.objectTool='free';stage.querySelectorAll('[data-free-object]').forEach(x=>x.classList.toggle('feature-selected',x===box));renderPanel()};
    box.onpointerdown=e=>{
      if(ui.testing||e.button!==0)return;e.preventDefault();e.stopPropagation();select();
      const bounds=stage.getBoundingClientRect(),start={...o},sx=e.clientX,sy=e.clientY,resize=!!e.target.closest('[data-free-resize]');box.setPointerCapture(e.pointerId);
      box.onpointermove=ev=>{
        if(resize){o.size=+featureClamp(start.size+(ev.clientX-sx)*100/bounds.width,5,60,15).toFixed(2);box.style.width=o.size+'%'}
        else{o.x=+featureClamp(start.x+(ev.clientX-sx)*100/bounds.width,3,97,50).toFixed(2);o.y=+featureClamp(start.y+(ev.clientY-sy)*100/bounds.height,8,96,50).toFixed(2);box.style.left=o.x+'%';box.style.top=o.y+'%'}
      };
      const complete=()=>{box.onpointermove=box.onpointerup=box.onpointercancel=null;save();renderPanel();renderPreview()};
      box.onpointerup=complete;box.onpointercancel=complete;
    };
  });
}

function heroAnimationPanel(){const chosen=!!project.characters[0].image;return card('Анимации героя',chosen?`${exitOptions()}<button class="btn ${ui.heroAnimationPreview?'primary':''}" data-action="preview-hero-animation">${ui.heroAnimationPreview?'■ Остановить просмотр':'▶ Посмотреть анимацию'}</button>`:'<p class="library-status">Сначала выберите героя. До выбора герой остаётся статичным.</p>')+card('Что появится после верного ответа?',featureRewardControls(project.hitItem.reward,'global'))}

function render(){if(embedded){renderPlayerShell();return}const oldSidebar=document.querySelector('.sidebar'),scrollTop=oldSidebar?.scrollTop||0;document.querySelector('#app').innerHTML=`<div class="app"><header class="topbar" id="top"></header><main class="workspace"><aside class="sidebar"><nav class="tabs">${tabs.map(x=>`<button class="tab ${ui.tab===x[0]?'active':''}" data-tab="${x[0]}">${x[1]} ${t(x[2])}</button>`).join('')}</nav><div class="panel" id="panel"></div><footer class="copyright">${t('footer')}</footer></aside><section class="preview-pane" id="preview"></section></main></div><div id="overlay"></div>`;renderTop();renderPanel();renderPreview();bind();typesetMath();const sidebar=document.querySelector('.sidebar');if(sidebar)sidebar.scrollTop=scrollTop}
function renderTop(){const el=$('#top');if(!el)return;el.innerHTML=`<div class="brand"><div class="logo">🔨</div><div><strong>${t('brand')}</strong><small>${t('editor')}</small></div></div><label class="language-select">🌐 <select id="language">${Object.entries(languageNames).map(([k,v])=>`<option value="${k}" ${project.meta.language===k?'selected':''}>${v}</option>`).join('')}</select></label><span class="save ${ui.save==='Ошибка сохранения'?'save-error':''}">● ${ui.save}</span><div class="top-actions"><button class="btn icon" data-action="undo" title="Undo">↶</button><button class="btn icon" data-action="redo" title="Redo">↷</button><button class="btn" data-action="project"><span class="hide-sm">${t('project')}</span> ▾</button><button class="btn" data-action="download">${t('download')}</button><button class="btn" data-action="lighten">⚡ Облегчить код</button><button class="btn pink" data-action="genially">${t('genially')}</button></div>`}

function renderPanel(){let html='';
 if(ui.tab==='design') html=`<div class="eyebrow">Оформление</div><h2>Вид игры</h2>${card('Библиотека фоновых картинок',`<div class="background-grid">${Object.entries(backgrounds).map(([k,v])=>`<button class="background-card ${project.background.preset===k?'active':''}" data-bg="${k}" style="background:${backgroundPreview(k,v[1])}"><span>${v[0]}</span></button>`).join('')}</div>`)}${card('Цвета и форма',`${field('Акцентный цвет','design.accent','color')} ${field('Цвет кнопок','design.button','color')} ${field('Скругление','design.radius','range','min="4" max="40" class="range"')}`)}${card('Свой фон',`<label class="upload">＋ Загрузить PNG, JPG, WebP или GIF<input hidden type="file" data-upload="background" accept="image/png,image/jpeg,image/webp,image/gif"></label>`)}`;
 if(ui.tab==='game') html=`<div class="eyebrow">Игровое поле</div><h2>Игровое поле и фон</h2>${featureFieldModePanel()}${project.playfield.mode==='free'?featureFreeObjectsPanel():card(project.playfield.mode==='hidden'?'Количество точек':'Количество лунок',`<div class="row"><select id="holes">${[3,4,6,8,9,12].map(n=>`<option ${project.holes.length===n?'selected':''}>${n}</option>`).join('')}</select><button class="btn" data-action="add-hole">＋ Место</button></div><p class="label" style="margin-top:12px">Перетаскивайте ${project.playfield.mode==='hidden'?'точки':'лунки'} прямо в предпросмотре.</p>`)}${project.playfield.mode==='holes'?card('Новые прозрачные лунки',`<div class="asset-grid">${[['tech','Техно-портал'],['jungle','Храм джунглей'],['lava','Вулкан'],['crystal','Кристаллы']].map(x=>`<button class="asset hole-card ${project.design.holeStyle===x[0]?'active':''}" data-hole-style="${x[0]}"><img src="${holeAsset(x[0])}" alt="${x[1]}"><small>${x[1]}</small></button>`).join('')}</div>`):''}${card('Масштаб фона',`<label class="field"><span>Режим</span><select data-path="background.fit"><option value="cover">Заполнить</option><option value="contain">Вместить</option><option value="100% 100%">Растянуть</option></select></label>`)}`;
 if(ui.tab==='characters') html=`<div class="eyebrow">Встроенные ассеты</div><h2>${ui.objectTool==='danger'?'Препятствия':'Герой'}</h2>${emojiGifLibrary()}${card('Настройки выбранного объекта',`${field('Название',`characters.${ui.objectTool==='danger'?2:0}.name`)}<div class="row">${field('Очки',`characters.${ui.objectTool==='danger'?2:0}.points`,'number')}${field('Масштаб',`characters.${ui.objectTool==='danger'?2:0}.scale`,'range','min="0.6" max="1.5" step="0.1"')}</div>`)}${ui.objectTool==='hero'?heroAnimationPanel():''}${card('Свой персонаж',`<label class="upload">＋ Загрузить PNG, WebP или GIF<input hidden type="file" data-upload="character" accept="image/png,image/webp,image/gif"></label>`)}`;
 if(ui.tab==='hammer') html=`<div class="eyebrow">Премиальная графика</div><h2>Предмет удара</h2>${card('Библиотека прозрачных молотов',`<div class="asset-grid">${(ART.hammers||[]).map(h=>`<button class="asset art-asset ${project.hitItem.image===h.url?'active':''}" data-hammer-url="${h.url}" data-name="${h.name}"><img class="transparent-tool" src="${h.url}" alt="${h.name}"><small>${h.name}</small></button>`).join('')}</div><label class="upload" style="display:block;margin-top:12px">＋ Загрузить свой GIF-молоток<input hidden type="file" data-upload="hammer" accept="image/png,image/webp,image/gif"></label>`)}${card('Размер и скорость удара',`${field('Размер молотка','hitItem.size','range','min="50" max="320" class="range"')}${field('Длительность, мс','hitItem.duration','range','min="180" max="900" class="range"')}`)} `;
 if(ui.tab==='spawn') html=`<div class="eyebrow">Динамика</div><h2>Появления</h2>${card('Режим',`<div class="row"><button class="btn ${project.spawnSettings.mode==='random'?'primary':''}" data-mode="random">Случайно</button><button class="btn ${project.spawnSettings.mode==='timeline'?'primary':''}" data-mode="timeline">Сценарий</button></div>`)}${project.spawnSettings.mode==='random'?card('Случайные появления',`${field('Минимальный интервал, мс','spawnSettings.minInterval','number')}${field('Максимальный интервал, мс','spawnSettings.maxInterval','number')}${field('Видимость, мс','spawnSettings.visibleFor','number')}${field('Одновременно','spawnSettings.maxActive','number')}`):card('Сценарий',`${project.spawnTimeline.map((e,i)=>`<div class="timeline-row"><input style="width:56px" type="number" value="${e.time}" data-timeline="${i}:time"><span>сек →</span><select data-timeline="${i}:character">${project.characters.map(c=>`<option value="${c.id}" ${e.character===c.id?'selected':''}>${c.emoji}</option>`).join('')}</select><input style="width:50px" type="number" value="${e.hole+1}" data-timeline="${i}:hole"><button class="mini" data-del-timeline="${i}">×</button></div>`).join('')}<button class="btn" data-action="add-spawn">＋ Добавить появление</button>`)}`;
 if(ui.tab==='questions') html=questionsPanel();
 if(ui.tab==='screens') html=`<div class="eyebrow">Тексты и оформление</div><h2>Все экраны игры</h2>${card('Титульный экран',`<label class="title-check"><input type="checkbox" id="showTitle" ${project.screens.showTitle?'checked':''}> Использовать титульный лист в игре</label>${field('Название игры','meta.title')}${field('Подзаголовок','screens.subtitle')}<label class="field"><span>Инструкция</span><textarea data-path="screens.instruction">${esc(project.screens.instruction)}</textarea></label>${field('Название кнопки','screens.playButton')}${windowSizeFields('title')}${appearanceFields('title')}${field('Размер подзаголовка','design.screens.title.subtitleSize','range','min="10" max="48" step="1" class="range"')}${field('Цвет подзаголовка','design.screens.title.subtitleColor','color')}${field('Размер инструкции','design.screens.title.instructionSize','range','min="8" max="36" step="1" class="range"')}${field('Цвет инструкции','design.screens.title.instructionColor','color')}${field('Прозрачность окна с названием','design.screens.title.windowOpacity','range','min="0" max="1" step="0.05" class="range"')}${field('Прозрачность фона всего слайда','design.screens.title.slideOverlayOpacity','range','min="0" max="1" step="0.05" class="range"')}`)}${card('Окно задания',`${windowSizeFields('question')}${appearanceFields('question')}${field('Размер текста ответа','design.screens.question.answerSize','range','min="12" max="40" step="1" class="range"')}${field('Фон плашки ответа','design.screens.question.answerBackground','color')}${field('Фон поля ввода','design.screens.question.inputBackground','color')}`)}${card('Окно «Правильно»',`${field('Заголовок','screens.correctTitle')}${appearanceFields('correct')}`)}${card('Окно «Ошибка»',`${field('Заголовок','screens.wrongTitle')}${appearanceFields('wrong')}`)}${card('Экран победы',`${field('Заголовок','screens.winTitle')}${imageField('win',project.screens.winImage)}${windowSizeFields('win')}${appearanceFields('win')}`)}${card('Экран поражения',`${field('Заголовок','screens.loseTitle')}${imageField('lose',project.screens.loseImage)}${windowSizeFields('lose')}${appearanceFields('lose')}`)}${card('Экран «Время закончилось»',`<p class="library-status">Изображение и цвета экрана поражения сохраняются. Размер окна окончания времени настраивается отдельно.</p>${windowSizeFields('timeout')}`)}`;
 if(ui.tab==='settings') html=`<div class="eyebrow">Правила</div><h2>Параметры игры</h2>${card('Основное',`${field('Время игры, сек','game.duration','number')}${field('Количество жизней','game.lives','number')}${field('Очков для победы','game.targetScore','number')}`)}${card('Игровой интерфейс',`${toggle('Показывать таймер','game.showTimer')}${toggle('Показывать очки','game.showScore')}${toggle('Показывать жизни','game.showLives')}${toggle('Пауза во время вопроса','game.pauseDuringQuestion')}${field('Размер таймера, очков и жизней','design.hud.scale','range','min="0.6" max="2" step="0.05" class="range"')}<label class="field"><span>Значок жизней</span><select data-path="game.lifeIcon">${['❤️','💚','💙','💜','🧡','⭐','🔥','🛡️','⚡','💎'].map(x=>`<option ${project.game.lifeIcon===x?'selected':''}>${x}</option>`).join('')}</select></label>${field('Фон показателей','design.hud.background','color')}${field('Цвет текста','design.hud.text','color')}${field('Рамка таймера','design.hud.timerBorder','color')}${field('Рамка очков','design.hud.scoreBorder','color')}${field('Рамка жизней','design.hud.livesBorder','color')}`)}${card('Звуковые эффекты',`${toggle('Включить звук','sounds.enabled')}${field('Громкость','sounds.volume','range','min="0" max="1" step="0.05" class="range"')}${toggle('Появление','sounds.spawn')}${toggle('Удар','sounds.hit')}${toggle('Правильный ответ','sounds.correct')}${toggle('Ошибка','sounds.wrong')}${toggle('Победа','sounds.win')}${toggle('Поражение','sounds.lose')}<button class="btn" data-action="sound-test">▶ Проверить звук</button>`)}`;
 $('#panel').innerHTML=html;localizeUI($('#panel'));
 if(ui.tab==='screens'){
   $('#showTitle').onchange=e=>{
     const enabled=e.target.checked;
     if(!ui.testing)ui.screen=enabled?'title':'game';
     set('screens.showTitle',enabled);
   };
   for(const name of ['win','lose']){
     bindImageField(name,image=>{
       if(!ui.testing)ui.screen=name;
       set('screens.'+name+'Image',image);
     });
   }
 }
}
function windowSizeFields(name){
  const cfg=project.design.windowSizes[name];
  const control=(axis,label,initial,max)=>`<label class="field window-size-control"><span>${label} окна <output data-window-value="${name}.${axis}">${cfg[axis]==null?'Авто':cfg[axis]+'%'}</output></span><input type="range" class="range" min="30" max="${max}" step="1" value="${cfg[axis]??initial}" data-window-size="${name}.${axis}" aria-label="${label} окна"></label>`;
  return `<div class="window-size-fields">${control('width','Ширина',name==='question'?76:72,96)}${control('height','Высота',70,94)}<button class="btn" type="button" data-window-reset="${name}">Автоматический размер</button><small>Проценты от игрового слайда. Содержимое прокручивается, если не помещается.</small></div>`;
}
function updateWindowSize(el,commit=false){
  const [name,axis]=el.dataset.windowSize.split('.');
  const cfg=project.design.windowSizes[name];
  if(!cfg||!['width','height'].includes(axis))return;
  if(ui.testing){toast('Остановите тест, чтобы изменить размеры окна.');renderPanel();return}
  cfg[axis]=featureClamp(el.value,30,axis==='width'?96:94,null);
  const output=$(`[data-window-value="${name}.${axis}"]`);if(output)output.textContent=cfg[axis]==null?'Авто':cfg[axis]+'%';
  ui.screen=name;featureStopPreview();save(commit);renderPreview();
}
function resetWindowSize(name){
  if(!project.design.windowSizes[name])return;
  if(ui.testing){toast('Остановите тест, чтобы изменить размеры окна.');return}
  project.design.windowSizes[name]={width:null,height:null};ui.screen=name;featureStopPreview();save();render();
}
function appearanceFields(name){const fonts=['Manrope','Arial','Georgia','Trebuchet MS','Courier New','Verdana','Tahoma','Impact','Comic Sans MS','Times New Roman','Montserrat','Roboto Slab','Playfair Display','Oswald','Nunito'];return `<div class="style-grid"><label class="field"><span>Шрифт</span><select data-path="design.screens.${name}.font">${fonts.map(f=>`<option ${project.design.screens[name].font===f?'selected':''}>${f}</option>`).join('')}</select></label>${field('Размер заголовка',`design.screens.${name}.titleSize`,'range','min="20" max="80" class="range"')}${field('Цвет текста',`design.screens.${name}.text`,'color')}${field('Фон окна',`design.screens.${name}.background`,'color')}${field('Цвет рамки',`design.screens.${name}.border`,'color')}${field('Свечение окна',`design.screens.${name}.glow`,'color')}${field('Цвет кнопки',`design.screens.${name}.button`,'color')}${field('Текст кнопки',`design.screens.${name}.buttonText`,'color')}${field('Свечение кнопки',`design.screens.${name}.buttonGlow`,'color')}</div>`}
function localizeUI(){/* Язык меняет только интерфейс игры; редактор всегда русский. */}
function questionsPanel(){return `<div class="eyebrow">Учебный контент</div><h2>Банк заданий</h2><p class="library-status">В игру войдут все задания из банка: ${project.questions.length}. Фиксированного лимита нет.</p>${project.questions.map((q,i)=>`<div class="question-item"><span>${q.type==='input'?'⌨️':q.type==='multiple'?'☑️':q.type==='order'?'↕️':'🔘'}</span><div class="grow"><strong>Задание ${i+1}</strong>${q.image?'<span title="С картинкой"> 🖼️</span>':''}<small>${esc(q.text)}</small></div><button class="mini" data-edit-q="${i}">✎</button><button class="mini" data-copy-q="${i}">⧉</button><button class="mini" data-del-q="${i}">×</button></div>`).join('')}<button class="btn primary" data-action="add-question">＋ Добавить задание</button>`}
function emojiGifLibrary(){const danger=ui.objectTool==='danger';if(danger){const items=animatedEmojis.danger;return card('Библиотека препятствий',`<div class="gif-grid">${items.map(([name,code])=>`<button class="gif-item" data-emoji-gif="${notoGif(code)}" data-name="${esc(name)}" title="${esc(name)}"><img src="${notoGif(code)}" alt="${esc(name)}" loading="lazy"><small>${esc(name)}</small></button>`).join('')}</div>`)}const heroes=[...(ART.premiumMole?[{name:'Крот',url:ART.premiumMole}]:[]),...(ART.heroes||[])];return card('Встроенные прозрачные герои',`<div class="gif-grid hero-library">${heroes.map(h=>`<button class="gif-item premium-item" data-hero-url="${h.url}" data-name="${esc(h.name)}" title="${esc(h.name)}"><img src="${h.url}" alt="${esc(h.name)}"><small>${esc(h.name)}</small></button>`).join('')}</div><p class="library-status">Отдельные PNG на прозрачном фоне — без GIF-каталога и белых подложек.</p>`)}

function renderPlayerShell(){$('#app').innerHTML='<div class="app"><main class="workspace"><section class="preview-pane" id="preview"></section></main></div><div id="overlay"></div>';renderPlayerStage();bind()}
function renderPlayerStage(){$('#preview').innerHTML=`<div class="stage-shell"><div class="stage bg-${project.background.preset}" id="stage" style="${stageBackground()};--accent:${project.design.accent};border-radius:${project.design.radius/2}px">${stageHTML()}</div></div>`;bindHammerControl();typesetMath()}
function renderPreview(){if(embedded){renderPlayerStage();return}const screens=[['game','🎮','play'],['title','🏠','title'],['question','❓','question'],['correct','✅','correct'],['wrong','❌','wrong'],['win','🏆','win'],['lose','💔','lose'],['timeout','⌛','timeout']];$('#preview').innerHTML=`<div class="preview-head"><div><div class="eyebrow">👁 ${t('preview')}</div><h1>${t('student')}</h1></div><div class="preview-actions"><button class="btn green">${ui.testing?t('testing'):t('edit')}</button><button class="btn primary" data-action="test">${ui.testing?'■ '+t('stop'):'▶ '+t('test')}</button></div></div><div class="preview-toolbar"><button data-object="hero" class="object-chip ${ui.objectTool==='hero'?'active':''}">Герой</button><button data-object="danger" class="object-chip danger ${ui.objectTool==='danger'?'active':''}">Препятствия</button><button data-object="holes" class="object-chip ${['holes','free'].includes(ui.objectTool)?'active':''}">${project.playfield.mode==='free'?'Предметы':'Точки'}</button>${screens.map(s=>`<button class="screen-btn ${ui.screen===s[0]?'active':''}" data-screen="${s[0]}">${s[1]} ${t(s[2])}</button>`).join('')}</div><div class="stage-shell"><div class="stage bg-${project.background.preset}" id="stage" style="${stageBackground()};--accent:${project.design.accent};border-radius:${project.design.radius/2}px">${stageHTML()}</div></div><div class="hint">Зелёную рамку можно перетаскивать; тяните угол для изменения размера</div>`;localizeUI($('#preview'));bindStageDrag();bindHammerControl();bindSelectionControl();bindFeaturePreview();typesetMath()}
const pendingMath=new Set();
function flushMath(){if(!window.MathJax?.typesetPromise)return;const elements=[...pendingMath];pendingMath.clear();elements.filter(element=>element.isConnected).forEach(element=>{window.MathJax.typesetClear?.([element]);window.MathJax.typesetPromise([element]).catch(()=>{})})}
function queueMath(element){if(!element)return;for(const old of pendingMath)if(!old.isConnected)pendingMath.delete(old);pendingMath.add(element);if(window.MathJax?.typesetPromise)return flushMath();const script=document.getElementById('mathjax-script');if(script&&!queueMath.waiting){queueMath.waiting=true;script.addEventListener('load',()=>{queueMath.waiting=false;flushMath()},{once:true})}}
function typesetMath(){document.body.dataset.holeStyle=project.design.holeStyle||'stones';const bar=document.querySelector('.preview-toolbar');if(bar&&!bar.querySelector('[data-screen="hud"]')){const b=document.createElement('button');b.className='screen-btn'+(ui.screen==='hud'?' active':'');b.dataset.screen='hud';b.textContent='📊 Интерфейс';bar.insertBefore(b,bar.querySelector('[data-screen="game"]'))}queueMath($('#preview'))}
function hudStyle(kind){const h=project.design.hud,b=h[kind+'Border']||h.border;return `background:${h.background}e8;color:${h.text};border-color:${b};font-size:${Math.round(14*(h.scale||1))}px;padding:${Math.round(8*(h.scale||1))}px ${Math.round(14*(h.scale||1))}px`}
function stageHTML(){if(ui.screen==='title'||(ui.testing&&ui.gameState==='TITLE'))return titleHTML();if(['win','lose','timeout'].includes(ui.screen)||['WIN','LOSE'].includes(ui.gameState))return endHTML(ui.screen==='lose'||ui.gameState==='LOSE',ui.screen==='timeout');if(!ui.testing)ui.question=ui.screen==='question'?(project.questions.find(q=>q.id===ui.previewQuestionId)||project.questions[0]):null;const shownHammer=ui.hammer||(ui.testing&&ui.gameState==='PLAYING'?ui.hammerCursor:null),selection=!ui.testing&&ui.screen==='game'?(ui.tab==='hammer'?selectionHTML('hammer',project.hitItem):fieldMode()!=='free'&&ui.objectTool==='hero'?selectionHTML('hero',project.characters[0]):''):'';return `<div class="game-hud">${project.game.showTimer?`<div class="hud-pill" style="${hudStyle('timer')}">⏱ ${fmt(ui.testing?ui.time:23)}</div>`:''}${project.game.showScore?`<div class="hud-pill" style="${hudStyle('score')}">⭐ ${ui.testing?ui.score:40}</div>`:''}${project.game.showLives?`<div class="hud-pill" style="${hudStyle('lives')}">${project.game.lifeIcon} ${ui.testing?ui.lives:project.game.lives}</div>`:''}${freeProgressHTML()}</div>${playfieldHTML()}${rewardHTML()}${rewardCounterHTML()}${selection}${ui.question||ui.screen==='question'?questionHTML():''}${ui.screen==='correct'?feedbackHTML(true):''}${ui.screen==='wrong'?feedbackHTML(false):''}${ui.fx?`<div class="hit-fx" style="left:${ui.fx.x}%;top:${ui.fx.y}%">${ui.fx.text}</div>`:''}${shownHammer?`<div class="hammer player-hammer ${ui.hammerHeld?'held':''} ${ui.hammer?'striking':''}" data-hammer-control style="left:${shownHammer.x}%;top:${shownHammer.y}%;width:${Math.max(7,Math.min(40,project.hitItem.size/8))}%">${visual(project.hitItem)}</div>`:''}`}
function selectionHTML(kind,item){const p=project.editorLayout[kind],preview=kind==='hero'&&ui.heroAnimationPreview?` preview-exit-${project.hitItem.exitAnimation}`:'';return `<div class="selection-box" data-selection="${kind}" style="left:${p.x}%;top:${p.y}%;width:${p.size}%"><div class="selection-art${preview}">${visual(item)}</div><i class="resize-handle" data-resize="${kind}"></i></div>`}
function visual(c){if(c.image)return `<img src="${c.image}" class="custom-art" onerror="this.onerror=null;this.src='${ART.premiumMole||''}'">`;if(c===project.hitItem&&ART.premiumHammer)return `<img src="${ART.premiumHammer}" class="custom-art">`;if(c.id==='mole'&&ART.premiumMole)return `<img src="${ART.premiumMole}" class="custom-art">`;if(c.toolArtIndex!==undefined&&ART.tools)return `<span class="game-sprite" style="${atlasStyle('tools',c.toolArtIndex)}"></span>`;if(c.artIndex!==undefined&&ART.characters)return `<span class="game-sprite" style="${atlasStyle('characters',c.artIndex)}"></span>`;return c.emoji||'🎭'}
function moleAt(i,h){const a=ui.active.find(x=>x.hole===i);if(!a&&!ui.testing){if(ui.screen!=='game'||ui.objectTool==='hero'||ui.objectTool==='holes'||ui.tab==='hammer'||i!==Math.min(1,project.holes.length-1))return'';const c=project.characters.find(x=>x.kind==='danger')||project.characters[2];if(ui.objectTool==='danger')return selectionHTML('danger',c);return''}if(!a)return'';const c=project.characters.find(x=>x.id===a.char),kind=c.kind==='danger'?'danger':'hero',off=project.objectOffsets[kind]||{x:0,y:0},layout=project.editorLayout[kind]||{size:14};return `<div class="mole-wrap active-object" data-object-kind="${kind}" style="left:${h.x+off.x}%;top:${h.y+off.y}%;width:${layout.size}%;"><button type="button" class="mole up ${a.hit?'hit exit-'+project.hitItem.exitAnimation:''}" data-hit="${a.id}" style="--exit-duration:${project.hitItem.duration}ms">${visual(c)}</button></div>`}
// Scene layout and reward visual are shared by editor test and the student iframe.
function fieldMode(){return ['hidden','free'].includes(project.playfield?.mode)?project.playfield.mode:'holes'}
function freeObjects(){return Array.isArray(project.playfield?.objects)?project.playfield.objects:[]}
function rewardConfig(obj){const cfg=obj?.reward??project.hitItem?.reward;return cfg?.enabled&&Array.isArray(cfg.images)&&cfg.images.some(Boolean)?cfg:null}
function freeObjectArt(obj,src=obj.image){return src?'<img class="free-art" src="'+esc(src)+'" alt="">':'<span class="free-placeholder" aria-hidden="true">🎁</span>'}
function freeFieldHTML(){
  const editor=!ui.testing,opened=ui.opened||{};
  return freeObjects().map((obj,i)=>{
    const done=opened[obj.id],sel=ui.freeObjectId===obj.id,hit=ui.pendingHit?.object?.id===obj.id,position='left:'+obj.x+'%;top:'+obj.y+'%;width:'+obj.size+'%';
    // Other screen previews show the real scene behind the modal, not the
    // actively selected editor object's high-z-index frame or drag handle.
    if(editor&&ui.screen!=='game')return '<div class="free-target free-preview-object" aria-hidden="true" style="'+position+'">'+freeObjectArt(obj)+'</div>';
    if(editor)return '<div class="free-editor-object '+(sel?'selected':'')+'" data-free-object="'+esc(obj.id)+'" style="'+position+'" aria-label="'+esc(obj.name||'Предмет '+(i+1))+'">'+freeObjectArt(obj)+'<span class="free-object-caption">'+esc(obj.name||'Предмет '+(i+1))+'</span>'+(sel?'<i class="resize-handle" data-free-resize></i>':'')+'</div>';
    if(hit&&ui.gameState==='HIT')return '<div class="free-target free-hit" style="'+position+';--exit-duration:'+project.hitItem.duration+'ms"><div class="free-hit-art mole up hit exit-'+esc(project.hitItem.exitAnimation)+'">'+freeObjectArt(obj)+'</div></div>';
    if(hit||done&&obj.after!=='keep')return '';
    if(done)return '<div class="free-target free-opened" style="'+(done.position||position)+'" aria-label="'+esc(obj.name||'Открыто')+'">'+freeObjectArt(obj,done.image||obj.image)+'</div>';
    return '<button type="button" class="free-target" data-hit="'+esc(obj.id)+'" aria-label="'+esc(obj.name||'Предмет '+(i+1))+'" style="'+position+'">'+freeObjectArt(obj)+'</button>';
  }).join('');
}
function playfieldHTML(){
  if(fieldMode()==='free')return freeFieldHTML();
  const hidden=fieldMode()==='hidden',editing=!ui.testing&&ui.screen==='game';
  return project.holes.map((h,i)=>{
    const controls=editing&&ui.objectTool==='holes'?'<i class="hole-resize" data-hole-resize></i><button class="hole-delete" data-hole-delete="'+i+'" title="'+(hidden?'Удалить точку':'Удалить лунку')+'">×</button>':'';
    const hole=hidden&&!editing?'':'<div class="hole '+(editing?'edit ':'')+(hidden?'hidden-point':'')+'" data-hole="'+i+'" style="left:'+h.x+'%;top:'+h.y+'%;width:'+(h.size||16)+'%">'+(hidden?'<span class="hidden-point-label">'+(i+1)+'</span>':'<img class="hole-image" src="'+esc(holeAsset(project.design.holeStyle))+'" alt="">')+controls+'</div>';
    return hole+moleAt(i,h);
  }).join('');
}
function rewardHTML(){
  return ui.testing&&ui.reward?rewardArtwork(ui.reward):'';
}
function rewardArtwork(r,preview=false){
  return '<div class="stage-reward '+(preview?'feature-reward-preview ':'')+'reward-'+r.effect+'" aria-live="polite" style="left:'+r.x+'%;top:'+r.y+'%;width:'+r.size+'%;--reward-duration:'+r.duration+'ms"><div class="reward-art"><img alt="" src="'+esc(r.image)+'"></div></div>';
}
function freeProgressText(){
  const total=freeObjects().length,found=ui.testing?Object.keys(ui.opened||{}).length+(ui.reward&&ui.pendingHit?.object&&!ui.opened?.[ui.pendingHit.object.id]?1:0):0;
  const lang=project.meta.language,labels={ru:['Найдено','из'],en:['Found','of'],de:['Gefunden','von'],fr:['Trouvés','sur'],es:['Encontrados','de']},[word,of]=labels[lang]||labels.en;
  return word+': '+found+' '+of+' '+total;
}
function freeProgressHTML(){return fieldMode()==='free'?'<div class="hud-pill free-progress" style="'+hudStyle('score')+'">'+esc(freeProgressText())+'</div>':''}
function rewardCounterHTML(){
  const enabled=rewardConfig(null)?.counter||(fieldMode()==='free'&&freeObjects().some(obj=>rewardConfig(obj)?.counter));
  if(!enabled)return '';
  return '<div class="reward-counter hud-pill" style="'+hudStyle('score')+'">🎁 '+(ui.testing?ui.rewardCount||0:0)+'</div>';
}
function colorAlpha(color,opacity=1){const hex=String(color||'#000000').replace('#','');if(/^[0-9a-f]{6}$/i.test(hex)){const n=parseInt(hex,16);return `rgba(${n>>16},${n>>8&255},${n&255},${opacity})`}return color}
function windowSizeStyle(name){
  const cfg=project.design.windowSizes?.[name]||{};
  return (cfg.width==null?'':`;width:${cfg.width}%`)+(cfg.height==null?'':`;height:${cfg.height}%`);
}
function boxStyle(name){const styleName=name==='timeout'?'lose':name,s=project.design.screens?.[styleName]||defaultProject.design.screens[styleName],background=name==='title'?colorAlpha(s.background,s.windowOpacity??.94):s.background;return `font-family:${s.font};color:${s.text};background:${background};border-color:${s.border};box-shadow:0 0 42px ${s.glow}88${windowSizeStyle(name)}`}
function headingStyle(name){const s=project.design.screens?.[name]||defaultProject.design.screens[name];return `font-size:${s.titleSize}px;color:${s.text}`}
function buttonStyle(name){const s=project.design.screens?.[name]||defaultProject.design.screens[name];return `background:${s.button};color:${s.buttonText};box-shadow:0 8px 22px ${s.buttonGlow}88`}
function titleHTML(){const s=project.design.screens?.title||defaultProject.design.screens.title;return `<div class="title-screen" style="background:${colorAlpha('#111831',s.slideOverlayOpacity??.82)}"><div class="hero-card" data-window="title" style="${boxStyle('title')}"><div class="mascot-pop title-mascot">${visual(project.characters[0])}</div><h2 style="${headingStyle('title')}">${esc(project.meta.title)}</h2><p style="font-size:${s.subtitleSize||20}px;color:${s.subtitleColor||s.text}">${esc(project.screens.subtitle)}</p><p style="font-size:${s.instructionSize||12}px;color:${s.instructionColor||s.text}">${esc(project.screens.instruction)}</p><button class="big-btn" style="${buttonStyle('title')}" data-action="play">${esc(project.screens.playButton)}</button></div></div>`}
function endHTML(lose=false,timedOut=false){const n=timedOut?'timeout':lose?'lose':'win',styleName=timedOut?'lose':n,title=timedOut?gt('timeout'):(lose?project.screens.loseTitle:project.screens.winTitle);return `<div class="end-screen"><div class="hero-card" data-window="${n}" style="${boxStyle(n)}">${gameImage(project.screens[styleName+'Image'])||`<div style="font-size:52px">${timedOut?'⌛':lose?'💔':'🏆'}</div>`}<h2 style="${headingStyle(styleName)}">${esc(title)}</h2><p>${gt('result')}: <strong>${ui.score}</strong> ${gt('points')}</p>${fieldMode()==='free'?'<p>'+esc(freeProgressText())+'</p>':''}<button class="big-btn" style="${buttonStyle(styleName)}" data-action="play">${gt('again')}</button></div></div>`}
function questionOverlay(){return '<div class="question-modal">'}
function questionHTML(){const q=ui.question||project.questions[0];if(!q)return'';const s=project.design.screens.question,answerStyle=`font-size:${s.answerSize||16}px`,input=q.type==='input'?`<input class="question-input" style="background:${s.inputBackground};${answerStyle}" id="answerInput" placeholder="${gt('answerPlaceholder')}">`:`<div class="answers">${q.options.map(o=>`<button class="answer ${ui.selected.includes(o)?'selected':''}" style="background:${s.answerBackground};${answerStyle}" data-answer="${esc(o)}">${q.type==='order'&&ui.selected.includes(o)?`${ui.selected.indexOf(o)+1}. `:''}${esc(o)}</button>`).join('')}</div>`;return `${questionOverlay()}<div class="question-card" data-window="question" style="${boxStyle('question')}"><h3>❓ ${gt('task')}</h3><h2 style="${headingStyle('question')}">${esc(q.text)}</h2>${gameImage(q.image)}${input}<button class="btn primary" style="margin-top:14px;width:100%;${buttonStyle('question')}" data-action="check">${gt('check')}</button></div></div>`}
function feedbackHTML(ok){const n=ok?'correct':'wrong',points=ui.lastQuestionPoints||project.questions[0]?.points||0;return `${questionOverlay()}<div class="question-card" style="text-align:center;${boxStyle(n)}"><div style="font-size:52px">${ok?'✅':'❌'}</div><h2 style="${headingStyle(n)}">${esc(ok?project.screens.correctTitle:project.screens.wrongTitle)}</h2><p>${ok?`+${points} ${gt('points')}`:'Будь внимательнее'}</p></div></div>`}
const fmt=s=>`${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;

function updateControl(target){const p=target.dataset.path;if(!p)return;const v=target.type==='number'||target.type==='range'?+target.value:target.value;let o=project,ks=p.split('.');ks.slice(0,-1).forEach(k=>o=o[k]);o[ks.at(-1)]=v;if(p==='hitItem.size')project.editorLayout.hammer.size=Math.max(10,Math.min(58,v/5));if(p==='characters.0.scale')project.editorLayout.hero.size=14*v;if(p==='characters.2.scale')project.editorLayout.danger.size=14*v;if(p.startsWith('design.hud.')||p==='game.lifeIcon')ui.screen='hud';else if(p==='hitItem.exitAnimation'){ui.tab='characters';ui.screen='game'}else if(p.startsWith('design.screens.'))ui.screen=ks[2];else if(p.startsWith('screens.correct'))ui.screen='correct';else if(p.startsWith('screens.wrong'))ui.screen='wrong';else if(p.startsWith('screens.win'))ui.screen='win';else if(p.startsWith('screens.lose'))ui.screen='lose';else if(p.startsWith('screens.')||p==='meta.title'||p==='meta.subtitle')ui.screen='title';save(false);renderPreview()}
function bind(){if(bind.ready)return;bind.ready=true;
 document.addEventListener('paste',e=>{
   if(embedded||e.defaultPrevented||$('#overlay .dialog'))return;
   const input=$('[data-feature-upload="reward"]');
   if(!input)return;
   const files=Array.from(e.clipboardData?.files||[]).filter(file=>file.type.startsWith('image/'));
   if(!files.length)return;
   e.preventDefault();
   featureUpload(input,files);
 });
 document.addEventListener('pointerdown',unlockAudio,{capture:true,once:true});
 document.addEventListener('click',e=>{const t=e.target.closest('button,[data-upload]');if(!t)return;
  if(t.dataset.windowReset){resetWindowSize(t.dataset.windowReset);return}
  if(t.dataset.featureAction&&featureClick(t))return;
  if(t.dataset.tab){featureStopPreview();ui.tab=t.dataset.tab;if(ui.tab==='game')ui.objectTool=project.playfield.mode==='free'?'free':'holes';if(ui.tab==='characters'&&ui.objectTool!=='danger')ui.objectTool='hero';const map={game:'game',characters:'game',hammer:'game',spawn:'game',questions:'question',screens:project.screens.showTitle?'title':'game'};if(map[ui.tab]){ui.screen=map[ui.tab];ui.question=null}renderPanel();renderPreview();return}
  if(t.dataset.screen){featureStopPreview();ui.screen=t.dataset.screen;ui.question=null;renderPreview();return}if(t.dataset.object){ui.objectTool=t.dataset.object==='holes'&&project.playfield.mode==='free'?'free':t.dataset.object;ui.screen='game';ui.tab=t.dataset.object==='holes'?'game':'characters';render();return}
  if(t.dataset.heroUrl){applyGif(t.dataset.heroUrl,t.dataset.name);return}if(t.dataset.emojiGif){applyGif(t.dataset.emojiGif,t.dataset.name);return}if(t.dataset.bg){project.background.custom=null;set('background.preset',t.dataset.bg);return}if(t.dataset.holeStyle){project.design.holeStyle=t.dataset.holeStyle;save();render();return}
  if(t.dataset.hammerUrl){project.hitItem.image=t.dataset.hammerUrl;delete project.hitItem.toolArtIndex;project.hitItem.name=t.dataset.name;save();render();return}
  if(t.dataset.mode){set('spawnSettings.mode',t.dataset.mode);return}if(t.dataset.toggle){const p=t.dataset.toggle,v=p.split('.').reduce((o,k)=>o[k],project);set(p,!v);return}if(t.dataset.answer){selectAnswer(t.dataset.answer);return}
  if(t.dataset.editQ!==undefined){questionDialog(+t.dataset.editQ);return}if(t.dataset.copyQ!==undefined){project.questions.splice(+t.dataset.copyQ+1,0,{...clone(project.questions[+t.dataset.copyQ]),id:crypto.randomUUID()});save();render();return}if(t.dataset.delQ!==undefined){const deleted=project.questions.splice(+t.dataset.delQ,1)[0];project.playfield.objects.forEach(o=>{if(o.questionId===deleted?.id)o.questionId=null});save();render();return}if(t.dataset.delTimeline!==undefined){project.spawnTimeline.splice(+t.dataset.delTimeline,1);save();render();return}
  if(t.dataset.hammerArt!==undefined){Object.assign(project.hitItem,{toolArtIndex:+t.dataset.hammerArt,name:t.dataset.name});delete project.hitItem.image;save();render();return}if(t.dataset.hit&&ui.testing){hit(t.dataset.hit,e);return}if(t.dataset.action)action(t.dataset.action)
 },true);
 document.addEventListener('input',e=>{if(e.target.dataset.windowSize){updateWindowSize(e.target);return}if(e.target.dataset.path)updateControl(e.target);if(e.target.id==='holes'){project.holes=clone(holeLayouts[e.target.value]);save();render()}},true);
 document.addEventListener('change',e=>{if(e.target.dataset.windowSize){updateWindowSize(e.target,true);return}if(e.target.dataset.featureUpload){featureUpload(e.target);return}if(featureChange(e.target))return;if(e.target.id==='language'){project.meta.language=e.target.value;save();render();return}if(e.target.dataset.path&&e.target.tagName==='SELECT')updateControl(e.target);if(e.target.dataset.upload)upload(e.target,e.target.dataset.upload);if(e.target.dataset.timeline){const [i,k]=e.target.dataset.timeline.split(':');project.spawnTimeline[i][k]=k==='character'?e.target.value:+e.target.value-(k==='hole'?1:0);save();render()}},true);
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey?1:-1)}},true)
}
function action(a){if(a==='test')ui.testing?stopGame():startGame();if(a==='play')startPlaying();if(a==='check')checkAnswer();if(a==='undo')undo(-1);if(a==='redo')undo(1);if(a==='lighten')lightenCode();if(a==='genially')exportDialog();if(a==='download')downloadHTML();if(a==='project')projectDialog();if(a==='sound-test')sound('correct');if(a==='preview-hero-animation'){ui.heroAnimationPreview=!ui.heroAnimationPreview;renderPanel();renderPreview()}if(a==='search-emoji')searchAnimatedEmoji();if(a==='add-gif-url'){const url=$('#gifUrl')?.value.trim();if(!/^https:\/\/.+\.(gif|webp)(\?.*)?$/i.test(url||''))return toast('Укажите прямую HTTPS-ссылку на GIF');applyGif(url,'Своя GIF');}if(a==='add-hole'){project.holes.push({x:50,y:50,size:16});save();render()}if(a==='add-question')questionDialog(-1);if(a==='add-spawn'){project.spawnTimeline.push({time:10,character:'mole',hole:0});save();render()}}
async function searchAnimatedEmoji(){const q=($('#emojiSearch')?.value||'').trim().toLowerCase();ui.emojiLoading=true;ui.emojiError='';renderPanel();try{if(!ui.emojiCatalog.length){const response=await fetch('https://googlefonts.github.io/noto-emoji-animation/data/api.json');if(!response.ok)throw new Error(`Ошибка ${response.status}`);const json=await response.json();ui.emojiCatalog=json.icons||[]}ui.emojiResults=ui.emojiCatalog.filter(x=>!q||[x.name,x.codepoint,...(x.tags||[]),...(x.categories||[])].join(' ').toLowerCase().includes(q)).map(x=>({codepoint:x.codepoint,label:(x.tags?.[0]||x.name).replaceAll(':','').replaceAll('-',' ')})).slice(0,48);if(!ui.emojiResults.length)ui.emojiError='Ничего не найдено. Попробуйте запрос на английском.'}catch(error){ui.emojiError=`Каталог не загрузился: ${error.message}`}finally{ui.emojiLoading=false;renderPanel()}}
function applyGif(url,name){const target=ui.objectTool==='danger'?(project.characters.find(c=>c.kind==='danger')||project.characters[2]):project.characters[0];target.image=url;target.name=name||target.name;delete target.artIndex;delete target.toolArtIndex;if(ui.objectTool==='hero')ui.heroAnimationPreview=false;save();render();toast('Персонаж выбран и показан статично')}
let compactExports=false;
async function lightenCode(){try{const student=studentSnapshot(project),normal=plainPayload(student),compact=await encodeCompactPayload(student);if(!compact){toast('Этот браузер не поддерживает сжатие кода. Проект не изменён.');return}compactExports=compact.length<normal.length;const percent=Math.max(0,Math.round((1-compact.length/normal.length)*100));toast(compactExports?`Код Genially станет легче на ${percent}% (${Math.ceil(compact.length/1024)} КБ). Медиа сохранены.`:'Код уже компактный. Медиа сохранены.')}catch{toast('Не удалось сжать код. Проект не изменён.')}}
function undo(dir){const n=historyIndex+dir;if(n<0||n>=history.length)return;historyIndex=n;project=clone(history[n]);normalizeFeatureProject(project);featureStopPreview();save(false);render()}
function imageField(name,image){
  return `<div class="image-field" tabindex="0" id="${name}Image">
    <span class="label">${name==='question'?'Картинка к заданию':'Картинка вместо значка'}</span>
    <div class="image-actions">
      <img alt="Предпросмотр картинки" ${image?`src="${esc(image)}"`:'hidden'}>
      <input hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif">
      <button type="button" class="upload">${image?'Заменить':'＋ Добавить картинку'}</button>
      <button type="button" class="mini" ${image?'':'hidden'}>Удалить</button>
    </div>
    <small>PNG, JPG, WebP или GIF · ${name==='question'?'Вставка из буфера —':'Для вставки нажмите здесь, затем'} Ctrl+V или ⌘V</small>
  </div>`;
}

function bindImageField(name,onChange){
  const field=$('#'+name+'Image'),file=field.querySelector('input'),preview=field.querySelector('img');
  const choose=field.querySelector('.upload'),remove=field.querySelector('.mini');
  const dialog=field.closest('.dialog'),saveButton=dialog?.querySelector('#saveQ');
  function update(image){
    if(image)preview.src=image;
    else preview.removeAttribute('src');
    preview.hidden=remove.hidden=!image;
    choose.textContent=image?'Заменить':'＋ Добавить картинку';
    onChange(image);
  }
  async function load(file){
    if(!file||choose.disabled)return;
    if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type))return toast('Нужен PNG, JPG, WebP или GIF');
    choose.disabled=remove.disabled=true;
    if(saveButton)saveButton.disabled=true;
    const label=choose.textContent;
    choose.textContent='Загрузка…';
    try{
      const data=await compressImage(file,1200);
      if(field.isConnected)update(data);
    }catch{
      choose.textContent=label;
      toast('Не удалось прочитать картинку');
    }finally{
      choose.disabled=remove.disabled=false;
      if(saveButton)saveButton.disabled=false;
    }
  }
  choose.onclick=()=>file.click();
  remove.onclick=()=>update(null);
  file.onchange=()=>{load(file.files[0]);file.value=''};
  const pasteTarget=dialog||field.closest('.card');
  pasteTarget.onpaste=e=>{
    const image=Array.from(e.clipboardData.files).find(f=>f.type.startsWith('image/'));
    if(image){e.preventDefault();load(image)}
  };
}

function gameImage(src){
  return src?`<img class="game-image" src="${esc(src)}" alt="">`:'';
}

async function upload(input,type){const file=input.files[0];if(!file)return;if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type))return toast('Нужен PNG, JPG, WebP или GIF');toast(file.type==='image/gif'?'GIF сохраняется с анимацией':'Сжимаю изображение…');const data=await compressImage(file,type==='background'?1600:600);if(type==='background')project.background.custom=data;else if(type==='hammer')project.hitItem.image=data;else{const target=ui.objectTool==='danger'?(project.characters.find(c=>c.kind==='danger')||project.characters[2]):project.characters[0];target.image=data;target.name=file.name;delete target.artIndex;delete target.toolArtIndex;if(ui.objectTool==='hero')ui.heroAnimationPreview=false}save();render();toast(type==='character'?'Персонаж загружен и выбран':'Изображение оптимизировано')}
async function compressImage(file,maxSize,preserveWebP=false){
  const data=await blobDataURL(file);
  const img=new Image();
  await new Promise((resolve,reject)=>{
    img.onload=resolve;
    img.onerror=()=>reject(Error('Не удалось прочитать изображение. Проверьте файл.'));
    img.src=data;
  });
  if(file.type==='image/gif'||(preserveWebP&&file.type==='image/webp'))return data;
  const ratio=Math.min(1,maxSize/Math.max(img.width,img.height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.width*ratio));
  canvas.height=Math.max(1,Math.round(img.height*ratio));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const result=canvas.toDataURL('image/webp',.78);
  if(!result.startsWith('data:image/'))throw Error('Не удалось обработать картинку. Выберите файл меньшего размера.');
  return result;
}
function bindStageDrag(){document.querySelectorAll('[data-hole-delete]').forEach(b=>b.onclick=e=>{e.stopPropagation();if(project.holes.length<=1)return toast('Нужна хотя бы одна лунка');project.holes.splice(+b.dataset.holeDelete,1);save();render()});document.querySelectorAll('.hole.edit').forEach(el=>el.onpointerdown=e=>{if(e.target.closest('[data-hole-delete]'))return;const i=+el.dataset.hole,stage=$('#stage'),h=project.holes[i],resize=!!e.target.closest('[data-hole-resize]'),r=stage.getBoundingClientRect(),sx=e.clientX,start={...h};e.preventDefault();el.setPointerCapture(e.pointerId);el.onpointermove=ev=>{if(resize){h.size=Math.max(8,Math.min(32,(start.size||16)+(ev.clientX-sx)/r.width*100));el.style.width=h.size+'%'}else{h.x=Math.max(4,Math.min(96,(ev.clientX-r.left)/r.width*100));h.y=Math.max(12,Math.min(94,(ev.clientY-r.top)/r.height*100));el.style.left=h.x+'%';el.style.top=h.y+'%'}};el.onpointerup=()=>{save();renderPreview()}})}
// The same draggable tool is used in all three field modes. Pointer capture
// keeps the drag stable when the cursor moves outside the tool or stage.
function bindHammerControl(){
  const hammer=$('[data-hammer-control]'),stage=$('#stage');
  if(!hammer||!stage||!ui.testing||ui.gameState!=='PLAYING')return;
  let pointer=null,startX=0,startY=0,moved=false;
  const release=()=>{const id=pointer;pointer=null;ui.hammerHeld=false;hammer.classList.remove('held');if(id!==null&&hammer.hasPointerCapture?.(id))hammer.releasePointerCapture(id)};
  // A pickup or cursor movement is never a strike. Only a genuine drag that
  // ends on a live target can strike; tiny pickup jitter is ignored.
  const move=e=>{
    if(pointer!==e.pointerId||ui.gameState!=='PLAYING')return;
    if(!moved&&Math.hypot(e.clientX-startX,e.clientY-startY)<6)return;
    moved=true;
    const r=stage.getBoundingClientRect();
    ui.hammerCursor={x:Math.max(3,Math.min(97,(e.clientX-r.left)/r.width*100)),y:Math.max(8,Math.min(97,(e.clientY-r.top)/r.height*100))};
    hammer.style.left=ui.hammerCursor.x+'%';hammer.style.top=ui.hammerCursor.y+'%';
  };
  const dropTarget=e=>{
    const r=stage.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)return null;
    // No proximity padding: releasing next to a target is a harmless drop.
    // Prefer the nearest centre when the actual target bounds overlap.
    return [...stage.querySelectorAll('[data-hit]')].map(el=>{
      const b=el.getBoundingClientRect(),inside=e.clientX>=b.left&&e.clientX<=b.right&&e.clientY>=b.top&&e.clientY<=b.bottom;
      return {el,inside,center:Math.hypot(e.clientX-(b.left+b.right)/2,e.clientY-(b.top+b.bottom)/2)};
    }).filter(t=>t.inside).sort((a,b)=>a.center-b.center)[0]?.el||null;
  };
  hammer.onpointerdown=e=>{
    if(pointer!==null||e.button!==0||ui.gameState!=='PLAYING')return;
    e.preventDefault();pointer=e.pointerId;startX=e.clientX;startY=e.clientY;moved=false;ui.hammerHeld=true;hammer.classList.add('held');hammer.setPointerCapture(pointer);
  };
  hammer.onpointermove=move;
  hammer.onpointerup=e=>{
    if(pointer!==e.pointerId)return;
    e.preventDefault();move(e);
    const target=moved&&ui.gameState==='PLAYING'?dropTarget(e):null;
    release();
    if(target)hit(target.dataset.hit,e);
    // Expired targets may have been visible while pointer capture prevented a
    // stage repaint. A missed or cancelled drop resumes the ordinary stage.
    if(ui.gameState==='PLAYING')renderPreview();
  };
  hammer.onpointercancel=e=>{if(pointer!==e.pointerId)return;release();renderPreview()};
  hammer.onlostpointercapture=()=>{if(pointer!==null){release();renderPreview()}};
}
function bindSelectionControl(){const box=document.querySelector('[data-selection]'),stage=$('#stage');if(!box||!stage)return;box.onpointerdown=e=>{e.preventDefault();const kind=box.dataset.selection,p=project.editorLayout[kind],resize=!!e.target.closest('[data-resize]'),r=stage.getBoundingClientRect(),sx=e.clientX,sy=e.clientY,start={...p};box.setPointerCapture(e.pointerId);box.onpointermove=ev=>{if(resize){p.size=Math.max(6,Math.min(58,start.size+(ev.clientX-sx)/r.width*100));box.style.width=p.size+'%';if(kind==='hammer')project.hitItem.size=Math.round(p.size*5);if(kind==='hero')project.characters[0].scale=+(p.size/14).toFixed(2);if(kind==='danger')(project.characters.find(c=>c.kind==='danger')||project.characters[2]).scale=+(p.size/14).toFixed(2)}else{p.x=Math.max(3,Math.min(97,start.x+(ev.clientX-sx)/r.width*100));p.y=Math.max(5,Math.min(95,start.y+(ev.clientY-sy)/r.height*100));box.style.left=p.x+'%';box.style.top=p.y+'%'}};box.onpointerup=()=>{if(kind==='hero'||kind==='danger'){const nearest=project.holes.reduce((best,h)=>Math.hypot(h.x-p.x,h.y-p.y)<Math.hypot(best.x-p.x,best.y-p.y)?h:best,project.holes[0]);project.objectOffsets[kind]={x:+(p.x-nearest.x).toFixed(3),y:+(p.y-nearest.y).toFixed(3)}}save();renderPreview()}}}

function resetPlayState(){
  ui.active=[];ui.question=null;ui.selected=[];ui.pendingHit=null;ui.reward=null;ui.opened=Object.create(null);ui.rewardCount=0;ui.rewardIndex=0;ui.freeQuestions=Object.create(null);ui.hammer=null;ui.fx=null;ui.hammerHeld=false;ui.questionsAnswered=0;
}
function startGame(){featureStopPreview();clearTimers();if(!project.screens.showTitle)return startPlaying();ui.testing=true;ui.screen='title';ui.gameState='TITLE';ui.score=0;ui.lives=project.game.lives;ui.time=project.game.duration;resetPlayState();renderPreview()}
function stopGame(){clearTimers();ui.testing=false;ui.gameState='TITLE';ui.screen='game';resetPlayState();renderPreview()}
function shuffledQuestions(){const list=project.questions.slice();for(let i=list.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[list[i],list[j]]=[list[j],list[i]]}return list}
function nextQuestion(){return ui.questionQueue.shift()||null}
function assignFreeQuestions(){
  // Give unassigned objects a stable shuffled question, reusing the bank only if necessary.
  const list=shuffledQuestions(),assigned=new Set(freeObjects().map(o=>o.questionId).filter(Boolean)),unassigned=list.filter(q=>!assigned.has(q.id));let n=0;
  freeObjects().forEach(o=>{ui.freeQuestions[o.id]=project.questions.find(q=>q.id===o.questionId)||unassigned[n++]||list[(n-1)%list.length]||null});
}
function startPlaying(){
  featureStopPreview();clearTimers();unlockAudio();sound('spawn');ui.testing=true;ui.screen='game';ui.gameState='PLAYING';ui.score=0;ui.lives=project.game.lives;ui.time=project.game.duration;resetPlayState();ui.hammerCursor={x:featureClamp(project.editorLayout.hammer.x,3,97,88),y:featureClamp(project.editorLayout.hammer.y,8,97,82)};ui.questionQueue=shuffledQuestions();
  if(fieldMode()==='free'){
    assignFreeQuestions();
    if(!freeObjects().length||!project.questions.length){if(!embedded)toast('Добавьте предметы и задания, чтобы начать игру');return finish(true)}
  }
  countdown=setInterval(()=>{
    if(ui.gameState==='QUESTION'&&fieldMode()==='free'&&!project.game.pauseDuringQuestion){ui.time--;if(ui.time<=0)return finish(true,'timeout');updateRuntimeHud();return}
    if(ui.gameState!=='PLAYING')return;
    ui.time--;
    if(ui.time<=0){if(fieldMode()==='free')return finish(true,'timeout');else if(ui.questionsAnswered<project.questions.length)ui.time=Math.max(15,Math.ceil(project.questions.length*3));else return finish(false)}
    // Keep active targets, the cursor and reward animations alive rather than replacing DOM each second.
    updateRuntimeHud();
  },1000);
  if(fieldMode()!=='free')scheduleSpawn();renderPreview();
}
function updateRuntimeHud(){const hud=$('.game-hud');if(!hud)return;let n=0;if(project.game.showTimer&&hud.children[n])hud.children[n++].textContent='⏱ '+fmt(ui.time);if(project.game.showScore&&hud.children[n])hud.children[n++].textContent='⭐ '+ui.score;if(project.game.showLives&&hud.children[n])hud.children[n].textContent=project.game.lifeIcon+' '+ui.lives}
const playTimeouts=new Set();
function later(fn,ms){const id=setTimeout(()=>{playTimeouts.delete(id);fn()},Math.max(0,+ms||0));playTimeouts.add(id);return id}
function scheduleSpawn(){
  if(!ui.testing||['WIN','LOSE'].includes(ui.gameState)||fieldMode()==='free')return;
  if(project.spawnSettings.mode==='timeline'){project.spawnTimeline.forEach(e=>{const queued=()=>{if(ui.gameState==='PLAYING')spawn(e.hole,e.character);else if(!['WIN','LOSE','TITLE'].includes(ui.gameState))later(queued,250)};later(queued,e.time*1000)});return}
  const tick=()=>{if(ui.gameState==='PLAYING')spawn();spawnTimer=later(tick,rand(project.spawnSettings.minInterval,project.spawnSettings.maxInterval))};tick();
}
function spawn(hole=Math.floor(Math.random()*project.holes.length),char){
  if(ui.gameState!=='PLAYING'||fieldMode()==='free')return;
  if(!project.holes[hole])hole=Math.floor(Math.random()*project.holes.length);
  if(!project.holes[hole]||ui.active.length>=project.spawnSettings.maxActive||ui.active.some(a=>a.hole===hole))return;
  const hero=project.characters.find(c=>c.kind==='normal')||project.characters[0],danger=project.characters.find(c=>c.kind==='danger');char=char||(danger&&Math.random()<.18?danger.id:hero.id);
  if(!project.characters.some(c=>c.id===char))char=hero.id;
  const a={id:Date.now()+Math.random(),hole,char,hit:false};ui.active.push(a);sound('spawn');if(!ui.hammerHeld)renderPreview();
  later(()=>{if(a.hit)return;ui.active=ui.active.filter(x=>x.id!==a.id);if(ui.gameState==='PLAYING'&&!ui.hammerHeld)renderPreview()},project.spawnSettings.visibleFor);
}
function hit(id,e){
  if(!ui.testing||ui.gameState!=='PLAYING'||ui.pendingHit||ui.question||ui.reward)return;
  const free=fieldMode()==='free',obj=free?freeObjects().find(o=>String(o.id)===String(id)):null;
  if(free&&(!obj||ui.opened[obj.id]))return;
  const a=!free?ui.active.find(x=>String(x.id)===String(id)):null;if(!free&&(!a||a.hit))return;
  const c=free?null:project.characters.find(x=>x.id===a.char),h=free?obj:project.holes[a.hole];if(!h||(!free&&!c))return;
  const normal=free||c.kind==='normal',kind=c?.kind==='danger'?'danger':'hero',off=free?{x:0,y:0}:project.objectOffsets[kind]||{x:0,y:0};
  const q=normal?(free?ui.freeQuestions[obj.id]:nextQuestion()):null;if(normal&&!q)return;
  const size=free?obj.size:project.editorLayout[kind]?.size||14,delta=c?.kind==='danger'?-Math.abs(c.points||10):c?.kind==='bonus'?(+c.points||0):0;
  ui.pendingHit={id:a?.id,object:obj,question:q,x:h.x+off.x,y:h.y+off.y,size};ui.gameState='HIT';
  const {x,y}=ui.pendingHit;
  if(a)a.hit=true;sound('hit');ui.hammer={x,y};ui.fx={x,y,text:delta?(delta>0?'+':'')+delta:''};ui.score=Math.max(0,ui.score+delta);
  if(c?.kind==='danger'){ui.lives--;sound('wrong')}renderPreview();
  later(()=>{ui.hammer=null;ui.fx=null;if(a)ui.active=ui.active.filter(x=>x.id!==a.id);
    if(ui.lives<=0)return finish(true);
    if(q){ui.question=q;ui.selected=[];ui.gameState='QUESTION'}
    else{ui.pendingHit=null;ui.gameState='PLAYING'}
    renderPreview();
  },project.hitItem.duration);
}
function selectAnswer(v){const q=ui.question;if(!q)return;const scrollTop=$('.question-card')?.scrollTop||0;if(q.type==='single')ui.selected=[v];else if(q.type==='multiple')ui.selected=ui.selected.includes(v)?ui.selected.filter(x=>x!==v):[...ui.selected,v];else if(q.type==='order')ui.selected=ui.selected.includes(v)?ui.selected.filter(x=>x!==v):[...ui.selected,v];renderPreview();const card=$('.question-card');if(card)card.scrollTop=scrollTop}
function pickReward(pending){
  if(!pending)return null;
  const cfg=rewardConfig(pending.object);if(!cfg)return null;
  const images=cfg.images.filter(Boolean),perObject=!!pending.object?.reward,index=cfg.selection==='random'?Math.floor(Math.random()*images.length):perObject?0:ui.rewardIndex++%images.length;
  return rewardAt(pending,cfg,images[index]);
}
function rewardAt(pending,cfg,image){
  const duration=Math.max(100,Math.min(15000,+cfg.duration||1500)),effect=['hatch','rise','flash','fly','transform','fade'].includes(cfg.effect)?cfg.effect:'rise';
  return {image,duration,effect,x:Math.max(0,Math.min(100,pending.x+(+cfg.offsetX||0))),y:Math.max(0,Math.min(100,pending.y+(+cfg.offsetY||0))),size:Math.max(2,Math.min(100,pending.size*(+cfg.scale||1))),sound:cfg.sound!==false,counter:!!cfg.counter};
}
function completeHit(ok,reward){
  const pending=ui.pendingHit;
  if(ok&&pending?.object){const obj=pending.object;ui.opened[obj.id]={image:reward?.image||obj.image,position:reward?'left:'+reward.x+'%;top:'+reward.y+'%;width:'+reward.size+'%':''}}
  ui.reward=null;ui.pendingHit=null;
  if(ui.lives<=0)return finish(true);
  if(fieldMode()==='free'){
    if(freeObjects().every(obj=>!!ui.opened[obj.id]))return finish(false)
  }else if(ui.questionsAnswered>=project.questions.length)return finish(false);
  ui.screen='game';ui.gameState='PLAYING';renderPreview();
}
function showReward(reward){
  ui.reward=reward;ui.screen='game';ui.gameState='REWARD';if(reward.counter)ui.rewardCount++;if(reward.sound)sound('reward');
  renderPreview();later(()=>completeHit(true,reward),reward.duration);
}
function checkAnswer(){
  const q=ui.question;if(!q||ui.gameState!=='QUESTION')return;
  let a=q.type==='input'?($('#answerInput')?.value||'').trim().toLowerCase():ui.selected;
  let ok=q.type==='input'?q.correct.some(x=>x.toLowerCase()===a):q.correct.length===a.length&&q.correct.every((x,i)=>q.type==='order'?x===a[i]:a.includes(x));
  ui.lastQuestionPoints=ok?Math.max(0,+q.points||0):0;if(ok)ui.score+=ui.lastQuestionPoints;else ui.lives--;
  ui.questionsAnswered++;ui.question=null;ui.selected=[];
  const reward=ok?pickReward(ui.pendingHit):null;
  if(!reward?.sound)sound(ok?'correct':'wrong');
  if(reward)return showReward(reward);
  ui.screen=ok?'correct':'wrong';ui.gameState='FEEDBACK';renderPreview();
  later(()=>completeHit(ok,null),900);
}
function finish(lose=false,reason=''){clearTimers();sound(lose?'lose':'win');ui.gameState=lose?'LOSE':'WIN';ui.screen=lose?(reason==='timeout'?'timeout':'lose'):'win';ui.active=[];ui.question=null;ui.pendingHit=null;ui.reward=null;ui.hammer=null;ui.fx=null;ui.hammerHeld=false;renderPreview()}
let audioContext;
function unlockAudio(){try{audioContext ||= new (window.AudioContext||window.webkitAudioContext)();if(audioContext.state==='suspended')audioContext.resume()}catch{}}
function sound(type){if(!project.sounds.enabled||project.sounds[type]===false)return;try{audioContext ||= new (window.AudioContext||window.webkitAudioContext)();const o=audioContext.createOscillator(),g=audioContext.createGain(),now=audioContext.currentTime,notes={spawn:[520,.08],hit:[150,.12],correct:[740,.2],wrong:[110,.25],win:[880,.45],lose:[90,.45],reward:[960,.32]},[hz,len]=notes[type]||notes.hit;o.type=type==='hit'?'square':'sine';o.frequency.setValueAtTime(hz,now);if(type==='correct'||type==='win'||type==='reward')o.frequency.exponentialRampToValueAtTime(hz*1.6,now+len);g.gain.setValueAtTime(Math.max(.001,project.sounds.volume*.16),now);g.gain.exponentialRampToValueAtTime(.001,now+len);o.connect(g).connect(audioContext.destination);o.start(now);o.stop(now+len)}catch{}}
function clearTimers(){clearInterval(countdown);clearTimeout(spawnTimer);for(const id of playTimeouts)clearTimeout(id);playTimeouts.clear()}const rand=(a,b)=>Math.round(a+Math.random()*(b-a));

function questionDialog(i){const q=i>=0?clone(project.questions[i]):{id:crypto.randomUUID(),type:'single',text:'Новый вопрос',options:['Вариант 1','Вариант 2'],correct:['Вариант 1'],points:20};$('#overlay').innerHTML=`<div class="modal-layer"><div class="dialog"><div class="dialog-head"><h2>${i>=0?'Редактировать':'Новое'} задание</h2><button class="mini" data-close>×</button></div><label class="field"><span>Тип задания</span><select id="qtype"><option value="input" ${q.type==='input'?'selected':''}>Ввод ответа</option><option value="single" ${q.type==='single'?'selected':''}>Один ответ</option><option value="multiple" ${q.type==='multiple'?'selected':''}>Несколько ответов</option><option value="order" ${q.type==='order'?'selected':''}>Порядок</option></select></label><label class="field"><span>Вопрос или формула</span><textarea id="qtext">${esc(q.text)}</textarea></label><div class="math-live-preview" id="qmathpreview"></div>${imageField('question',q.image)}<label class="field"><span>Варианты через новую строку</span><textarea id="qoptions">${esc(q.options.join('\n'))}</textarea></label><label class="field"><span>Правильные ответы через новую строку</span><textarea id="qcorrect">${esc(q.correct.join('\n'))}</textarea></label><label class="field"><span>Очки</span><input type="number" id="qpoints" value="${q.points}"></label><button class="btn primary" id="saveQ">Сохранить задание</button></div></div>`;document.querySelector('[data-close]').onclick=()=>$('#overlay').innerHTML='';
 bindImageField('question',image=>{q.image=image});
 $('#qtext').focus({preventScroll:true});
 const updateMathPreview=()=>{const preview=$('#qmathpreview');if(!preview)return;preview.textContent=$('#qtext').value;queueMath(preview)};$('#qtext').addEventListener('input',updateMathPreview);updateMathPreview();$('#saveQ').onclick=()=>{q.type=$('#qtype').value;q.text=$('#qtext').value;q.options=$('#qoptions').value.split('\n').map(x=>x.trim()).filter(Boolean);q.correct=$('#qcorrect').value.split('\n').map(x=>x.trim()).filter(Boolean);q.points=+$('#qpoints').value;if(i>=0)project.questions[i]=q;else project.questions.push(q);
 if(!ui.testing){ui.previewQuestionId=q.id;ui.selected=[];ui.screen='question'}
 $('#overlay').innerHTML='';save();render()}}
function projectDialog(){$('#overlay').innerHTML=`<div class="modal-layer"><div class="dialog"><div class="dialog-head"><h2>Проект</h2><button class="mini" data-close>×</button></div><div class="row"><button class="btn" id="newP">Новый проект</button><button class="btn" id="exportJ">Экспорт JSON</button><label class="btn" style="text-align:center">Импорт JSON<input hidden type="file" id="importJ" accept="application/json"></label></div></div></div>`;$('[data-close]').onclick=()=>$('#overlay').innerHTML='';$('#newP').onclick=()=>{project=clone(defaultProject);normalizeFeatureProject(project);featureStopPreview();ui.screen='title';save();render()};$('#exportJ').onclick=()=>downloadBlob(JSON.stringify(project,null,2),'bei-krota-project.json','application/json');$('#importJ').onchange=e=>{const r=new FileReader;r.onload=()=>{try{project=JSON.parse(r.result);normalizeFeatureProject(project);featureStopPreview();project.screens={...defaultProject.screens,...project.screens};ui.screen=project.screens.showTitle?'title':'game';save();render()}catch{toast('Не удалось прочитать проект')}};r.readAsText(e.target.files[0])}}
async function exportDialog(){const student=studentSnapshot(project),compact=compactExports?await encodeCompactPayload(student):null,payload=compact||plainPayload(student),gameUrl=`https://galmizmaria-beep.github.io/krot/?mode=game&v=${BUILD_VERSION}#${compact?'z':'p'}=${payload}`,code=`<iframe src="${gameUrl}" frameborder="0" allow="autoplay; fullscreen" style="display:block;width:100%;height:100%;min-height:100%;border:0;margin:0;padding:0;overflow:hidden;"></iframe>`;$('#overlay').innerHTML=`<div class="modal-layer"><div class="dialog"><div class="dialog-head"><h2>${t('genially')}</h2><button class="mini" data-close>×</button></div><p class="label">Код скрыт и готов. Вставьте его в новый HTML-блок Genially и растяните блок на весь слайд.</p><div class="code-ready">✓ Код Genially готов к копированию</div><div class="row" style="margin-top:12px"><button class="btn primary" id="copyCode">Копировать код</button><button class="btn" id="previewCode">Предпросмотр</button><button class="btn" id="downGame">${t('download')}</button></div></div></div>`;$('[data-close]').onclick=()=>$('#overlay').innerHTML='';$('#copyCode').onclick=()=>navigator.clipboard.writeText(code).then(()=>toast('Код Genially скопирован'));$('#previewCode').onclick=()=>window.open(gameUrl,'_blank');$('#downGame').onclick=downloadHTML}
function resumeDialog(){if(!savedRaw||embedded)return;$('#overlay').innerHTML=`<div class="modal-layer"><div class="dialog resume-dialog"><h2>Найдено автосохранение</h2><p>Продолжить работу с последними изменениями?</p><div class="row"><button class="btn primary" id="continueSaved">Продолжить дальше</button><button class="btn pink" id="deleteSaved">Удалить</button></div></div></div>`;$('#continueSaved').onclick=()=>{$('#overlay').innerHTML='';toast('Последние изменения восстановлены')};$('#deleteSaved').onclick=()=>deleteAutosave().catch(()=>toast('Не удалось удалить автосохранение'))}
// The player export reuses this exact built module, not a second implementation.
function bytesBase64(bytes){let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(s)}
function base64Bytes(text){const raw=atob(text),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return bytes}
function studentSnapshot(data){
  const p=clone(data),mode=p.playfield?.mode||'holes';
  if(mode==='free'){
    // Free targets use their own artwork; the old characters are inactive except for
    // the title mascot. Do not fetch an obsolete remote GIF when exporting this mode.
    p.characters=(p.characters||[]).map((c,i)=>i===0&&p.screens.showTitle?c:{...c,image:null});
  }else if(p.playfield)p.playfield.objects=[];
  p.assets=[];
  return p
}
function plainPayload(data){return bytesBase64(new TextEncoder().encode(JSON.stringify(data)))}
function packMedia(project){const media=[],ids=new Map();function pack(value){if(typeof value==='string'&&value.startsWith('data:')&&value.length>128){if(!ids.has(value)){ids.set(value,media.length);media.push(value)}return {$krotMedia:ids.get(value)}}if(Array.isArray(value))return value.map(pack);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,pack(v)]));return value}return {$krotPacked:1,media,project:pack(project)}}
function unpackMedia(value){if(value?.$krotPacked!==1)return value;function unpack(v){if(v&&typeof v==='object'&&Object.keys(v).length===1&&Number.isInteger(v.$krotMedia))return value.media[v.$krotMedia];if(Array.isArray(v))return v.map(unpack);if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,unpack(x)]));return v}return unpack(value.project)}

async function encodeCompactPayload(data){if(typeof CompressionStream!=='function')return null;const zipped=await new Response(new Blob([JSON.stringify(packMedia(data))]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();return bytesBase64(new Uint8Array(zipped))}
async function decodeCompactPayload(payload){try{if(typeof DecompressionStream!=='function')throw Error('Сжатие не поддерживается');const text=await new Response(new Blob([base64Bytes(payload)]).stream().pipeThrough(new DecompressionStream('gzip'))).text();return unpackMedia(JSON.parse(text))}catch(e){if(window.KROT_PLAYER||new URLSearchParams(location.search).get('mode')==='game'){document.body.textContent='Не удалось открыть сжатый проект. Откройте игру в современном браузере или экспортируйте несжатый код.';throw e}return null}}
const safeScriptJSON=data=>JSON.stringify(data).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
function blobDataURL(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob)})}
function mediaMime(url){const ext=url.split(/[?#]/)[0].split('.').pop().toLowerCase();return({'png':'image/png','gif':'image/gif','webp':'image/webp','jpg':'image/jpeg','jpeg':'image/jpeg','svg':'image/svg+xml','avif':'image/avif'})[ext]||''}
async function embedMedia(url,cache){
  if(typeof url!=='string'||!url||url.startsWith('data:'))return url;
  if(cache.has(url))return cache.get(url);
  const task=(async()=>{const stock=url.match(/^https:\/\/raw\.githubusercontent\.com\/galmizmaria-beep\/krot\/[^/]+\/(assets\/[^?#]+)$/),sources=stock&&location.protocol!=='file:'?[new URL(stock[1],location.href).href,url]:[url];
    let last;for(const src of sources){try{const response=await fetch(src);if(!response.ok)throw Error(String(response.status));let blob=await response.blob();const mime=blob.type.split(';')[0];if(!mime.startsWith('image/')){if(mime.startsWith('text/')||mime==='application/json')throw Error('Не изображение');const fallback=mediaMime(url);if(!fallback)throw Error('Не изображение');blob=new Blob([blob],{type:fallback})}return await blobDataURL(blob)}catch(error){last=error}}
    throw Error('Не удалось встроить изображение: '+url, {cause:last})})();cache.set(url,task);return task
}
async function inlineProjectMedia(value,cache,key=''){
  if(Array.isArray(value))return Promise.all(value.map(x=>inlineProjectMedia(x,cache,key)));
  if(value&&typeof value==='object'){const entries=await Promise.all(Object.entries(value).map(async([k,v])=>[k,await inlineProjectMedia(v,cache,k)]));return Object.fromEntries(entries)}
  if(typeof value==='string'&&(/^(https?:|blob:)/i.test(value))&&/^(custom|image|images|.*Image|src|url)$/i.test(key))return embedMedia(value,cache);
  return value
}
async function exportStockArt(p,cache){
  const out={backgrounds:{},holes:{}},jobs=[],take=(target,key,url)=>{if(url)jobs.push(embedMedia(url,cache).then(value=>{target[key]=value}))};
  if(!p.background?.custom)take(out.backgrounds,p.background?.preset,ART.backgrounds?.[p.background?.preset]);
  if(!p.playfield||p.playfield.mode==='holes')take(out.holes,p.design.holeStyle,ART.holes?.[p.design.holeStyle]);
  const chars=p.playfield?.mode==='free'?(p.screens.showTitle?(p.characters||[]).slice(0,1):[]):p.characters||[];
  if(chars.some(c=>!c.image&&c.id==='mole'))take(out,'premiumMole',ART.premiumMole);
  if(!p.hitItem?.image)take(out,'premiumHammer',ART.premiumHammer);
  if(chars.some(c=>!c.image&&c.toolArtIndex!==undefined)||(!p.hitItem?.image&&!ART.premiumHammer))take(out,'tools',ART.tools);
  if(chars.some(c=>!c.image&&c.artIndex!==undefined&&c.id!=='mole'))take(out,'characters',ART.characters);
  await Promise.all(jobs);return out
}
function exportRuntimeText(){const script=document.getElementById('krot-runtime'),marker='// KROT_RUNTIME_START',text=script?.textContent||'',index=text.indexOf(marker);if(index<0)throw Error('Сборка редактора не содержит игрового модуля. Откройте актуальную версию редактора.');return text.slice(index+marker.length)}
async function generateHTML(){
  const snapshot=studentSnapshot(project),cache=new Map(),runtime=exportRuntimeText(),styles=document.getElementById('krot-styles')?.textContent;
  if(!styles)throw Error('Не найдены стили игрового модуля.');
  const [data,art]=await Promise.all([inlineProjectMedia(snapshot,cache),exportStockArt(snapshot,cache)]);
  // Nothing in the project is changed by export. The only optional network dependency is math typesetting.
  const compressed=compactExports?await encodeCompactPayload(data):null,compact=compressed&&compressed.length<safeScriptJSON(data).length?compressed:null;
  const setup=compact?`window.KROT_PLAYER=true;window.KROT_EMBEDDED_PROJECT=await decodeCompactPayload(${safeScriptJSON(compact)});`:`window.KROT_PLAYER=true;window.KROT_EMBEDDED_PROJECT=${safeScriptJSON(data)};`;
  const config=`window.GAME_ART=${safeScriptJSON(art)};`;
  const hasMath=(data.questions||[]).some(q=>[q.text,...(q.options||[])].some(x=>typeof x==='string'&&x.includes('$')));
  const math=hasMath?`<script>window.MathJax={tex:{inlineMath:[["$","$"]],displayMath:[["$$","$$"]]},svg:{fontCache:"global"},startup:{typeset:false}}<\/script><script id="mathjax-script" defer src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg.js"><\/script>`:'';
  return `<!doctype html><html lang="${esc(data.meta.language||'ru')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(data.meta.title)}</title><style id="krot-styles">${styles}</style>${math}</head><body><div id="app"></div><script type="module" id="krot-runtime">${config}${setup}\n// KROT_RUNTIME_START\n${runtime}<\/script></body></html>`
}
let downloadingHTML=false;
async function downloadHTML(){if(downloadingHTML)return;downloadingHTML=true;toast('Готовлю автономную игру…');try{const html=await generateHTML();downloadBlob(html,'bei-krota-game.html','text/html');toast('HTML готов. Все изображения встроены.')}catch(error){toast(error.message||'Не удалось экспортировать HTML.');console.error(error)}finally{downloadingHTML=false}}
function downloadBlob(content,name,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function toast(msg){const t=document.createElement('div');t.className='toast';t.textContent=msg;document.body.append(t);setTimeout(()=>t.remove(),1800)}

render();
resumeDialog();
if(embedded)startGame();
