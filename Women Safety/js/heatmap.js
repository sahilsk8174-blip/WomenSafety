/* Safety heatmap page */

(function () {

    // ---------- Map ----------
    const map = L.map("heatMap").setView(SafeHer.PUNE, 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19
    }).addTo(map);

    let allPoints = [];
    let loaded = false;
    let heatLayer = null;
    let pinLayer = L.layerGroup();
    let mode = "heat";

    const fCategory = document.getElementById("fCategory");
    const fTime = document.getElementById("fTime");
    const fSeverity = document.getElementById("fSeverity");

    fCategory.innerHTML = '<option value="all">All types</option>' +
        Object.keys(SafeHer.CATEGORIES).map(function (k) {
            return '<option value="' + k + '">' + SafeHer.CATEGORIES[k].label + "</option>";
        }).join("");

    function isNight(hour) { return hour >= 18 || hour < 6; }

    function severityColor(s) {
        return ["#4ade9a", "#a3d95b", "#f5d64e", "#f59e42", "#e5484d"][s - 1];
    }

    function filtered() {
        const category = fCategory.value;
        const time = fTime.value;
        const minSeverity = Number(fSeverity.value);

        return allPoints.filter(function (p) {
            if (category !== "all" && p.category !== category) return false;
            if (time === "night" && !isNight(p.hour)) return false;
            if (time === "day" && isNight(p.hour)) return false;
            return p.severity >= minSeverity;
        });
    }

    function render() {
        const points = filtered();

        // Heat layer
        if (heatLayer) map.removeLayer(heatLayer);
        heatLayer = L.heatLayer(
            points.map(function (p) { return [p.lat, p.lng, p.severity / 5]; }),
            { radius: 26, blur: 20, maxZoom: 15, minOpacity: 0.35,
              gradient: { 0.2: "#4ade9a", 0.45: "#f5d64e", 0.7: "#f59e42", 1: "#e5484d" } }
        );

        // Pin layer
        pinLayer.clearLayers();
        points.forEach(function (p) {
            const c = SafeHer.CATEGORIES[p.category];
            L.circleMarker([p.lat, p.lng], {
                radius: 6 + p.severity, color: "#fff", weight: 1.5,
                fillColor: severityColor(p.severity), fillOpacity: 0.9
            }).bindPopup(
                "<strong>" + c.label + "</strong><br>" +
                SafeHer.escapeHtml(p.place) + "<br>Severity: " + p.severity + "/5"
            ).addTo(pinLayer);
        });

        applyMode();
        updateStats(points);
        document.getElementById("noDataNote").hidden = !loaded || allPoints.length > 0;
    }

    function applyMode() {
        if (mode === "heat") {
            map.removeLayer(pinLayer);
            heatLayer.addTo(map);
        } else {
            map.removeLayer(heatLayer);
            pinLayer.addTo(map);
        }
        document.getElementById("layerHeat").classList.toggle("active", mode === "heat");
        document.getElementById("layerPins").classList.toggle("active", mode === "pins");
    }

    function updateStats(points) {
        document.getElementById("statTotal").textContent = points.length;
        document.getElementById("statHigh").textContent = points.filter(function (p) { return p.severity >= 4; }).length;

        const nightCount = points.filter(function (p) { return isNight(p.hour); }).length;
        document.getElementById("statNight").textContent =
            points.length ? Math.round(nightCount / points.length * 100) + "%" : "0%";

        const byCategory = {};
        const byPlace = {};
        points.forEach(function (p) {
            byCategory[p.category] = (byCategory[p.category] || 0) + 1;
            byPlace[p.place] = (byPlace[p.place] || 0) + 1;
        });

        const topCategory = Object.keys(byCategory).sort(function (a, b) { return byCategory[b] - byCategory[a]; })[0];
        document.getElementById("statTop").textContent = topCategory ? SafeHer.CATEGORIES[topCategory].label : "-";

        const topPlaces = Object.keys(byPlace)
            .sort(function (a, b) { return byPlace[b] - byPlace[a]; })
            .slice(0, 5);

        document.getElementById("topAreas").innerHTML = topPlaces.length
            ? topPlaces.map(function (name) {
                return "<li><span>" + SafeHer.escapeHtml(name) + "</span><strong>" + byPlace[name] + "</strong></li>";
            }).join("")
            : '<li class="text-muted">No data for these filters.</li>';
    }

    // ---------- Events ----------
    [fCategory, fTime].forEach(function (el) { el.addEventListener("change", render); });
    fSeverity.addEventListener("input", function () {
        document.getElementById("sevLabel").textContent = fSeverity.value;
        render();
    });

    document.getElementById("layerHeat").addEventListener("click", function () { mode = "heat"; applyMode(); });
    document.getElementById("layerPins").addEventListener("click", function () { mode = "pins"; applyMode(); });

    let meMarker = null;
    document.getElementById("locateBtn").addEventListener("click", function () {
        SafeHer.getLocation().then(function (loc) {
            map.setView([loc.lat, loc.lng], 15);
            if (meMarker) map.removeLayer(meMarker);
            meMarker = L.marker([loc.lat, loc.lng]).addTo(map).bindPopup("You are here").openPopup();
        }).catch(function (err) { SafeHer.toast(err.message, "error"); });
    });

    render();
    SafeHer.whenDB(function (store) {
        store.all().then(function (list) {
            allPoints = SafeHer.reportsToPoints(list);
        }).catch(function (error) {
            const code = error && error.code ? error.code : "";
            SafeHer.toast(
                code === "permission-denied"
                    ? "Firestore blocked reading shared reports (check published Firestore rules)."
                    : "Could not load reports. Check your internet.",
                "error"
            );
        }).then(function () {
            loaded = true;
            render();
        });
    });
})();
