# Wally — design spec

> Knows where your money goes.

Replaces the old Google Sheets “Expenses Tracker”. Built to be shared with
friends: everyone signs in with Google and sees only their own money.

## Brand

- **Name:** Wally · **Tagline:** “Knows where your money goes”
- **Icon:** a wallet with a gold coin dropping in (`app/icon.svg`)
- **Style:** modern, colourful, friendly; full dark-mode support
- **Colours** (defined in `app/globals.css`, each with a `-soft` tint):

| Token  | Light     | Used for                      |
| ------ | --------- | ----------------------------- |
| violet | `#6d4aff` | brand, primary actions        |
| coral  | `#ff6b5e` | expenses                      |
| mint   | `#16b886` | income, savings               |
| sun    | `#f5a524` | budgets, warnings             |
| sky    | `#2f9bf0` | recurring bills, installments |

## Navigation

Bottom bar: **Home · Activity · ( + ) · Insights · Plans**. The big **+** opens
Add. Settings opens from the profile picture in every page header.

## Screens

### Home ✅
Layout “Home · 4” on the design canvas:
- **Ring card**: % of budget used as a ring, **left to spend** (or over by),
  per-day allowance and days left. Budget falls back to the sum of category
  budgets, then to this month’s income. No budget → a “Set a monthly budget” card.
- **Spent card**: spent this month of the budget, one bar split into
  Expenses / Bills / Installments with an amount under each.
- **Quick add**: the 6 most recent categories as a two-column list (full names).
- **Coming up**: bills due in the next 14 days.
- **Recent**: the 5 most recently added expenses and income (any date), each with its day; tap to edit.

### Add ✅
Layout A (see `docs/mockups/add-layouts.html`), full screen, no scrolling:
- Expense / Income toggle.
- **Category first**: the 6 most recent as a two-column list with full names
  (“Recent · 3” on the design canvas) + **All ›** (full-screen, searchable
  list). A category picked from All takes the last spot.
- Amount with Wally's own number pad (no phone keyboard), max 2 decimals.
- Date pill (opens the date picker; past or future dates) + “Yesterday?”
  shortcut; note pill opens a note field only when tapped.

### Receipt split (new)
The third tab on Add, in blue (sky):
- **Receipt types** (starter list: Grocery, Cafe & Restaurant,
  Shopping, Pharmacy) are editable in Settings → Receipts like
  categories. Each type has a name and the expense category your share is
  filed under. The type belongs to the vendor, so the receipt screen has no
  type row.
- **Shop / vendor** field that offers the vendors you've saved or used.
  Picking a vendor loads its own receipt type, and the category that type
  files your share under into "Save my share as". You can still change it.
  "+ Add a new vendor" asks for the name and its receipt type. When screenshots
  name a vendor that isn't saved yet, that box opens with the name filled in.
- **Screenshots**: upload one or more (up to 6). Wally reads the items,
  delivery, service, tax, tip, fees, discount and total with an AI model
  (`lib/read-receipt.ts`): Google Gemini directly when `GEMINI_API_KEY` is
  set, otherwise the Vercel AI Gateway. If the main Gemini model is slow (30
  seconds), busy, over its limit or fails, a lighter one takes over. If reading
  still fails, the reason and what to do next show under **Read items**: took
  too long, AI busy, limit reached, key refused, no items found, no internet,
  signed out. A discount printed under an item (خصم) comes off that item, so
  only the people on it benefit. The item shows the price after the discount,
  with "Before … · Discount …" in small text under it (on this screen only, not
  saved with the receipt), and the "Found … items" message says how much
  came off; a discount on the whole receipt stays a Discount charge. Screenshots
  are not stored. Items can also be typed by hand.
- **People**: you ("Me") plus anyone you add (e.g. Rana), kept in
  Settings → Receipts → People. Each item is ticked for one or more people
  (split equally among them); it starts on you.
- **Charges** (delivery, service, tax, tip, other fees, discount) cover
  everyone on the receipt by default. Service defaults to 12% of the items and
  tax to 14% of items + service, unless the receipt prints its own amounts.
  Service, tax and discounts follow what each person ordered; delivery, tips
  and fees are split equally.
- Saving keeps the receipt (Settings → Receipts, or `/receipts`) and adds
  **your share** as one expense. Each receipt has a "Share the split" button
  that opens a menu with three choices:
  - **Picture**: an image drawn on the device (`lib/split-picture.ts`), with
    everyone's total or, with "With items", what each person had too. Save or
    share it. It always uses the light colours.
  - **A message for each person**: one Send button per friend, with only their
    own total and items. A tick shows who it was shared with, until the screen
    is left. There is nothing to send for your own share.
  - **Full message**: everyone in one text, with a line between people. Copy or
    share it.
  - Totals in messages are written as `*Rana: EGP 385.00*`, which WhatsApp shows
    in bold; apps without that show the stars.
  - Where the browser can't open a share sheet, Share copies instead.

### Activity ✅
- One list for expenses and income, grouped by day with day totals.
- Month switcher with Spent / Earned totals, search, and All / Expenses /
  Income filters. Tap an entry to edit it; delete with confirmation.

