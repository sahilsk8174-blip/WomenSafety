/* Community reports in Firestore.
   Loaded as a module on the pages that use reports. It publishes
   window.SafeHerReports and fires "safeher-db-ready" when it can be used.

   Rules (see Firestore rules): any signed-in user can read and add reports;
   nobody can edit or delete them from the app. */

import { auth, db, collection, addDoc, getDocs, query, where, orderBy, serverTimestamp } from "./firebase-init.js";

await auth.authStateReady();

function toReport(snap) {
    const data = snap.data();
    const createdAt = data.createdAt && data.createdAt.toMillis
        ? data.createdAt.toMillis()
        : (typeof data.createdAt === "number" ? data.createdAt : Date.now());
    return Object.assign({ id: snap.id }, data, {
        lat: Number(data.lat),
        lng: Number(data.lng),
        severity: Number(data.severity) || 3,
        createdAt: createdAt
    });
}

window.SafeHerReports = {

    async add(report) {
        const user = auth.currentUser;
        if (!user) throw new Error("Please log in again.");
        const ref = await addDoc(collection(db, "reports"), {
            category: report.category,
            severity: Math.round(Number(report.severity)),
            description: report.description,
            place: report.place,
            lat: Number(report.lat),
            lng: Number(report.lng),
            when: report.when,
            anonymous: report.anonymous,
            userId: user.uid,
            createdAt: serverTimestamp()
        });
        return ref.id;
    },

    async all() {
        // Fetch without orderBy so documents with a missing/pending createdAt are never excluded
        const snap = await getDocs(collection(db, "reports"));
        return snap.docs.map(toReport).sort(function (a, b) { return b.createdAt - a.createdAt; });
    },

    async mine() {
        const snap = await getDocs(query(collection(db, "reports"), where("userId", "==", auth.currentUser.uid)));
        return snap.docs.map(toReport).sort(function (a, b) { return b.createdAt - a.createdAt; });
    }
};

document.dispatchEvent(new Event("safeher-db-ready"));
