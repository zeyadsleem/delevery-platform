# وصل — الهيكل (2026-12-22)

## Backend

- `src/lib/domain/` + `src/lib/server/domain/` — **domain نقي**: يعرف لا أحد (لا db، لا services، لا مكتبات خارجية). تسعير، آلة حالات، أدوار، مطابقة عناوين، قوالب.
- `src/lib/server/services/` — يعتمد على domain + db فقط. هنا يعيش `ledger.ts` و`guarded-posts.ts`: حراس الفلوس داخل SQL نفسه (لم يتغير نص SQL عند النقل)، تجزئة 100 معامل D1.
- `src/lib/server/db/` — schema/DDL/bootstrap (ALTER محمي بتجاهل duplicate-column) وseed.
- `src/lib/server/api/` + `web.ts` — فوق الكل: Hono API وWebMCP fail-closed (أدوات قراءة/تنقل فقط، صفر أدوات فلوس).

## Frontend

- `src/lib/components/ui/` — UI SDK + shadcn-svelte (طبقة جاهزة، لا منطق أعمال).
- `src/lib/features/` — shell / console / money: تعتمد على ui + domain.
- `src/routes/` — pages: تركّب features فقط.
- Tokens مصدر واحد: `src/lib/styles/tokens.css`؛ RTL من الجذر (`dir=rtl` في app.html) وخصائص منطقية؛ تباين مقاس في الثيمين.
- بحث عالمي واحد (لوحة الأوامر في AppShell + صفحة /admin/search)؛ فلتر قائمة الشحنات فلتر محلي لا بحث ثانٍ.
- تنقل فوري: `preload-data=hover` + `preload-code=viewport`، وروابط الشريط `eager`.

## البوابة

`pnpm check:arch` (scripts/check-architecture.mjs) يفرض اتجاه الطبقات ونقاء domain وتباين WCAG AA ≥ 4.5 لرموز النص في الثيمين، ويعمل في CI قبل lint.

## الستاك — إصلاح فجوات 2026-12-23

- **oRPC + Hono**: عقد مكتوب مشترك بمخططات Zod في `src/lib/contracts/wasl-api.ts`، تنفيذه `src/lib/server/api/rpc.ts` مركّب داخل تطبيق Hono نفسه على `/v1/rpc/*` (health + publicTrack عام، quote بصلاحية `quotes:read` نفسها)، وعميل مكتوب `src/lib/api-client.ts` يستخدمه WebMCP فعليًا. سطح REST `/v1` لم يتغير لعملاء مفاتيح API. لا إجراءات فلوس في RPC.
- **LayerChart**: رسم الشحنات اليومية في `/admin/reports` بـ `BarChart` (حذف SVG اليدوي).
- **TanStack Virtual**: قائمة سجل العمليات `/admin/audit` (حتى 150 حدثًا) افتراضية داخل منطقة تمرير محدودة.
- **bits-ui**: حذف 15 مجلد مكونات shadcn غير مستخدمة (alert/avatar/breadcrumb/checkbox/dialog/dropdown-menu/pagination/select/separator/sheet/sidebar/skeleton/switch/tabs/textarea/tooltip) — من 65 ملفًا يستورد bits-ui إلى 5 ملفات استخدام مباشر حقيقي (CommandPalette، ShipmentDetail، branch، dispatch، live: Dialog/Select/ToggleGroup/DropdownMenu/Command) باقية كدين موثق لأن نقلها لـ UI SDK يغيّر hooks التصميم.
- **SEO**: `svelte-meta-tags` في الـ layout — `/track` فقط قابل للفهرسة (canonical + OG/Twitter عربي)، وكل ما عداه (login/admin/merchant/courier/روابط التتبع/البوليصات) `noindex,nofollow` + ترويسة `X-Robots-Tag` في hooks + `robots.txt` يمنع المسارات الخاصة.
- حراس الفلوس داخل SQL (`guarded-posts.ts`/`ledger.ts`) لم تُمس.
