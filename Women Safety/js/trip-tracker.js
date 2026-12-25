/* Active trip page: live tracking, timer and safety check-in */

(function () {

    const CHECKIN_SECONDS = 60;

    const startView = document.getElementById("startView");
    const activeView = document.getElementById("activeView");
    const timerCard = document.getElementById("timerCard");
    const checkinModal = new bootstrap.Modal(document.getElementById("checkinModal"));

    let trip = SafeHer.read(SafeHer.KEYS.activeTrip, null);
    let map = null, marker = null, line = null;
    let watchId = null, clock = null, checkinTimer = null;
    let checkinOpen = false;

    // ---------- Start ----------
    document.getElementById("startForm").addEventListener("submit", function (e) {
        e.preventDefault();

        const dest = document.getElementById("tripDest").value.trim();
        document.getElementById("destError").hidden = dest.length >= 2;
        if (dest.length < 2) return;

        trip = {
            id: SafeHer.uid(),
            destination: dest,
            start: Date.now(),
            plannedMinutes: Number(document.getElementById("tripMinutes").value),
            distanceKm: 0,
            path: [],
            notify: Array.from(document.querySelectorAll("#notifyList input:checked")).map(function (i) { return i.value; }),
            status: "active"
        };
        save();
        showActive();
    });

    function save() { SafeHer.write(SafeHer.KEYS.activeTrip, trip); }

    // ---------- Who to alert ----------
    function renderNotifyList(contacts) {
        const list = document.getElementById("notifyList");
        const note = document.getElementById("notifyNote");

        if (contacts.length === 0) {
            list.innerHTML = "";
            note.innerHTML = '<i class="bi bi-info-circle"></i> You have no trusted contacts yet. <a href="../contacts.html">Add one</a> so we can prepare an emergency message for them.';
            return;
        }
        list.innerHTML = contacts.map(function (c) {
            return '<input type="checkbox" id="n-' + c.id + '" value="' + c.id + '" checked>' +
                   '<label for="n-' + c.id + '"><i class="bi bi-person"></i>' + SafeHer.escapeHtml(c.name) + '</label>';
        }).join("");
        note.innerHTML = '<i class="bi bi-info-circle"></i> If you tap "I need help" or do not answer the safety check, you will get a ready-made message to send to the people ticked here.';
    }

    document.getElementById("notifyNote").textContent = "Loading your contacts...";
    SafeHer.whenContacts(function (store) {
        store.list().then(renderNotifyList).catch(function () { renderNotifyList([]); });
    });

    // ---------- Active view ----------
    function showActive() {
        startView.hidden = true;
        activeView.hidden = false;

        document.getElementById("destName").textContent = trip.destination;
        document.getElementById("statPlanned").textContent = trip.plannedMinutes + " min";

        if (!map) {
            map = L.map("tripMap").setView(SafeHer.PUNE, 13);
            L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
                attribution: "&copy; OpenStreetMap contributors", maxZoom: 19
            }).addTo(map);
            line = L.polyline(trip.path, { color: "#8b6cf0", weight: 5, opacity: .85 }).addTo(map);
        }
        setTimeout(function () { map.invalidateSize(); }, 100);

        if (trip.path.length) {
            const last = trip.path[trip.path.length - 1];
            updateMarker(last);
        }

        startWatching();
        clock = setInterval(updateClock, 1000);
        updateClock();
    }

    function updateMarker(pos) {
        if (marker) marker.setLatLng(pos);
        else marker = L.marker(pos).addTo(map).bindPopup("You are here");
        map.setView(pos, Math.max(map.getZoom(), 16));
    }

    // ---------- GPS ----------
    function startWatching() {
        const status = document.getElementById("gpsStatus");

        if (!navigator.geolocation) {
            status.textContent = "GPS is not supported on this device.";
            return;
        }

        watchId = navigator.geolocation.watchPosition(function (position) {
            const pos = [position.coords.latitude, position.coords.longitude];
            const last = trip.path[trip.path.length - 1];

            // ignore tiny jumps (GPS noise) under 5 metres
            if (!last || SafeHer.distanceKm(last, pos) > 0.005) {
                if (last) trip.distanceKm += SafeHer.distanceKm(last, pos);
                trip.path.push(pos);
                line.setLatLngs(trip.path);
                save();
            }

            updateMarker(pos);
            status.textContent = "GPS active (accuracy about " + Math.round(position.coords.accuracy) + " m)";
            document.getElementById("statDistance").textContent = trip.distanceKm.toFixed(2) + " km";

        }, function (err) {
            status.textContent = err.code === 1
                ? "Location permission denied. Allow location to track your trip."
                : "Waiting for a GPS signal...";
        }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    }

    // ---------- Timer ----------
    function updateClock() {
        const elapsed = (Date.now() - trip.start) / 1000;
        const planned = trip.plannedMinutes * 60;
        const remaining = planned - elapsed;

        document.getElementById("statElapsed").textContent = SafeHer.formatDuration(elapsed);
        document.getElementById("statDistance").textContent = trip.distanceKm.toFixed(2) + " km";
        document.getElementById("progressFill").style.width = Math.min(elapsed / planned * 100, 100) + "%";

        if (remaining > 0) {
            timerCard.classList.remove("late");
            document.getElementById("timerBig").textContent = SafeHer.formatDuration(remaining);
            document.getElementById("timerLabel").textContent = "Time remaining";
        } else {
            timerCard.classList.add("late");
            document.getElementById("timerBig").textContent = "+" + SafeHer.formatDuration(-remaining);
            document.getElementById("timerLabel").textContent = "Over the planned time";
            if (!checkinOpen) openCheckin();
        }
    }

    // ---------- Safety check-in ----------
    function openCheckin() {
        checkinOpen = true;
        let seconds = CHECKIN_SECONDS;
        const counter = document.getElementById("checkinCount");
        counter.textContent = seconds;
        checkinModal.show();
        if (navigator.vibrate) navigator.vibrate([300, 150, 300]);

        checkinTimer = setInterval(function () {
            seconds--;
            counter.textContent = seconds;
            if (seconds <= 0) {
                clearInterval(checkinTimer);
                raiseAlert();
            }
        }, 1000);
    }

    function closeCheckin() {
        clearInterval(checkinTimer);
        checkinModal.hide();
    }

    // Records the alert, ends the trip and opens the emergency page with the
    // message already written for the contacts chosen at the start of the trip.
    async function raiseAlert() {
        closeCheckin();
        const alert = await SafeHer.triggerSOS("trip", {
            destination: trip.destination,
            contactIds: trip.notify || []
        });
        const last = trip.path[trip.path.length - 1];

        const params = new URLSearchParams({
            auto: "trip",
            dest: trip.destination,
            to: (trip.notify || []).join(",")
        });
        if (alert.lat !== null) { params.set("lat", alert.lat); params.set("lng", alert.lng); }
        else if (last) { params.set("lat", last[0]); params.set("lng", last[1]); }
        if (alert.emailStatus && alert.emailStatus.message) {
            params.set("emailOk", alert.emailStatus.ok ? "1" : "0");
            params.set("emailMsg", alert.emailStatus.message);
        }

        finishTrip("sos", "../emergency/emergency-alert.html?" + params.toString());
    }

    document.getElementById("imSafeBtn").addEventListener("click", function () {
        closeCheckin();
        trip.plannedMinutes += 10;       // give another 10 minutes
        save();
        document.getElementById("statPlanned").textContent = trip.plannedMinutes + " min";
        checkinOpen = false;
        SafeHer.toast("Thanks for confirming. 10 minutes added.", "success");
    });

    document.getElementById("needHelpBtn").addEventListener("click", raiseAlert);

    // ---------- Buttons ----------
    document.getElementById("arrivedBtn").addEventListener("click", function () {
        finishTrip("completed");
        SafeHer.toast("Great! Your trip was saved to history.", "success");
    });

    document.getElementById("extendBtn").addEventListener("click", function () {
        trip.plannedMinutes += 10;
        save();
        document.getElementById("statPlanned").textContent = trip.plannedMinutes + " min";
        SafeHer.toast("Added 10 minutes.", "info");
    });

    document.getElementById("shareBtn").addEventListener("click", function () {
        const last = trip.path[trip.path.length - 1];
        const text = "I'm travelling to " + trip.destination + ". " +
            (last ? "My location: " + SafeHer.mapsLink(last[0], last[1]) : "Location not available yet.");

        if (navigator.share) {
            navigator.share({ title: "My trip", text: text }).catch(function () {});
        } else if (navigator.clipboard) {
            navigator.clipboard.writeText(text).then(function () {
                SafeHer.toast("Location message copied. Paste it in a chat.", "success");
            });
        }
    });

    // ---------- Finish ----------
    function finishTrip(status, redirectTo) {
        if (watchId !== null) navigator.geolocation.clearWatch(watchId);
        clearInterval(clock);
        clearInterval(checkinTimer);
        checkinOpen = false;

        const trips = SafeHer.getTrips();
        trips.unshift({
            id: trip.id,
            destination: trip.destination,
            start: trip.start,
            end: Date.now(),
            plannedMinutes: trip.plannedMinutes,
            distanceKm: +trip.distanceKm.toFixed(2),
            status: status
        });
        SafeHer.saveTrips(trips);

        localStorage.removeItem(SafeHer.KEYS.activeTrip);
        trip = null;

        setTimeout(function () { window.location.href = redirectTo || "../history/trip-history.html"; }, redirectTo ? 100 : 1200);
    }

    // ---------- Prefill from the Safe Route page (?dest=...&min=...) ----------
    const params = new URLSearchParams(window.location.search);
    if (params.get("dest")) document.getElementById("tripDest").value = params.get("dest");
    if (params.get("min")) {
        const wanted = Number(params.get("min"));
        const select = document.getElementById("tripMinutes");
        const options = Array.from(select.options).map(function (o) { return Number(o.value); });
        const match = options.find(function (v) { return v >= wanted; }) || options[options.length - 1];
        select.value = String(match);
    }

    // ---------- Resume after refresh ----------
    if (trip && trip.status === "active") showActive();
})();
