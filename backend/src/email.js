import nodemailer from 'nodemailer';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { mkdirSync, writeFileSync } from 'fs';
import { CONFIG } from './config.js';
import { prettyDate } from './time.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.DATA_DIR || join(__dirname, '..', 'data');
const outbox = join(dataDir, 'outbox');
mkdirSync(outbox, { recursive: true });

// Real SMTP if configured; otherwise a "file" transport that writes each email
// to data/outbox/ so the whole flow is testable without credentials.
const usingSmtp = Boolean(CONFIG.smtp.host && CONFIG.smtp.user);
const transport = usingSmtp
  ? nodemailer.createTransport({
      host: CONFIG.smtp.host,
      port: CONFIG.smtp.port,
      secure: CONFIG.smtp.port === 465,
      auth: { user: CONFIG.smtp.user, pass: CONFIG.smtp.pass },
    })
  : null;

export const emailMode = usingSmtp ? 'smtp' : 'outbox';

let counter = 0;
async function deliver(to, subject, html) {
  if (transport) {
    await transport.sendMail({ from: CONFIG.smtp.from, to, subject, html });
    return { mode: 'smtp' };
  }
  // Fallback: write to disk. Deterministic-ish name for tests.
  counter += 1;
  const safe = to.replace(/[^a-z0-9]/gi, '_');
  const file = join(outbox, `${Date.now()}_${counter}_${safe}.html`);
  writeFileSync(file, `<!-- To: ${to} | Subject: ${subject} -->\n${html}`);
  return { mode: 'outbox', file };
}

// Brand colours from the JLead logo: deep green wordmark, gold dots.
const GREEN = '#1b4030', GOLD = '#c9973e', CREAM = '#f7f4ec';
const shell = (body) => `
<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#1f2a24">
  <div style="padding:22px 26px;border-bottom:3px solid ${GREEN}">
    <span style="font-family:Sora,Arial,sans-serif;font-weight:800;font-size:22px;color:${GREEN}">J&amp;L<span style="color:${GOLD}">.</span>e<span style="color:${GOLD}">.</span>a<span style="color:${GOLD}">.</span>d</span>
  </div>
  <div style="padding:26px">${body}</div>
  <div style="padding:18px 26px;border-top:1px solid #e6e1d4;color:#6b7369;font-size:12px">
    ${esc(CONFIG.brandLine)} &nbsp;·&nbsp; From seed to leader.
  </div>
</div>`;

const firstName = (n) => (n || '').trim().split(' ')[0] || 'there';
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// The answers from the booking form, skipping anything left blank.
function detailRows(b) {
  const rows = [
    ['Booking ref', b.ref],
    ['What', b.service_name],
    ['Booking Leo for', b.child_name ? null : b.purpose],
    ['Child', b.child_name],
    ['Grade level', b.grade_level],
    ['Organization', b.organization],
    b.date ? ['When', `${prettyDate(b.date)}${b.time ? ` at ${b.time} ${CONFIG.tzLabel}` : ''}`] : null,
    ['Location', b.child_name ? null : b.location_mode],
    b.participants > 1 ? ['Participants', b.participants] : null,
  ].filter((r) => r && r[1]);
  return rows.map(([k, v]) => `<div><b>${k}:</b> ${esc(v)}</div>`).join('');
}

