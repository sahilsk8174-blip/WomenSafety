/* =====================================================
   SafeHer – page shell: floating top bar (desktop) and
   bottom tab bar with raised SOS button (mobile).
   Each page only needs <body data-page="..." data-root="../">
   ===================================================== */

(function () {

    const body = document.body;
    const root = body.dataset.root || "../";
    let current = body.dataset.page || "";

    const pages = {
        dashboard: { icon: "bi-house-heart",          text: "Home",      href: "pages/dashboard.html" },
        route:     { icon: "bi-signpost-split",       text: "Route",     href: "pages/navigation/safe-route.html" },
        trip:      { icon: "bi-geo-alt",              text: "Trip",      href: "pages/navigation/active-trip.html" },
        contacts:  { icon: "bi-people",               text: "Contacts",  href: "pages/contacts.html" },
        emergency: { icon: "bi-exclamation-triangle", text: "Emergency", href: "pages/emergency/emergency-alert.html" },
        disguised: { icon: "bi-calculator",           text: "Disguised SOS", href: "pages/emergency/disguised-sos.html" },
        about:     { icon: "bi-info-circle",          text: "About & Guide", href: "pages/about.html" },
        report:    { icon: "bi-flag",                 text: "Report",    href: "pages/reports/report-unsafe-area.html" },
        heatmap:   { icon: "bi-activity",             text: "Heatmap",   href: "pages/reports/safety-heatmap.html" },
        history:   { icon: "bi-clock-history",        text: "History",   href: "pages/history/trip-history.html" }
    };

    const topTabs = ["dashboard", "route", "trip", "contacts", "report", "heatmap", "history"];
    const topMore = ["disguised", "about", "logout"];
    const dockMain = ["dashboard", "route", "contacts"];
    const dockMore = ["trip", "report", "heatmap", "history", "disguised", "about", "logout"];

    function link(id, cls) {
        if (id === "logout") {
            return '<button type="button" class="sheet-item" data-logout><i class="bi bi-box-arrow-right"></i><span>Log out</span></button>';
        }
        const p = pages[id];
        const active = id === current;
        return '<a href="' + root + p.href + '" class="' + cls + (active ? " active" : "") + '"' +
            (active ? ' aria-current="page"' : "") + '><i class="bi ' + p.icon + '"></i><span>' + p.text + "</span></a>";
    }

    // remove any old sidebar / top bar markup
    document.querySelectorAll("aside.sidebar, header.topbar").forEach(function (el) { el.remove(); });

    // ---------- top bar (desktop) ----------
    const top = document.createElement("header");
    top.className = "nav-shell";
    top.innerHTML =
        '<a class="nav-brand" href="' + root + 'index.html">' +
            '<span class="nav-logo"><i class="bi bi-shield-fill-check"></i></span>' +
            '<span class="nav-name">SafeHer</span></a>' +
        '<nav class="nav-links" aria-label="Main">' +
            topTabs.map(function (id) { return link(id, "nav-tab"); }).join("") +
            '<button type="button" class="nav-tab more-btn' + (topMore.indexOf(current) > -1 ? " active" : "") + '" data-more="top" aria-expanded="false">' +
                '<i class="bi bi-three-dots"></i><span>More</span></button>' +
        "</nav>" +
        '<a class="nav-sos" href="' + root + pages.emergency.href + '"><i class="bi bi-exclamation-triangle-fill"></i> SOS</a>';

    // ---------- dock (mobile) ----------
    const dock = document.createElement("nav");
    dock.className = "dock";
    dock.setAttribute("aria-label", "Main");
    dock.innerHTML =
        link("dashboard", "dock-tab") + link("route", "dock-tab") +
        '<a class="dock-sos" href="' + root + pages.emergency.href + '" aria-label="Emergency SOS">SOS</a>' +
        link("contacts", "dock-tab") +
        '<button type="button" class="dock-tab more-btn' + (dockMore.indexOf(current) > -1 ? " active" : "") + '" data-more="dock" aria-expanded="false">' +
            '<i class="bi bi-grid"></i><span>More</span></button>';

    // ---------- "More" sheet ----------
    const sheet = document.createElement("div");
    sheet.className = "more-sheet";
    sheet.setAttribute("role", "menu");
    sheet.setAttribute("aria-label", "More options");
    sheet.hidden = true;
    const backdrop = document.createElement("div");
    backdrop.className = "sheet-backdrop";
    backdrop.hidden = true;

    function fillSheet(ids) {
        sheet.innerHTML = '<div class="sheet-handle" aria-hidden="true"></div>' + ids.map(function (id) { return link(id, "sheet-item"); }).join("");
    }

    function openSheet(kind, button) {
        fillSheet(kind === "top" ? topMore : dockMore);
        sheet.className = "more-sheet " + (kind === "top" ? "top" : "dock-sheet");
        sheet.hidden = false;
        backdrop.hidden = false;
        button.setAttribute("aria-expanded", "true");
    }
    function closeSheet() {
        sheet.hidden = true;
        backdrop.hidden = true;
        document.querySelectorAll(".more-btn").forEach(function (b) { b.setAttribute("aria-expanded", "false"); });
    }

    backdrop.addEventListener("click", closeSheet);

    document.addEventListener("click", function (e) {
        const btn = e.target.closest(".more-btn");
        if (btn) {
            e.preventDefault();
            sheet.hidden ? openSheet(btn.dataset.more, btn) : closeSheet();
            return;
        }
        const item = e.target.closest(".sheet-item");
        if (item) {
            // Defer closing so mobile browsers complete link navigation / logout handler first
            setTimeout(closeSheet, item.hasAttribute("data-logout") ? 120 : 250);
        }
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });

    // Only close on actual desktop <-> mobile breakpoint switch, not mobile address bar resize
    let wasDesktop = window.innerWidth > 860;
    window.addEventListener("resize", function () {
        const isDesktop = window.innerWidth > 860;
        if (isDesktop !== wasDesktop) {
            wasDesktop = isDesktop;
            closeSheet();
        }
    });

    document.body.insertBefore(top, document.body.firstChild);
    document.body.appendChild(backdrop);
    document.body.appendChild(sheet);
    document.body.appendChild(dock);
})();
