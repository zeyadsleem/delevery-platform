import type {} from 'webmcp-types';
import { goto } from '$app/navigation';

/**
 * WebMCP tools for وصل | Wasl — safe, read-only surface for AI agents.
 *
 * Deliberately NO money or destructive tools: no settlements, payments,
 * reversals, deletions, or shipment creation. The only data tool reuses the
 * existing public tracking endpoint (status only, no courier/address), and
 * strips the tracking token and COD amount before returning.
 *
 * Feature-detected: browsers without WebMCP simply skip registration.
 * `document.modelContext` is the current surface; older builds exposed
 * `navigator.modelContext`, so both are checked.
 */

type ModelContextLike = WebMCP.ModelContext;

function getModelContext(): ModelContextLike | undefined {
	if (typeof document !== 'undefined' && document.modelContext) return document.modelContext;
	if (typeof navigator !== 'undefined') {
		const legacy = (navigator as Navigator & { modelContext?: ModelContextLike }).modelContext;
		if (legacy) return legacy;
	}
	return undefined;
}

/** Public + entry sections that are not part of the admin app launcher. */
export const EXTRA_SECTIONS = [
	{
		key: 'track',
		label: 'تتبع شحنة',
		desc: 'حالة الشحنة برمز المتابعة',
		href: '/track',
		group: 'عام'
	},
	{
		key: 'login',
		label: 'تسجيل الدخول',
		desc: 'دخول أو تجربة بضغطة واحدة',
		href: '/login',
		group: 'عام'
	},
	{
		key: 'apps',
		label: 'كل التطبيقات',
		desc: 'مشغّل تطبيقات الإدارة',
		href: '/admin/apps',
		group: 'التشغيل'
	},
	{ key: 'admin-home', label: 'الرئيسية', desc: 'لوحة الإدارة', href: '/admin', group: 'التشغيل' },
	{
		key: 'courier',
		label: 'تطبيق المندوب',
		desc: 'مهام المندوب اليومية',
		href: '/courier',
		group: 'التشغيل'
	}
] as const;

export type Section = { key: string; label: string; desc: string; href: string; group: string };

/** All navigable sections; admin apps come from the single source in apps.ts (lazy: icons). */
export async function listSections(): Promise<Section[]> {
	const { APP_GROUPS } = await import('./apps.ts');
	const fromApps = APP_GROUPS.flatMap((g) =>
		g.items.map((i) => ({ key: i.key, label: i.label, desc: i.desc, href: i.href, group: g.label }))
	);
	return [...EXTRA_SECTIONS.map((s) => ({ ...s })), ...fromApps];
}

export const HELP_TOPICS = [
	{
		topic: 'تتبع شحنة',
		keywords: ['تتبع', 'شحنة', 'رمز', 'حالة', 'track', 'tracking', 'أين'],
		answer:
			'من صفحة /track أدخل رمز المتابعة أو رمز الشحنة (مثال EG-000214) لعرض الحالة والمراحل فقط، بلا اسم مندوب وبلا عنوان كامل. أو استخدم أداة track_shipment.'
	},
	{
		topic: 'تجربة المنصة',
		keywords: ['تجربة', 'ديمو', 'demo', 'جرّب', 'بدون حساب'],
		answer:
			'من صفحة /login اضغط «جرّب المنصة بضغطة واحدة» للدخول فوراً إلى البيانات التجريبية، بلا بريد وبلا كلمة مرور.'
	},
	{
		topic: 'تسجيل الدخول',
		keywords: ['دخول', 'حساب', 'بريد', 'كلمة مرور', 'login', 'رمز تحقق'],
		answer:
			'الدخول من /login بالبريد الإلكتروني ثم رمز تحقق يصل إليك. بوابة التاجر والمندوب والإدارة من نفس الصفحة.'
	},
	{
		topic: 'أقسام المنصة',
		keywords: ['أقسام', 'تطبيقات', 'شاشات', 'sections', 'apps', 'تنقل'],
		answer:
			'الأقسام مجمعة في التشغيل (الشحنات، التوزيع، الخريطة، النقل بين الفروع، الفروع) والفلوس (الخزينة، التسويات، الأسعار، التقارير) والنظام (التجار، التنبيهات، سجل العمليات، مفاتيح API، الويب هوك). استخدم list_apps للقائمة الكاملة وnavigate_to_section للانتقال.'
	},
	{
		topic: 'بوابة التاجر',
		keywords: ['تاجر', 'merchant', 'محفظة', 'طلباتي'],
		answer: 'بوابة التاجر على /merchant بعد تسجيل الدخول: شحناتك وطلباتك وأسعارك.'
	},
	{
		topic: 'تطبيق المندوب',
		keywords: ['مندوب', 'courier', 'توصيل', 'مهام'],
		answer:
			'تطبيق المندوب على /courier بعد تسجيل الدخول، ويعمل كتطبيق PWA مع قائمة انتظار عند انقطاع الاتصال.'
	}
] as const;

