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
const COL={109:'a71930',133:'003831',144:'ce1141',110:'9c3a05',111:'bd3039',112:'0e3386',145:'27251f',113:'c6011f',114:'00385d',115:'333366',116:'0c2340',117:'002d62',118:'004687',108:'ba0021',119:'005a9c',146:'00707f',158:'12284b',142:'002b5c',121:'002d72',147:'0c2340',143:'b5121b',134:'27251f',135:'2f241d',137:'b8400e',136:'005c5c',138:'c41e3a',139:'092c5c',140:'003278',141:'134a8e',120:'ab0003'};
const abbr=t=>teams.find(x=>x.id===t?.id)?.abbreviation||(t?.name||'').split(' ').map(w=>w[0]).join('').slice(0,3).toUpperCase();
const badge=t=>`<span class="tb" aria-hidden="true"${COL[t?.id]?` style="--c:#${COL[t.id]}"`:''}>${esc(abbr(t))}</span>`;
const who=p=>p?.id?`<a href="#player/${esc(p.id)}">${esc(p.fullName)}</a>`:'';
const cap=(h,x='')=>`<div class="top"><h2>${h}</h2>${x}</div>`;
const etTime=g=>g.status?.startTimeTBD?'Time TBD':new Date(g.gameDate).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/New_York'})+' ET';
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
const moveTeam=m=>[m.toTeam,m.fromTeam].find(t=>team&&t?.id==team)||[m.toTeam,m.fromTeam].find(t=>teams.some(x=>x.id===t?.id));
const moveHTML=(m,showDate)=>`<div class="move">${badge(moveTeam(m))}<div><p>${esc(m.description)}</p><small>${showDate?esc(nice(m.date,{month:'short',day:'numeric'}))+', ':''}${esc(m.typeDesc||'Move')}${m.person?.id?', '+who({...m.person,fullName:'player page'}):''}</small></div><button data-act="write" data-id="${esc(m.id)}">Write</button></div>`;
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
  main.innerHTML=`<div class="head"><h1>Transactions</h1><div class="row">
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
  const line=(t,o)=>`<div class="t ${st==='Final'&&t.score<o.score?'lose':''}">${badge(t.team)}<span>${esc(t.team.name)}</span><span class="num">${on?t.score??'':''}</span></div>`;
  const d=g.decisions, p=[a,h].map(t=>t.probablePitcher?.fullName||'TBD');
  const foot=st==='Final'&&d?.winner?`W: ${esc(d.winner.fullName)}. L: ${esc(d.loser?.fullName)}.${d.save?` S: ${esc(d.save.fullName)}.`:''}`:st==='Preview'?`Pitchers: ${esc(p[0])} vs. ${esc(p[1])}`:esc(g.venue?.name||'');
  return `<a class="card pad game" href="#game/${esc(g.gamePk)}"><div class="dim">${stateOf(g)}${g.gameType==='S'?', spring training':''}</div>${line(a,h)}${line(h,a)}<div class="foot dim">${foot}</div></a>`;
}
function stateOf(g){const s=g.status||{},ls=g.linescore;return s.abstractGameState==='Live'?`<span class="live">${esc(ls?.inningState||'')} ${esc(ls?.currentInningOrdinal||'Live')}</span>`:s.abstractGameState==='Final'||/Postponed|Cancel/.test(s.detailedState||'')?esc(s.detailedState):etTime(g)}
async function strip(){
  const el=$('#strip');
  try{let day=today(),j=await sched(day,day,'&hydrate=linescore'),g=j.dates?.[0]?.games||[];
    if(!g.length){day=await nextDay(addDays(day,1));if(day)g=(await sched(day,day,'&hydrate=linescore')).dates?.[0]?.games||[]}
    el.innerHTML=g.length?`<div class="g lab">${day===today()?'Today':'Next games<br>'+nice(day,{month:'short',day:'numeric'})}</div>`+g.map(x=>{const on=x.status?.abstractGameState!=='Preview',r=t=>`<div><b>${esc(abbr(t.team))}</b><b>${on?t.score??'':''}</b></div>`;return `<a class="g" href="#game/${esc(x.gamePk)}"><span>${stateOf(x)}</span>${r(x.teams.away)}${r(x.teams.home)}</a>`}).join(''):'<div class="g lab">No games on the schedule yet</div>';
  }catch(e){console.error(e);el.innerHTML='<div class="g lab">Scores are not loading right now</div>'}
}
function game(pk){
  main.innerHTML='<div id="gm"></div>';
  fill('#gm',async()=>{
    const id=encodeURIComponent(pk), g=(await api(`schedule?sportId=1&gamePk=${id}&hydrate=linescore,probablePitcher,decisions,venue`)).dates?.[0]?.games?.[0];
    if(!g) return '<div class="card msg">That game was not found.</div>';
    const a=g.teams.away,h=g.teams.home,ls=g.linescore||{},on=g.status.abstractGameState!=='Preview',date=g.officialDate||g.gameDate.slice(0,10);
    let box='';
    if(on){const b=await api(`game/${id}/boxscore`);
      box=['away','home'].map(k=>{const t=b.teams[k],pl=i=>t.players['ID'+i],bat=(t.batters||[]).map(pl).filter(p=>p&&p.stats?.batting&&p.battingOrder),pit=(t.pitchers||[]).map(pl).filter(p=>p?.stats?.pitching);
        const tab=(hd,rows)=>`<div class="scroll"><table><thead><tr>${hd.map(x=>`<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
        return `<section class="card">${cap(esc(t.team.name))}${tab(['Batter','AB','R','H','RBI','BB','SO'],bat.map(p=>{const s=p.stats.batting;return `<tr><td>${who(p.person)} <span class="dim">${esc(p.position?.abbreviation)}</span></td>${['atBats','runs','hits','rbi','baseOnBalls','strikeOuts'].map(c=>`<td>${esc(s[c])}</td>`).join('')}</tr>`}).join(''))}${tab(['Pitcher','IP','H','R','ER','BB','SO'],pit.map(p=>{const s=p.stats.pitching;return `<tr><td>${who(p.person)}</td>${['inningsPitched','hits','runs','earnedRuns','baseOnBalls','strikeOuts'].map(c=>`<td>${esc(s[c])}</td>`).join('')}</tr>`}).join(''))}</section>`}).join('');}
    const inn=ls.innings||[];
    const r=(t,k)=>`<tr><td>${badge(t.team)}${esc(t.team.name)}</td>${inn.map(i=>`<td>${esc(i[k]?.runs??'')}</td>`).join('')}${['runs','hits','errors'].map(c=>`<td><b>${esc(ls.teams?.[k]?.[c]??'')}</b></td>`).join('')}</tr>`;
    const d=g.decisions;
    return `<div class="head"><div><h1>${esc(a.team.name)} at ${esc(h.team.name)}</h1><p class="dim" style="margin:4px 0 0">${nice(date)}, ${stateOf(g)}${g.venue?.name?', '+esc(g.venue.name):''}</p></div><button data-act="date" data-d="${esc(date)}">All games that day</button></div>
    ${on?`<section class="card" style="margin-bottom:18px"><div class="scroll"><table><thead><tr><th scope="col">Line score</th>${inn.map(i=>`<th scope="col">${i.num}</th>`).join('')}<th scope="col">R</th><th scope="col">H</th><th scope="col">E</th></tr></thead><tbody>${r(a,'away')}${r(h,'home')}</tbody></table></div>${d?.winner?`<p class="pad" style="margin:0">Win: ${who(d.winner)}. Loss: ${who(d.loser)}.${d.save?` Save: ${who(d.save)}.`:''}</p>`:''}</section><div class="two">${box}</div>`:`<section class="card">${cap('Probable pitchers')}<div class="pad">${[a,h].map(t=>`<div class="row" style="padding:5px 0">${badge(t.team)}<span>${t.probablePitcher?who(t.probablePitcher):'To be announced'}</span></div>`).join('')}</div></section>`}`;
  });
}

/* ---------- rosters ---------- */
function rosters(){
  const ts=teams.map(t=>`<button class="pick" data-act="team" data-id="${t.id}">${badge(t)}${esc(t.name)}</button>`).join('');
  if(!team){main.innerHTML=`<div class="head"><h1>Rosters</h1></div><p class="dim">Pick a club to see its 40-man roster and injured list.</p><div class="grid">${ts}</div>`;return}
  main.innerHTML=`<div class="head"><h1>${esc(teamName())} 40-man roster</h1><button data-act="team" data-id="">All clubs</button></div><div id="rs"></div>`;
  fill('#rs',async()=>{
    const l=(await api(`teams/${team}/roster?rosterType=40Man&hydrate=person`)).roster||[]; if(!l.length)return '<div class="card msg">No roster posted.</div>';
    const grp=[['Pitchers',p=>p.position.type==='Pitcher'],['Catchers',p=>p.position.type==='Catcher'],['Infielders',p=>p.position.type==='Infielder'],['Outfielders and others',p=>!/^(Pitcher|Catcher|Infielder)$/.test(p.position.type)]];
    return `<div class="two">${grp.map(([n,f])=>{const x=l.filter(f).sort((a,b)=>a.person.fullName.localeCompare(b.person.fullName));return x.length?`<section class="card">${cap(n,`<span class="dim">${x.length}</span>`)}<div class="scroll"><table><thead><tr><th scope="col">Player</th><th scope="col">No.</th><th scope="col">Pos</th><th scope="col">B/T</th><th scope="col">Age</th><th class="l" scope="col">Status</th></tr></thead><tbody>${x.map(p=>`<tr><td>${who(p.person)}</td><td>${esc(p.jerseyNumber||'')}</td><td>${esc(p.position.abbreviation)}</td><td>${esc(p.person.batSide?.code||'')}/${esc(p.person.pitchHand?.code||'')}</td><td>${esc(p.person.currentAge||'')}</td><td class="l">${/Injured/.test(p.status?.description||'')?`<span class="live">${esc(p.status.description)}</span>`:esc(p.status?.description||'')}</td></tr>`).join('')}</tbody></table></div></section>`:''}).join('')}</div>`;
  });
}
function playerPage(id){main.innerHTML='<div class="head"><h1>Player</h1><a class="btn" href="#stats">Look up another player</a></div><div id="pp"></div>';fill('#pp',()=>player(id))}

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
    return `<div class="two">${r.map(d=>`<section class="card">${cap(divs[d.division?.id]||'')}<div class="scroll"><table><thead><tr><th scope="col">Team</th><th scope="col">W</th><th scope="col">L</th><th scope="col">Pct</th><th scope="col">GB</th><th scope="col">Diff</th><th scope="col">Strk</th></tr></thead><tbody>${d.teamRecords.map(t=>`<tr class="${t.team.id==team?'me':''}"><td>${badge(t.team)}${esc(t.team.name)}</td><td>${t.wins}</td><td>${t.losses}</td><td>${esc(t.winningPercentage)}</td><td>${esc(t.gamesBack)}</td><td>${t.runDifferential>0?'+':''}${t.runDifferential??''}</td><td>${esc(t.streak?.streakCode||'')}</td></tr>`).join('')}</tbody></table></div></section>`).join('')}</div>`;
  });
}

/* ---------- stats ---------- */
const cats={hitting:{battingAverage:'Batting average',homeRuns:'Home runs',runsBattedIn:'RBI',onBasePlusSlugging:'OPS',stolenBases:'Stolen bases',hits:'Hits'},pitching:{earnedRunAverage:'ERA',strikeouts:'Strikeouts',wins:'Wins',saves:'Saves',walksAndHitsPerInningPitched:'WHIP',inningsPitched:'Innings pitched'}};
function stats(){
  main.innerHTML=`<div class="head"><h1>Stats</h1><form class="row" id="pf"><label><span class="sr">Player name</span><input id="pq" type="search" placeholder="Look up a player" required minlength="3"></label><button class="primary">Look up</button></form></div><div id="pl"></div>
  <div class="head"><h2 style="margin:0">${season()} leaders, ${esc(teamName())}</h2><div class="row">${['hitting','pitching'].map(g=>`<button data-act="group" data-g="${g}" aria-pressed="${g===statGroup}" class="${g===statGroup?'primary':''}">${g==='hitting'?'Hitting':'Pitching'}</button>`).join('')}</div></div><div id="ld"></div>`;
  $('#pf').onsubmit=e=>{e.preventDefault();const q=$('#pq').value.trim();fill('#pl',async()=>{const j=await api('people/search?names='+encodeURIComponent(q)+'&sportIds=1&hydrate=currentTeam');const p=j.people||[];if(!p.length)return '<div class="card msg" style="margin-bottom:20px">No player found by that name.</div>';if(p.length===1)return player(p[0].id);return `<div class="card" style="margin-bottom:20px">${cap("Which player?")}<div class="row pad">${p.slice(0,12).map(x=>`<button data-act="player" data-id="${esc(x.id)}">${esc(x.fullName)} (${esc(x.primaryPosition?.abbreviation||'')})</button>`).join('')}</div></div>`})};
  fill('#ld',async()=>{
    const c=cats[statGroup], j=await api(`${team?`teams/${team}/leaders`:'stats/leaders'}?leaderCategories=${Object.keys(c)}&season=${season()}&sportId=1&limit=10&statGroup=${statGroup}&leaderGameTypes=R`);
    const all=(j.leagueLeaders||j.teamLeaders||[]);
    const out=Object.keys(c).map(k=>{const x=all.find(l=>l.leaderCategory===k&&(!l.statGroup||l.statGroup===statGroup));return x?.leaders?.length?`<section class="card">${cap(c[k])}<table><tbody>${x.leaders.slice(0,10).map(l=>`<tr><td>${l.rank}. ${who(l.person)}</td><td><b>${esc(l.value)}</b></td></tr>`).join('')}</tbody></table></section>`:''}).join('');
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
  return `<section class="card" style="margin-bottom:20px">${cap(esc(p.fullName),p.currentTeam?badge(p.currentTeam):"")}<p class="dim pad" style="margin:0">${[p.primaryPosition?.name,p.currentTeam?.name,p.currentAge&&'Age '+p.currentAge,p.batSide&&'Bats '+p.batSide.description.toLowerCase(),p.pitchHand&&'throws '+p.pitchHand.description.toLowerCase()].filter(Boolean).map(esc).join(', ')}</p>${t||'<p class="dim pad" style="margin:0">No big league stats yet.</p>'}</section>`;
}

/* ---------- drafts (saved on this device) ---------- */
const rawDrafts=()=>{const d=store.get('drafts',[]);return Array.isArray(d)?d:[]};
const drafts=()=>rawDrafts().filter(d=>!d.deleted);
const putDrafts=d=>{const ids=new Set(d.map(x=>x.id)),ok=store.set('drafts',[...d,...rawDrafts().filter(x=>x.deleted&&!ids.has(x.id))]);if(!ok)toast('Could not save on this device. Copy your work now.');queueSync();return ok};
const STATUS=['Idea','Writing','Ready','Published'];
const stamp=t=>new Date(t).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
function newDraft(x={}){const d={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),title:'',body:'',notes:'',tags:'',cats:'',summary:'',google:'',status:'Idea',updated:Date.now(),...x};if(putDrafts([d,...drafts()]))location.hash='draft/'+d.id}
const words=s=>(s.trim().match(/\S+/g)||[]).length;
const draftBtn=d=>`<a class="btn draft" href="#draft/${esc(d.id)}"><b>${esc(d.title||'Untitled draft')}</b><span class="dim">${esc(d.status)}, ${words(d.body||'')} words, ${stamp(d.updated)}</span></a>`;
function draftsPage(){
  const all=drafts().sort((a,b)=>b.updated-a.updated);
  main.innerHTML=`<div class="head"><h1>Drafts</h1><div class="row"><button data-act="backup">Back up</button><button data-act="restore">Restore</button><input type="file" id="rf" accept=".json,application/json" hidden></div></div>
  <p class="dim">${store.get('token')?'Drafts save to your account and show up on any device where you sign in.':'You are not signed in, so drafts are saved in this browser on this device only.'} Use Back up to keep your own copy.</p>
  ${all.length?STATUS.map(s=>{const l=all.filter(d=>d.status===s);return l.length?`<h2 class="day">${s}</h2><div class="grid">${l.map(draftBtn).join('')}</div>`:''}).join(''):'<div class="card msg"><p>No drafts yet. Start one here, or press Write on any roster move.</p></div>'}`;
  $('#rf').onchange=async e=>{try{const j=JSON.parse(await e.target.files[0].text());if(!Array.isArray(j))throw 0;const m=new Map(drafts().map(d=>[d.id,d]));let n=0;for(const r of j){if(!r||!/^[a-z0-9]+$/.test(r.id))continue;const d={id:r.id,updated:+r.updated||Date.now(),status:STATUS.includes(r.status)?r.status:'Idea'};for(const k of ['title','body','notes','tags','cats','summary','google'])d[k]=String(r[k]??'');const tomb=rawDrafts().find(x=>x.deleted&&x.id===d.id);if(tomb&&tomb.updated>=d.updated)d.updated=Date.now();if(!m.has(d.id)||m.get(d.id).updated<d.updated){m.set(d.id,d);n++}}if(putDrafts([...m.values()])){route();toast(n+' restored')}}catch{toast('That file is not a drafts backup')}};
}
function asText(d){return [d.title,d.body,d.tags&&'Tags: '+d.tags,d.cats&&'Categories: '+d.cats,d.summary&&'Summary: '+d.summary,d.google&&'Google description: '+d.google].filter(Boolean).join('\n\n')}
function save(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
function editor(id){
  const d=drafts().find(x=>x.id===id); if(!d){location.hash='drafts';return}
  const i=(k,l,ph='')=>`<label>${l}<input id="f-${k}" value="${esc(d[k])}" placeholder="${ph}"></label>`;
  main.innerHTML=`<div class="head"><div class="row"><a class="btn" href="#drafts">All drafts</a><span class="dim" id="sv">Saved ${stamp(d.updated)}</span></div><div class="row"><button class="primary" data-act="save">Save draft</button><button data-act="copy">Copy article</button><button data-act="download">Download</button><button class="danger" data-act="delete">Delete</button></div></div>
  <h1 class="sr">Edit draft</h1><div class="editor"><div><label>Headline<input id="f-title" value="${esc(d.title)}"></label><label>Article <span class="dim" id="wc"></span><textarea id="f-body">${esc(d.body)}</textarea></label></div>
  <div class="card pad"><label>Status<select id="f-status">${STATUS.map(s=>`<option${s===d.status?' selected':''}>${s}</option>`).join('')}</select></label>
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
  main.innerHTML=`<div class="head"><h1>${team?esc(teamName())+' desk':'League desk'}</h1></div>
  <div class="desk"><section class="card">${cap('Transaction wire','<a href="#moves">All transactions</a>')}<div id="dm"></div></section>
  <div class="stack"><section class="card">${cap('Your open drafts','<a href="#drafts">All drafts</a>')}<div class="pad stack" style="gap:8px">${d.length?d.map(draftBtn).join(''):'<span class="dim">Nothing open. Press Write on a transaction to start one.</span>'}</div></section>
  <section class="card">${cap(season()+' home run leaders','<a href="#stats">All stats</a>')}<div id="dl"></div></section>
  <section class="card">${cap(season()+(team?' division standings':' division winners'),'<a href="#standings">Standings</a>')}<div id="ds"></div></section></div></div>`;
  fill('#dm',async()=>{let l=await getMoves(14);if(!l.length)l=await getMoves(30);return l.slice(0,14).map(m=>moveHTML(m,true)).join('')||'<div class="msg">No transactions in the last 30 days.</div>'});
  fill('#dl',async()=>{const j=await api(`${team?`teams/${team}/leaders`:'stats/leaders'}?leaderCategories=homeRuns&season=${season()}&sportId=1&limit=5&statGroup=hitting&leaderGameTypes=R`),x=(j.leagueLeaders||j.teamLeaders||[]).find(l=>l.leaders?.length);return x?`<table><tbody>${x.leaders.slice(0,5).map(l=>`<tr><td>${l.team?badge(l.team):''}${who(l.person)}</td><td><b>${esc(l.value)}</b></td></tr>`).join('')}</tbody></table>`:'<div class="msg">Nothing posted yet.</div>'});
  fill('#ds',async()=>{const r=(await api(`standings?leagueId=103,104&season=${season()}&standingsTypes=regularSeason`)).records||[];const mine=r.find(d=>d.teamRecords.some(t=>t.team.id==team));const l=team?mine?.teamRecords||[]:r.map(d=>d.teamRecords[0]).sort((a,b)=>b.wins-a.wins);return l.length?`<table><tbody>${l.map(t=>`<tr class="${t.team.id==team?'me':''}"><td>${badge(t.team)}${esc(t.team.name)}</td><td>${t.wins}-${t.losses}</td></tr>`).join('')}</tbody></table>`:'<div class="msg">Nothing posted yet.</div>'});
}

/* ---------- sign-in and draft sync ---------- */
const AUTH='https://writer-portal-login.metsxmfan.workers.dev';
let syncT=null;
const queueSync=()=>{if(store.get('token')&&!syncT)syncT=setTimeout(()=>sync().catch(()=>{}),8000)};
async function sync(keep){
  clearTimeout(syncT);syncT=null;const token=store.get('token');if(!token)return false;
  const body=JSON.stringify(rawDrafts());
  const r=await fetch(AUTH+'/drafts',{method:'PUT',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body,keepalive:!!keep&&body.length<60000});
  if(r.status===401){store.set('token',null);toast('Please sign in again. Your drafts are still on this device.');location.reload();return false}
  if(!r.ok)throw Error('sync '+r.status);
  const m=new Map(rawDrafts().map(d=>[d.id,d]));for(const d of await r.json())if(!(m.get(d.id)?.updated>=d.updated))m.set(d.id,d);
  store.set('drafts',[...m.values()]);return true;
}
$('#login').onsubmit=async e=>{
  e.preventDefault();const b=$('#lb'),m=$('#lm');b.disabled=true;b.textContent='Signing in…';m.textContent='';
  let st=0,j={};
  try{const r=await fetch(AUTH+'/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:$('#le').value,password:$('#lp').value})});st=r.status;j=await r.json()}catch{}
  b.disabled=false;b.textContent='Sign in';
  if(st===200&&j.token){store.set('token',j.token);$('#lp').value='';await sync().catch(()=>toast('Signed in, but your saved drafts did not load yet.'));boot();return}
  if(st===401)m.textContent='That email or password is not right.';
  else if(st===429)m.textContent='Too many tries. Wait a minute, then try again.';
  else m.innerHTML='Sign-in is not switched on yet. You can still use the desk on this device.<button type="button" data-act="guest">Open without signing in</button>';
};
const guest=()=>{try{return sessionStorage.getItem('wp.guest')==='1'}catch{return false}};

/* ---------- wiring ---------- */
const views={desk,scores,moves,rosters,game,player:playerPage,standings,stats,drafts:draftsPage};
function route(){
  if(saveNow){saveNow();saveNow=null} run++;
  const [v,id]=(location.hash.slice(1)||'desk').split('/');
  document.querySelectorAll('nav a').forEach(a=>{const on=a.hash==='#'+({draft:'drafts',game:'scores',player:'stats'}[v]||v);on?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')});
  v==='draft'?editor(id):(views[v]||desk)(id);
}
const acts={
  guest(){try{sessionStorage.setItem('wp.guest','1')}catch{}boot()},
  async signout(){saveNow?.();const on=store.get('token');let ok=false;if(on)ok=await sync().catch(()=>false);if(on&&!ok&&!confirm('Your latest changes have not reached your account. Sign out anyway? They will stay on this device.'))return;if(ok)store.set('drafts',[]);store.set('token',null);try{sessionStorage.removeItem('wp.guest')}catch{}saveNow=null;location.hash='';location.reload()},
  retry(){cache.clear();teams.length?route():boot()}, new(){newDraft()},
  team(b){$('#team').value=b.dataset.id;$('#team').onchange({target:$('#team')})},
  date(b){scoreDate=b.dataset.d;location.hash==='#scores'?route():location.hash='scores'},
  write(b){const m=movesById.get(b.dataset.id);if(m)newDraft({title:'',notes:`${m.date}: ${m.description}`,tags:[m.person?.fullName,m.toTeam?.name].filter(Boolean).join(', ')})},
  group(b){statGroup=b.dataset.g;route()}, player(b){fill('#pl',()=>player(b.dataset.id))},
  backup(){save(`writer-portal-drafts-${today()}.json`,JSON.stringify(drafts(),null,1),'application/json')}, restore(){$('#rf').click()},
  async save(){
    saveNow?.();const kept=rawDrafts().some(x=>x.id===editor.d.id);if(!kept)return toast('Could not save. Copy your work now.');
    if(!store.get('token'))return toast('Saved on this device');
    try{await sync();toast('Saved to your account')}catch{queueSync();toast('Saved on this device. Your account will update when it reconnects.')}
  },
  async copy(){saveNow?.();try{await navigator.clipboard.writeText(asText(editor.d));toast('Article copied')}catch{toast('Copy was blocked. Use Download.')}},
  download(){saveNow?.();save((editor.d.title||'draft').replace(/[^\w -]/g,'').slice(0,60)+'.txt',asText(editor.d),'text/plain')},
  delete(){if(confirm('Delete this draft? It cannot be undone.')){saveNow=null;putDrafts([...drafts().filter(x=>x.id!==editor.d.id),{id:editor.d.id,updated:Date.now(),deleted:true}]);location.hash='drafts'}}
};
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b)acts[b.dataset.act]?.(b)});
addEventListener('hashchange',()=>{if(document.body.className==='out')return;route();scrollTo(0,0);main.focus({preventScroll:true})});
addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'&&location.hash.startsWith('#draft/')){e.preventDefault();acts.save()}});
addEventListener('pagehide',()=>saveNow?.());
document.addEventListener('visibilitychange',()=>{if(document.hidden){saveNow?.();if(syncT)sync(true).catch(()=>{})}});
$('#team').onchange=e=>{team=e.target.value;store.set('team',team);strip();if(!location.hash.startsWith('#draft/'))route()};
async function boot(){
  if(!store.get('token')&&!guest()){document.body.className='out';return}
  document.body.className='';
  try{const j=await api('teams?sportId=1&fields=teams,id,name,abbreviation');teams=j.teams.sort((a,b)=>a.name.localeCompare(b.name));$('#team').innerHTML='<option value="">All 30 teams</option>'+teams.map(t=>`<option value="${t.id}"${t.id==team?' selected':''}>${esc(t.name)}</option>`).join('')}catch(e){console.error(e)}
  strip(); route();
}
const tick=()=>$('#clock').textContent=new Date().toLocaleString('en-US',{weekday:'long',month:'long',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'America/New_York'})+' ET';
tick();setInterval(tick,30000);setInterval(()=>{if(!document.hidden&&document.body.className!=='out')strip()},120000);
if(store.get('token'))sync().then(ok=>{if(ok&&!location.hash.startsWith('#draft/')&&/^#?(desk|drafts)?$/.test(location.hash))route()}).catch(()=>{});
boot();
