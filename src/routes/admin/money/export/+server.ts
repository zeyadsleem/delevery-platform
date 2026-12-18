import type { RequestHandler } from './$types';
import { appDb } from '#lib/server/web.ts';
import { getMoneyOverview, type MoneyRange } from '#lib/server/services/reports.ts';
import { formatDateTime } from '#lib/domain/clock.ts';

function csvCell(value: string | number): string {
	const s = String(value);
	return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const GET: RequestHandler = async ({ url }) => {
	const raw = url.searchParams.get('range');
	const range: MoneyRange = raw === 'week' || raw === 'month' ? raw : 'today';
	const data = await getMoneyOverview(appDb(), range);
	const lines: string[] = [];
	lines.push(
		[
			'entry_no',
			'posted_at',
			'branch',
			'description',
			'account_code',
			'account_name',
			'debit',
			'credit',
			'memo'
		].join(',')
	);
	for (const entry of data.entries) {
		for (const l of entry.lines) {
			lines.push(
				[
					entry.entryNo,
					formatDateTime(entry.postedAt),
					entry.branchName,
					entry.description,
					l.accountCode,
					l.accountName,
					l.debit,
					l.credit,
					l.memo
				]
					.map(csvCell)
					.join(',')
			);
		}
	}
	lines.push('');
	lines.push(['account_code', 'account_name', 'debit', 'credit', 'balance'].join(','));
	for (const acc of data.trial) {
		lines.push([acc.code, acc.name, acc.debit, acc.credit, acc.balance].map(csvCell).join(','));
	}
	const body = '\uFEFF' + lines.join('\n');
	return new Response(body, {
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="ledger-${range}.csv"`
		}
	});
};
