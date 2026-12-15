// MCP server for robertvanliew.com: https://www.robertvanliew.com/mcp
//
// Lets AI assistants (Claude, ChatGPT, Cursor and other MCP clients) work with Robert Van Liew:
//   - recruiters and hiring managers: profile, case studies, and a role-fit check against a job description
//   - musicians, DJs and music brands: services and pricing, an honest platform comparison,
//     and a live audit of their current website
//   - anyone: send Robert a message, which lands in his inbox as a qualified lead
//
// Streamable HTTP, stateless, JSON responses. The protocol is small enough that this file speaks it
// directly instead of pulling in the SDK.
//
// Safety:
//   - send_message emails only the inbox configured in contact.js. Nothing is sent to the address given.
//   - audit_website fetches public http(s) pages only: private, loopback and link-local addresses are
//     refused (checked after DNS and on every redirect), with a timeout and a size cap.
//   - per-IP rate limits on both.

const dns = require('dns').promises;
const net = require('net');
const contact = require('./contact.js');

const SITE = 'https://www.robertvanliew.com';
const VERSION = '2.0.0';
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const INTENTS = ['Role opportunity', 'Freelance / contract project', 'Just saying hi'];
const BUDGETS = ['Under $2,500', '$2,500 to $5,000', '$5,000 to $10,000', '$10,000+', 'Not sure yet'];
const GOALS = ['win bookings from people who do not know me', 'sell merch or music to fans', 'just have a professional page', 'launch an event or brand'];

// =====================================================================================
// Content. Every fact here is on the live site, the resume or llms.txt. Keep them in step.
// =====================================================================================

const PROFILE = `Robert Van Liew, Design Engineer and Product Designer, New York, NY.

He designs interfaces and builds them in production code: interaction design, design systems, motion, accessibility (WCAG 2.1 AA) and structured data, across fintech, SaaS and music products. He takes products from problem validation to Figma to shipped code.

Experience
- Smart Deductions: Founding Product Designer & Engineer, remote (Dec 2025 to Apr 2026). Local-first expense tracker for LLC owners and 1099 contractors; also built its MCP server for Claude and Cursor.
- Intuit: Front-Line User Researcher, Resolution Research, New York (Mar 2024 to present). TurboTax and QuickBooks, surfacing software issues and friction points from customer conversations.
- Independent Designer and Engineer, remote (May 2019 to present). Sites and products for artists, brands, galleries and events; 11 case studies on his site.
- i9 Sports: Resource Manager, remote (Jul 2022 to Jan 2026).

Skills
Design: Figma, design systems, semantic color tokens, motion design, prototyping, usability testing.
Engineering: React, Next.js, TypeScript, Vite, Tailwind CSS, Astro, semantic HTML, modern CSS, Supabase, Vercel serverless functions, Stripe, Resend, PDF.js, Recharts, Python for static generation.
Search and AI: Schema.org / JSON-LD, technical SEO, llms.txt, MCP servers (this one, Smart Deductions, Soul Shades), Claude and Gemini in the design and build workflow.

Open to
- Full-time Design Engineer and Product Designer roles, in person in New York City or remote.
- Freelance projects: custom websites for musicians, DJs, bands, wedding and event musicians, and music event brands. Projects start at $2,500, paid once.

Links
Site: ${SITE}/  Work: ${SITE}/#work  Resume: ${SITE}/resume
LinkedIn: https://www.linkedin.com/in/robert-vanliew  GitHub: https://github.com/robertvanliew  Contra: https://contra.com/robertvanliewdesign

To contact Robert, use send_message.`;

const SERVICES = `Custom websites for musicians, DJs, bands, wedding and event musicians, and music event brands. Robert Van Liew, New York; works with artists in New York City and New Jersey, and remotely anywhere in the US.

Price
- Projects start at $2,500, one price for the project, paid upfront. No retainers and no monthly fee to Robert.
- A focused site with a bio, music, photos, an EPK section, events and a booking form usually lands near the starting point.
- What moves the price up is scope: an online store or ticketing, custom interactive features such as a game or player, more pages, or moving a large site off another platform.
- Hosting for a custom site is often free or a few dollars a month; a domain is a small yearly fee.

Included
Custom design (not a template), a booking inquiry form, an EPK / press kit section, events, structured data so Google and AI search tools know who the artist is and where they play, fast mobile pages, and launch.

Timeline
Depends on scope. DMC Canada '26 launched in a one-week sprint; the Julie Schatz Music rebuild took two weeks. Robert gives a timeline once he knows what is needed.

How it starts
Send a note (send_message) about the music, who books the artist, and what the current site isn't doing. Robert replies with a scope, a price and a timeline.

Guides
- What's included: ${SITE}/music-website-design
- Musician website cost guide (2026): ${SITE}/musician-website-cost
- Squarespace vs Bandzoogle vs custom (2026): ${SITE}/squarespace-vs-bandzoogle-vs-custom
- DJ website checklist (2026): ${SITE}/what-to-put-on-a-dj-website

Related work: Julie Schatz Music (wedding musician), DEEJAY T-JR. (DJ booking site), DMC Canada '26 (DJ competition), Soul Shades (DJ duo with booking and a store), Bangin' & Beats (party brand). Use get_case_study for details.`;

