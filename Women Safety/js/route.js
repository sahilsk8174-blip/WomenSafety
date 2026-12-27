/* Safe Route page
   - geocodes the two places (OpenStreetMap Nominatim)
   - asks a free routing server for the route and alternatives
   - scores every route using nearby safety points (submitted user reports)
   Needs: map.js (creates window.safeHerMap) and main.js (SafeHer helpers). */

(function () {

    const map = window.safeHerMap;

    // ---------- Elements ----------
    const routeForm = document.getElementById("routeForm");
    const startInput = document.getElementById("startLocation");
    const destInput = document.getElementById("destinationLocation");
    const routeMessage = document.getElementById("routeMessage");
    const placeholder = document.querySelector(".route-placeholder");
    const submitBtn = routeForm.querySelector(".find-route-btn");

    const resultsBox = document.createElement("div");
    resultsBox.id = "routeResults";
    placeholder.parentNode.insertBefore(resultsBox, placeholder);

    let safetyPoints = [];
    let routeLines = [];
    let markers = [];
    let routes = [];
    let selectedStart = null;
    let selectedDest = null;
    let selectedModeKey = "walk";
    let reportLayer = L.layerGroup().addTo(map);
    let pointsError = "";

    function severityColor(s) {
        return ["#4ade9a", "#a3d95b", "#f5d64e", "#f59e42", "#e5484d"][Math.max(0, Math.min(4, s - 1))];
    }

    function drawReportMarkers() {
        reportLayer.clearLayers();
        safetyPoints.forEach(function (pt) {
            const cat = SafeHer.CATEGORIES[pt.category] || SafeHer.CATEGORIES.other;
            const popup =
                '<div style="font-size:12px;line-height:1.45;max-width:220px">' +
                '<strong>' + SafeHer.escapeHtml(cat.label) + '</strong><br>' +
                '<span>' + SafeHer.escapeHtml(pt.place) + '</span><br>' +
                '<span>Severity: <strong>' + pt.severity + '/5</strong></span>' +
                (pt.when ? '<br><span style="color:#666">' + SafeHer.escapeHtml(SafeHer.formatDate(pt.when)) + '</span>' : '') +
                (pt.description ? '<div style="margin-top:5px;color:#444">' + SafeHer.escapeHtml(pt.description) + '</div>' : '') +
                '</div>';

            L.circleMarker([pt.lat, pt.lng], {
                radius: 6 + pt.severity,
                color: "#ffffff",
                weight: 2,
                fillColor: severityColor(pt.severity),
                fillOpacity: 0.9
            }).bindPopup(popup).addTo(reportLayer);
        });
    }

    const COLORS = { fast: "#4288e8", safe: "#2eaf7d", alt: "#8d8aa0" };
    // Distance and the road geometry come from the routing server.
    // The TIME is worked out here from the distance and a typical city speed,
    // because free routing servers assume empty roads and no traffic.
    // Change kmh to tune the estimates for your city.
    const MODES = {
        walk: { label: "walking", kmh: 4.8, servers: ["https://routing.openstreetmap.de/routed-foot/route/v1/driving/"] },
        bike: { label: "bike / scooter", kmh: 22, servers: ["https://routing.openstreetmap.de/routed-car/route/v1/driving/", "https://router.project-osrm.org/route/v1/driving/"] },
        car:  { label: "car / auto", kmh: 18, servers: ["https://routing.openstreetmap.de/routed-car/route/v1/driving/", "https://router.project-osrm.org/route/v1/driving/"] }
    };
    let currentMode = MODES.walk;

    function showMessage(text, type) {
        routeMessage.textContent = text;
        routeMessage.className = "route-message visible " + type;
    }

    function clearMessage() { routeMessage.className = "route-message"; }

    // ---------- Geocoding ----------
    function parseLatLng(text) {
        const m = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
        if (!m) return null;
        const lat = parseFloat(m[1]), lng = parseFloat(m[2]);
        if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
        return { lat: lat, lng: lng, name: "Current location" };
    }

    async function geocode(text) {
        const direct = parseLatLng(text);
        if (direct) return direct;

        // viewbox gives Pune a small priority but does not block other places
        const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in" +
            "&viewbox=73.55,18.75,74.15,18.30&q=" + encodeURIComponent(text);

        const response = await fetch(url);
        if (!response.ok) throw new Error("Place search failed. Please try again.");
        const results = await response.json();
        if (!results.length) throw new Error('Could not find "' + text + '". Try adding the area or city name.');

        return { lat: parseFloat(results[0].lat), lng: parseFloat(results[0].lon), name: text };
    }

    // ---------- Routing ----------
    async function fetchRoutes(a, b, servers) {
        const coords = a.lng + "," + a.lat + ";" + b.lng + "," + b.lat;
        const query = "?alternatives=true&overview=full&geometries=geojson";

        for (let i = 0; i < servers.length; i++) {
            try {
                const response = await fetch(servers[i] + coords + query);
                if (!response.ok) continue;
                const data = await response.json();
                if (data.code === "Ok" && data.routes && data.routes.length) return data.routes;
            } catch (error) { /* try the next server */ }
        }
        throw new Error("No route could be found. Check both places and your internet connection.");
    }

    // ---------- Safety scoring ----------
    // distance in metres from point p to segment a-b (small-area flat approximation)
    function distanceToSegment(p, a, b) {
        const k = Math.cos(p[0] * Math.PI / 180);
        const toXY = function (q) { return [(q[1] - p[1]) * 111320 * k, (q[0] - p[0]) * 110540]; };
        const A = toXY(a), B = toXY(b);
        const dx = B[0] - A[0], dy = B[1] - A[1];
        const len2 = dx * dx + dy * dy;
        let t = len2 ? ((-A[0]) * dx + (-A[1]) * dy) / len2 : 0;
        t = Math.max(0, Math.min(1, t));
        return Math.hypot(A[0] + t * dx, A[1] + t * dy);
    }

    function scoreRoute(latlngs, km) {
        const RADIUS = 150;
        const points = safetyPoints;
        let risk = 0;
        let nearby = 0;

        points.forEach(function (pt) {
            const p = [pt.lat, pt.lng];
            let best = Infinity;
            for (let i = 0; i < latlngs.length - 1; i++) {
                // quick reject: point is more than ~330 m outside this segment's bounding box
                const a = latlngs[i], b = latlngs[i + 1];
                if (p[0] > Math.max(a[0], b[0]) + 0.003 || p[0] < Math.min(a[0], b[0]) - 0.003 ||
                    p[1] > Math.max(a[1], b[1]) + 0.003 || p[1] < Math.min(a[1], b[1]) - 0.003) continue;
                const d = distanceToSegment(p, latlngs[i], latlngs[i + 1]);
                if (d < best) best = d;
            }
            if (best < RADIUS) {
                risk += pt.severity * (1 - best / RADIUS);
                nearby++;
            }
        });

        const perKm = risk / Math.max(km, 0.2);
        return { score: Math.round(100 / (1 + perKm / 5)), nearby: nearby };
    }

    // ---------- Map drawing ----------
    function clearMap() {
        routeLines.forEach(function (l) { map.removeLayer(l); });
        markers.forEach(function (m) { map.removeLayer(m); });
        routeLines = [];
        markers = [];
    }

    function savePlannedRoute(index) {
        const r = routes[index];
        if (!r || !selectedDest) return;
        SafeHer.write("safeher_planned_route", {
            start: selectedStart,
            dest: selectedDest,
            mode: selectedModeKey,
            distance: r.distance,
            duration: r.duration,
            latlngs: r.latlngs,
            ts: Date.now()
        });
        const link = document.getElementById("startTripLink");
        if (link) {
            const q = new URLSearchParams({
                dest: selectedDest.name,
                min: String(Math.ceil(r.duration / 60 * 1.3)),
                dlat: selectedDest.lat.toFixed(6),
                dlng: selectedDest.lng.toFixed(6),
                mode: selectedModeKey
            });
            link.href = "active-trip.html?" + q.toString();
        }
    }

    function highlight(index) {
        routes.forEach(function (r, i) {
            const selected = i === index;
            routeLines[i].setStyle({ weight: selected ? 7 : 4, opacity: selected ? 0.95 : 0.55 });
            if (selected) routeLines[i].bringToFront();
        });

        resultsBox.querySelectorAll(".route-card").forEach(function (card, i) {
            card.classList.toggle("selected", i === index);
        });
        savePlannedRoute(index);
    }

    // ---------- Results ----------
    function labelRoutes(list) {
        let fastest = 0, safest = 0;
        list.forEach(function (r, i) {
            if (r.duration < list[fastest].duration) fastest = i;
            if (r.score > list[safest].score) safest = i;
        });
        list.forEach(function (r, i) {
            if (i === fastest && i === safest) r.tag = "both";
            else if (i === fastest) r.tag = "fast";
            else if (i === safest) r.tag = "safe";
            else r.tag = "alt";
        });
    }

    function renderResults(destination) {
        const tagText = { both: "Fastest and safest", fast: "Fastest", safe: "Safer route", alt: "Alternative" };
        const tagClass = { both: "safe", fast: "fast", safe: "safe", alt: "alt" };

        const noData = safetyPoints.length === 0;
        resultsBox.className = "route-results";
        resultsBox.innerHTML = routes.map(function (r, i) {
            const mins = Math.max(1, Math.round(r.duration / 60));
            const scoreClass = r.score >= 70 ? "score-good" : r.score >= 40 ? "score-mid" : "score-bad";
            const note = pointsError
                ? "Could not load community reports right now (" + SafeHer.escapeHtml(pointsError) + ")."
                : noData
                ? "No safety reports exist for this area yet, so the safety score is not meaningful."
                : r.nearby === 0
                ? "No reported incidents within 150 m of this route."
                : r.nearby + " reported incident" + (r.nearby === 1 ? "" : "s") + " within 150 m of this route.";

            return '<button type="button" class="route-card" data-index="' + i + '">' +
                '<div class="rc-top"><span class="rc-tag ' + tagClass[r.tag] + '">' + tagText[r.tag] + '</span>' +
                '<span class="rc-score ' + scoreClass + '"><i class="bi bi-shield-check"></i> ' + r.score + '/100</span></div>' +
                '<div class="rc-meta"><span><i class="bi bi-clock"></i> ' + mins + ' min</span>' +
                '<span><i class="bi bi-rulers"></i> ' + (r.distance / 1000).toFixed(1) + ' km</span></div>' +
                '<div class="rc-note">' + note + '</div></button>';
        }).join("") +
        '<p class="form-note" style="margin:2px 2px 8px">Times are estimates for ' + currentMode.label + ' (about ' + currentMode.kmh + ' km/h). They do not include live traffic or waiting at signals.</p>' +
        '<a class="find-route-btn" style="text-decoration:none;margin-top:4px" id="startTripLink" href="active-trip.html?dest=' +
            encodeURIComponent(destination) + '&min=' + Math.ceil(routes[0].duration / 60 * 1.3) + '">' +
            '<i class="bi bi-play-fill"></i> Start a trip to this place</a>';

        resultsBox.querySelectorAll(".route-card").forEach(function (card) {
            card.addEventListener("click", function () { highlight(Number(card.dataset.index)); });
        });
    }

    // community reports used for the safety score & shown on the map
    function waitForDB(timeoutMs) {
        return new Promise(function (resolve) {
            if (window.SafeHerReports) { resolve(window.SafeHerReports); return; }
            let done = false;
            const finish = function (store) {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve(store || null);
            };
            const timer = setTimeout(function () { finish(null); }, timeoutMs || 6000);
            document.addEventListener("safeher-db-ready", function () { finish(window.SafeHerReports); }, { once: true });
        });
    }

    async function loadPoints() {
        const store = await waitForDB(6000);
        if (!store) {
            pointsError = "database still connecting";
            return;
        }
        try {
            const list = await store.all();
            safetyPoints = SafeHer.reportsToPoints(list);
            pointsError = "";
            drawReportMarkers();
        } catch (error) {
            safetyPoints = [];
            pointsError = error && error.code ? error.code : "load failed";
            drawReportMarkers();
            SafeHer.toast(
                pointsError === "permission-denied"
                    ? "Firestore blocked reading shared reports (check published Firestore rules)."
                    : "Could not load community safety reports.",
                "error"
            );
        }
    }

    // Show all community reports on the map right away
    loadPoints();

    // ---------- Form ----------
    routeForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const start = startInput.value.trim();
        const destination = destInput.value.trim();
        clearMessage();

        if (!start) { showMessage("Please enter a starting location or use your current location.", "error"); startInput.focus(); return; }
        if (!destination) { showMessage("Please enter your destination.", "error"); destInput.focus(); return; }
        if (start.toLowerCase() === destination.toLowerCase()) { showMessage("Starting point and destination cannot be the same.", "error"); return; }

        submitBtn.disabled = true;
        placeholder.hidden = true;
        resultsBox.className = "route-loading";
        resultsBox.innerHTML = '<div class="spinner-border spinner-border-sm me-2" role="status"></div>Finding routes...';

        try {
            await loadPoints();
            const a = await geocode(start);
            const b = await geocode(destination);
            selectedStart = a;
            selectedDest = b;
            selectedModeKey = document.querySelector('input[name="travelMode"]:checked').value || "walk";
            currentMode = MODES[selectedModeKey] || MODES.walk;
            const found = await fetchRoutes(a, b, currentMode.servers);

            routes = found.slice(0, 3).map(function (r) {
                const latlngs = r.geometry.coordinates.map(function (c) { return [c[1], c[0]]; });
                const s = scoreRoute(latlngs, r.distance / 1000);
                const seconds = (r.distance / 1000) / currentMode.kmh * 3600;
                return { latlngs: latlngs, duration: seconds, distance: r.distance, score: s.score, nearby: s.nearby };
            });
            labelRoutes(routes);

            clearMap();
            routes.forEach(function (r) {
                const color = r.tag === "alt" ? COLORS.alt : (r.tag === "fast" ? COLORS.fast : COLORS.safe);
                routeLines.push(L.polyline(r.latlngs, { color: color, weight: 4, opacity: 0.55 }).addTo(map));
            });
            markers.push(L.marker([a.lat, a.lng]).addTo(map).bindPopup("Start"));
            markers.push(L.marker([b.lat, b.lng]).addTo(map).bindPopup("Destination"));
            reportLayer.eachLayer(function (layer) { if (layer.bringToFront) layer.bringToFront(); });
            map.fitBounds(L.featureGroup(routeLines).getBounds(), { padding: [30, 30] });

            renderResults(destination);
            let best = 0;
            routes.forEach(function (r, i) { if (r.score > routes[best].score) best = i; });
            highlight(best);

            showMessage(routes.length + " route" + (routes.length === 1 ? "" : "s") + " found. Tap a route to compare.", "info");

        } catch (error) {
            resultsBox.innerHTML = "";
            resultsBox.className = "";
            placeholder.hidden = false;
            showMessage(error.message || "Something went wrong. Please try again.", "error");
        } finally {
            submitBtn.disabled = false;
        }
    });
})();
