const { handler } = require("../netlify/functions/send-sos");

module.exports = async function (req, res) {
    const event = {
        httpMethod: req.method,
        body: typeof req.body === "string" ? req.body : JSON.stringify(req.body || {})
    };

    const result = await handler(event);
    if (result.headers) {
        Object.entries(result.headers).forEach(function ([key, value]) {
            res.setHeader(key, value);
        });
    }
    res.status(result.statusCode || 200).send(result.body || "");
};
