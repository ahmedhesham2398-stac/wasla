'use strict';
/* شات ومكالمات وصلة: نفس الملف في الموقع وفي برنامج الكمبيوتر */
const Wasla=(()=>{
const E=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const B=(x,c,f)=>{const b=E('button',c,x);b.type='button';b.onclick=f;return b};
const tm=v=>new Date(v).toLocaleTimeString('ar-EG-u-nu-latn',{hour:'numeric',minute:'2-digit'}),dy=v=>new Date(v).toLocaleDateString('ar-EG-u-nu-latn',{weekday:'long',day:'numeric',month:'long'}),ss=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
const micErr=e=>e&&['NotAllowedError','SecurityError'].includes(e.name)?'المايك مقفول. اسمح لوصلة تستخدم المايك من إعدادات المتصفح أو الجهاز.':e&&e.name==='NotFoundError'?'مفيش مايك متوصل بالجهاز.':e&&e.name==='NotReadableError'?'المايك مستخدم في برنامج تاني.':(e&&/[\u0600-\u06ff]/.test(e.message)?e.message:'حصلت مشكلة، جرّب تاني');
const mic=()=>{if(!navigator.mediaDevices)throw new Error('المتصفح ده مش بيدعم المايك');return navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})};
let ctx=null;const tone=(fs,d,g=.2)=>{try{ctx=ctx||new AudioContext();ctx.resume();const t=ctx.currentTime,v=ctx.createGain();v.gain.value=g;v.connect(ctx.destination);fs.forEach((f,i)=>{const o=ctx.createOscillator();o.frequency.value=f;o.connect(v);o.start(t+i*d);o.stop(t+i*d+d*.85)})}catch{}};
addEventListener('pointerdown',()=>{try{ctx=ctx||new AudioContext();ctx.resume()}catch{}if('Notification'in window&&Notification.permission==='default')try{Notification.requestPermission()}catch{}},{once:true});
const note=(t,b)=>{if('Notification'in window&&Notification.permission==='granted'&&!document.hasFocus())try{const n=new Notification(t,{body:b,icon:'icon.svg',tag:'wasla'});n.onclick=()=>{focus();n.close()}}catch{}};
const chime=()=>tone([660,880],.14,.18);

/* توصيل لحظي: الإشارة مفيهاش محتوى، ولو وقفت بنسأل كل شوية */
function listen(sb,cb){
  let topic=null,ch=null,ok=false,got=false,t=null,dead=false,busy=false,again=false;
  const hit=async()=>{if(dead)return;if(busy){again=true;return}busy=true;clearTimeout(t);try{await cb()}catch{}busy=false;if(again){again=false;return hit()}t=setTimeout(hit,ok&&got?25000:5000)};
  document.addEventListener('visibilitychange',()=>document.hidden||hit());
  return{hit,topic(x){if(!x||x===topic||!sb)return;topic=x;if(ch)sb.removeChannel(ch);ch=sb.channel(x).on('broadcast',{event:'ping'},()=>{got=true;hit()}).subscribe(s=>{ok=s==='SUBSCRIBED'})},stop(){dead=true;clearTimeout(t);if(ch)sb.removeChannel(ch)}}}

