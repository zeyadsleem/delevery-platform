import type { profiles } from '../db/schema.ts';

export type Role = typeof profiles.$inferSelect.role;

export const ROLE_LABELS: Record<Role, string> = {
	admin: 'مدير النظام',
	dispatcher: 'مسؤول التوزيع',
	branch: 'مدير فرع',
	courier: 'مندوب توصيل',
	merchant: 'تاجر'
};

export function roleHome(role: Role): string {
	if (role === 'merchant') return '/merchant';
	if (role === 'courier') return '/courier';
	return '/admin';
}

export function isStaff(role: Role | undefined): boolean {
	return role === 'admin' || role === 'dispatcher' || role === 'branch';
}