export function searchHelp(query: string) {
	const q = query.trim().toLowerCase();
	if (!q) return HELP_TOPICS.map(({ topic, answer }) => ({ topic, answer }));
	const hits = HELP_TOPICS.filter(
		(t) =>
			t.topic.toLowerCase().includes(q) ||
			t.keywords.some((k) => k.toLowerCase().includes(q) || q.includes(k.toLowerCase()))
	);
	return (hits.length ? hits : HELP_TOPICS).map(({ topic, answer }) => ({ topic, answer }));
}

type PublicTrackingResponse = {
	tracking?: {
		code: string;
		status: string;
		statusLabel: string;
		areaLabel: string;
		merchantName: string;
		orderRef: string;
		createdAt: number;
		deliveredAt: number | null;
		timeline: { status: string; label: string; at: number; note: string }[];
		// token + codAmount exist in the API response and are intentionally dropped.
		[key: string]: unknown;
	};
};

export async function trackShipment(code: string, signal?: AbortSignal) {
	const clean = code.trim().toUpperCase();
	if (!clean) return { found: false, error: 'أدخل رمز المتابعة أو رمز الشحنة.' };
	const res = await fetch(`/v1/public/track/${encodeURIComponent(clean)}`, { signal });
	if (res.status === 404)
		return { found: false, code: clean, error: 'لم نعثر على شحنة بهذا الرمز.' };
	if (!res.ok)
		return { found: false, code: clean, error: 'تعذر جلب حالة الشحنة الآن، حاول مرة أخرى.' };
	const body = await res.json<PublicTrackingResponse>();
	const t = body.tracking;
	if (!t) return { found: false, code: clean, error: 'لم نعثر على شحنة بهذا الرمز.' };
	return {
		found: true,
		code: t.code,
		status: t.status,
		statusLabel: t.statusLabel,
		area: t.areaLabel,
		merchant: t.merchantName,
		orderRef: t.orderRef,
		createdAt: new Date(t.createdAt).toISOString(),
		deliveredAt: t.deliveredAt ? new Date(t.deliveredAt).toISOString() : null,
		timeline: t.timeline.map((e) => ({
			status: e.status,
			label: e.label,
			at: new Date(e.at).toISOString(),
			note: e.note
		})),
		trackPage: `/track?q=${encodeURIComponent(t.code)}`
	};
}

const readOnly = { readOnlyHint: true } as const;

function strField(input: Record<string, unknown>, key: string): string {
	const v = input[key];
	return typeof v === 'string' ? v : '';
}

/**
 * Register the safe tools. Returns an unregister function (aborts the signal).
 * No-op returning a no-op cleanup when WebMCP is unavailable.
 */
