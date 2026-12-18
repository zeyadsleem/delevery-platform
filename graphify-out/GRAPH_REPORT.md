# Graph Report - delevery-platform  (2026-12-18)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1050 nodes · 2368 edges · 71 communities (49 shown, 22 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 41 edges (avg confidence: 0.96)
- Token cost: 2,766 input · 794 output

## Community Hubs (Navigation)
- SvelteKit App Core
- Database Seeding and Utilities
- Authentication Middleware
- Management Dashboard Components
- Shipment Status Logic
- Database Schema and ORM
- Production Dependencies
- Login and Verification Flow
- Linehaul Logistics Logic
- Security and Audit Utilities
- Date and Currency Formatting
- Branch Management UI
- Notification Templates
- Dashboard HTML Templates
- Development Dependencies
- API Framework Utilities
- Dispatch Board UI
- Linehaul Management UI
- Courier Management UI
- Shipment Domain Logic
- Merchant Portal UI
- Journal and Accounting UI
- Package Configuration
- NPM Scripts
- Audit Log UI
- ESLint Configuration
- Merchant and Rate Components
- Settlement Management UI
- Webhook Management UI
- API Key Management UI
- Live Tracking Map
- Notification Management UI
- Analytics Reports UI
- Shipping Quote UI
- Financial Overview UI
- Public Tracking Hero
- Tariff Management UI
- Shipment Detail UI
- App Shell Components
- Search and Status UI
- Financial Data Loading
- Sidebar and Navigation
- Vite and Build Plugins
- Tailwind Utility Functions
- TypeScript Configuration
- UI Module Index
- Drizzle ORM Config
- Workspace Configuration
- Root Layout
- CSV Export Endpoints
- Cloudflare Configuration
- Design System Tokens
- PWA Assets
- Prettier Configuration
- Notification Statistics
- PWA Service Worker
- Audit Log Labels
- RTL Layout Rules
- API Key Labels
- Branch Dashboard Labels
- Linehaul Trip UI
- Live Map UI
- Login Screen UI
- Merchant Portal UI
- Message Center UI
- Analytics Reports UI
- Public Tracking UI
- Mono Font License
- Arabic Font License
- Robots Configuration

## God Nodes (most connected - your core abstractions)
1. `appDb()` - 50 edges
2. `ServiceError` - 49 edges
3. `recordAudit()` - 34 edges
4. `statusLabel()` - 27 edges
5. `randomId()` - 27 edges
6. `drizzle-orm` - 27 edges
7. `formatNumber()` - 26 edges
8. `createApiApp()` - 25 edges
9. `@sveltejs/kit` - 25 edges
10. `formatDateTime()` - 23 edges

## Surprising Connections (you probably didn't know these)
- `App Shell` --references--> `Apple Touch Icon`  [INFERRED]
  src/app.html → static/icons/apple-touch-icon.png
- `لوحة التشغيل (Dashboard)` --references--> `Dashboard Shell (Isaiah)`  [INFERRED]
  designs/dashboard.html → DESIGN.md
- `Migration Strategy` --references--> `لوحة التشغيل (Dashboard)`  [INFERRED]
  PLAN.md → designs/dashboard.html
- `لوحة التوزيع (Dispatch)` --references--> `Fernly (Code And Chill)`  [INFERRED]
  designs/dispatch.html → DESIGN.md
- `متابعة الشحنة (Tracking)` --references--> `Delivery Progress (Waqar H. Syed)`  [INFERRED]
  designs/tracking.html → DESIGN.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Financial Ledger Flow** — designs_money, designs_branch, designs_reports [INFERRED 0.70]
- **Core Operational Screens** — designs_dashboard, designs_dispatch, designs_courier, designs_live_map [INFERRED 0.80]
- **System Administration Screens** — designs_notifications, designs_webhooks, designs_api_keys, designs_audit [INFERRED 0.80]
- **Financial Reconciliation System** — designs_money, designs_merchant, designs_reports [INFERRED 0.85]
- **Financial Reconciliation System** — screens_dashboard, screens_branch, screens_courier [INFERRED 0.85]
- **Shipment Delivery Lifecycle** — screens_dispatch, screens_courier, screens_tracking, screens_audit [INFERRED 0.90]
- **External Merchant Integration** — designs_webhooks, designs_api_keys_html, designs_notifications [INFERRED 0.90]
- **Operational Management Flow** — designs_linehaul, designs_live_map, designs_reports [INFERRED 0.90]

