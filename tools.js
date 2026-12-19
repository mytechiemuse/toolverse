"use strict";
const $=(s,r=document)=>r.querySelector(s),T={};
const h=(r,x)=>{r.innerHTML=x};
const dl=(b,n)=>{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=n;a.click()};
const num=(r,i)=>parseFloat($('#'+i,r).value);
const f=(n,d=2)=>isFinite(n)?(+n.toFixed(d)).toLocaleString():'—';
const cp=(r,s)=>navigator.clipboard&&navigator.clipboard.writeText($(s,r).value);

/* ---------- image tools (all processed locally with canvas) ---------- */
function IMG(r,opts,proc){
 h(r,`<label>Choose an image<input type=file id=f accept="image/*"></label><div class=row>${opts}</div><p id=o aria-live=polite>Select an image to begin.</p><img id=p alt="Processed image preview" style="max-width:100%" hidden><br><button class=btn id=d disabled>Download</button>`);
 let im,blob,ext;const g=i=>$('#'+i,r);
 const run=()=>{if(!im)return;const c=document.createElement('canvas');const[m,q,e]=proc(im,c,g);c.toBlob(b=>{if(!b){g('o').textContent='This format is not supported by your browser.';return}blob=b;ext=e;g('p').src=URL.createObjectURL(b);g('p').hidden=false;g('o').textContent=`${c.width}×${c.height}px · ${(b.size/1024).toFixed(1)} KB`;g('d').disabled=false},m,q)};
 g('f').onchange=e=>{const fl=e.target.files[0];if(!fl)return;im=new Image();im.onload=run;im.onerror=()=>{g('o').textContent='Could not read this file as an image.'};im.src=URL.createObjectURL(fl)};
 r.addEventListener('input',e=>{if(e.target.id!='f')run()});
 g('d').onclick=()=>dl(blob,'toolverse-image.'+ext);
}
const dr=(c,im,w,H,bg)=>{c.width=w;c.height=H;const x=c.getContext('2d');if(bg){x.fillStyle=bg;x.fillRect(0,0,w,H)}x.drawImage(im,0,0,w,H)};
T['image-compressor']=r=>IMG(r,'<label>Quality <input id=q type=range min=10 max=95 value=70></label>',(im,c,g)=>{dr(c,im,im.width,im.height,'#fff');return['image/jpeg',g('q').value/100,'jpg']});
T['image-resizer']=r=>IMG(r,'<label>Width (px)<input id=w type=number min=1 max=8000 placeholder=auto></label><label>Height (px)<input id=hh type=number min=1 max=8000 placeholder=auto></label>',(im,c,g)=>{let w=+g('w').value,H=+g('hh').value;if(!w&&!H){w=im.width;H=im.height}else if(!H)H=Math.round(w*im.height/im.width);else if(!w)w=Math.round(H*im.width/im.height);dr(c,im,Math.min(w,8000),Math.min(H,8000));return['image/png',1,'png']});
T['jpg-to-png-converter']=r=>IMG(r,'',(im,c)=>{dr(c,im,im.width,im.height);return['image/png',1,'png']});
T['png-to-jpg-converter']=r=>IMG(r,'<label>Quality <input id=q type=range min=40 max=100 value=92></label>',(im,c,g)=>{dr(c,im,im.width,im.height,'#fff');return['image/jpeg',g('q').value/100,'jpg']});
T['image-to-webp-converter']=r=>IMG(r,'<label>Quality <input id=q type=range min=30 max=100 value=85></label>',(im,c,g)=>{dr(c,im,im.width,im.height);return['image/webp',g('q').value/100,'webp']});
T['image-cropper']=r=>IMG(r,'<label>X<input id=x type=number min=0 value=0></label><label>Y<input id=y type=number min=0 value=0></label><label>Width<input id=w type=number min=1 placeholder=full></label><label>Height<input id=hh type=number min=1 placeholder=full></label>',(im,c,g)=>{const x=Math.min(+g('x').value||0,im.width-1),y=Math.min(+g('y').value||0,im.height-1),w=Math.min(+g('w').value||im.width,im.width-x),H=Math.min(+g('hh').value||im.height,im.height-y);c.width=w;c.height=H;c.getContext('2d').drawImage(im,x,y,w,H,0,0,w,H);return['image/png',1,'png']});
T['image-background-color-changer']=r=>IMG(r,'<label>Background colour<input id=k type=color value="#0b1530"></label>',(im,c,g)=>{dr(c,im,im.width,im.height,g('k').value);return['image/png',1,'png']});
T['image-preview-tool']=r=>IMG(r,'',(im,c)=>{dr(c,im,im.width,im.height);return['image/png',1,'png']});

