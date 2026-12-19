/**
 * Escalation reasons. An operator picks one; the branch manager reads it. These are the
 * reasons the desk actually has for pulling a shipment out of the queue, and they are fixed
 * on purpose: a free-text reason is not something a manager can sort or count.
 */
export const ESCALATION_REASONS = [
	{ key: 'address', label: 'العنوان غير واضح' },
	{ key: 'customer', label: 'العميل يرفض الاستلام' },
	{ key: 'cash', label: 'مبلغ الدفع لا يطابق' },
	{ key: 'damaged', label: 'الشحنة تالفة' },
	{ key: 'repeated', label: 'محاولة تسليم متكررة' },
	{ key: 'manager', label: 'طلب من مدير الفرع' },
	{ key: 'other', label: 'سبب آخر' }
] as const;

export type EscalationReason = (typeof ESCALATION_REASONS)[number]['key'];

export const ESCALATION_REASON_KEYS: EscalationReason[] = ESCALATION_REASONS.map((r) => r.key);

export function isEscalationReason(value: string): value is EscalationReason {
	return (ESCALATION_REASON_KEYS as string[]).includes(value);
}

export function escalationReasonLabel(reason: string): string {
	return ESCALATION_REASONS.find((r) => r.key === reason)?.label ?? reason;
}
