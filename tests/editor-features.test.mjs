import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {defaultProject} from '../src/defaults.js';

const content=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
// Helpers are concatenated into generated public single-file editor by build-single.sh.
const helpers=content.slice(content.indexOf('function featureRewardDefaults()'),content.indexOf('const FEATURE_EFFECTS='));
const context=vm.createContext({crypto:webcrypto,defaultProject,clone:obj=>JSON.parse(JSON.stringify(obj))});
vm.runInContext(helpers,context);
const normalize=p=>{context.p=p;vm.runInContext('normalizeFeatureProject(p)',context);return p};
const clone=p=>JSON.parse(JSON.stringify(p));

test('Legacy project opens with unchanged mechanics, disabled reward and original hole geometry',()=>{
  const data=clone(defaultProject);delete data.playfield;delete data.hitItem.reward;
  const before=clone(data.holes);const image='data:image/png;base64,abc';data.characters[0].image=image;
  normalize(data);
  assert.equal(data.playfield.mode,'holes');
  assert.equal(data.playfield.objects.length,0);
  assert.equal(data.hitItem.reward.enabled,false);
  assert.equal(data.hitItem.reward.images.length,0);
  assert.deepEqual(data.holes,before);
  assert.equal(data.characters[0].image,image);
});

test('Normalize preserves authored animation bytes, free-field coordinates and independent override',()=>{
  const data=clone(defaultProject),gif='data:image/gif;base64,example';
  data.hitItem.reward={enabled:true,images:[gif],selection:'random',effect:'hatch',duration:2100,scale:2,offsetX:4,offsetY:-6,counter:true};
  data.playfield={mode:'free',objects:[{id:'one',name:'Яйцо',image:gif,x:22.3,y:45.7,size:20,questionId:'q2',after:'keep',reward:{enabled:true,images:[gif],effect:'fly'}},{id:'two',name:'Клад',x:90,y:70,size:25,questionId:'q4',reward:null,after:'hide'}]};
  normalize(data);
  const object=data.playfield.objects[0];assert.equal(data.playfield.mode,'free');
  assert.equal(object.x,22.3);assert.equal(object.y,45.7);assert.equal(object.reward.effect,'fly');assert.equal(object.questionId,'q2');assert.equal(object.image,gif);assert.equal(object.after,'keep');
  assert.equal(data.hitItem.reward.effect,'hatch');assert.equal(data.hitItem.reward.duration,2100);assert.equal(data.hitItem.reward.offsetY,-6);assert.equal(data.hitItem.reward.selection,'random');assert.equal(data.hitItem.reward.counter,true);
  object.reward.images.splice(0,1);assert.equal(data.hitItem.reward.images.length,1);assert.equal(data.playfield.objects[1].reward,null);
});

test('Malformed object coordinates, duplicate IDs and stale question references are corrected',()=>{
  const data=clone(defaultProject);
  data.playfield={mode:'unknown',objects:[{id:'global',x:999,y:-100,size:1,questionId:'deleted'},{id:'same',x:null},{id:'same',reward:{duration:999999,images:[null,'valid'],effect:'unknown'}}]};
  normalize(data);
  const [a,b,c]=data.playfield.objects;assert.equal(data.playfield.mode,'holes');assert.equal(new Set([a.id,b.id,c.id]).size,3);
  assert.notEqual(a.id,'global');assert.equal(a.x,97);assert.equal(a.y,8);assert.equal(a.size,5);assert.equal(a.questionId,null);assert.equal(b.x,50);assert.equal(c.reward.duration,6000);assert.equal(c.reward.effect,'rise');assert.equal(c.reward.images[0],'valid');
});

test('Student export excludes inactive artwork without changing the editable project',()=>{
  const helper=content.slice(content.indexOf('function studentSnapshot('),content.indexOf('function plainPayload('));
  vm.runInContext(helper,context);
  const data=clone(defaultProject);
  data.playfield={mode:'free',objects:[{id:'one',image:'data:image/png;base64,object'}]};
  data.characters[0].image='data:image/png;base64,title';
  data.characters[2].image='https://example.invalid/unused.gif';
  const original=clone(data);context.p=data;
  const exported=vm.runInContext('studentSnapshot(p)',context);
  assert.equal(exported.characters[0].image,data.characters[0].image);
  assert.equal(exported.characters[2].image,null);
  assert.equal(exported.playfield.objects[0].image,data.playfield.objects[0].image);
  assert.deepEqual(data,original);
  data.playfield.mode='holes';
  const holes=vm.runInContext('studentSnapshot(p)',context);
  assert.equal(holes.playfield.objects.length,0);
  assert.equal(holes.characters[2].image,original.characters[2].image);
  assert.equal(data.playfield.objects.length,1);
});

test('Window dimensions migrate without changing legacy layout, stay independent and clamp to the slide',()=>{
 const data=clone(defaultProject);delete data.design.windowSizes;
 normalize(data);
 assert.deepEqual(JSON.parse(JSON.stringify(data.design.windowSizes)),defaultProject.design.windowSizes);
 data.design.windowSizes={title:{width:80,height:70},question:{width:55,height:45},lose:{width:60,height:64},timeout:{width:1000,height:-1}};
 normalize(data);
 assert.equal(data.design.windowSizes.title.width,80);assert.equal(data.design.windowSizes.title.height,70);
 assert.equal(data.design.windowSizes.question.width,55);assert.equal(data.design.windowSizes.lose.height,64);
 assert.equal(data.design.windowSizes.timeout.width,96);assert.equal(data.design.windowSizes.timeout.height,30);
 assert.equal(data.design.windowSizes.win.width,null);
 data.design.windowSizes.timeout.width=42;assert.equal(data.design.windowSizes.lose.width,60);
});
