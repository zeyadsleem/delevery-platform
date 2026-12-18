import { error } from '@sveltejs/kit';
import { renderSVG } from 'uqr';
import type { PageServerLoad } from './$types';
import { appDb } from '#lib/server/web.ts';
import { getShipmentDetail } from '#lib/server/services/shipments.ts';

export const load: PageServerLoad = async ({ params, url }) => {
	const detail = await getShipmentDetail(appDb(), params.code);
	if (!detail) error(404, 'لم نعثر على الشحنة المطلوبة.');
	const trackUrl = `${url.origin}/t/${detail.shipment.trackingToken}`;
	return { detail, trackUrl, qr: renderSVG(trackUrl, { ecc: 'M', border: 0 }) };
};
