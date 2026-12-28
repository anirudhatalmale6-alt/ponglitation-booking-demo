/* ===== JLead booking & sign-ups — live, API-driven ===== */
document.getElementById('yr').textContent = new Date().getFullYear();

let CFG = null;
const blankState = () => ({
  mode:'booking', program:null, parentName:'', childName:'', grade:'',
  step:1, service:null, date:null, dateLabel:null, time:null, slots:[], loadingSlots:false,
  name:'', email:'', phone:'', notes:'', calMonth:null, result:null, error:null,
  organization:'', purpose:'', purposeOther:false, locationMode:'In person', participants:1,
});
let state = blankState();

async function loadConfig(){
  try{ const r = await fetch('/api/config'); CFG = await r.json(); }
  catch(e){ console.error('config load failed', e); }
}
// The homepage ships with its content written into the HTML so search engines and
// no-JS visitors see a complete page. Once the config arrives we repaint it from
// the dashboard, which is the single source of truth for every word and price.
const ACCENTS = [
  'background:rgba(201,151,62,.16);color:#8a6420',
  'background:rgba(27,64,48,.10);color:var(--brand)',
  'background:rgba(79,138,99,.16);color:#2f5a40',
  'background:rgba(27,64,48,.07);color:var(--brand)',
];
function inSection(name){
  return Object.entries(services()).filter(([, v]) => (v.section || 'cards') === name);
}
function setText(id, value){
  const el = document.getElementById(id);
  if(el && value) el.textContent = value;
}
function priceHTML(v){
  return v.price === 'Custom'
    ? `<span style="font-size:1.5rem">Custom</span> <small>· ${esc(v.unit)}</small>`
    : `${esc(v.price)} <small>/ ${esc(v.unit)}</small>`;
}
function ctaLabel(v){ return v.type === 'enquiry' ? 'Request a date' : 'Book a session'; }

function paintCopy(){
  const c = (CFG && CFG.copy) || {};
  const h1 = document.getElementById('heroTitle');
  if(h1 && c.heroTitle) h1.innerHTML = `${esc(c.heroTitle)} <span class="hl">${esc(c.heroAccent||'')}</span>`;
  setText('heroLead', c.heroLead);
  setText('speakingEyebrow', c.speakingEyebrow);
  setText('speakingTitle', c.speakingTitle);
  setText('speakingLead', c.speakingLead);
  setText('speakingNote', c.speakingNote);
  setText('servicesEyebrow', c.servicesEyebrow);
  setText('servicesTitle', c.servicesTitle);
  setText('servicesLead', c.servicesLead);
}

// Speaking panels: one per service filed under "speaking", each with the topic
// list whose heading matches it (falling back to position, so a renamed service
// keeps its chips).
function paintPanels(){
  const box = document.getElementById('topics-grid');
  const panels = inSection('speaking');
  // Nothing filed under "speaking" = no section at all, rather than a section
  // with nothing in it (or stale placeholder panels).
  const sec = document.getElementById('speaking'), nav = document.getElementById('navSpeaking');
  if(sec) sec.classList.toggle('hidden', !panels.length);
  if(nav) nav.classList.toggle('hidden', !panels.length);
  if(!box || !panels.length) return;
  const groups = topics();
  box.innerHTML = panels.map(([k, v], i) => {
    const g = groups.find(x => x.group === v.name) || groups[i] || { items: [] };
    return `
      <div class="topic-card">
        <div class="th"><div class="ic" style="${ACCENTS[i % ACCENTS.length]}">${esc(v.icon || '🎤')}</div>
          <h3>${esc(v.name)}</h3></div>
        <p>${esc(v.desc)}</p>
        <div class="chips">${(g.items||[]).map(x=>`<span class="chip">${esc(x)}</span>`).join('')}</div>
        <button class="btn btn-primary" style="width:100%;justify-content:center"
          onclick="openBooking('${k}')">${ctaLabel(v)}</button>
      </div>`;
  }).join('');
}

