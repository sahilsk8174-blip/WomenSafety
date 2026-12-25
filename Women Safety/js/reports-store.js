/* Community reports in Firestore.
   Loaded as a module on the pages that use reports. It publishes
   window.SafeHerReports and fires "safeher-db-ready" when it can be used.

   Rules (see Firestore rules): any signed-in user can read and add reports;
   nobody can edit or delete them from the app. */

import { auth, db, collection, addDoc, getDocs, query, where, orderBy, serverTimestamp } from "./firebase-init.js";

await auth.authStateReady();

function toReport(snap) {
    const data = snap.data();
    return Object.assign({ id: snap.id }, data, {
        createdAt: data.createdAt && data.createdAt.toMillis ? data.createdAt.toMillis() : Date.now()
    });
}

window.SafeHerReports = {

    async add(report) {
        const user = auth.currentUser;
        if (!user) throw new Error("Please log in again.");
        const ref = await addDoc(collection(db, "reports"), {
            category: report.category,
            severity: report.severity,
            description: report.description,
            place: report.place,
            lat: report.lat,
            lng: report.lng,
            when: report.when,
            anonymous: report.anonymous,
            userId: user.uid,
            createdAt: serverTimestamp()
        });
        return ref.id;
    },

    async all() {
        const snap = await getDocs(query(collection(db, "reports"), orderBy("createdAt", "desc")));
        return snap.docs.map(toReport);
    },

    async mine() {
        const snap = await getDocs(query(collection(db, "reports"), where("userId", "==", auth.currentUser.uid)));
        return snap.docs.map(toReport).sort(function (a, b) { return b.createdAt - a.createdAt; });
    }
};

document.dispatchEvent(new Event("safeher-db-ready"));