### Insights ✅
Tabs: **Overview · Spending · Months** (“Insights revamp” row on the design canvas).
- **Overview**: income / spending / saved vs. last month; **trend chart** with a
  “6 months | This year” switch (6 months default; This year = January to now,
  with the year's income / spent / saved) — tap a month for a pop-up with its
  income (by category), spending (expenses / bills / installments), saved and a
  link to its Spending page; where it went; savings for the last 6 months; the year ahead;
  daily pace; **goals**; tips.
- **Spending**: any month, past or future; first row **Total income** and
  **Total savings**, then a totals card with **Spending | Income** tabs
  (spending split / income by category); donut by category (Installments green,
  Bills orange, as in the totals card); categories vs. last month — tap one for
  a pop-up of everything spent in it; budgets; spending calendar; biggest expenses.
- **Months** (table, “Months B”): a year (‹ year ›) as a table — Income,
  Spending, Saved per month; tick months (or Select all) to see their combined
  totals and monthly average. Upcoming months are greyed out.

### Plans ✅
- **Bills**: this month in full (to pay first, then paid, with undo); a month
  list including this month (total + count, tap to open that month's bills)
  with past months — oldest first — behind a "Show past months" toggle.
  **Pay** appears only once a bill's date has come; paid rows carry a green
  **Paid** pill. Add, edit, pause, delete.
- **Installments**: “Left to pay” across active plans, each plan with progress
  and Pay (only once due); a month list like Bills noting “🎉 X ends”.

### Settings
- Currency and monthly budget ✅
- Import from the old Google Sheet ✅ — upload the sheet as .xlsx.
  - Daily Log → expenses, Income Log → income
  - Recurring → **bills** and Installments → **installments**, each with its
    paid months from the log tabs (history only, not expenses)
  - Categories: same name as a Wally category (ignoring case) → merged
    automatically; otherwise the user picks a Wally category (pre-selected
    suggestion, e.g. Cafe → Cafe & Restaurants, Supermarket → Groceries) or
    "Add as new". Existing Wally categories are never modified.
  - Re-importing never duplicates rows.
- Categories & budgets ✅ — add, edit (emoji, colour, budget), hide, delete
- Receipts — three tabs for Receipt split: Types (name + category for your share), People (each with their own colour) and Vendors (supermarkets, cafes and shops to reuse); list of saved receipts
- Danger zone ✅ — delete all data, delete account (type DELETE to confirm)

### Totals
**Total spending = expenses + bill payments + installment payments** for the
period. They stay separate in the data; Home's “Left to spend” and Activity's
“Spent” add them up (with a breakdown), and Insights will do the same.

### Appearance
Settings → Appearance: System (default), Light or Dark. Saved per device in a
`theme` cookie and applied server-side (`<html data-theme>`), so there's no
flash; the status-bar colour follows it.

### Feedback while working
A thin progress bar runs across the top from any in-app link tap until the next
screen shows; every action button (Pay, Undo, Delete, Pause, Hide, Save, Sign
out, Add) disables and shows a spinner while it runs, so nothing can be sent
twice. Pay buttons name the exact month and the server refuses months not due.

### Speed
Session checks use `getClaims()` (local JWT verification) instead of a Supabase
Auth round trip, and every tab shows an instant loading skeleton. Server code
runs in Vercel's London region (`vercel.json` → `lhr1`), next to the Supabase
database (eu-west-2, London).

### Money format
Amounts always show the currency code: `EGP 1,250`.

### Charts
Plain SVG, no chart library. Spend `#e8604f` / income `#14a37a` and the six
category colours (`--cat-1…6`, “Other” grey) were checked with the dataviz
palette validator for colour-blind separation and contrast in light and dark.
Every chart has a legend or direct labels and tap/hover values.

## Mockups
Design canvas: https://claude.ai/artifact/FzwM4v3dnqk6h4UJMUfjPk (private to the owner).

## Data

`supabase/schema.sql` — profiles, categories, expenses, income, recurring,
recurring_payments, installments, installment_payments, goals. Every table has
Row Level Security (`user_id = auth.uid()`), and child rows reference parents
through `(id, user_id)` so they can’t point at another user’s data. A sign-up
trigger creates the profile and the starter categories
(`public.starter_categories()`):

- **Expenses:** 🛒 Groceries · 🍽️ Cafe & Restaurants · 🚗 Transport · ⛽ Petrol ·
  🔧 Car Maintenance · 🚕 Ride Hailing · 💡 Bills · 📶 Internet · ⚡ Utilities ·
  🏠 Home · 🔑 Rent · 🛍️ Shopping · 💊 Health · 🏋️ Gym · 💅 Personal care · 🎬 Fun ·
  📺 Subscriptions · 📚 Education · 🎁 Gifts · 🏥 Charity · ✈️ Travel · 🐾 Pets ·
  🚬 Smoking · 🤝 Lent Money · 💸 Debt Repayment
- **Income:** 💼 Salary · 💻 Freelance · 🎉 Bonus · ⏰ Overtime · 📊 Commission ·
  🏦 Bank Interest · 📋 Certificate Interest · 📈 Dividends · 🏠 Rental Income ·
  🎁 Gift · 🔄 Refund · 💰 Money Returned · 📥 Borrowed Money

`supabase/migrations/004_receipts.sql` — people, receipt_types, receipt_vendors,
receipts and receipt_items for Receipt split (same RLS pattern).

## Roadmap

1. ✅ Scaffold, schema, Google sign-in, Home / Add / Activity
2. ✅ Plans: bills and installments
3. ✅ Insights: Overview (incl. savings + goals), Spending, Months
4. ✅ Settings: categories and budgets, delete data / account
5. ✅ Import from the Google Sheet
6. ✅ Installable: manifest and home-screen icons (offline shell — later)
