const nodemailer = require("nodemailer");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SOURCE_LABELS = {
    button: "SOS Button",
    calculator: "Disguised Calculator (Silent SOS)",
    trip: "Trip Check-in Alert"
};

function json(statusCode, body) {
    return {
        statusCode,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    };
}

function escapeHtml(value) {
    return String(value == null ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

async function verifyFirebaseUser(idToken) {
    const apiKey = process.env.FIREBASE_API_KEY || "AIzaSyAixxG92hloyZzMnjBqY8USfCTj5H2f39A";
    const res = await fetch(
        "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(apiKey),
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ idToken })
        }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const user = data && Array.isArray(data.users) ? data.users[0] : null;
    if (!user || !user.localId) return null;
    return {
        uid: user.localId,
        name: user.displayName || "",
        email: user.email || ""
    };
}

exports.handler = async function (event) {
    if (event.httpMethod !== "POST") {
        return json(405, { ok: false, error: "Method not allowed." });
    }

    const gmailUser = (process.env.GMAIL_USER || "").trim();
    const gmailPass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
    if (!gmailUser || !gmailPass) {
        return json(503, {
            ok: false,
            code: "NOT_CONFIGURED",
            error: "Automatic email alerts are not configured yet. Set GMAIL_USER and GMAIL_APP_PASSWORD in Netlify environment variables."
        });
    }

    let payload;
    try {
        payload = JSON.parse(event.body || "{}");
    } catch (err) {
        return json(400, { ok: false, error: "Invalid JSON body." });
    }

    if (!payload.idToken || typeof payload.idToken !== "string") {
        return json(401, { ok: false, error: "Authentication required." });
    }

    let user;
    try {
        user = await verifyFirebaseUser(payload.idToken);
    } catch (err) {
        return json(502, { ok: false, error: "Could not verify user session." });
    }
    if (!user) {
        return json(401, { ok: false, error: "Invalid or expired login session." });
    }

    const rawRecipients = Array.isArray(payload.recipients) ? payload.recipients : [];
    const seen = new Set();
    const recipients = [];
    for (const r of rawRecipients) {
        const email = typeof r === "string" ? r.trim().toLowerCase() : String((r && r.email) || "").trim().toLowerCase();
        const name = r && typeof r === "object" && r.name ? String(r.name).trim().slice(0, 60) : "";
        if (!email || !EMAIL_RE.test(email) || seen.has(email)) continue;
        seen.add(email);
        recipients.push({ email, name });
        if (recipients.length >= 5) break;
    }

    if (recipients.length === 0) {
        return json(400, { ok: false, code: "NO_RECIPIENTS", error: "No valid recipient email addresses provided." });
    }

    const senderName = (user.name || user.email || "A SafeHer user").slice(0, 80);
    const sourceLabel = SOURCE_LABELS[payload.source] || "Emergency Alert";
    const destination = payload.destination ? String(payload.destination).trim().slice(0, 100) : "";
    const ts = Number(payload.ts) || Date.now();
    const timeText = new Date(ts).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short"
    }) + " IST";

    const lat = typeof payload.lat === "number" && isFinite(payload.lat) ? payload.lat : null;
    const lng = typeof payload.lng === "number" && isFinite(payload.lng) ? payload.lng : null;
    const accuracy = typeof payload.accuracy === "number" && isFinite(payload.accuracy) ? Math.round(payload.accuracy) : null;
    const mapsUrl = lat !== null && lng !== null
        ? "https://www.google.com/maps?q=" + lat.toFixed(6) + "," + lng.toFixed(6)
        : null;

    const subject = "EMERGENCY SOS Alert - " + senderName + " needs help";

    const textLines = [
        "EMERGENCY! " + senderName + " needs help right now.",
        "",
        "Alert source: " + sourceLabel,
        "Time: " + timeText
    ];
    if (destination) textLines.push("Destination: " + destination);
    if (mapsUrl) {
        textLines.push("Location: " + mapsUrl + (accuracy !== null ? " (accuracy ~" + accuracy + " m)" : ""));
    } else {
        textLines.push("Location: Could not be detected on the device.");
    }
    textLines.push("");
    textLines.push("Please try calling " + senderName + " immediately. If you cannot reach them, call 112 (Emergency) or 1091 (Women Helpline).");
    const textBody = textLines.join("\n");

    const htmlBody = [
        '<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;border:1px solid #f0d7dc;border-radius:12px;overflow:hidden;background:#ffffff">',
        '  <div style="background:#d92d4f;color:#ffffff;padding:18px 22px">',
        '    <h2 style="margin:0;font-size:20px">EMERGENCY SOS ALERT</h2>',
        '    <p style="margin:6px 0 0;font-size:13px;opacity:0.95">Sent via SafeHer</p>',
        '  </div>',
        '  <div style="padding:20px 22px;color:#222222;font-size:14px;line-height:1.55">',
        '    <p style="margin:0 0 14px"><strong>' + escapeHtml(senderName) + '</strong> has triggered an emergency alert and needs help right now.</p>',
        '    <table style="width:100%;border-collapse:collapse;background:#faf7fb;border-radius:8px;margin-bottom:16px">',
        '      <tr><td style="padding:8px 12px;color:#666;font-size:13px;width:120px">Source</td><td style="padding:8px 12px;font-weight:bold;font-size:13px">' + escapeHtml(sourceLabel) + '</td></tr>',
        '      <tr><td style="padding:8px 12px;color:#666;font-size:13px">Time</td><td style="padding:8px 12px;font-size:13px">' + escapeHtml(timeText) + '</td></tr>',
        destination
            ? '      <tr><td style="padding:8px 12px;color:#666;font-size:13px">Destination</td><td style="padding:8px 12px;font-size:13px">' + escapeHtml(destination) + '</td></tr>'
            : '',
        '      <tr><td style="padding:8px 12px;color:#666;font-size:13px">Location</td><td style="padding:8px 12px;font-size:13px">' +
            (mapsUrl
                ? '<a href="' + escapeHtml(mapsUrl) + '" style="color:#6d47d9;font-weight:bold">Open in Google Maps</a>' +
                  (accuracy !== null ? ' <span style="color:#666">(~' + accuracy + ' m)</span>' : '')
                : 'Could not be detected on the device.') +
            '</td></tr>',
        '    </table>',
        mapsUrl
            ? '    <p style="margin:0 0 18px"><a href="' + escapeHtml(mapsUrl) + '" style="display:inline-block;background:#d92d4f;color:#ffffff;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:bold">View Live Location on Map</a></p>'
            : '',
        '    <p style="margin:0;color:#444;font-size:13px">Please try calling <strong>' + escapeHtml(senderName) + '</strong> right away. If you cannot reach them, contact emergency services on <strong>112</strong> or Women Helpline on <strong>1091</strong>.</p>',
        '  </div>',
        '</div>'
    ].join("\n");

    const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
            user: gmailUser,
            pass: gmailPass
        }
    });

    const results = await Promise.allSettled(
        recipients.map(function (r) {
            return transporter.sendMail({
                from: '"SafeHer SOS" <' + gmailUser + '>',
                to: r.email,
                replyTo: user.email || undefined,
                subject,
                text: textBody,
                html: htmlBody
            });
        })
    );

    const sent = results.filter((res) => res.status === "fulfilled").length;
    const failed = results.length - sent;

    if (sent === 0) {
        const firstErr = results[0] && results[0].reason ? String(results[0].reason.message || results[0].reason) : "Unknown error";
        console.error("Failed to send SOS emails:", firstErr);
        return json(502, {
            ok: false,
            sent: 0,
            failed,
            error: "Could not send email alerts. Check GMAIL_USER and GMAIL_APP_PASSWORD in Netlify."
        });
    }

    return json(200, {
        ok: true,
        sent,
        failed,
        total: recipients.length
    });
};
