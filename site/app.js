'use strict';
let sb,me,timer,view=0;const Q=new URLSearchParams(location.search),SS={get:k=>{try{return sessionStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{v==null?sessionStorage.removeItem(k):sessionStorage.setItem(k,v)}catch{}}};
if(/^[0-9a-f]{32}$/.test(Q.get('app')||''))SS.set('wasla-app',Q.get('app'));if(Q.get('as'))SS.set('wasla-as',Q.get('as')==='admin'?'admin':'employee');
const UA=navigator.userAgent,IOS=/iPhone|iPad|iPod/.test(UA)||(/Macintosh/.test(UA)&&navigator.maxTouchPoints>1),PHONE=IOS||/Android/.test(UA),MAC=!IOS&&/Macintosh/.test(UA),INST=matchMedia('(display-mode: standalone)').matches||navigator.standalone;let bip=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();bip=e;const b=document.getElementById('inst');if(b)b.hidden=false});
const mail=u=>u.trim().toLowerCase()+'@admin.wasla.invalid';const app=document.getElementById('app');
const h=(t,p,...c)=>{const e=document.createElement(t);for(const k in p||{}){const v=p[k];if(k.startsWith('on'))e[k]=v;else if(k==='cls')e.className=v;else if(v===true)e.setAttribute(k,'');else if(v!==false&&v!=null)e.setAttribute(k,v)}e.append(...c.flat().filter(x=>x!=null&&x!==false));return e};
const rpc=async(f,a)=>{const{data,error}=await sb.rpc(f,a);if(error){if(error.code==='PGRST301')location.reload();throw new Error(/[\u0600-\u06ff]/.test(error.message)?error.message:'الموقع مش بيرد دلوقتي، جرّب تاني')}return data};
const pad=n=>String(n).padStart(2,'0'),hm=v=>{const m=Math.floor((v||0)/60000);return Math.floor(m/60)+':'+pad(m%60)},N=x=>h('span',{cls:'num'},x);
const clock=v=>new Date(v).toLocaleTimeString('ar-EG-u-nu-latn',{hour:'numeric',minute:'2-digit'});
const t12=s=>clock(new Date('2026-01-01T'+s+':00')),iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()),D=s=>new Date(s+'T12:00:00');
const add=(s,n)=>{const d=D(s);d.setDate(d.getDate()+n);return iso(d)},today=()=>iso(new Date());
const fd=(s,o)=>D(s).toLocaleDateString('ar-EG-u-nu-latn',o||{weekday:'long',day:'numeric',month:'long'});
const EV={start:'بدأ الشغل',break:'بريك',resume:'رجع من البريك',end:'خلص الشغل',auto:'الدوام خلص، المتابعة وقفت لوحدها',closed:'برنامج وصلة اتقفل'};
const act=(b,f)=>async e=>{e&&e.preventDefault();const er=b.closest('form,section,.wrap').querySelector('.err');er&&(er.textContent='');b.disabled=true;try{await f()}catch(x){er?er.textContent=x.message:toast(x.message)}finally{b.disabled=false}};
const button=(txt,f,cls)=>{const b=h('button',{type:'button',cls:cls||''},txt);b.onclick=act(b,f);return b};
const sure=(txt,ask,f)=>{let t=0;const b=h('button',{type:'button',cls:'danger'},txt);const run=act(b,f);b.onclick=()=>{if(Date.now()-t<5000){t=0;b.textContent=txt;run()}else{t=Date.now();b.textContent=ask;setTimeout(()=>b.textContent=txt,5000)}};return b};
function toast(s){const t=document.getElementById('toast');t.textContent=s;t.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>t.hidden=true,6000)}
function save(name,rows){const q=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return'"'+v.replace(/"/g,'""')+'"'};const a=h('a',{href:URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(q).join(',')).join('\r\n')],{type:'text/csv'})),download:name});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}

/* حالة الموظف: عنوانها ولونها ومن إمتى */
function status(e){
  if(e.mode==='off'){return e.first||e.ended?{k:'none',t:e.ended==='closed'?'قفل البرنامج':'خلص',at:e.since}:{k:'none',t:e.joined===false?'لسه مادخلش':!e.consent?'لسه ماوافقش':!e.device?'الجهاز مش مربوط':'مابدأش'}}
  if(e.stale)return{k:'stop',t:'مش متصل',at:e.seen};
  if(e.mode==='break')return{k:'brk',t:'بريك',at:e.since};
  return e.idle?{k:'stop',t:'واقف',at:e.since}:{k:'on',t:'نشط',at:e.since}}
const badge=s=>h('span',{cls:'st '+s.k},h('i'),s.t+(s.at?' من '+clock(s.at):''));

/* التنبيه */
const A={ctx:null,on:false,mute:false,prev:null,list:[]};try{A.mute=localStorage.getItem('wasla-mute')==='1'}catch{}
async function soundOn(){A.ctx=A.ctx||new AudioContext();await A.ctx.resume();A.on=A.ctx.state==='running'}
function siren(){if(!A.on||A.mute)return;const c=A.ctx,t=c.currentTime,g=c.createGain();g.connect(c.destination);g.gain.value=.5;for(let i=0;i<8;i++){const o=c.createOscillator();o.type='square';o.frequency.value=i%2?620:930;o.connect(g);o.start(t+i*.22);o.stop(t+i*.22+.2)}}
function alarm(items){
  A.list.push(...items);const b=document.getElementById('alert');b.hidden=false;
  b.replaceChildren(h('div',null,A.list.slice(-6).map(x=>h('p',null,x))),h('button',{onclick:()=>{A.list=[];b.hidden=true}},'تمام'));
  document.body.classList.remove('shake');void document.body.offsetWidth;document.body.classList.add('shake');setTimeout(()=>document.body.classList.remove('shake'),1600);
  navigator.vibrate&&navigator.vibrate([400,120,400,120,600]);siren()}
function watch(list){
  const now=new Map(list.map(e=>[e.id,{e,s:status(e)}]));
  if(A.prev){const bad=[];for(const[id,{e,s}]of now){const p=A.prev.get(id);if(!p)continue;
    const was=p.s.k==='on',mins=v=>{const[a,b]=v.split(':');return a*60+ +b};
    if(s.k==='on'&&p.e.mode==='off')toast(e.name+' بدأ الشغل');
    if(s.k==='stop'&&p.s.t!==s.t&&p.s.k!=='none')bad.push(e.name+': '+(s.t==='واقف'?'وقف، مفيش حركة':'اتفصل ومش متصل')+' من '+clock(s.at));
    else if(e.mode==='off'&&p.e.mode!=='off'&&['end','closed','unlinked'].includes(e.ended)&&(was||p.s.k==='stop'||p.s.k==='brk'))bad.push(e.name+': '+(e.ended==='closed'?'قفل البرنامج':e.ended==='unlinked'?'فصل الجهاز':'أنهى الشغل')+' قبل نهاية الدوام، الساعة '+clock(e.since))}
    if(bad.length)alarm(bad)}
  A.prev=now}

function shell(cur,...body){
  const adm=me.role==='admin',L=(k,t)=>h('a',{href:'#'+k,'aria-current':cur===k?'page':null},t);
  let snd=null;if(adm){snd=h('button',{cls:A.on?'':'warn'});const p=()=>{snd.textContent=!A.on?'شغّل صوت التنبيه':A.mute?'الصوت مقفول':'الصوت شغال';snd.className=A.on&&!A.mute?'':'warn'};p();
    snd.onclick=async()=>{if(!A.on){await soundOn();A.mute=false;siren()}else A.mute=!A.mute;try{localStorage.setItem('wasla-mute',A.mute?'1':'0')}catch{}p()}}
  app.replaceChildren(h('header',{cls:'top'},h('img',{src:'logo-white.svg',alt:'وصلة'}),adm?[L('live','الموظفين'),T.link(L('chat','المحادثات')),L('reports','التقارير'),L('ai','مساعد Claude'),L('account','حسابي')]:[L('me','يومي'),T.link(L('chat','المحادثة')),L('reports','تقاريري')],h('span',{cls:'sp'}),snd,h('button',{onclick:async()=>{await sb.auth.signOut({scope:'local'});location.hash='';location.reload()}},'خروج')),h('div',{cls:'wrap'},...body))}

const field=(l,p)=>{const x=h('input',p);return[x,h('label',null,l,x)]};
const split=(...c)=>app.replaceChildren(h('div',{cls:'login'},h('aside',null,h('img',{src:'logo-white.svg',alt:'وصلة'})),h('main',null,...c,h('p',{cls:'mute'},h('a',{href:'privacy.html'},'سياسة الخصوصية')))));
function getApp(){
  if(INST)return null;
  if(PHONE)return h('details',{cls:'mute get',open:true},h('summary',null,'نزّل وصلة على موبايلك'),h('button',{id:'inst',type:'button',hidden:!bip,onclick:async()=>{if(bip){bip.prompt();bip=null}}},'ثبّت التطبيق'),h('p',null,IOS?'من Safari: اضغط زرار المشاركة، وبعدها "إضافة إلى الشاشة الرئيسية".':'من Chrome: افتح قائمة الـ 3 نقط، وبعدها "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية".'));
  return h('p',{cls:'mute'},'نزّل البرنامج: ',h('a',{href:'download/Wasla-Setup.exe',download:true},'ويندوز'),' ، ',h('a',{href:'download/Wasla-Mac.zip',download:true},'ماك (تجريبي)'))}
function login(msg){
  let who=SS.get('wasla-as')||'employee';const title=h('h1'),note=h('p',{cls:'mute'}),err=h('p',{cls:'err',role:'alert'},msg||''),box=h('div');
  const tabs=[['admin','دخول الأدمن'],['employee','دخول الموظف']].map(([k,t])=>h('button',{role:'tab',onclick:()=>{who=k;err.textContent='';draw()}},t));
  const google=()=>h('button',{cls:'primary',onclick:async()=>{err.textContent='';const{error}=await sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname,queryParams:{prompt:'select_account'}}});if(error)err.textContent='الدخول بـ Gmail مش متاح دلوقتي'}},'ادخل بحساب Gmail');
  const pw=ad=>{const[u,ul]=field(ad?'اليوزر':'الإيميل',{type:ad?'text':'email',required:true,dir:'ltr',autocomplete:'username',autocapitalize:'none',spellcheck:'false'}),[p,pl]=field('الباسورد',{type:'password',required:true,dir:'ltr',autocomplete:'current-password'}),b=h('button',{cls:'primary'},'دخول');
    return h('form',{cls:'stack',onsubmit:async e=>{e.preventDefault();b.disabled=true;err.textContent='';try{const{error}=await sb.auth.signInWithPassword({email:ad?mail(u.value):u.value.trim(),password:p.value});if(error)err.textContent=error.status===400?(ad?'اليوزر أو الباسورد غلط':'الإيميل أو الباسورد غلط. أول مرة؟ لازم تعمل الباسورد من لينك الدعوة.'):error.status===429?'محاولات كتير، استنى شوية':'الموقع مش بيرد دلوقتي، جرّب تاني';else{location.hash='';await boot()}}finally{b.disabled=false}}},ul,pl,b,ad?null:h('p',{cls:'mute'},'أول مرة أو نسيت الباسورد؟ اطلب من المسؤول لينك دعوة.'))};
  const draw=()=>{const ad=who==='admin';tabs.forEach((b,i)=>b.setAttribute('aria-selected',String((i?'employee':'admin')===who)));title.textContent=ad?'متابعة الفريق كله':'دوامك وشغلك إنت بس';note.textContent=ad?'باليوزر والباسورد بتوع المسؤول.':'بالإيميل اللي المسؤول ضافك بيه.';box.replaceChildren(...[pw(ad),!ad&&sb.google?google():null].filter(Boolean))};draw();
  split(h('div',{cls:'tabs',role:'tablist'},tabs),title,note,box,err,SS.get('wasla-as')?null:getApp())}