/* المكالمة */
function phone({api,adm}){
  let pc=null,id=null,emp=null,name='',st='idle',stream=null,mute=false,t0=0,tick=null,ringer=null,limit=null,seen=null;
  const box=E('div','callbar');box.hidden=true;box.setAttribute('role','dialog');box.setAttribute('aria-label','مكالمة');document.body.append(box);const au=E('audio');au.autoplay=true;au.setAttribute('playsinline','');document.body.append(au);
  const call=(op,p={})=>api(op,{...p,...(adm?{emp}:{})});
  const ui=(txt,...bs)=>{const m=E('div','ct');m.append(E('b','',name),E('span','',txt));box.replaceChildren(m,...bs);box.hidden=false};
  const quiet=()=>{clearInterval(ringer);ringer=null;clearTimeout(limit)};
  const reset=msg=>{quiet();clearInterval(tick);if(pc){pc.onconnectionstatechange=null;pc.close()}pc=null;stream?.getTracks().forEach(x=>x.stop());stream=null;au.srcObject=null;id=null;st='idle';mute=false;document.body.classList.remove('ringing');if(msg){ui(msg,B('تمام','',()=>{box.hidden=true}));const s=msg;setTimeout(()=>{if(st==='idle'&&box.textContent.includes(s))box.hidden=true},6000)}else box.hidden=true};
  const hang=msg=>{const i=id;const e=emp;reset(msg||'المكالمة خلصت');if(i)api('end',{id:i,...(adm?{emp:e}:{})}).catch(()=>{})};
  const live=()=>{st='live';quiet();t0=Date.now();tone([520],.12);const d=()=>ui('على الخط '+ss(Math.floor((Date.now()-t0)/1000))+(mute?'، المايك مقفول':''),B(mute?'افتح المايك':'اقفل المايك','',()=>{mute=!mute;stream.getAudioTracks().forEach(x=>x.enabled=!mute);d()}),B('إنهاء','red',()=>hang()));d();tick=setInterval(()=>{const s=box.querySelector('span');if(s)s.textContent='على الخط '+ss(Math.floor((Date.now()-t0)/1000))+(mute?'، المايك مقفول':'')},1000)};
  const peer=()=>{pc=new RTCPeerConnection({iceServers:[{urls:['stun:stun.l.google.com:19302','stun:stun.cloudflare.com:3478']}]});stream.getTracks().forEach(x=>pc.addTrack(x,stream));pc.ontrack=e=>{au.srcObject=e.streams[0];au.play().catch(()=>{})};const me=pc;
    pc.onconnectionstatechange=()=>{if(pc!==me)return;const s=pc.connectionState;if(s==='connected'&&st!=='live')live();else if(s==='failed')hang(st==='live'?'الاتصال اتقطع':'شبكة النت منعت المكالمة المباشرة. ابعت رسالة صوتية بدالها.');else if(s==='disconnected')setTimeout(()=>{if(pc===me&&pc.connectionState==='disconnected')hang('الاتصال اتقطع')},8000)}};
  const gathered=p=>new Promise(r=>{if(p.iceGatheringState==='complete')return r();const d=()=>{clearTimeout(t);r()},t=setTimeout(d,2500);p.addEventListener('icegatheringstatechange',()=>p.iceGatheringState==='complete'&&d())});
  const wait=()=>{limit=setTimeout(()=>hang('شبكة النت منعت المكالمة المباشرة. ابعت رسالة صوتية بدالها.'),20000)};
  async function start(e,n){if(st!=='idle')return;emp=e;name=n;st='calling';ui('بيفتح المايك...',B('إلغاء','red',()=>hang('اتلغت')));
    try{stream=await mic();if(st!=='calling')return reset();peer();const p=pc;await p.setLocalDescription(await p.createOffer());await gathered(p);if(pc!==p)return;const r=await call('call',{offer:p.localDescription.sdp});if(pc!==p){api('end',{id:r.id,emp:e}).catch(()=>{});return}
      id=r.id;ui('بيرن...',B('إلغاء','red',()=>hang('اتلغت')));ringer=setInterval(()=>tone([440,480],.4,.08),3000);limit=setTimeout(()=>hang(name+' ماردش'),45000)}catch(x){reset(micErr(x))}}
  async function accept(c){quiet();name='المسؤول';document.body.classList.remove('ringing');st='joining';ui('بيوصّل...',B('إنهاء','red',()=>hang()));
    try{stream=await mic();if(st!=='joining')return;peer();const p=pc;await p.setRemoteDescription({type:'offer',sdp:c.offer});await p.setLocalDescription(await p.createAnswer());await gathered(p);if(pc!==p)return;await call('answer',{id:c.id,answer:p.localDescription.sdp});wait()}catch(x){hang(micErr(x))}}
  async function update(c){
    if(!c)return;const over=['ended','declined','missed'].includes(c.state);
    if(id===c.id&&over)return reset(c.state==='declined'?name+' رفض المكالمة':c.state==='missed'?(adm?name+' ماردش':'مكالمة فايتة'):'المكالمة خلصت');
    if(adm){if(id===c.id&&c.state==='active'&&c.answer&&pc&&!pc.remoteDescription&&st==='calling'){st='joining';quiet();ui('بيوصّل...',B('إنهاء','red',()=>hang()));wait();try{await pc.setRemoteDescription({type:'answer',sdp:c.answer})}catch{hang('المكالمة ماكملتش')}}return}
    if(id===c.id&&c.state==='active'&&st==='ring')return reset('اترد عليها من جهاز تاني');
    if(st==='idle'&&c.state==='ringing'&&c.offer&&seen!==c.id){seen=c.id;id=c.id;name='المسؤول بيتصل بيك';st='ring';document.body.classList.add('ringing');ui('المايك هيفتح بس لو رديت',B('رد','green',()=>accept(c)),B('رفض','red',()=>hang('رفضت المكالمة')));const r=()=>{tone([740,590,740,590],.18,.3);navigator.vibrate&&navigator.vibrate([300,150,300])};r();ringer=setInterval(r,2200);note('المسؤول بيتصل بيك','افتح وصلة عشان ترد')}}
  addEventListener('pagehide',()=>{if(id)hang()});
  return{start,update,busy:()=>st!=='idle',emp:()=>emp}}