/* ---------- text tools ---------- */
function TXT(r,x,fn,out=1){
 h(r,`<label>Input<textarea id=i rows=8></textarea></label><div class=row>${x}</div>${out?'<label>Result<textarea id=o rows=8 readonly></textarea></label><button class=btn id=cp>Copy result</button>':'<div class=res id=o aria-live=polite></div>'}`);
 const run=()=>{let v;try{v=fn($('#i',r).value,r)}catch(e){v='Error: '+e.message;out=out}out?$('#o',r).value=v:$('#o',r).innerHTML=v};
 r.oninput=run;r.onchange=run;run();if(out)$('#cp',r).onclick=()=>cp(r,'#o');
}
T['word-counter']=r=>TXT(r,'',t=>{const w=(t.match(/\S+/g)||[]).length;return `<b>${w}</b> words · <b>${t.length}</b> characters · <b>${(t.match(/[.!?]+/g)||[]).length}</b> sentences · <b>${t.split(/\n\s*\n/).filter(x=>x.trim()).length}</b> paragraphs · about <b>${Math.ceil(w/238)}</b> min read`},0);
T['character-counter']=r=>TXT(r,'',t=>`<b>${[...t].length}</b> characters · <b>${t.replace(/\s/g,'').length}</b> without spaces · <b>${t?t.split('\n').length:0}</b> lines`,0);
T['text-case-converter']=r=>TXT(r,'<label>Case <select id=m><option value=u>UPPERCASE<option value=l>lowercase<option value=t>Title Case<option value=s>Sentence case<option value=c>camelCase</select></label>',(t,r)=>{const l=t.toLowerCase();return{u:t.toUpperCase(),l,t:l.replace(/\b\w/g,c=>c.toUpperCase()),s:l.replace(/(^\s*|[.!?]\s+)([a-z])/g,(a,b,c)=>b+c.toUpperCase()),c:l.replace(/[^a-z0-9]+(.)/g,(a,c)=>c.toUpperCase())}[$('#m',r).value]});
T['remove-duplicate-lines']=r=>TXT(r,'<label><input type=checkbox id=c> Ignore letter case</label>',(t,r)=>{const s=new Set,ic=$('#c',r).checked;return t.split('\n').filter(l=>{const k=ic?l.toLowerCase():l;if(s.has(k))return false;s.add(k);return true}).join('\n')});
T['text-reverser']=r=>TXT(r,'<label>Mode <select id=m><option value=c>Reverse characters<option value=w>Reverse word order<option value=l>Reverse line order</select></label>',(t,r)=>{const m=$('#m',r).value;return m=='c'?[...t].reverse().join(''):m=='w'?t.split(/\s+/).reverse().join(' '):t.split('\n').reverse().join('\n')});
T['lorem-ipsum-generator']=r=>{h(r,'<label>Paragraphs (1-50)<input id=n type=number min=1 max=50 value=3></label><button class=btn id=g>Generate</button><button class=btn id=cp>Copy</button><label>Result<textarea id=o rows=10 readonly></textarea></label>');
 const W='lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat'.split(' ');
 const rnd=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n;
 const g=()=>{const n=Math.min(50,Math.max(1,+$('#n',r).value||1));$('#o',r).value=Array.from({length:n},()=>{const s=[];for(let k=4+rnd(3);k--;){const w=Array.from({length:8+rnd(8)},()=>W[rnd(W.length)]).join(' ');s.push(w[0].toUpperCase()+w.slice(1)+'.')}return s.join(' ')}).join('\n\n')};
 $('#g',r).onclick=g;$('#cp',r).onclick=()=>cp(r,'#o');g()};