// Pricing cards: one per service filed under "cards", in the stored order.
function paintCards(){
  const box = document.getElementById('service-cards');
  const cards = inSection('cards');
  if(!box || !cards.length) return;
  box.innerHTML = cards.map(([k, v], i) => `
    <div class="card">
      <div class="ic" style="${ACCENTS[i % ACCENTS.length]}">${esc(v.icon || '•')}</div>
      ${v.tag ? `<span class="tag" style="${ACCENTS[i % ACCENTS.length]}">${esc(v.tag)}</span>` : ''}
      <h3>${esc(v.name)}</h3>
      <p>${esc(v.desc)}</p>
      <div class="price">${priceHTML(v)}</div>
      <button class="btn ${v.type==='enquiry'?'btn-ghost':'btn-primary'}"
        onclick="openBooking('${k}')">${ctaLabel(v)}</button>
    </div>`).join('');
}

/* ---------- programs (Seed to Lead) ---------- */
function programs(){ return (CFG && CFG.programs) || []; }
function mapUrl(addr){ return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(addr); }
function progBadges(p){
  return `<div class="badges">${p.price?`<span class="badge gold">${esc(p.price)}</span>`:''}${p.ages?`<span class="badge">${esc(p.ages)}</span>`:''}${p.note?`<span class="badge">${esc(p.note)}</span>`:''}</div>`;
}
function progFacts(p){
  return `<ul class="facts">
    ${p.schedule?`<li><i>🗓</i><span>${esc(p.schedule)}</span></li>`:''}
    ${p.location||p.address?`<li><i>📍</i><span>${esc(p.location)}${p.address?`<br><a href="${mapUrl(p.address)}" target="_blank" rel="noopener">${esc(p.address)}</a>`:''}</span></li>`:''}
  </ul>`;
}
function signupBtn(p, cls, label, style=''){
  return p.open===false
    ? `<button class="btn ${cls}" disabled style="${style}opacity:.55;cursor:not-allowed;justify-content:center">Sign-ups closed for now</button>`
    : `<button class="btn ${cls}" style="${style}justify-content:center" onclick="openSignup('${esc(p.key)}')">${label}</button>`;
}
function paintPrograms(){
  const list = programs();
  const box = document.getElementById('programs');
  const hero = document.getElementById('heroProgram');
  const sec = document.getElementById('seed');
  if(sec) sec.classList.toggle('hidden', !list.length);
  if(box) box.innerHTML = list.map(p => `
    <div class="program">
      <div class="pinfo">
        <span class="eyebrow">${esc(p.kind||'Program')}</span>
        <h3>${esc(p.name)}</h3>
        ${p.tagline?`<p class="tagline">${esc(p.tagline)}</p>`:''}
        ${progBadges(p)}
        ${p.intro?`<p class="intro">${esc(p.intro)}</p>`:''}
        ${progFacts(p)}
      </div>
      <div class="pparts">
        <h4>${(p.schedule||'').toLowerCase().startsWith('saturday')?'Each Saturday covers':'What it covers'}</h4>
        <ol>${(p.parts||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ol>
        ${signupBtn(p,'btn-gold','Sign up your child →')}
      </div>
    </div>`).join('');
  if(hero){
    const p = list[0];
    if(!p){ hero.innerHTML = ''; return; }
    hero.innerHTML = `
      <div class="prog-feature">
        <span class="pf-kind">Our first program${p.kind?` · ${esc(p.kind)}`:''}</span>
        <h3>${esc(p.name)}</h3>
        ${p.tagline?`<p class="tagline">${esc(p.tagline)}</p>`:''}
        ${progBadges(p)}
        ${progFacts(p)}
        ${signupBtn(p,'btn-dark','Sign up your child','width:100%;')}
      </div>`;
  }
}

