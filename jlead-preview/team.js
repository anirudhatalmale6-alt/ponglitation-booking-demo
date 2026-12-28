/* ===== JLead · The Team page — painted from the dashboard ===== */
document.getElementById('yr').textContent = new Date().getFullYear();
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const initials = (n) => (n || '').replace(/[^A-Za-z ]/g, ' ').trim().split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase() || '•';

fetch('/api/config').then((r) => r.json()).then((cfg) => {
  const t = cfg.team || {};
  if (t.heading) document.getElementById('teamHeading').textContent = t.heading;
  // "Creators: Leonardo & Ja'Micah" — the ampersand is drawn in gold.
  const sub = document.getElementById('teamSub');
  sub.innerHTML = t.subheading ? esc(t.subheading).replace(/&amp;/g, '<span>&amp;</span>') : '';
  document.getElementById('teamGrid').innerHTML = (t.people || []).map((p) => `
    <article class="person">
      <div class="ph">
        ${p.photo ? `<img class="avatar" src="${esc(p.photo)}" alt="${esc(p.name)}">`
                  : `<div class="avatar" aria-hidden="true">${esc(initials(p.name))}</div>`}
        <div><h3>${esc(p.name)}</h3><div class="role">${esc(p.title)}</div></div>
      </div>
      ${p.bio ? `<div class="why">Why I do this work</div><p class="bio">${esc(p.bio)}</p>`
              : `<p class="bio" style="font-style:italic">Bio coming soon.</p>`}
    </article>`).join('');
}).catch((e) => console.error('team load failed', e));
