import { eq } from 'drizzle-orm';
import type { Db } from '../db/index';
import { journalEntries } from '../db/schema';
import { postReversal } from '../domain/guarded-posts';
import { auditStatement } from './audit';
import { ServiceError, type Actor } from './types';

/**
 * Reversing a posted entry from the money screen.
 *
 * The money guard itself lives in `postReversal`, inside the INSERT: the reversal lands only if
 * the original exists, is not itself a reversal, and has not already been reversed. This layer is
 * what the screen needs around it - who may do it, a reason that has to be written down, a
 * description that says what was corrected and why, and the audit row naming the actor. The read
 * of the original here is for that wording only; it decides nothing about whether the reversal
 * posts, so a race between this read and the INSERT still resolves in the statement.
 */

const STAFF_ROLES = new Set(['admin', 'dispatcher', 'branch']);

export type ReverseEntryResult = {
	originalEntryId: string;
	originalEntryNo: string;
	entryId: string;
	entryNo: string;
};

export async function reverseJournalEntry(
	db: Db,
	input: { entryId: string; reason: string },
	actor: Actor
): Promise<ReverseEntryResult> {
	if (!STAFF_ROLES.has(actor.role)) {
		throw new ServiceError('عكس القيود متاح لموظفي الشركة فقط.', 'forbidden', 403);
	}
	const reason = input.reason.trim();
	if (reason.length < 3) {
		throw new ServiceError('اكتب سبب العكس قبل تأكيده.', 'validation_error', 422);
	}
	if (reason.length > 300) {
		throw new ServiceError('سبب العكس أطول من 300 حرف.', 'validation_error', 422);
	}
	const [original] = await db
		.select({
			id: journalEntries.id,
			entryNo: journalEntries.entryNo,
			description: journalEntries.description,
			reversesEntryId: journalEntries.reversesEntryId
		})
		.from(journalEntries)
		.where(eq(journalEntries.id, input.entryId))
		.limit(1);
	if (!original) throw new ServiceError('القيد غير موجود.', 'not_found', 404);
	if (original.reversesEntryId) {
		// Refused here for the message, and again inside the INSERT for the race: a reversal of a
		// reversal would undo the correction and leave two entries disagreeing about what is true.
		throw new ServiceError(
			'لا يمكن عكس قيد عكسي. صحح التصحيح بقيد جديد يوضح الصواب.',
			'reversal_of_reversal',
			422
		);
	}

	const entryId = `je_${crypto.randomUUID()}`;
	// The audit rides in the reversal batch, guarded on the entry this batch writes, so a
	// refused reversal leaves no audit row and an audit failure rolls the reversal back rather
	// than leaving a correction nobody is named for (see auditStatement). The reversal's entry
	// number is allocated inside the batch, so the title/after read it back in-statement.
	const { statement: audit } = auditStatement(
		db,
		{
			category: 'money',
			title: '',
			pill: 'sensitive',
			actor,
			note: reason,
			before: {
				entryId: original.id,
				entryNo: original.entryNo,
				description: original.description
			},
			meta: { originalEntryId: original.id, reversalEntryId: entryId }
		},
		{
			guard: 'EXISTS (SELECT 1 FROM journal_entries WHERE id = ?)',
			guardParams: [entryId],
			sqlFields: {
				title: {
					sql: '? || (SELECT entry_no FROM journal_entries WHERE id = ?)',
					params: [`عكس القيد ${original.entryNo} بالقيد `, entryId]
				},
				after: {
					sql: "json_object('entryId', ?, 'entryNo', (SELECT entry_no FROM journal_entries WHERE id = ?))",
					params: [entryId, entryId]
				}
			}
		}
	);
	const result = await postReversal(db, {
		originalEntryId: original.id,
		entryId,
		description: `عكس القيد ${original.entryNo} — ${reason}`,
		postedBy: actor.name,
		postedAt: Date.now(),
		audit
	});

	return {
		originalEntryId: original.id,
		originalEntryNo: original.entryNo,
		entryId: result.entryId,
		entryNo: result.entryNo
	};
}
