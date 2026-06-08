/**
 * bot.js — Conversation logic and state management
 *
 * Implements a simple state-machine per user (keyed by their Facebook PSID).
 * States:
 *   GREETING        → first contact or restart
 *   BROWSING        → viewing catalog, adding items
 *   COLLECTING_NAME → waiting for customer name
 *   COLLECTING_ADDR → waiting for delivery address
 *   CONFIRMING      → reviewing order summary
 */

const axios = require("axios");
const nodemailer = require("nodemailer");
const { products, getProductById, formatPrice } = require("./products");

// Global Nodemailer transporter (reused across sends)
const transporter = nodemailer.createTransport({
  service: process.env.EMAIL_SERVICE || "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

// ─── In-memory session store ────────────────────────────────────────────
// Key: senderPsid (string)   Value: session object
const sessions = new Map();

function getSession(senderPsid) {
  if (!sessions.has(senderPsid)) {
    sessions.set(senderPsid, {
      state: "GREETING",
      cart: [],        // [{ product, qty }]
      name: null,
      address: null,
    });
  }
  return sessions.get(senderPsid);
}

function resetSession(senderPsid) {
  sessions.delete(senderPsid);
}

// ─── Messenger Send API helper ──────────────────────────────────────────

const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN;
const GRAPH_API = "https://graph.facebook.com/v19.0/me/messages";

/**
 * Send a raw message payload to a recipient via the Messenger Send API.
 */
async function callSendAPI(senderPsid, messagePayload) {
  try {
    await axios.post(
      GRAPH_API,
      {
        recipient: { id: senderPsid },
        messaging_type: "RESPONSE",
        message: messagePayload,
      },
      {
        params: { access_token: PAGE_ACCESS_TOKEN },
        headers: { "Content-Type": "application/json" },
      }
    );
  } catch (err) {
    console.error(
      "Send API error:",
      err.response ? JSON.stringify(err.response.data) : err.message
    );
  }
}

/** Send a plain text message. */
async function sendText(psid, text) {
  await callSendAPI(psid, { text });
}

/** Send a text message with quick-reply buttons. */
async function sendQuickReplies(psid, text, replies) {
  await callSendAPI(psid, {
    text,
    quick_replies: replies.map((r) => ({
      content_type: "text",
      title: r.title,
      payload: r.payload,
    })),
  });
}

// ─── Catalog & cart helpers ─────────────────────────────────────────────

/** Build the quick-reply buttons for the product catalog + checkout. */
function catalogReplies(cart) {
  const replies = products.map((p) => ({
    title: `${p.emoji} ${p.name}`.substring(0, 20),
    payload: `ADD_${p.id}`,
  }));

  if (cart.length > 0) {
    replies.push({ title: "🛒 View Cart", payload: "VIEW_CART" });
    replies.push({ title: "✅ Checkout", payload: "CHECKOUT" });
  }

  return replies;
}

/** Add a product to the cart (or increment its quantity). */
function addToCart(cart, productId) {
  const existing = cart.find((item) => item.product.id === productId);
  if (existing) {
    existing.qty += 1;
  } else {
    const product = getProductById(productId);
    if (product) cart.push({ product, qty: 1 });
  }
}

/** Remove a product from the cart (decrement quantity, and remove item if qty is 0). */
function removeFromCart(cart, productId) {
  const idx = cart.findIndex((item) => item.product.id === productId);
  if (idx > -1) {
    const item = cart[idx];
    if (item.qty > 1) {
      item.qty -= 1;
      return { product: item.product, removedAll: false };
    } else {
      const product = item.product;
      cart.splice(idx, 1);
      return { product, removedAll: true };
    }
  }
  return null;
}

/** Build a human-readable order summary string. */
function buildOrderSummary(session) {
  let lines = ["📋 *Order Summary*\n"];

  let total = 0;
  session.cart.forEach((item, i) => {
    const subtotal = item.product.price * item.qty;
    total += subtotal;
    lines.push(
      `${i + 1}. ${item.product.emoji} ${item.product.name} × ${item.qty} — ${formatPrice(subtotal)}`
    );
  });

  lines.push(`\n💰 Total: ${formatPrice(total)}`);
  lines.push(`👤 Name: ${session.name}`);
  lines.push(`📍 Address: ${session.address}`);

  return { text: lines.join("\n"), total };
}

// ─── Email notification ─────────────────────────────────────────────────

async function sendOrderEmail(session, senderPsid) {
  const { text, total } = buildOrderSummary(session);

  const mailOptions = {
    from: `"Order Bot" <${process.env.EMAIL_USER}>`,
    to: process.env.NOTIFY_EMAIL,
    subject: `🛍️ New Order from ${session.name} — ${formatPrice(total)}`,
    text:
      `New order received via Messenger!\n` +
      `Sender PSID: ${senderPsid}\n\n` +
      text.replace(/\*/g, ""),   // strip markdown bold for plain-text email
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`📧  Order email sent for PSID ${senderPsid}`);
  } catch (err) {
    console.error("Email send error:", err.message);
  }
}

// ─── Main message handler ───────────────────────────────────────────────

/**
 * Handle an incoming message event from the webhook.
 * @param {object} event - A single messaging event from the webhook payload.
 */
async function handleMessage(event) {
  const senderPsid = event.sender.id;
  const message = event.message;

  // Ignore echoes of our own messages
  if (message && message.is_echo) return;

  const session = getSession(senderPsid);
  const text = message?.text?.trim() || "";
  const payload = message?.quick_reply?.payload || "";

  // ── Global commands (work from any state) ──
  if (text.toLowerCase() === "restart" || text.toLowerCase() === "cancel" || payload === "RESTART") {
    resetSession(senderPsid);
    return greet(senderPsid);
  }

  // ── State machine ──
  switch (session.state) {
    case "GREETING":
      return greet(senderPsid);

    case "BROWSING":
      return handleBrowsing(senderPsid, session, text, payload);

    case "COLLECTING_NAME":
      return handleCollectName(senderPsid, session, text);

    case "COLLECTING_ADDR":
      return handleCollectAddress(senderPsid, session, text);

    case "CONFIRMING":
      return handleConfirmation(senderPsid, session, payload, text);

    default:
      resetSession(senderPsid);
      return greet(senderPsid);
  }
}

// ─── State handlers ─────────────────────────────────────────────────────

async function greet(psid) {
  const session = getSession(psid);
  session.state = "BROWSING";
  session.cart = [];
  session.name = null;
  session.address = null;

  await sendText(
    psid,
    `👋 Hey there! Welcome to our shop!\n\nBrowse our products below and tap to add items to your cart. When you're ready, hit ✅ Checkout.\n\nType "restart" at any time to start over.`
  );
  await sendQuickReplies(
    psid,
    "🛍️ What would you like to order?",
    catalogReplies(session.cart)
  );
}

async function handleBrowsing(psid, session, text, payload) {
  // Handle "ADD_<product_id>" payloads
  if (payload.startsWith("ADD_")) {
    const productId = payload.replace("ADD_", "");
    const product = getProductById(productId);

    if (product) {
      addToCart(session.cart, productId);
      await sendText(psid, `✅ Added ${product.emoji} ${product.name} to your cart!`);
      await sendQuickReplies(
        psid,
        "Anything else?",
        catalogReplies(session.cart)
      );
    }
    return;
  }

  // Handle "REMOVE_<product_id>" payloads
  if (payload.startsWith("REMOVE_")) {
    const productId = payload.replace("REMOVE_", "");
    const result = removeFromCart(session.cart, productId);

    if (result) {
      const { product, removedAll } = result;
      if (removedAll) {
        await sendText(psid, `❌ Removed all ${product.emoji} ${product.name} from your cart.`);
      } else {
        await sendText(psid, `➖ Removed one ${product.emoji} ${product.name} from your cart.`);
      }
    }

    if (session.cart.length > 0) {
      const removeReplies = session.cart.map((item) => ({
        title: `❌ ${item.product.name}`.substring(0, 20),
        payload: `REMOVE_${item.product.id}`,
      }));
      removeReplies.push({ title: "🛒 View Cart", payload: "VIEW_CART" });

      await sendQuickReplies(
        psid,
        "Would you like to remove anything else?",
        removeReplies
      );
    } else {
      await sendText(psid, "Your cart is now empty.");
      await sendQuickReplies(
        psid,
        "🛍️ What would you like to order?",
        catalogReplies(session.cart)
      );
    }
    return;
  }

  // View cart
  if (payload === "VIEW_CART") {
    if (session.cart.length === 0) {
      await sendText(psid, "Your cart is empty! Tap a product to add it.");
      await sendQuickReplies(
        psid,
        "🛍️ What would you like to order?",
        catalogReplies(session.cart)
      );
    } else {
      let cartText = "🛒 *Your Cart:*\n\n";
      let total = 0;
      session.cart.forEach((item, i) => {
        const subtotal = item.product.price * item.qty;
        total += subtotal;
        cartText += `${i + 1}. ${item.product.emoji} ${item.product.name} × ${item.qty} — ${formatPrice(subtotal)}\n`;
      });
      cartText += `\n💰 Subtotal: ${formatPrice(total)}`;
      await sendText(psid, cartText);
      await sendQuickReplies(psid, "What would you like to do?", [
        { title: "✅ Checkout", payload: "CHECKOUT" },
        { title: "🛍️ Shop More", payload: "SHOP_MORE" },
        { title: "❌ Remove Items", payload: "REMOVE_MENU" },
      ]);
    }
    return;
  }

  // Shop More
  if (payload === "SHOP_MORE") {
    await sendQuickReplies(
      psid,
      "🛍️ What would you like to order?",
      catalogReplies(session.cart)
    );
    return;
  }

  // Remove Menu
  if (payload === "REMOVE_MENU") {
    if (session.cart.length === 0) {
      await sendText(psid, "Your cart is empty!");
      await sendQuickReplies(
        psid,
        "🛍️ What would you like to order?",
        catalogReplies(session.cart)
      );
      return;
    }

    const removeReplies = session.cart.map((item) => ({
      title: `❌ ${item.product.name}`.substring(0, 20),
      payload: `REMOVE_${item.product.id}`,
    }));
    removeReplies.push({ title: "🛒 View Cart", payload: "VIEW_CART" });

    await sendQuickReplies(
      psid,
      "Select an item to remove 1 unit from your cart:",
      removeReplies
    );
    return;
  }

  // Checkout
  if (payload === "CHECKOUT") {
    if (session.cart.length === 0) {
      await sendText(psid, "Your cart is empty! Add some items first. 😊");
      await sendQuickReplies(
        psid,
        "🛍️ What would you like to order?",
        catalogReplies(session.cart)
      );
      return;
    }
    session.state = "COLLECTING_NAME";
    await sendText(
      psid,
      "Great choices! 🎉\n\nLet's get your delivery details.\n\n👤 What's your full name?"
    );
    return;
  }

  // If the user typed something that's not a recognized command, nudge them
  await sendQuickReplies(
    psid,
    "Tap a product below to add it to your cart, or hit ✅ Checkout when you're ready!",
    catalogReplies(session.cart)
  );
}

async function handleCollectName(psid, session, text) {
  if (!text || text.length < 2) {
    await sendText(psid, "Please enter your full name (at least 2 characters).");
    return;
  }

  session.name = text;
  session.state = "COLLECTING_ADDR";
  await sendText(
    psid,
    `Thanks, ${session.name}! 😊\n\n📍 Now please type your complete delivery address.`
  );
}

async function handleCollectAddress(psid, session, text) {
  if (!text || text.length < 5) {
    await sendText(
      psid,
      "Please enter a complete delivery address (street, city, etc.)."
    );
    return;
  }

  session.address = text;
  session.state = "CONFIRMING";

  const { text: summary } = buildOrderSummary(session);
  await sendText(psid, summary);
  await sendQuickReplies(psid, "Does everything look correct?", [
    { title: "✅ Confirm Order", payload: "CONFIRM_YES" },
    { title: "❌ Cancel", payload: "CONFIRM_NO" },
    { title: "🔄 Restart", payload: "RESTART" },
  ]);
}

async function handleConfirmation(psid, session, payload, text) {
  if (payload === "CONFIRM_YES" || text.toLowerCase() === "yes") {
    await sendText(
      psid,
      "🎉 Your order has been placed! We'll process it shortly.\n\nThank you for shopping with us! 💛\n\nType anything to start a new order."
    );

    // Send email notification to the shop owner
    await sendOrderEmail(session, psid);

    // Reset for next interaction
    resetSession(psid);
    return;
  }

  if (payload === "CONFIRM_NO" || text.toLowerCase() === "no") {
    resetSession(psid);
    await sendText(psid, "Order cancelled. No worries! 😊");
    return greet(psid);
  }

  // Unrecognized response while confirming
  await sendQuickReplies(psid, "Please confirm or cancel your order:", [
    { title: "✅ Confirm Order", payload: "CONFIRM_YES" },
    { title: "❌ Cancel", payload: "CONFIRM_NO" },
  ]);
}

// ─── Postback handler (for persistent menus, get-started, etc.) ─────────

async function handlePostback(event) {
  const senderPsid = event.sender.id;
  const payload = event.postback?.payload || "";

  if (payload === "GET_STARTED" || payload === "RESTART") {
    resetSession(senderPsid);
    return greet(senderPsid);
  }
}

module.exports = { handleMessage, handlePostback };
