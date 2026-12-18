/** The ten notification templates and their placeholders. Stored text is sent as-is. */

export type NotificationTemplateDef = {
	key: string;
	name: string;
	channel: 'sms' | 'whatsapp' | 'webhook';
	body: string;
};

export const TEMPLATE_VARIABLES = [
	'code',
	'recipient',
	'merchant',
	'amount',
	'fee',
	'token',
	'time',
	'area',
	'phone',
	'reason'
] as const;

export const NOTIFICATION_TEMPLATES: NotificationTemplateDef[] = [
	{
		key: 'shipment_registered',
		name: 'تسجيل شحنة',
		channel: 'sms',
		body: 'تم تسجيل شحنتك {code} لدى {merchant}. مبلغ التحصيل {amount} دينار. تابعها من {token}'
	},
	{
		key: 'shipment_picked_up',
		name: 'تم الاستلام من التاجر',
		channel: 'whatsapp',
		body: 'شحنتك {code} تم استلامها من {merchant}. مبلغ التحصيل {amount} دينار. للاستفسار {phone}.'
	},
	{
		key: 'shipment_in_transit',
		name: 'في الطريق',
		channel: 'sms',
		body: 'شحنتك {code} في الطريق إلى {area}. مبلغ التحصيل {amount} دينار. للاستفسار {phone}.'
	},
	{
		key: 'shipment_arrived_branch',
		name: 'وصل فرع الوجهة',
		channel: 'whatsapp',
		body: 'شحنتك {code} وصلت فرع {area}. سنتواصل معك للتسليم. مبلغ التحصيل {amount} دينار.'
	},
	{
		key: 'shipment_out_for_delivery',
		name: 'مع المندوب',
		channel: 'sms',
		body: 'شحنتك {code} وصلت مع المندوب. مبلغ التحصيل {amount} دينار. للاستفسار {phone}.'
	},
	{
		key: 'shipment_delivered',
		name: 'تم التسليم',
		channel: 'whatsapp',
		body: 'تم تسليم شحنتك {code} بنجاح. شكراً لاستخدامك {merchant}. للاستفسار {phone}.'
	},
	{
		key: 'shipment_failed',
		name: 'تعذر التسليم',
		channel: 'sms',
		body: 'تعذر تسليم شحنتك {code} ({reason}). سنعيد المحاولة أو نرجعها إلى {merchant}. للاستفسار {phone}.'
	},
	{
		key: 'shipment_returned',
		name: 'مرتجعة',
		channel: 'sms',
		body: 'شحنتك {code} تم إرجاعها إلى {merchant}. للاستفسار {phone}.'
	},
	{
		key: 'pickup_confirmed',
		name: 'تأكيد طلب الاستلام',
		channel: 'whatsapp',
		body: 'تم تأكيد طلب الاستلام لمنطقة {area} في {time}. المندوب يمر خلال ساعتين.'
	},
	{
		key: 'settlement_paid',
		name: 'تسوية جاهزة',
		channel: 'webhook',
		body: 'تسوية {merchant} جاهزة: صافي {amount} دينار بعد رسوم {fee} دينار.'
	}
];

export const TEMPLATE_BY_KEY: Record<string, NotificationTemplateDef> = Object.fromEntries(
	NOTIFICATION_TEMPLATES.map((t) => [t.key, t])
);

export type TemplateVars = Record<string, string | number | null | undefined>;

export function renderTemplate(body: string, vars: TemplateVars): string {
	return body.replace(/\{(\w+)\}/g, (match, key: string) => {
		const value = vars[key];
		if (value === undefined || value === null) return match;
		return String(value);
	});
}

/** What channels exist on the delivery gateway and their display names. */
export const CHANNEL_LABELS: Record<string, string> = {
	sms: 'SMS',
	whatsapp: 'WhatsApp',
	webhook: 'Webhook'
};

export const TEMPLATE_STATUS_LABELS: Record<string, string> = {
	sent: 'تم الإرسال',
	failed: 'فشل',
	pending: 'قيد الانتظار'
};
