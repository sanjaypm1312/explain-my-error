const samples = {
python:{name:"Python",text:`Traceback (most recent call last):
  File "/app/main.py", line 24, in <module>
    run_report()
  File "/app/services/report.py", line 42, in run_report
    summary = build_summary(rows)
  File "/app/services/report.py", line 18, in build_summary
    average = total / count
ZeroDivisionError: division by zero
Variable clues: rows=[], count=0, total=0`,fix:{before:"average = total / count",after:"if count == 0:\n    average = 0\nelse:\n    average = total / count"}},
java:{name:"Java",text:`Exception in thread "main" java.lang.NullPointerException: Cannot invoke "User.getName()" because "user" is null
    at com.acme.app.ProfileService.format(ProfileService.java:27)
    at com.acme.app.ProfileController.show(ProfileController.java:14)
    at com.acme.app.App.main(App.java:8)
Variable clues: user=null`,fix:{before:"return user.getName();",after:"if (user == null) {\n    return \"Guest\";\n}\nreturn user.getName();"}},
javascript:{name:"JavaScript",text:`TypeError: Cannot read properties of undefined (reading 'name')
    at renderUser (/app/src/profile.js:42:19)
    at processUser (/app/src/profile.js:18:7)
    at /app/src/main.js:9:3
Variable clues: profile=undefined`,fix:{before:"const name = profile.name;",after:"const name = profile?.name ?? \"Guest\";"}},
typescript:{name:"TypeScript",text:`src/user.ts:24:12 - error TS2322: Type 'string | undefined' is not assignable to type 'string'.
24 const name: string = user.name;
             ~~~~~
src/app.ts:9:3
Variable clues: user.name=string | undefined`,fix:{before:"const name: string = user.name;",after:"const name: string = user.name ?? \"Guest\";"}},
cpp:{name:"C / C++",text:`Program received signal SIGSEGV, Segmentation fault.
#0  0x00005555 in read_user (/app/src/user.c:42)
#1  0x00005555 in process (/app/src/main.c:18)
#2  0x00005555 in main (/app/src/main.c:9)
Variable clues: user=0x0, ptr=null`,fix:{before:"puts(user->name);",after:"if (user != NULL) {\n    puts(user->name);\n}"}},
sql:{name:"SQL",text:`ERROR:  syntax error at or near "FORM"
LINE 1: SELECT * FORM users WHERE id = 42;
                 ^
Variable clues: statement=SELECT * FORM users`,fix:{before:"SELECT * FORM users WHERE id = 42;",after:"SELECT * FROM users WHERE id = 42;"}},
go:{name:"Go",text:`panic: runtime error: invalid memory address or nil pointer dereference
[signal SIGSEGV]
goroutine 1 [running]:
main.renderProfile(0x0)
    /app/internal/profile.go:42
main.main()
    /app/main.go:9
Variable clues: profile=nil`,fix:{before:"fmt.Println(profile.Name)",after:"if profile != nil {\n    fmt.Println(profile.Name)\n}"}},
docker:{name:"Docker / Generic",text:`2027-01-01T22:00:00Z [api] Error: listen EADDRINUSE: address already in use :::3000
2027-01-01T22:00:01Z [api] npm ERR! container crash loop detected
2027-01-01T22:00:02Z [api] at Server.setupListenHandle (node:net:193)
Variable clues: port=3000, pid=1842`,fix:{before:"app.listen(3000);",after:"const port = process.env.PORT || 3000;\napp.listen(port);"}}
};

const $=s=>document.querySelector(s);
const input=$("#trace-input"),gutter=$("#editor-gutter"),pill=$("#language-pill"),summary=$("#result-summary");
let current=null,activeTab="timeline",history=loadHistory();
const externalFilter=$("#external-filter");

