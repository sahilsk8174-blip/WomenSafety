/* Report unsafe area page */

(function () {

    const SEVERITY = [
        { value: 1, label: "Low" },
        { value: 2, label: "Mild" },
        { value: 3, label: "Medium" },
        { value: 4, label: "High" },
        { value: 5, label: "Critical" }
    ];

    const form = document.getElementById("reportForm");
    const categoryGroup = document.getElementById("categoryGroup");
    const severityGroup = document.getElementById("severityGroup");
    const placeName = document.getElementById("placeName");
    const whenInput = document.getElementById("reportWhen");
    const desc = document.getElementById("reportDesc");
    const pinInfo = document.getElementById("pinInfo");

    let marker = null;
    let selected = null;   // { lat, lng }

    // ---------- Build pills ----------
    categoryGroup.innerHTML = Object.keys(SafeHer.CATEGORIES).map(function (key) {
        const c = SafeHer.CATEGORIES[key];
        return '<input type="radio" name="category" id="cat-' + key + '" value="' + key + '">' +
               '<label for="cat-' + key + '"><i class="bi ' + c.icon + '"></i>' + c.label + '</label>';
    }).join("");

    severityGroup.innerHTML = SEVERITY.map(function (s) {
        return '<input type="radio" name="severity" id="sev-' + s.value + '" value="' + s.value + '"' + (s.value === 3 ? " checked" : "") + '>' +
               '<label for="sev-' + s.value + '"><strong>' + s.value + '</strong><span>' + s.label + '</span></label>';
    }).join("");

    // Default time = now (local)
    function setNow() {
        const d = new Date();
        d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
        whenInput.value = d.toISOString().slice(0, 16);
        whenInput.max = whenInput.value;
    }
    setNow();

    desc.addEventListener("input", function () {
        document.getElementById("charCount").textContent = desc.value.length;
    });

    // ---------- Map ----------
    const map = L.map("reportMap").setView(SafeHer.PUNE, 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19
    }).addTo(map);

    function setPin(lat, lng, fillName) {
        selected = { lat: lat, lng: lng };

        if (marker) {
            marker.setLatLng([lat, lng]);
        } else {
            marker = L.marker([lat, lng], { draggable: true }).addTo(map);
            marker.on("dragend", function () {
                const p = marker.getLatLng();
                setPin(p.lat, p.lng, true);
            });
        }

        pinInfo.classList.add("set");
        pinInfo.innerHTML = '<i class="bi bi-geo-alt-fill"></i><span>Location selected: ' +
            lat.toFixed(5) + ", " + lng.toFixed(5) + "</span>";
        document.getElementById("pinError").hidden = true;

        if (fillName) reverseGeocode(lat, lng);
    }

    map.on("click", function (e) { setPin(e.latlng.lat, e.latlng.lng, true); });

    // Free OpenStreetMap geocoding (Nominatim). Light use only.
    function reverseGeocode(lat, lng) {
        fetch("https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=" + lat + "&lon=" + lng)
            .then(function (r) { return r.json(); })
            .then(function (data) {
                if (data && data.display_name && !placeName.dataset.edited) {
                    placeName.value = data.display_name.split(",").slice(0, 3).join(",").trim();
                }
            })
            .catch(function () { /* the user can type the place name */ });
    }

    placeName.addEventListener("input", function () { placeName.dataset.edited = "1"; });

    function searchPlace() {
        const q = document.getElementById("placeSearch").value.trim();
        if (!q) return;

        const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&q=" +
            encodeURIComponent(q);

        fetch(url).then(function (r) { return r.json(); }).then(function (results) {
            if (!results.length) { SafeHer.toast("Place not found. Try a different name.", "error"); return; }
            const lat = parseFloat(results[0].lat);
            const lng = parseFloat(results[0].lon);
            map.setView([lat, lng], 16);
            setPin(lat, lng, false);
            if (!placeName.value) placeName.value = q;
        }).catch(function () {
            SafeHer.toast("Search failed. Check your internet connection.", "error");
        });
    }

    document.getElementById("searchBtn").addEventListener("click", searchPlace);
    document.getElementById("placeSearch").addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); searchPlace(); }
    });

    document.getElementById("myLocationBtn").addEventListener("click", function () {
        SafeHer.getLocation().then(function (loc) {
            map.setView([loc.lat, loc.lng], 17);
            setPin(loc.lat, loc.lng, true);
        }).catch(function (err) { SafeHer.toast(err.message, "error"); });
    });

    // ---------- Submit ----------
    form.addEventListener("submit", async function (event) {
        event.preventDefault();

        const category = form.querySelector('input[name="category"]:checked');
        const severity = form.querySelector('input[name="severity"]:checked');
        const text = desc.value.trim();

        const catError = document.getElementById("categoryError");
        const descError = document.getElementById("descError");
        const pinError = document.getElementById("pinError");

        catError.hidden = !!category;
        descError.hidden = text.length >= 10;
        pinError.hidden = !!selected;

        if (!category || text.length < 10 || !selected) {
            SafeHer.toast("Please fix the highlighted fields.", "error");
            return;
        }

        const store = window.SafeHerReports;
        if (!store) { SafeHer.toast("Still connecting. Please try again in a moment.", "info"); return; }

        const submitBtn = form.querySelector("button[type=submit]");
        submitBtn.disabled = true;

        try {
          await store.add({
            category: category.value,
            severity: Number(severity.value),
            description: text,
            place: placeName.value.trim() || "Pinned location",
            lat: selected.lat,
            lng: selected.lng,
            when: whenInput.value ? new Date(whenInput.value).toISOString() : new Date().toISOString(),
            anonymous: document.getElementById("anonymous").checked
          });
        } catch (error) {
            submitBtn.disabled = false;
            SafeHer.toast("Could not send the report. Check your internet and try again.", "error");
            return;
        }
        submitBtn.disabled = false;

        SafeHer.toast("Report submitted. Thank you for helping others.", "success");

        form.reset();
        document.getElementById("charCount").textContent = "0";
        delete placeName.dataset.edited;
        setNow();
        if (marker) { map.removeLayer(marker); marker = null; }
        selected = null;
        pinInfo.classList.remove("set");
        pinInfo.innerHTML = '<i class="bi bi-geo-alt"></i><span>No location selected yet.</span>';

        renderRecent();
    });

    // ---------- Recent ----------
    async function renderRecent() {
        const box = document.getElementById("recentReports");
        let list = [];
        let loadError = "";
        try {
            list = (await window.SafeHerReports.all()).slice(0, 6);
        } catch (error) {
            list = [];
            loadError = error && error.code ? error.code : "load-failed";
        }

        if (loadError) {
            box.innerHTML = '<p class="form-note text-danger" style="margin:0">' +
                (loadError === "permission-denied"
                    ? "Could not load community reports (Firestore rules denied read access)."
                    : "Could not load community reports. Check your internet and refresh.") +
                '</p>';
            return;
        }

        if (list.length === 0) {
            box.innerHTML = '<p class="form-note" style="margin:0">No community reports submitted yet.</p>';
            return;
        }

        box.innerHTML = list.map(function (r) {
            const c = SafeHer.CATEGORIES[r.category] || SafeHer.CATEGORIES.other;
            return '<div class="report-card">' +
                '<div class="rc-icon"><i class="bi ' + c.icon + '"></i></div>' +
                '<div class="flex-grow-1"><h6>' + c.label + '</h6>' +
                '<p>' + SafeHer.escapeHtml(r.place) + ' &middot; Severity ' + r.severity + '/5 &middot; ' + SafeHer.formatDate(r.createdAt) + '</p></div></div>';
        }).join("");
    }

    SafeHer.whenDB(function () { renderRecent(); });
})();
