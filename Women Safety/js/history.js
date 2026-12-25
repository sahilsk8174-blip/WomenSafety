/* Trip history page */

(function () {

    const list = document.getElementById("tripList");
    const emptyState = document.getElementById("emptyState");
    const searchInput = document.getElementById("searchInput");
    const statusFilter = document.getElementById("statusFilter");
    const clearModal = new bootstrap.Modal(document.getElementById("clearModal"));

    function minutesOf(trip) { return Math.max(1, Math.round((trip.end - trip.start) / 60000)); }

    function render() {
        const all = SafeHer.getTrips();
        const term = searchInput.value.trim().toLowerCase();
        const status = statusFilter.value;

        const shown = all.filter(function (t) {
            if (status !== "all" && t.status !== status) return false;
            return t.destination.toLowerCase().includes(term);
        });

        updateStats(all);

        list.innerHTML = "";
        emptyState.hidden = shown.length > 0;

        if (shown.length === 0) {
            const filtering = all.length > 0;
            document.getElementById("emptyTitle").textContent = filtering ? "No matching trips" : "No trips yet";
            document.getElementById("emptyText").textContent = filtering
                ? "Try a different search or filter."
                : "When you finish a trip it will be saved here.";
            return;
        }

        shown.forEach(function (t) {
            const isSos = t.status === "sos";
            const row = document.createElement("div");
            row.className = "trip-row";
            row.innerHTML =
                '<div class="trip-icon' + (isSos ? " sos" : "") + '"><i class="bi ' + (isSos ? "bi-exclamation-triangle" : "bi-geo-alt") + '"></i></div>' +
                '<div class="flex-grow-1">' +
                    '<div class="cell-title">' + SafeHer.escapeHtml(t.destination) + "" + '</div>' +
                    '<div class="trip-meta">' +
                        '<span><i class="bi bi-calendar3"></i>' + SafeHer.formatDateTime(t.start) + '</span>' +
                        '<span><i class="bi bi-stopwatch"></i>' + minutesOf(t) + ' min</span>' +
                        '<span><i class="bi bi-rulers"></i>' + Number(t.distanceKm).toFixed(1) + ' km</span>' +
                    '</div>' +
                '</div>' +
                '<span class="badge-soft ' + (isSos ? "badge-sos" : "badge-done") + '">' +
                    (isSos ? "Alert raised" : "Arrived safely") + '</span>' +
                '<button type="button" class="icon-btn" aria-label="Delete trip"><i class="bi bi-trash3"></i></button>';

            row.querySelector(".icon-btn").addEventListener("click", function () {
                SafeHer.saveTrips(SafeHer.getTrips().filter(function (x) { return x.id !== t.id; }));
                render();
                SafeHer.toast("Trip deleted.", "info");
            });

            list.appendChild(row);
        });
    }

    function updateStats(all) {
        const safe = all.filter(function (t) { return t.status === "completed"; }).length;
        const distance = all.reduce(function (sum, t) { return sum + Number(t.distanceKm || 0); }, 0);
        const avg = all.length ? all.reduce(function (sum, t) { return sum + minutesOf(t); }, 0) / all.length : 0;

        document.getElementById("sTrips").textContent = all.length;
        document.getElementById("sSafe").textContent = safe;
        document.getElementById("sDistance").textContent = distance.toFixed(1) + " km";
        document.getElementById("sAvg").textContent = Math.round(avg) + " min";
    }

    searchInput.addEventListener("input", render);
    statusFilter.addEventListener("change", render);

    document.getElementById("exportBtn").addEventListener("click", function () {
        const trips = SafeHer.getTrips();
        if (!trips.length) { SafeHer.toast("There are no trips to export.", "info"); return; }

        const rows = [["Destination", "Start", "End", "Minutes", "Distance (km)", "Status"]];
        trips.forEach(function (t) {
            rows.push([t.destination, new Date(t.start).toLocaleString(), new Date(t.end).toLocaleString(),
                       minutesOf(t), t.distanceKm, t.status]);
        });
        SafeHer.downloadCSV("safeher-trips.csv", rows);
    });

    document.getElementById("clearBtn").addEventListener("click", function () { clearModal.show(); });
    document.getElementById("confirmClear").addEventListener("click", function () {
        SafeHer.saveTrips([]);
        clearModal.hide();
        render();
    });

    render();
})();
