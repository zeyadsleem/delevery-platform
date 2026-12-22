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