export function confirmationEmail(b) {
  const when = b.is_enquiry
    ? (b.date ? `starting around <b>${prettyDate(b.date)}</b>` : 'soon')
    : `for <b>${prettyDate(b.date)}</b> at <b>${b.time} ${CONFIG.tzLabel}</b>`;
  const body = `
    <p style="font-family:Sora,Arial,sans-serif;font-weight:700;font-size:18px;margin:0 0 12px">
      Hi ${firstName(b.name)},</p>
    <p style="font-size:15px;line-height:1.6">
      ${b.is_enquiry
        ? `Thanks for your interest in the <b>${b.service_name}</b>. We received your request ${when} and will be in touch very soon to get you started.`
        : `Your <b>${b.service_name}</b> is confirmed ${when}.`}
    </p>
    <div style="background:${CREAM};border-radius:12px;padding:16px 18px;margin:18px 0;font-size:14px">
      ${detailRows(b)}
    </div>
    ${b.is_enquiry ? '' :
      `<p style="font-size:14px;color:#7a776d">⏰ You'll get an automatic reminder before your session. Just reply to this email if you need to reschedule.</p>`}
    <p style="font-size:15px;margin-top:18px">Keep growing,<br>— JLead</p>`;
  return {
    subject: b.is_enquiry ? 'We received your request — JLead'
                          : `Your JLead booking is confirmed (${b.ref})`,
    html: shell(body),
  };
}

export function reminderEmail(b) {
  const body = `
    <p style="font-family:Sora,Arial,sans-serif;font-weight:700;font-size:18px;margin:0 0 12px">
      Hi ${firstName(b.name)}, this is your reminder.</p>
    <p style="font-size:15px;line-height:1.6">
      Your <b>${b.service_name}</b> is coming up on <b>${prettyDate(b.date)}</b> at
      <b>${b.time} ${CONFIG.tzLabel}</b>. Show up as you are — that's enough.
    </p>
    <div style="background:${CREAM};border-radius:12px;padding:16px 18px;margin:18px 0;font-size:14px">
      <div><b>Booking ref:</b> ${b.ref}</div>
    </div>
    <p style="font-size:14px;color:#7a776d">Need to move it? Just reply to this email.</p>
    <p style="font-size:15px;margin-top:18px">See you soon,<br>— JLead</p>`;
  return { subject: `Reminder: your ${b.service_name} is coming up`, html: shell(body) };
}

// Sent to Leo so an enquiry never sits unseen in the dashboard.
export function ownerAlertEmail(b) {
  const kind = b.child_name ? 'New sign-up' : b.is_enquiry ? 'New enquiry' : 'New booking';
  const body = `
    <p style="font-family:Sora,Arial,sans-serif;font-weight:700;font-size:18px;margin:0 0 12px">
      ${kind}: ${esc(b.service_name)}</p>
    <div style="background:${CREAM};border-radius:12px;padding:16px 18px;margin:4px 0 18px;font-size:14px">
      ${detailRows(b)}
    </div>
    <div style="font-size:14px;line-height:1.7">
      <div><b>${b.child_name ? 'Parent' : 'Name'}:</b> ${esc(b.name)}</div>
      <div><b>Email:</b> <a href="mailto:${esc(b.email)}">${esc(b.email)}</a></div>
      ${b.phone ? `<div><b>Phone:</b> ${esc(b.phone)}</div>` : ''}
      ${b.notes ? `<div style="margin-top:8px"><b>Message:</b><br>${esc(b.notes)}</div>` : ''}
    </div>
    <p style="font-size:13px;color:#7a776d;margin-top:18px">
      Manage it at <a href="https://ponglitation.com/admin">ponglitation.com/admin</a>. Reply to this
      email to reach ${esc(b.name)} — their address is above.</p>`;
  return {
    subject: `${kind} — ${b.service_name} (${b.ref})`,
    html: shell(body),
  };
}

// A parent signing a child up for a program (e.g. Seed to Lead).
export function signupEmail(b, prog) {
  const where = prog ? `${esc(prog.location)}${prog.address ? `, ${esc(prog.address)}` : ''}` : '';
  const body = `
    <p style="font-family:Sora,Arial,sans-serif;font-weight:700;font-size:18px;margin:0 0 12px">
      Hi ${esc(firstName(b.name))},</p>
    <p style="font-size:15px;line-height:1.6">
      Thank you for signing <b>${esc(b.child_name)}</b> up for <b>${esc(b.service_name)}</b>! We're excited to have them.
    </p>
    <div style="background:${CREAM};border-radius:12px;padding:16px 18px;margin:18px 0;font-size:14px;line-height:1.7">
      <div><b>Sign-up ref:</b> ${esc(b.ref)}</div>
      <div><b>Child:</b> ${esc(b.child_name)}${b.grade_level ? ` (${esc(b.grade_level)})` : ''}</div>
      ${prog && prog.schedule ? `<div><b>When:</b> ${esc(prog.schedule)}</div>` : ''}
      ${where ? `<div><b>Where:</b> ${where}</div>` : ''}
      ${prog && prog.price ? `<div><b>Cost:</b> ${esc(prog.price)}${prog.note ? ` · ${esc(prog.note)}` : ''}</div>` : ''}
    </div>
    <p style="font-size:14px;color:#6b7369">We'll be in touch with anything you need to know before the first session. Questions? Just reply to this email.</p>
    <p style="font-size:15px;margin-top:18px">From seed to leader,<br>— JLead</p>`;
  return { subject: `You're signed up for ${b.service_name} — JLead`, html: shell(body) };
}

export async function sendSignupConfirmation(b, prog) {
  const { subject, html } = signupEmail(b, prog);
  return deliver(b.email, subject, html);
}

export async function sendOwnerAlert(b) {
  if (!CONFIG.ownerEmail) return { mode: 'skipped' };
  const { subject, html } = ownerAlertEmail(b);
  return deliver(CONFIG.ownerEmail, subject, html);
}

export async function sendConfirmation(b) {
  const { subject, html } = confirmationEmail(b);
  return deliver(b.email, subject, html);
}
export async function sendReminder(b) {
  const { subject, html } = reminderEmail(b);
  return deliver(b.email, subject, html);
}
