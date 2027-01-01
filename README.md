# BM Revision · June 2026

**🔗 Live site: https://bm-j27.vercel.app/**

An IB Business Management HL revision site: Units 1 to 5, the business management
toolkit, a formula sheet, definitions, and mock exam pages with practice papers.

## What it does
- **Search** (Ctrl+K or `/`) covers sections, formulas, definitions, case studies, tables and practice questions, and copes with typos.
- **Flashcards, a formula quiz and self-marked practice questions**, with a short list of what to go over next. Progress is saved only in the browser you use.
- **Interactive diagrams**, such as a break-even chart you can build step by step or change with sliders.
- Light and dark themes, and layouts for phones and laptops.
- Every page and section has its own address (for example `#unit5` or `#u5-52`), so links, refresh and the Back button work.

## How it is built
Plain HTML, CSS and JavaScript. Nothing to install.

| Path | What it is |
|---|---|
| `pages/` | One file per page. **Edit the notes here.** |
| `assets/css/`, `assets/js/` | Styles and scripts |
| `build.py` | Joins `pages/` into `index.html` and checks for broken links and tags |
| `index.html` | The finished page. Generated, so do not edit it by hand |

After changing a file in `pages/`, run:
```
python build.py
```

Fonts come from Google Fonts. Two small libraries load from a CDN only when they are
needed: GSAP (diagram movement) and MiniSearch (typo-tolerant search). The site still
works if they are blocked.

## Local preview
```
python -m http.server 8000
```
then visit http://localhost:8000

## Deploy
Vercel serves the folder as a static site and updates when `main` is pushed.