function setup(token,name){
  const[u,ul]=field('اليوزر (إنجليزي أو أرقام)',{required:true,dir:'ltr',minlength:3,maxlength:30,value:name||'',autocomplete:'username',autocapitalize:'none',spellcheck:'false'}),[p,pl]=field('الباسورد (10 حروف على الأقل)',{type:'password',required:true,dir:'ltr',minlength:10,maxlength:72,autocomplete:'new-password'}),[r,rl]=field('الباسورد تاني',{type:'password',required:true,dir:'ltr',autocomplete:'new-password'}),b=h('button',{cls:'primary'},'اعمل حساب الأدمن');
  const f=h('form',{cls:'stack'},ul,pl,rl,b,h('p',{cls:'err',role:'alert'}));
  f.onsubmit=act(b,async()=>{if(p.value!==r.value)throw new Error('الباسوردين مش زي بعض');let x,j;try{x=await fetch(sb.fnUrl,{method:'POST',headers:{'Content-Type':'application/json',apikey:sb.key},body:JSON.stringify({token,username:u.value,password:p.value})});j=await x.json()}catch{throw new Error('الموقع مش بيرد دلوقتي، جرّب تاني')}if(!x.ok)throw new Error(j.error||'حصلت مشكلة');
    const{error}=await sb.auth.signInWithPassword({email:mail(u.value),password:p.value});history.replaceState(null,'',location.pathname+'#live');if(error)return login('الحساب اتعمل، ادخل بيه دلوقتي');await boot()});
  split(h('h1',null,'اعمل حساب الأدمن'),h('p',{cls:'mute'},'اختار اليوزر والباسورد اللي هتدخل بيهم. احفظهم عندك، والباسورد محدش غيرك هيعرفه.'),f);if(name)p.focus()}
