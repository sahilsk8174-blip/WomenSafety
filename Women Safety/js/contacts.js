// Trusted contacts. They are saved in Firestore (js/contacts-store.js),
// so they follow your account to any phone or computer.

let contacts = [];
let loaded = false;
let editingContactId = null;
let deletingContactId = null;

const contactForm = document.getElementById("contactForm");
const contactList = document.getElementById("contactList");
const emptyState = document.getElementById("emptyState");
const contactCount = document.getElementById("contactCount");

const contactModalElement = document.getElementById("contactModal");
const deleteModalElement = document.getElementById("deleteModal");

const contactModal = bootstrap.Modal.getOrCreateInstance(contactModalElement);
const deleteModal = bootstrap.Modal.getOrCreateInstance(deleteModalElement);


// Display contacts

function displayContacts() {

    contactList.innerHTML = "";

    emptyState.style.display = loaded && contacts.length === 0 ? "flex" : "none";

    contactCount.textContent =
        contacts.length + (contacts.length === 1 ? " contact" : " contacts");

    contacts.forEach(function (contact) {

        const card = document.createElement("div");
        card.className = "contact-card";

        const avatar = document.createElement("div");
        avatar.className = "contact-avatar";
        avatar.textContent = contact.name.charAt(0).toUpperCase();

        const details = document.createElement("div");
        details.className = "contact-details";

        const name = document.createElement("h6");
        name.textContent = contact.name;

        const phone = document.createElement("p");
        phone.textContent = contact.phone;

        const email = document.createElement("p");
        email.textContent = contact.email ? contact.email : "No email (edit to enable auto alerts)";

        const relation = document.createElement("span");
        relation.textContent = contact.relation;

        details.append(name, phone, email, relation);

        const actions = document.createElement("div");
        actions.className = "contact-actions";

        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.className = "contact-action-btn";
        editButton.setAttribute("aria-label", "Edit contact");
        editButton.innerHTML = '<i class="bi bi-pencil"></i>';

        editButton.addEventListener("click", function () {
            editContact(contact.id);
        });

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "contact-action-btn delete";
        deleteButton.setAttribute("aria-label", "Delete contact");
        deleteButton.innerHTML = '<i class="bi bi-trash3"></i>';

        deleteButton.addEventListener("click", function () {
            openDeleteModal(contact.id);
        });

        actions.append(editButton, deleteButton);
        card.append(avatar, details, actions);

        contactList.appendChild(card);
    });
}


// Add or update contact

contactForm.addEventListener("submit", async function (event) {

    event.preventDefault();

    const name = document.getElementById("contactName").value.trim();
    const phone = document.getElementById("contactPhone").value.trim();
    const email = document.getElementById("contactEmail").value.trim().toLowerCase();
    const relation = document.getElementById("contactRelation").value;

    const phoneDigits = phone.replace(/\D/g, "");
    const emailValid = !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    if (name.length < 2) { SafeHer.toast("Please enter a valid name.", "error"); return; }
    if (phoneDigits.length < 10 || phoneDigits.length > 15) { SafeHer.toast("Please enter a valid phone number.", "error"); return; }
    if (!emailValid) { SafeHer.toast("Please enter a valid email address.", "error"); return; }
    if (!relation) { SafeHer.toast("Please select a relationship.", "error"); return; }

    const store = window.SafeHerContacts;
    if (!store) { SafeHer.toast("Still connecting. Please try again in a moment.", "info"); return; }

    const saveButton = document.getElementById("saveContactBtn");
    saveButton.disabled = true;

    try {
        if (editingContactId !== null) {

            await store.update(editingContactId, { name: name, phone: phone, email: email, relation: relation });

            const contact = contacts.find(function (item) { return item.id === editingContactId; });
            if (contact) {
                contact.name = name;
                contact.phone = phone;
                contact.email = email;
                contact.relation = relation;
            }

        } else {

            if (contacts.length >= 5) {
                SafeHer.toast("You can add a maximum of 5 trusted contacts.", "error");
                saveButton.disabled = false;
                return;
            }

            const id = await store.add({ name: name, phone: phone, email: email, relation: relation });
            contacts.push({ id: id, name: name, phone: phone, email: email, relation: relation });
        }
    } catch (error) {
        saveButton.disabled = false;
        SafeHer.toast("Could not save the contact. Check your internet and try again.", "error");
        return;
    }

    saveButton.disabled = false;
    displayContacts();
    contactForm.reset();
    editingContactId = null;
    contactModal.hide();
});


// Edit contact

function editContact(id) {

    const contact = contacts.find(function (item) {
        return item.id === id;
    });

    if (!contact) return;

    editingContactId = id;

    document.getElementById("modalTitle").textContent = "Edit Trusted Contact";
    document.getElementById("saveContactBtn").textContent = "Update Contact";

    document.getElementById("contactName").value = contact.name;
    document.getElementById("contactPhone").value = contact.phone;
    document.getElementById("contactEmail").value = contact.email || "";
    document.getElementById("contactRelation").value = contact.relation;

    contactModal.show();
}


// Open delete confirmation

function openDeleteModal(id) {
    deletingContactId = id;
    deleteModal.show();
}


// Confirm deletion

document.getElementById("confirmDelete").addEventListener("click", async function () {

    const store = window.SafeHerContacts;
    if (!store) return;

    try {
        await store.remove(deletingContactId);
    } catch (error) {
        deleteModal.hide();
        SafeHer.toast("Could not delete the contact. Try again.", "error");
        return;
    }

    contacts = contacts.filter(function (contact) {
        return contact.id !== deletingContactId;
    });

    deletingContactId = null;

    displayContacts();
    deleteModal.hide();
});


// Reset modal when closed

contactModalElement.addEventListener("hidden.bs.modal", function () {

    contactForm.reset();
    editingContactId = null;

    document.getElementById("modalTitle").textContent = "Add Trusted Contact";
    document.getElementById("saveContactBtn").textContent = "Save Contact";
});


// Load from Firestore

displayContacts();

SafeHer.whenContacts(function (store) {
    store.list().then(function (list) {
        contacts = list;
        loaded = true;
        displayContacts();
    }).catch(function () {
        loaded = true;
        displayContacts();
        SafeHer.toast("Could not load your contacts. Check your internet.", "error");
    });
});
