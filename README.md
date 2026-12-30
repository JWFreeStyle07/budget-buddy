# 💰 Budget Buddy

A simple, offline-first expense tracker for everyday use.  
Plain HTML + CSS + JavaScript · IndexedDB · PWA · GitHub Pages-ready

---

## Run locally

```bash
# Any static file server works. Example using Python:
python -m http.server 8080
# Then open http://localhost:8080

# Or with Node:
npx serve .
# Then open the printed URL
```

> **Why a server?** ES modules and service workers require an HTTP origin —
> `file://` URLs won't work.

---

## Deploy to GitHub Pages

1. Push this folder to a GitHub repository.
2. Go to **Settings → Pages**.
3. Set Source to **Deploy from a branch**, choose `main`, folder `/` (root).
4. Click **Save**. Your app will be live at `https://<user>.github.io/<repo>/`.

If the repo is not at the root (e.g. `https://user.github.io/budget-buddy/`),
the manifest and service worker already use relative paths (`./`) so it
works without any changes.

---

## Install on your phone

### Android (Chrome / Edge)
1. Open the GitHub Pages URL in Chrome.
2. Tap the **"Install app"** banner, or tap the browser menu → **Add to Home screen**.

### iOS (Safari)
1. Open the GitHub Pages URL in Safari.
2. Tap the **Share** button (box with arrow).
3. Tap **Add to Home Screen** → **Add**.

---

## Regenerate icons

```bash
node generate-icons.js
```

---

## Updating the app (bump cache version)

After any code change, increment `CACHE_VERSION` in `sw.js` so users
receive the latest files:

```js
const CACHE_VERSION = 'v1.0.1';  // ← bump this
```

---

## File layout

```
BudgetBuddy/
├── index.html          Main page
├── manifest.json       PWA manifest
├── sw.js               Service worker
├── css/
│   └── styles.css      All styles (light + dark)
├── js/
│   ├── app.js          Entry point & event wiring
│   ├── db.js           IndexedDB wrapper
│   ├── store.js        App state
│   ├── ui.js           DOM rendering
│   ├── periods.js      Date / period maths
│   ├── budget.js       Budget calculations & peso formatting
│   └── export.js       JSON + CSV export / import
└── icons/
    ├── icon-192.png
    └── icon-512.png
```

## Extending the app

| Feature idea         | Where to start                               |
|----------------------|----------------------------------------------|
| Income tracking      | Add an `income` store in `db.js`             |
| Savings goals        | Add a `goals` store + a new UI section       |
| Recurring expenses   | Add a `recurring` store; check on boot       |
| Cloud sync           | Replace / augment `db.js` with a remote API  |
| Charts               | Drop in Chart.js, feed from `store.state`    |
