'use strict';
const API='https://statsapi.mlb.com/api/v1/';
const $=s=>document.querySelector(s), main=$('#main');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={get(k,d){try{return JSON.parse(localStorage.getItem('wp.'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('wp.'+k,JSON.stringify(v));return true}catch{return false}}};
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(new Date());
const addDays=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
const nice=(d,o={weekday:'long',month:'long',day:'numeric'})=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{...o,timeZone:'UTC'});
// The regular season opens in late March; until then show last season's numbers.
const season=()=>{const t=today();return t.slice(5)<'03-28'?+t.slice(0,4)-1:+t.slice(0,4)};
let teams=[], team=store.get('team',''), scoreDate=today(), moveDays=14, statGroup='hitting', run=0, saveNow=null;

const cache=new Map();
async function api(path){
  const hit=cache.get(path); if(hit&&Date.now()-hit.t<60000) return hit.v;
  const r=await fetch(API+path); if(!r.ok) throw Error('Feed error '+r.status);
  const v=await r.json(); cache.set(path,{t:Date.now(),v}); return v;
}
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toast.x);toast.x=setTimeout(()=>t.classList.remove('on'),2400)}
const loading='<div class="msg">Loading…</div>';
const failed='<div class="msg"><p>The stats feed didn\'t answer.</p><button data-act="retry">Try again</button></div>';
async function fill(sel,fn){const id=run,el=$(sel);if(!el)return;el.innerHTML=loading;try{const h=await fn();if(id===run&&el.isConnected)el.innerHTML=h}catch(e){console.error(e);if(id===run&&el.isConnected)el.innerHTML=failed}}
const teamName=()=>teams.find(t=>t.id==team)?.name||'All 30 teams';

/* ---------- moves ---------- */
const movesById=new Map();
async function getMoves(days){
  const end=today(), j=await api(`transactions?startDate=${addDays(end,-days)}&endDate=${end}&sportId=1${team?'&teamId='+team:''}`);
  const ids=new Set(teams.map(t=>t.id)), seen=new Set();
  return (j.transactions||[]).filter(m=>{
    if(!m.description||seen.has(m.description+m.date)) return false; seen.add(m.description+m.date);
    if(ids.size&&!ids.has(m.toTeam?.id)&&!ids.has(m.fromTeam?.id)) return false;
    return !team||m.toTeam?.id==team||m.fromTeam?.id==team;
  }).sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id).map(m=>(movesById.set(String(m.id),m),m));
}
const moveHTML=(m,showDate)=>`<div class="move"><div><p>${esc(m.description)}</p><small>${showDate?esc(nice(m.date,{month:'short',day:'numeric'}))+', ':''}${esc(m.typeDesc||'Move')}</small></div><button data-act="write" data-id="${esc(m.id)}">Write</button></div>`;
function moveList(){
  const q=($('#mq')?.value||'').toLowerCase(), ty=$('#mt')?.value||'';
  const l=moveList.all.filter(m=>(!ty||m.typeDesc===ty)&&(!q||m.description.toLowerCase().includes(q)));
  if(!l.length) return '<div class="msg">No moves match. Try more days or a different team.</div>';
  let d='',h='';
  for(const m of l.slice(0,400)){if(m.date!==d){if(d)h+='</div>';d=m.date;h+=`<h2 class="day">${nice(d)}</h2><div class="card">`}h+=moveHTML(m)}
  return h+'</div>';
}
moveList.all=[];
function moves(){
  main.innerHTML=`<div class="head"><h1>Roster moves</h1><div class="row">
  <label><span class="sr">Search moves</span><input id="mq" type="search" placeholder="Search a player"></label>
  <label><span class="sr">Type of move</span><select id="mt"><option value="">Every type</option></select></label>
  <label><span class="sr">Days back</span><select id="md">${[3,7,14,30].map(n=>`<option value="${n}"${n==moveDays?' selected':''}>Last ${n} days</option>`).join('')}</select></label></div></div><div id="ml"></div>`;
  $('#mq').oninput=$('#mt').onchange=()=>$('#ml').innerHTML=moveList();
  $('#md').onchange=e=>{moveDays=+e.target.value;route()};
  fill('#ml',async()=>{const id=run;let l=await getMoves(moveDays);if(!l.length&&moveDays<30){l=await getMoves(30);if(id===run&&l.length){moveDays=30;$('#md').value='30'}}if(id===run){moveList.all=l;$('#mt').insertAdjacentHTML('beforeend',[...new Set(l.map(m=>m.typeDesc).filter(Boolean))].sort().map(t=>`<option>${esc(t)}</option>`).join(''))}return moveList()});
}

