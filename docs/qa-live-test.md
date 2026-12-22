# Solangi Ecommerce — live QA guide

Site: https://solangiecommerce.com/en  
Start only after a deployment is **Completed** and https://solangiecommerce.com/api/health returns `"db":"up"`.

This guide covers everything merged up to the password sign-in change (client feedback of 19-12-2026): the shop, the customer panel (Phases A–C: returns, support, coupons, wallet, SBI Coins), the seller panel, and the admin panel with password sign-in. Each step says what should happen. If something else happens, note the step number, the account, and a screenshot.

## Before you start

1. Open https://solangiecommerce.com/api/health
2. Pass: `"ok": true` and `"db": "up"`
3. Fail: `"db": "down"`. Stop here: the database is not connected. Don't file shop bugs until this passes.

### Accounts you need

| Account | Used for | How to get it |
|---|---|---|
| **Customer A** | Most customer steps | Register a new phone and an inbox you can open (step 3) |
| **Customer B** | Cart switching | A second phone and inbox, registered like Customer A |
| **Seller** | Seller steps | A third phone and inbox; apply to sell, then approve as admin (step 14) |
| **Admin** | Admin steps | An existing admin with a password (step 7) |

Use test accounts only. Withdrawals and cash-outs never move money by themselves, but the admin's "Mark paid" records a payment as made. Use a made-up reference such as `TEST-1` and note it.

## 1. Homepage, header and catalog

1. Open https://solangiecommerce.com/en. You should see the title Solangi Ecommerce, the slogan YOUR TRUST IS OUR WEALTH, category tiles, a hero, flash-sale, featured and trending products.
2. No product or category tile should show a broken-image icon. The Sports & Outdoor and Agriculture tiles show photos.
3. The offers in the top bar scroll in a loop and pause while you touch or hover them.
4. Open a category, for example Fashion. Products in that category appear.
5. Open a product. Name, price, description and any approved reviews show.
6. Header search: type `kurta` and submit. A matching product appears. Clear the filters and the list comes back.
7. Footer: open About, FAQs, Shipping, Privacy, Terms and Contact. Each opens a page in English, and in Urdu after you switch language. The email address opens your mail app.
8. Footer details: the new round badge logo, "Founder & CEO: IMDAD ALI SOLANGI", the Kashmore address, the email, Help Line +92 334 2266200 (tapping it on a phone starts a call), the Facebook / Instagram / TikTok / YouTube / WhatsApp icons, only "Cash on delivery" as payment, and an **Our Services** column (Online Training marked Soon, Special Offers, D2C · B2C · C2C · B2B · C2B, Network Marketing, Affiliate Program, As an Investor).
9. **Subscribe Now:** enter an email and Subscribe. A thank-you message replaces the form. Admin → Newsletter lists it; "Download list (CSV)" opens in Excel; Remove crosses it out.
10. Homepage: no made-up reviews. Until a buyer's review is approved, the Customer reviews section explains how reviews appear. The Board of Directors section is hidden until Admin → Board & team has someone in it.

**On a phone (or a browser at about 375px wide):**

11. The header shows the logo, the slogan, the cart with its count, and the menu button at the right edge. The page doesn't scroll sideways.
12. A Sign in button sits next to the language and currency pickers. It reads Account once you're signed in.
13. Tap the menu button. A panel slides in over a dimmed page, grouped into Shop / Your Solangi / Help. It closes when you tap a link, tap outside it, or tap X.
14. The menu has no Admin link unless you're signed in as an admin.

## 2. Language and currency

1. Switch the language to UR. Text changes to Urdu and the page reads right to left. On a phone, the menu slides in from the left.
2. Switch back to EN.
3. Switch the currency to USD, then back to PKR. The currency label and prices change. This is display only: checkout totals are always in PKR.

## 3. Sign-up, sign-in and passwords

Everyone except admins signs in with **mobile number or email + password**. The sign-in and sign-up pages have tabs for Customer, Seller / Vendor, Affiliate, MLM and Investor; it is one Solangi account, and the tab only decides which panel opens.

