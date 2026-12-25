/* Loaded on every page that needs a logged-in user.
   - signed out -> login page
   - signed in  -> page shows and "Log out" works */

import { auth, onAuthStateChanged, signOut } from "./firebase-init.js";

const root = document.body.dataset.root || "../";

// keep the page hidden until we know who is visiting
document.body.style.visibility = "hidden";

onAuthStateChanged(auth, function (user) {
    if (!user) {
        window.location.replace(root + "pages/login.html");
        return;
    }
    window.currentUser = user;
    document.body.style.visibility = "";
    document.dispatchEvent(new CustomEvent("safeher-auth-ready", { detail: user }));
});

document.addEventListener("click", function (event) {
    if (event.target.closest("[data-logout]")) {
        signOut(auth).then(function () {
            // trips and alerts live in this browser, so clear them for the next person
            ["safeher_trips", "safeher_alerts", "safeher_active_trip", "safeher_contacts", "safeher_reports"].forEach(function (k) {
                localStorage.removeItem(k);
            });
            window.location.replace(root + "pages/login.html");
        });
    }
});