/* ---------- scores ---------- */
function gameHTML(g){
  const st=g.status?.abstractGameState, on=st!=='Preview', a=g.teams.away,h=g.teams.home, ls=g.linescore;
  const time=g.status?.startTimeTBD?'Time TBD':new Date(g.gameDate).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/New_York'})+' ET';
  const state=st==='Live'?`<span class="live">${esc(ls?.inningState||'')} ${esc(ls?.currentInningOrdinal||'Live')}</span>`:on?esc(g.status.detailedState):/Postponed|Cancel/.test(g.status?.detailedState||'')?esc(g.status.detailedState):time;
  const line=(t,o)=>`<div class="t ${st==='Final'&&t.score<o.score?'lose':''}"><span>${esc(t.team.name)}</span><span class="num">${on?t.score??'':''}</span></div>`;
  const d=g.decisions, p=[a,h].map(t=>t.probablePitcher?.fullName||'TBD');
  const foot=st==='Final'&&d?.winner?`W: ${esc(d.winner.fullName)}. L: ${esc(d.loser?.fullName)}.${d.save?` S: ${esc(d.save.fullName)}.`:''}`:st==='Preview'?`Pitchers: ${esc(p[0])} vs. ${esc(p[1])}`:esc(g.venue?.name||'');
  return `<article class="card game"><div class="dim">${state}${g.gameType==='S'?', spring training':''}</div>${line(a,h)}${line(h,a)}<div class="foot dim">${foot}</div></article>`;
}
const sched=(a,b,extra='')=>api(`schedule?sportId=1&startDate=${a}&endDate=${b}${team?'&teamId='+team:''}${extra}`);
async function nextDay(from){const j=await sched(from,addDays(from,120),'&fields=dates,date,totalGames');return j.dates?.find(d=>d.totalGames>0)?.date}
async function gamesHTML(date){
  const j=await sched(date,date,'&hydrate=linescore,probablePitcher,decisions');
  const g=j.dates?.[0]?.games||[];
  if(g.length) return `<div class="grid">${g.map(gameHTML).join('')}</div>`;
  const n=await nextDay(addDays(date,1)).catch(()=>null);
  return `<div class="card msg"><p>No games on ${nice(date)}.</p>${n?`<button data-act="date" data-d="${n}">Go to the next games, ${nice(n,{month:'long',day:'numeric'})}</button>`:''}</div>`;
}
function scores(){
  main.innerHTML=`<div class="head"><h1>${nice(scoreDate)}</h1><div class="row"><button data-act="date" data-d="${addDays(scoreDate,-1)}">Previous day</button><label><span class="sr">Date</span><input type="date" id="sd" value="${scoreDate}"></label><button data-act="date" data-d="${addDays(scoreDate,1)}">Next day</button><button data-act="date" data-d="${today()}">Today</button></div></div><div id="sg"></div>`;
  $('#sd').onchange=e=>{if(e.target.value){scoreDate=e.target.value;route()}};
  fill('#sg',()=>gamesHTML(scoreDate));
}

