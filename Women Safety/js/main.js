/* =====================================================
   SafeHer – shared helpers
   -----------------------------------------------------
   All data is kept in the browser (localStorage) so every
   page works on its own. When you connect Firebase, only
   the functions in the "DATA LAYER" section need to be
   replaced by calls to your services/*.js files.
   ===================================================== */

const SafeHer = (function () {

    // ---------- Constants ----------
    const KEYS = {
        contacts: "safeher_contacts",
        reports: "safeher_reports",
        trips: "safeher_trips",
        alerts: "safeher_alerts",
        activeTrip: "safeher_active_trip",
        secretCode: "safeher_secret_code"
    };

    const PUNE = [18.5204, 73.8567];

    const CATEGORIES = {
        lighting:   { label: "Poor lighting",        icon: "bi-lightbulb-off" },
        harassment: { label: "Harassment",           icon: "bi-exclamation-octagon" },
        isolated:   { label: "Isolated area",        icon: "bi-person-slash" },
        stalking:   { label: "Stalking / following", icon: "bi-eye" },
        crowd:      { label: "Unruly crowd",         icon: "bi-people" },
        transport:  { label: "Unsafe transport",     icon: "bi-bus-front" },
        other:      { label: "Other",                icon: "bi-three-dots" }
    };

    // Indian helplines (always verify locally before relying on them)
    const HELPLINES = [
        { name: "National Emergency", number: "112",  note: "Police, fire, ambulance" },
        { name: "Police",             number: "100",  note: "Local police control room" },
        { name: "Women Helpline",     number: "1091", note: "Women in distress" },
        { name: "Women Helpline",     number: "181",  note: "Women helpline (state-run)" },
        { name: "Ambulance",          number: "108",  note: "Medical emergency" }
    ];

    // ---------- Small utilities ----------
    function uid() {
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    }

    function escapeHtml(text) {
        const div = document.createElement("div");
        div.textContent = text == null ? "" : String(text);
        return div.innerHTML;
    }

    function formatDate(value) {
        const d = new Date(value);
        if (isNaN(d)) return "-";
        return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    }

    function formatDateTime(value) {
        const d = new Date(value);
        if (isNaN(d)) return "-";
        return formatDate(d) + ", " + d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
    }

    function formatDuration(totalSeconds) {
        totalSeconds = Math.max(0, Math.round(totalSeconds));
        const h = Math.floor(totalSeconds / 3600);
        const m = Math.floor((totalSeconds % 3600) / 60);
        const s = totalSeconds % 60;
        const pad = function (n) { return String(n).padStart(2, "0"); };
        return h > 0 ? h + ":" + pad(m) + ":" + pad(s) : pad(m) + ":" + pad(s);
    }

    // Distance between two [lat, lng] points in km
    function distanceKm(a, b) {
        const R = 6371;
        const toRad = function (x) { return x * Math.PI / 180; };
        const dLat = toRad(b[0] - a[0]);
        const dLng = toRad(b[1] - a[1]);
        const h = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
        return 2 * R * Math.asin(Math.sqrt(h));
    }

    function mapsLink(lat, lng) {
        return "https://www.google.com/maps?q=" + lat.toFixed(6) + "," + lng.toFixed(6);
    }

    // ---------- Toast ----------
    function toast(message, type) {
        type = type || "info";
        let stack = document.getElementById("toastStack");
        if (!stack) {
            stack = document.createElement("div");
            stack.id = "toastStack";
            stack.className = "toast-stack";
            stack.setAttribute("aria-live", "polite");
            document.body.appendChild(stack);
        }
        const icons = { success: "bi-check-circle-fill", error: "bi-x-octagon-fill", info: "bi-info-circle-fill" };
        const el = document.createElement("div");
        el.className = "sh-toast " + type;
        el.innerHTML = '<i class="bi ' + (icons[type] || icons.info) + '"></i><span>' + escapeHtml(message) + "</span>";
        stack.appendChild(el);
        setTimeout(function () {
            el.style.opacity = "0";
            el.style.transition = "opacity .3s";
            setTimeout(function () { el.remove(); }, 300);
        }, 3800);
    }

    // ---------- Geolocation ----------
    function getLocation(options) {
        return new Promise(function (resolve, reject) {
            if (!navigator.geolocation) {
                reject(new Error("Geolocation is not supported by this browser."));
                return;
            }
            navigator.geolocation.getCurrentPosition(
                function (pos) {
                    resolve({
                        lat: pos.coords.latitude,
                        lng: pos.coords.longitude,
                        accuracy: pos.coords.accuracy
                    });
                },
                function (err) {
                    const messages = {
                        1: "Location permission was denied.",
                        2: "Your location is currently unavailable.",
                        3: "The location request timed out."
                    };
                    reject(new Error(messages[err.code] || "Unable to get your location."));
                },
                Object.assign({ enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }, options || {})
            );
        });
    }

    // ---------- DATA LAYER (swap for Firebase later) ----------
    function read(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (e) {
            return fallback;
        }
    }

    function write(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (e) {
            return false;
        }
    }

    const getReports = function () { return read(KEYS.reports, []); };
    const saveReports = function (list) { return write(KEYS.reports, list); };

    const getTrips = function () { return read(KEYS.trips, []); };
    const saveTrips = function (list) { return write(KEYS.trips, list); };

    const getAlerts = function () { return read(KEYS.alerts, []); };
    const saveAlerts = function (list) { return write(KEYS.alerts, list); };

    // ---------- Emergency alert ----------
    // opts (all optional): { destination: "College" }
    function buildAlertMessage(coords, opts) {
        opts = opts || {};
        const user = window.currentUser;
        const name = user && user.displayName ? user.displayName : "";

        let text = "EMERGENCY! " + (name ? "This is " + name + ". " : "") + "I need help right now.";
        if (opts.destination) text += " I was travelling to " + opts.destination + ".";
        text += coords
            ? " My location: " + mapsLink(coords.lat, coords.lng) + "."
            : " I could not share my location.";
        text += " Please call me, and call the police on 112 if you cannot reach me.";
        return text;
    }

    function waitForContacts(timeoutMs) {
        return new Promise(function (resolve) {
            if (window.SafeHerContacts) { resolve(window.SafeHerContacts); return; }
            let done = false;
            const finish = function (store) {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve(store || null);
            };
            const timer = setTimeout(function () { finish(null); }, timeoutMs || 3500);
            document.addEventListener("safeher-contacts-ready", function () {
                finish(window.SafeHerContacts);
            }, { once: true });
        });
    }

    async function sendEmailAlerts(alert, opts) {
        opts = opts || {};
        if (!/^https?:$/.test(window.location.protocol)) {
            return { ok: false, code: "OFFLINE", message: "Email alerts only work when opened from the live website." };
        }

        const user = window.currentUser;
        if (!user || typeof user.getIdToken !== "function") {
            return { ok: false, code: "NO_AUTH", message: "Please log in again to send automatic email alerts." };
        }

        const store = await waitForContacts(3500);
        let contacts = [];
        if (store) {
            try {
                contacts = await store.list();
            } catch (e) {
                contacts = [];
            }
        }

        if (Array.isArray(opts.contactIds) && opts.contactIds.length > 0) {
            const allowed = opts.contactIds.map(String);
            contacts = contacts.filter(function (c) { return allowed.indexOf(String(c.id)) > -1; });
        }

        const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        const seen = new Set();
        const recipients = [];
        function addRecipient(name, rawEmail) {
            const email = String(rawEmail || "").trim().toLowerCase();
            if (!email || !emailRe.test(email) || seen.has(email) || recipients.length >= 5) return;
            seen.add(email);
            recipients.push({ name: name || "", email: email });
        }

        contacts.forEach(function (c) { addRecipient(c.name, c.email); });
        if (Array.isArray(opts.extraEmails)) {
            opts.extraEmails.forEach(function (addr) { addRecipient("", addr); });
        }

        if (recipients.length === 0) {
            if (!store) {
                return { ok: false, code: "NO_CONTACTS_STORE", message: "Could not load your trusted contacts to send emails." };
            }
            return { ok: false, code: "NO_EMAILS", message: "No trusted contacts have an email address added yet. Add one in Trusted Contacts or enter an email on the SOS page." };
        }

        try {
            const idToken = await user.getIdToken();
            const requestBody = JSON.stringify({
                idToken: idToken,
                recipients: recipients,
                source: alert.source,
                lat: alert.lat,
                lng: alert.lng,
                accuracy: alert.accuracy,
                destination: opts.destination || "",
                ts: alert.ts
            });

            const endpoints = /\.vercel\.app$/i.test(window.location.hostname)
                ? ["/api/send-sos", "/.netlify/functions/send-sos"]
                : ["/.netlify/functions/send-sos", "/api/send-sos"];

            let res = null;
            for (let i = 0; i < endpoints.length; i++) {
                res = await fetch(endpoints[i], {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: requestBody
                });
                if (res.status !== 404) break;
            }
            const data = await res.json().catch(function () { return {}; });
            if (!res.ok || !data.ok) {
                return {
                    ok: false,
                    code: data.code || "SEND_FAILED",
                    message: data.error || "Could not send automatic email alerts."
                };
            }
            const count = data.sent || recipients.length;
            const partial = data.failed > 0 ? " (" + data.failed + " failed)" : "";
            return {
                ok: true,
                sent: count,
                failed: data.failed || 0,
                message: "Email alert sent to " + count + (count === 1 ? " trusted contact" : " trusted contacts") + partial + "."
            };
        } catch (e) {
            return { ok: false, code: "NETWORK", message: "Network error while sending email alerts. Use SMS/WhatsApp buttons below." };
        }
    }

    // Records an alert locally and sends automatic email alerts via Netlify Function
    // to any trusted contacts who have an email address saved.
    async function triggerSOS(source, opts) {
        opts = opts || {};
        let coords = opts.coords || null;
        if (!coords) {
            try { coords = await getLocation({ timeout: 8000 }); } catch (e) { coords = null; }
        }

        const alert = {
            id: uid(),
            ts: Date.now(),
            source: source || "button",
            lat: coords ? coords.lat : null,
            lng: coords ? coords.lng : null,
            accuracy: coords ? Math.round(coords.accuracy) : null,
            status: "recorded"
        };

        const list = getAlerts();
        list.unshift(alert);
        saveAlerts(list);

        const emailStatus = await sendEmailAlerts(alert, opts);
        alert.emailStatus = emailStatus;
        if (emailStatus.ok) {
            alert.status = "emailed";
            list[0] = alert;
            saveAlerts(list);
        }
        return alert;
    }

    // ---------- Export ----------
    function downloadCSV(filename, rows) {
        const csv = rows.map(function (row) {
            return row.map(function (cell) {
                return '"' + String(cell == null ? "" : cell).replace(/"/g, '""') + '"';
            }).join(",");
        }).join("\r\n");

        const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    }

    // ---------- Reports (live in Firestore, see js/reports-store.js) ----------
    // Runs fn(store) as soon as window.SafeHerReports is ready.
    function whenDB(fn) {
        if (window.SafeHerReports) { fn(window.SafeHerReports); return; }
        document.addEventListener("safeher-db-ready", function () { fn(window.SafeHerReports); }, { once: true });
    }

    // Runs fn(store) as soon as window.SafeHerContacts is ready (js/contacts-store.js)
    function whenContacts(fn) {
        if (window.SafeHerContacts) { fn(window.SafeHerContacts); return; }
        document.addEventListener("safeher-contacts-ready", function () { fn(window.SafeHerContacts); }, { once: true });
    }

    // Turns report documents into map points (without exposing userId)
    function reportsToPoints(list) {
        return (list || [])
            .filter(function (r) { return isFinite(Number(r.lat)) && isFinite(Number(r.lng)); })
            .map(function (r) {
                return {
                    lat: Number(r.lat),
                    lng: Number(r.lng),
                    category: r.category || "other",
                    severity: Math.max(1, Math.min(5, Math.round(Number(r.severity) || 3))),
                    hour: new Date(r.when || r.createdAt).getHours(),
                    place: r.place || "Reported location",
                    description: r.description || "",
                    when: r.when || r.createdAt
                };
            });
    }

    return {
        whenDB: whenDB, reportsToPoints: reportsToPoints,
        KEYS: KEYS, PUNE: PUNE, CATEGORIES: CATEGORIES, HELPLINES: HELPLINES,
        uid: uid, escapeHtml: escapeHtml, formatDate: formatDate, formatDateTime: formatDateTime,
        formatDuration: formatDuration, distanceKm: distanceKm, mapsLink: mapsLink,
        toast: toast, getLocation: getLocation, read: read, write: write,
        whenContacts: whenContacts,
        getReports: getReports, saveReports: saveReports,
        getTrips: getTrips, saveTrips: saveTrips,
        getAlerts: getAlerts, saveAlerts: saveAlerts,
        buildAlertMessage: buildAlertMessage, triggerSOS: triggerSOS,
        downloadCSV: downloadCSV
    };
})();
