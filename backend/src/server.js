import express from 'express';
import cookieParser from 'cookie-parser';
import { randomUUID, randomBytes } from 'crypto';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { CONFIG, SERVICE_SECTIONS, SEED_COPY } from './config.js';
import { db, getSetting, setSetting, dataDir } from './db.js';
import { todayCT, weekdayOf, addDays, isValidDateStr, prettyDate } from './time.js';
import { sendConfirmation, sendReminder, sendOwnerAlert, sendSignupConfirmation, emailMode } from './email.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
// Photo uploads carry an image, so that one route gets a bigger body limit;
// everything else keeps the small default.
const UPLOAD_PATH = '/admin/api/upload';
const smallJson = express.json();
app.use((req, res, next) => (req.path === UPLOAD_PATH ? next() : smallJson(req, res, next)));
app.use(cookieParser());
app.use(express.static(join(__dirname, '..', 'public')));
// Team photos uploaded from the dashboard live on the persistent disk.
const uploadsDir = join(dataDir, 'uploads');
mkdirSync(uploadsDir, { recursive: true });
app.use('/uploads', express.static(uploadsDir, { maxAge: '7d' }));
app.get('/team', (_req, res) => res.sendFile(join(__dirname, '..', 'public', 'team.html')));

// ---------------- availability ----------------
function availability(date) {
  const schedule = getSetting('schedule');
  const blocked = getSetting('blockedDates') || [];
  if (!isValidDateStr(date)) return { open: false, slots: [], reason: 'invalid' };
  if (date < todayCT()) return { open: false, slots: [], reason: 'past' };
  if (blocked.includes(date)) return { open: false, slots: [], reason: 'blocked' };
  const base = schedule[weekdayOf(date)] || [];
  const taken = db.prepare(
    "SELECT time FROM bookings WHERE date=? AND status='booked' AND is_enquiry=0"
  ).all(date).map((r) => r.time);
  return { open: base.length > 0, slots: base.map((t) => ({ time: t, taken: taken.includes(t) })) };
}

function publicServices() {
  const s = getSetting('services');
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, {
    // Speaking engagements are quoted per event, so a 0 price shows as "Custom".
    name: v.name, price: Number(v.price) > 0 ? `$${v.price}` : 'Custom',
    unit: v.unit, type: v.type, desc: v.desc,
    // The homepage renders itself from this, so the presentation fields ship too.
    section: v.section || 'cards', icon: v.icon || '', tag: v.tag || '',
  }]));
}

// ---------------- public API ----------------
app.get('/api/config', (_req, res) => {
  res.json({
    services: publicServices(),
    schedule: getSetting('schedule'),
    blockedDates: getSetting('blockedDates') || [],
    topics: getSetting('topics') || [],
    copy: getSetting('copy'),
    programs: getSetting('programs') || [],
    team: getSetting('team') || { people: [] },
    tz: CONFIG.tzLabel,
    today: todayCT(),
  });
});

app.get('/api/availability', (req, res) => {
  res.json(availability(String(req.query.date || '')));
});

const insertBooking = db.prepare(`
  INSERT INTO bookings(ref, service_key, service_name, is_enquiry, date, time, name, email, phone, notes,
                       organization, purpose, location_mode, participants, child_name, grade_level,
                       status, created_at)
  VALUES(@ref,@service_key,@service_name,@is_enquiry,@date,@time,@name,@email,@phone,@notes,
         @organization,@purpose,@location_mode,@participants,@child_name,@grade_level,
         'booked',@created_at)
`);