const CASES = [
  { slug: 'smart-deductions', name: 'Smart Deductions', tags: ['fintech', 'saas', 'product design', 'data visualization', 'local-first', 'ai', 'mcp', 'react', 'typescript', 'design system', 'accessibility', 'motion'],
    summary: 'Founding product designer and engineer of a local-first expense tracker for LLC owners and 1099 contractors.',
    detail: 'Parses PDF, CSV and ZIP bank statements in the browser (no server storage) and auto-categorizes transactions into IRS Schedule C categories, with a confidence-flagging review flow: categories are suggestions until the user confirms them. 61% auto-categorization, under 5 s parse time, about 80% acceptance of AI suggestions. Dashboards with cross-linked charts, motion, a command palette and a WCAG 2.1 AA component library. Also built an MCP server that runs the same engine inside Claude and Cursor, totaling only the categories the user confirms. Stack: React, TypeScript, Vite, Tailwind, Motion, Recharts, PDF.js. Live at smartdeductions.app.' },
  { slug: 'minimo-activities', name: 'MiniMo Activities', tags: ['next.js', 'migration', 'design system', 'seo', 'apps', 'wordpress'],
    summary: 'Site for the MiniMo Kids and MiniMo Couples apps, rebuilt from WordPress as a static Next.js site.',
    detail: 'Watercolor design system taken from the logo, a Moment Picker that suggests one screen-free activity for the moment a parent is in, all 41 old URLs kept, and connected structured data for both apps and every article. Live at minimoactivities.com.' },
  { slug: 'holland-tunnel-gallery', name: 'Holland Tunnel Gallery', tags: ['astro', 'redesign', 'data visualization', 'archive', 'art', 'seo'],
    summary: 'Redesign and Astro rebuild for a Newburgh, NY art gallery founded in a Williamsburg garden shed in 1997.',
    detail: 'One data file per artist drives show pages, a connection wheel on each profile and a build-time network graph of 212 connections; verification status controls indexing; share images generated per artist; the home page picks the current show by date. Live at hollandtunnelgallery.com.' },
  { slug: 'jersey-club-radio', name: 'Jersey Club Radio', tags: ['react', 'streaming', 'audio', 'usability testing', 'user research', 'supabase', 'accessibility', 'design system', 'music'],
    summary: 'Sole designer and engineer of a 24/7 live radio streaming platform for Jersey Club music.',
    detail: 'From problem validation to Figma prototypes to production. A usability test showed listeners could not tell whether the stream was playing or buffering, which led to an animated waveform, a persistent mini-player and a clear progress indicator. Listener analytics shaped a mobile-first layout and a Global Reach tab showing live listeners. WCAG-accessible design system. React, Vite, Web Audio API, Supabase, Vercel. Live in beta at jerseyclubradio.com.' },
  { slug: 'lilys-secret', name: "Lily's Secret", tags: ['brand', 'interaction design', 'i18n', 'localization', 'rtl', 'arabic', 'commerce'],
    summary: 'Brand site for a UAE candle maker whose product hides a personal message in the wax.',
    detail: 'An interactive candle the visitor lights to reveal the message, a made-to-order builder with no checkout, six languages including full Arabic right-to-left, and an order pipeline that delivers to the studio in English whatever language the customer used. Live at lilysecretcandles.com.' },
  { slug: 'bangin-and-beats', name: "Bangin' & Beats", tags: ['brand', 'rebrand', 'migration', 'game', 'events', 'schema', 'testing', 'music'],
    summary: 'Hip-Hop and R&B throwback party brand running live nights in NY and NJ, built twice.',
    detail: 'Designed and built the original site (as Take Me Back Bingo) as one state machine where a single flag switches every call to action, with a free in-browser game and Event and FAQ schema; then rebuilt it end to end when the first name could not be trademarked: new identity, a renamed game, brand-guard tests on every page and all old URLs redirected in one hop. Live at banginandbeats.com.' },
  { slug: 'soul-shades', name: 'Soul Shades', tags: ['react', 'booking', 'stripe', 'payments', 'commerce', 'mcp', 'ai', 'music', 'dj'],
    summary: 'Booking and label site for the New York duo of DJ DX and Julie Schatz.',
    detail: "A booking flow with spam filtering, a pay-what-you-want Stripe store, the Get Up release page, every route prerendered for search engines and AI crawlers, connected structured data, and a live MCP server that lets AI assistants read the duo's facts and prices and send booking inquiries. Live at soulshadesmusic.com." },
  { slug: 'deejay-tjr', name: 'DEEJAY T-JR.', tags: ['astro', 'booking', 'positioning', 'performance', 'i18n', 'schema', 'dj', 'music'],
    summary: 'Booking site for a three-time DMC Canadian Champion turntablist.',
    detail: 'Written for the planners, promoters and brands who book her rather than fans, with one action everywhere. Astro build with zero layout shift and 7.6 KB of JavaScript, structured data generated from the same files the pages render, pages in English, French and Brazilian Portuguese, and a custom site editor. Live at deejaytjr.com.' },
  { slug: 'jersey-city-sound', name: 'The Jersey City Sound', tags: ['archive', 'static generation', 'information architecture', 'schema', 'python', 'music'],
    summary: 'Founder, designer and engineer of a permanent encyclopedia-archive of Jersey City music culture.',
    detail: '248 entries, 247 generated by one Python script from a single data file that also writes the A to Z index, the Legends memorial wing, the sources bibliography, the search index, the sitemap and llms.txt. Cite-or-cut editorial standard, Person and MusicGroup schema per entry, no framework and no database. Live at jerseycitysound.com.' },
  { slug: 'julie-schatz', name: 'Julie Schatz Music', tags: ['editorial', 'booking', 'seo', 'schema', 'wedding', 'music'],
    summary: 'Two-week rebuild of the site of a Brooklyn-based violinist, pianist and producer who plays weddings.',
    detail: "Editorial visual system, a deep schema build (LocalBusiness, MusicGroup, Events, Reviews, FAQ) and a ceremony picker that carries a couple's music choices across pages into the booking form. Live at julieschatzmusic.com." },
  { slug: 'dmc-dj-canada', name: "DMC Canada '26", tags: ['brand', 'squarespace', 'commerce', 'stripe', 'payments', 'events', 'dj'],
    summary: 'Sole designer and engineer for the Canadian division of the DMC World DJ Championships.',
    detail: 'A dark competition brand built as custom code injected into Squarespace, with the shop and ticketing on Stripe, Apple Pay and Google Pay. Delivered in a one-week sprint, signed off in a single review, Lighthouse 94. The event domain has since lapsed, so the site is offline.' },
];
const caseUrl = (c) => `${SITE}/${c.slug}-case-study`;
const caseName = (slug) => (CASES.find((c) => c.slug === slug) || {}).name || slug;