async function join(token){
  let i=null;try{i=await rpc('invite_info',{token})}catch(x){return login(x.message)}
  if(!i){SS.set('wasla-as','employee');return login('لينك الدعوة انتهى أو اتستخدم. لو عملت الباسورد قبل كده ادخل بيه، أو اطلب لينك جديد.')}
  const[p,pl]=field('اختار باسورد (8 حروف على الأقل)',{type:'password',required:true,dir:'ltr',minlength:8,maxlength:72,autocomplete:'new-password'}),[r,rl]=field('اكتبه تاني',{type:'password',required:true,dir:'ltr',autocomplete:'new-password'}),b=h('button',{cls:'primary'},'اعمل حسابي'),f=h('form',{cls:'stack'},h('input',{type:'email',value:i.email,autocomplete:'username',hidden:true}),pl,rl,b,h('p',{cls:'err',role:'alert'}));
  f.onsubmit=act(b,async()=>{if(p.value!==r.value)throw new Error('الباسوردين مش زي بعض');let x,j;try{x=await fetch(sb.fnUrl.replace('admin-setup','employee-join'),{method:'POST',headers:{'Content-Type':'application/json',apikey:sb.key},body:JSON.stringify({token,password:p.value})});j=await x.json()}catch{throw new Error('الموقع مش بيرد دلوقتي، جرّب تاني')}if(!x.ok)throw new Error(j.error||'حصلت مشكلة');
    SS.set('wasla-as','employee');history.replaceState(null,'',location.pathname);const{error}=await sb.auth.signInWithPassword({email:j.email,password:p.value});if(error)return login('الحساب اتعمل، ادخل بيه دلوقتي');await boot()});
  split(h('h1',null,'أهلًا '+i.name),h('p',{cls:'mute'},'هتدخل وصلة بالإيميل ده، احفظه مع الباسورد:'),h('b',{dir:'ltr',style:'overflow-wrap:anywhere'},i.email),f)}
async function invite(id,name,box){
  const u=location.origin+location.pathname+'#join/'+await rpc('new_invite',{emp:id}),m='أهلًا '+name+'، ده لينك دخولك على وصلة لتسجيل الدوام. اعمل الباسورد بتاعك، واقرا اللي بيتسجل قبل ما توافق. اللينك ليك إنت بس وصالح 7 أيام:\n'+u,i=h('input',{value:u,readonly:true,dir:'ltr','aria-label':'لينك الدعوة'});
  box.replaceChildren(h('div',{cls:'panel'},h('b',null,'لينك دعوة '+name),h('p',{cls:'mute'},'ابعته ليه هو بس. صالح لمرة واحدة، ولو عملت لينك جديد القديم بيقف.'),i,h('div',{cls:'bar',style:'margin:12px 0 0'},h('a',{cls:'btn',href:'https://wa.me/?text='+encodeURIComponent(m),target:'_blank',rel:'noopener'},'ابعته واتساب'),button('انسخ الرسالة',async()=>{try{await navigator.clipboard.writeText(m);toast('اتنسخت')}catch{i.select();toast('انسخ اللينك من الخانة')}}))));box.scrollIntoView({block:'nearest'})}
async function account(){
  const[o,ol]=field('الباسورد الحالي',{type:'password',required:true,dir:'ltr',autocomplete:'current-password'}),[p,pl]=field('الباسورد الجديد',{type:'password',required:true,dir:'ltr',minlength:10,maxlength:72,autocomplete:'new-password'}),b=h('button',{cls:'primary'},'غيّر الباسورد'),{data:{user}}=await sb.auth.getUser(),f=h('form',{cls:'stack panel narrow'},ol,pl,b,h('p',{cls:'err',role:'alert'}));
  f.onsubmit=act(b,async()=>{if((await sb.auth.signInWithPassword({email:user.email,password:o.value})).error)throw new Error('الباسورد الحالي غلط');const{error}=await sb.auth.updateUser({password:p.value});if(error)throw new Error('الباسورد الجديد ماينفعش، اختار واحد أقوى ومختلف');await sb.auth.signOut({scope:'others'});f.reset();toast('الباسورد اتغير، والأجهزة التانية خرجت')});
  shell('account',h('div',{cls:'bar'},h('h1',null,'حساب الأدمن')),h('p',null,'اليوزر: ',h('b',{dir:'ltr'},user.email.split('@')[0])),f)}