/* ---------- team teaser (full page is /team) ---------- */
function initials(n){ return (n||'').replace(/[^A-Za-z ]/g,' ').trim().split(/\s+/).map(w=>w[0]||'').join('').slice(0,2).toUpperCase() || '•'; }
function avatarHTML(p){
  return p.photo ? `<img class="avatar" src="${esc(p.photo)}" alt="${esc(p.name)}">`
                 : `<div class="avatar" aria-hidden="true">${esc(initials(p.name))}</div>`;
}
function paintTeamTeaser(){
  const box = document.getElementById('teamTeaser');
  const people = (CFG && CFG.team && CFG.team.people) || [];
  const sec = document.getElementById('team-teaser');
  if(sec) sec.classList.toggle('hidden', !people.length);
  if(!box) return;
  box.innerHTML = people.map(p => `
    <a class="person" href="team.html">
      <div class="ph">${avatarHTML(p)}<div><h3>${esc(p.name)}</h3><div class="role">${esc(p.title)}</div></div></div>
      ${p.bio?`<div class="why">Why I do this work</div><p class="bio short">${esc(p.bio)}</p>`:''}
    </a>`).join('');
}

function paintSite(){ paintCopy(); paintPanels(); paintCards(); paintPrograms(); paintTeamTeaser(); }
const cfgReady = loadConfig().then(paintSite);

function services(){ return (CFG && CFG.services) || {}; }
function scheduleFor(dow){ return (CFG && CFG.schedule && CFG.schedule[dow]) || []; }
function blocked(){ return (CFG && CFG.blockedDates) || []; }
function todayCT(){ return (CFG && CFG.today) || new Date().toISOString().slice(0,10); }
function tz(){ return (CFG && CFG.tz) || 'CT'; }
function isEnquiry(){ const s=services()[state.service]; return s ? s.type==='enquiry' : false; }
function topics(){ return (CFG && CFG.topics) || []; }
function allTopics(){ return topics().reduce((a,g)=>a.concat(g.items||[]),[]); }

// Sensible starting answer for "What are you booking Leo for?" per service.
const PURPOSE_BY_SERVICE = { motivation:'Motivational session', lesson:'Table tennis coaching with Leo',
                             group:'Motivational group', bookclub:'Book club' };
function defaultPurpose(k){
  const guess = PURPOSE_BY_SERVICE[k];
  return guess && allTopics().includes(guess) ? guess : '';
}

// "Sat 8:00 PM" / "Mon, Wed 4:00 PM – 6:00 PM" — written from the dashboard's
// weekly hours so it can never disagree with the calendar below it.
function hoursLine(){
  const names=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'], groups=[];
  for(const d of [1,2,3,4,5,6,0]){
    const t=scheduleFor(d); if(!t.length) continue;
    const span = t.length<=4 ? t.join(", ") : `${t[0]} – ${t[t.length-1]} starts`;
    const g=groups.find(x=>x.span===span); g ? g.days.push(names[d]) : groups.push({span, days:[names[d]]});
  }
  return groups.length ? groups.map(g=>`${g.days.join(', ')} ${g.span}`).join(' · ') : 'No open times right now';
}
function startMonth(){ const [y,m]=todayCT().split('-').map(Number); return {y, m:m-1}; }

async function openBooking(svc){
  await cfgReady;
  state = blankState();
  state.service = svc || null;
  state.calMonth = startMonth();
  // Pre-fill the "what for" answer when they came in from a specific card.
  state.purpose = defaultPurpose(state.service);
  if(svc) state.step=2;
  document.getElementById('overlay').classList.add('open');
  document.body.style.overflow='hidden';
  render();
}
// Program sign-up: one form, no calendar. Defaults to the first open program.
async function openSignup(key){
  await cfgReady;
  const list = programs().filter(p => p.open !== false);
  const prog = list.find(p => p.key === key) || list[0];
  if(!prog){ openBooking(); return; }
  state = blankState();
  state.mode = 'signup'; state.program = prog.key; state.step = 3;
  document.getElementById('overlay').classList.add('open');
  document.body.style.overflow='hidden';
  render();
}
function currentProgram(){ return programs().find(p => p.key === state.program); }
// Fallback only — each program sets its own grade list in the dashboard.
const GRADES = ['3rd grade','4th grade','5th grade','6th grade','7th grade','8th grade'];

