# شركة النور للتوصيل — design system and screen pack

Fifteen screens, rebuilt visually. Arabic, right to left, static HTML and CSS, no server, no build step, no CDN. This document is the part that makes the pack usable: the language, the tokens, what each component came from, what changed per screen, what adopting it actually costs, and the bidi traps that bite in this product specifically.

---

## 1. The design language

**Sand & Ink.** A warm sand canvas (#F0EBE1) carrying warm-white cards with a single hairline border, near-black warm ink for text, ink-navy for structure and primary action, and saffron as the only brand colour. Colour is not decoration here: outside the navy and the saffron, every colour on the screen means a shipment state, so an operator can read the board by colour alone. Type is IBM Plex Sans Arabic at small sizes with tabular numerals, because this is a console people look at for a whole shift and the numbers have to line up in columns. Density is deliberately high: 12.5px table text, 32px rows, 46px card headers. Nothing floats, nothing glows, no gradients except the one area fill under the volume chart.

### The direction I chose, and what I rejected

I looked at three live directions on 21st.dev before designing:

1. **Liquid-glass analytics dashboards** (`automateflows/liquid-glass-dashboard-v2`, `liquid-glass-insights-dashboard`) — translucent panels, blur, soft depth.
2. **Green bento** (`codeandchill/fernly-project-dashboard`) — one saturated hue across a bento grid of rounded cards, one filled card per row.
3. **Dense flat console** (`isaiahbjork/app-dashboard-shell`, and the `Graphite Mono` / `Modern Minimal` theme shelf) — flat cards, hairline borders, warm neutral ground, one accent, dense tables.

I took the third. This is a dispatch room, not a marketing page: operators scan a board for ten hours, often on a cheap monitor under fluorescent light. Blur and translucency cost contrast exactly where the status colour needs to carry meaning. A single saturated hue (the green) competes with the status palette, and status is the information.

I kept two things from the bento direction: the structural grammar of **one filled card per row of white ones** (that filled card is the number the screen exists to answer, always first, so it sits where the RTL eye starts), and the larger 14–20px radii that keep a dense screen from feeling like a spreadsheet.

I did **not** copy a theme. The theme shelf (`21st.dev/community/themes`) is behind the paid tier: I could see names and preview tiles (Vercel, Modern Minimal, Zen Linen, Claude Amber, Graphite Mono) and nothing usable beyond that, so the palette below is my own, tuned for an Iraqi courier brand rather than lifted.

---

## 2. Tokens

All values live in `designs/assets/app.css` as custom properties on `:root`. Nothing is hardcoded in a screen.

### Colour

| Token | Hex | Use |
|---|---|---|
| `--ink-900` | `#14110F` | primary text, headings |
| `--ink-700` | `#3B342C` | body in cards |
| `--ink-500` | `#6E6455` | secondary text, table headers |
| `--ink-400` | `#8B8071` | labels, meta |
| `--canvas` | `#F0EBE1` | page ground |
| `--surface` | `#FFFDFA` | cards, inputs |
| `--surface-2` | `#F7F2E9` | sidebar, table header, inset panels |
| `--surface-3` | `#EBE5D8` | tracks, segmented control, tags |
| `--line` | `#E5DFD3` | card and row hairlines |
| `--line-2` | `#D6CDBC` | control borders, timeline rail |
| `--brand` | `#B9741F` | saffron — logo mark, chart series, route line |
| `--brand-soft` | `#F7E9D2` | brand tint |
| `--primary` | `#16324B` | ink navy — sidebar active, primary buttons, hero KPI |
| `--primary-soft` | `#E4ECF3` | focus ring, current step |
| `--ok` | `#2C6A48` | delivered, matched, active |
| `--info` | `#1D5DA6` | in transit, informational |
| `--warn` | `#A96212` | with courier, pending, retry |
| `--danger` | `#A32E2E` | failed, returned, sensitive |
| `--neutral` | `#7A6A52` | new, disabled |

Each status colour has a `-soft` tint used as the pill background. Status colour appears nowhere else — not on icons, not on charts, not on borders — so it stays meaningful.

### Type

IBM Plex Sans Arabic, weights 400 / 500 / 600 / 700, plus IBM Plex Mono 400 / 500 / 600 for codes, keys, phones and payloads.

| Role | Size / line-height | Weight |
|---|---|---|
| display (login statement) | 30 / 1.4 | 600 |
| h1 page title | 26 / 1.25 | 600 |
| h2 card-adjacent | 19 / 1.35 | 600 |
| h3 card title | 13.5–15 / 1.35 | 600 |
| body | 14 / 1.65 | 400 |
| table | 12.5 / 1.45 | 400–600 |
| caption / meta | 11.5–12 / 1.4 | 400–500 |
| micro (table headers, tags) | 10.5–11 / 1.6 | 600 |

Numerals are tabular (`font-variant-numeric: tabular-nums`) everywhere a figure sits in a column or under another figure.

**The Arabic font decision.** IBM Plex Sans Arabic, embedded as local woff2 (OFL 1.1, licence file in `designs/assets/fonts/`). It comes from IBM's Plex superfamily via the `@fontsource/ibm-plex-sans-arabic` package on npm, and its Latin subset is the same design, not a fallback — which matters more than it sounds: a different Latin family at the same px renders optically larger than Arabic and the baseline starts to bounce on every line that carries a `BGD-` code. One superfamily, two subsets, one optical size. IBM Plex Mono covers codes, phone numbers, API key prefixes and JSON. Total font payload 280 KB, no network call, no Google Fonts. The stack degrades to `'Segoe UI', Tahoma` if a woff2 ever fails to load.

I chose a text-first family over a display face on purpose. A display face reads friendly at poster size and muddy at 13px inside a table, and most Arabic display faces ship with no Latin companion at all.

### Spacing, radii, elevation

Spacing scale: `4 · 8 · 12 · 16 · 20 · 24 · 32 · 40` (`--s1`…`--s8`). Card padding 14px, page padding 20/22px, grid gap 12px. The 12px gap is the unit that makes the whole thing feel like one board rather than a pile of panels.

Radii: `6` (tag, small button) · `8` (button, input, nav item) · `10` (ticket, inset panel) · `14` (card, column, map) · `20` (rare, large container) · `999` (pill, avatar).

Shadows: only two, both warm and low.
`--sh-1: 0 1px 2px rgba(20,17,15,.05)` for cards and tickets.
`--sh-2: 0 1px 2px rgba(20,17,15,.05), 0 10px 24px -18px rgba(20,17,15,.45)` for raised controls. No shadow on the sidebar or the top bar: they are separated by a hairline, which stays crisp at any zoom.

---

## 3. Component inventory, and what came from where

Each of these is a real component I opened on 21st.dev. I rendered five of them live in the browser (Dashboard Shell, Fernly, Delivery progress, Audit Log, and Notifications Filter, which came up blank) and worked the rest from the catalogue page.

| # | Component | 21st.dev URL | What I took |
|---|---|---|---|
| 1 | Dashboard Shell — Isaiah, MIT | `https://21st.dev/@isaiahbjork/components/app-dashboard-shell` | The app frame itself: 250px sidebar, 58px search header, a row of KPI cards with inline sparklines, one volume chart, then a dense orders table with status pills. The proportions of my dashboard are his. |
| 2 | Fernly — Code And Chill, MIT | `https://21st.dev/@codeandchill/components/fernly-project-dashboard` | The grammar of one filled card inside a row of white ones, the grouped sidebar labels, and 14–20px radii. Recoloured from green to ink navy. |
| 3 | Business Metrics Bar (statistics-02) — ShadcnSpace, MIT | `https://21st.dev/@shadcnspace/components/statistics-02` | The change badge: arrow plus value in a tinted chip, sitting under the metric. Used on every KPI that has a comparison. |
| 4 | Table With Dialog — Ruixen | `https://21st.dev/@ruixen.ui/components/table-with-dialog` | Sticky header, a checkbox column that survives a long manifest, status badges, and the per-row `⋮` action menu. Money, API keys, webhooks and the manifest all use this anatomy. |
| 5 | Audit Log — corr | `https://21st.dev/@corr/components/audit-log` | The rail: icon node per event, actor / scope / outcome chips inline, relative time pushed to the far end. My audit screen is that structure with Arabic content. |
| 6 | Delivery progress — Waqar H. Syed, MIT | `https://21st.dev/@ibrandify/components/delivery-progress` | The customer tracking skeleton: order code eyebrow, one status headline, an ETA panel, a linear progress bar, an expandable vertical timeline, a footer with carrier and reference. |
| 7 | Sign In Form — Ruixen | `https://21st.dev/@ruixen.ui/components/sign-in-form` | The single narrow form column with trailing field icons and no social row. Extended with an OTP field row, which the original does not have. |
| 8 | Notifications Filter — Ruixen | `https://21st.dev/@ruixen.ui/components/notifications-filter` | Category tabs above a message stream. This one rendered blank in the browser, so I took the pattern from its catalogue description rather than its pixels. |
| 9 | Halden Sales CRM — Code And Chill, MIT | `https://21st.dev/@codeandchill/components/halden-sales-crm` | Pipeline column anatomy: header with name, count and total, then cards. My dispatch board columns are this, with shipment tickets. |
| 10 | Dismissible Alert Stack (`notifications-5`) — 7Ovr | `https://21st.dev/@7ovr/components/notifications-5` | The stacked alert treatment with an icon, a bold lead and a line of detail — the "needs attention" column on the dashboard. |
| 11 | TraceRocket Reports Dashboard — Wrapcoders | `https://21st.dev/@wrapcoders/components/tracerocket-reports-dashboard` | Reports layout: KPI row on top, one wide chart, one breakdown column on the side. |
| 12 | Theme shelf | `https://21st.dev/community/themes` | Reference only. Paid tier; I saw the names and tiles and designed my own palette. |

Not carried over: the drag-and-drop mechanics in Fernly and Halden are React + `motion`; my mockups show the resulting states, not the animation.

---

## 4. Screens

One line each on what changed and why. A note on the comparison: the handover folder I was given did not contain the current screenshots or the screen README, so the "before" side of these lines is the screen's job in the running app, not a pixel diff. Five current screens (admin, dispatch, courier, money, tracking) arrived later and are reflected where they apply.

| Screen | File | Viewport | What changed, and why |
|---|---|---|---|
| لوحة التشغيل | `dashboard.html` | 1440 | Horizontal link strip becomes a persistent sidebar, so the operator keeps their place. Today's count is the hero card; volume-by-hour replaces a bare list, because "is the day going well" is the actual question. |
| لوحة التوزيع | `dispatch.html` | 1440 | A table of unassigned rows becomes a four-column board keyed to the real state machine, with courier load and cash custody on the same screen — the two things that decide who gets the next shipment. |
| شاشة المندوب | `courier.html` | 390 | The current courier view is a desktop page listing tasks. This is a phone: one shipment at a time, the COD amount as large as the name, deliver/fail as full-width thumb targets, custody below. |
| الخريطة المباشرة | `live-map.html` | 1440 | New surface. A schematic vector map with districts, the Tigris, courier pins and a route, plus a live list — no map tiles, so it opens offline and never shows a grey grid. |
| الفلوس والقيود | `money.html` | 1440 | Ledger rows become a real double-entry view: journal lines with account codes, a balance check badge, and account balances with running totals. Same accounts the app already posts to (1010, 1020, 2050, 4010…). |
| التقارير | `reports.html` | 1440 | Four numbers, one daily-volume chart with the closed days visible as gaps, branch performance, top merchants, area split. Ranges are explicit chips rather than a form. |
| واجهة التاجر | `merchant.html` | 1440 | Given its own surface and top bar instead of sharing the operator chrome. Merchant sees their balance first, their shipments second, and a pickup request form that is one button away. |
| لوحة الفرع | `branch.html` | 1440 | Branch work split into the three things a branch actually does: move shipments on the table, hand custody to couriers, match the cash drawer. The drawer match is a card with a variance verdict, not a table row. |
| النقل بين الفروع | `linehaul.html` | 1440 | Manifest gets a header strip (truck, driver, load, weight, seal), a checkable shipment list, trip totals, the trip timeline, and a signature block for handover. |
| صندوق الرسائل | `notifications.html` | 1440 | Outbox becomes debuggable: channel, template, attempts, last error per row, and a detail panel with the exact text sent and the attempt log. |
| Webhooks | `webhooks.html` | 1440 | Endpoints as cards with success rate and last delivery, then the attempt table with response codes and retry state, then the request body. |
| API Keys | `api-keys.html` | 1440 | Keys are shown as prefix plus last three, never whole. Scopes are visible per key, and revocation is in a separate danger card so it cannot be hit by accident. |
| سجل العمليات | `audit.html` | 1440 | A rail rather than a table: actor, scope, outcome and time on each event, with the selected event's metadata and a before/after diff. |
| تسجيل الدخول | `login.html` | 1440 | Split screen, work account plus OTP, with the security consequences written on the page instead of discovered later. |
| متابعة الشحنة | `tracking.html` | 390 | The customer page, formal Arabic, no account. Delivered state as the headline, a four-cell fact grid, the full journey, and one number to call. Deliberately no courier name and no street address: the page says where the parcel is, not who is carrying it or which door, which is what makes a code-only lookup safe to share. |

`index.html` is a contact sheet listing all fifteen with their viewport widths.

### Two rules held across every screen

**No diacritics at all.** Not just none over a س. The damma that turns سُلّمت into three specks is the reported bug, but the whole class is the problem: at 11px a shadda collides with the letter above and a kasra disappears into the baseline. All UI copy is undiacritised, which is also just how Arabic UI is normally written. It is enforced by a check that counts combining marks across all sixteen HTML files: **0**. Two words had to be rewritten rather than stripped, because removing the mark changed the meaning: استُلم became تم الاستلام, and المسلّم became من سلّم.

**One register per screen.** Exactly one screen speaks فصحى: the customer tracking page. Every operator screen, and the merchant surface, uses one plain working register — direct verbs, no classical constructions, no formality padding. The two never meet on a screen.

---

## 5. What adopting this would cost — honestly

The running app is server-rendered HTML and CSS with no build step, on Node: `node:sqlite` for storage, an in-process `Map` for the event hub, a local directory for delivery photos, a server timer for message retries, an in-process rate limiter. The stated target is SvelteKit on Cloudflare Workers and Pages. That changes the answer to "how do we adopt this" in a useful way, so here it is both ways.

### Path A — port the CSS by hand, stay on strings

The stylesheet is one file, about 520 lines, and it is deliberately plain: custom properties, flex, grid, no preprocessor, no utility classes, no `@container`, nothing newer than `:focus-visible`. It drops into the existing template pipeline as-is.

What does not port by copy-paste is the **markup**, and this is the honest cost. The redesign replaces the horizontal link strip with a sidebar shell, so every screen's outer markup changes: a `<aside>`, a `<header>`, a `.page` wrapper, then the card grid. The inside of each card is new structure too — a KPI card is not a table row. Expect every template to be rewritten around the new shell even though the CSS is free.

What you also do not get on this path is behaviour. The dispatch board's drag between columns, the filter tabs, the row action menus, the message detail panel, the OTP boxes — none of that exists in the current build and none of it is in the CSS. It is JavaScript either way. On this path you write it by hand.

**Verdict on A:** the look is cheap to adopt, the layout is a real rewrite, and the interactions stay hand-written. It is a legitimate interim step if the goal is "it looks right this week".

### Path B — SvelteKit with shadcn-svelte and bits-ui (the target)

The tokens transfer with no change: they are CSS custom properties, and shadcn-svelte reads the same `--background` / `--foreground` / `--primary` / `--radius` variable contract. My `:root` block becomes the theme file almost verbatim, with the sand, ink, saffron and status ramp added on top.

The 21st.dev components are React and are **references, not dependencies**. Each maps to a Svelte target that already exists:

| 21st.dev reference | Svelte target |
|---|---|
| Dashboard Shell, Fernly layout | shadcn-svelte `Sidebar` block + your own grid; layout is plain Svelte markup |
| Table With Dialog | shadcn-svelte `Table` + `DropdownMenu` + `Dialog` (all bits-ui under the hood) |
| Sign In Form | shadcn-svelte `Form` (formsnap) + `Input` + `Button` |
| Notifications Filter | bits-ui `Tabs` |
| Audit Log | plain markup + `lucide-svelte` |
| Delivery progress | plain markup; the timeline is a list |
| Halden / Fernly kanban | bits-ui has no drag-and-drop primitive; use `svelte-dnd-action` or native HTML5 drag events |
| TraceRocket / sparklines / charts | `layerchart`, or the hand-rolled SVG I used here (my charts are plain `<svg>` with no library) |
| Icons anywhere | `lucide-svelte` |

Cost of B: a build step, a component library, and the app moves from template strings to components — a real migration, not a reskin. Benefit: the interactive half of this design (drag, tabs, dialogs, drawers, focus management) arrives from bits-ui instead of being written by hand, and it arrives accessible. That is the honest trade: B costs more up front and stops costing you every time a screen needs a control.

**My recommendation:** take B, but sequence it as PLAN.md describes — tokens and shell first, so the product looks like this while the components migrate underneath. Do not attempt a big-bang rewrite; the ledger and the state machine are not visual and must not be touched in the same change as the chrome.

---

## 6. RTL specifics that actually bite

These are the ones I hit while building these screens, not a general checklist.

**1. Latin tokens inside an Arabic line.** A shipment code, phone number, key prefix or ISO timestamp is an LTR run sitting inside an RTL paragraph. Unisolated, it drags the neutrals around it — spaces, hyphens, colons, brackets — and the line reflows. Every one of them is wrapped in `<bdi>` or given `unicode-bidi: isolate` (the `.code`, `.amount bdi`, `.ltr` classes). In this pack that is `BGD-000214`, `0770 111 1100`, `bgd_live_8f2c`, `SL-90218`, `2YH3U-ZVAY`, `LH-0412`, `X-Nour-Signature`, and every ISO timestamp.

**2. A Latin string with digits and colons reorders.** `evt_01JQ8Y4T` and `2026-12-15T14:28:03+03:00` both contain separators that Unicode classifies as neutral or common-separator. Between two Arabic words, the browser is free to break the run at the colon and place the halves on either side of it, so the identifier renders with its parts swapped. Isolation is the only fix; there is no font or CSS direction trick that survives it otherwise.

**3. An arrow between a Latin code and Arabic reverses the meaning.** I had `BGD-000214 ← تم التسليم` in the audit log. The arrow is neutral, so in an RTL paragraph it renders pointing the other way from what the sentence says, and the event reads as "delivered was changed to the shipment". Replaced with a middle dot: `BGD-000214 · تم التسليم`.

**4. Two Latin runs with Arabic between them.** The linehaul header had `BG-4471 / كيا K2700`. Three runs, two directions, one slash: the eye reads the plate and the model in the wrong order. Split into isolated spans with an Arabic separator.

**4b. A slash between two numbers.** `13 / 34` reads backwards in an RTL line, because the slash is neutral and the two number runs swap around it. Written in words instead: `13 من 34`. The same shape was in the live map (`18/40` tasks) and is gone from the set; there is no slash between two numbers anywhere in the interface now.

**5. Numbers.** Western digits (0–9), not Arabic-Indic (٠–٩). The product's codes and phone numbers are Latin, so a shipment code with Arabic-Indic digits in it would be a bidi hazard in every table cell, and operators type these digits on Latin keyboards. All figures are tabular so columns align.

**6. Amounts.** Source order is number then currency (`30,000` then `د.ع`), which in RTL renders with the number on the right and the currency to its left — the way an Arabic reader expects. The number is a `<bdi>` and the currency a separate span, so the two never merge into one run. Putting the currency first in the source flips the whole thing and it reads as "dinars 30,000".

**7. Dates.** Two registers on purpose. Operator screens use a numeric date in mono, isolated. The customer page spells the Iraqi month: كانون الثاني، شباط، آذار، نيسان، أيار، حزيران، تموز، آب، أيلول، تشرين الأول، تشرين الثاني، كانون الأول. A numeric `15/12/2026` inside an Arabic sentence is a run of digits and slashes that can split; `الثلاثاء 15 كانون الأول` cannot.

**8. Times.** `14:35` is safe on its own, because the colon is a common separator and the digits bind into one number. A range is not: `14:35 - 15:10` has a hyphen between two number runs, and the pair can swap. Each time is isolated separately with an en dash between them, or written as two labelled values.

**9. Trailing punctuation.** A full stop after a Latin token lands on the wrong side of it. Keep the period outside the isolated run; it then attaches to the Arabic sentence rather than to the code.

**10. The sidebar is first in the DOM.** In an RTL flex row the first child sits on the right, so the `<aside>` comes first and needs no `order` and no float. Same for `.split`: the wide primary column is the first child, so it lands on the right and the secondary column falls to the left, which is the correct reading order.

---

## 7. Files

```
platform-redesign/
  designs/
    index.html                 contact sheet, all fifteen
    dashboard.html  dispatch.html  courier.html  live-map.html
    money.html  reports.html  merchant.html  branch.html  linehaul.html
    notifications.html  webhooks.html  api-keys.html  audit.html
    login.html  tracking.html
    assets/app.css             the whole design system, one file
    assets/fonts/              IBM Plex Sans Arabic + Mono, woff2, OFL
  screens/                     one PNG per screen, 2x, 1440 or 390 wide
  DESIGN.md  PLAN.md
```

Open any file in `designs/` directly in a browser. No server, no build, no network. The only assets are the local woff2 files.