/* المحادثات */
const T={n:0,badge:null,list:[],conv:null,l:null,ph:null,by:{},
  api:(op,p)=>rpc('chat',{op,p:p||{}}),
  link(a){T.badge=h('span',{cls:'cnt',hidden:true});a.append(T.badge);T.show(T.n);return a},
  show(n){T.n=n;if(T.badge){T.badge.textContent=n;T.badge.hidden=!n}},
  async start(){if(T.l||(me.role==='employee'&&!me.consent))return;const adm=me.role==='admin';T.ph=Wasla.phone({api:T.api,adm});
    if(!adm)T.own=Wasla.talk({api:T.api,adm,root:T.box=h('div'),call:T.ph,onUnread:(n,f)=>{T.show(n);if(f&&(n||document.hidden)){Wasla.chime();toast('رسالة جديدة من المسؤول');Wasla.note('وصلة','رسالة جديدة من المسؤول')}}});
    T.l=Wasla.listen(sb,async()=>{
      if(!adm){const r=await T.own.refresh();T.l.topic(r.topic);return}
      const r=await T.api('inbox');T.l.topic(r.topic);T.list=r.list;for(const x of r.list){const p=T.by[x.id];if(p!=null&&x.unread>p&&!(T.conv?.id===x.id&&!document.hidden)){Wasla.chime();toast('رسالة من '+x.name);Wasla.note(x.name,x.kind==='voice'?'رسالة صوتية':x.body)}T.by[x.id]=x.unread}
      T.show(r.list.reduce((a,x)=>a+(T.conv?.id===x.id?0:x.unread),0));T.conv?.side();if(T.conv?.talk)await T.conv.talk.refresh();
      if(T.ph.busy()&&T.ph.emp()&&T.conv?.id!==T.ph.emp())await T.ph.update((await T.api('get',{emp:T.ph.emp(),after:9e15})).call)});
    await T.l.hit()}};
async function chat(v,id){
  if(me.role!=='admin'){shell('chat',h('div',{cls:'bar'},h('h1',null,'المحادثة مع المسؤول')),T.box,h('p',{cls:'mute'},'المحادثة دي بينك وبين المسؤول بس. المكالمات مش بتتسجل، والرسايل بتتمسح بعد 90 يوم.'));T.own.show(true);return}
  const nav=h('nav',{'aria-label':'الموظفين'}),sec=h('section'),c=T.conv={id,talk:null,side(){nav.replaceChildren(...(T.list.length?T.list.map(x=>h('a',{href:'#chat/'+x.id,'aria-current':x.id===id?'true':null},h('b',null,x.name),x.unread&&x.id!==id?h('span',{cls:'cnt'},x.unread):null,h('small',null,!x.kind?'ابدأ المحادثة':(x.mine&&x.kind!=='call'?'إنت: ':'')+(x.kind==='voice'?'رسالة صوتية':x.kind==='call'?'مكالمة':x.body)))):[h('p',{cls:'mute'},'الموظف بيظهر هنا بعد ما يعمل حسابه.')]))}};c.side();
  const e=T.list.find(x=>x.id===id);
  if(e){const root=h('div');sec.append(h('div',{cls:'bar'},h('h1',null,e.name),h('span',{cls:'sp'}),h('button',{type:'button',cls:'primary',onclick:()=>T.ph.start(id,e.name)},'اتصال صوت'),h('a',{cls:'btn',href:'#emp/'+id},'شغله النهارده')),root);c.talk=Wasla.talk({api:T.api,adm:true,emp:id,root,call:T.ph})}else sec.append(h('p',{cls:'mute'},'اختار موظف من القائمة. كل محادثة منفصلة، ومحدش من الموظفين بيشوف محادثة غيره.'));
  shell('chat',e?h('p',{cls:'only-m'},h('a',{href:'#chat'},'كل المحادثات')):null,h('div',{cls:'talks'+(e?' one':'')},nav,sec));c.talk?.show(true)}

/* مساعد Claude: للأدمن بس، ومش بياخد بيانات الموظفين */
async function ai(v){
  const list=h('div',{cls:'msgs','aria-live':'polite'}),err=h('p',{cls:'err',role:'alert'}),ta=h('textarea',{rows:2,maxlength:4000,placeholder:'اكتب فكرة أو سؤال عن تطوير وصلة','aria-label':'رسالتك لمساعد Claude'}),go=h('button',{type:'button',cls:'primary'},'ابعت'),brief=h('button',{type:'button'},'جهّز طلب تطوير');let busy=false;
  const add=(r,t)=>{const m=h('div',{cls:'msg '+(r==='user'?'me':'you')},h('p',null,t));if(r==='assistant'){const c=h('button',{type:'button',cls:'copy'},'انسخ');c.onclick=async()=>{try{await navigator.clipboard.writeText(t);toast('اتنسخ')}catch{toast('ماقدرتش أنسخ، حدد النص بإيدك')}};m.append(c)}list.querySelector('.none')?.remove();list.append(m);list.scrollTop=list.scrollHeight;return m};
  const empty=()=>list.replaceChildren(h('p',{cls:'mute none'},'ناقش أي فكرة لتطوير وصلة. مثال: "عاوز أضيف طلبات إجازة، إيه أبسط طريقة؟"'));
  const send=async t=>{if(busy||!t)return;busy=true;go.disabled=brief.disabled=true;err.textContent='';const m=add('user',t),w=h('div',{cls:'msg you mute'},'Claude بيفكر...');list.append(w);list.scrollTop=list.scrollHeight;
    try{const{data:{session}}=await sb.auth.getSession();let r,j;try{r=await fetch(sb.fnUrl.replace('admin-setup','admin-ai'),{method:'POST',headers:{'Content-Type':'application/json',apikey:sb.key,Authorization:'Bearer '+session.access_token},body:JSON.stringify({message:t})});j=await r.json()}catch{throw new Error('مفيش اتصال، جرّب تاني')}if(!r.ok)throw new Error(j.error||'حصلت مشكلة');w.remove();add('assistant',j.reply)}
    catch(x){w.remove();m.remove();if(!list.childNodes.length)empty();if(!ta.value)ta.value=t;err.textContent=x.message}finally{busy=false;go.disabled=brief.disabled=false}};
  const typed=()=>{const t=ta.value.trim();if(!t||busy)return;ta.value='';send(t)};go.onclick=typed;brief.onclick=()=>send('جهّز اللي اتفقنا عليه كطلب تطوير واحد واضح أنسخه وأبعته للمطور.');
  ta.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!PHONE){e.preventDefault();typed()}};
  shell('ai',h('div',{cls:'bar'},h('h1',null,'مساعد Claude'),h('span',{cls:'sp'}),sure('ابدأ محادثة جديدة','هتتمسح المحادثة دي، اضغط تاني',async()=>{await rpc('ai_clear');empty()})),list,h('div',{cls:'compose'},ta,go,brief),err,h('p',{cls:'mute'},'بيناقش ويقترح بس، مش بيعدل التطبيق بنفسه. ومش بيشوف بيانات الموظفين ولا محادثاتهم، فماتكتبش فيه بيانات خاصة. كل رسالة بتتحسب من رصيدك في Claude API.'));
  empty();const l=await rpc('ai_history');if(v===view)l.forEach(x=>add(x.role,x.content))}

