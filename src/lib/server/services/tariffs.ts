import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/index';
import { areas, branches, rateCards } from '../db/schema';
import { randomId } from '../domain/ids';
import type { RateCardInput } from '../domain/pricing';
import { recordAudit } from './audit';
import { ServiceError, type Actor } from './types';

export type RateCardRow = typeof rateCards.$inferSelect;

export type RateCardView = {
	id: string;
	areaId: string;
	areaName: string;
	city: string;
	branchId: string;
	branchName: string;
	baseFee: number;
	codFeeBps: number;
	returnFee: number;
	weightIncludedG: number;
	extraKgFee: number;
	updatedAt: number;
};

export type UpdateRateCardInput = {
	areaId: string;
	baseFee: number;
	codFeeBps: number;
	returnFee: number;
	weightIncludedG: number;
	extraKgFee: number;
};

export function rateInputOf(card: RateCardRow | RateCardView): RateCardInput {
	return {
		baseFee: card.baseFee,
		codFeeBps: card.codFeeBps,
		returnFee: card.returnFee,
		weightIncludedG: card.weightIncludedG,
		extraKgFee: card.extraKgFee
	};
}

function validateInteger(value: number, label: string, min: number, max: number): void {
	if (!Number.isInteger(value) || value < min || value > max) {
		throw new ServiceError(
			`${label} يجب أن يكون رقماً صحيحاً بين ${min} و ${max}`,
			'validation_error',
			422
		);
	}
}

/** Areas joined with their rate cards; areas without a card show zeroed defaults. */
export async function listRateCards(db: Db): Promise<RateCardView[]> {
	const rows = await db
		.select({
			card: rateCards,
			areaId: areas.id,
			areaName: areas.name,
			city: areas.city,
			branchId: areas.branchId,
			branchName: branches.name
		})
		.from(areas)
		.leftJoin(rateCards, eq(rateCards.areaId, areas.id))
		.leftJoin(branches, eq(branches.id, areas.branchId))
		.orderBy(asc(areas.city), asc(areas.name));

	return rows.map((r) => ({
		id: r.card?.id ?? '',
		areaId: r.areaId,
		areaName: r.areaName,
		city: r.city,
		branchId: r.branchId,
		branchName: r.branchName ?? '',
		baseFee: r.card?.baseFee ?? 0,
		codFeeBps: r.card?.codFeeBps ?? 0,
		returnFee: r.card?.returnFee ?? 0,
		weightIncludedG: r.card?.weightIncludedG ?? 1000,
		extraKgFee: r.card?.extraKgFee ?? 0,
		updatedAt: r.card?.updatedAt ?? 0
	}));
}

export async function getRateCardByArea(db: Db, areaId: string): Promise<RateCardRow | null> {
	const [row] = await db.select().from(rateCards).where(eq(rateCards.areaId, areaId)).limit(1);
	return row ?? null;
}

export async function updateRateCard(
	db: Db,
	input: UpdateRateCardInput,
	actor: Actor
): Promise<RateCardView> {
	validateInteger(input.baseFee, 'أجرة التوصيل الأساسية', 0, 1_000_000);
	validateInteger(input.codFeeBps, 'عمولة التحصيل (نقاط أساس)', 0, 10_000);
	validateInteger(input.returnFee, 'أجرة الإرجاع', 0, 1_000_000);
	validateInteger(input.weightIncludedG, 'الوزن المشمول (غرام)', 0, 100_000);
	validateInteger(input.extraKgFee, 'أجرة الكيلو الإضافي', 0, 1_000_000);

	const [area] = await db
		.select({ area: areas, branchName: branches.name })
		.from(areas)
		.leftJoin(branches, eq(branches.id, areas.branchId))
		.where(eq(areas.id, input.areaId))
		.limit(1);
	if (!area) throw new ServiceError('المنطقة غير موجودة', 'not_found', 404);

	const existing = await getRateCardByArea(db, area.area.id);
	const now = Date.now();
	const next = {
		baseFee: input.baseFee,
		codFeeBps: input.codFeeBps,
		returnFee: input.returnFee,
		weightIncludedG: input.weightIncludedG,
		extraKgFee: input.extraKgFee,
		updatedAt: now
	};
	let cardId = existing?.id ?? '';
	if (existing) {
		await db.update(rateCards).set(next).where(eq(rateCards.id, existing.id));
	} else {
		cardId = randomId('rc', 10);
		await db.insert(rateCards).values({ id: cardId, areaId: area.area.id, ...next });
	}

	const rateText = `أساسي ${input.baseFee} ج.م · عمولة تحصيل ${(input.codFeeBps / 100).toFixed(2)}% · إرجاع ${input.returnFee} ج.م · وزن مشمول ${input.weightIncludedG} غ · إضافي ${input.extraKgFee} ج.م/كجم`;
	await recordAudit(db, {
		category: 'system',
		title: `تعديل تعريفة منطقة ${area.area.name}`,
		pill: 'change',
		actor,
		note: rateText,
		before: existing
			? {
					baseFee: existing.baseFee,
					codFeeBps: existing.codFeeBps,
					returnFee: existing.returnFee,
					weightIncludedG: existing.weightIncludedG,
					extraKgFee: existing.extraKgFee
				}
			: null,
		after: {
			baseFee: input.baseFee,
			codFeeBps: input.codFeeBps,
			returnFee: input.returnFee,
			weightIncludedG: input.weightIncludedG,
			extraKgFee: input.extraKgFee
		},
		meta: { areaId: area.area.id }
	});

	return {
		id: cardId,
		areaId: area.area.id,
		areaName: area.area.name,
		city: area.area.city,
		branchId: area.area.branchId,
		branchName: area.branchName ?? '',
		...next
	};
}