## Communities (71 total, 22 thin omitted)

### Community 0 - "SvelteKit App Core"
Cohesion: 0.05
Nodes (68): @sveltejs/kit, variables, journalEntries, calculateQuote(), Quote, QuoteInput, QuoteLine, RateCardInput (+60 more)

### Community 1 - "Database Seeding and Utilities"
Cohesion: 0.05
Nodes (53): DAY_MS, canTransition(), accounts, journalLines, settlementLines, settlements, insertRows(), int() (+45 more)

### Community 2 - "Authentication Middleware"
Cohesion: 0.05
Nodes (46): better-auth, App, Locals, handle, handleBetterAuth(), STAFF_ROLES, auth, authConfig (+38 more)

### Community 3 - "Management Dashboard Components"
Cohesion: 0.05
Nodes (39): ApiKeysPage, AreaRow, AuditPage, BranchBoard, BranchOption, BranchRow, BranchTableRow, CourierBoard (+31 more)

### Community 4 - "Shipment Status Logic"
Cohesion: 0.11
Nodes (33): allowedTransitions(), DISPATCH_COLUMNS, dispatchColumnFor(), DispatchColumnKey, isShipmentStatus(), nextStepLabel(), SHIPMENT_STATUSES, ShipmentStatus (+25 more)

### Community 5 - "Database Schema and ORM"
Cohesion: 0.11
Nodes (25): drizzle-orm, Db, apiKeys, auditEvents, branches, linehaulEvents, linehauls, linehaulShipments (+17 more)

### Community 6 - "Production Dependencies"
Cohesion: 0.07
Nodes (29): dependencies, @atlaskit/pragmatic-drag-and-drop@^4.0.1, better-auth@^1.7.30, bits-ui@^2.24.1, date-fns@^4.4.0, @date-fns/tz@^1.5.0, drizzle-orm@^0.45.4, formsnap@^2.1.0 (+21 more)

### Community 7 - "Login and Verification Flow"
Cohesion: 0.09
Nodes (26): asString(), code, codeInputs, { data }, devCode, digits, email, enhanceCredentials() (+18 more)

### Community 8 - "Linehaul Logistics Logic"
Cohesion: 0.12
Nodes (25): HOUR_MS, assertTransition(), TransitionError, addShipmentsToLinehaul(), arriveLinehaul(), assertAllLoaded(), attachAggregates(), availableForLinehaul() (+17 more)

### Community 9 - "Security and Audit Utilities"
Cohesion: 0.14
Nodes (23): generateApiKey(), generateOtp(), generateSecret(), generateTrackingToken(), randomId(), randomInt(), createApiKey(), recordAudit() (+15 more)

### Community 10 - "Date and Currency Formatting"
Cohesion: 0.20
Nodes (23): addBaghdadDays(), AR_MONTHS, AR_WEEKDAYS, BAGHDAD_OFFSET_MS, baghdadDateKey(), BaghdadParts, baghdadParts(), endOfBaghdadDay() (+15 more)

### Community 11 - "Branch Management UI"
Cohesion: 0.09
Nodes (17): formatNumber(), avatarClass, board, cashText(), courierStatusLabel, { data, form }, day, f (+9 more)

### Community 12 - "Notification Templates"
Cohesion: 0.12
Nodes (22): MINUTE_MS, notificationAttempts, notifications, notificationTemplates, CHANNEL_LABELS, NOTIFICATION_TEMPLATES, NotificationTemplateDef, renderTemplate() (+14 more)

### Community 13 - "Dashboard HTML Templates"
Cohesion: 0.09
Nodes (18): Dashboard Shell (Isaiah), Delivery Progress (Waqar H. Syed), Fernly (Code And Chill), شاشة المندوب (Courier), لوحة التشغيل (Dashboard), لوحة التوزيع (Dispatch), Contact Sheet, النقل بين الفروع (Linehaul) (+10 more)

### Community 14 - "Development Dependencies"
Cohesion: 0.09
Nodes (22): devDependencies, @axe-core/playwright@^4.14.1, magicast@^0.5.5, @playwright/test@^1.65.1, prettier@^3.10.1, prettier-plugin-tailwindcss@^0.8.1, shadcn-svelte@^1.8.2, @sveltejs/kit@^3.2.0 (+14 more)

### Community 15 - "API Framework Utilities"
Cohesion: 0.18
Nodes (20): ApiEnv, ApiVariables, createApiApp(), requireScope(), errorBody(), jsonBody(), NEXT_SCAN_STATUS, optionalNumber() (+12 more)