/* شاشة الأدمن */
async function live(v){
  const sum=h('p',{cls:'mute'}),tb=h('tbody'),q=h('input',{type:'search',placeholder:'دوّر على اسم','aria-label':'دوّر على اسم'}),err=h('p',{cls:'err'}),form=h('div');let list=[];
  const draw=()=>{const rank={on:0,stop:1,brk:2,none:3},r=list.filter(e=>e.name.includes(q.value.trim())).map(e=>({e,s:status(e)})).sort((a,b)=>rank[a.s.k]-rank[b.s.k]||a.e.name.localeCompare(b.e.name,'ar'));
    const c=k=>list.filter(e=>status(e).k===k).length;sum.textContent=`نشط ${c('on')}، واقف أو مش متصل ${c('stop')}، بريك ${c('brk')}، بره الشغل ${c('none')}`;
    tb.replaceChildren(...r.map(({e,s})=>h('tr',{cls:s.k==='stop'?'bad':''},h('td',null,h('a',{href:'#emp/'+e.id},e.name),e.active?null:' (موقوف)',e.joined&&e.active?h('a',{cls:'say',href:'#chat/'+e.id},'كلّمه'):null),h('td',null,badge(s)),h('td',null,e.mode==='working'&&!e.stale?e.app||'...':''),h('td',null,N(hm(e.work))),h('td',null,N(hm(e.idleMs))),h('td',null,N(hm(e.brk))),h('td',null,e.first?clock(e.first):''),h('td',null,t12(e.shiftStart)+' - '+t12(e.shiftEnd)))));
    if(!r.length)tb.append(h('tr',null,h('td',{colspan:8},list.length?'مفيش اسم بالشكل ده':'لسه مفيش موظفين. اضغط "إضافة موظف" واكتب اسمه وإيميله.')))};
  q.oninput=draw;
  shell('live',h('div',{cls:'bar'},h('h1',null,'الموظفين دلوقتي'),h('span',{cls:'sp'}),q,h('button',{cls:'primary',onclick:()=>form.replaceChildren(form.firstChild?'':editor(null,async(id,name)=>{form.replaceChildren();toast('اتضاف. ابعتله لينك الدعوة.');await invite(id,name,form);await load()}))},'إضافة موظف')),form,sum,err,
    h('div',{cls:'tw'},h('table',null,h('thead',null,h('tr',null,['الاسم','الحالة','البرنامج دلوقتي','شغل النهارده','من غير حركة','بريك','بدأ','الدوام'].map(x=>h('th',null,x)))),tb)));
  const load=async()=>{try{const l=await rpc('admin_live');watch(l);if(v!==view)return;list=l;err.textContent='';draw()}catch(x){err.textContent=x.message}};live.load=load;await load()}
function editor(e,done){
  const i=(l,p)=>{const x=h('input',p);return[x,h('label',null,l,x)]},[n,nl]=i('الاسم',{required:true,maxlength:60,value:e?.name||''}),[m,ml]=i('الإيميل',{type:'email',required:true,dir:'ltr',value:e?.email||''}),[a,al]=i('بداية الدوام',{type:'time',required:true,value:e?.shiftStart||'10:00'}),[b,bl]=i('نهاية الدوام',{type:'time',required:true,value:e?.shiftEnd||'18:00'});
  const s=h('button',{cls:'primary'},e?'احفظ':'أضف الموظف'),f=h('form',{cls:'form panel'},nl,ml,al,bl,s,h('p',{cls:'err full',role:'alert'}));
  f.onsubmit=act(s,async()=>{const id=await rpc('save_employee',{emp:e?.id||null,p_name:n.value,p_email:m.value,p_start:a.value,p_end:b.value,p_active:e?e.active:true});await done(id,n.value.trim())});return f}

