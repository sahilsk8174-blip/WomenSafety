/* Active trip page: live tracking, route navigation, timer and safety check-in */

(function () {

    const CHECKIN_SECONDS = 60;
    const PLANNED_KEY = "safeher_planned_route";
    const ROUTERS = {
        walk: { gmode: "walking", servers: ["https://routing.openstreetmap.de/routed-foot/route/v1/driving/"] },
        bike: { gmode: "driving", servers: ["https://routing.openstreetmap.de/routed-car/route/v1/driving/", "https://router.project-osrm.org/route/v1/driving/"] },
        car:  { gmode: "driving", servers: ["https://routing.openstreetmap.de/routed-car/route/v1/driving/", "https://router.project-osrm.org/route/v1/driving/"] }
    };

    const startView = document.getElementById("startView");
    const activeView = document.getElementById("activeView");
    const timerCard = document.getElementById("timerCard");
    const navBanner = document.getElementById("navBanner");
    const navInstruction = document.getElementById("navInstruction");
    const navRemaining = document.getElementById("navRemaining");
    const navStepsWrap = document.getElementById("navStepsWrap");
    const navStepsEl = document.getElementById("navSteps");
    const gmapsNavBtn = document.getElementById("gmapsNavBtn");
    const recenterBtn = document.getElementById("recenterBtn");
    const checkinModal = new bootstrap.Modal(document.getElementById("checkinModal"));

    let trip = SafeHer.read(SafeHer.KEYS.activeTrip, null);
    let map = null, marker = null, destMarker = null, line = null, routeLine = null;
    let watchId = null, clock = null, checkinTimer = null;
    let checkinOpen = false;
    let fittedInitial = false;
    let routeRequested = false;
    let routeTriedWithGps = false;

    const params = new URLSearchParams(window.location.search);
    const savedPlanned = readRecentPlannedRoute(params.get("dest"));

    function readRecentPlannedRoute(destName) {
        const p = SafeHer.read(PLANNED_KEY, null);
        if (!p || !p.dest || !isFinite(Number(p.dest.lat)) || !isFinite(Number(p.dest.lng))) return null;
        if (Date.now() - (Number(p.ts) || 0) > 30 * 60 * 1000) return null;
        if (destName && p.dest.name && p.dest.name.toLowerCase() !== destName.toLowerCase()) return null;
        return p;
    }

    // ---------- Geocoding & Routing ----------
    async function geocodeDestination(text) {
        const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&q=" +
            encodeURIComponent(text);
        const res = await fetch(url);
        if (!res.ok) return null;
        const list = await res.json();
        if (!list || !list.length) return null;
        return { lat: parseFloat(list[0].lat), lng: parseFloat(list[0].lon), name: text };
    }

    function formatStep(step) {
        const m = step.maneuver || {};
        const type = m.type || "";
        const mod = m.modifier ? m.modifier.replace(/_/g, " ") : "";
        const street = step.name ? " on " + step.name : "";
        const dist = step.distance >= 1000
            ? (step.distance / 1000).toFixed(1) + " km"
            : Math.max(10, Math.round(step.distance || 0)) + " m";

        let action = "Continue";
        if (type === "depart") action = "Head " + (mod || "straight");
        else if (type === "arrive") return "Arrive at your destination";
        else if (type === "turn") action = "Turn " + (mod || "ahead");
        else if (type === "roundabout" || type === "rotary") action = "Take the roundabout" + (mod ? " (" + mod + ")" : "");
        else if (type === "new name" || type === "continue") action = "Continue " + (mod || "straight");
        else if (type === "fork") action = "Keep " + (mod || "straight") + " at fork";
        else if (type === "end of road") action = "Turn " + (mod || "ahead") + " at end of road";
        else if (mod) action = "Go " + mod;

        return action + street + " (" + dist + ")";
    }

    async function fetchRouteWithSteps(origin, dest, modeKey) {
        const cfg = ROUTERS[modeKey] || ROUTERS.walk;
        const coords = origin.lng + "," + origin.lat + ";" + dest.lng + "," + dest.lat;
        const query = "?overview=full&geometries=geojson&steps=true";

        for (let i = 0; i < cfg.servers.length; i++) {
            try {
                const res = await fetch(cfg.servers[i] + coords + query);
                if (!res.ok) continue;
                const data = await res.json();
                if (data.code === "Ok" && data.routes && data.routes.length) {
                    const r = data.routes[0];
                    const latlngs = r.geometry.coordinates.map(function (c) { return [c[1], c[0]]; });
                    const steps = [];
                    if (r.legs && r.legs[0] && Array.isArray(r.legs[0].steps)) {
                        r.legs[0].steps.forEach(function (s) {
                            const loc = s.maneuver && Array.isArray(s.maneuver.location)
                                ? [s.maneuver.location[1], s.maneuver.location[0]]
                                : null;
                            steps.push({ text: formatStep(s), loc: loc, distance: s.distance || 0 });
                        });
                    }
                    return { latlngs: latlngs, distance: r.distance, steps: steps };
                }
            } catch (err) { /* try fallback server */ }
        }
        return null;
    }

    function updateGoogleMapsButton() {
        if (!trip || !trip.destCoords) {
            gmapsNavBtn.hidden = true;
            return;
        }
        const cfg = ROUTERS[trip.mode] || ROUTERS.walk;
        const url = "https://www.google.com/maps/dir/?api=1&destination=" +
            trip.destCoords.lat.toFixed(6) + "," + trip.destCoords.lng.toFixed(6) +
            "&travelmode=" + cfg.gmode;
        gmapsNavBtn.href = url;
        gmapsNavBtn.hidden = false;
    }

    function drawPlannedRoute() {
        if (!map || !trip) return;

        if (trip.destCoords) {
            const dPos = [trip.destCoords.lat, trip.destCoords.lng];
            if (destMarker) destMarker.setLatLng(dPos);
            else {
                destMarker = L.circleMarker(dPos, {
                    radius: 9, color: "#ffffff", weight: 3,
                    fillColor: "#e5484d", fillOpacity: 1
                }).addTo(map).bindPopup("Destination: " + SafeHer.escapeHtml(trip.destination));
            }
            updateGoogleMapsButton();
        }

        if (Array.isArray(trip.plannedPath) && trip.plannedPath.length > 1) {
            if (routeLine) routeLine.setLatLngs(trip.plannedPath);
            else {
                routeLine = L.polyline(trip.plannedPath, {
                    color: "#4288e8", weight: 5, opacity: 0.78, dashArray: "8 8"
                }).addTo(map);
            }
            if (line) line.bringToFront();
        }
    }

    function renderSteps() {
        const steps = trip && Array.isArray(trip.steps) ? trip.steps : [];
        if (steps.length === 0) {
            navStepsWrap.hidden = true;
            return;
        }
        navStepsEl.innerHTML = steps.map(function (s) {
            return "<li>" + SafeHer.escapeHtml(s.text) + "</li>";
        }).join("");
        navStepsWrap.hidden = false;
    }

    function updateNavBanner(pos) {
        if (!trip) return;
        const hasDest = trip.destCoords && isFinite(trip.destCoords.lat) && isFinite(trip.destCoords.lng);
        if (!hasDest) {
            navBanner.hidden = true;
            return;
        }

        navBanner.hidden = false;
        let remText = "";
        if (pos) {
            const remKm = SafeHer.distanceKm(pos, [trip.destCoords.lat, trip.destCoords.lng]);
            remText = remKm < 1 ? Math.round(remKm * 1000) + " m left" : remKm.toFixed(1) + " km left";
            if (remKm <= 0.05) {
                navInstruction.innerHTML = '<i class="bi bi-check-circle-fill" style="color:#1b8a5a"></i> You are very close to ' + SafeHer.escapeHtml(trip.destination);
                navRemaining.textContent = remText;
                return;
            }
        }

        navRemaining.textContent = remText;

        const steps = Array.isArray(trip.steps) ? trip.steps : [];
        if (steps.length && pos) {
            // Find the nearest upcoming step within the route
            let bestIdx = 0;
            let bestDist = Infinity;
            steps.forEach(function (s, idx) {
                if (!s.loc) return;
                const d = SafeHer.distanceKm(pos, s.loc);
                if (d < bestDist) { bestDist = d; bestIdx = idx; }
            });
            const showIdx = (bestDist < 0.03 && bestIdx + 1 < steps.length) ? bestIdx + 1 : bestIdx;
            navInstruction.innerHTML = '<i class="bi bi-sign-turn-right-fill" style="color:#6d47d9"></i> ' + SafeHer.escapeHtml(steps[showIdx].text);
        } else if (steps.length) {
            navInstruction.innerHTML = '<i class="bi bi-sign-turn-right-fill" style="color:#6d47d9"></i> ' + SafeHer.escapeHtml(steps[0].text);
        } else if (Array.isArray(trip.plannedPath) && trip.plannedPath.length > 1) {
            navInstruction.innerHTML = '<i class="bi bi-signpost-split-fill" style="color:#6d47d9"></i> Follow the blue route to ' + SafeHer.escapeHtml(trip.destination);
        } else {
            navInstruction.innerHTML = '<i class="bi bi-compass" style="color:#6d47d9"></i> Preparing route to ' + SafeHer.escapeHtml(trip.destination) + '...';
        }
    }

    function fitRouteView(force) {
        if (!map || (fittedInitial && !force)) return;
        const layers = [];
        if (routeLine) layers.push(routeLine);
        if (line && trip && trip.path.length > 1) layers.push(line);
        if (marker) layers.push(marker);
        if (destMarker) layers.push(destMarker);

        if (layers.length >= 2 || (routeLine && layers.length >= 1)) {
            try {
                map.fitBounds(L.featureGroup(layers).getBounds(), { padding: [36, 36], maxZoom: 16 });
                fittedInitial = true;
            } catch (e) { /* ignore invalid bounds */ }
        } else if (marker) {
            map.setView(marker.getLatLng(), 16);
            fittedInitial = true;
        }
    }

    async function ensureNavigationRoute(originPos) {
        if (!trip || routeRequested) return;
        routeRequested = true;

        if (!trip.destCoords && trip.destination) {
            navBanner.hidden = false;
            navInstruction.innerHTML = '<i class="bi bi-compass" style="color:#6d47d9"></i> Finding ' + SafeHer.escapeHtml(trip.destination) + '...';
            try {
                const found = await geocodeDestination(trip.destination);
                if (found) {
                    trip.destCoords = { lat: found.lat, lng: found.lng };
                    save();
                    drawPlannedRoute();
                } else {
                    navInstruction.innerHTML = '<i class="bi bi-info-circle" style="color:#6d47d9"></i> Tracking your live GPS to ' + SafeHer.escapeHtml(trip.destination) + ' (could not locate destination on map).';
                    return;
                }
            } catch (e) {
                routeRequested = false;
                return;
            }
        }

        if (!trip.destCoords) return;

        // Fetch turn-by-turn steps if we have an origin and haven't loaded steps yet
        const start = originPos
            ? { lat: originPos[0], lng: originPos[1] }
            : (trip.plannedPath && trip.plannedPath.length
                ? { lat: trip.plannedPath[0][0], lng: trip.plannedPath[0][1] }
                : null);

        if (start && (!Array.isArray(trip.plannedPath) || trip.plannedPath.length < 2 || !Array.isArray(trip.steps) || trip.steps.length === 0)) {
            if (originPos) routeTriedWithGps = true;
            const routed = await fetchRouteWithSteps(start, trip.destCoords, trip.mode || "walk");
            if (routed && trip) {
                if (!Array.isArray(trip.plannedPath) || trip.plannedPath.length < 2) {
                    trip.plannedPath = routed.latlngs;
                }
                trip.steps = routed.steps;
                save();
                drawPlannedRoute();
                renderSteps();
                updateNavBanner(originPos || null);
                fitRouteView(false);
            }
        } else {
            drawPlannedRoute();
            renderSteps();
            updateNavBanner(originPos || null);
            fitRouteView(false);
        }
    }

    // ---------- Start ----------
    document.getElementById("startForm").addEventListener("submit", function (e) {
        e.preventDefault();

        const dest = document.getElementById("tripDest").value.trim();
        document.getElementById("destError").hidden = dest.length >= 2;
        if (dest.length < 2) return;

        const dlat = parseFloat(params.get("dlat"));
        const dlng = parseFloat(params.get("dlng"));
        const matchesSaved = savedPlanned && savedPlanned.dest &&
            savedPlanned.dest.name.toLowerCase() === dest.toLowerCase();

        const destCoords = matchesSaved
            ? { lat: Number(savedPlanned.dest.lat), lng: Number(savedPlanned.dest.lng) }
            : (!isNaN(dlat) && !isNaN(dlng) ? { lat: dlat, lng: dlng } : null);

        const plannedPath = matchesSaved && Array.isArray(savedPlanned.latlngs) ? savedPlanned.latlngs : [];
        const mode = matchesSaved ? (savedPlanned.mode || "walk") : (params.get("mode") || "walk");

        trip = {
            id: SafeHer.uid(),
            destination: dest,
            start: Date.now(),
            plannedMinutes: Number(document.getElementById("tripMinutes").value),
            distanceKm: 0,
            path: [],
            destCoords: destCoords,
            plannedPath: plannedPath,
            steps: [],
            mode: mode,
            notify: Array.from(document.querySelectorAll("#notifyList input:checked")).map(function (i) { return i.value; }),
            status: "active"
        };
        fittedInitial = false;
        routeRequested = false;
        routeTriedWithGps = false;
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
            note.innerHTML = '<i class="bi bi-info-circle"></i> You have no trusted contacts yet. <a href="../contacts.html">Add one</a> so we can send them an emergency alert.';
            return;
        }
        list.innerHTML = contacts.map(function (c) {
            return '<input type="checkbox" id="n-' + c.id + '" value="' + c.id + '" checked>' +
                   '<label for="n-' + c.id + '"><i class="bi bi-person"></i>' + SafeHer.escapeHtml(c.name) + '</label>';
        }).join("");
        note.innerHTML = '<i class="bi bi-info-circle"></i> If you tap "I need help" or miss the safety check, your ticked contacts get an alert (auto email if saved).';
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
            line = L.polyline(trip.path, { color: "#8b6cf0", weight: 5, opacity: 0.92 }).addTo(map);
        }
        setTimeout(function () {
            map.invalidateSize();
            drawPlannedRoute();
            renderSteps();
            fitRouteView(false);
        }, 120);

        const last = trip.path.length ? trip.path[trip.path.length - 1] : null;
        if (last) updateMarker(last);

        drawPlannedRoute();
        renderSteps();
        updateNavBanner(last);
        ensureNavigationRoute(last);

        startWatching();
        clock = setInterval(updateClock, 1000);
        updateClock();
    }

    function updateMarker(pos) {
        if (marker) marker.setLatLng(pos);
        else marker = L.marker(pos).addTo(map).bindPopup("You are here");
        if (!fittedInitial) fitRouteView(false);
    }

    recenterBtn.addEventListener("click", function () {
        fitRouteView(true);
    });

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
            updateNavBanner(pos);
            if (!routeTriedWithGps && (!trip.steps || trip.steps.length === 0)) {
                routeRequested = false;
                ensureNavigationRoute(pos);
            }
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

    // Records the alert, sends automatic email alerts, ends the trip and opens the emergency page.
    async function raiseAlert() {
        closeCheckin();
        const alert = await SafeHer.triggerSOS("trip", {
            destination: trip.destination,
            contactIds: trip.notify || []
        });
        const last = trip.path[trip.path.length - 1];

        const q = new URLSearchParams({
            auto: "trip",
            dest: trip.destination,
            to: (trip.notify || []).join(",")
        });
        if (alert.lat !== null) { q.set("lat", alert.lat); q.set("lng", alert.lng); }
        else if (last) { q.set("lat", last[0]); q.set("lng", last[1]); }
        if (alert.emailStatus && alert.emailStatus.message) {
            q.set("emailOk", alert.emailStatus.ok ? "1" : "0");
            q.set("emailMsg", alert.emailStatus.message);
        }

        finishTrip("sos", "../emergency/emergency-alert.html?" + q.toString());
    }

    document.getElementById("imSafeBtn").addEventListener("click", function () {
        closeCheckin();
        trip.plannedMinutes += 10;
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
        localStorage.removeItem(PLANNED_KEY);
        trip = null;

        setTimeout(function () { window.location.href = redirectTo || "../history/trip-history.html"; }, redirectTo ? 100 : 1200);
    }

    // ---------- Prefill from the Safe Route page (?dest=...&min=...) ----------
    if (params.get("dest")) document.getElementById("tripDest").value = params.get("dest");
    if (params.get("min")) {
        const wanted = Number(params.get("min"));
        const select = document.getElementById("tripMinutes");
        const options = Array.from(select.options).map(function (o) { return Number(o.value); });
        const match = options.find(function (v) { return v >= wanted; }) || options[options.length - 1];
        select.value = String(match);
    }
    if (savedPlanned || (params.get("dlat") && params.get("dlng"))) {
        const note = document.getElementById("routeLoadedNote");
        if (note) note.hidden = false;
    }

    // ---------- Resume after refresh ----------
    if (trip && trip.status === "active") showActive();
})();
