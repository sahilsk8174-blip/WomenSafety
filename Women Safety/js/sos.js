/* Emergency alert page – hold-to-activate SOS */

(function () {

    const HOLD_MS = 3000;
    const CIRCUMFERENCE = 553;   // 2 * PI * 88

    const button = document.getElementById("sosButton");
    const progress = document.getElementById("sosProgress");
    const stateIdle = document.getElementById("stateIdle");
    const stateCountdown = document.getElementById("stateCountdown");
    const stateSent = document.getElementById("stateSent");
    const countNumber = document.getElementById("countNumber");

    let holdStart = 0;
    let rafId = null;
    let countdownTimer = null;
    let lastMessage = "";

    // ---------- Hold to activate ----------
    function setProgress(fraction) {
        progress.style.strokeDashoffset = CIRCUMFERENCE * (1 - fraction);
    }

    function tick() {
        const fraction = Math.min((performance.now() - holdStart) / HOLD_MS, 1);
        setProgress(fraction);

        if (fraction >= 1) {
            stopHold();
            if (navigator.vibrate) navigator.vibrate(200);
            startCountdown();
            return;
        }
        rafId = requestAnimationFrame(tick);
    }

    function startHold() {
        if (rafId) return;
        holdStart = performance.now();
        button.classList.add("holding");
        button.classList.remove("idle");
        rafId = requestAnimationFrame(tick);
    }

    function stopHold() {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = null;
        button.classList.remove("holding");
        button.classList.add("idle");
        setProgress(0);
    }

    button.addEventListener("pointerdown", function (e) { e.preventDefault(); startHold(); });
    ["pointerup", "pointerleave", "pointercancel"].forEach(function (name) {
        button.addEventListener(name, stopHold);
    });
    button.addEventListener("contextmenu", function (e) { e.preventDefault(); });

    button.addEventListener("keydown", function (e) {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            startHold();
        }
    });
    button.addEventListener("keyup", function (e) {
        if (e.key === " " || e.key === "Enter") stopHold();
    });

    // ---------- Countdown with cancel ----------
    function show(which) {
        stateIdle.hidden = which !== "idle";
        stateCountdown.hidden = which !== "countdown";
        stateSent.hidden = which !== "sent";
    }

    function startCountdown() {
        let seconds = 5;
        countNumber.textContent = seconds;
        show("countdown");

        countdownTimer = setInterval(function () {
            seconds--;
            countNumber.textContent = seconds;
            if (seconds <= 0) {
                clearInterval(countdownTimer);
                sendAlert();
            }
        }, 1000);
    }

    document.getElementById("cancelBtn").addEventListener("click", function () {
        clearInterval(countdownTimer);
        show("idle");
        SafeHer.toast("Alert cancelled.", "info");
    });

    // ---------- Alert ----------
    function showEmailStatus(status) {
        const el = document.getElementById("emailStatus");
        if (!el) return;
        if (!status || !status.message) { el.textContent = ""; return; }
        el.innerHTML = (status.ok
            ? '<i class="bi bi-envelope-check-fill" style="color:#1b8a5a"></i> '
            : '<i class="bi bi-exclamation-circle-fill" style="color:#c93d3d"></i> ') +
            SafeHer.escapeHtml(status.message);
        el.style.color = status.ok ? "#1b8a5a" : "#b03232";
    }

    async function sendAlert() {
        show("sent");
        document.getElementById("sentLocation").textContent = "Getting your location...";
        showEmailStatus({ ok: true, message: "Sending email alerts to your trusted contacts..." });

        const extraInput = document.getElementById("extraEmail");
        const extraRaw = extraInput ? extraInput.value.trim() : "";
        const extraEmails = extraRaw && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(extraRaw) ? [extraRaw] : [];
        if (extraRaw && extraEmails.length === 0) {
            SafeHer.toast("Extra email address looked invalid and was skipped.", "info");
        }

        const alert = await SafeHer.triggerSOS("button", { extraEmails: extraEmails });
        const coords = alert.lat !== null ? { lat: alert.lat, lng: alert.lng } : null;

        lastMessage = SafeHer.buildAlertMessage(coords);
        document.getElementById("alertMessage").textContent = lastMessage;

        document.getElementById("sentLocation").textContent = coords
            ? "Your location was recorded (accuracy about " + alert.accuracy + " m)."
            : "Your alert was recorded, but your location could not be detected.";

        showEmailStatus(alert.emailStatus);

        renderContacts();
        renderRecent();
        if (navigator.vibrate) navigator.vibrate([150, 80, 150]);
    }

    document.getElementById("copyBtn").addEventListener("click", function () {
        if (!navigator.clipboard) { SafeHer.toast("Copy is not supported here.", "error"); return; }
        navigator.clipboard.writeText(lastMessage).then(function () {
            SafeHer.toast("Message copied.", "success");
        });
    });

    document.getElementById("shareBtn").addEventListener("click", function () {
        if (navigator.share) {
            navigator.share({ title: "Emergency", text: lastMessage }).catch(function () {});
        } else {
            SafeHer.toast("Sharing is not supported on this device. Use Copy instead.", "info");
        }
    });

    document.getElementById("resetBtn").addEventListener("click", function () {
        show("idle");
    });

    // ---------- Lists ----------
    function toWhatsAppNumber(phone) {
        const digits = phone.replace(/\D/g, "");
        return digits.length === 10 ? "91" + digits : digits;
    }

    function renderHelplines() {
        const list = document.getElementById("helplineList");
        list.innerHTML = SafeHer.HELPLINES.map(function (h) {
            return '<div class="helpline-item">' +
                '<div class="helpline-number">' + h.number + '</div>' +
                '<div class="item-body"><h6>' + SafeHer.escapeHtml(h.name) + '</h6><p>' + SafeHer.escapeHtml(h.note) + '</p></div>' +
                '<div class="item-actions"><a class="icon-btn call" href="tel:' + h.number + '" aria-label="Call ' + h.number + '"><i class="bi bi-telephone-fill"></i></a></div>' +
            '</div>';
        }).join("");
    }

    let contactsCache = [];
    let contactsLoaded = false;
    let contactsError = false;

    function renderContacts() {
        const list = document.getElementById("contactList");
        if (!contactsLoaded) {
            list.innerHTML = '<p class="form-note" style="margin:0">Loading your contacts...</p>';
            return;
        }
        if (contactsError) {
            list.innerHTML = '<p class="form-note text-danger" style="margin:0"><i class="bi bi-exclamation-circle"></i> Could not load your trusted contacts. Check your internet and refresh.</p>';
            return;
        }
        let contacts = contactsCache.slice();
        if (onlyContactIds) {
            contacts = contacts.filter(function (c) { return onlyContactIds.indexOf(String(c.id)) > -1; });
        }

        if (contacts.length === 0) {
            list.innerHTML = '<div class="empty-state" style="padding:18px 0 4px">' +
                '<p>You have not added any trusted contacts yet.</p>' +
                '<a class="primary-btn btn-sm" href="../contacts.html"><i class="bi bi-plus-lg"></i> Add a contact</a></div>';
            return;
        }

        const body = encodeURIComponent(lastMessage || SafeHer.buildAlertMessage(null));

        list.innerHTML = contacts.map(function (c) {
            const phone = c.phone.replace(/[^\d+]/g, "");
            return '<div class="quick-contact">' +
                '<div class="avatar">' + SafeHer.escapeHtml(c.name.charAt(0).toUpperCase()) + '</div>' +
                '<div class="item-body"><h6>' + SafeHer.escapeHtml(c.name) + '</h6><p>' + SafeHer.escapeHtml(c.relation) + (c.email ? ' · <i class="bi bi-envelope"></i> Auto email on' : '') + '</p></div>' +
                '<div class="item-actions">' +
                    '<a class="icon-btn call" href="tel:' + phone + '" aria-label="Call ' + SafeHer.escapeHtml(c.name) + '"><i class="bi bi-telephone-fill"></i></a>' +
                    '<a class="icon-btn" href="sms:' + phone + '?body=' + body + '" aria-label="SMS ' + SafeHer.escapeHtml(c.name) + '"><i class="bi bi-chat-dots"></i></a>' +
                    '<a class="icon-btn" target="_blank" rel="noopener" href="https://wa.me/' + toWhatsAppNumber(c.phone) + '?text=' + body + '" aria-label="WhatsApp ' + SafeHer.escapeHtml(c.name) + '"><i class="bi bi-whatsapp"></i></a>' +
                '</div></div>';
        }).join("");
    }

    function renderRecent() {
        const box = document.getElementById("recentAlerts");
        const alerts = SafeHer.getAlerts().slice(0, 4);

        if (alerts.length === 0) {
            box.innerHTML = '<p class="form-note" style="margin:0">No alerts yet. That is a good thing.</p>';
            return;
        }

        const sourceText = { button: "SOS button", calculator: "Disguised calculator", trip: "Trip check-in" };

        box.innerHTML = alerts.map(function (a) {
            return '<div class="recent-alert"><i class="bi bi-exclamation-circle-fill"></i>' +
                '<div class="item-body"><strong>' + (sourceText[a.source] || "Alert") + '</strong>' +
                '<div class="cell-sub">' + SafeHer.formatDateTime(a.ts) + '</div></div>' +
                (a.lat !== null ? '<a class="ghost-btn btn-sm" target="_blank" rel="noopener" href="' + SafeHer.mapsLink(a.lat, a.lng) + '">Map</a>' : "") +
                '</div>';
        }).join("");
    }

    // ---------- Opened from a trip ("I need help" / no answer to the safety check) ----------
    // The alert was already recorded by the trip page. Here we only show the
    // ready-made message and the buttons to send it.
    const params = new URLSearchParams(window.location.search);
    const onlyContactIds = params.get("to") ? params.get("to").split(",") : null;

    function showTripAlert() {
        const lat = parseFloat(params.get("lat"));
        const lng = parseFloat(params.get("lng"));
        const coords = isNaN(lat) || isNaN(lng) ? null : { lat: lat, lng: lng };

        show("sent");
        lastMessage = SafeHer.buildAlertMessage(coords, { destination: params.get("dest") });
        document.getElementById("alertMessage").textContent = lastMessage;
        document.getElementById("sentLocation").textContent =
            "Your trip alert was recorded. You can also call or message your contacts below.";
        if (params.get("emailMsg")) {
            showEmailStatus({ ok: params.get("emailOk") === "1", message: params.get("emailMsg") });
        }
        renderContacts();
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    }

    renderHelplines();
    renderContacts();
    renderRecent();

    SafeHer.whenContacts(function (store) {
        store.list().then(function (list) { contactsCache = list; contactsError = false; })
            .catch(function () { contactsCache = []; contactsError = true; })
            .then(function () { contactsLoaded = true; renderContacts(); });
    });

    if (params.get("auto") === "trip") {
        // wait a moment so the logged-in name can go into the message
        document.addEventListener("safeher-auth-ready", showTripAlert, { once: true });
        setTimeout(function () { if (stateSent.hidden) showTripAlert(); }, 1500);
    }
})();