/* تفاصيل يوم */
function dayBody(d,box,name){
  const S=d.segments,dur=k=>S.filter(s=>s.kind===k).reduce((a,s)=>a+s.end-s.start,0),f=d.events.find(e=>e.type==='start'),l=d.events[d.events.length-1],done=l&&['end','auto','closed'].includes(l.type),st=(t,v)=>h('div',null,h('span',null,t),h('b',null,v));
  const out=[h('div',{cls:'stats'},st('وقت الشغل',N(hm(dur('app')))),st('من غير حركة',N(hm(dur('idle')))),st('بريك',N(hm(dur('break')))),st('بدأ',f?clock(f.at):'لسه'),st('خلص',done?clock(l.at):'لسه')),h('h2',null,'البرامج على مدار اليوم')];
  if(!S.length)out.push(h('p',{cls:'mute'},'مفيش حاجة متسجلة في اليوم ده.'));else{
    const a=S[0].start,b=Math.max(S[S.length-1].end,a+60000),g=h('div',{cls:'chart'}),row=(n,x,k)=>g.append(h('div',{cls:'n'},n),h('div',{cls:'lane '+k},x.map(s=>h('i',{style:`right:${(s.start-a)/(b-a)*100}%;width:${(s.end-s.start)/(b-a)*100}%`,title:clock(s.start)+' - '+clock(s.end)}))),h('div',{cls:'d'},N(hm(x.reduce((t,s)=>t+s.end-s.start,0)))));
    const m=new Map();for(const s of S)if(s.kind==='app')m.set(s.app,[...(m.get(s.app)||[]),s]);const len=x=>x.reduce((t,s)=>t+s.end-s.start,0);
    [...m].sort((x,y)=>len(y[1])-len(x[1])).forEach(([n,x])=>row(n,x,''));for(const[k,t]of[['idle','من غير حركة'],['break','بريك']]){const x=S.filter(s=>s.kind===k);if(x.length)row(t,x,k)}
    g.append(h('div'),h('div',{cls:'axis'},[0,.5,1].map(p=>h('span',{style:`right:${p*100}%;transform:translateX(${p*100}%)`},clock(a+(b-a)*p)))),h('div'));out.push(g)}
  out.push(h('h2',null,'سجل اليوم'),h('ul',{cls:'rows'},d.events.length?d.events.map(e=>h('li',null,h('span',null,EV[e.type]),h('span',null,clock(e.at)))):h('li',null,'مفيش أحداث')),
    S.length?h('p',{cls:'np'},button('نزّل اليوم CSV',async()=>save(`wasla-${d.date}.csv`,[['الموظف','من','إلى','النوع','البرنامج','المدة بالدقايق'],...S.map(s=>[name,clock(s.start),clock(s.end),{app:'شغل',idle:'من غير حركة',break:'بريك'}[s.kind],s.app,((s.end-s.start)/60000).toFixed(1)])]))):null);
  box.replaceChildren(...out.filter(Boolean))}
function dayNav(id,name,box){let d=today();const t=h('b'),nx=button('اليوم التالي',()=>go(1)),load=async()=>{const w=d;t.textContent=(d===today()?'النهارده، ':'')+fd(d);nx.disabled=d>=today();const r=await rpc('day',{emp:id,d:w});if(w===d)dayBody(r,box,name)},go=n=>{d=add(d,n);return load()};
  return{el:h('div',{cls:'bar'},button('اليوم السابق',()=>go(-1)),t,nx),load,isToday:()=>d===today()}}

async function emp(v,id){
  const list=await rpc('admin_live');watch(list);if(v!==view)return;const e=list.find(x=>x.id===id);if(!e)return void(location.hash='live');
  const box=h('div'),nav=dayNav(id,e.name,box),lv=h('div',{cls:'live'}),stb=h('span'),inv=h('div');
  const draw=x=>{stb.replaceChildren(badge(status(x)));lv.hidden=x.mode!=='working'||x.stale;lv.replaceChildren(h('div',null,'شغال على: ',h('b',null,x.app||'...')),h('div',null,'كل البرامج المفتوحة: ',h('b',null,x.open.join('، ')||'...')))};draw(e);
  shell('live',h('div',{cls:'bar'},h('h1',null,e.name),stb,h('span',{cls:'sp'}),e.joined&&e.active?h('a',{cls:'btn',href:'#chat/'+id},'كلّمه'):'',button(e.joined?'لينك باسورد جديد':'لينك الدعوة',async()=>invite(id,e.name,inv),e.joined?'':'primary')),inv,lv,nav.el,h('p',{cls:'err'}),box,h('h2',null,'بيانات الموظف'),editor(e,async()=>{toast('اتحفظ');route()}),
    h('section',{cls:'bar'},e.device?sure('افصل الجهاز ('+e.device+')','متأكد؟ اضغط تاني',async()=>{await rpc('unlink_device',{emp:id});route()}):h('span',{cls:'mute'},'مفيش جهاز مربوط'),
      button(e.active?'أوقف الموظف':'رجّع الموظف',async()=>{await rpc('save_employee',{emp:id,p_name:e.name,p_email:e.email,p_start:e.shiftStart,p_end:e.shiftEnd,p_active:!e.active});route()}),
      sure('امسح الموظف وكل بياناته','هيتمسح نهائي، اضغط تاني',async()=>{await rpc('delete_employee',{emp:id});location.hash='live'}),h('p',{cls:'err'})));
  emp.tick=async()=>{const l=await rpc('admin_live');watch(l);if(v!==view)return;const x=l.find(y=>y.id===id);if(x)draw(x);if(nav.isToday())await nav.load()};await nav.load()}