/* ---------- standings ---------- */
function standings(){
  main.innerHTML=`<div class="head"><h1>${season()} standings</h1></div><div id="st"></div>`;
  const divs={201:'AL East',202:'AL Central',200:'AL West',204:'NL East',205:'NL Central',203:'NL West'}, order=[201,204,202,205,200,203];
  fill('#st',async()=>{
    const j=await api(`standings?leagueId=103,104&season=${season()}&standingsTypes=regularSeason`);
    const r=[...(j.records||[])].sort((a,b)=>order.indexOf(a.division?.id)-order.indexOf(b.division?.id));
    if(!r.length) return '<div class="msg">No standings yet for this season.</div>';
    return `<div class="two">${r.map(d=>`<section class="card"><h2>${divs[d.division?.id]||''}</h2><div class="scroll"><table><thead><tr><th scope="col">Team</th><th scope="col">W</th><th scope="col">L</th><th scope="col">Pct</th><th scope="col">GB</th><th scope="col">Diff</th><th scope="col">Strk</th></tr></thead><tbody>${d.teamRecords.map(t=>`<tr class="${t.team.id==team?'me':''}"><td>${esc(t.team.name)}</td><td>${t.wins}</td><td>${t.losses}</td><td>${esc(t.winningPercentage)}</td><td>${esc(t.gamesBack)}</td><td>${t.runDifferential>0?'+':''}${t.runDifferential??''}</td><td>${esc(t.streak?.streakCode||'')}</td></tr>`).join('')}</tbody></table></div></section>`).join('')}</div>`;
  });
}

/* ---------- stats ---------- */
const cats={hitting:{battingAverage:'Batting average',homeRuns:'Home runs',runsBattedIn:'RBI',onBasePlusSlugging:'OPS',stolenBases:'Stolen bases',hits:'Hits'},pitching:{earnedRunAverage:'ERA',strikeouts:'Strikeouts',wins:'Wins',saves:'Saves',walksAndHitsPerInningPitched:'WHIP',inningsPitched:'Innings pitched'}};
function stats(){
  main.innerHTML=`<div class="head"><h1>Stats</h1><form class="row" id="pf"><label><span class="sr">Player name</span><input id="pq" type="search" placeholder="Look up a player" required minlength="3"></label><button class="primary">Look up</button></form></div><div id="pl"></div>
  <div class="head"><h2 style="margin:0">${season()} leaders, ${esc(teamName())}</h2><div class="row">${['hitting','pitching'].map(g=>`<button data-act="group" data-g="${g}" aria-pressed="${g===statGroup}" class="${g===statGroup?'primary':''}">${g==='hitting'?'Hitting':'Pitching'}</button>`).join('')}</div></div><div id="ld"></div>`;
  $('#pf').onsubmit=e=>{e.preventDefault();const q=$('#pq').value.trim();fill('#pl',async()=>{const j=await api('people/search?names='+encodeURIComponent(q)+'&sportIds=1&hydrate=currentTeam');const p=j.people||[];if(!p.length)return '<div class="card msg" style="margin-bottom:20px">No player found by that name.</div>';if(p.length===1)return player(p[0].id);return `<div class="card" style="margin-bottom:20px"><h2>Which player?</h2><div class="row">${p.slice(0,12).map(x=>`<button data-act="player" data-id="${esc(x.id)}">${esc(x.fullName)} (${esc(x.primaryPosition?.abbreviation||'')})</button>`).join('')}</div></div>`})};
  fill('#ld',async()=>{
    const c=cats[statGroup], j=await api(`${team?`teams/${team}/leaders`:'stats/leaders'}?leaderCategories=${Object.keys(c)}&season=${season()}&sportId=1&limit=10&statGroup=${statGroup}&leaderGameTypes=R`);
    const all=(j.leagueLeaders||j.teamLeaders||[]);
    const out=Object.keys(c).map(k=>{const x=all.find(l=>l.leaderCategory===k&&(!l.statGroup||l.statGroup===statGroup));return x?.leaders?.length?`<section class="card"><h3>${c[k]}</h3><table><tbody>${x.leaders.slice(0,10).map(l=>`<tr><td>${l.rank}. ${esc(l.person.fullName)}</td><td><b>${esc(l.value)}</b></td></tr>`).join('')}</tbody></table></section>`:''}).join('');
    return out?`<div class="grid">${out}</div>`:'<div class="msg">No leaders posted yet.</div>';
  });
}
async function player(id){
  const p=(await api(`people/${encodeURIComponent(id)}?hydrate=currentTeam,stats(group=[hitting,pitching],type=[yearByYear,career])`)).people[0];
  const col={hitting:[['G','gamesPlayed'],['AB','atBats'],['H','hits'],['HR','homeRuns'],['RBI','rbi'],['SB','stolenBases'],['AVG','avg'],['OPS','ops']],pitching:[['G','gamesPlayed'],['GS','gamesStarted'],['W','wins'],['L','losses'],['SV','saves'],['IP','inningsPitched'],['SO','strikeOuts'],['ERA','era'],['WHIP','whip']]};
  const isP=p.primaryPosition?.abbreviation==='P', groups=p.primaryPosition?.abbreviation==='TWP'?['hitting','pitching']:[isP?'pitching':'hitting'];
  const row=(n,s,g)=>`<tr><td>${esc(n)}</td>${col[g].map(c=>`<td>${esc(s[c[1]]??'')}</td>`).join('')}</tr>`;
  const t=groups.map(g=>{const y=p.stats?.find(s=>s.type?.displayName==='yearByYear'&&s.group?.displayName===g)?.splits||[],c=p.stats?.find(s=>s.type?.displayName==='career'&&s.group?.displayName===g)?.splits?.[0];
    return y.length?`<div class="scroll"><table><thead><tr><th scope="col">Season</th>${col[g].map(c=>`<th scope="col">${c[0]}</th>`).join('')}</tr></thead><tbody>${y.slice(-6).reverse().map(s=>row(s.season+' '+(s.team?.name||(s.numTeams?s.numTeams+' teams':'')),s.stat,g)).join('')}${c?row('Career',c.stat,g):''}</tbody></table></div>`:''}).join('');
  return `<section class="card" style="margin-bottom:20px"><h2>${esc(p.fullName)}</h2><p class="dim">${[p.primaryPosition?.name,p.currentTeam?.name,p.currentAge&&'Age '+p.currentAge,p.batSide&&'Bats '+p.batSide.description.toLowerCase(),p.pitchHand&&'throws '+p.pitchHand.description.toLowerCase()].filter(Boolean).map(esc).join(', ')}</p>${t||'<p class="dim">No big league stats yet.</p>'}</section>`;
}

