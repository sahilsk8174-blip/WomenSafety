/* Trusted contacts in Firestore: users/{your uid}/contacts/{contact id}
   Only the logged-in user can read or write their own contacts (see firestore.rules).
   Publishes window.SafeHerContacts and fires "safeher-contacts-ready". */

import { auth, db, collection, addDoc, getDocs, updateDoc, deleteDoc, doc, serverTimestamp } from "./firebase-init.js";

await auth.authStateReady();

function contactsRef() {
    if (!auth.currentUser) throw new Error("Please log in again.");
    return collection(db, "users", auth.currentUser.uid, "contacts");
}

window.SafeHerContacts = {

    async list() {
        const snap = await getDocs(contactsRef());
        return snap.docs
            .map(function (d) {
                const x = d.data();
                return {
                    id: d.id, name: x.name, phone: x.phone, email: x.email || "", relation: x.relation,
                    createdAt: x.createdAt && x.createdAt.toMillis ? x.createdAt.toMillis() : 0
                };
            })
            .sort(function (a, b) { return a.createdAt - b.createdAt; });
    },

    async add(contact) {
        const ref = await addDoc(contactsRef(), {
            name: contact.name, phone: contact.phone, email: contact.email || "", relation: contact.relation, createdAt: serverTimestamp()
        });
        return ref.id;
    },

    async update(id, contact) {
        await updateDoc(doc(db, "users", auth.currentUser.uid, "contacts", id), {
            name: contact.name, phone: contact.phone, email: contact.email || "", relation: contact.relation
        });
    },

    async remove(id) {
        await deleteDoc(doc(db, "users", auth.currentUser.uid, "contacts", id));
    }
};

document.dispatchEvent(new Event("safeher-contacts-ready"));
