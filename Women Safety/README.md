# SafeHer – Women Safety Web App (frontend)

HTML + CSS + Bootstrap 5 + JavaScript. Maps use Leaflet + OpenStreetMap (free, no API key).

## Run it
Open the folder in VS Code and start **Live Server** on `index.html`
(geolocation and the maps work on `localhost` or `https`, not always on `file://`).

## Pages
| Page | File |
|---|---|
| Landing | `index.html` |
| Dashboard | `pages/dashboard.html` |
| Safe Route (routing + safety score) | `pages/navigation/safe-route.html` |
| Active Trip (GPS, timer, check-in) | `pages/navigation/active-trip.html` |
| Trusted Contacts | `pages/contacts.html` |
| Emergency Alert (hold-to-SOS) | `pages/emergency/emergency-alert.html` |
| Disguised SOS (calculator) | `pages/emergency/disguised-sos.html` |
| Report Unsafe Area | `pages/reports/report-unsafe-area.html` |
| Safety Heatmap | `pages/reports/safety-heatmap.html` |
| Trip History | `pages/history/trip-history.html` |
| 403 / 404 | `pages/errors/*.html` |

## Look and feel
The design is "Soft bloom" and lives in `css/theme.css` (loaded last on every page). Change the colours at the top of that file (`--lav`, `--peach`, `--lilac`, `--rose`) to re-theme the site.
On desktop there is a floating top bar; on phones a bottom tab bar with a raised SOS button (built by `js/layout.js`).
For `login.html` and `register.html`, add `<link rel="stylesheet" href="../css/theme.css">` after your other CSS links.

## Shared files
- `css/style.css` – layout, sidebar, buttons, cards, forms, tables (used by all new pages)
- `js/main.js` – `SafeHer` helpers + the **data layer** (localStorage)
- `js/layout.js` – builds the top bar, bottom tab bar and More sheet from `<body data-page data-root>`

## Connecting Firebase later
All reads/writes go through the "DATA LAYER" section of `js/main.js`
(`getContacts/saveContacts`, `getReports/saveReports`, `getTrips/saveTrips`, `getAlerts/saveAlerts`).
Replace those with calls to `services/*.js` and the pages keep working.
Security is enforced by the Firestore rules (each user can only read and write their own data).

## Notes
- Heatmap and route safety scores use only the reports users submit . With no reports, they show an empty state.
- A website cannot silently send SMS. The SOS page records the alert and prepares SMS/WhatsApp links;
  automatic sending needs Firebase Cloud Functions + an SMS provider.