/* ---------- drafts (saved on this device) ---------- */
const drafts=()=>{const d=store.get('drafts',[]);return Array.isArray(d)?d:[]};
const putDrafts=d=>{const ok=store.set('drafts',d);if(!ok)toast('Could not save on this device. Copy your work now.');return ok};
const STATUS=['Idea','Writing','Ready','Published'];
const stamp=t=>new Date(t).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
function newDraft(x={}){const d={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),title:'',body:'',notes:'',tags:'',cats:'',summary:'',google:'',status:'Idea',updated:Date.now(),...x};if(putDrafts([d,...drafts()]))location.hash='draft/'+d.id}
const words=s=>(s.trim().match(/\S+/g)||[]).length;
const draftBtn=d=>`<a class="btn draft" href="#draft/${esc(d.id)}"><b>${esc(d.title||'Untitled draft')}</b><span class="dim">${esc(d.status)}, ${words(d.body||'')} words, ${stamp(d.updated)}</span></a>`;
function draftsPage(){
  const all=drafts().sort((a,b)=>b.updated-a.updated);
  main.innerHTML=`<div class="head"><h1>Drafts</h1><div class="row"><button class="primary" data-act="new">New draft</button><button data-act="backup">Back up</button><button data-act="restore">Restore</button><input type="file" id="rf" accept=".json,application/json" hidden></div></div>
  <p class="dim">Drafts are saved in this browser on this device only. Use Back up to keep a copy or move them to another device.</p>
  ${all.length?STATUS.map(s=>{const l=all.filter(d=>d.status===s);return l.length?`<h2 class="day">${s}</h2><div class="grid">${l.map(draftBtn).join('')}</div>`:''}).join(''):'<div class="card msg"><p>No drafts yet. Start one here, or press Write on any roster move.</p></div>'}`;
  $('#rf').onchange=async e=>{try{const j=JSON.parse(await e.target.files[0].text());if(!Array.isArray(j))throw 0;const m=new Map(drafts().map(d=>[d.id,d]));let n=0;for(const r of j){if(!r||!/^[a-z0-9]+$/.test(r.id))continue;const d={id:r.id,updated:+r.updated||Date.now(),status:STATUS.includes(r.status)?r.status:'Idea'};for(const k of ['title','body','notes','tags','cats','summary','google'])d[k]=String(r[k]??'');if(!m.has(d.id)||m.get(d.id).updated<d.updated){m.set(d.id,d);n++}}if(putDrafts([...m.values()])){route();toast(n+' restored')}}catch{toast('That file is not a drafts backup')}};
}
function asText(d){return [d.title,d.body,d.tags&&'Tags: '+d.tags,d.cats&&'Categories: '+d.cats,d.summary&&'Summary: '+d.summary,d.google&&'Google description: '+d.google].filter(Boolean).join('\n\n')}
function save(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
function editor(id){
  const d=drafts().find(x=>x.id===id); if(!d){location.hash='drafts';return}
  const i=(k,l,ph='')=>`<label>${l}<input id="f-${k}" value="${esc(d[k])}" placeholder="${ph}"></label>`;
  main.innerHTML=`<div class="head"><div class="row"><a class="btn" href="#drafts">All drafts</a><span class="dim" id="sv">Saved ${stamp(d.updated)}</span></div><div class="row"><button class="primary" data-act="copy">Copy article</button><button data-act="download">Download</button><button class="danger" data-act="delete">Delete</button></div></div>
  <h1 class="sr">Edit draft</h1><div class="editor"><div><label>Headline<input id="f-title" value="${esc(d.title)}"></label><label>Article <span class="dim" id="wc"></span><textarea id="f-body">${esc(d.body)}</textarea></label></div>
  <div class="card"><label>Status<select id="f-status">${STATUS.map(s=>`<option${s===d.status?' selected':''}>${s}</option>`).join('')}</select></label>
  <label>Source notes <span class="dim">(facts only, never copied out)</span><textarea id="f-notes" rows="6">${esc(d.notes)}</textarea></label>
  ${i('tags','Tags','Separate with commas')}${i('cats','Categories')}
  <label>Summary for cards and social<textarea id="f-summary" rows="3">${esc(d.summary)}</textarea></label>
  <label>Google description <span class="dim" id="gc"></span><textarea id="f-google" rows="3">${esc(d.google)}</textarea></label></div></div>`;
  const keys=['title','body','status','notes','tags','cats','summary','google'];
  const count=()=>{$('#wc').textContent=words($('#f-body').value)+' words';const n=$('#f-google').value.length;$('#gc').textContent=n+' of 160';$('#gc').classList.toggle('over',n>160)};
  let t=null;
  const flush=()=>{clearTimeout(t);if(!t)return;t=null;const all=drafts(),x=all.find(y=>y.id===id);if(!x)return;for(const k of keys)x[k]=$('#f-'+k).value;x.updated=Date.now();Object.assign(d,x);if(putDrafts(all))$('#sv').textContent='Saved '+stamp(x.updated)};
  saveNow=flush; editor.d=d; count();
  main.querySelector('.editor').oninput=()=>{count();$('#sv').textContent='Saving…';clearTimeout(t);t=setTimeout(flush,500)};
}

/* ---------- desk ---------- */
function desk(){
  const d=drafts().filter(x=>x.status!=='Published').sort((a,b)=>b.updated-a.updated).slice(0,4);
  main.innerHTML=`<div class="head"><h1>${nice(today())}</h1><button class="primary" data-act="new">New draft</button></div>
  <div class="desk"><section class="card"><div class="head" style="margin:0"><h2>Latest moves, ${esc(teamName())}</h2><a href="#moves">See all</a></div><div id="dm"></div></section>
  <div class="stack"><section class="card"><h2>Your open drafts</h2><div class="stack" style="gap:8px">${d.length?d.map(draftBtn).join(''):'<span class="dim">Nothing open. Press Write on a move to start one.</span>'}</div></section><section><h2>Games</h2><div id="dg"></div></section></div></div>`;
  fill('#dm',async()=>{let l=await getMoves(7);if(!l.length)l=await getMoves(30);return l.slice(0,10).map(m=>moveHTML(m,true)).join('')||'<div class="msg">No moves in the last 30 days.</div>'});
  fill('#dg',async()=>{let day=today(),j=await sched(day,day,'&hydrate=linescore,probablePitcher,decisions');let g=j.dates?.[0]?.games||[];
    if(!g.length){day=await nextDay(addDays(day,1));if(!day)return '<div class="card dim">No games on the schedule yet.</div>';g=(await sched(day,day,'&hydrate=linescore,probablePitcher,decisions')).dates?.[0]?.games||[];}
    return `<p class="dim" style="margin-top:0">${day===today()?'Today':'Next up: '+nice(day)}</p><div class="stack" style="gap:10px">${g.slice(0,4).map(gameHTML).join('')}</div><p><button data-act="date" data-d="${day}">See all ${g.length} games</button></p>`});
}

/* ---------- wiring ---------- */
const views={desk,scores,moves,standings,stats,drafts:draftsPage};
function route(){
  if(saveNow){saveNow();saveNow=null} run++;
  const [v,id]=(location.hash.slice(1)||'desk').split('/');
  document.querySelectorAll('nav a').forEach(a=>{const on=a.hash==='#'+(v==='draft'?'drafts':v);on?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')});
  v==='draft'?editor(id):(views[v]||desk)();
}
const acts={
  retry(){cache.clear();teams.length?route():boot()}, new(){newDraft()},
  date(b){scoreDate=b.dataset.d;location.hash==='#scores'?route():location.hash='scores'},
  write(b){const m=movesById.get(b.dataset.id);if(m)newDraft({title:'',notes:`${m.date}: ${m.description}`,tags:[m.person?.fullName,m.toTeam?.name].filter(Boolean).join(', ')})},
  group(b){statGroup=b.dataset.g;route()}, player(b){fill('#pl',()=>player(b.dataset.id))},
  backup(){save(`writer-portal-drafts-${today()}.json`,JSON.stringify(drafts(),null,1),'application/json')}, restore(){$('#rf').click()},
  async copy(){saveNow?.();try{await navigator.clipboard.writeText(asText(editor.d));toast('Article copied')}catch{toast('Copy was blocked. Use Download.')}},
  download(){saveNow?.();save((editor.d.title||'draft').replace(/[^\w -]/g,'').slice(0,60)+'.txt',asText(editor.d),'text/plain')},
  delete(){if(confirm('Delete this draft? It cannot be undone.')){saveNow=null;putDrafts(drafts().filter(x=>x.id!==editor.d.id));location.hash='drafts'}}
};
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b)acts[b.dataset.act]?.(b)});
addEventListener('hashchange',()=>{route();scrollTo(0,0);main.focus({preventScroll:true})});
addEventListener('pagehide',()=>saveNow?.());
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveNow?.()});
$('#team').onchange=e=>{team=e.target.value;store.set('team',team);if(!location.hash.startsWith('#draft/'))route()};
async function boot(){
  try{const j=await api('teams?sportId=1&fields=teams,id,name');teams=j.teams.sort((a,b)=>a.name.localeCompare(b.name));$('#team').innerHTML='<option value="">All 30 teams</option>'+teams.map(t=>`<option value="${t.id}"${t.id==team?' selected':''}>${esc(t.name)}</option>`).join('')}catch(e){console.error(e)}
  route();
}
boot();
