import { error } from '@sveltejs/kit';
import { renderSVG } from 'uqr';
import { getEnv } from '#lib/server/cf-env.ts';
import type { PageServerLoad } from './$types';
import { appDb } from '#lib/server/web.ts';
import { getShipmentDetail } from '#lib/server/services/shipments.ts';

export const load: PageServerLoad = async ({ params }) => {
	const detail = await getShipmentDetail(appDb(), params.code);
	if (!detail) error(404, 'لم نعثر على الشحنة المطلوبة.');
	// the QR must carry the configured public origin, never whatever host served this request
	const trackUrl = `${(getEnv().ORIGIN ?? '').replace(/\/+$/, '')}/t/${detail.shipment.trackingToken}`;
	return { detail, trackUrl, qr: renderSVG(trackUrl, { ecc: 'M', border: 0 }) };
};
