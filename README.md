# FolioDesk — BAUST Cover Page & Assignment Editor

Free cover page maker + full assignment editor for Bangladesh Army
University of Science and Technology (BAUST), Saidpur students. No ads,
no sign-up, no server. Make the cover, write the assignment, download one
print-ready A4 PDF. Everything autosaves in your own browser.

Rebuild of Kabbo's original Google AI Studio app: cover page first
(2027-01-01 lean launch), full assignment editor + document settings added
the same day at his request (admin/sign-in remain dropped).
The site UI is new; the **cover page itself is an exact replica of the
original** (Kabbo's instruction, 2027-01-01: "Use the same cover we had on
Google AI Studio. Don't change it. Use that exactly."). Preview, PDF and
print all port the original `CoverPageRenderer.tsx` /
`pdfExporter.ts` (baust_classic) layout, labels, fonts, sizes and
coordinates. The extracted original source is kept for reference at
`~/workspace/foliodesk-original-source/` — outside this folder, never
deployed.

## Run locally

No build step, no dependencies. Any static server works:

```sh
cd foliodesk
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` directly as a file also works, except the crest cannot be
read into the PDF from `file://` in some browsers (the PDF then prints
text-only). Use a local server for full behaviour.

Add `app.html?demo` to load sample data (used for screenshots/QA).
Add `app.html?dept=cse` (or english, eee, me, ipe, ce, bba, ais, economics,
math, physics, chemistry, law, sociology) to preselect a department — these
are the shareable/SEO links from the landing page chips. Old root links
(`/?dept=…`, `/?demo`, `/#s=…` share links) redirect to `app.html`
preserving query+hash.

## Deploy

**Live:** https://cover.nirapoddokan.com — public repo
[kabboliate/foliodesk](https://github.com/kabboliate/foliodesk), GitHub Pages
from `main`/(root), Cloudflare DNS `CNAME cover -> kabboliate.github.io`
(DNS-only/grey cloud). Enforce HTTPS after certificate issuance. Plain
HTML/CSS/JS, no build step. Deploy copy: `~/workspace/foliodesk-deploy/`
(11 files incl. `CNAME`/`.nojekyll`; crest PNG uploaded via GitHub web
because snapshot push is UTF-8 only).

## How it works

- `index.html` — light landing page (UI v6, 2027-01-02): crest, big
  FolioDesk title, one line, Cover Creator + Student Forum entry cards,
  14 department chips to `app.html?dept=<slug>`, small footer. No
  hero paragraph/badges/steps/FAQ. Old root editor links redirect to app.
- `app.html` — editor app (moved from index.html in v6, otherwise
  unchanged; canonical `https://cover.nirapoddokan.com/app.html`, Home +
  Forum links; share links generated as `app.html#s=…`).
- `forum.html` — student forum (Home + Cover Creator links).
- `app.html` — app shell (UI v4, Kabbo fixes 2027-01-02): static left
  sidebar with Cover Page | Assignment | Settings tabs (400px default,
  560px on Assignment, drag right edge to resize 340–760px, persisted,
  double-click resets, arrow keys work), department chips, accordion
  cover form, sticky Download/Print/Clear; fixed right preview pane,
  internal scroll, zoom buttons + **Ctrl+scroll zoom only** (plain wheel
  scrolls, incl. over the page; trackpad pinch zooms), page prev/next +
  Page x/N. Editor toolbar is one flowing line that wraps when the
  sidebar narrows; editor is an obvious paper-like editable area;
  margin presets never wrap. Material navy/green palette Kabbo approved;
  direction from Taste Skill (switchboard/proof/folio) + UI UX Pro Max
  (MD3 tonal surfaces, pill tabs/chips). No hero/steps/FAQ.
- `css/styles.css` — design system (navy `#1e3a5f` + green `#047857`,
  Outfit/Work Sans) for the site around the editor. The cover sheet is the
  original 794×1123px design scaled with CSS container units (`--u` = one
  original pixel), so it is exact on phone, desktop and in print
  (210×297mm, `@page` margin 0).
- `js/data.js` — all universities/departments/templates in one config.
- `js/app.js` — editor logic, `localStorage` remember-me
  (name/ID/department/level/term/teacher, device-only), gentle empty-field
  warning before download, accordion + preview zoom logic, mobile
  Edit/Preview toggle + sticky download bar.
- `js/editor.js` — assignment editor (contenteditable, no libraries):
  undo/redo, Normal/H1–H3, 4 font families, 9–24pt sizes, bold/italic/
  underline/strikethrough/overline, text color + highlight palettes (the
  original's exact colors), clear formatting, alignment, line/paragraph
  spacing, bullet/numbered lists, indent/outdent, image insert (file or
  URL, width 40/70/100%, align), table insert, divider, manual page
  break. Paste/restore HTML is whitelist-sanitized. Settings match the
  original defaults (standard 25.4mm margins, Times 12pt, 1.5 spacing,
  8pt paragraph spacing, page numbers bottom-center, cover number hidden,
  include cover). Content + settings autosave to localStorage; preview
  paginates assignment pages after the cover (long paragraphs split
  across pages, manual breaks honored).
- `js/pdf.js` — hand-written vector PDF generator. Page 1 cover drawing
  is the unchanged faithful port of the original `renderCoverPageToPdf`
  coordinates. Assignment pages flow after it honoring headings
  (18/15/13pt bold, as original), fonts, sizes, bold/italic/underline/
  strike/overline, color, highlight, alignment/justify, lists, tables,
  images, dividers, margins and page numbers. No library, no CDN, works
  offline. Note: PDF core fonts are Latin script; Bangla-script text
  prints correctly via the Print button but is dropped from the
  generated PDF — write the PDF version in English.

## Shareable links (no account, no server)

**Share link** button packs the document into the URL hash:
`#s=1d.<base64url(deflate-raw(JSON))>` (fallback `#s=1p.<base64url(JSON)>`
where `CompressionStream` is missing). Payload v1: all cover fields +
sanitized assignment HTML + settings; a checkbox makes cover-only links.
Images are never embedded — replaced with a placeholder, sender warned;
links over ~6,000 characters warn they may break in chat apps (send the
PDF instead). Anyone with the link can read the document — the dialog
says so. Opening a link shows a "Shared document" banner: **Save a
copy** persists it locally, **Dismiss** restores the visitor's own saved
work; nothing of theirs is overwritten before they choose (persistence
is paused while viewing, edits included). `js/share.js`.

## Student forum (Firebase)

`forum.html` + `js/forum.js`: public read, Google sign-in to
post/comment/like/report. Categories General + 14 departments, search
(loaded posts), sort newest/active, 20-post pages, thread view,
delete own, report → `reports` collection, admin
(`kabboliate@gmail.com`) deletes anything and sees open-report count.
Plain-text bodies rendered with `textContent` (XSS-safe), length limits,
client cooldowns (30s post / 10s comment). Until real config is filled
in, the page shows a friendly "launching soon" state instead of crashing.

### Firebase setup (Kabbo, one time)

1. [console.firebase.google.com](https://console.firebase.google.com) →
   **Add project** (new project owned by Kabbo — do not reuse the old
   AI Studio project). Analytics optional/off.
2. **Build → Authentication → Get started → Sign-in method → Google →
   Enable** (support email: kabboliate@gmail.com).
3. Authentication → **Settings → Authorized domains → Add domain:**
   `cover.nirapoddokan.com` (localhost is already allowed for testing).
4. **Build → Firestore Database → Create database** → production mode →
   region `asia-south1` (Mumbai, closest) or default.
5. Firestore → **Rules** tab → paste all of `firestore.rules` →
   **Publish**. (Public read; verified sign-in to write; strict field
   validation; likes as `posts/{id}/likes/{uid}`; reports admin-only;
   default deny.)
6. Project settings (gear) → **Your apps → Web `</>`** → register app
   "FolioDesk" → copy the `firebaseConfig` values into
   `js/firebase-config.js` (replace every `PLACEHOLDER_…`). The web
   apiKey is not a secret; rules control access.
7. First category-filtered browse may prompt for a **composite index**
   (category + createdAt / updatedAt) — click the link in the browser
   console error / Firestore → Indexes and create it (one click, free).
8. Publish the site files (add `forum.html`, `js/forum.js`,
   `js/share.js`, `js/firebase-config.js` to the deploy push list;
   `firestore.rules` can ship in the repo, it is not secret).

### Moderation notes

- Reports land in Firestore `reports` (status `open`); admin banner in
  the forum shows the open count; review/delete in Console or in-forum.
- No anonymous posting — Google account required to write, which keeps
  spam manageable. Rules cap sizes and lock author identity to the
  signed-in uid; counters can only move ±1.
- Free Spark plan limits (50k reads/day etc.) are plenty to start;
  watch usage in Console → Usage if the forum grows.
- Students are told in-UI: no phone numbers / student IDs in posts.

## Add a university or department

Edit `js/data.js` only: add a department object (`slug`, `short`, `name`) to a
university, or add a whole university entry with its own crest image, footer
and templates. The form, department chips, preview and PDF follow the data.
Do not invent a university's template — get its real format and crest first.

## Crest source

`assets/baust-logo.png` is the exact emblem file from Kabbo's original
AI Studio app (`public/assets/baust-logo.png`, 160×160), copied from the
exported source ZIP on 2027-01-01 so the cover matches the original
byte-for-byte in placement and appearance. It is the university's mark,
used here so students' cover pages carry the real crest. Careful: BAIUST
(Cumilla) and BAUST Khulna are different universities with similar crests —
do not swap them in.

## TODOs (Kabbo's decisions)

- [x] Domain: `cover.nirapoddokan.com` live via GitHub Pages + Cloudflare
      CNAME (2027-01-01). Still: submit sitemap to Google Search Console.
- [x] GitHub repo: public, kabboliate/foliodesk, pushed 2027-01-01.
- [ ] Ads/analytics: currently none, by design. Decide before adding any —
      the whole point is no pop-up ads. If analytics is wanted, prefer a
      privacy-light option and update the "nothing is uploaded" copy.
- [x] Cover format: exact replica of the original AI Studio cover
      (verified against its source, 2027-01-01). Still worth one check
      against a current department sample before promoting to students.
- [x] Assignment editor + settings (2027-01-01, UI v3, awaiting Kabbo approval to publish).
- [ ] More universities, lab report cover.
