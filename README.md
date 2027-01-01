# FolioDesk — BAUST Cover Page Maker

Free assignment cover page maker for Bangladesh Army University of Science and
Technology (BAUST), Saidpur students. No ads, no sign-up, no server.
Type your details once (they are remembered in your own browser), download a
print-ready A4 PDF in seconds.

This is the lean rebuild of Kabbo's original Google AI Studio app
(cover page only — assignment editor, admin and sign-in dropped on purpose).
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

Add `?demo` to the URL to load sample data (used for screenshots/QA).
Add `?dept=cse` (or english, eee, me, ipe, ce, bba, ais, economics, math,
physics, chemistry, law, sociology) to preselect a department — these are the
shareable/SEO links from the home page chips.

## Deploy

Live target: **https://cover.nirapoddokan.com** via GitHub Pages, from the
public repo **kabboliate/foliodesk** (Kabbo's decision, 2027-01-01; no ads).
This folder is the deploy copy — only deployable site files, no preview
evidence, no original source.

**GitHub Pages:** push this folder to `kabboliate/foliodesk` (branch root) →
Settings → Pages → deploy from branch (root), custom domain
`cover.nirapoddokan.com` (the `CNAME` file in this folder already carries
it; `.nojekyll` keeps GitHub from processing the files). It is plain
HTML/CSS/JS, no build step.

**DNS (Cloudflare, nirapoddokan.com zone):** one record —
`CNAME cover -> kabboliate.github.io`, proxy status **DNS only (grey
cloud)**, so GitHub Pages can issue its SSL certificate. Root domain and
email records are untouched. Then enable "Enforce HTTPS" in Pages settings
once the certificate is issued.

Canonical/OG URLs, `robots.txt` and `sitemap.xml` already point at
cover.nirapoddokan.com. After go-live, submit
`https://cover.nirapoddokan.com/sitemap.xml` to Google Search Console.

## How it works

- `index.html` — page, hero, editor form, live A4 preview, FAQ, SEO/OG/JSON-LD.
- `css/styles.css` — design system (navy `#1e3a5f` + green `#047857`,
  Outfit/Work Sans) for the site around the editor. The cover sheet is the
  original 794×1123px design scaled with CSS container units (`--u` = one
  original pixel), so it is exact on phone, desktop and in print
  (210×297mm, `@page` margin 0).
- `js/data.js` — all universities/departments/templates in one config.
- `js/app.js` — editor logic, `localStorage` remember-me
  (name/ID/department/level/term/teacher, device-only), gentle empty-field
  warning before download, mobile Edit/Preview toggle + sticky download bar.
- `js/pdf.js` — hand-written vector PDF generator; the cover drawing is a
  faithful port of the original `renderCoverPageToPdf` coordinates
  (PX_TO_MM = 210/794, Times Bold 17/20pt headings, Times Italic 12/11pt
  labels/boxes, Helvetica 11pt values, 2px box borders).
  No library, no CDN, works offline. Note: PDF text uses the Times core font
  (Latin script); names in Bangla script print correctly via the Print button
  but are dropped from the generated PDF — type names in English for the PDF.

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

- [x] Domain: `cover.nirapoddokan.com` subdomain (root stays free);
      canonical/OG/robots/sitemap updated. Submit sitemap to Google Search
      Console after go-live.
- [x] GitHub repo: public, `kabboliate/foliodesk`, GitHub Pages.
- [ ] Ads/analytics: currently none, by design. Decide before adding any —
      the whole point is no pop-up ads. If analytics is wanted, prefer a
      privacy-light option and update the "nothing is uploaded" copy.
- [x] Cover format: exact replica of the original AI Studio cover
      (verified against its source, 2027-01-01). Still worth one check
      against a current department sample before promoting to students.
- [ ] Phase 2 candidates: assignment editor, more universities, lab report cover.
