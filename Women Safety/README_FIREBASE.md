# Firebase notes

- `js/firebase-init.js`  connects to the project (only file with the config + SDK version)
- `js/auth.js`, `pages/login.html`, `pages/register.html`  create account / log in
- `js/auth-guard.js`  signed-out visitors go to the login page
- `js/reports-store.js`  community reports live in Firestore (`reports` collection)
- `js/contacts-store.js`  trusted contacts live in Firestore (`users/{uid}/contacts`)
- `firestore.rules`  copy these into Firestore > Rules > Publish

Trips and alerts are stored in the browser on purpose (they are only useful on the device you carry) and are cleared on log out.

Run with Live Server. Firebase modules do not work from file://.
