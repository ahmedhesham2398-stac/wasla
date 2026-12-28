'use strict';
const U=navigator.userAgent,ios=/iPhone|iPad|iPod/.test(U)||(/Macintosh/.test(U)&&navigator.maxTouchPoints>1),inApp=/FBAN|FBAV|Instagram|WhatsApp|; wv\)/.test(U)||(ios&&!/Safari\//.test(U));
let dev=ios?'ios':/Android/.test(U)?'android':/Macintosh/.test(U)?'mac':'win',bip=null;
const G='ادخل بالإيميل والباسورد بتوعك، واقرا الموافقة ووافق. أول مرة؟ اعمل الباسورد من لينك الدعوة اللي جالك من المسؤول.',S='اضغط "ابدأ الشغل" أول الدوام، و"بريك" لما تقوم، و"خلصت الشغل" في الآخر.';
const D={
  win:{n:'ويندوز',b:['نزّل برنامج ويندوز','download/Wasla-Setup.exe',true],s:['افتح الملف اللي نزل. لو ويندوز طلع تحذير، اضغط More info وبعدها Run anyway، لأن البرنامج لسه من غير شهادة توقيع.','افتح "وصلة" من سطح المكتب، واختار "موظف".',G,S]},
  mac:{n:'ماك',b:['نزّل برنامج ماك (تجريبي)','download/Wasla-Mac.zip',true],s:['لازم يكون عندك Google Chrome أو Edge.','افتح الملف واسحب Wasla لمجلد Applications، وافتحه.','لو ماك رفض: System Settings، ثم Privacy & Security، وانزل تحت واضغط Open Anyway.','اختار "موظف".',G,S]},
  android:{n:'أندرويد',b:['افتح وصلة','./?as=employee'],s:['افتح الصفحة دي من Chrome.','من قائمة الـ 3 نقط اختار "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية".','افتح "وصلة" من الشاشة الرئيسية، واختار "دخول الموظف".',G,S]},
  ios:{n:'آيفون',b:['افتح وصلة','./?as=employee'],s:['افتح الصفحة دي من Safari.','اضغط زرار المشاركة، واختار "إضافة إلى الشاشة الرئيسية"، وبعدها "إضافة".','افتح "وصلة" من الشاشة الرئيسية، واختار "دخول الموظف".',G,S]}};
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x)e.textContent=x;return e};
function draw(){
  const T=document.getElementById('tabs'),B=document.getElementById('body'),d=D[dev],ph=dev==='ios'||dev==='android';
  T.replaceChildren(...Object.keys(D).map(k=>{const b=el('button','',D[k].n);b.setAttribute('role','tab');b.setAttribute('aria-selected',String(k===dev));b.onclick=()=>{dev=k;draw()};return b}));
  const a=el('a','btn primary big',d.b[0]);a.href=d.b[1];if(d.b[2])a.download='';const o=el('ol');for(const s of d.s)o.append(el('li','',s));
  const w=ph&&inApp?el('p','panel','إنت فاتح اللينك من جوه تطبيق تاني. افتحه من '+(dev==='ios'?'Safari':'Chrome')+' عشان يتثبت.'):'';
  const i=dev==='android'&&bip?el('button','primary big','ثبّت التطبيق'):'';if(i)i.onclick=()=>{bip.prompt();bip=null;draw()};
  const f=el('div','panel');f.hidden=true;f.append(el('b','','ضغطت ومانزلش؟'));const q=el('ol');for(const x of['اضغط Ctrl وJ مع بعض، هتفتح صفحة التنزيلات.','Chrome: دوس على السهم أو الـ 3 نقط جنب Wasla-Setup، واختار Keep أو "الاحتفاظ".','Edge: دوس على الـ 3 نقط جنب الملف، ثم Keep، ثم Show more، ثم Keep anyway.','لو فاتح اللينك من جوه واتساب أو ماسنجر، انسخه وافتحه في Chrome أو Edge.'])q.append(el('li','',x));f.append(q);
  if(dev==='win')a.addEventListener('click',()=>{f.hidden=false});
  B.replaceChildren(...(ph?[w,i,o,a]:[a,f,o]).filter(Boolean))}
addEventListener('beforeinstallprompt',e=>{e.preventDefault();bip=e;draw()});draw();