function renderSignup(area, foot){
  const p = currentProgram() || {};
  document.getElementById('progress').style.display = 'none';
  if(state.step === 4){
    const r = state.result || {};
    document.getElementById('mTitle').textContent = "You're signed up";
    area.innerHTML = `
      <div class="confirm">
        <div class="check">✓</div>
        <h3>${esc(state.childName)} is signed up!</h3>
        <p>Thank you, ${esc(first(state.parentName))}. We can&rsquo;t wait to see them${p.schedule?` &mdash; ${esc(p.schedule)}`:''}.</p>
        <div class="email-preview">
          <div class="eh">📩 A confirmation is on its way to ${esc(state.email)} &nbsp;·&nbsp; ref ${esc(r.ref||'')}</div>
          <div class="eb">
            <b>${esc(p.name||'')}</b><br>
            ${p.location?`${esc(p.location)}${p.address?`, ${esc(p.address)}`:''}<br>`:''}
            ${p.price?`${esc(p.price)}${p.note?` · ${esc(p.note)}`:''}`:''}
            <br><br>— JLead
          </div>
        </div>
      </div>`;
    foot.innerHTML = `<button class="btn btn-primary" style="flex:1;justify-content:center" onclick="closeBooking()">Done</button>`;
    return;
  }
  document.getElementById('mTitle').textContent = `Sign up · ${p.name||'Program'}`;
  area.innerHTML = `
    <div class="summary">
      <div><span>Program</span><b>${esc(p.name||'')}</b></div>
      ${p.schedule?`<div><span>When</span><b>${esc(p.schedule)}</b></div>`:''}
      ${p.location?`<div><span>Where</span><b>${esc(p.location)}</b></div>`:''}
      ${p.price||p.ages?`<div><span>${esc(p.ages||'')}</span><b>${esc(p.price||'')}</b></div>`:''}
    </div>
    ${state.error?`<div class="notice" style="background:#fbe9e7;border-color:#f3c0b8;color:#a23b28;margin-bottom:12px">${esc(state.error)}</div>`:''}
    <div class="field"><label>Parent name</label><input value="${esc(state.parentName)}" placeholder="Your full name" oninput="state.parentName=this.value"></div>
    <div class="field"><label>Email</label><input type="email" value="${esc(state.email)}" placeholder="you@email.com" oninput="state.email=this.value"></div>
    <div class="field"><label>Phone</label><input type="tel" value="${esc(state.phone)}" placeholder="(615) 000-0000" oninput="state.phone=this.value"></div>
    <div class="field"><label>Child&rsquo;s name <span style="font-weight:400;color:var(--muted)">(or nickname if you prefer)</span></label><input value="${esc(state.childName)}" placeholder="First name or nickname" oninput="state.childName=this.value"></div>
    <div class="field"><label>Grade level</label>
      <select onchange="state.grade=this.value">
        <option value="" ${!state.grade?'selected':''}>Choose a grade…</option>
        ${((p.grades&&p.grades.length)?p.grades:GRADES).map(g=>`<option ${state.grade===g?'selected':''}>${esc(g)}</option>`).join('')}
      </select></div>`;
  foot.innerHTML = `<button class="btn btn-ghost" onclick="closeBooking()">Cancel</button>
    <button class="btn btn-primary" id="confirmBtn" onclick="submitSignup()">Sign up</button>`;
}

async function submitSignup(){
  state.error = null;
  if(!state.parentName.trim() || !state.email.trim() || !state.phone.trim() || !state.childName.trim() || !state.grade){
    state.error = 'Please fill in every field so we can reach you.'; render(); return;
  }
  const btn=document.getElementById('confirmBtn'); if(btn){ btn.textContent='Signing up…'; btn.disabled=true; }
  try{
    const r = await fetch('/api/signup',{ method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ program:state.program, parentName:state.parentName, email:state.email,
        phone:state.phone, childName:state.childName, grade:state.grade }) });
    const data = await r.json();
    if(!r.ok){ state.error = data.error || 'Something went wrong.'; render(); return; }
    state.result = data; state.step = 4; render();
  }catch(e){ state.error='Network error — please try again.'; render(); }
}