/* ---------- calculators ---------- */
function CALC(r,fs,fn){
 h(r,'<div class=row>'+fs.map(([i,l,v,t])=>`<label>${l}<input id=${i} type=${t||'number'} value="${v}" step=any></label>`).join('')+'</div><div class=res id=o aria-live=polite></div>');
 const run=()=>{const v=fs.map(([i,,,t])=>t?$('#'+i,r).value:num(r,i));$('#o',r).innerHTML=v.some(x=>x!==x)?'Please enter valid numbers.':fn(...v)};
 r.oninput=run;run();
}
T['percentage-calculator']=r=>CALC(r,[['a','Value A',20],['b','Value B',150]],(a,b)=>`<p>${f(a)}% of ${f(b)} = <b>${f(a*b/100)}</b></p><p>${f(a)} is <b>${f(a/b*100)}%</b> of ${f(b)}</p><p>Change from ${f(a)} to ${f(b)}: <b>${f((b-a)/a*100)}%</b></p>`);
T['age-calculator']=r=>CALC(r,[['d','Date of birth','2000-01-01','date']],d=>{if(!d)return'Pick a date of birth.';const b=new Date(d),n=new Date();if(b>n)return'Date of birth is in the future.';let y=n.getFullYear()-b.getFullYear(),m=n.getMonth()-b.getMonth(),D=n.getDate()-b.getDate();if(D<0){m--;D+=new Date(n.getFullYear(),n.getMonth(),0).getDate()}if(m<0){y--;m+=12}return`<b>${y}</b> years, <b>${m}</b> months, <b>${D}</b> days · ${f((n-b)/864e5,0)} days old`});
T['bmi-calculator']=r=>CALC(r,[['k','Weight (kg)',70],['c','Height (cm)',175]],(k,c)=>{if(k<=0||c<=0)return'Enter positive values.';const b=k/(c/100)**2;return`BMI <b>${f(b,1)}</b> — ${b<18.5?'Underweight':b<25?'Normal weight':b<30?'Overweight':'Obese'}. General guide only, not medical advice.`});
T['loan-calculator']=r=>CALC(r,[['p','Loan amount',100000],['r','Annual interest rate (%)',7],['y','Term (years)',10]],(p,rt,y)=>{if(p<=0||y<=0||rt<0)return'Enter valid positive values.';const n=y*12,i=rt/1200,m=i?p*i/(1-(1+i)**-n):p/n;return`Monthly payment <b>${f(m)}</b> · Total paid <b>${f(m*n)}</b> · Total interest <b>${f(m*n-p)}</b>`});
T['discount-calculator']=r=>CALC(r,[['p','Original price',100],['d','Discount (%)',25]],(p,d)=>`Final price <b>${f(p*(1-d/100))}</b> · You save <b>${f(p*d/100)}</b>`);
T['scientific-calculator']=r=>{h(r,'<label>Expression<input id=e value="sin(30)*2+sqrt(16)" autocomplete=off></label><label>Angles <select id=a><option value=d>Degrees<option value=r>Radians</select></label><div class=keys></div><button class=btn id=g>Calculate</button><div class=res id=o aria-live=polite></div>');
 const ev=()=>{try{let s=$('#e',r).value.replace(/\s+/g,'');if(!/^[\d+\-*/().^%a-z]*$/i.test(s))throw Error();
  s=s.replace(/[a-z]+/gi,w=>{w=w.toLowerCase();if(w=='pi')return Math.PI;if(w=='e')return Math.E;if(!['sin','cos','tan','sqrt','log','ln','abs'].includes(w))throw Error();return'F.'+w}).replace(/\^/g,'**');
  const D=$('#a',r).value=='d'?Math.PI/180:1,F={sin:x=>Math.sin(x*D),cos:x=>Math.cos(x*D),tan:x=>Math.tan(x*D),sqrt:Math.sqrt,log:Math.log10,ln:Math.log,abs:Math.abs};
  const v=Function('F','"use strict";return('+s+')')(F);$('#o',r).textContent=isFinite(v)?'= '+f(v,10):'Math error'}catch(x){$('#o',r).textContent='Error: please check your expression'}};
 const K='7 8 9 / ( ) 4 5 6 * sin( cos( 1 2 3 - tan( log( 0 . ^ + sqrt( ln( pi e % C ⌫'.split(' ');
 $('.keys',r).innerHTML=K.map(k=>`<button type=button>${k}</button>`).join('');
 $('.keys',r).onclick=e=>{if(e.target.tagName!='BUTTON')return;const k=e.target.textContent,i=$('#e',r);i.value=k=='C'?'':k=='⌫'?i.value.slice(0,-1):i.value+k;ev()};
 $('#g',r).onclick=ev;r.oninput=ev;ev()};