### Community 16 - "Dispatch Board UI"
Cohesion: 0.10
Nodes (13): avatarClass, busy, colTone, courierPill, courierStatusLabel, { data, form }, dragColumn, dragId (+5 more)

### Community 17 - "Linehaul Management UI"
Cohesion: 0.10
Nodes (16): { data, form }, destCity, detail, events, f, FormState, items, lastDoneActor (+8 more)

### Community 18 - "Courier Management UI"
Cohesion: 0.10
Nodes (15): areaByName, board, bounds, courier, { data, form }, f, failOpen, FormState (+7 more)

### Community 19 - "Shipment Domain Logic"
Cohesion: 0.17
Nodes (18): assignCourierToShipment(), courierDeliver(), courierFailDelivery(), courierFeeForBranch(), CreateShipmentInput, findShipment(), getShipmentByCode(), getShipmentById() (+10 more)

### Community 20 - "Merchant Portal UI"
Cohesion: 0.11
Nodes (15): board, counts, createOpen, { data, form }, f, filters, FormState, kpis (+7 more)

### Community 21 - "Journal and Accounting UI"
Cohesion: 0.11
Nodes (16): { data, form }, detail, f, FormState, isStaff, journal, journalCredit, journalDebit (+8 more)

### Community 22 - "Package Configuration"
Cohesion: 0.12
Nodes (16): auth@^1.7.25, prettier-plugin-svelte@^4.1.1, svelte-check@^4.7.8, vite@^8.3.8, @vite-pwa/assets-generator@^2.0.0, imports, #lib, name (+8 more)

### Community 23 - "NPM Scripts"
Cohesion: 0.12
Nodes (17): scripts, auth:schema, build, check, check:watch, db:generate, db:migrate, db:push (+9 more)

### Community 24 - "Audit Log UI"
Cohesion: 0.13
Nodes (13): baseParams, category, categoryLabel, { data }, eventHref(), events, exportHref(), filtersOpen (+5 more)

### Community 25 - "ESLint Configuration"
Cohesion: 0.13
Nodes (13): gitignorePath, eslint@^10.15.0, eslint-config-prettier@^10.1.8, @eslint/js@^10.0.1, eslint-plugin-svelte@^3.24.1, globals@^17.14.0, typescript-eslint@^8.72.2, eslint (+5 more)

### Community 26 - "Merchant and Rate Components"
Cohesion: 0.15
Nodes (10): svelte@^5.57.3, svelte, { merchantName, active, initials = 'ت', payable, children }, MerchantTab, Props, tabs, RateCardView, cards (+2 more)

### Community 27 - "Settlement Management UI"
Cohesion: 0.13
Nodes (12): counts, createdId, createOpen, { data, form }, f, filters, FormState, items (+4 more)

### Community 28 - "Webhook Management UI"
Cohesion: 0.13
Nodes (12): createOpen, { data, form }, deliveries, endpoints, eventLabel, f, FormState, logOpen (+4 more)

### Community 29 - "API Key Management UI"
Cohesion: 0.14
Nodes (11): API_SCOPES, createdKey, createOpen, { data, form }, f, filter, FormState, keys (+3 more)

### Community 30 - "Live Tracking Map"
Cohesion: 0.15
Nodes (11): avatarClass, bounds, branchPin, couriers, courierStatusLabel, { data }, filter, isLate() (+3 more)

### Community 31 - "Notification Management UI"
Cohesion: 0.14
Nodes (10): channelLabel, { data, form }, f, FormState, items, page, selected, selectedId (+2 more)

### Community 32 - "Analytics Reports UI"
Cohesion: 0.15
Nodes (9): areaColors, bars, barW, branchCount, { data }, days, maxVal, r (+1 more)

### Community 33 - "Shipping Quote UI"
Cohesion: 0.15
Nodes (10): areaId, areas, codAmount, { data, form }, f, FormState, QuoteSuccess, selectedArea (+2 more)

### Community 34 - "Financial Overview UI"
Cohesion: 0.20
Nodes (5): { data, title, subtitle, basePath, rangeLabels }, Props, MoneyOverview, { data }, { data }

### Community 35 - "Public Tracking Hero"
Cohesion: 0.18
Nodes (8): formatLongDateAr(), { data }, Hero, hero, HeroTone, lastAt, now, tracking