function loadHistory(){try{return JSON.parse(localStorage.getItem("eme-history"))||[]}catch{return[]}}
function saveHistory(){try{localStorage.setItem("eme-history",JSON.stringify(history.slice(0,10)))}catch{}}
function escapeHtml(value=""){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]))}
function detect(text){
 if(/TS\d+|Type mismatch|error TS\d+/.test(text))return "typescript";
 if(/Traceback \(most recent call last\)|ZeroDivisionError|KeyError/.test(text))return "python";
 if(/Exception in thread|java\.lang\..*(Exception|Error)|\.java:\d+/.test(text))return "java";
 if(/panic: runtime error|goroutine \d+/.test(text))return "go";
 if(/SIGSEGV|Segmentation fault|#\d+\s+0x/.test(text))return "cpp";
 if(/ERROR:\s+.*syntax error|foreign key violation|LINE \d+:/.test(text))return "sql";
 if(/EADDRINUSE|crash loop|Container|Docker|npm ERR!/.test(text))return "docker";
 if(/TypeError:|ReferenceError:|at .+\.(js|mjs|cjs):\d+:\d+/.test(text))return "javascript";
 return "unknown";
}
function parse(text){
 const language=detect(text),frames=[],frameTexts=text.split(/\r?\n/);
 const patterns={
  python:/File "([^"]+)", line (\d+), in (.+)/,
  java:/at ([\w.$]+)\(([^:)]+):(\d+)\)/,
  javascript:/at (?:(.+?) )?\(([^:)]+):(\d+):(\d+)\)/,
  typescript:/^(?:src\/)?([^:\n]+):(\d+):(\d+)\s+-\s+error\s+(TS\d+):\s*(.+)/,
  cpp:/#\d+\s+0x[0-9a-f]+\s+in (\S+) \(([^:)]+):(\d+)\)/,
  sql:/LINE (\d+):/,
  go:/([/\w.-]+\.go):(\d+)/,
  docker:/^(?<timestamp>\d{4}-\d{2}-\d{2}T\S+)\s+\[(?<service>[^\]]+)\]\s+(?<severity>Error|Warn|Info|npm\s+ERR!)?:?\s*(?<message>.+)$/i
 };
 frameTexts.forEach((line,i)=>{
  let m,frame=null;
  if(language==="python"&&(m=line.match(patterns.python)))frame={file:m[1],line:+m[2],fn:m[3],code:frameTexts[i+1]?.trim()||line};
  else if(language==="java"&&(m=line.match(patterns.java)))frame={file:m[2],line:+m[3],fn:m[1],code:line.trim()};
  else if(language==="javascript"&&(m=line.match(patterns.javascript)))frame={file:m[2],line:+m[3],fn:m[1]||"(anonymous)",code:line.trim()};
  else if(language==="javascript"&&(m=line.match(/at ([^:\n]+):(\d+):(\d+)/)))frame={file:m[1],line:+m[2],fn:"(anonymous)",code:line.trim()};
  else if(language==="typescript"&&(m=line.match(patterns.typescript)))frame={file:m[1],line:+m[2],fn:m[4],code:m[5]||line};
  else if(language==="cpp"&&(m=line.match(patterns.cpp)))frame={file:m[2],line:+m[3],fn:m[1],code:line.trim()};
  else if(language==="sql"&&(m=line.match(patterns.sql)))frame={file:"SQL statement",line:+m[1],fn:"query",code:frameTexts[i-1]?.trim()||line};
  else if(language==="go"&&(m=line.match(patterns.go)))frame={file:m[1],line:+m[2],fn:"goroutine",code:frameTexts[i-1]?.trim()||line};
  else if(language==="docker"&&(m=line.match(patterns.docker)))frame={file:m.groups.service,line:i+1,fn:m.groups.severity||"log",code:m.groups.message.trim()};
  if(frame)frames.push(frame);
 });
 if(!frames.length && text.trim()){
  const lines=text.trim().split(/\r?\n/).filter(Boolean);
  lines.slice(0,30).forEach((line,i)=>frames.push({file:"input",line:i+1,fn:"unknown",code:line}));
 }
 const errorLine=frameTexts.find(l=>/(Error|Exception|panic|SIGSEGV|syntax error|crash loop)/i.test(l))||"Unknown error";
 const variableLine=frameTexts.find(l=>l.startsWith("Variable clues:"))||"";
 const clues=variableLine.replace("Variable clues:","").split(",").map(x=>x.trim()).filter(Boolean);
 const sample=samples[language];
 const fix=generateFix(language,text,errorLine.trim(),clues);
 const confidence=language==="unknown"?0:Math.min(85,Math.max(35,40+frames.length*12));
 return {language,frames,error:errorLine.trim(),clues,fix,confidence,raw:text};
}