/* ---------- developer tools ---------- */
T['json-formatter']=r=>{h(r,'<label>JSON<textarea id=i rows=10 spellcheck=false>{"name":"TOOLVERSE","tools":30}</textarea></label><div class=row><button class=btn id=f>Format</button><button class=btn id=m>Minify</button><button class=btn id=cp>Copy</button></div><div class=res id=er aria-live=polite></div>');
 const g=n=>{try{const j=JSON.parse($('#i',r).value);$('#i',r).value=JSON.stringify(j,null,n);$('#er',r).textContent='Valid JSON ✓'}catch(e){$('#er',r).textContent='Invalid JSON: '+e.message}};
 $('#f',r).onclick=()=>g(2);$('#m',r).onclick=()=>g(0);$('#cp',r).onclick=()=>cp(r,'#i')};
T['base64-encoder-decoder']=r=>TXT(r,'<label>Mode <select id=m><option value=e>Encode<option value=d>Decode</select></label>',(t,r)=>$('#m',r).value=='e'?btoa(unescape(encodeURIComponent(t))):decodeURIComponent(escape(atob(t.trim()))));
T['url-encoder-decoder']=r=>TXT(r,'<label>Mode <select id=m><option value=e>Encode<option value=d>Decode</select></label>',(t,r)=>$('#m',r).value=='e'?encodeURIComponent(t):decodeURIComponent(t));
T['html-minifier']=r=>TXT(r,'',t=>t.replace(/<!--[\s\S]*?-->/g,'').replace(/>\s+</g,'><').replace(/\s{2,}/g,' ').trim());
T['color-code-converter']=r=>{h(r,'<div class=row><label>Pick a colour<input id=p type=color value="#0ea5e9"></label><label>HEX code<input id=x value="#0ea5e9"></label></div><div class=res id=o aria-live=polite></div>');
 const run=s=>{const m=/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(s.trim());if(!m){$('#o',r).textContent='Enter a valid HEX code such as #0ea5e9';return}let x=m[1];if(x.length==3)x=[...x].map(c=>c+c).join('');const[R,G,B]=[0,2,4].map(i=>parseInt(x.substr(i,2),16)),a=[R,G,B].map(v=>v/255),mx=Math.max(...a),mn=Math.min(...a),l=(mx+mn)/2,d=mx-mn;let H=0,S=0;if(d){S=d/(1-Math.abs(2*l-1));H=mx==a[0]?((a[1]-a[2])/d)%6:mx==a[1]?(a[2]-a[0])/d+2:(a[0]-a[1])/d+4;H=(H*60+360)%360}
  $('#o',r).innerHTML=`<p>HEX <b>#${x.toUpperCase()}</b></p><p>RGB <b>rgb(${R}, ${G}, ${B})</b></p><p>HSL <b>hsl(${Math.round(H)}, ${Math.round(S*100)}%, ${Math.round(l*100)}%)</b></p>`;return x};
 $('#p',r).oninput=e=>{$('#x',r).value=e.target.value;run(e.target.value)};
 $('#x',r).oninput=e=>{const x=run(e.target.value);if(x)$('#p',r).value='#'+x.toLowerCase().padStart(6,'0')};run('#0ea5e9')};