### Community 36 - "Tariff Management UI"
Cohesion: 0.18
Nodes (7): cards, { data, form }, editCard, f, FormState, groups, summary

### Community 37 - "Shipment Detail UI"
Cohesion: 0.18
Nodes (8): { data }, detail, diff, events, eventTitle(), recomputed, s, weightKg

### Community 38 - "App Shell Components"
Cohesion: 0.20
Nodes (7): Props, { title, crumb = '', active = '', children }, Props, searchInput, Shell, shell, { title, crumb = '' }

### Community 39 - "Search and Status UI"
Cohesion: 0.20
Nodes (6): Props, { status, label }, tonePill(), { data }, q, results

### Community 40 - "Financial Data Loading"
Cohesion: 0.24
Nodes (9): getMerchantCodPayable(), getTrialBalance(), summarizeTrial(), getMoneyOverview(), loadEntryViews(), MoneyRange, revenueBetween(), load() (+1 more)

### Community 41 - "Sidebar and Navigation"
Cohesion: 0.22
Nodes (5): { active = '' }, Props, Shell, shell, { data }

### Community 42 - "Vite and Build Plugins"
Cohesion: 0.22
Nodes (8): @sveltejs/adapter-cloudflare@^10.0.0, @tailwindcss/vite@^4.3.5, @vite-pwa/sveltekit@^2.0.6, vitest@^5.1.0, @sveltejs/adapter-cloudflare, @tailwindcss/vite, @vite-pwa/sveltekit, vitest

### Community 43 - "Tailwind Utility Functions"
Cohesion: 0.33
Nodes (5): clsx@^2.1.1, tailwind-merge@^3.7.3, clsx, tailwind-merge, cn()

### Community 44 - "TypeScript Configuration"
Cohesion: 0.29
Nodes (6): $app/tsconfig, compilerOptions, strict, types, extends, include

### Community 45 - "UI Module Index"
Cohesion: 0.29
Nodes (7): Audit Log UI, Branch Dashboard UI, Courier Mobile UI, Main Dashboard UI, Dispatch Board UI, Design System Index, Webhook Management UI

### Community 47 - "Workspace Configuration"
Cohesion: 0.50
Nodes (3): allowBuilds, esbuild, workerd

### Community 51 - "Design System Tokens"
Cohesion: 0.67
Nodes (3): Sand & Ink Design System, IBM Plex Sans Arabic, Design Tokens

### Community 52 - "PWA Assets"
Cohesion: 0.67
Nodes (3): Web Manifest, App Shell, Apple Touch Icon

## Knowledge Gaps
- **31 isolated node(s):** `$app/tsconfig`, `شاشة المندوب (Courier)`, `الخريطة المباشرة (Live Map)`, `تسجيل الدخول (Login)`, `التقارير (Reports)` (+26 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 534 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **22 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `drizzle-orm` connect `Database Schema and ORM` to `SvelteKit App Core`, `Database Seeding and Utilities`, `Authentication Middleware`, `Management Dashboard Components`, `Shipment Status Logic`, `Production Dependencies`, `Linehaul Logistics Logic`, `Security and Audit Utilities`, `Notification Templates`, `API Framework Utilities`, `Shipment Domain Logic`, `Package Configuration`?**
  _High betweenness centrality (0.083) - this node is a cross-community bridge._
- **What connects `$app/tsconfig`, `شاشة المندوب (Courier)`, `الخريطة المباشرة (Live Map)` to the rest of the system?**
  _31 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `SvelteKit App Core` be split into smaller, more focused modules?**
  _Cohesion score 0.05029890744176459 - nodes in this community are weakly interconnected._
- **Why does `svelte` connect `Merchant and Rate Components` to `Tariff Management UI`, `App Shell Components`, `Dispatch Board UI`, `Courier Management UI`, `Package Configuration`, `Audit Log UI`?**
  _High betweenness centrality (0.068) - this node is a cross-community bridge._
- **Should `Database Seeding and Utilities` be split into smaller, more focused modules?**
  _Cohesion score 0.05314685314685315 - nodes in this community are weakly interconnected._
- **Why does `@sveltejs/kit` connect `SvelteKit App Core` to `Database Seeding and Utilities`, `Authentication Middleware`, `Shipment Status Logic`, `Development Dependencies`, `Package Configuration`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **Should `Authentication Middleware` be split into smaller, more focused modules?**
  _Cohesion score 0.05109126984126984 - nodes in this community are weakly interconnected._