/* المحادثة */
function talk({api,adm,emp,root,call,onUnread}){
  let last=0,seen=0,shown=false,rec=null,day='';const P=emp?{emp}:{},rows=new Map();
  const list=E('div','msgs'),err=E('p','err'),ta=E('textarea');list.setAttribute('aria-live','polite');err.setAttribute('role','alert');ta.rows=1;ta.maxLength=2000;ta.placeholder='اكتب رسالة';ta.setAttribute('aria-label','اكتب رسالة');
  const send=B('ابعت','primary',()=>go()),rb=B('تسجيل صوت','',()=>record()),bar=E('div','compose'),rbar=E('div','compose rec');rbar.hidden=true;bar.append(ta,send,rb);
  root.replaceChildren(list,rbar,bar,err);
  ta.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!matchMedia('(pointer:coarse)').matches){e.preventDefault();go()}};ta.oninput=()=>{ta.style.height='auto';ta.style.height=Math.min(ta.scrollHeight+2,140)+'px'};
  const safe=async f=>{err.textContent='';try{await f()}catch(x){err.textContent=micErr(x)}};
  const go=()=>safe(async()=>{const b=ta.value.trim();if(!b||send.disabled)return;send.disabled=true;try{await api('text',{...P,body:b});ta.value='';ta.style.height='auto';await refresh()}finally{send.disabled=false;ta.focus()}});
  const CT={ended:'مكالمة صوت',declined:'مكالمة اترفضت',missed:'مكالمة فايتة'};
  function add(m){
    const d=dy(m.at);if(d!==day){day=d;list.append(E('div','dsep',d))}
    if(m.kind==='call'){list.append(E('div','csep',CT[m.body]+(m.secs?' '+ss(m.secs):'')+'، '+tm(m.at)));return}
    const w=E('div','msg '+(m.mine?'me':'you')),f=E('small','',tm(m.at));
    if(m.kind==='text')w.append(E('p','',m.body));else{const b=B('▶ رسالة صوتية '+ss(m.secs),'vplay',()=>safe(async()=>{b.disabled=true;try{const a=await api('audio',{...P,id:m.id});if(!a)throw new Error('التسجيل اتمسح، التسجيلات بتفضل 90 يوم');const u=Uint8Array.from(atob(a.data),c=>c.charCodeAt(0)),p=E('audio');p.controls=true;p.src=URL.createObjectURL(new Blob([u],{type:a.mime}));b.replaceWith(p);p.play().catch(()=>{})}finally{b.disabled=false}}));w.append(b)}
    w.append(f);list.append(w);if(m.mine)rows.set(m.id,[f,m.at])}
  async function refresh(){
    const r=await api('get',{...P,after:last}),end=list.scrollHeight-list.scrollTop-list.clientHeight<80;let fresh=false;
    for(const m of r.messages)if(m.id>last){fresh=fresh||(!m.mine&&m.kind!=='call'&&last>0);last=m.id;add(m)}
    if(!list.childNodes.length)list.append(E('p','mute none','لسه مفيش رسايل.'));else if(last)list.querySelector('.none')?.remove();
    seen=r.seen;for(const[i,[f,a]]of rows)if(i<=seen){f.textContent=tm(a)+'، اتشافت';rows.delete(i)}
    if(r.messages.length&&(end||r.messages.some(m=>m.mine)))list.scrollTop=list.scrollHeight;
    let u=r.unread;if(u&&shown&&!document.hidden){api('read',P).catch(()=>{});u=0}
    onUnread&&onUnread(u,fresh);if(call&&r.call&&(!adm||call.emp()===emp))await call.update(r.call);return r}
  async function record(){await safe(async()=>{
    const s=await mic(),T=['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(x=>window.MediaRecorder&&MediaRecorder.isTypeSupported(x));if(!T){s.getTracks().forEach(x=>x.stop());throw new Error('المتصفح ده مش بيدعم التسجيل')}
    const m=new MediaRecorder(s,{mimeType:T,audioBitsPerSecond:24000}),C=[],t=Date.now(),lb=E('span','','بيسجل 0:00');let keep=false;rec=m;m.ondataavailable=e=>e.data.size&&C.push(e.data);
    const iv=setInterval(()=>{const n=Math.floor((Date.now()-t)/1000);lb.textContent='بيسجل '+ss(n)+' من 1:00';if(n>=60){keep=true;m.stop()}},250);
    m.onstop=()=>safe(async()=>{clearInterval(iv);s.getTracks().forEach(x=>x.stop());rec=null;rbar.hidden=true;bar.hidden=false;if(!keep||!C.length)return;const d=await new Promise((r,j)=>{const f=new FileReader();f.onload=()=>r(String(f.result).split(',').pop());f.onerror=j;f.readAsDataURL(new Blob(C,{type:T}))});await api('voice',{...P,mime:T,data:d,secs:Math.max(1,Math.round((Date.now()-t)/1000))});await refresh()});
    rbar.replaceChildren(E('i','rdot'),lb,B('ابعت','primary',()=>{keep=true;m.stop()}),B('إلغاء','',()=>m.stop()));rbar.hidden=false;bar.hidden=true;m.start(1000)})}
  return{refresh,show(v){shown=v;if(v){list.scrollTop=list.scrollHeight;refresh().catch(()=>{})}},stop(){shown=false;rec&&rec.state!=='inactive'&&rec.stop()}}}
return{listen,phone,talk,chime,note}})();