/* ---------- other tools ---------- */
T['qr-code-generator']=r=>{h(r,'<label>Text or URL<textarea id=i rows=3>https://example.com</textarea></label><div id=q class=qr aria-live=polite></div><button class=btn id=d>Download SVG</button>');
 let s='';const run=()=>{const t=$('#i',r).value.trim();if(!t){$('#q',r).textContent='Enter some text first.';s='';return}if(!window.qrcode){$('#q',r).textContent='QR library failed to load. Check your connection.';return}try{const q=qrcode(0,'M');q.addData(t);q.make();s=q.createSvgTag({scalable:true,margin:2});$('#q',r).innerHTML=s}catch(e){$('#q',r).textContent='That text is too long for a QR code.';s=''}};
 $('#i',r).oninput=run;$('#d',r).onclick=()=>s&&dl(new Blob([s],{type:'image/svg+xml'}),'qr-code.svg');run()};
T['random-password-generator']=r=>{h(r,'<label>Length (6-64)<input id=l type=number min=6 max=64 value=16></label><div class=row><label><input type=checkbox id=u checked> A-Z</label><label><input type=checkbox id=w checked> a-z</label><label><input type=checkbox id=n checked> 0-9</label><label><input type=checkbox id=s checked> Symbols</label></div><input id=o readonly aria-label="Generated password"><button class=btn id=g>Generate</button><button class=btn id=cp>Copy</button>');
 const P={u:'ABCDEFGHIJKLMNOPQRSTUVWXYZ',w:'abcdefghijklmnopqrstuvwxyz',n:'0123456789',s:'!@#$%^&*()-_=+[]{};:,.?'};
 const g=()=>{let c='';for(const k in P)if($('#'+k,r).checked)c+=P[k];if(!c){$('#o',r).value='Select at least one option';return}const n=Math.min(64,Math.max(6,+$('#l',r).value||16));$('#o',r).value=[...crypto.getRandomValues(new Uint32Array(n))].map(v=>c[v%c.length]).join('')};
 $('#g',r).onclick=g;$('#cp',r).onclick=()=>cp(r,'#o');g()};
T['random-number-generator']=r=>{CALC(r,[['a','Minimum',1],['b','Maximum',100],['c','How many (1-100)',1]],(a,b,c)=>{a=Math.ceil(a);b=Math.floor(b);if(a>b)return'Minimum must not exceed maximum.';c=Math.min(100,Math.max(1,c|0));return'<b>'+Array.from({length:c},()=>a+crypto.getRandomValues(new Uint32Array(1))[0]%(b-a+1)).join(', ')+'</b>'});
 r.insertAdjacentHTML('beforeend','<button class=btn id=g>Generate again</button>');$('#g',r).onclick=()=>r.dispatchEvent(new Event('input'))};
