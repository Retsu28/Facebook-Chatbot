/**
 * index.js — Express server + Facebook Messenger webhook handler
 */

require("dotenv").config();

const crypto = require("crypto");
const express = require("express");
const { handleMessage, handlePostback } = require("./bot");

const app = express();
const PORT = process.env.PORT || 3000;
const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const APP_SECRET = process.env.APP_SECRET;

// Parse JSON and preserve raw body for signature verification
app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);

// ─── Webhook signature verification ────────────────────────────────────
// Facebook signs every webhook POST with HMAC-SHA256 using your App Secret.
// This middleware rejects any request with a missing or invalid signature.

function verifyRequestSignature(req, res, next) {
  const signature = req.headers["x-hub-signature-256"];

  if (!signature) {
    console.warn("⚠️  Missing x-hub-signature-256 header.");
    return res.sendStatus(401);
  }

  const expected =
    "sha256=" +
    crypto.createHmac("sha256", APP_SECRET).update(req.rawBody).digest("hex");

  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    console.warn("⚠️  Invalid webhook signature — request rejected.");
    return res.sendStatus(403);
  }

  next();
}

// ─── Health check ───────────────────────────────────────────────────────

app.get("/", (req, res) => {
  res.status(200).send("🤖 Messenger Order Bot is running!");
});

// ─── Webhook verification (GET) ─────────────────────────────────────────
// Facebook sends a GET request to verify the webhook URL during setup.
// It expects you to echo back the 'hub.challenge' value when the token matches.

app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    console.log("✅  Webhook verified successfully!");
    return res.status(200).send(challenge);
  }

  console.warn("⚠️  Webhook verification failed. Check your VERIFY_TOKEN.");
  return res.sendStatus(403);
});

// ─── Webhook event receiver (POST) ──────────────────────────────────────
// Facebook sends POST requests here whenever someone messages your page.

app.post("/webhook", verifyRequestSignature, async (req, res) => {
  const body = req.body;

  // Verify this is a page subscription event
  if (body.object !== "page") {
    return res.sendStatus(404);
  }

  // Respond with 200 immediately so Facebook doesn't retry
  // (process events asynchronously below)
  res.status(200).send("EVENT_RECEIVED");

  // Process each entry (there can be multiple)
  for (const entry of body.entry) {
    const events = entry.messaging;
    if (!events) continue;

    for (const event of events) {
      try {
        if (event.message) {
          await handleMessage(event);
        } else if (event.postback) {
          await handlePostback(event);
        }
      } catch (err) {
        console.error("Error handling event:", err);
      }
    }
  }
});

// ─── Start server ───────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`\n🚀  Messenger Order Bot listening on port ${PORT}`);
  console.log(`    Health:  http://localhost:${PORT}/`);
  console.log(`    Webhook: http://localhost:${PORT}/webhook\n`);
});