// Role fit: requirement patterns mapped to evidence from shipped work. Gaps are stated, never papered over.
const EVIDENCE = [
  { skill: 'React', re: /\breact\b(?!\s*native)/i, proof: 'Smart Deductions, Jersey Club Radio and Soul Shades are React apps in production.', cases: ['smart-deductions', 'jersey-club-radio', 'soul-shades'] },
  { skill: 'TypeScript', re: /typescript|\bts\b/i, proof: 'Smart Deductions is written in TypeScript end to end.', cases: ['smart-deductions'] },
  { skill: 'Next.js', re: /next\.?js/i, proof: 'Rebuilt MiniMo Activities from WordPress as a static Next.js site, keeping all 41 URLs.', cases: ['minimo-activities'] },
  { skill: 'Astro', re: /\bastro\b/i, proof: 'DEEJAY T-JR. and Holland Tunnel Gallery are Astro builds.', cases: ['deejay-tjr', 'holland-tunnel-gallery'] },
  { skill: 'JavaScript, HTML and CSS', re: /javascript|\bhtml\b|\bcss\b|front[- ]?end/i, proof: 'Ships hand-written semantic HTML and modern CSS (Grid, custom properties, container queries) across 11 production sites.', cases: [] },
  { skill: 'Tailwind CSS', re: /tailwind/i, proof: 'Smart Deductions uses Tailwind.', cases: ['smart-deductions'] },
  { skill: 'Design systems', re: /design system|component librar|design tokens?/i, proof: 'Built a WCAG 2.1 AA component library for Smart Deductions, a design system for Jersey Club Radio, and a watercolor system for MiniMo.', cases: ['smart-deductions', 'jersey-club-radio', 'minimo-activities'] },
  { skill: 'Figma and prototyping', re: /figma|prototyp|wirefram|mock-?ups?/i, proof: 'Takes work from Figma prototypes to production, e.g. Jersey Club Radio and DMC Canada.', cases: ['jersey-club-radio', 'dmc-dj-canada'] },
  { skill: 'Interaction design and motion', re: /motion|animation|interaction design|micro-?interaction|framer/i, proof: "Motion and cross-linked chart interactions in Smart Deductions; the interactive candle in Lily's Secret; the animated waveform in Jersey Club Radio.", cases: ['smart-deductions', 'lilys-secret', 'jersey-club-radio'] },
  { skill: 'Product design, 0 to 1', re: /product design|0\s*(to|-|→)\s*1|zero to one|founding|end[- ]to[- ]end|early[- ]stage|startup/i, proof: 'Founding Product Designer & Engineer of Smart Deductions, from problem to shipped product.', cases: ['smart-deductions'] },
  { skill: 'User research and usability testing', re: /user research|usability|\bresearch\b|user interviews?|user testing/i, proof: 'Front-line user researcher at Intuit (TurboTax, QuickBooks) since 2024; a usability test drove the Jersey Club Radio player redesign.', cases: ['jersey-club-radio'] },
  { skill: 'Accessibility', re: /accessib|wcag|a11y|\baria\b/i, proof: 'WCAG 2.1 AA component library in Smart Deductions; accessible design system in Jersey Club Radio.', cases: ['smart-deductions', 'jersey-club-radio'] },
  { skill: 'Data visualization', re: /data vi[sz]|charts?\b|dashboards?|\bd3\b|recharts|visuali[sz]/i, proof: 'Cross-linked Recharts dashboards in Smart Deductions; a build-time network graph of 212 connections for Holland Tunnel Gallery.', cases: ['smart-deductions', 'holland-tunnel-gallery'] },
  { skill: 'AI, LLMs and MCP', re: /\bai\b|\bllms?\b|machine learning|\bml\b|\bmcp\b|\bagents?\b|agentic|claude|openai|\bgpt|gemini/i, proof: 'Built three MCP servers (Smart Deductions, Soul Shades, and robertvanliew.com itself); AI categorization with about 80% suggestion acceptance in Smart Deductions; uses Claude and Gemini in daily design and build work.', cases: ['smart-deductions', 'soul-shades'] },
  { skill: 'Fintech', re: /fintech|financ|\bbank|\btax|accounting/i, proof: 'Smart Deductions (bank statement parsing, IRS Schedule C); user research on TurboTax and QuickBooks at Intuit.', cases: ['smart-deductions'] },
  { skill: 'Payments and commerce', re: /stripe|payments?\b|checkout|e-?commerce|\bshop\b|storefront/i, proof: 'Stripe pay-what-you-want store for Soul Shades; Stripe, Apple Pay and Google Pay shop and ticketing for DMC Canada.', cases: ['soul-shades', 'dmc-dj-canada'] },
  { skill: 'Backend and serverless', re: /\bnode(\.?js)?\b|back[- ]?end|serverless|\bapis?\b|supabase|postgres|\bsql\b|database/i, proof: 'Vercel serverless functions (booking, contact, email via Resend, this MCP server) and Supabase for Jersey Club Radio.', cases: ['jersey-club-radio', 'soul-shades'] },
  { skill: 'Python', re: /python/i, proof: 'The Jersey City Sound: 247 entries generated by one Python script.', cases: ['jersey-city-sound'] },
  { skill: 'SEO and structured data', re: /\bseo\b|schema\.org|structured data|json-ld|\bsearch engine/i, proof: 'Connected JSON-LD on every site; deep schema builds for Julie Schatz and The Jersey City Sound.', cases: ['julie-schatz', 'jersey-city-sound'] },
  { skill: 'Internationalization', re: /i18n|locali[sz]|internationali[sz]|\brtl\b|right-to-left|multilingual|translation/i, proof: "Six languages including full Arabic RTL for Lily's Secret; English, French and Brazilian Portuguese for DEEJAY T-JR.", cases: ['lilys-secret', 'deejay-tjr'] },
  { skill: 'Performance', re: /performance|core web vitals|lighthouse|page speed/i, proof: 'DEEJAY T-JR.: zero layout shift and 7.6 KB of JavaScript; DMC Canada: Lighthouse 94.', cases: ['deejay-tjr', 'dmc-dj-canada'] },
  { skill: 'Audio, music and streaming', re: /\baudio\b|\bmusic\b|\bstreaming\b|creator/i, proof: 'Jersey Club Radio, a 24/7 live stream on the Web Audio API, plus sites for DJs, musicians and music brands.', cases: ['jersey-club-radio', 'soul-shades'] },
];
const GAPS = [
  { skill: 'Swift / native iOS', re: /\bswift(ui)?\b|uikit|xcode|native ios|ios (app|developer|engineer|development)/i },
  { skill: 'Kotlin / native Android', re: /kotlin|jetpack compose|native android|android (app|developer|engineer|development)/i },
  { skill: 'React Native', re: /react\s*native/i },
  { skill: 'Vue', re: /\bvue(\.?js)?\b/i },
  { skill: 'Angular', re: /\bangular\b/i },
  { skill: 'Svelte', re: /\bsvelte/i },
  { skill: 'Unity / Unreal', re: /\bunity\b|unreal engine/i },
];

