/* Disguised SOS – a working calculator that can send a silent alert.
   Trigger 1: hold the "=" key for 2 seconds.
   Trigger 2: type the secret code (default 1091) and press "=".  */

(function () {

    const DEFAULT_CODE = "1091";
    const HOLD_MS = 2000;

    const display = document.getElementById("display");
    const equalsKey = document.getElementById("equalsKey");

    let current = "0";
    let previous = null;
    let operator = null;
    let overwrite = true;
    let typedDigits = "";     // digits typed since the last non-digit key
    let holdTimer = null;
    let holdFired = false;

    function secretCode() {
        return SafeHer.read(SafeHer.KEYS.secretCode, DEFAULT_CODE);
    }

    // ---------- Display ----------
    function render() {
        let text = current;
        if (!isNaN(Number(current)) && !current.endsWith(".") && !current.includes("e")) {
            const parts = current.split(".");
            parts[0] = Number(parts[0]).toLocaleString("en-US");
            text = parts.join(".");
            if (current.startsWith("-0") && Number(parts[0]) === 0) text = "-" + text;
        }
        display.textContent = text;
        display.style.fontSize = text.length > 11 ? "34px" : text.length > 8 ? "46px" : "";
    }

    // ---------- Calculator logic ----------
    function compute(a, b, op) {
        a = Number(a); b = Number(b);
        let result;
        if (op === "+") result = a + b;
        else if (op === "-") result = a - b;
        else if (op === "*") result = a * b;
        else if (op === "/") result = b === 0 ? NaN : a / b;
        else result = b;

        if (!isFinite(result)) return "Error";
        return String(parseFloat(result.toPrecision(12)));
    }

    function inputDigit(d) {
        if (current === "Error") current = "0";
        if (overwrite) { current = d; overwrite = false; }
        else if (current.replace(/[-.]/g, "").length < 12) { current = current === "0" ? d : current + d; }
        typedDigits += d;
        render();
    }

    function inputDot() {
        typedDigits = "";
        if (overwrite) { current = "0."; overwrite = false; }
        else if (!current.includes(".")) current += ".";
        render();
    }

    function chooseOperator(op) {
        typedDigits = "";
        if (operator && !overwrite) {
            current = compute(previous, current, operator);
        }
        previous = current;
        operator = op;
        overwrite = true;
        render();
    }

    function equals() {
        const wasSecret = typedDigits === secretCode();
        typedDigits = "";

        if (operator !== null) {
            current = compute(previous, current, operator);
            operator = null;
            previous = null;
            overwrite = true;
        }
        render();

        if (wasSecret) silentAlert();
    }

    function clearAll() {
        typedDigits = "";
        current = "0"; previous = null; operator = null; overwrite = true;
        render();
    }

    function toggleSign() {
        typedDigits = "";
        if (current !== "0" && current !== "Error") {
            current = current.startsWith("-") ? current.slice(1) : "-" + current;
        }
        render();
    }

    function percent() {
        typedDigits = "";
        if (current !== "Error") current = String(parseFloat((Number(current) / 100).toPrecision(12)));
        overwrite = true;
        render();
    }

    // ---------- Silent alert ----------
    async function silentAlert() {
        if (navigator.vibrate) navigator.vibrate([120, 60, 120]);

        // a tiny green dot confirms it worked (easy to miss on purpose)
        const dot = document.getElementById("calcDot");
        dot.style.display = "inline-block";
        setTimeout(function () { dot.style.display = "none"; }, 2000);

        await SafeHer.triggerSOS("calculator");
    }

    // ---------- Key handling ----------
    document.querySelectorAll(".calc-key").forEach(function (key) {
        key.addEventListener("click", function () {
            if (key === equalsKey && holdFired) { holdFired = false; return; }

            const action = key.dataset.action;
            if (key.dataset.digit !== undefined) inputDigit(key.dataset.digit);
            else if (action === "dot") inputDot();
            else if (action === "op") chooseOperator(key.dataset.op);
            else if (action === "equals") equals();
            else if (action === "clear") clearAll();
            else if (action === "sign") toggleSign();
            else if (action === "percent") percent();
        });
    });

    // Long-press on "="
    function startHold() {
        holdFired = false;
        holdTimer = setTimeout(function () {
            holdFired = true;
            silentAlert();
        }, HOLD_MS);
    }
    function cancelHold() { clearTimeout(holdTimer); }

    equalsKey.addEventListener("pointerdown", startHold);
    ["pointerup", "pointerleave", "pointercancel"].forEach(function (n) {
        equalsKey.addEventListener(n, cancelHold);
    });
    equalsKey.addEventListener("contextmenu", function (e) { e.preventDefault(); });

    // Keyboard support
    document.addEventListener("keydown", function (e) {
        if (/^[0-9]$/.test(e.key)) inputDigit(e.key);
        else if (e.key === ".") inputDot();
        else if (["+", "-", "*", "/"].includes(e.key)) chooseOperator(e.key);
        else if (e.key === "Enter" || e.key === "=") { e.preventDefault(); equals(); }
        else if (e.key === "Escape" || e.key === "Delete") clearAll();
        else if (e.key === "Backspace") {
            current = current.length > 1 ? current.slice(0, -1) : "0";
            render();
        }
    });

    // ---------- Hidden menu ----------
    const menu = document.getElementById("calcMenu");
    document.getElementById("menuBtn").addEventListener("click", function (e) {
        e.stopPropagation();
        menu.classList.toggle("show");
    });
    document.addEventListener("click", function () { menu.classList.remove("show"); });

    document.getElementById("setCodeBtn").addEventListener("click", function () {
        const value = window.prompt("Enter a new secret code (4 to 8 digits). Type it and press = to send a silent alert.", secretCode());
        if (value === null) return;
        if (!/^\d{4,8}$/.test(value)) { window.alert("The code must be 4 to 8 digits."); return; }
        SafeHer.write(SafeHer.KEYS.secretCode, value);
        window.alert("Secret code updated.");
    });

    document.getElementById("helpBtn").addEventListener("click", function () {
        window.alert(
            "Silent alert:\n" +
            "1) Hold the = key for 2 seconds, or\n" +
            "2) Type your secret code (default 1091) and press =.\n\n" +
            "Your phone vibrates, a tiny green dot appears for 2 seconds and your location is recorded."
        );
    });

    render();
})();