/* التقارير */
async function reports(v){
  let k='week',a=today();const adm=me.role==='admin',box=h('div',{cls:'tw'}),t=h('b'),err=h('p',{cls:'err'}),flt=h('select',{'aria-label':'الموظف'});let rows=[];
  const range=()=>{const d=D(a);if(k==='day')return[a,a];if(k==='week'){const s=add(a,-((d.getDay()+1)%7));return[s,add(s,6)]}return[iso(new Date(d.getFullYear(),d.getMonth(),1,12)),iso(new Date(d.getFullYear(),d.getMonth()+1,0,12))]};
  const mv=n=>{if(k==='month'){const d=D(a);a=iso(new Date(d.getFullYear(),d.getMonth()+n,1,12))}else a=add(a,k==='week'?7*n:n);return load()};
  const avg=m=>m==null?'':t12(pad(Math.floor(((m%1440)+1440)%1440/60))+':'+pad((m%60+60)%60)),H=['الموظف','أيام الشغل','وقت الشغل','من غير حركة','بريك','متوسط البداية','أيام تأخير','أكتر البرامج'];
  const shown=()=>rows.filter(r=>!flt.value||r.id===flt.value),sum=(r,f)=>r.reduce((x,y)=>x+Number(y[f]),0);
  const draw=()=>{const r=shown();box.replaceChildren(h('table',null,h('thead',null,h('tr',null,H.map(x=>h('th',null,x)))),h('tbody',null,r.length?r.map(x=>h('tr',null,h('td',null,h('b',null,x.name)),h('td',null,N(x.days)),h('td',null,N(hm(x.work))),h('td',null,N(hm(x.idle))),h('td',null,N(hm(x.brk))),h('td',null,avg(x.avgStart)),h('td',null,N(x.late)),h('td',null,x.top.map(y=>y.app+' '+hm(y.ms)).join('، ')))):h('tr',null,h('td',{colspan:8},'مفيش بيانات'))),r.length>1?h('tfoot',null,h('tr',null,h('td',null,'الإجمالي'),h('td',null,N(sum(r,'days'))),h('td',null,N(hm(sum(r,'work')))),h('td',null,N(hm(sum(r,'idle')))),h('td',null,N(hm(sum(r,'brk')))),h('td'),h('td',null,N(sum(r,'late'))),h('td'))):null))};
  flt.onchange=draw;const nx=button('التالي',()=>mv(1)),tabs=[['day','يومي'],['week','أسبوعي'],['month','شهري']].map(([x,l])=>h('button',{role:'tab',onclick:()=>{k=x;a=today();load()}},l));
  const load=async()=>{const[x,y]=range();tabs.forEach((b,i)=>b.setAttribute('aria-selected',String(['day','week','month'][i]===k)));t.textContent=k==='day'?fd(x):k==='month'?fd(x,{month:'long',year:'numeric'}):fd(x,{day:'numeric',month:'long'})+' - '+fd(y,{day:'numeric',month:'long'});nx.disabled=y>=today();
    try{const r=await rpc('report',{d1:x,d2:y});if(v!==view||range()[0]!==x||range()[1]!==y)return;rows=r;const c=flt.value;flt.replaceChildren(h('option',{value:''},'كل الموظفين'),...r.map(z=>h('option',{value:z.id},z.name)));flt.value=r.some(z=>z.id===c)?c:'';err.textContent='';draw()}catch(e){err.textContent=e.message}};
  shell('reports',h('div',{cls:'tabs np',role:'tablist'},tabs),h('div',{cls:'bar',style:'margin-top:16px'},h('span',{cls:'np'},button('السابق',()=>mv(-1))),t,h('span',{cls:'np'},nx),h('span',{cls:'sp'}),adm?h('span',{cls:'np'},flt):null,h('span',{cls:'np'},button('CSV',async()=>save(`wasla-${k}-${range()[0]}.csv`,[H,...shown().map(x=>[x.name,x.days,hm(x.work),hm(x.idle),hm(x.brk),avg(x.avgStart),x.late,x.top.map(y=>y.app+' '+hm(y.ms)).join(' / ')])]))),h('span',{cls:'np'},button('اطبع أو احفظ PDF',async()=>print()))),err,box,h('p',{cls:'mute'},'التأخير: بدأ بعد معاد الدوام بأكتر من 10 دقايق. الأسبوع بيبدأ السبت. البيانات بتفضل 70 يوم، فاحفظ التقرير الشهري لو محتاجه بعد كده.'));await load()}

/* تسجيل من الموبايل */
function punch(done){
  const box=h('section',{cls:'panel'}),draw=()=>{const m=me.live?.phone?me.live.mode:'off',go=(t,a,c)=>button(t,async()=>{await rpc('phone_punch',{a});await done()},c);
    box.replaceChildren(h('b',null,'سجّل دوامك من الموبايل'),h('p',{cls:'mute'},'بيسجل المواعيد بس، من غير أسماء برامج. وبيقف لوحده آخر الدوام.'),h('div',{cls:'bar',style:'margin:10px 0 0'},m==='off'?go('ابدأ الشغل','start','primary'):[m==='working'?go('بريك','break','primary'):go('رجعت أشتغل','resume','primary'),go('خلصت الشغل','end')]),h('p',{cls:'err'}))};draw();return{el:box,draw}}