export function registerWebMcpTools(): () => void {
	const modelContext = getModelContext();
	if (!modelContext) return () => {};
	const controller = new AbortController();
	const { signal } = controller;

	const tools: WebMCP.ModelContextTool[] = [
		{
			name: 'track_shipment',
			title: 'تتبع شحنة',
			description:
				'تتبع شحنة وصل برمز المتابعة أو رمز الشحنة (مثال EG-000214). يعيد الحالة والمراحل والمنطقة فقط — بلا عنوان كامل وبلا بيانات مندوب وبلا أي مبالغ.',
			inputSchema: {
				type: 'object',
				properties: {
					code: { type: 'string', description: 'رمز المتابعة أو رمز الشحنة كما في الوصل' }
				},
				required: ['code']
			},
			annotations: readOnly,
			execute: async (input, options) => trackShipment(strField(input, 'code'), options?.signal)
		},
		{
			name: 'list_apps',
			title: 'أقسام المنصة',
			description:
				'قائمة أقسام منصة وصل مجمعة (عام/التشغيل/الفلوس/النظام) مع مفتاح كل قسم ومساره، للاستخدام مع navigate_to_section. أقسام الإدارة تتطلب تسجيل الدخول.',
			inputSchema: { type: 'object', properties: {} },
			annotations: readOnly,
			execute: async () => ({ sections: await listSections() })
		},
		{
			name: 'navigate_to_section',
			title: 'الانتقال إلى قسم',
			description:
				'الانتقال في المتصفح إلى قسم من أقسام وصل بمفتاحه من list_apps (مثال track أو shipments). لا ينفذ أي إجراء داخل القسم؛ أقسام الإدارة تتطلب تسجيل الدخول.',
			inputSchema: {
				type: 'object',
				properties: {
					section: { type: 'string', description: 'مفتاح القسم من list_apps' }
				},
				required: ['section']
			},
			annotations: { readOnlyHint: false },
			execute: async (input) => {
				const key = strField(input, 'section').trim();
				const sections = await listSections();
				const target = sections.find((s) => s.key === key);
				if (!target) {
					return {
						ok: false,
						error: `قسم غير معروف: ${key}`,
						available: sections.map((s) => s.key)
					};
				}
				// href comes from the fixed section allowlist, not user input
				// plain href on purpose: full navigation, no resolve() needed here
				await goto(target.href);
				return { ok: true, section: target.key, label: target.label, path: target.href };
			}
		},
		{
			name: 'demo_entry',
			title: 'تجربة المنصة',
			description:
				'معلومات الدخول التجريبي بضغطة واحدة إلى منصة وصل (بيانات تجريبية، بلا حساب). يعيد المسار والخطوات فقط ولا يسجل الدخول نيابة عن المستخدم.',
			inputSchema: { type: 'object', properties: {} },
			annotations: readOnly,
			execute: () => ({
				available: true,
				path: '/login',
				buttonLabel: 'جرّب المنصة بضغطة واحدة',
				steps: [
					'افتح /login',
					'اضغط «جرّب المنصة بضغطة واحدة»',
					'ستدخل فوراً إلى البيانات التجريبية'
				],
				note: 'لا حاجة لبريد أو كلمة مرور، والبيانات تجريبية بالكامل.'
			})
		},
		{
			name: 'search_help',
			title: 'مساعدة وصل',
			description:
				'بحث في مساعدة وصل: تتبع الشحنات، التجربة بضغطة واحدة، تسجيل الدخول، الأقسام، بوابة التاجر، تطبيق المندوب.',
			inputSchema: {
				type: 'object',
				properties: {
					query: { type: 'string', description: 'سؤال أو كلمة مفتاحية بالعربية أو الإنجليزية' }
				},
				required: ['query']
			},
			annotations: readOnly,
			execute: (input) => ({
				results: searchHelp(strField(input, 'query'))
			})
		}
	];

	for (const tool of tools) {
		// Registration can reject (unsupported/permissions); never break the page.
		void Promise.resolve(modelContext.registerTool(tool, { signal })).catch(() => {});
	}
	return () => controller.abort();
}
