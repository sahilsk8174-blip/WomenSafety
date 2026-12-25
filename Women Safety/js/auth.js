/* Login and register pages */

import {
    auth, db, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
    updateProfile, sendPasswordResetEmail, doc, setDoc, serverTimestamp
} from "./firebase-init.js";

const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
let busy = false;     // true while we are signing in / registering ourselves

const messages = {
    "auth/invalid-credential": "Wrong email or password.",
    "auth/user-not-found": "No account found with this email.",
    "auth/wrong-password": "Wrong email or password.",
    "auth/invalid-email": "Please enter a valid email address.",
    "auth/email-already-in-use": "An account with this email already exists. Try logging in.",
    "auth/weak-password": "Password is too weak. Use at least 6 characters.",
    "auth/too-many-requests": "Too many attempts. Please wait a few minutes and try again.",
    "auth/network-request-failed": "No internet connection. Please check and try again.",
    "auth/operation-not-allowed": "Email/Password login is not enabled in Firebase yet."
};

function showError(text) {
    const box = document.getElementById("authMessage");
    box.textContent = text;
    box.className = "auth-message error";
}
function showInfo(text) {
    const box = document.getElementById("authMessage");
    box.textContent = text;
    box.className = "auth-message info";
}
function setLoading(button, loading, label) {
    button.disabled = loading;
    button.innerHTML = loading ? '<span class="spinner-border spinner-border-sm me-2"></span>Please wait...' : label;
}

// already signed in? go straight to the app
onAuthStateChanged(auth, function (user) {
    if (user && !busy) window.location.replace("dashboard.html");
});

// show / hide password
document.querySelectorAll("[data-toggle-password]").forEach(function (btn) {
    btn.addEventListener("click", function () {
        const input = document.getElementById(btn.dataset.togglePassword);
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        btn.innerHTML = '<i class="bi ' + (show ? "bi-eye-slash" : "bi-eye") + '"></i>';
    });
});

// ---------- Login ----------
if (loginForm) {
    const button = loginForm.querySelector("button[type=submit]");
    const label = button.innerHTML;

    loginForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;

        if (!email || !password) { showError("Please enter your email and password."); return; }

        busy = true;
        setLoading(button, true, label);
        try {
            await signInWithEmailAndPassword(auth, email, password);
            window.location.replace("dashboard.html");
        } catch (error) {
            busy = false;
            setLoading(button, false, label);
            showError(messages[error.code] || "Could not log in. Please try again.");
        }
    });

    document.getElementById("forgotLink").addEventListener("click", async function (event) {
        event.preventDefault();
        const email = document.getElementById("email").value.trim();
        if (!email) { showError("Type your email first, then click \"Forgot password\"."); return; }
        try {
            await sendPasswordResetEmail(auth, email);
            showInfo("If an account exists for this email, a reset link has been sent. Check your inbox and spam folder.");
        } catch (error) {
            showError(messages[error.code] || "Could not send the reset email.");
        }
    });
}

// ---------- Register ----------
if (registerForm) {
    const button = registerForm.querySelector("button[type=submit]");
    const label = button.innerHTML;

    registerForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const name = document.getElementById("fullName").value.trim();
        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;
        const confirm = document.getElementById("confirmPassword").value;

        if (name.length < 2) { showError("Please enter your name."); return; }
        if (!email) { showError("Please enter your email."); return; }
        if (password.length < 6) { showError("Password must be at least 6 characters."); return; }
        if (password !== confirm) { showError("The two passwords do not match."); return; }

        busy = true;
        setLoading(button, true, label);
        try {
            const result = await createUserWithEmailAndPassword(auth, email, password);
            await updateProfile(result.user, { displayName: name });
            // profile document for this user (allowed by the rules: users/{their own uid})
            await setDoc(doc(db, "users", result.user.uid), {
                name: name,
                email: email,
                createdAt: serverTimestamp()
            });
            window.location.replace("dashboard.html");
        } catch (error) {
            busy = false;
            setLoading(button, false, label);
            showError(messages[error.code] || "Could not create the account. Please try again.");
        }
    });
}
