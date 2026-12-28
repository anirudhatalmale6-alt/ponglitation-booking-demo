// Central configuration. Secrets come from environment variables in production.

// "Old Name <me@gmail.com>" -> "JLead <me@gmail.com>". MAIL_FROM_NAME overrides.
function senderFrom() {
  const raw = process.env.MAIL_FROM || process.env.SMTP_USER || 'hello@ponglitation.com';
  const addr = (/<([^>]+)>/.exec(raw) || [, raw])[1].trim();
  return `${process.env.MAIL_FROM_NAME || 'JLead'} <${addr}>`;
}
export const CONFIG = {
  port: process.env.PORT || 3000,
  businessName: 'JLead',
  // What the name stands for — used in emails and the page footer.
  brandLine: "Ja'Micah & Leo · Elevate · Assist · Develop",
  timezone: 'America/Chicago',          // Central Time (client is in Nashville, TN)
  tzLabel: 'CT',
  adminPassword: process.env.ADMIN_PASSWORD || 'ponglitation2026',
  // Email: if SMTP_* are set, real mail is sent. Otherwise mail is written to
  // data/outbox/ as .html so everything is testable without credentials.
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    // The sender NAME always follows the brand, so a rebrand never needs the
    // MAIL_FROM setting in Render touched: only the address is taken from it.
    from: senderFrom(),
  },
  // Where booking/enquiry alerts go. Defaults to the sending mailbox, so it
  // works out of the box once SMTP is configured.
  ownerEmail: process.env.OWNER_EMAIL || process.env.SMTP_USER || '',
  // How many hours before a session the reminder should go out.
  reminderLeadHours: 24,
};

// Default catalogue — seeded into the DB on first run, then editable from the
// admin dashboard (no code needed).
// A price of 0 means "quoted per event" rather than free — see publicServices().
// `section` decides where a service appears on the homepage: 'speaking' renders
// it as a wide panel with its topic list, 'cards' as a pricing card, 'hidden'
// keeps it bookable by link only. `icon` and `tag` are the card decoration.
export const SEED_SERVICES = {
  motivation: { name: 'Motivational Session', price: 45, unit: '60 min', type: 'timed',
                desc: 'A focused one-on-one to rebuild momentum, mindset and drive — and power through whatever is trying to hold you down.',
                section: 'cards', icon: '🎤', tag: 'Most popular' },
  speaking:   { name: 'Speaking & Motivation', price: 0, unit: 'talks & keynotes', type: 'enquiry',
                desc: 'Keynotes and talks shaped around the moment your audience is actually in.',
                section: 'speaking', icon: '🎤', tag: '' },
  schools:    { name: 'Schools & Organizations', price: 0, unit: 'workshops & clinics', type: 'enquiry',
                desc: 'Hands-on sessions for students, youth programs and community groups.',
                section: 'speaking', icon: '🏫', tag: '' },
  lesson:     { name: 'Book Leo', price: 70, unit: '60 min', type: 'timed',
                desc: 'An hour at the table with Leo — technique, footwork and match play, plus the grit to power through it. All levels welcome.',
                section: 'cards', icon: '🏓', tag: 'One-on-one at the table' },
  group:      { name: 'Motivational Group', price: 40, unit: 'per hour', type: 'enquiry',
                desc: 'Rise alongside others in a group that keeps showing up — because no one should have to grow alone.',
                section: 'cards', icon: '🌱', tag: 'Grow together' },
  bookclub:   { name: 'Book Club', price: 30, unit: 'per month', type: 'enquiry',
                desc: 'Read, reflect and rise together. A monthly membership with a book, a conversation and a push forward.',
                section: 'cards', icon: '📚', tag: 'Monthly membership' },
};

// Where a service can be shown. Used to validate dashboard edits.
export const SERVICE_SECTIONS = ['cards', 'speaking', 'hidden'];

// Homepage wording, seeded once then editable from the dashboard. Every key here
// is painted onto the live page, so adding a key means adding it to the page too.
export const SEED_COPY = {
  heroTitle: 'From seed',
  heroAccent: 'to leader.',
  heroLead: 'JLead is a community-driven business built to elevate, assist and develop the people around us — tutoring, mentoring, motivational speaking and youth programs that actually show up for our community.',
  speakingEyebrow: 'Bring Leo to your people',
  speakingTitle: 'Speaking, workshops & clinics',
  speakingLead: 'Leo speaks to teams, schools, clubs and communities — the mindset that turns pressure into fuel, told through Leo’s own journey.',
  speakingNote: 'Every talk, workshop and clinic is quoted per event — send the details and Leo comes back to you personally.',
  servicesEyebrow: 'What we offer',
  servicesTitle: 'Pick your Inspiration!',
  servicesLead: 'One-on-one and small-group options. Every booking sends an instant confirmation and an automatic reminder before your session — no follow-up needed.',
};