function generateFix(language,text,error,clues){
 const sample=samples[language]?.fix;
 if(/division by zero|ZeroDivisionError/i.test(text))return {before:"average = total / count",after:"if count == 0:\n    average = 0\nelse:\n    average = total / count"};
 if(/NullPointerException|Cannot invoke/i.test(text))return {before:"return user.getName();",after:"if (user == null) {\n    return \"Guest\";\n}\nreturn user.getName();"};
 if(/Cannot read properties|TypeError/i.test(text))return {before:"const name = profile.name;",after:"const name = profile?.name ?? \"Guest\";"};
 if(/TS2322|not assignable/i.test(text))return {before:"const name: string = user.name;",after:"const name: string = user.name ?? \"Guest\";"};
 if(/SIGSEGV|Segmentation fault/i.test(text))return {before:"puts(user->name);",after:"if (user != NULL) {\n    puts(user->name);\n}"};
 if(/syntax error at or near/i.test(text))return {before:text.split("\n").find(l=>l.includes("SELECT"))?.trim()||"SELECT * FORM users;",after:"SELECT * FROM users WHERE id = 42;"};
 if(/panic: runtime error/i.test(text))return {before:"fmt.Println(profile.Name)",after:"if profile != nil {\n    fmt.Println(profile.Name)\n}"};
 if(/EADDRINUSE|address already in use/i.test(text))return {before:"app.listen(3000);",after:"const port = process.env.PORT || 3000;\napp.listen(port);"};
 return sample||{before:"// Inspect the failing expression",after:"// Validate inputs and guard the failing operation in your source"};
}
function internalFrame(frame){return !/node_modules|site-packages|vendor|goroot|lib\/java|docker$/i.test(frame.file)}
function visibleFrames(){return current?current.frames.filter(f=>!externalFilter.checked||internalFrame(f)):[]}
function renderTimeline(){
 const frames=visibleFrames();
 $("#timeline-view").innerHTML=frames.length?frames.map((f,i)=>`<details class="frame ${i===frames.length-1?"crash":""}" ${i===frames.length-1?"open":""}>
 <summary><div class="frame-summary-main"><div class="frame-path">${escapeHtml(f.file)}:${escapeHtml(f.line)}</div><div class="frame-function">${escapeHtml(f.fn)}</div></div><div class="frame-tags">${i===frames.length-1?"<span class='tag critical'>Crash point</span>":""}<span class="tag internal">${internalFrame(f)?"Internal":"External"}</span></div></summary>
 <pre class="frame-code">${escapeHtml(f.code)}</pre><div class="frame-clues">Extracted clues: ${escapeHtml(current.clues.join(", ")||"No variable clues detected")}</div></details>`).join(""):"<p>No frames match the current filter.</p>";
}
function renderFlow(){
 const frames=visibleFrames();
 if(!frames.length){$("#flow-view").innerHTML="<p>No frames to graph.</p>";return}
 const width=760,row=72,height=Math.max(360,frames.length*row+50);
 const nodes=frames.map((f,i)=>`<g class="flow-node ${i===frames.length-1?"crash":"active"}" transform="translate(${110+(i%2)*420},${30+i*row})"><rect width="230" height="42" rx="7"/><text x="12" y="17">${escapeHtml(f.fn.slice(0,24))}</text><text x="12" y="33" fill="#a1a1aa">${escapeHtml(f.file.split("/").at(-1))}:${f.line}</text></g>`).join("");
 const lines=frames.slice(1).map((f,i)=>`<path class="flow-line" d="M ${340+(i%2)*420} ${72+i*row} C ${390+(i%2)*-420} ${100+i*row}, ${450+(i%2)*-420} ${30+(i+1)*row}, ${110+((i+1)%2)*420} ${30+(i+1)*row}" fill="none"/>`).join("");
 $("#flow-view").innerHTML=`<svg class="flow-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Stack execution flow graph">${lines}${nodes}</svg>`;
}
function renderFix(){
 const f=current?.fix||samples.python.fix;
 $("#fix-view").innerHTML=`<div class="root-cause"><h3>Root-cause explanation</h3><p>${escapeHtml(current?.error||"No error detected")}. This is a rule-based hypothesis, not proof of the source-level cause. Suggested fix confidence: ${current?.confidence||0}% — verify the referenced file and surrounding code before applying.</p></div>
 <div class="diff-grid"><div class="diff-panel before"><h3>BEFORE</h3><pre>${escapeHtml(f.before)}</pre></div><div class="diff-panel after"><h3>SUGGESTED FIX</h3><pre>${escapeHtml(f.after)}</pre></div></div>
 <div class="export-row"><button id="copy-fix" type="button">Copy Fix Snippet</button><button id="copy-github" type="button">Copy GitHub Issue Markdown</button><button id="download-json" type="button">Download JSON</button></div>`;
 $("#copy-fix").onclick=e=>copyText(f.after,"Fix snippet copied",e.currentTarget);
 $("#copy-github").onclick=e=>copyText(githubReport(),"GitHub issue report copied",e.currentTarget);
 $("#download-json").onclick=downloadJson;
}
function renderJson(){
 $("#json-view").innerHTML=`<pre class="json-output">${escapeHtml(JSON.stringify(current||{},null,2))}</pre><div class="checklist"><h3>Debugging checklist</h3>${["Reproduce the failure","Inspect the crash-point variables","Apply the suggested guard","Run the smallest relevant test"].map((x,i)=>`<label><input type="checkbox" ${i===0?"checked":""}>${x}</label>`).join("")}</div>`;
}
function renderAll(){
 renderTimeline();renderFlow();renderFix();renderJson();
 const lang=current?.language==="unknown"?"UNKNOWN":(samples[current?.language]?.name||current?.language||"UNKNOWN").toUpperCase();
 pill.textContent=lang;summary.textContent=current?`${current.frames.length} frames · ${current.error}`:"No trace analyzed";
}
function analyze({save=true}={}){
 const text=input.value.trim();
 if(!text){current={language:"unknown",frames:[],error:"No input provided",clues:[],fix:samples.python.fix,raw:""};renderAll();$("#input-status").textContent="Paste or upload a traceback";return}
 current=parse(text);renderAll();updateGutter();$("#input-status").textContent=`Parsed locally · ${current.frames.length} frames`;
 if(save){const duplicate=history.find(h=>h.raw===text);if(duplicate){history=history.filter(h=>h.id!==duplicate.id)}const item={id:Date.now(),timestamp:new Date().toISOString(),language:current.language,error:current.error,raw:text};history=[item,...history].slice(0,10);saveHistory();renderHistory($("#history-search").value)}
}
function selectSample(key){
 input.value=samples[key].text;document.querySelectorAll("[data-sample]").forEach(b=>b.classList.toggle("active",b.dataset.sample===key));analyze();switchTab("timeline");
}
function switchTab(tab){
 activeTab=tab;document.querySelectorAll(".tab").forEach(b=>{const active=b.dataset.tab===tab;b.classList.toggle("active",active);b.setAttribute("aria-selected",active)});
 document.querySelectorAll(".tab-view").forEach(v=>v.classList.toggle("active",v.id===`${tab}-view`));
 const active=document.querySelector(`.tab[data-tab="${tab}"]`);
 const highlight=document.querySelector(".tab-highlight");
 if(active&&highlight){highlight.style.width=`${active.offsetWidth}px`;highlight.style.transform=`translateX(${active.offsetLeft}px)`}
}
function updateGutter(){gutter.textContent=Array.from({length:Math.max(1,input.value.split("\n").length)},(_,i)=>i+1).join("\n")}
function githubReport(){return `# ${current?.error||"Error report"}\n\n## Crash summary\n${current?.error||"No error detected"}\n\n## Crash line\n${current?.frames.at(-1)?.file||"Unknown"}:${current?.frames.at(-1)?.line||"?"}\n\n## Call stack\n${current?.frames.map(f=>`- ${f.file}:${f.line} — ${f.fn}`).join("\n")||"No frames"}\n\n## Fix checklist\n- [ ] Reproduce\n- [ ] Inspect variables\n- [ ] Apply guard\n- [ ] Run tests`}
async function copyText(text,message,button){try{await navigator.clipboard.writeText(text)}catch{const t=document.createElement("textarea");t.value=text;document.body.append(t);t.select();document.execCommand("copy");t.remove()}showToast(message);if(button){const original=button.textContent;button.textContent="✓ Copied";setTimeout(()=>{button.textContent=original},1600)}}
function downloadJson(){const blob=new Blob([JSON.stringify(current,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="explain-my-error-report.json";a.click();URL.revokeObjectURL(url);showToast("JSON downloaded")}
function showToast(message){const t=$("#toast");t.textContent=message;t.classList.add("show");clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>t.classList.remove("show"),2200)}
function renderHistory(query=""){
 $("#history-count").textContent=history.length;
 const filtered=history.filter(h=>`${h.error} ${h.language}`.toLowerCase().includes(query.toLowerCase()));
 $("#history-list").innerHTML=filtered.length?filtered.map(h=>`<div class="history-item" data-history="${h.id}" tabindex="0" role="button"><strong>${escapeHtml(h.error)}</strong><small>${escapeHtml(h.language)} · ${new Date(h.timestamp).toLocaleString()}</small></div>`).join(""):"<p>No matching history.</p>";
 $("#history-list").querySelectorAll("[data-history]").forEach(el=>{const open=()=>{const h=history.find(x=>x.id===+el.dataset.history);if(h){input.value=h.raw;analyze({save:false})}};el.onclick=open;el.onkeydown=e=>{if(e.key==="Enter")open()}});
}
function setDrawer(open){$("#history-drawer").classList.toggle("open",open);$("#history-drawer").setAttribute("aria-hidden",!open)}
function openCommand(){const modal=$("#command-modal");modal.hidden=false;const search=$("#command-search");search.value="";renderCommands("");setTimeout(()=>search.focus(),50)}
function closeCommand(){$("#command-modal").hidden=true}
function renderCommands(query){
 const commands=[...Object.entries(samples).map(([key,v])=>({label:`Load ${v.name} sample`,action:()=>selectSample(key)})),{label:"Clear input",action:()=>{input.value="";analyze({save:false})}},{label:"Switch to Timeline",action:()=>switchTab("timeline")},{label:"Switch to Flow Graph",action:()=>switchTab("flow")},{label:"Switch to Fix & Diff",action:()=>switchTab("fix")},{label:"Switch to Raw JSON",action:()=>switchTab("json")}];
 $("#command-options").innerHTML=commands.filter(c=>c.label.toLowerCase().includes(query.toLowerCase())).map((c,i)=>`<button class="command-option" data-command="${i}"><span>${escapeHtml(c.label)}</span><kbd>↵</kbd></button>`).join("");
 const shown=commands.filter(c=>c.label.toLowerCase().includes(query.toLowerCase()));
 $("#command-options").querySelectorAll("[data-command]").forEach((b,i)=>b.onclick=()=>{closeCommand();shown[i].action()});
}
$("#parse-button").onclick=()=>analyze();$("#clear-input").onclick=()=>{input.value="";updateGutter();analyze({save:false})};
input.addEventListener("input",()=>{updateGutter();const l=detect(input.value);pill.textContent=l==="unknown"?"AUTO-DETECT":(samples[l]?.name||l).toUpperCase();$("#input-status").textContent="Text changed · ready to parse"});
$("#upload-button").onclick=()=>$("#file-input").click();$("#file-input").onchange=e=>{const f=e.target.files[0];if(f){f.text().then(t=>{input.value=t;updateGutter();analyze()})}};
const drop=$("#drop-zone");["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.style.outline="2px solid var(--accent)"}));["dragleave","drop"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.style.outline=""}));
drop.addEventListener("drop",e=>{const f=e.dataTransfer.files[0];if(f)f.text().then(t=>{input.value=t;updateGutter();analyze()})});
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));
document.querySelectorAll("[data-sample]").forEach(b=>b.onclick=()=>selectSample(b.dataset.sample));
externalFilter.onchange=()=>{renderTimeline();renderFlow()};
$("#history-toggle").onclick=()=>setDrawer(true);$("#history-close").onclick=()=>setDrawer(false);$("#clear-history").onclick=()=>{history=[];saveHistory();renderHistory()};
$("#history-search").addEventListener("input",e=>renderHistory(e.target.value));
$("#guide-toggle").onclick=()=>{$("#guide-panel").hidden=!$("#guide-panel").hidden};
$("#guide-close").onclick=()=>{$("#guide-panel").hidden=true};
document.querySelectorAll("[data-guide]").forEach(button=>button.onclick=()=>{
 const messages={
  trace:"Start at the final crash frame, then move upward to inspect the call that supplied the failing value.",
  fix:"Compare the suggested diff with the actual source file. A rule-based suggestion is only a starting point.",
  privacy:"The analyzer, history, and exports run in this browser. No traceback is sent to a server."
 };
 $("#guide-message").textContent=messages[button.dataset.guide];
});
$("#export-report").onclick=()=>copyText(githubReport(),"GitHub issue report copied");
$("#command-trigger").onclick=openCommand;$("#command-close").onclick=closeCommand;$("#command-modal").onclick=e=>{if(e.target===e.currentTarget)closeCommand()};
$("#command-search").addEventListener("input",e=>renderCommands(e.target.value));document.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();openCommand()}if(e.key==="Escape"){closeCommand();setDrawer(false)}});
document.querySelectorAll(".reveal").forEach((e,i)=>{e.style.transitionDelay=`${Math.min(i,5)*60}ms`;requestAnimationFrame(()=>e.classList.add("visible"))});
window.addEventListener("scroll",()=>{
 if(!matchMedia("(prefers-reduced-motion: reduce)").matches){
  const y=Math.min(scrollY,800);
  document.querySelector(".hero-copy").style.transform=`translateY(${y*-0.08}px)`;
  document.querySelector(".hero-stats").style.transform=`translateY(${y*-0.13}px)`;
 }
},{passive:true});
document.querySelectorAll(".panel,.quick-samples button,.stat-card").forEach(el=>{
 el.addEventListener("pointermove",event=>{
  const rect=el.getBoundingClientRect();
  el.style.setProperty("--mx",`${event.clientX-rect.left}px`);
  el.style.setProperty("--my",`${event.clientY-rect.top}px`);
 });
 const cursorAura=document.querySelector(".cursor-aura");
 let auraTarget={x:innerWidth*.5,y:innerHeight*.35},auraCurrent={...auraTarget};
 addEventListener("pointermove",event=>{
  auraTarget={x:event.clientX,y:event.clientY};
  document.documentElement.style.setProperty("--pointer-x",`${event.clientX}px`);
  document.documentElement.style.setProperty("--pointer-y",`${event.clientY}px`);
 },{passive:true});
 function animateAura(){
  auraCurrent.x+=(auraTarget.x-auraCurrent.x)*.08;
  auraCurrent.y+=(auraTarget.y-auraCurrent.y)*.08;
  cursorAura.style.transform=`translate3d(${auraCurrent.x-210}px,${auraCurrent.y-210}px,0)`;
  requestAnimationFrame(animateAura);
 }
 if(!matchMedia("(prefers-reduced-motion: reduce)").matches)animateAura();
});
const progress=$(".scroll-progress span");window.addEventListener("scroll",()=>{const m=document.documentElement.scrollHeight-innerHeight;progress.style.transform=`scaleX(${m>0?scrollY/m:0})`},{passive:true});
document.documentElement.dataset.theme="obsidian";
selectSample("python");renderHistory();
function initWebGL(){
 const c=$("#hero-canvas"),gl=c.getContext("webgl",{alpha:true});if(!gl)return;
 const vs=gl.createShader(gl.VERTEX_SHADER);gl.shaderSource(vs,"attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}");gl.compileShader(vs);
 const fs=gl.createShader(gl.FRAGMENT_SHADER);gl.shaderSource(fs,`precision mediump float;uniform vec2 m;uniform float t;void main(){vec2 p=gl_FragCoord.xy/vec2(900.,540.)-.5;p+=m*.08;float g=max(1.-smoothstep(.0,.025,abs(fract(p.x*18.+sin(p.y*8.+t)*.04)-.5)),1.-smoothstep(.0,.025,abs(fract(p.y*12.+cos(p.x*7.-t)*.04)-.5)));float n=pow(max(0.,1.-length(p-vec2(sin(t*.3)*.15,cos(t*.25)*.12))),10.);gl_FragColor=vec4(.133,.827,.933,g*.12+n*.7);}`);gl.compileShader(fs);
 const prog=gl.createProgram();gl.attachShader(prog,vs);gl.attachShader(prog,fs);gl.linkProgram(prog);gl.useProgram(prog);
 const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
 const pos=gl.getAttribLocation(prog,"p");gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
 const tm=gl.getUniformLocation(prog,"t"),mm=gl.getUniformLocation(prog,"m");let target={x:0,y:0},mouse={x:0,y:0};
 addEventListener("pointermove",e=>{target.x=e.clientX/innerWidth-.5;target.y=(.5-e.clientY/innerHeight)*-1},{passive:true});
 function resize(){const d=Math.min(devicePixelRatio||1,2);c.width=c.clientWidth*d;c.height=c.clientHeight*d;gl.viewport(0,0,c.width,c.height)}addEventListener("resize",resize);resize();
 function frame(t){mouse.x+=(target.x-mouse.x)*.06;mouse.y+=(target.y-mouse.y)*.06;gl.uniform1f(tm,t*.001);gl.uniform2f(mm,mouse.x,mouse.y);gl.drawArrays(gl.TRIANGLES,0,6);requestAnimationFrame(frame)}requestAnimationFrame(frame);
}
initWebGL();
