const KEY="vc_words_v1";
const starter=[
 {id:1,word:"overwhelmed",translation:"перегруженный",definition:"feeling unable to deal with everything because there is too much to do",example:"I felt completely overwhelmed by all the work.",level:"B2",topic:"Work",status:"Learning",due:Date.now()},
 {id:2,word:"reluctant",translation:"неохотно готовый",definition:"not willing or eager to do something",example:"She was reluctant to accept the offer.",level:"B2",topic:"Feelings",status:"Good",due:Date.now()},
 {id:3,word:"workload",translation:"рабочая нагрузка",definition:"the amount of work that a person has to do",example:"My workload has increased this month.",level:"B2",topic:"Work",status:"Mastered",due:Date.now()+86400000},
 {id:4,word:"delegation",translation:"делегирование",definition:"the act of giving a task or responsibility to another person",example:"Good delegation can save managers a lot of time.",level:"C1",topic:"Management",status:"Difficult",due:Date.now()}
];
let words=JSON.parse(localStorage.getItem(KEY)||"null")||starter;
let view="dashboard", practiceIndex=0, revealed=false, feedback="";

function save(){localStorage.setItem(KEY,JSON.stringify(words))}
function setView(v){view=v;revealed=false;feedback="";render()}
function dueWords(){return words.filter(w=>!w.due||w.due<=Date.now())}
function render(){
 document.querySelectorAll("nav button").forEach(b=>b.classList.toggle("active",b.dataset.view===view));
 const app=document.querySelector("#app");
 if(view==="dashboard") app.innerHTML=dashboard();
 if(view==="vocabulary") app.innerHTML=vocabulary();
 if(view==="add") app.innerHTML=addForm();
 if(view==="practice") app.innerHTML=practice();
 bind();
}
function dashboard(){
 const mastered=words.filter(w=>w.status==="Mastered").length, due=dueWords().length;
 const pct=words.length?Math.round(mastered/words.length*100):0;
 return `<div class="eyebrow">Your learning space</div><h1>Build vocabulary you can actually use.</h1>
 <p class="muted">Learn, retrieve, practise and turn passive words into active vocabulary.</p>
 <div class="grid">
  <div class="card"><div class="stat">${words.length}</div><div class="statlabel">Total words</div></div>
  <div class="card"><div class="stat">${due}</div><div class="statlabel">Ready to practise</div></div>
  <div class="card"><div class="stat">${mastered}</div><div class="statlabel">Mastered</div></div>
  <div class="card"><div class="stat">${pct}%</div><div class="statlabel">Mastery</div></div>
 </div>
 <div class="grid2">
  <div class="card"><h2>Progress</h2><div class="progress"><div style="width:${pct}%"></div></div><p class="muted small">${mastered} of ${words.length} words mastered.</p></div>
  <div class="card"><h2>Quick practice</h2><p class="muted">Review words that are due today.</p><button class="primary" data-view="practice">Start practice</button></div>
 </div>`;
}
function vocabulary(){
 return `<div class="eyebrow">Library</div><h1>My Vocabulary</h1>
 <div class="toolbar"><input id="search" placeholder="Search words..." style="max-width:330px"><select id="level"><option value="">All levels</option><option>B1</option><option>B2</option><option>C1</option><option>C2</option></select><button class="primary" data-view="add">＋ Add word</button></div>
 <div class="card" style="padding:0;overflow:auto"><table><thead><tr><th>Word</th><th>Meaning</th><th>Level</th><th>Status</th><th></th></tr></thead><tbody id="wordRows">${rows(words)}</tbody></table></div>`;
}
function rows(list){
 if(!list.length)return `<tr><td colspan="5" class="empty">No words found.</td></tr>`;
 return list.map(w=>`<tr><td><strong>${esc(w.word)}</strong><br><span class="muted small">${esc(w.topic||"")}</span></td><td>${esc(w.translation||w.definition)}</td><td><span class="badge">${w.level}</span></td><td>${w.status}</td><td><button class="danger" data-delete="${w.id}">Delete</button></td></tr>`).join("");
}
function addForm(){
 return `<div class="eyebrow">Add vocabulary</div><h1>Add a word</h1><div class="card">
 <form id="addForm"><label>Word *</label><input name="word" required placeholder="e.g. sustainable">
 <label>Translation</label><input name="translation" placeholder="e.g. устойчивый">
 <label>Definition</label><textarea name="definition" rows="2" placeholder="A clear English definition"></textarea>
 <label>Example sentence</label><textarea name="example" rows="2" placeholder="A natural example"></textarea>
 <div class="grid2"><div><label>Level</label><select name="level"><option>B1</option><option>B2</option><option>C1</option><option>C2</option></select></div>
 <div><label>Topic</label><input name="topic" placeholder="Work, Travel, Feelings..."></div></div>
 <div class="form-actions"><button type="submit" class="primary">Save word</button><button type="button" data-view="vocabulary">Cancel</button></div>
 </form></div>`;
}
function practice(){
 const pool=dueWords().length?dueWords():words;
 if(!pool.length)return `<div class="card empty"><h2>Your vocabulary is empty.</h2><button class="primary" data-view="add">Add your first word</button></div>`;
 const w=pool[practiceIndex%pool.length];
 if(!revealed)return `<div class="practice card"><div class="eyebrow">Flashcard</div><div class="word">${esc(w.word)}</div><p class="muted">Can you recall the meaning and use it in a sentence?</p><button class="primary" id="reveal">Reveal answer</button></div>`;
 return `<div class="practice card"><div class="eyebrow">Flashcard</div><div class="word">${esc(w.word)}</div><div class="definition">${esc(w.definition||"No definition yet.")}</div>
 <p><strong>Translation:</strong> ${esc(w.translation||"—")}</p><p><em>${esc(w.example||"No example yet.")}</em></p>
 <p class="feedback">${feedback}</p><div class="options">
 <button data-rate="Again">❌ Again</button><button data-rate="Hard">😐 Hard</button><button data-rate="Good">🙂 Good</button><button data-rate="Easy">⭐ Easy</button></div></div>`;
}
function bind(){
 document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>setView(b.dataset.view));
 const f=document.querySelector("#addForm"); if(f)f.onsubmit=e=>{e.preventDefault();const d=new FormData(f);words.push({id:Date.now(),word:d.get("word").trim(),translation:d.get("translation").trim(),definition:d.get("definition").trim(),example:d.get("example").trim(),level:d.get("level"),topic:d.get("topic").trim(),status:"Learning",due:Date.now()});save();setView("vocabulary")};
 document.querySelectorAll("[data-delete]").forEach(b=>b.onclick=()=>{words=words.filter(w=>w.id!=b.dataset.delete);save();render()});
 const s=document.querySelector("#search"), l=document.querySelector("#level");
 function filter(){let x=words.filter(w=>(!s.value||w.word.toLowerCase().includes(s.value.toLowerCase())||w.translation.toLowerCase().includes(s.value.toLowerCase()))&&(!l.value||w.level===l.value));document.querySelector("#wordRows").innerHTML=rows(x)}
 if(s){s.oninput=filter;l.onchange=filter}
 const r=document.querySelector("#reveal");if(r)r.onclick=()=>{revealed=true;render()};
 document.querySelectorAll("[data-rate]").forEach(b=>b.onclick=()=>rate(b.dataset.rate));
}
function rate(rate){
 const pool=dueWords().length?dueWords():words,w=pool[practiceIndex%pool.length];
 w.status=rate==="Easy"?"Mastered":rate==="Good"?"Good":rate==="Hard"?"Difficult":"Learning";
 const days=rate==="Easy"?14:rate==="Good"?5:rate==="Hard"?2:0;
 w.due=Date.now()+days*86400000;
 save();feedback=`Marked ${rate.toLowerCase()}.`;practiceIndex++;revealed=false;render();
}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]))}
render();