const LOCATION_MODES = ['In person', 'Virtual', 'Either works'];
const newRef = () => 'JL-' + randomBytes(3).toString('hex').toUpperCase();
const clip = (v, n) => (v == null ? '' : String(v).trim().slice(0, n));
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Program sign-up: a parent signs a child up. No date or slot — the program
// runs on its own fixed schedule — so it is stored as an enquiry-type row.
app.post('/api/signup', async (req, res) => {
  try {
    const { program, parentName, email, phone, childName, grade } = req.body || {};
    const prog = (getSetting('programs') || []).find((p) => p.key === program);
    if (!prog) return res.status(400).json({ error: 'Unknown program.' });
    if (prog.open === false) return res.status(400).json({ error: 'Sign-ups for this program are closed right now.' });
    if (!clip(parentName, 1)) return res.status(400).json({ error: 'Please add the parent name.' });
    if (!EMAIL_RE.test(clip(email, 200))) return res.status(400).json({ error: 'A valid email is required.' });
    if (!clip(phone, 1)) return res.status(400).json({ error: 'Please add a phone number.' });
    if (!clip(childName, 1)) return res.status(400).json({ error: "Please add your child's name (a nickname is fine)." });
    if (!clip(grade, 1)) return res.status(400).json({ error: 'Please choose a grade level.' });

    const row = {
      ref: newRef(), service_key: prog.key, service_name: prog.name, is_enquiry: 1,
      date: null, time: null,
      name: clip(parentName, 120), email: clip(email, 200), phone: clip(phone, 40), notes: null,
      organization: null, purpose: `${prog.name} sign-up`, location_mode: null, participants: 1,
      child_name: clip(childName, 80), grade_level: clip(grade, 20),
      created_at: new Date().toISOString(),
    };
    insertBooking.run(row);

    let email_status = 'queued';
    try { email_status = (await sendSignupConfirmation(row, prog)).mode; }
    catch (e) { email_status = 'failed'; console.error('signup email error', e.message); }
    try { await sendOwnerAlert(row); }
    catch (e) { console.error('owner alert failed', e.message); }

    res.json({ ok: true, ref: row.ref, program: prog.name, email_status });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

app.post('/api/book', async (req, res) => {
  try {
    const { service, date, time, name, email, phone, notes,
            organization, purpose, locationMode, participants } = req.body || {};
    const services = getSetting('services');
    const svc = services[service];
    if (!svc) return res.status(400).json({ error: 'Unknown service.' });
    if (!name || !String(name).trim()) return res.status(400).json({ error: 'Name is required.' });
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'A valid email is required.' });
    if (!purpose || !String(purpose).trim()) return res.status(400).json({ error: 'Please tell us what you are booking Leo for.' });

    // Free text is allowed here (the form offers "Something else"), so just cap
    // the length rather than restricting it to the listed topics.
    const purposeClean = String(purpose).trim().slice(0, 160);
    const orgClean = organization ? String(organization).trim().slice(0, 120) : null;
    const locClean = LOCATION_MODES.includes(locationMode) ? locationMode : 'In person';
    const peopleNum = Math.min(Math.max(parseInt(participants, 10) || 1, 1), 10000);

    const isEnquiry = svc.type === 'enquiry' ? 1 : 0;
    let d = date || null, t = time || null;

    if (!isEnquiry) {
      if (!isValidDateStr(d)) return res.status(400).json({ error: 'Please choose a date.' });
      const avail = availability(d);
      const slot = avail.slots.find((s) => s.time === t);
      if (!avail.open || !slot) return res.status(400).json({ error: 'That time is not available.' });
      if (slot.taken) return res.status(409).json({ error: 'Sorry, that slot was just taken. Please pick another.' });
    } else {
      if (d && !isValidDateStr(d)) d = null;
      t = null;
    }

    const ref = newRef();
    const row = {
      ref, service_key: service, service_name: svc.name, is_enquiry: isEnquiry,
      date: d, time: t, name: String(name).trim(), email: String(email).trim(),
      phone: phone ? String(phone).trim() : null, notes: notes ? String(notes).trim() : null,
      organization: orgClean, purpose: purposeClean,
      location_mode: locClean, participants: peopleNum,
      child_name: null, grade_level: null,
      created_at: new Date().toISOString(),
    };

    try {
      insertBooking.run(row);
    } catch (e) {
      if (String(e.message).includes('uniq_active_slot'))
        return res.status(409).json({ error: 'Sorry, that slot was just taken. Please pick another.' });
      throw e;
    }

    let email_status = 'queued';
    try { const r = await sendConfirmation(row); email_status = r.mode; }
    catch (e) { email_status = 'failed'; console.error('email error', e.message); }

    // Alert the owner too — enquiries carry details that need a reply.
    try { await sendOwnerAlert(row); }
    catch (e) { console.error('owner alert failed', e.message); }

    res.json({ ok: true, ref, isEnquiry: !!isEnquiry, date: d, time: t,
      prettyDate: d ? prettyDate(d) : null, tz: CONFIG.tzLabel, email_status });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

// ---------------- admin auth ----------------
const sessions = new Set();
function requireAdmin(req, res, next) {
  const tok = req.cookies?.pl_admin;
  if (tok && sessions.has(tok)) return next();
  return res.status(401).json({ error: 'Not authorised.' });
}

app.post('/admin/login', (req, res) => {
  const { password } = req.body || {};
  if (password !== CONFIG.adminPassword) return res.status(401).json({ error: 'Wrong password.' });
  const tok = randomUUID();
  sessions.add(tok);
  res.cookie('pl_admin', tok, { httpOnly: true, sameSite: 'lax', maxAge: 12 * 3600 * 1000 });
  res.json({ ok: true });
});
app.post('/admin/logout', (req, res) => {
  const tok = req.cookies?.pl_admin; if (tok) sessions.delete(tok);
  res.clearCookie('pl_admin'); res.json({ ok: true });
});

// ---------------- admin API ----------------
app.get('/admin/api/state', requireAdmin, (_req, res) => {
  const bookings = db.prepare('SELECT * FROM bookings ORDER BY created_at DESC LIMIT 500').all();
  res.json({
    bookings,
    services: getSetting('services'),
    schedule: getSetting('schedule'),
    blockedDates: getSetting('blockedDates'),
    topics: getSetting('topics') || [],
    copy: getSetting('copy'),
    programs: getSetting('programs') || [],
    team: getSetting('team') || { people: [] },
    emailMode, today: todayCT(),
  });
});

app.post('/admin/api/booking/:id/cancel', requireAdmin, (req, res) => {
  db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(req.params.id);
  res.json({ ok: true });
});

// Permanently remove a cancelled/test booking so the list stays clean.
app.post('/admin/api/booking/:id/delete', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM bookings WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/admin/api/service', requireAdmin, (req, res) => {
  const { key, price, name, unit, desc, icon, tag, section } = req.body || {};
  const services = getSetting('services');
  if (!services[key]) return res.status(400).json({ error: 'Unknown service.' });
  const svc = services[key];
  if (price != null && price !== '') svc.price = Math.max(0, Number(price) || 0);
  if (name && String(name).trim()) svc.name = String(name).trim().slice(0, 60);
  if (unit && String(unit).trim()) svc.unit = String(unit).trim().slice(0, 40);
  // Blank is a legitimate value for these two, so they are not truthiness-checked.
  if (desc !== undefined) svc.desc = String(desc).trim().slice(0, 400);
  if (icon !== undefined) svc.icon = String(icon).trim().slice(0, 8);
  if (tag !== undefined) svc.tag = String(tag).trim().slice(0, 40);
  if (SERVICE_SECTIONS.includes(section)) svc.section = section;
  setSetting('services', services);
  res.json({ ok: true, services });
});

// Replace the whole catalogue at once — also lets the running order change,
// since the site lists services in the order they are stored.
app.post('/admin/api/services', requireAdmin, (req, res) => {
  const incoming = req.body || {};
  const keys = Object.keys(incoming);
  if (!keys.length) return res.status(400).json({ error: 'No services supplied.' });
  const clean = {};
  for (const k of keys) {
    const v = incoming[k] || {};
    if (!v.name || !v.unit || !['timed', 'enquiry'].includes(v.type))
      return res.status(400).json({ error: `Bad service: ${k}` });
    clean[k] = {
      name: String(v.name), price: Number(v.price), unit: String(v.unit),
      type: v.type, desc: String(v.desc || ''),
      section: SERVICE_SECTIONS.includes(v.section) ? v.section : 'cards',
      icon: String(v.icon || ''), tag: String(v.tag || ''),
    };
  }
  setSetting('services', clean);
  res.json({ ok: true, services: clean });
});

// The "What are you booking Leo for?" answers, also shown as topic lists on the
// site. Sent as [{ group, items:[…] }] so the headings stay editable too.
app.post('/admin/api/topics', requireAdmin, (req, res) => {
  const list = req.body?.topics;
  if (!Array.isArray(list)) return res.status(400).json({ error: 'Bad request.' });
  const clean = list
    .map((g) => ({
      group: String(g?.group || '').trim(),
      items: (Array.isArray(g?.items) ? g.items : []).map((i) => String(i).trim()).filter(Boolean),
    }))
    .filter((g) => g.group && g.items.length);
  if (!clean.length) return res.status(400).json({ error: 'Add at least one topic.' });
  setSetting('topics', clean);
  res.json({ ok: true, topics: clean });
});

app.post('/admin/api/schedule', requireAdmin, (req, res) => {
  const { weekday, times } = req.body || {};
  const schedule = getSetting('schedule');
  if (weekday == null || !Array.isArray(times)) return res.status(400).json({ error: 'Bad request.' });
  schedule[weekday] = times;
  setSetting('schedule', schedule);
  res.json({ ok: true, schedule });
});

app.post('/admin/api/block', requireAdmin, (req, res) => {
  const { date, blocked } = req.body || {};
  if (!isValidDateStr(date)) return res.status(400).json({ error: 'Bad date.' });
  let list = getSetting('blockedDates') || [];
  if (blocked) { if (!list.includes(date)) list.push(date); }
  else list = list.filter((d) => d !== date);
  setSetting('blockedDates', list);
  res.json({ ok: true, blockedDates: list });
});

// Homepage wording. Only the keys the page actually paints are accepted, so a
// typo in the dashboard cannot quietly add a setting nothing ever reads.
app.post('/admin/api/copy', requireAdmin, (req, res) => {
  const copy = { ...SEED_COPY, ...getSetting('copy') };
  for (const [k, v] of Object.entries(req.body || {})) {
    if (k in SEED_COPY && typeof v === 'string' && v.trim()) copy[k] = v.trim().slice(0, 600);
  }
  setSetting('copy', copy);
  res.json({ ok: true, copy });
});

// Programs (e.g. Seed to Lead). The key is what sign-ups are filed under, so an
// existing program keeps its key; a new one gets a key made from its name.
app.post('/admin/api/programs', requireAdmin, (req, res) => {
  const list = req.body?.programs;
  if (!Array.isArray(list)) return res.status(400).json({ error: 'Bad request.' });
  const used = new Set();
  const clean = [];
  for (const p of list) {
    const name = clip(p?.name, 60);
    if (!name) continue;
    let key = clip(p?.key, 40).replace(/[^a-z0-9]/gi, '').toLowerCase()
      || name.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'program';
    while (used.has(key)) key += '2';
    used.add(key);
    clean.push({
      key, name,
      kind: clip(p.kind, 60), tagline: clip(p.tagline, 80), ages: clip(p.ages, 40), price: clip(p.price, 40),
      schedule: clip(p.schedule, 100), location: clip(p.location, 100), address: clip(p.address, 160),
      intro: clip(p.intro, 600), note: clip(p.note, 80),
      parts: (Array.isArray(p.parts) ? p.parts : []).map((x) => clip(x, 160)).filter(Boolean).slice(0, 12),
      grades: (Array.isArray(p.grades) ? p.grades : []).map((x) => clip(x, 30)).filter(Boolean).slice(0, 16),
      open: p.open !== false,
    });
  }
  setSetting('programs', clean);
  res.json({ ok: true, programs: clean });
});

// The Team page. A photo must be one uploaded here (or blank for initials).
app.post('/admin/api/team', requireAdmin, (req, res) => {
  const t = req.body || {};
  if (!Array.isArray(t.people)) return res.status(400).json({ error: 'Bad request.' });
  const okPhoto = (u) => (/^\/uploads\/[a-f0-9]{16}\.(png|jpe?g|webp)$/.test(u || '') ? u : '');
  const team = {
    heading: clip(t.heading, 60) || 'Leadership',
    subheading: clip(t.subheading, 120),
    people: t.people.map((p) => ({
      name: clip(p?.name, 60), title: clip(p?.title, 60),
      bio: clip(p?.bio, 2000), photo: okPhoto(p?.photo),
    })).filter((p) => p.name).slice(0, 24),
  };
  setSetting('team', team);
  res.json({ ok: true, team });
});

// Photo upload from the dashboard: a data URL in, a /uploads/ URL out. The
// bytes are checked, not just the label, and only real images are kept.
const IMAGE_MAGIC = [
  ['png', (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ['jpg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['webp', (b) => b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP'],
];
app.post(UPLOAD_PATH, requireAdmin, express.json({ limit: '8mb' }), (req, res) => {
  const m = /^data:image\/(png|jpeg|jpg|webp);base64,([a-z0-9+/=]+)$/i.exec(req.body?.dataUrl || '');
  if (!m) return res.status(400).json({ error: 'Please choose a PNG, JPG or WebP image.' });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 6 * 1024 * 1024) return res.status(400).json({ error: 'That image is too big (max 6 MB).' });
  const kind = IMAGE_MAGIC.find(([, test]) => test(buf));
  if (!kind) return res.status(400).json({ error: 'That file is not a valid image.' });
  const file = `${randomBytes(8).toString('hex')}.${kind[0]}`;
  writeFileSync(join(uploadsDir, file), buf);
  res.json({ ok: true, url: `/uploads/${file}` });
});

// List generated emails (outbox mode) so the client can preview them.
app.get('/admin/api/outbox', requireAdmin, (_req, res) => {
  try {
    const dir = join(dataDir, 'outbox');
    const files = readdirSync(dir).filter((f) => f.endsWith('.html')).sort().reverse().slice(0, 50);
    res.json({ emailMode, files });
  } catch { res.json({ emailMode, files: [] }); }
});
app.get('/admin/api/outbox/:file', requireAdmin, (req, res) => {
  const safe = req.params.file.replace(/[^a-z0-9._-]/gi, '');
  try { res.type('html').send(readFileSync(join(dataDir, 'outbox', safe), 'utf8')); }
  catch { res.status(404).send('Not found'); }
});

// ---------------- reminder loop ----------------
async function runReminders() {
  try {
    const target = addDays(todayCT(), 1); // one-day-ahead reminders
    const due = db.prepare(
      "SELECT * FROM bookings WHERE status='booked' AND is_enquiry=0 AND reminder_sent=0 AND date=?"
    ).all(target);
    for (const b of due) {
      try { await sendReminder(b); db.prepare('UPDATE bookings SET reminder_sent=1 WHERE id=?').run(b.id); }
      catch (e) { console.error('reminder failed', b.ref, e.message); }
    }
    if (due.length) console.log(`Sent ${due.length} reminder(s) for ${target}`);
  } catch (e) { console.error('reminder loop', e.message); }
}
setInterval(runReminders, 15 * 60 * 1000);
setTimeout(runReminders, 4000);

// Friendly URLs for the owner dashboard.
app.get(['/admin', '/dashboard'], (_req, res) => res.redirect('/admin.html'));

app.get('/healthz', (_req, res) =>
  res.json({ ok: true, emailMode, dataDir, persistent: Boolean(process.env.DATA_DIR) }));

app.listen(CONFIG.port, () => {
  console.log(`JLead booking engine on :${CONFIG.port} (email: ${emailMode})`);
});
