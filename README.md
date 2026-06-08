# Messenger Order Bot 🤖🛍️

A Facebook Messenger chatbot that automates order-taking for your retail business. Customers can browse products, build a cart, provide delivery details, and confirm orders — all through Messenger. You get an email notification for every confirmed order.

---

## Features

- 👋 Auto-greets customers when they message your page
- 🛍️ Product catalog with quick-reply buttons
- 🛒 Add-to-cart with quantity tracking
- 👤 Collects customer name and delivery address
- 📋 Shows order summary for confirmation
- 📧 Sends you an email with full order details (via Nodemailer)
- 🔄 "restart" command works anytime to start over

---

## Project Structure

```
messenger-order-bot/
├── index.js          # Express server + webhook endpoints
├── bot.js            # Conversation logic & state machine
├── products.js       # Product catalog (edit your items here)
├── .env.example      # Template for environment variables
├── .env              # Your actual secrets (DO NOT commit this)
├── package.json      # Dependencies
└── README.md         # You are here
```

---

## Setup Instructions (Step-by-Step)

### Prerequisites

- A personal Facebook account
- A Facebook Page for your business (create one at [facebook.com/pages/create](https://www.facebook.com/pages/create))
- A [Render.com](https://render.com) account (free tier works)
- A Gmail account for sending order notification emails
- Node.js 18+ installed on your computer (only needed for local testing)

---

### Step 1: Create a Facebook Developer App

1. Go to [developers.facebook.com](https://developers.facebook.com) and log in.
2. Click **My Apps** → **Create App**.
3. Select **Business** as the app type → click **Next**.
4. Enter an app name (e.g., "My Shop Order Bot") and your contact email → **Create App**.
5. On the app dashboard, find **Messenger** and click **Set Up**.

---

### Step 2: Connect Your Facebook Page

1. In the Messenger settings, scroll to **Access Tokens**.
2. Click **Add or Remove Pages** and select your business page.
3. After adding the page, click **Generate Token** next to it.
4. **Copy the Page Access Token** — you'll need this later (store it safely!).
5. Go to **Settings** → **Basic** in the left sidebar of your Facebook App dashboard.
6. Next to **App Secret**, click **Show** → enter your Facebook password → **Copy the App Secret** (you'll need this too!).

---

### Step 3: Set Up Gmail App Password

Gmail requires an "App Password" instead of your regular password:

1. Go to [myaccount.google.com/security](https://myaccount.google.com/security).
2. Make sure **2-Step Verification** is turned ON.
3. Search for **App passwords** in the security settings (or go to [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords)).
4. Select **Mail** and **Other (Custom name)** → type "Order Bot" → **Generate**.
5. **Copy the 16-character password** that appears (e.g., `abcd efgh ijkl mnop`).

---

### Step 4: Deploy to Render.com

1. Push this project to a **GitHub** or **GitLab** repository.
   - Make sure `.env` is in your `.gitignore` file (never commit secrets!).

2. Go to [dashboard.render.com](https://dashboard.render.com) → **New** → **Web Service**.

3. Connect your GitHub/GitLab repo.

4. Configure the service:
   | Setting          | Value                   |
   | ---------------- | ----------------------- |
   | **Name**         | messenger-order-bot     |
   | **Region**       | Singapore (or closest)  |
   | **Runtime**      | Node                    |
   | **Build Command**| `npm install`           |
   | **Start Command**| `npm start`             |
   | **Plan**         | Free                    |

5. Click **Advanced** → **Add Environment Variables** and add each variable from `.env.example`:

   | Key                | Value                                    |
   | ------------------ | ---------------------------------------- |
   | `PAGE_ACCESS_TOKEN`| *(paste from Step 2)*                    |
   | `VERIFY_TOKEN`     | *(make up any secret, e.g.* `my_secret_verify_123` *)* |
   | `APP_SECRET`       | *(paste App Secret from Step 2)*         |
   | `EMAIL_SERVICE`    | `gmail`                                  |
   | `EMAIL_USER`       | `your_email@gmail.com`                   |
   | `EMAIL_PASS`       | *(paste 16-char app password from Step 3)* |
   | `NOTIFY_EMAIL`     | *(the email where you want order notifications)* |

6. Click **Create Web Service** and wait for the deploy to finish.

7. Copy your Render URL (e.g., `https://messenger-order-bot.onrender.com`).

---

### Step 5: Connect the Webhook on Facebook

1. Go back to your app on [developers.facebook.com](https://developers.facebook.com).
2. In the Messenger settings, scroll to **Webhooks** → click **Add Callback URL**.
3. Enter:
   - **Callback URL**: `https://your-render-url.onrender.com/webhook`
   - **Verify Token**: the same `VERIFY_TOKEN` you set in Step 4
4. Click **Verify and Save**. You should see a green checkmark ✅.
5. Click **Add Subscriptions** and check:
   - ✅ `messages`
   - ✅ `messaging_postbacks`
6. Click **Save**.

---

### Step 6: Test Your Bot!

1. Open your Facebook Page in Messenger (or go to [m.me/YOUR_PAGE_USERNAME](https://m.me/)).
2. Send any message — the bot should greet you and show the product catalog!
3. Try the full flow: add items → checkout → enter name → enter address → confirm.
4. Check your email — you should receive the order details!

> **⚠️ Important**: While your app is in **Development Mode**, only Facebook accounts with an Admin, Developer, or Tester role on the app can interact with the bot. To let anyone message your bot, you need to submit your app for **App Review** (see Step 7).

---

### Step 7: Go Live (Optional — for public access)

To allow *any* Messenger user (not just app admins/testers) to message your bot:

1. In the Facebook Developer dashboard, go to **App Review** → **Permissions and Features**.
2. Request the **pages_messaging** permission.
3. You'll need to:
   - Provide a Privacy Policy URL
   - Record a short screencast showing how the bot works
   - Explain the bot's purpose
4. Facebook will review your app (usually takes a few days).
5. Once approved, toggle your app to **Live** mode in the top bar.

---

## Customizing Products

Edit `products.js` to change your catalog:

```js
const products = [
  {
    id: "white_tee",       // unique short ID
    name: "Classic White Tee",  // display name
    price: 299,            // price in PHP (no decimals)
    emoji: "👕",           // emoji shown in the button
  },
  // Add more products here...
];
```

**Limits**: Messenger allows a maximum of **13 quick-reply buttons** at a time (11 products + View Cart + Checkout). If you have more products, consider breaking them into categories.

---

## Local Development

```bash
# 1. Clone the repo
git clone https://github.com/your-username/messenger-order-bot.git
cd messenger-order-bot

# 2. Install dependencies
npm install

# 3. Create your .env file
cp .env.example .env
# Then edit .env and fill in your values

# 4. Start the server
npm run dev

# 5. Expose localhost with a tunnel (for webhook testing)
# Option A: ngrok
npx ngrok http 3000

# Option B: localtunnel
npx localtunnel --port 3000
```

Then use the tunnel URL as your webhook Callback URL in the Facebook Developer dashboard.

---

## Troubleshooting

| Problem | Solution |
|---------|----------|
| Webhook verification fails | Double-check your `VERIFY_TOKEN` matches in both Render env vars and Facebook webhook settings |
| Bot doesn't respond | Check Render logs for errors. Make sure you subscribed to `messages` and `messaging_postbacks` in webhook settings |
| "This message is no longer available" | Your app might be in development mode and the user isn't a tester |
| Email not sending | Verify your Gmail App Password, make sure 2FA is enabled, and check Render logs for Nodemailer errors |
| Render app sleeps after 15 min | This is normal on the free tier. The first message after sleep takes ~30s to wake up. Consider upgrading to a paid plan for production use |

---

## Tech Stack

- **Runtime**: Node.js + Express
- **Platform**: Facebook Messenger Webhooks API (Graph API v19.0)
- **Email**: Nodemailer (Gmail SMTP)
- **Hosting**: Render.com (free tier)

---

## License

MIT — use this however you like! 🚀
