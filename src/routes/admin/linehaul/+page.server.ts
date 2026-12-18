import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { actorFrom, appDb, failFromError, int, str } from '#lib/server/web.ts';
import { listBranchOptions } from '#lib/server/services/reports.ts';
import {
	addShipmentsToLinehaul,
	arriveLinehaul,
	availableForLinehaul,
	closeLinehaul,
	createLinehaul,
	departLinehaul,
	getLinehaulDetail,
	listLinehauls,
	removeShipmentFromLinehaul,
	scanShipmentOntoLinehaul,
	setLinehaulItemLoaded
} from '#lib/server/services/linehaul.ts';

export const load: PageServerLoad = async ({ url }) => {
	const db = appDb();
	const list = await listLinehauls(db);
	const requested = url.searchParams.get('id') ?? url.searchParams.get('code');
	const fallback =
		list.find((l) => l.status === 'loading') ??
		list.find((l) => l.status === 'in_transit') ??
		list[0];
	const detail = requested
		? await getLinehaulDetail(db, requested)
		: fallback
			? await getLinehaulDetail(db, fallback.id)
			: null;
	const available =
		detail && detail.linehaul.status === 'loading'
			? await availableForLinehaul(db, detail.linehaul.id)
			: [];
	const branches = await listBranchOptions(db);
	return { list, detail, available, branches };
};

export const actions: Actions = {
	create: async ({ request, locals }) => {
		const db = appDb();
		const form = await request.formData();
		let createdId: string;
		try {
			const actor = actorFrom(locals.profile!, request);
			const lh = await createLinehaul(
				db,
				{
					originBranchId: str(form, 'originBranchId'),
					destBranchId: str(form, 'destBranchId'),
					truckPlate: str(form, 'truckPlate'),
					truckMake: str(form, 'truckMake'),
					driverName: str(form, 'driverName'),
					sealNo: str(form, 'sealNo'),
					capacity: int(form, 'capacity', 90)
				},
				actor
			);
			createdId = lh.id;
		} catch (err) {
			return failFromError(err);
		}
		redirect(303, `/admin/linehaul?id=${createdId}`);
	},

	add: async ({ request, locals }) => {
		const db = appDb();
		const form = await request.formData();
		const linehaulId = str(form, 'linehaulId');
		const ids = form
			.getAll('shipmentIds')
			.map((v) => (typeof v === 'string' ? v : ''))
			.filter(Boolean);
		if (!linehaulId) return fail(400, { error: 'النقلة غير محددة.', code: 'bad_request' });
		if (!ids.length)
			return fail(422, { error: 'اختر شحنة واحدة على الأقل.', code: 'validation_error' });
		try {
			const actor = actorFrom(locals.profile!, request);
			const added = await addShipmentsToLinehaul(db, linehaulId, ids, actor);
			return { ok: true, message: `أضيفت ${added} شحنة إلى البيان.` };
		} catch (err) {
			return failFromError(err);
		}
	},

	remove: async ({ request, locals }) => {
		const db = appDb();
		const form = await request.formData();
		const linehaulId = str(form, 'linehaulId');
		const shipmentId = str(form, 'shipmentId');
		if (!linehaulId || !shipmentId) {
			return fail(400, { error: 'طلب غير صالح.', code: 'bad_request' });
		}
		try {
			const actor = actorFrom(locals.profile!, request);
			await removeShipmentFromLinehaul(db, linehaulId, shipmentId, actor);
			return { ok: true, message: 'أزيلت الشحنة من البيان.' };
		} catch (err) {
			return failFromError(err);
		}
	},

	load: async ({ request, locals }) => {
		const db = appDb();
		const form = await request.formData();
		const linehaulId = str(form, 'linehaulId');
		const shipmentId = str(form, 'shipmentId');
		const loaded = form.get('loaded') === '1';
		if (!linehaulId || !shipmentId) {
			return fail(400, { error: 'طلب غير صالح.', code: 'bad_request' });
		}
		try {
			const actor = actorFrom(locals.profile!, request);
			await setLinehaulItemLoaded(db, linehaulId, shipmentId, loaded, actor);
			return { ok: true, message: loaded ? 'سجل تحميل الشحنة.' : 'ألغي تسجيل التحميل.' };
		} catch (err) {
			return failFromError(err);
		}
	},

	scan: async ({ request, locals }) => {
		const db = appDb();
		const form = await request.formData();
		const linehaulId = str(form, 'linehaulId');
		const code = str(form, 'code');
		if (!linehaulId) return fail(400, { error: 'النقلة غير محددة.', code: 'bad_request' });
		if (!code) return fail(422, { error: 'أدخل كود الشحنة للمسح.', code: 'validation_error' });
		try {
			const actor = actorFrom(locals.profile!, request);
			const item = await scanShipmentOntoLinehaul(db, linehaulId, code, actor);
			return { ok: true, message: `تم مسح الشحنة ${item.code} وتحميلها.` };
		} catch (err) {
			return failFromError(err);
		}
	},

	depart: async ({ request, locals }) => {
		const db = appDb();
		const form = await request.formData();
		const linehaulId = str(form, 'linehaulId');
		if (!linehaulId) return fail(400, { error: 'النقلة غير محددة.', code: 'bad_request' });
		try {
			const actor = actorFrom(locals.profile!, request);
			const lh = await departLinehaul(db, linehaulId, actor);
			return { ok: true, message: `غادرت النقلة ${lh.code}.` };
		} catch (err) {
			return failFromError(err);
		}
	},

	arrive: async ({ request, locals }) => {
		const db = appDb();
		const form = await request.formData();
		const linehaulId = str(form, 'linehaulId');
		if (!linehaulId) return fail(400, { error: 'النقلة غير محددة.', code: 'bad_request' });
		try {
			const actor = actorFrom(locals.profile!, request);
			const lh = await arriveLinehaul(db, linehaulId, actor);
			return { ok: true, message: `سجل وصول النقلة ${lh.code}.` };
		} catch (err) {
			return failFromError(err);
		}
	},

	close: async ({ request, locals }) => {
		const db = appDb();
		const form = await request.formData();
		const linehaulId = str(form, 'linehaulId');
		if (!linehaulId) return fail(400, { error: 'النقلة غير محددة.', code: 'bad_request' });
		try {
			const actor = actorFrom(locals.profile!, request);
			const lh = await closeLinehaul(db, linehaulId, actor);
			return { ok: true, message: `أغلقت النقلة ${lh.code}.` };
		} catch (err) {
			return failFromError(err);
		}
	}
};