1. Open https://solangiecommerce.com/en/auth/register and register **Customer A**: full name, mobile, email, password and confirm password. The eye button shows and hides the password. Mismatched passwords, fewer than 8 characters, or no number are refused before anything is sent.
2. A 6-digit code arrives from `admin@solangiecommerce.com`. Enter it and the account opens. Until then no account exists. "Send a new code" works after a minute.
3. Registering the same mobile or the same email again is refused.
4. Sign out, then sign in at https://solangiecommerce.com/en/auth/login with the mobile and password. Then with the email (any capitals) and password. Then with the mobile written `+92 3xx xxxxxxx`. All open the **same** account.
5. **Wrong password:** the message doesn't say whether the mobile/email or the password was wrong. 5 wrong passwords lock the account for 15 minutes, even for the right password.
6. **Remember me:** with it ticked you stay signed in for 30 days. Unticked, closing the browser signs you out.
7. **Tabs:** sign in with the Seller / Vendor tab: the seller panel opens. Affiliate, MLM and Investor open their information pages for now.
8. **Forgot password:** sign out, choose Forgot password, enter Customer A's email. An email with a reset link arrives. The same message shows for an email that has no account. The link works once and for 30 minutes. After the reset every device is signed out, and the old password no longer works.
9. **Accounts made before passwords:** they have no password yet. Signing in says to use Forgot password; after that they sign in normally.
10. If sign-in shows an error, write down the `ref:` text in the message (for example `ref: EAUTH`).

## 4. Cart

1. While signed out, add a product to the cart. The header count shows 1.
2. Sign in as Customer A. The product is in the cart **once**, with quantity 1.
3. Refresh the page several times, and sign out and back in twice. The quantity stays 1.
4. Change a quantity in the cart. The total follows the quantities.
5. Sign out. The cart is empty (count 0).
6. Sign in as **Customer B** in the same browser. Customer A's items don't appear.
7. Sign back in as Customer A. Customer A's cart is still there.

### Quantity per order