/* صفحة الموظف */
async function mine(v){
  if(!me.consent){const b=button('موافق',async()=>{await rpc('consent');await boot()},'primary');
    return shell('me',h('div',{cls:'narrow'},h('h1',null,'أهلًا '+me.name+'، اقرا ده قبل ما تبدأ'),h('p',null,'برنامج وصلة بيشتغل وقت الدوام بس، وبعد ما إنت تضغط "ابدأ الشغل".'),h('h2',null,'بيتسجل'),h('ul',null,['أسماء البرامج المفتوحة ومدتها.','مواعيد البداية والبريك والنهاية.','الوقت اللي الجهاز فيه من غير ماوس أو كيبورد أكتر من 10 دقايق. التوقيت بس.','من الموبايل بيتسجل مواعيد البداية والبريك والنهاية بس.'].map(x=>h('li',null,x))),h('h2',null,'مش بيتسجل'),h('p',null,'صور الشاشة، اللي بتكتبه، المواقع اللي بتفتحها، عناوين الشبابيك، الملفات والرسائل.'),h('h2',null,'مين بيشوفه'),h('p',null,'إنت والمسؤول بس. المسؤول بيوصله تنبيه لو وقفت أو قفلت قبل نهاية الدوام، والبريك مش بيعمل تنبيه. البيانات بتتمسح بعد 70 يوم.'),b,h('p',{cls:'err'})))}
  const stb=h('span'),box=h('div'),nav=dayNav(me.id,me.name,box),pair=h('section');
  const dev=()=>{if(me.device){pair.replaceChildren(h('div',{cls:'bar'},h('span',{cls:'mute'},'الجهاز المربوط: '+me.device),sure('افصل الجهاز','متأكد؟ اضغط تاني',async()=>{await rpc('unlink_device');await boot()}),h('p',{cls:'err'})));return}
    const c=h('div');pair.replaceChildren(h('div',{cls:'panel'},h('h2',{style:'margin-top:0'},'اربط جهازك'),h('ol',null,h('li',null,'حمّل البرنامج وثبّته، وافتحه من سطح المكتب.'),h('li',null,'اختار "موظف"، وادخل بالإيميل والباسورد، وهيتربط لوحده.'),h('li',null,'لو طلب كود، هاته من هنا.')),h('div',{cls:'bar'},h('a',{cls:'btn',href:MAC?'download/Wasla-Mac.zip':'download/Wasla-Setup.exe',download:true},MAC?'تحميل برنامج ماك (تجريبي)':'تحميل برنامج ويندوز'),button('كود ربط الجهاز',async()=>{const k=await rpc('new_pair_code'),end=Date.now()+6e5,l=h('p',{cls:'mute'});c.replaceChildren(h('div',{cls:'code'},k),l);const f=()=>{if(!c.isConnected)return clearInterval(i);const s=Math.max(0,Math.round((end-Date.now())/1000));l.textContent=s?'صالح لمدة '+Math.floor(s/60)+':'+pad(s%60):'الكود انتهى، اطلب واحد جديد';if(!s)clearInterval(i)},i=setInterval(f,1000);f()},'primary')),c,h('p',{cls:'err'})))};
  const st=()=>stb.replaceChildren(badge(status({...me.live,mode:me.live?.mode||'off',ended:me.live?'x':'',joined:true,consent:true,stale:me.live&&!me.live.phone&&Date.now()-me.live.seen>18e4})));st();if(!PHONE)dev();const pn=PHONE||me.live?.phone&&me.live.mode!=='off'?punch(async()=>{me=await rpc('whoami');pn.draw();st();await nav.load()}):null;
  shell('me',h('div',{cls:'bar'},h('h1',null,'أهلًا '+me.name),stb,h('span',{cls:'sp'}),h('span',{cls:'mute'},'دوامك من '+t12(me.shiftStart)+' لـ '+t12(me.shiftEnd))),pn?.el,pair,PHONE?getApp():null,nav.el,h('p',{cls:'err'}),box);
  mine.tick=async()=>{const o=me.device,x=await rpc('whoami');if(x.role!=='employee')return boot();me=x;if(v!==view)return;st();pn?.draw();if(o!==me.device&&!PHONE)dev();if(nav.isToday())await nav.load()};await nav.load()}

async function route(){
  T.conv?.talk?.stop();T.conv=null;T.own?.show(false);
  const v=++view,[r,id]=location.hash.slice(1).split('/');clearInterval(timer);let tick=null;
  try{if(me.role==='admin'){if(r==='ai'){await ai(v);tick=async()=>watch(await rpc('admin_live'))}else if(r==='chat'){await chat(v,id);tick=async()=>watch(await rpc('admin_live'))}else if(r==='account'){await account();tick=async()=>watch(await rpc('admin_live'))}else if(r==='reports'){await reports(v);tick=async()=>watch(await rpc('admin_live'))}else if(r==='emp'&&id){await emp(v,id);tick=()=>emp.tick()}else{await live(v);tick=()=>live.load()}timer=v===view?setInterval(()=>tick().catch(()=>{}),15000):timer}
    else if(r==='chat'&&me.consent)await chat(v);else if(r==='reports')await reports(v);else{await mine(v);if(me.consent&&v===view)timer=setInterval(()=>mine.tick().catch(()=>{}),30000)}}catch(x){toast(x.message)}}
async function boot(){
  const st=location.hash.match(/^#setup\/([0-9a-f]{64})(?:\/([a-z0-9_.-]{3,30}))?$/);if(st)return setup(st[1],st[2]);
  const jn=location.hash.match(/^#join\/([0-9a-f]{64})$/);if(jn){await sb.auth.signOut({scope:'local'});return join(jn[1])}
  const{data:{session}}=await sb.auth.getSession();if(!session){const q=new URLSearchParams(location.search+'&'+location.hash.slice(1));return login(q.get('error')?'الدخول ماكملش، جرّب تاني':'')}
  try{me=await rpc('whoami')}catch(x){return login(x.message)}
  if(me.role==='none'){const m=session.user.email;await sb.auth.signOut();return login('الحساب '+m+' لسه مش مضاف. كلم المسؤول يضيفك بالإيميل ده.')}
  const as=SS.get('wasla-app');if(as&&me.role==='employee'&&me.consent){SS.set('wasla-app',null);const k=await rpc('new_pair_code');app.replaceChildren(h('p',{cls:'load'},'تمام، بيرجعك للبرنامج...'));location.replace('http://127.0.0.1:47821/#pair='+k+'.'+as);return}
  if(me.role==='admin'&&!A.on){try{A.ctx=A.ctx||new AudioContext();A.ctx.resume().catch(()=>{});await new Promise(r=>setTimeout(r,150));A.on=A.ctx.state==='running'}catch{}}
  await T.start().catch(()=>{});await route()}
(async()=>{try{const c=await(await fetch('config.json',{cache:'no-store'})).json();if(!c.url){app.replaceChildren(h('p',{cls:'load'},'الموقع لسه بيتجهز.'));return}
  sb=supabase.createClient(c.url,c.key,{auth:{flowType:'pkce'}});sb.fnUrl=c.url+'/functions/v1/admin-setup';sb.key=c.key;sb.google=c.google===true;addEventListener('hashchange',()=>/^#(setup|join)\//.test(location.hash)?boot():me&&route());await boot()}catch(x){app.replaceChildren(h('p',{cls:'load'},'الموقع مش بيفتح دلوقتي، جرّب كمان شوية.'))}})();