function closeBooking(){
  document.getElementById('overlay').classList.remove('open');
  document.body.style.overflow='';
}
document.getElementById('overlay').addEventListener('click',e=>{ if(e.target.id==='overlay') closeBooking(); });

function render(){
  if(state.mode === 'signup'){ renderSignup(document.getElementById('stepArea'), document.getElementById('mFoot')); return; }
  document.getElementById('progress').style.display = '';
  const s=state.step;
  for(let i=1;i<=4;i++){ const el=document.getElementById('p'+i); if(el) el.className = i<=s?'on':''; }
  const area=document.getElementById('stepArea');
  const foot=document.getElementById('mFoot');
  document.getElementById('mTitle').textContent =
     s===4 ? (state.result&&state.result.isEnquiry?'Request sent':'Confirmed')
           : (isEnquiry()?'Send a request':'Book a session');

  if(s===1){
    // Anything filed as "hidden" stays bookable by direct link but off this list.
    const svcs=Object.entries(services()).filter(([,v])=>v.section!=='hidden');
    area.innerHTML = `
      <div class="step-title">Choose a service</div>
      <div class="step-sub">What would you like to book?</div>
      ${svcs.map(([k,v])=>`
        <div class="opt ${state.service===k?'sel':''}" onclick="pickService('${k}')">
          <div><b>${v.name}</b><small>${v.desc} · ${v.unit}</small></div>
          <span class="p">${v.price}</span>
        </div>`).join('')}`;
    foot.innerHTML = `<button class="btn btn-ghost" onclick="closeBooking()">Cancel</button>
      <button class="btn btn-primary" onclick="next()" ${state.service?'':'disabled style=opacity:.5'}>Continue</button>`;
  }
  else if(s===2){
    if(isEnquiry()){
      area.innerHTML = `
        <div class="step-title">Preferred date</div>
        <div class="step-sub">Pick a preferred start date — we&rsquo;ll confirm the details by email.</div>
        ${calendarHTML()}
        <div class="notice" style="margin-top:14px">Talks, workshops and groups are shaped around you. No time slot needed — just a preferred date to start the conversation.</div>`;
    } else {
      area.innerHTML = `
        <div class="step-title">Pick a date & time</div>
        <div class="step-sub">${hoursLine()} &nbsp;·&nbsp; all times ${tz()}.</div>
        ${calendarHTML()}
        <div id="slotWrap" style="margin-top:14px">${slotArea()}</div>`;
    }
    foot.innerHTML = `<button class="btn btn-ghost" onclick="prev()">Back</button>
      <button class="btn btn-primary" onclick="next()" ${canNext2()?'':'disabled style=opacity:.5'}>Continue</button>`;
  }
  else if(s===3){
    area.innerHTML = `
      <div class="step-title">Your details</div>
      <div class="step-sub">Book now, pay later — no card required.</div>
      ${state.error?`<div class="notice" style="background:#fbe9e7;border-color:#f3c0b8;color:#a23b28;margin-bottom:12px">${state.error}</div>`:''}
      <div class="field"><label>Full name</label><input value="${esc(state.name)}" placeholder="Jane Doe" oninput="state.name=this.value"></div>
      <div class="field"><label>Email</label><input type="email" value="${esc(state.email)}" placeholder="jane@email.com" oninput="state.email=this.value"></div>
      <div class="field"><label>Phone (optional)</label><input value="${esc(state.phone)}" placeholder="(555) 000-0000" oninput="state.phone=this.value"></div>
      <div class="field"><label>Organization (optional)</label><input value="${esc(state.organization)}" placeholder="School, club, company or team" oninput="state.organization=this.value"></div>
      ${purposeField()}
      <div class="field"><label>Location</label>
        <select onchange="state.locationMode=this.value">
          ${['In person','Virtual','Either works'].map(o=>`<option ${state.locationMode===o?'selected':''}>${o}</option>`).join('')}
        </select></div>
      <div class="field"><label>Number of participants</label>
        <input type="number" min="1" value="${Number(state.participants)||1}" oninput="state.participants=this.value"></div>
      <div class="field"><label>Message${isEnquiry()?'':' (optional)'}</label><textarea rows="3" placeholder="${isEnquiry()?'Dates, audience, what you&rsquo;re hoping Leo covers…':'Anything I should know?'}" oninput="state.notes=this.value">${esc(state.notes)}</textarea></div>`;
    foot.innerHTML = `<button class="btn btn-ghost" onclick="prev()">Back</button>
      <button class="btn btn-primary" id="confirmBtn" onclick="submitBooking()">${isEnquiry()?'Send request':'Confirm booking'}</button>`;
  }
  else if(s===4){
    const r=state.result||{};
    area.innerHTML = `
      <div class="confirm">
        <div class="check">✓</div>
        <h3>${r.isEnquiry?'Request sent!':'You&rsquo;re booked!'}</h3>
        <p>${r.isEnquiry?'Thanks '+first(state.name)+' — we&rsquo;ll be in touch very soon.'
                        :'See you on '+r.prettyDate+' at '+r.time+' '+r.tz+'.'}</p>
        <div class="email-preview">
          <div class="eh">📩 A confirmation is on its way to ${esc(state.email)} &nbsp;·&nbsp; ref ${esc(r.ref||'')}</div>
          <div class="eb">
            <b>Hi ${esc(first(state.name)||'there')},</b><br>
            ${r.isEnquiry
              ? `Thanks for your interest in the <b>${esc(services()[state.service]?.name||'')}</b>. We&rsquo;ll be in touch shortly to get you started.`
              : `Your <b>${esc(services()[state.service]?.name||'')}</b> is confirmed for <b>${r.prettyDate}</b> at <b>${r.time} ${r.tz}</b>.`}
            ${r.isEnquiry?'':'<br><br>⏰ You&rsquo;ll get an automatic reminder before your session. Reply to reschedule anytime.'}
            <br><br>— JLead
          </div>
        </div>
      </div>`;
    foot.innerHTML = `<button class="btn btn-primary" style="flex:1;justify-content:center" onclick="closeBooking()">Done</button>`;
  }
}