T['unit-converter']=r=>{const U={Length:{m:1,km:1e3,cm:.01,mm:.001,mi:1609.344,yd:.9144,ft:.3048,in:.0254},Weight:{kg:1,g:.001,mg:1e-6,lb:.45359237,oz:.028349523},Volume:{L:1,mL:.001,gal:3.785411784,qt:.946352946,cup:.2365882365},Temperature:{C:1,F:1,K:1}};
 const op=t=>Object.keys(U[t]).map(k=>`<option>${k}`).join('');
 h(r,`<div class=row><label>Type <select id=t>${Object.keys(U).map(k=>`<option>${k}`).join('')}</select></label><label>Value <input id=v type=number value=1 step=any></label><label>From <select id=a>${op('Length')}</select></label><label>To <select id=b>${op('Length')}</select></label></div><div class=res id=o aria-live=polite></div>`);
 const run=()=>{const t=$('#t',r).value,a=$('#a',r).value,b=$('#b',r).value,v=num(r,'v');if(v!==v){$('#o',r).textContent='Enter a valid number.';return}let o;if(t=='Temperature'){const c=a=='C'?v:a=='F'?(v-32)*5/9:v-273.15;o=b=='C'?c:b=='F'?c*9/5+32:c+273.15}else o=v*U[t][a]/U[t][b];$('#o',r).innerHTML=`${f(v,6)} ${a} = <b>${f(o,6)}</b> ${b}`};
 $('#t',r).onchange=()=>{$('#a',r).innerHTML=$('#b',r).innerHTML=op($('#t',r).value);$('#b',r).selectedIndex=1;run()};
 $('#b',r).selectedIndex=1;r.oninput=run;run()};
T['stopwatch-timer']=r=>{h(r,'<h2>Stopwatch</h2><div class=big id=sw>00:00:00.0</div><button class=btn id=s1>Start</button><button class=btn id=s2>Lap</button><button class=btn id=s3>Reset</button><ol id=lp></ol><h2>Countdown timer</h2><div class=row><label>Minutes<input id=tm type=number min=0 value=5 step=any></label><label>Seconds<input id=ts type=number min=0 max=59 value=0></label></div><div class=big id=td aria-live=polite>05:00</div><button class=btn id=t1>Start</button><button class=btn id=t3>Reset</button>');
 const p=n=>String(n).padStart(2,'0'),fm=(ms,d)=>{const s=ms/1e3|0;return p(s/3600|0)+':'+p(s/60%60|0)+':'+p(s%60)+(d?'.'+(ms/100%10|0):'')};
 let st=0,el=0,iv=0;const upd=()=>$('#sw',r).textContent=fm(el+(st?Date.now()-st:0),1);
 $('#s1',r).onclick=function(){if(st){el+=Date.now()-st;st=0;clearInterval(iv);this.textContent='Start'}else{st=Date.now();iv=setInterval(upd,100);this.textContent='Stop'}upd()};
 $('#s2',r).onclick=()=>st&&$('#lp',r).insertAdjacentHTML('afterbegin','<li>'+fm(el+Date.now()-st,1)+'</li>');
 $('#s3',r).onclick=()=>{clearInterval(iv);st=el=0;$('#s1',r).textContent='Start';$('#lp',r).innerHTML='';upd()};
 let end=0,iv2=0;const tv=()=>(num(r,'tm')||0)*6e4+(num(r,'ts')||0)*1e3;
 const tu=()=>{const l=end?Math.max(0,end-Date.now()):tv();$('#td',r).textContent=fm(l,0).replace(/^00:/,'');if(end&&!l){clearInterval(iv2);end=0;$('#t1',r).textContent='Start';document.title='⏰ Time is up!';try{const c=new AudioContext(),o=c.createOscillator();o.connect(c.destination);o.start();setTimeout(()=>o.stop(),800)}catch(x){}}};
 $('#t1',r).onclick=function(){if(end){clearInterval(iv2);end=0;this.textContent='Start';return}const t=tv();if(!t)return;end=Date.now()+t;iv2=setInterval(tu,200);this.textContent='Stop';tu()};
 $('#t3',r).onclick=()=>{clearInterval(iv2);end=0;$('#t1',r).textContent='Start';tu()};
 r.addEventListener('input',()=>{if(!end)tu()})};

const R=$('#tool');if(R&&T[R.dataset.t])T[R.dataset.t](R);