1. Product page: a − / + picker sets the quantity (starts at the product's minimum). Add to cart adds that many.
2. Admin → Products (or Seller → Listings): set Minimum per order 2 and Maximum per order 3 on a product. A maximum below the minimum is refused.
3. The product page and cart picker stay between 2 and 3 (and never above stock). Ordering 1 or 4 through the API is refused with a clear message.

## 5. Wishlist

1. While signed out, tap the heart on a product card. It fills in and the wishlist count in the header goes up.
2. Sign in as Customer A. The saved product is in Account → Wishlist.
3. On a product page, tap Save. Refresh. The product stays in the wishlist.
4. Remove it. It's gone after a refresh.

## 6. Checkout, orders and cancelling

Ask the admin to create a coupon first (step 15.4), for example `TEST10`, 10% off, no minimum.

1. As Customer A, add two products and open checkout.
2. Choose or add an address. Account → Addresses keeps the address after a refresh, and you can edit or delete it there.
3. Enter the coupon. The discount shows. A made-up code is rejected.
4. Payment is cash on delivery. If Customer A has a wallet balance or SBI Coins, "Use my wallet balance" and "Use N SBI Coins" options appear (see steps 12 and 13).
5. Place the order. The success page shows an order id starting with `SE-`.
6. Account → Orders lists it as Placed, with a timeline. The bell in the header shows a new alert, and an "order placed" email arrives.
7. Place a second order, then tap Cancel order. A Solangi pop-up (not the browser's grey box) asks "Cancel order SE-…?". Tap Keep order: nothing changes. Tap Cancel again and confirm: the order shows Cancelled.
8. An order can only be cancelled while it is Placed.

## 7. Admin sign-in and admin accounts

Admins sign in with a **password**. Email codes don't work for admin accounts.

1. Open https://solangiecommerce.com/en/auth/admin. If this admin has no password yet, choose **Set or reset password**. A code goes to the admin's **saved** email. Enter it and set a password of at least 8 characters, with letters and a number.
2. Sign in with phone + password. Then sign out and sign in with email + password. Both work, and `+92…` spellings of the phone also work.
3. A wrong password says the details are wrong, without saying which part. 5 wrong passwords lock the account for 15 minutes.
4. Try to sign in as the admin through the customer sign-in page. It says admins use the admin sign-in page. Forgot password never sends a link for an admin account.
5. As Customer A, open https://solangiecommerce.com/en/admin. You're sent away.
6. Admin → Settings → Your admin password: change the password. Other devices signed in as this admin are signed out; this one stays signed in.
7. Admin → People → Add admin: enter a name, mobile and email. That person gets an email telling them how to set their password.

## 8. Orders, tracking and alerts (admin → customer)

1. Admin → Orders: find Customer A's order. Use the filters and search to find it by `SE-` id.
2. Move it Placed → Packed → Shipped. When shipping, add a courier and tracking number.
3. As Customer A, the order shows the same status and the tracking number. An alert and an email arrive for each change.
4. Move the order to Delivered. Customer A gets the alert, and Return and Review options appear on that order.
5. Account → Settings: turn off order-update emails, then move another order on. The in-app alert still arrives, but no email does.

## 9. Reviews

1. As Customer A, review a product from the **delivered** order. A product from an order that wasn't delivered can't be reviewed, and you can only review a product once.
2. The review waits for approval and doesn't show on the product yet.
3. Admin → Reviews: publish it. It shows on the product page with a "Verified buyer" badge, and Customer A gets an alert.
4. The published review also shows in **Customer reviews** on the homepage within a minute, with the product name. No redeploy is needed.
5. Reject or delete a review. It disappears from the product and the homepage.

## 10. Returns and refunds

1. Before delivery, Account → Returns explains the steps and says no order can be returned yet; an open order says returns open after delivery. Once delivered, Account → Returns lists the order under "Orders you can return". Tap Request a return (there or on the order). Add a reason, details and, optionally, a photo. The return window is 7 days by default; the admin can change it in Settings.
2. Account → Returns shows the request as pending.
3. Admin → Returns: approve it with a refund amount (it can be less than the order), then choose **Refund to wallet**. Customer A's wallet goes up by that amount at once, and an alert and email arrive. A double click doesn't refund twice.
4. On another return, choose Reject with a note. Customer A sees the note.
5. **Mark refunded** (instead of Refund to wallet) only records a refund paid by hand. No money moves.
6. A refunded order no longer counts toward the seller's earnings (step 14.8), and the SBI Coins it earned are taken back (step 13).

### Coupons for customers

1. Admin → Coupons: create a coupon with "Show to customers" ticked (it's ticked by default for new coupons).
2. Customer A → Account → My coupons shows it with Copy code. At checkout the offer appears under the coupon box; tapping it applies it.
3. A coupon with "Show to customers" unticked is not listed; it still works if typed.

## 11. Support

1. As Customer A, open Account → Help & complaints and start a request, linked to an order.
2. Admin → Support: reply. Customer A sees the reply in the thread and gets an email.
3. Customer A closes the request, then reopens it.
4. Customer B can't see Customer A's request.

## 12. Wallet and withdrawals

1. Account → Wallet explains how money comes in (refunds, rank rewards, Solangi credits) and how to use it. "Add money" shows "Soon" and only explains why (cash on delivery only). Under the balance: Refunds received, Paid for orders, Withdrawn. History has tabs All · Payments · Refunds · Withdrawals. Admin → Wallets → Balances: find Customer A and credit Rs 1,000 with a reason. Customer A's Account → Wallet shows the new balance, with the reason in the history.
2. At checkout, tick "Use my wallet balance". The wallet pays all or part of the order and any remainder stays cash on delivery. Cancel that order: the wallet amount comes back.
3. Request a withdrawal below Rs 500. It's refused (the minimum is an admin setting).
4. Request a withdrawal of Rs 500 to JazzCash, Easypaisa or a bank IBAN. The money leaves the balance right away, and a second withdrawal can't be requested while this one is open.
5. Admin → Wallets: the request is in the queue with the full account details. Reject it with a reason: the money comes back and Customer A is told why.
6. Request again, then choose Mark paid with a test reference. Customer A sees it as paid with that reference. This only records the payment: send nothing.
7. Account → Settings → Delete account is blocked while the wallet has money or a withdrawal is open.

## 13. SBI Coins, ranks and rewards

How coins work: when an order is **delivered**, the buyer gets 20% of Solangi's margin on it, as coins worth Rs 0.50 each. For a seller's product the margin is the commission; for Solangi's own products it is the category's commission rate. Example: a Rs 1,000 Fashion product at 30% gives Rs 300 margin, so the buyer gets 120 coins. Open orders show "+N SBI Coins on delivery", and My SBI Coins shows the coins on the way.

1. Place an order: Orders shows "+N SBI Coins on delivery" on it. Deliver it (Admin → Orders). Customer A's My SBI Coins page shows the coins earned, and so does the order.
2. My SBI Coins shows: available, lifetime and redeemed coins, the value in PKR, "1 coin = PKR 0.50", the Earned / Redeemed / By order tabs, and a statement you can download as CSV.
3. At checkout, "Use N SBI Coins" pays up to 50% of the order (after the coupon). Cancel that order: the coins come back.
4. Approve a return on an order that earned coins (step 10). Those coins are taken back. If the return is then rejected, they come back.
5. **Rank and reward:** Admin → SBI Coins & ranks → Members, add enough coins to Customer A to pass the first rank (INNOVA, 10,000 coins). Customer A's rank goes up, the count for the next rank starts again from zero (extra coins carry over), and the coins to spend stay the same, and a **pending** reward appears under Reward distribution. No cash is paid yet.
6. Approve the reward. The cash reward lands in Customer A's wallet. If the rank also has a gift, the reward stays Approved until you click Gift delivered. Rejecting a reward needs a reason and keeps the rank.
7. **Cash out:** Customer A requests a coin cash-out of at least 1,000 coins. The coins are held at once. Admin → Coin cash-outs: approve, then complete it with a test reference, or reject it (the coins come back). Customer A gets an alert at each step. Cashing out never lowers total coins or the rank.
8. Admin → SBI Coins & ranks → Rules: the share %, coin value, maximum % per order and referral coins can be changed. Each rank's target is the number of new coins needed after the rank before it.

## 14. Seller

1. As the **Seller** account (a customer to begin with), apply to sell from the account page, or from https://solangiecommerce.com/en/auth/register?role=seller. The account page shows the application as pending.
2. Admin → Sellers: approve the store. The seller receives an approval email. Rejecting, suspending or reinstating a store also sends an email with the admin's reason.
3. Open https://solangiecommerce.com/en/seller. Save the store name and city, then refresh: they stick.
4. Create a listing with a photo, price and stock. It goes to **Admin → Listing review** and isn't on the shop until approved. Approve it: it appears on the shop, and the seller gets an email.
5. Edit the price: the change goes back to review. A stock-only change stays live.
6. Customer A orders the seller's product. Seller → Orders shows it. The buyer's address and phone only appear after the seller presses **Accept**. Pack it, then mark it Shipped with a courier and tracking number: Customer A sees the tracking.
7. Seller → Wallet → Sales and commission shows the commission taken for each category. Commission follows the product's category (for example Fashion 30%, Computers 12%) unless the admin set a rate for this seller.
8. After delivery, the money shows in Seller → Wallet as **On hold** until the return time ends, then as **Available now**.
9. Delete the listing. The shop no longer shows it.
10. Customer A opens https://solangiecommerce.com/en/seller and is sent to their account. A suspended seller loses access straight away.

### Business types, marketplace models and listings

1. Seller → **Business types**: add a second type, fill it in, upload a CNIC file and send it for approval. It locks while being reviewed.
2. Admin → **Seller types & models**: open the document, then ask for more information. The seller gets a notification with your note. The seller sends it again; approve it.
3. Seller → **Marketplace models**: ask for a model. Admin approves it. Switching a model off takes its listings out of the shop; switching it on brings them back.
4. Seller → **Listings → Add listing**: go through the five steps with two photos, a sale price, a quantity price and a second model. Close the page halfway and come back: it offers to continue.
5. Admin → **Listing review**: publish the listing, then approve the extra model separately.
6. As a customer, change the quantity on the product page: the price follows the table. The cart, checkout and order show the same price.
7. Seller → **Listings → Import from a file**: download the template, add a row with a mistake and one without. The check explains the mistake; only the good row is imported.
8. Admin → **Seller types & models → Commission by marketplace model**: set a rate; the next order in that model uses it.

### Orders, money, reports, ranks and marketing

1. Place an order with products from two sellers. Each seller sees only their own items and total. Before accepting, the address and phone are hidden.
2. As one seller, **Decline** one item with a reason: the customer's total goes down and the stock comes back. The rest of the order carries on.
3. Accept, put on hold, continue, pack, ready, ship, out for delivery, delivery failed: **History** lists every step. A private note never shows to the customer. Open the invoice, packing slip and address label.
4. As the customer, before anyone accepts: **Cancel order** works. After a seller accepts, it becomes **Ask to cancel**: the seller (or the admin, when two sellers are involved) says yes or no.
5. Ask for a return and choose refund or replacement. Seller → **Returns**: accept or dispute it with a message and photo. Admin → Returns shows the seller's side and makes the decision. When the item is back, the seller records whether it can be sold again; if so, the stock goes up.
6. Seller → **Wallet → Payment accounts**: add an account (it asks for the password). Admin → Payouts → **Accounts to check**: approve it. Then the seller can withdraw. A second withdrawal is refused while one is open.
7. Admin → **Payouts**: move the withdrawal along and mark it paid with a reference. The seller can open the receipt. No money is sent by the site. **Money came back** returns the amount to the seller.
8. Seller → **Reports**: change the dates and product. Point at a bar for its value; "Show as a table" lists the same numbers. Download a CSV and open it in Excel.
9. Seller → **Marketing**: start a flash sale (up to 3 days): the price drops at once, with a countdown on the product page. End it: the price goes back. Make a coupon and use it at checkout: it only lowers that seller's products, and the seller pays for it. A home-page banner appears only after Admin → **Seller marketing** approves it.
10. Seller → **Rank and rewards** shows progress. When a target is reached, Admin → **Seller ranks** approves the reward; money goes to the seller's wallet and the certificate opens.
11. Admin → **Messages to sellers**: send one to a single seller; only they get it. Seller → Support: send a request with a priority and picture; Admin → Support assigns, answers and solves it.
12. Seller → **Settings → Start vacation**: customers see the notice and can't order. End it: ordering works again. Admin → Settings can switch off coupons, campaigns, vacation or withdrawals for every seller.

## 15. Admin — everything else

1. **Dashboard:** the queues show open orders, returns, support requests, withdrawals, pending rewards and coin cash-outs.
2. **Products:** add a product with name, category, price and stock, and find it on the shop. Edit the price. Set it to Draft: the shop no longer shows it.
3. **People:** search for a user, open their details, suspend them (they're signed out at once), then reinstate them. The last admin can't be suspended or demoted.
4. **Coupons:** create a coupon (percent or fixed, minimum order, maximum discount, dates, total uses, uses per customer). Turn it off: checkout rejects it. A cancelled order gives the coupon use back.
5. **Photos & media / Catalog photos:** upload a hero or category image under 1.5 MB. Refresh the homepage or category: the new image shows.
6. **Settings:** change the announcement text and confirm the top bar updates. Also check that the return window, minimum withdrawal and **Commission by category** can each be saved.
7. **Reports:** choose a date range. Sales, commission, coupons, refunds, wallet, coin figures and the daily chart show. Export the orders as CSV and open it.
8. Every confirmation and note box in the admin is a Solangi pop-up, not the browser's grey box. Pressing Cancel does nothing.

### Board & team

1. Admin → Board & team → Add person: name, position, section (Board of Directors or Corporate & Management), a square photo. Save.
2. The homepage shows "Board of Directors & Management" with the person in a round photo, within a minute.
3. Untick "Show on the homepage": they disappear. Delete them: the photo is removed too.

## 16. Customer account settings

1. Account → Profile: change the name and refresh: it sticks. Add a photo, occupation, gender, date of birth and CNIC (13 digits). The photo also shows in the side menu. Copy the Account ID (SC-…) and find the customer with it under Admin → People; the admin sees the CNIC partly hidden. Mobile and email are shown but changed only under Settings & security.
2. Account → Notifications: alerts are listed, and the bell's unread count goes down once you've read them.
3. Account → Settings & security → **Sign-in details**:
   - Change password: needs the current password. Other devices are signed out; this one stays signed in.
   - Change mobile: needs the password. From then on, sign in with the new number; the old one no longer works.
   - Change email: needs the password, then a code sent to the **new** email. The old email gets a notice of the change.
4. **Two-step sign-in:** turn it on (needs the password). Sign out and sign in: after the password, a code is emailed and must be entered. Turn it off again.
5. **Active devices:** sign in as Customer A in a second browser. The first browser lists both, with "This device" on one. Sign out the other one: that browser is signed out at once. "Sign out all other devices" does the same for all of them.
6. **Sign-in history** lists recent sign-ins with the device, and how (password, sign-up, password + code).
7. Delete account (use a spare account with no wallet money and no order on the way). It's deleted, and the same phone number can register again.

### Addresses, membership and offers

1. Account → Addresses: add a Home address and a Billing address, with district, province and a 5-digit postal code. At checkout, the billing address is already chosen under "Billing address"; it shows on the order for the customer and the admin.
2. Account → **Membership** shows the member card, current rank, next target, rank rewards and rewards history. **Open certificate** appears once the admin approves the rank's reward.
3. Admin → **Messages and offers**: send an offer to "All customers". **This goes to every real customer at once and can't be taken back**, so on the live site send only a real offer. It appears under Account → Notifications → Offers; only customers who turned on offer emails also get an email.
4. Account → Notifications: the tabs Orders, Payments, SBI Coins, Rank and Offers each show only their own alerts.

## 17. Holding pages

These pages only explain the program. There should be no signup, payout, rank or investment form on them.

- https://solangiecommerce.com/en/affiliate
- https://solangiecommerce.com/en/mlm
- https://solangiecommerce.com/en/investor

SBI Coins and ranks are built, but they live under My SBI Coins (step 13), not on these pages. Referral links are hidden from customers until the MLM program is built.

## Known issues

- None known.

## Waiting on the client — not bugs

- **Coin value:** the site uses 1 coin = Rs 0.50 (from the rank table). The My SBI Coins spec said Rs 0.10. The admin can change it under Rules.
- **Commission for Agriculture, Industrial, Construction and Services** isn't set, so the site default (10%) applies. The site has 18 categories and the client's list has 20.
- **Help page text** (returns, shipping, privacy, terms) needs the client's review. No delivery fee or delivery time is promised.

## Not built — do not file these as bugs

- JazzCash, Easypaisa, card and bank payment at checkout (checkout is cash on delivery, wallet or coins)
- Automatic payouts: withdrawals, coin cash-outs and seller payouts are sent by hand and only recorded on the site
- Codes by SMS (sign-up, two-step and email-change codes go by email only)
- Affiliate commissions and investor accounts
- Emails in Urdu (in-app alerts follow the site language; emails are English)
- Product variations (size, colour), delivery charges at checkout, price quotes and a booking calendar for services
- Uploading video files (sellers add a link), Excel files (CSV only) and photos in bulk import
- SMS, WhatsApp and phone push alerts for sellers, and live chat
- Buy-one-get-one, bundles, free-delivery offers and paid placements
- Automatic courier booking and tracking (the seller types the tracking number), return pickup tracking and video evidence
- Extra staff logins with their own permissions
- Stock movement history, date-range listing reports, and business-buyer records and inquiries