/* ---------- "what are you booking Leo for?" ---------- */
function purposeField(){
  const groups = topics();
  return `
    <div class="field">
      <label>What are you booking Leo for?</label>
      <select onchange="pickPurpose(this.value)">
        <option value="" ${!state.purpose && !state.purposeOther?'selected':''}>Choose one…</option>
        ${groups.map(g=>`<optgroup label="${esc(g.group)}">${(g.items||[]).map(i=>
          `<option value="${esc(i)}" ${!state.purposeOther && state.purpose===i?'selected':''}>${esc(i)}</option>`
        ).join('')}</optgroup>`).join('')}
        <option value="__other" ${state.purposeOther?'selected':''}>Something else…</option>
      </select>
      ${state.purposeOther
        ? `<input style="margin-top:8px" placeholder="Tell us in a few words" value="${esc(state.purpose)}" oninput="state.purpose=this.value">`
        : ''}
    </div>`;
}
function pickPurpose(v){
  if(v==='__other'){ state.purposeOther=true; state.purpose=''; }
  else { state.purposeOther=false; state.purpose=v; }
  render();
}

/* ---------- calendar ---------- */
function calendarHTML(){
  const {y,m}=state.calMonth;
  const first=new Date(Date.UTC(y,m,1));
  const startDow=first.getUTCDay();
  const days=new Date(Date.UTC(y,m+1,0)).getUTCDate();
  const monthName=first.toLocaleString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
  const today=todayCT();
  let cells='';
  for(let i=0;i<startDow;i++) cells+=`<div class="day muted"></div>`;
  for(let d=1;d<=days;d++){
    const key=`${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const dow=new Date(Date.UTC(y,m,d)).getUTCDay();
    const closed = scheduleFor(dow).length===0 || blocked().includes(key);
    const past = key < today;
    if(closed||past){ cells+=`<div class="day dis">${d}</div>`; }
    else{
      const sel = state.date===key?'sel':'';
      const label = new Date(Date.UTC(y,m,d)).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});
      cells+=`<div class="day avail ${sel}" onclick="pickDate('${key}','${label}')">${d}</div>`;
    }
  }
  const dows=['Su','Mo','Tu','We','Th','Fr','Sa'].map(x=>`<div class="dow">${x}</div>`).join('');
  const minKey=todayCT().slice(0,7);
  const thisKey=`${y}-${String(m+1).padStart(2,'0')}`;
  const canPrev = thisKey>minKey;
  return `
    <div class="cal-head">
      <button onclick="shiftMonth(-1)" ${canPrev?'':'disabled style=opacity:.3'}>‹</button>
      <b>${monthName}</b>
      <button onclick="shiftMonth(1)">›</button>
    </div>
    <div class="cal">${dows}${cells}</div>`;
}
function shiftMonth(dir){
  let {y,m}=state.calMonth; m+=dir;
  if(m<0){m=11;y--;} if(m>11){m=0;y++;}
  const minKey=todayCT().slice(0,7);
  if(`${y}-${String(m+1).padStart(2,'0')}`<minKey) return;
  state.calMonth={y,m}; render();
}
async function pickDate(key,label){
  state.date=key; state.dateLabel=label; state.time=null;
  if(isEnquiry()){ render(); return; }
  state.loadingSlots=true; state.slots=[]; render();
  try{
    const r=await fetch('/api/availability?date='+encodeURIComponent(key));
    const data=await r.json();
    state.slots=data.slots||[];
  }catch(e){ state.slots=[]; }
  state.loadingSlots=false; render();
}
function slotArea(){
  if(!state.date) return '<p style="color:var(--muted);font-size:.9rem">Select a date to see available times.</p>';
  if(state.loadingSlots) return '<p style="color:var(--muted);font-size:.9rem">Checking availability…</p>';
  if(!state.slots.length) return '<p style="color:var(--muted);font-size:.9rem">No times available on this day.</p>';
  return `<div class="step-sub" style="margin-bottom:8px">Available times · ${state.dateLabel} <span style="opacity:.7">(${tz()})</span></div>
   <div class="slots">${state.slots.map(s=>{
     const t=s.time, taken=s.taken;
     return `<div class="slot ${taken?'taken':''} ${state.time===t?'sel':''}" ${taken?'':`onclick="pickTime('${t}')"`}>${t}</div>`;
   }).join('')}</div>`;
}
function pickTime(t){ state.time=t; render(); }

/* ---------- flow ---------- */
function pickService(k){ state.service=k; render(); }
function canNext2(){ return isEnquiry()? !!state.date : (state.date && state.time); }
function next(){ if(state.step<3){ state.step++; render(); } }
function prev(){ if(state.step>1){ state.error=null; state.step--; render(); } }

async function submitBooking(){
  state.error=null;
  if(!state.name || !state.email){ state.error='Please add your name and email.'; render(); return; }
  if(!state.purpose.trim()){ state.error='Please tell us what you are booking Leo for.'; render(); return; }
  const btn=document.getElementById('confirmBtn'); if(btn){ btn.textContent='Booking…'; btn.disabled=true; }
  try{
    const r=await fetch('/api/book',{ method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ service:state.service, date:state.date, time:state.time,
        name:state.name, email:state.email, phone:state.phone, notes:state.notes,
        organization:state.organization, purpose:state.purpose,
        locationMode:state.locationMode, participants:state.participants }) });
    const data=await r.json();
    if(!r.ok){ state.error=data.error||'Something went wrong.'; render();
      if(r.status===409){ /* slot taken: bounce back to time picker */ state.step=2; state.time=null; if(state.date) pickDate(state.date,state.dateLabel); }
      return; }
    state.result=data; state.step=4; render();
  }catch(e){ state.error='Network error — please try again.'; render(); }
}

/* ---------- helpers ---------- */
function first(n){ return (n||'').trim().split(' ')[0]; }
function esc(s){ return (s||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
