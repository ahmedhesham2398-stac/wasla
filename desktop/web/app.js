const PM=location.hash.match(/^#pair=([A-Z0-9]{8})\.([0-9a-f]{32})$/);history.replaceState(null,'','/');let emp=!!PM,st,lastApps=0;
const acts={off:[['start','ابدأ الشغل']],working:[['break','بريك'],['end','خلصت الشغل']],break:[['resume','رجعت أشتغل'],['end','خلصت الشغل']]};
function draw(s){
  st=s;$('pair').hidden=s.linked||!emp;$('pick').hidden=s.linked||emp;$('emp').hidden=!s.linked;if(!s.linked&&s.syncErr&&!$('perr').textContent)$('perr').textContent=s.syncErr;
  $('sync').textContent=s.syncErr?s.syncErr+'. شغلك محفوظ وهيتبعت لما الاتصال يرجع.':s.syncedMs?'آخر تحديث للموقع '+clock(s.syncedMs):'';
  $('hero').className='hero '+s.mode;$('logo').src=s.mode==='off'?'/logo.svg':'/logo-white.svg';
  $('label').textContent=s.idle?'مفيش حركة من '+clock(s.sinceMs):LABEL[s.mode]+(s.mode==='working'?' من '+clock(s.sinceMs):'');$('clock').textContent=hms(s.workMs);
  document.title=(s.mode==='working'?'● بيتابع | ':s.mode==='break'?'بريك | ':'')+'وصلة';
  $('sub').textContent=s.mode==='off'?(s.inShift?'':'إنت بره الدوام. ')+'الدوام من '+t12(s.settings.start)+' لـ '+t12(s.settings.end):'هتقف لوحدها الساعة '+clock(s.shiftEndMs)+(s.breakMs?'، والبريك لحد دلوقتي '+hm(s.breakMs):'');
  acts[s.mode].concat([null]).slice(0,2).forEach((a,i)=>{const b=$('a'+(i+1));b.hidden=!a;if(a){b.textContent=a[1];b.dataset.a=a[0];b.disabled=a[0]==='start'&&!s.inShift}});
  $('now').hidden=s.mode!=='working';$('cur').textContent=s.current||'...';
  if(Date.now()-lastApps>4000){lastApps=Date.now();apps(s.date)}
}
async function apps(d){const day=await(await fetch('/api/day?date='+d)).json();const u=$('apps');u.replaceChildren();
  const l=byApp(day.segments);if(!l.length)u.append(el('li','','لسه مفيش حاجة اتسجلت'));
  for(const[a,v]of l.slice(0,8)){const li=el('li');li.append(el('span','',a),el('span','num',hms(v)));u.append(li)}}
for(const id of['a1','a2'])$(id).onclick=async e=>{$('err').textContent='';try{lastApps=0;draw(await post('/api/action',{action:e.target.dataset.a}))}catch(x){$('err').textContent=x.message}};
$('pair').onsubmit=async e=>{e.preventDefault();$('perr').textContent='بيربط...';try{const s=await post('/api/pair',{code:$('code').value});$('perr').textContent='';$('code').value='';draw(s)}catch(x){$('perr').textContent=x.message}};
const es=new EventSource('/api/stream?who=employee');
es.onmessage=e=>draw(JSON.parse(e.data));
es.onerror=()=>{$('label').textContent='البرنامج وقف، اقفل الشباك وافتح وصلة تاني'};
es.onopen=()=>{$('err').textContent=''};
const run=async(e,f)=>{$(e).textContent='';try{await f()}catch(x){$(e).textContent=x.message}};
$('asemp').onclick=()=>{emp=true;draw(st)};$('back').onclick=()=>{emp=false;$('perr').textContent='';draw(st)};
$('asadmin').onclick=()=>run('kerr',async()=>{await post('/api/admin');setTimeout(()=>window.close(),1500)});
$('gmail').onclick=()=>run('perr',async()=>{location.href=(await post('/api/link')).url});
if(PM)run('perr',async()=>{$('perr').textContent='بيربط الجهاز...';const s=await post('/api/pair',{code:PM[1],state:PM[2]});$('perr').textContent='';draw(s)});