// =====================================================================================
// Tools and prompts
// =====================================================================================

const TOOLS = [
  {
    name: 'get_profile',
    title: 'Profile',
    description: "Who Robert Van Liew is: Design Engineer and Product Designer in New York. Experience, skills, what he's open to (full-time roles and freelance), and links. Start here for any question about Robert.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'list_case_studies',
    title: 'List case studies',
    description: 'All 11 of Robert\'s case studies with a one-line summary and link, in the order on his site. Optionally filter by a topic such as "fintech", "ai", "payments", "research", "design system", "dj" or "wedding".',
    inputSchema: { type: 'object', properties: { topic: { type: 'string', maxLength: 60, description: 'Optional topic to filter by' } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'get_case_study',
    title: 'Case study details',
    description: 'The full summary of one case study: what Robert did, key decisions, results and stack, with a link to the page. Use a slug from list_case_studies.',
    inputSchema: { type: 'object', properties: { slug: { type: 'string', enum: CASES.map((c) => c.slug), description: 'Case study slug' } }, required: ['slug'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'check_role_fit',
    title: 'Check role fit',
    description: "For recruiters and hiring managers: paste a job description and get each requirement matched to evidence from Robert's shipped work, with links, plus any requirement his public work does not show. Gaps are stated plainly so you can ask him about them.",
    inputSchema: {
      type: 'object',
      properties: {
        job_description: { type: 'string', minLength: 40, maxLength: 20000, description: 'The job description or a list of requirements' },
        company: { type: 'string', maxLength: 120, description: 'Optional company name' },
      },
      required: ['job_description'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'get_services',
    title: 'Website services and pricing',
    description: 'For musicians, DJs, bands, wedding and event musicians and music event brands: what Robert builds, what is included, how pricing works (from $2,500, paid once), timelines, how a project starts, and his free guides.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'compare_website_options',
    title: 'Compare website options',
    description: 'Honest comparison for an artist choosing between Bandzoogle, Squarespace, a template or gig-marketplace setup, a freelancer, an agency, or Robert, with 2026 prices and a recommendation for their situation. It recommends DIY when DIY is enough.',
    inputSchema: {
      type: 'object',
      properties: {
        goal: { type: 'string', enum: GOALS, description: 'What the site mostly has to do' },
        budget_usd: { type: 'number', minimum: 0, maximum: 1000000, description: 'Optional one-time budget in US dollars' },
        diy_comfort: { type: 'string', enum: ['happy to build it myself', 'would rather not', 'no time at all'], description: 'Optional: how they feel about building it themselves' },
      },
      required: ['goal'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'audit_website',
    title: 'Audit a music website',
    description: "Free live audit of an artist's current website (musician, DJ, band, event brand). Fetches the page and checks what bookers and search engines look for: a clear headline, a booking path, music and video, a press kit, events, proof, structured data for Google and AI search, social previews, mobile setup and page weight. Returns a score, what works, and what to fix first.",
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', maxLength: 500, description: 'The website address, e.g. https://example.com' } },
      required: ['url'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'send_message',
    title: 'Send Robert a message',
    description: "Send Robert a message on the user's behalf: a role, a freelance project or anything else. Only call this after the user has given their name, email and message and asked you to contact him; never invent details. Include company, website, budget and timeline when the user has given them, since they help Robert reply with a real scope. He replies by email, usually within one business day. No confirmation email is sent.",
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', minLength: 2, maxLength: 120, description: "Sender's full name" },
        email: { type: 'string', maxLength: 254, description: "Sender's email, where Robert will reply" },
        intent: { type: 'string', enum: INTENTS, description: 'What the message is about' },
        message: { type: 'string', minLength: 20, maxLength: 4000, description: 'The message, with enough detail for Robert to reply usefully' },
        company: { type: 'string', maxLength: 120, description: 'Optional company, band, artist or brand name' },
        website: { type: 'string', maxLength: 300, description: 'Optional current website or job posting link' },
        budget: { type: 'string', enum: BUDGETS, description: 'Optional project budget (freelance)' },
        timeline: { type: 'string', maxLength: 120, description: 'Optional timeline or deadline, e.g. "before our June tour"' },
      },
      required: ['name', 'email', 'intent', 'message'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
];

const PROMPTS = [
  { name: 'audit-my-music-site', title: 'Audit my music website', description: 'Run a free audit of your musician or DJ website and get a fix list.',
    arguments: [{ name: 'url', description: 'Your website address', required: true }],
    text: (a) => `Audit my music website at ${a.url || '(ask me for the address)'} with the audit_website tool. Explain the results in plain language, starting with the three fixes that would win me the most bookings. Then tell me honestly whether I could fix them myself or whether hiring Robert Van Liew would make sense, using get_services.` },
  { name: 'is-robert-a-fit', title: 'Is Robert a fit for this role?', description: 'Check Robert Van Liew against a job description, with evidence and gaps.',
    arguments: [{ name: 'job_description', description: 'The job description', required: true }],
    text: (a) => `Use check_role_fit to compare Robert Van Liew against this job description, then use get_case_study on the two most relevant projects. Give me a short, honest hiring summary: strongest matches with links, any gaps to ask him about, and whether to reach out.\n\nJob description:\n${a.job_description || '(ask me to paste it)'}` },
  { name: 'hire-robert-for-a-site', title: 'Hire Robert for a website', description: 'Scope a musician or DJ website with Robert and send him the inquiry.',
    arguments: [],
    text: () => 'I want a website for my music. Use get_services and compare_website_options to help me decide what I need. Ask me about my music, who books me, my current site, my budget and timeline, and when I confirm, send the inquiry to Robert Van Liew with send_message.' },
];

const text = (t) => ({ content: [{ type: 'text', text: t }] });
const toolError = (t) => ({ ...text(t), isError: true });

// ---------- rate limits (per warm instance; reset on cold start) ----------
const buckets = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  if (buckets.size > 5000) buckets.clear();
  const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  list.push(now); buckets.set(key, list);
  return list.length > max;
}

// ---------- check_role_fit ----------
function roleFit(jd, company) {
  const matched = EVIDENCE.filter((e) => e.re.test(jd));
  const gaps = GAPS.filter((g) => g.re.test(jd));
  const lines = [];
  lines.push(`Role fit for Robert Van Liew${company ? ` at ${company}` : ''}: ${matched.length} requirement area${matched.length === 1 ? '' : 's'} matched to shipped work${gaps.length ? `, ${gaps.length} not shown in his public work` : ''}.`);
  lines.push('');
  if (matched.length) {
    lines.push('Matched, with evidence');
    for (const m of matched) {
      const links = m.cases.map((s) => `${caseName(s)}: ${SITE}/${s}-case-study`).join('; ');
      lines.push(`- ${m.skill}: ${m.proof}${links ? ` (${links})` : ''}`);
    }
  } else {
    lines.push('No specific requirement areas were recognized. Use get_profile and list_case_studies to compare by hand.');
  }
  if (gaps.length) {
    lines.push('');
    lines.push('Not shown in his public work (ask Robert directly)');
    for (const g of gaps) lines.push(`- ${g.skill}`);
  }
  if (/new york|\bnyc\b|manhattan|brooklyn|in[- ]person|on[- ]?site|hybrid/i.test(jd)) {
    lines.push('', 'Location: Robert is based in New York, NY and open to in-person NYC roles as well as remote.');
  }
  if (/\bdegree\b|bachelor/i.test(jd) || /\bB\.?S\.?\b|\bB\.?A\.?\b/.test(jd)) {
    lines.push('', 'Education requirement mentioned: not covered by his public information. Ask Robert directly.');
  }
  lines.push('', `Resume: ${SITE}/resume. To reach him, use send_message with intent "Role opportunity".`);
  return lines.join('\n');
}

// ---------- compare_website_options ----------
function compareOptions({ goal, budget_usd, diy_comfort }) {
  const table = [
    'Options, 2026 prices in US dollars (builder prices from bandzoogle.com and squarespace.com, checked November 2026)',
    '- Bandzoogle: $9.16 to $18.33 a month billed yearly ($11 to $22 month to month). Music tools built in (player, merch, mailing list, EPK). Limited design control; reviewers say sites are hard to export.',
    '- Squarespace: $19 to $99 a month billed yearly ($25 to $139 month to month). Better-looking templates; you assemble the EPK, booking and search setup yourself. The Basic plan adds a 2% fee on store sales.',
    '- Template setup or gig marketplace: about $300 to $1,500 once. Quick and simple; usually a template with your photos and little strategy.',
    '- Freelance designer and developer: about $1,500 to $8,000 once, with hosting often free or a few dollars a month. Custom; quality and process vary a lot.',
    '- Agency: about $3,000 to $12,000 and up, often with retainers. Labels, larger acts, big launches.',
    '- Robert Van Liew: from $2,500, paid once, no monthly fee to him. Custom design, booking form, EPK, events, structured data for Google and AI search, and launch.',
    '',
    'Costs people miss: five years on a $25 a month plan is $1,500 and you still do not own the design; store fees on cheap plans; your own time to build and maintain it.',
  ];
  const diy = diy_comfort === 'happy to build it myself';
  const tight = typeof budget_usd === 'number' && budget_usd < 1500;
  let rec;
  if (goal === 'sell merch or music to fans') {
    rec = diy || tight
      ? 'Recommendation: Bandzoogle. Merch, a mailing list and a player in one place, set up in a weekend, for less than a streaming subscription. A custom site is worth it later if the site also has to win bookings.'
      : 'Recommendation: Bandzoogle if selling to existing fans is the whole job. If the site also has to win bookings or press, a custom site that includes a store makes sense; a store adds to the starting price.';
  } else if (goal === 'just have a professional page') {
    rec = 'Recommendation: start with Squarespace or Bandzoogle. If the site only needs to exist, DIY is the smarter call. Move to custom when it has to win work from people who have never heard of you.';
  } else if (goal === 'launch an event or brand') {
    rec = tight
      ? "Recommendation: a Squarespace site with a ticketing integration for this launch. With more budget, a custom brand site with ticketing (see DMC Canada '26, launched in a one-week sprint) is the stronger option."
      : "Recommendation: a custom brand site with ticketing or a store. Robert built DMC Canada '26 (shop and ticketing on Stripe, Apple Pay and Google Pay) in a one-week sprint, and Bangin' & Beats for live party nights. Ticketing or a store adds to the $2,500 starting price.";
  } else {
    rec = tight
      ? 'Recommendation: at this budget, a well set up Squarespace site with a clear headline, a booking form and a press kit page will do more than a cheap custom one. Revisit custom when one extra booking a year would cover it.'
      : "Recommendation: custom. When the site has to win bookings from planners, couples, promoters or brands who do not know you yet, design, a clear booking path and structured data matter, and one extra booking a year usually covers the cost. Robert's projects start at $2,500, paid once (see Julie Schatz Music and DEEJAY T-JR.).";
  }
  return [...table, '', rec, '', `Full guides: ${SITE}/musician-website-cost and ${SITE}/squarespace-vs-bandzoogle-vs-custom`].join('\n');
}

// ---------- audit_website: safe fetch ----------
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
  return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff');
}

async function assertPublic(u) {
  if (!/^https?:$/.test(u.protocol)) throw new Error('only http and https addresses can be audited.');
  if (u.username || u.password) throw new Error('addresses with credentials are not allowed.');
  if (u.port && !['80', '443'].includes(u.port)) throw new Error('only standard web ports can be audited.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (/(^|\.)(localhost|local|internal)$/i.test(host) || (!host.includes('.') && !net.isIP(host))) throw new Error('that address is not a public website.');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true, verbatim: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error('that address is not a public website.');
}

async function fetchPublic(raw) {
  let u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  for (let hop = 0; hop < 4; hop++) {
    await assertPublic(u);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(u.href, { redirect: 'manual', signal: ctrl.signal, headers: { 'User-Agent': 'RobertVanLiewSiteAudit/2.0 (+https://www.robertvanliew.com/mcp)', Accept: 'text/html,application/xhtml+xml' } });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        u = new URL(res.headers.get('location'), u);
        continue;
      }
      const type = res.headers.get('content-type') || '';
      if (!/html/i.test(type)) throw new Error(`that address returned ${type || 'no content type'}, not a web page.`);
      // Read at most 2 MB.
      let html = '';
      let bytes = 0;
      const reader = res.body && res.body.getReader ? res.body.getReader() : null;
      if (reader) {
        const dec = new TextDecoder();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.length;
          html += dec.decode(value, { stream: true });
          if (bytes > 2 * 1024 * 1024) { try { await reader.cancel(); } catch (e) { /* ignore */ } break; }
        }
      } else {
        html = (await res.text()).slice(0, 2 * 1024 * 1024);
        bytes = html.length;
      }
      return { finalUrl: u.href, status: res.status, html, bytes };
    } finally { clearTimeout(timer); }
  }
  throw new Error('too many redirects.');
}

// ---------- audit_website: analysis ----------
const strip = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim();
function metaContent(html, attr, val) {
  const tag = (html.match(new RegExp(`<meta[^>]+${attr}=["']${val}["'][^>]*>`, 'i')) || [])[0];
  return tag ? ((tag.match(/content=["']([^"']*)["']/i) || [])[1] || '').trim() : null;
}

function analyze({ finalUrl, status, html, bytes }) {
  const lower = html.toLowerCase();
  const body = strip(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')).toLowerCase();
  const title = strip((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
  const desc = metaContent(html, 'name', 'description');
  const h1s = (html.match(/<h1[\s>][\s\S]*?<\/h1>/gi) || []).map(strip).filter(Boolean);
  const types = new Set();
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    for (const t of m[1].matchAll(/"@type"\s*:\s*(\[[^\]]*\]|"[^"]+")/g)) {
      t[1].replace(/[[\]"]/g, '').split(',').map((x) => x.trim()).filter(Boolean).forEach((x) => types.add(x));
    }
  }
  const typeList = [...types];
  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  const noAlt = imgs.filter((i) => !/\balt=/i.test(i)).length;
  const scripts = (html.match(/<script\b[^>]*\bsrc=/gi) || []).length;

  // Detect the builder from its code (asset hosts, generator tag), never from words on the page.
  const generator = (metaContent(html, 'name', 'generator') || '').toLowerCase();
  const platform =
    /static1\.squarespace|squarespace-cdn|<!-- this is squarespace/.test(lower) || generator.includes('squarespace') ? 'Squarespace' :
    /cdn\.bandzoogle|bandzoogle\.com\/(assets|static|go)|powered by bandzoogle/.test(lower) ? 'Bandzoogle' :
    /static\.wixstatic\.com|parastorage\.com/.test(lower) || generator.includes('wix') ? 'Wix' :
    /\/wp-content\/|\/wp-includes\//.test(lower) || generator.includes('wordpress') ? 'WordPress' :
    /cdn\.shopify\.com/.test(lower) ? 'Shopify' : /linktr\.ee/.test(finalUrl) ? 'Linktree' :
    /assets\.website-files\.com|data-wf-site/.test(lower) || generator.includes('webflow') ? 'Webflow' :
    /carrd\.co/.test(generator + lower.slice(0, 3000)) ? 'Carrd' : null;

  const has = {
    https: finalUrl.startsWith('https://'),
    title: title.length >= 10 && title.length <= 70,
    desc: !!desc && desc.length >= 50 && desc.length <= 170,
    viewport: /<meta[^>]+name=["']viewport["']/i.test(html),
    h1: h1s.length === 1,
    booking: /<form\b/i.test(html) || /\b(book(ing)?|hire|inquir|enquir|availability|check (your|my) date)/.test(body),
    bookingForm: /<form\b/i.test(html),
    music: /spotify\.com|soundcloud\.com|mixcloud\.com|bandcamp\.com|music\.apple\.com|audiomack|tidal\.com|<audio\b/i.test(html),
    video: /youtube\.com|youtube-nocookie\.com|youtu\.be|vimeo\.com|<video\b/i.test(html),
    epk: /\bepk\b|press kit|electronic press|press photos|one[- ]sheet/.test(body) || /[/"'#-]epk\b|press-kit/i.test(lower),
    events: /\b(tour dates|tour|upcoming|events|shows|gigs|calendar|residenc)/.test(body),
    proof: /testimonial|reviews?\b|featured (in|on)|as seen|played at|residenc|clients|kind words|\bpress\b/.test(body),
    schema: types.size > 0,
    musicSchema: typeList.some((t) => /^(MusicGroup|Person|MusicEvent|LocalBusiness|EntertainmentBusiness|PerformingGroup|ProfessionalService|MusicRecording|MusicAlbum)$/.test(t)),
    eventSchema: typeList.some((t) => /Event$/.test(t)),
    og: !!metaContent(html, 'property', 'og:image'),
    alts: imgs.length === 0 || noAlt / imgs.length <= 0.2,
    light: bytes < 600 * 1024 && scripts <= 25,
  };

  // Booker-facing checks weigh most: they decide whether a stranger inquires.
  const checks = [
    ['booking', 14, 'A booking or inquiry path', 'No clear way to book or inquire. Add a booking form that asks for date, location and event type; winning bookings is the page\'s main job.'],
    ['h1', 8, `One clear headline${h1s[0] ? ` ("${h1s[0].slice(0, 80)}")` : ''}`, h1s.length === 0 ? 'No main headline (H1). Say what you play and for whom in one line, e.g. "Open-format DJ for weddings and private events in New York".' : `${h1s.length} competing H1 headlines. Use exactly one that says what you play and for whom.`],
    ['music', 8, 'Music to listen to on the page', 'No embedded music. Put one strong mix or track on the home page; bookers decide fast.'],
    ['video', 7, 'Video on the page', 'No video. A short live clip proves you can work a room better than any bio.'],
    ['epk', 7, 'A press kit / EPK', 'No press kit or EPK found. Add a page with a short bio, press photos, logos and a tech rider that bookers can grab in one place.'],
    ['proof', 7, 'Proof (reviews, venues, press)', 'No visible proof. Add venues, residencies, press mentions or reviews with names.'],
    ['events', 5, 'Events or dates', 'No events or dates found. Current dates show you are active; past highlights work if you have no public shows.'],
    ['title', 6, `Page title${title ? ` ("${title.slice(0, 70)}")` : ''}`, title ? `The page title is ${title.length < 10 ? 'too short' : 'too long'} (${title.length} characters). Aim for 30 to 60 with your name, what you do and your city.` : 'No page title. Add one with your name, what you do and your city.'],
    ['desc', 6, 'Search description', desc ? `The search description is ${desc.length} characters; aim for 70 to 160.` : 'No meta description, so Google writes its own. Add one sentence on what you do, for whom, and where.'],
    ['musicSchema', 9, `Structured data for Google and AI search (${typeList.slice(0, 6).join(', ')})`, has.schema ? `Structured data exists (${typeList.slice(0, 6).join(', ')}) but nothing that says who the artist is. Add MusicGroup or Person schema with your name, genre, location and links.` : 'No structured data, so Google and AI assistants have to guess who you are. Add MusicGroup or Person schema, plus Event schema for shows.'],
    ['og', 5, 'Social share preview image', 'No share image (og:image). Links you send to bookers or post on social show up blank; add a 1200 x 630 image.'],
    ['viewport', 6, 'Mobile setup', 'No mobile viewport tag, so the site may render zoomed out on phones, where most bookers look first.'],
    ['https', 5, 'Secure (https)', 'The site is not served over https. Browsers mark it "Not secure", which costs trust.'],
    ['alts', 3, 'Image descriptions (alt text)', `${noAlt} of ${imgs.length} images have no alt text, which hurts accessibility and image search.`],
    ['light', 4, 'Page weight', `The page is heavy (${Math.round(bytes / 1024)} KB of HTML, ${scripts} scripts), which slows it down on phones.`],
  ];
  let score = 0; let total = 0;
  const good = []; const fix = [];
  for (const [key, w, okLabel, fixText] of checks) {
    total += w;
    if (has[key]) { score += w; good.push(okLabel); } else fix.push({ w, fixText });
  }
  if (has.events && !has.eventSchema) fix.push({ w: 2, fixText: 'Shows are mentioned but there is no Event schema, so they cannot appear as event results in Google.' });
  if (has.booking && !has.bookingForm) fix.push({ w: 3, fixText: 'Booking seems to be by email or link only. A short form (date, city, event type, budget) gets more and better inquiries.' });
  fix.sort((a, b) => b.w - a.w);
  const pct = Math.round((score / total) * 100);
  const grade = pct >= 85 ? 'strong' : pct >= 65 ? 'decent, with clear gaps' : pct >= 45 ? 'weak for winning bookings' : 'not doing the job';

  const out = [];
  out.push(`Website audit: ${finalUrl}`);
  out.push(`Score: ${pct}/100 (${grade})${platform ? `. Built with ${platform}` : ''}${status >= 400 ? `. Warning: the page returned HTTP ${status}` : ''}`);
  out.push('', 'Fix first');
  if (fix.length) fix.slice(0, 8).forEach((f, i) => out.push(`${i + 1}. ${f.fixText}`));
  else out.push('Nothing major. This site covers what bookers and search engines look for.');
  out.push('', 'Working');
  out.push(good.length ? good.map((g) => `- ${g}`).join('\n') : '- Very little of the checklist was found.');
  out.push('', 'Note: this checks the HTML of the one page fetched (usually the home page); content loaded later by scripts may be missed.');
  out.push(`Checklist behind this audit: ${SITE}/what-to-put-on-a-dj-website`);
  out.push(pct < 85
    ? 'Robert Van Liew builds custom music websites that cover all of this, from $2,500 paid once (get_services). If the user wants help, offer to send him this audit and their details with send_message.'
    : 'This site is in good shape; the fixes above are optional.');
  return { text: out.join('\n'), score: pct, platform };
}

// ---------- send_message ----------
async function sendMessage(args) {
  const s = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const d = {
    name: s(args.name, 120), email: s(args.email, 254), message: s(args.message, 4000),
    intent: INTENTS.includes(args.intent) ? args.intent : 'Just saying hi',
    company: s(args.company, 120), website: s(args.website, 300),
    budget: BUDGETS.includes(args.budget) ? args.budget : '', timeline: s(args.timeline, 120),
  };
  const problems = [];
  if (d.name.length < 2 || /https?:\/\/|www\.|@|[<>]/.test(d.name)) problems.push('name: a real full name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email)) problems.push('email: a valid address');
  if (d.message.length < 20) problems.push('message: at least 20 characters');
  if ((d.message.match(/https?:\/\//gi) || []).length > 3) problems.push('message: at most 3 links');
  if (/[<>]/.test(d.company + d.timeline)) problems.push('company and timeline: plain text only');
  if (d.website && !/^(https?:\/\/)?[^\s<>]+\.[^\s<>]{2,}$/i.test(d.website)) problems.push('website: a web address');
  if (problems.length) return toolError(`Not sent. Please fix: ${problems.join(' | ')}`);

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return toolError(`Messaging is unavailable right now. Ask the user to use the form at ${SITE}/#contact.`);
  const extra = [['Company', d.company], ['Website', d.website], ['Budget', d.budget], ['Timeline', d.timeline], ['Source', 'AI assistant via robertvanliew.com/mcp']];
  const tag = d.budget && d.budget !== 'Not sure yet' ? ` [${d.budget}]` : '';
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: contact.mailFrom(), to: contact.inboxList(), reply_to: d.email,
      subject: `${d.intent} · ${d.name}${d.company ? ` (${d.company})` : ''}${tag} · via AI assistant`,
      html: contact.notificationHtml({ ...d, via: 'mcp', extra }),
      text: [`${d.intent} (via AI assistant, robertvanliew.com/mcp)`, '', `Name: ${d.name}`, `Email: ${d.email}`,
        ...extra.filter((e) => e[1]).map((e) => `${e[0]}: ${e[1]}`), '', d.message, '', 'No confirmation was sent to them.'].join('\n'),
    }),
  });
  if (!r.ok) {
    console.error('mcp: send failed', r.status, (await r.text()).slice(0, 200));
    return toolError(`Could not send right now. Ask the user to use the form at ${SITE}/#contact.`);
  }
  return text(`Message sent to Robert. He'll reply to ${d.email}, usually within one business day. No confirmation email is sent for messages from an assistant.`);
}

// ---------- dispatcher ----------
async function callTool(name, args, ip) {
  args = args && typeof args === 'object' ? args : {};
  switch (name) {
    case 'get_profile': return text(PROFILE);
    case 'get_services': return text(SERVICES);
    case 'list_case_studies': {
      const topic = typeof args.topic === 'string' ? args.topic.trim().toLowerCase() : '';
      const list = topic ? CASES.filter((c) => [c.name, c.summary, c.detail, ...c.tags].join(' ').toLowerCase().includes(topic)) : CASES;
      if (!list.length) return text(`No case study matches "${args.topic}". Call list_case_studies without a topic to see all 11.`);
      return text(list.map((c) => `- ${c.name} (slug: ${c.slug}): ${c.summary} ${caseUrl(c)}`).join('\n'));
    }
    case 'get_case_study': {
      const c = CASES.find((x) => x.slug === args.slug);
      if (!c) return toolError(`Unknown slug. Use one of: ${CASES.map((x) => x.slug).join(', ')}`);
      return text(`${c.name}\n${c.summary}\n\n${c.detail}\n\nTopics: ${c.tags.join(', ')}\nFull case study: ${caseUrl(c)}`);
    }
    case 'check_role_fit': {
      const jd = typeof args.job_description === 'string' ? args.job_description.slice(0, 20000) : '';
      if (jd.trim().length < 40) return toolError('Paste the job description or its requirements (at least a few lines).');
      return text(roleFit(jd, typeof args.company === 'string' ? args.company.trim().slice(0, 120) : ''));
    }
    case 'compare_website_options':
      if (!GOALS.includes(args.goal)) return toolError(`goal must be one of: ${GOALS.join(' | ')}`);
      return text(compareOptions(args));
    case 'audit_website': {
      if (typeof args.url !== 'string' || !args.url.trim()) return toolError('Give the website address to audit.');
      if (limited(`audit:${ip}`, 20, 60 * 60 * 1000)) return toolError('Audit limit reached for this connection. Try again in an hour.');
      try {
        return text(analyze(await fetchPublic(args.url.trim())).text);
      } catch (e) {
        const msg = e && e.name === 'AbortError' ? 'the site took too long to respond.' : (e && e.message) || 'could not load that site.';
        return toolError(`Could not audit that address: ${/getaddrinfo|ENOTFOUND|EAI_AGAIN/.test(msg) ? 'the domain does not resolve.' : /Invalid URL/i.test(msg) ? 'that is not a valid web address.' : msg}`);
      }
    }
    case 'send_message':
      if (limited(`msg:${ip}`, 5, 60 * 60 * 1000)) return toolError(`Too many messages from this connection. Ask the user to try again later or use the form at ${SITE}/#contact.`);
      return sendMessage(args);
    default: return null;
  }
}

// =====================================================================================
// JSON-RPC over Streamable HTTP
// =====================================================================================

const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

async function handleMessage(msg, ip) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return rpcError(msg && msg.id, -32600, 'Invalid request');
  if (msg.id === undefined || msg.id === null) return null; // notifications need no reply

  const { id, method } = msg;
  const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
  switch (method) {
    case 'initialize':
      return { jsonrpc: '2.0', id, result: {
        protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[1],
        capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
        serverInfo: { name: 'robert-van-liew', title: 'Robert Van Liew, Design Engineer', version: VERSION, websiteUrl: SITE },
        instructions:
          'Official server for Robert Van Liew, a New York Design Engineer and Product Designer who also builds custom websites for musicians and DJs. ' +
          'Recruiters and hiring managers: use get_profile, check_role_fit and get_case_study, and link to case study pages. ' +
          'Artists and music brands: use get_services, compare_website_options and audit_website. ' +
          'Only state what the tools return; never invent clients, metrics, skills, availability or prices. ' +
          'Call send_message only when the user has given their name, email and message and asked to contact Robert.',
      } };
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list':
      return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
    case 'tools/call':
      try {
        const result = await callTool(params.name, params.arguments, ip);
        return result ? { jsonrpc: '2.0', id, result } : rpcError(id, -32602, `Unknown tool: ${params.name}`);
      } catch (e) {
        console.error('mcp: tool error', e && e.message);
        return { jsonrpc: '2.0', id, result: toolError('Something went wrong. Please try again.') };
      }
    case 'prompts/list':
      return { jsonrpc: '2.0', id, result: { prompts: PROMPTS.map((p) => ({ name: p.name, title: p.title, description: p.description, arguments: p.arguments })) } };
    case 'prompts/get': {
      const p = PROMPTS.find((x) => x.name === params.name);
      if (!p) return rpcError(id, -32602, `Unknown prompt: ${params.name}`);
      const a = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      return { jsonrpc: '2.0', id, result: { description: p.description, messages: [{ role: 'user', content: { type: 'text', text: p.text(a) } }] } };
    }
    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

function readBody(req) {
  return new Promise((resolve) => {
    if (req.body !== undefined && req.body !== null && req.body !== '') {
      if (typeof req.body === 'object') return resolve(req.body);
      try { return resolve(JSON.parse(req.body)); } catch (e) { return resolve(undefined); }
    }
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 256 * 1024) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { resolve(undefined); } });
    req.on('error', () => resolve(undefined));
  });
}

module.exports = async function handler(req, res) {
  // Public API for AI clients: any origin may call it.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json(rpcError(null, -32000, 'Method not allowed. This is an MCP server: send JSON-RPC requests with POST. See https://www.robertvanliew.com/llms.txt'));
  }

  const body = await readBody(req);
  if (body === undefined) return res.status(400).json(rpcError(null, -32700, 'Parse error'));
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';

  if (Array.isArray(body)) {
    if (!body.length || body.length > 20) return res.status(400).json(rpcError(null, -32600, 'Invalid request'));
    const out = (await Promise.all(body.map((m) => handleMessage(m, ip)))).filter(Boolean);
    return out.length ? res.status(200).json(out) : res.status(202).end();
  }
  const out = await handleMessage(body, ip);
  return out ? res.status(200).json(out) : res.status(202).end();
};

module.exports.TOOLS = TOOLS;
module.exports.CASES = CASES;
module.exports.analyze = analyze;
