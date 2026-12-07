const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const scene = fs.readFileSync(path.join(root, 'revoltz-assets/cinematic.js'), 'utf8');
const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(match => match[1]);
const tick = () => new Promise(resolve => setImmediate(resolve));

test('form markup and wireContactForm remain byte-for-byte unchanged', () => {
  const bytes = fs.readFileSync(path.join(root, 'index.html'));
  const digest = (start, end) => {
    const from = bytes.indexOf(Buffer.from(start));
    const to = bytes.indexOf(Buffer.from(end), from) + end.length;
    assert.ok(from >= 0 && to > from);
    return crypto.createHash('sha256').update(bytes.subarray(from, to)).digest('hex');
  };
  assert.equal(digest('<form id="contact-form">', '</form>'), '8f24e081c3d633661b765399554b704c3a3bb008ef5f05f52f74208acd3cf774');
  assert.equal(digest('(function wireContactForm() {', '})();'), 'ef99b8be928a5c41b3de4bbb5c4bf2a047a3d654b1b983e04bf3e2323a524361');
});

test('hero copy, local Lenis assets, anchors and contact-floor staging are present', () => {
  assert.match(html, /Premium websites, DineTap, ClinicTap and AI automation for businesses\./);
  assert.match(html, /href="#portfolio"><span class="magnetic-inner">See our work/);
  assert.match(html, /04 \/ AI AUTOMATION/);
  assert.match(html, /Price depends on the work/);
  for (const id of ['top','what-we-do','gate','portfolio','faq','walkin','eternity','pathways','lessons'])
    assert.match(html, new RegExp('id="' + id + '"'));
  for (const file of ['lenis.min.js','lenis.css','LENIS-LICENSE.txt'])
    assert.ok(fs.statSync(path.join(root, 'revoltz-assets', file)).size > 100);
  assert.match(scene, /floor === 0 \? 'GROUND' : floor <= 4/);
  assert.match(scene, /rear\+\(index===6\?\.62:\.43\)/);
  assert.match(scene, /WORLD\.walker = figure/);
  assert.match(scene, /figure\.position\.set\(lerp\(-3\.1, 2\.0, route\)/);
  assert.match(scene, /const ceilingGlow = new THREE\.PointLight/);
  assert.match(scene, /getContext\('webgl2'/);
  assert.match(scene, /Math\.min\(2, Math\.max/);
  assert.match(scene, /webglcontextrestored/);
  assert.match(scene, /PERF\.post/);
  assert.match(html, /href="#top" data-cursor>Replay the tour/);
  assert.doesNotMatch(html, /Open work sample/);
  assert.match(scene, /x \+= \(tx2 - x\) \* \.18/);
  assert.match(scene, /pointer: coarse/);
  assert.match(html, /html\.cursor-active,html\.cursor-active \*\{cursor:none/);
});

function audioHarness(audioPlay=()=>Promise.resolve()) {
  const events = new Map(),calls = [],attrs = {};
  const toggle = {hidden:true,setAttribute(key,value){attrs[key]=value;},addEventListener(name,handler){events.set('toggle:'+name,handler);}};
  const status = {hidden:true,textContent:''};
  const audio = {play(){calls.push('play');return audioPlay();},pause(){calls.push('pause');}};
  class AudioContext {
    state='suspended';currentTime=0;destination={};
    resume(){calls.push('resume');this.state='running';return Promise.resolve();}
    createMediaElementSource(){return {connect(){}};}
    createGain(){const gain={value:0,cancelScheduledValues(){},setValueAtTime(){},linearRampToValueAtTime(value){calls.push('gain:'+value);}};return {gain,connect(){}};}
    close(){return Promise.resolve();}
  }
  const document = {getElementById(id){return id==='ambience-toggle'?toggle:id==='ambience-audio'?audio:status;},
    addEventListener(name,handler){events.set(name,handler);},removeEventListener(name){events.delete(name);}};
  const code = scripts.find(script => script.includes('const AudioContextCtor'));
  assert.ok(code);
  vm.runInNewContext(code,{window:{AudioContext},document,matchMedia:()=>({matches:false}),
    URLSearchParams,location:{search:''},requestAnimationFrame(){},setTimeout(){},Event});
  return {events,calls,attrs,toggle,status};
}

test('toggle tap starts native audio in the gesture and mute reflects playback', async () => {
  const h=audioHarness();
  await tick();
  h.events.get('toggle:click')();
  await tick();
  assert.ok(h.calls.indexOf('resume') < h.calls.indexOf('play'));
  assert.ok(h.calls.includes('play'));
  assert.ok(h.calls.includes('gain:0.46'));
  assert.equal(h.status.textContent,'Sound on');
  assert.equal(h.attrs['aria-pressed'],'true');
  h.events.get('toggle:click')();
  assert.equal(h.status.textContent,'Sound off');
  assert.equal(h.attrs['aria-pressed'],'false');
  h.events.get('toggle:click')();
  await tick();
  assert.equal(h.status.textContent,'Sound on');
});

test('audio play failure has a visible fallback without an unhandled error', async () => {
  const h=audioHarness(()=>Promise.reject(Error('audio unavailable')));
  await tick();
  h.events.get('toggle:click')();
  await tick();
  assert.equal(h.toggle.hidden,true);
  assert.equal(h.status.textContent,'audio unavailable');
});

test('hash navigation uses Lenis, while browser history resets inertia', () => {
  const calls=[],events=new Map(),location={hash:'',search:''};
  class Lenis {
    constructor(options){assert.equal(options.autoRaf,false);assert.equal(options.anchors,true);assert.equal(options.syncTouch,false);assert.equal(options.touchMultiplier,1);}
    scrollTo(top,options){calls.push(['scroll',top,options.immediate]);}
    reset(){calls.push(['reset']);}
    destroy(){}
  }
  const nav={getBoundingClientRect:()=>({height:80})};
  const target={getBoundingClientRect:()=>({top:500})};
  const document={documentElement:{style:{setProperty(){}},classList:{contains(){return false;}}},getElementById(id){return id==='nav'?nav:target;},addEventListener(name,handler){events.set(name,handler);}};
  const code=scripts.find(script=>script.includes('const targetIds = new Set'));
  vm.runInNewContext(code,{window:{Lenis},document,location,scrollY:0,matchMedia:()=>({matches:false,addEventListener(){}}),
    history:{pushState(_a,_b,hash){location.hash=hash;}},getComputedStyle:()=>({getPropertyValue:()=> '80px'}),
    requestAnimationFrame:fn=>fn(),setTimeout:fn=>fn(),addEventListener:(name,handler)=>events.set(name,handler),scrollTo(){}});
  events.get('revoltz-rendered')();
  const link={getAttribute:()=> '#portfolio'};
  events.get('click')({target:{closest:()=>link},preventDefault(){}});
  assert.deepEqual(calls.at(-1),['scroll',412,false]);
  location.hash='#walkin';
  events.get('hashchange')();
  assert.deepEqual(calls.slice(-2),[['reset'],['scroll',412,true]]);
});