// Answers offered for "What are you booking Leo for?" on the booking form, and
// shown as topic lists on the site. Editable from the dashboard.
export const SEED_TOPICS = [
  { group: 'Speaking & Motivation',
    items: ['Discipline & consistency', 'Athlete mindset', 'Overcoming setbacks',
            'Building confidence', 'Youth entrepreneurship', 'The PongLiTation journey'] },
  { group: 'Schools & Organizations',
    items: ['Table tennis demonstrations', 'Youth workshops', 'Motivational sessions',
            'Table tennis clinics', 'Community events'] },
  { group: 'One-on-one & groups',
    items: ['Motivational session', 'Table tennis coaching with Leo',
            'Motivational group', 'Book club'] },
];

// Weekly availability (Central Time). Keyed by JS weekday: 0=Sun … 6=Sat.
// Mon & Wed 4–7pm · Tue/Thu/Fri 2–5pm · Sat & Sun 8am–12pm.
export const SEED_SCHEDULE = {
  0: ['8:00 AM', '9:00 AM', '10:00 AM', '11:00 AM'],
  1: ['4:00 PM', '5:00 PM', '6:00 PM'],
  2: ['2:00 PM', '3:00 PM', '4:00 PM'],
  3: ['4:00 PM', '5:00 PM', '6:00 PM'],
  4: ['2:00 PM', '3:00 PM', '4:00 PM'],
  5: ['2:00 PM', '3:00 PM', '4:00 PM'],
  6: ['8:00 AM', '9:00 AM', '10:00 AM', '11:00 AM'],
};

// Programs get their own section and their own sign-up form (parents sign a
// child up — no date or time slot). Editable from the dashboard.
export const SEED_PROGRAMS = [
  {
    key: 'seedtolead',
    name: 'Seed to Lead',
    kind: 'Tutoring Program',
    tagline: 'From Knowledge to Initiation',
    ages: 'Ages 12–16',
    price: 'Free',
    schedule: 'Saturdays, 10:00 AM – 12:00 PM',
    location: 'Madison Branch Library',
    address: '610 Gallatin Pike South, Madison, TN 37115',
    intro: 'Our first program. Every Saturday, young people get help with schoolwork, grow their character, explore new skills and set a goal for the week ahead — with snacks included.',
    parts: [
      'Tutoring — help with schoolwork',
      'Character Development',
      'Skill Exploration',
      "Weekly Goal — setting and talking through the week's goal together",
    ],
    note: 'Snacks included',
    // Choices for "Grade level" on the sign-up form.
    grades: ['3rd grade', '4th grade', '5th grade', '6th grade', '7th grade', '8th grade'],
    open: true,
  },
];

// "The Team" page. photo is a URL (uploaded from the dashboard) or blank, in
// which case the card shows the person's initials.
export const SEED_TEAM = {
  heading: 'Leadership',
  subheading: "Creators: Leonardo & Ja'Micah",
  people: [
    {
      name: 'Leonardo',
      title: 'Leader',
      photo: '',
      bio: 'In my life experiences I began to understand how important it is to have a mentor in your life. Throughout my childhood, I have experienced setbacks in life, and that has challenged the way I view my life. After picking up table tennis, I began to understand how certain activities or lived experiences can shape a human being, and I cannot wait to develop other leaders. Regardless of ethnicity, socioeconomic background or sexual orientation, I believe in equality, academic growth and skill growth.',
    },
    {
      name: "Ja'Micah",
      title: 'Leader',
      photo: '',
      bio: "I grew up watching too many people around me get left behind in school or feel like no one was there to teach them how to navigate life. I realized that some of the most needy people in our community — kids with homework, young adults figuring out what's next, seniors who just needed some help — were often overlooked.\n\nI didn't want to only talk about making a difference. I wanted to build something that actually showed up for people. For me, success isn't about the profit; it's about elevating the people around us and seeing the entire community grow.",
    },
  ],
};
