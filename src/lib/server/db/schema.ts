import { integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/* ------------------------------------------------------------------ */
/* Operations                                                          */
/* ------------------------------------------------------------------ */

export const branches = sqliteTable('branches', {
	id: text('id').primaryKey(),
	code: text('code').notNull(),
	name: text('name').notNull(),
	city: text('city').notNull(),
	managerName: text('manager_name').notNull(),
	phone: text('phone').notNull(),
	address: text('address').notNull(),
	lat: real('lat').notNull(),
	lng: real('lng').notNull(),
	isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
	createdAt: integer('created_at').notNull()
});

/** Links a Better Auth user to a role and an operational entity. */
export const profiles = sqliteTable('profiles', {
	id: text('id').primaryKey(),
	userId: text('user_id').notNull().unique(),
	role: text('role', { enum: ['admin', 'dispatcher', 'branch', 'courier', 'merchant'] }).notNull(),
	displayName: text('display_name').notNull(),
	title: text('title').notNull(),
	branchId: text('branch_id'),
	courierId: text('courier_id'),
	merchantId: text('merchant_id'),
	isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
	createdAt: integer('created_at').notNull()
});

export const couriers = sqliteTable('couriers', {
	id: text('id').primaryKey(),
	code: text('code').notNull().unique(),
	name: text('name').notNull(),
	phone: text('phone').notNull(),
	branchId: text('branch_id').notNull(),
	vehicle: text('vehicle').notNull(),
	capacity: integer('capacity').notNull().default(35),
	status: text('status', { enum: ['available', 'busy', 'offline'] })
		.notNull()
		.default('available'),
	lat: real('lat').notNull(),
	lng: real('lng').notNull(),
	zone: text('zone').notNull(),
	lastPingAt: integer('last_ping_at').notNull(),
	createdAt: integer('created_at').notNull()
});

export const merchants = sqliteTable('merchants', {
	id: text('id').primaryKey(),
	code: text('code').notNull().unique(),
	name: text('name').notNull(),
	contactName: text('contact_name').notNull(),
	phone: text('phone').notNull(),
	email: text('email').notNull(),
	branchId: text('branch_id').notNull(),
	creditLimit: integer('credit_limit').notNull().default(0),
	createdAt: integer('created_at').notNull()
});

export const areas = sqliteTable('areas', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	city: text('city').notNull(),
	branchId: text('branch_id').notNull(),
	lat: real('lat').notNull(),
	lng: real('lng').notNull()
});

/**
 * The streets and landmarks an area actually contains. The area sets the price, so the
 * free-text address is checked against this list before a shipment is priced on that card.
 * An operator can add a missing street, or override with a reason recorded on the shipment.
 */
export const areaStreets = sqliteTable('area_streets', {
	id: text('id').primaryKey(),
	areaId: text('area_id').notNull(),
	kind: text('kind', { enum: ['street', 'landmark'] })
		.notNull()
		.default('street'),
	name: text('name').notNull(),
	createdAt: integer('created_at').notNull()
});

/** Pricing snapshot source per area. codFeeBps is basis points (100 = 1%). */
export const rateCards = sqliteTable('rate_cards', {
	id: text('id').primaryKey(),
	areaId: text('area_id').notNull().unique(),
	baseFee: integer('base_fee').notNull(),
	codFeeBps: integer('cod_fee_bps').notNull().default(0),
	returnFee: integer('return_fee').notNull().default(0),
	weightIncludedG: integer('weight_included_g').notNull().default(1000),
	extraKgFee: integer('extra_kg_fee').notNull().default(0),
	updatedAt: integer('updated_at').notNull()
});

export const pickupRequests = sqliteTable('pickup_requests', {
	id: text('id').primaryKey(),
	merchantId: text('merchant_id').notNull(),
	branchId: text('branch_id').notNull(),
	shipmentCount: integer('shipment_count').notNull(),
	area: text('area').notNull(),
	address: text('address').notNull().default(''),
	windowStart: integer('window_start').notNull(),
	windowEnd: integer('window_end').notNull(),
	status: text('status', { enum: ['pending', 'confirmed', 'completed', 'cancelled'] })
		.notNull()
		.default('pending'),
	note: text('note').notNull().default(''),
	createdAt: integer('created_at').notNull()
});

export const shipments = sqliteTable('shipments', {
	id: text('id').primaryKey(),
	code: text('code').notNull().unique(),
	trackingToken: text('tracking_token').notNull().unique(),
	merchantId: text('merchant_id').notNull(),
	orderRef: text('order_ref').notNull().default(''),
	branchId: text('branch_id').notNull(),
	destBranchId: text('dest_branch_id').notNull(),
	areaId: text('area_id').notNull(),
	recipientName: text('recipient_name').notNull(),
	recipientPhone: text('recipient_phone').notNull(),
	recipientAddress: text('recipient_address').notNull(),
	codAmount: integer('cod_amount').notNull().default(0),
	deliveryFee: integer('delivery_fee').notNull().default(0),
	codFee: integer('cod_fee').notNull().default(0),
	returnFee: integer('return_fee').notNull().default(0),
	totalFee: integer('total_fee').notNull().default(0),
	weightGrams: integer('weight_grams').notNull().default(500),
	status: text('status').notNull().default('registered'),
	assignedCourierId: text('assigned_courier_id'),
	linehaulId: text('linehaul_id'),
	attempts: integer('attempts').notNull().default(0),
	/** optimistic-concurrency version: every status claim increments it in SQL (ABA guard) */
	version: integer('version').notNull().default(0),
	failureReason: text('failure_reason'),
	idempotencyKey: text('idempotency_key'),
	createdBy: text('created_by').notNull().default('system'),
	/** set when the address was accepted outside the chosen area's list, with the reason given */
	addressOverride: text('address_override').notNull().default(''),
	addressOverrideBy: text('address_override_by').notNull().default(''),
	createdAt: integer('created_at').notNull(),
	pickedUpAt: integer('picked_up_at'),
	deliveredAt: integer('delivered_at'),
	statusChangedAt: integer('status_changed_at').notNull(),
	updatedAt: integer('updated_at').notNull()
});

/**
 * An escalation is a flag an operator puts on a shipment for the branch manager, with the
 * reason they picked. It is not a status: the shipment keeps its stage, and the board lifts
 * the row until someone clears the flag. Cleared rows stay for the record.
 */
/**
 * A saved view is a name for a query string on the shipments list: the branch, the search term
 * and whether the closed ones are shown. It stores the query, not the rows, so a saved view is
 * always as current as the list it opens.
 */
export const savedViews = sqliteTable('saved_views', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	query: text('query').notNull().default(''),
	createdBy: text('created_by').notNull(),
	createdAt: integer('created_at').notNull()
});

export const shipmentEscalations = sqliteTable('shipment_escalations', {
	id: text('id').primaryKey(),
	shipmentId: text('shipment_id').notNull(),
	reason: text('reason').notNull(),
	note: text('note').notNull().default(''),
	escalatedBy: text('escalated_by').notNull(),
	escalatedAt: integer('escalated_at').notNull(),
	clearedBy: text('cleared_by'),
	clearedAt: integer('cleared_at'),
	clearedNote: text('cleared_note').notNull().default('')
});

export const shipmentEvents = sqliteTable('shipment_events', {
	id: text('id').primaryKey(),
	shipmentId: text('shipment_id').notNull(),
	type: text('type').notNull(),
	fromStatus: text('from_status'),
	toStatus: text('to_status'),
	actorId: text('actor_id'),
	actorName: text('actor_name').notNull().default('system'),
	actorRole: text('actor_role').notNull().default('system'),
	branchId: text('branch_id'),
	courierId: text('courier_id'),
	note: text('note').notNull().default(''),
	payload: text('payload', { mode: 'json' }).$type<Record<string, unknown>>(),
	/** scan/transition idempotency: unique per shipment when set (partial index in bootstrap) */
	idempotencyKey: text('idempotency_key'),
	createdAt: integer('created_at').notNull()
});

/* ------------------------------------------------------------------ */
/* Linehaul                                                            */
/* ------------------------------------------------------------------ */

export const linehauls = sqliteTable('linehauls', {
	id: text('id').primaryKey(),
	code: text('code').notNull().unique(),
	originBranchId: text('origin_branch_id').notNull(),
	destBranchId: text('dest_branch_id').notNull(),
	truckPlate: text('truck_plate').notNull(),
	truckMake: text('truck_make').notNull(),
	driverName: text('driver_name').notNull(),
	sealNo: text('seal_no').notNull(),
	status: text('status', { enum: ['loading', 'in_transit', 'arrived', 'closed', 'cancelled'] })
		.notNull()
		.default('loading'),
	capacity: integer('capacity').notNull().default(90),
	departedAt: integer('departed_at'),
	expectedArrivalAt: integer('expected_arrival_at').notNull(),
	arrivedAt: integer('arrived_at'),
	closedAt: integer('closed_at'),
	createdByName: text('created_by_name').notNull(),
	createdAt: integer('created_at').notNull()
});

export const linehaulShipments = sqliteTable(
	'linehaul_shipments',
	{
		linehaulId: text('linehaul_id').notNull(),
		shipmentId: text('shipment_id').notNull(),
		loaded: integer('loaded', { mode: 'boolean' }).notNull().default(false),
		loadedAt: integer('loaded_at'),
		loadedBy: text('loaded_by'),
		/** 1 while the linehaul is loading/in transit; partial-unique on shipment while active */
		active: integer('active', { mode: 'boolean' }).notNull().default(true)
	},
	(t) => [primaryKey({ columns: [t.linehaulId, t.shipmentId] })]
);

export const linehaulEvents = sqliteTable('linehaul_events', {
	id: text('id').primaryKey(),
	linehaulId: text('linehaul_id').notNull(),
	kind: text('kind', { enum: ['done', 'now', 'pending'] }).notNull(),
	title: text('title').notNull(),
	note: text('note').notNull().default(''),
	actorName: text('actor_name').notNull().default(''),
	occurredAt: integer('occurred_at')
});

/* ------------------------------------------------------------------ */
/* Double-entry ledger                                                 */
/* ------------------------------------------------------------------ */

export const accounts = sqliteTable('accounts', {
	code: text('code').primaryKey(),
	name: text('name').notNull(),
	type: text('type', { enum: ['asset', 'liability', 'equity', 'revenue', 'expense'] }).notNull(),
	normalSide: text('normal_side', { enum: ['debit', 'credit'] }).notNull(),
	isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true)
});

export const journalEntries = sqliteTable('journal_entries', {
	id: text('id').primaryKey(),
	entryNo: text('entry_no').notNull().unique(),
	description: text('description').notNull(),
	refType: text('ref_type').notNull().default('manual'),
	refId: text('ref_id'),
	/** set on a reversal: the entry it offsets. A reversal is never edited and never voided. */
	reversesEntryId: text('reverses_entry_id'),
	/** handover idempotency: unique per (ref_type, ref_id) when set (partial index in bootstrap) */
	idempotencyKey: text('idempotency_key'),
	branchId: text('branch_id'),
	memo: text('memo').notNull().default(''),
	postedAt: integer('posted_at').notNull(),
	postedBy: text('posted_by').notNull().default('system'),
	createdAt: integer('created_at').notNull()
});

export const journalLines = sqliteTable('journal_lines', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	entryId: text('entry_id').notNull(),
	accountCode: text('account_code').notNull(),
	debit: integer('debit').notNull().default(0),
	credit: integer('credit').notNull().default(0),
	memo: text('memo').notNull().default(''),
	branchId: text('branch_id'),
	partyType: text('party_type'),
	partyId: text('party_id')
});

export const settlements = sqliteTable('settlements', {
	id: text('id').primaryKey(),
	code: text('code').notNull().unique(),
	merchantId: text('merchant_id').notNull(),
	periodStart: integer('period_start').notNull(),
	periodEnd: integer('period_end').notNull(),
	shipmentCount: integer('shipment_count').notNull(),
	codCollected: integer('cod_collected').notNull(),
	fees: integer('fees').notNull(),
	priorAdjustments: integer('prior_adjustments').notNull().default(0),
	netPayable: integer('net_payable').notNull(),
	status: text('status', { enum: ['draft', 'approved', 'paid'] })
		.notNull()
		.default('draft'),
	journalEntryId: text('journal_entry_id'),
	paidAt: integer('paid_at'),
	createdAt: integer('created_at').notNull()
});

export const settlementLines = sqliteTable('settlement_lines', {
	id: text('id').primaryKey(),
	settlementId: text('settlement_id').notNull(),
	shipmentId: text('shipment_id').notNull(),
	code: text('code').notNull(),
	cod: integer('cod').notNull(),
	fee: integer('fee').notNull(),
	net: integer('net').notNull()
});

/* ------------------------------------------------------------------ */
/* Notifications                                                       */
/* ------------------------------------------------------------------ */

export const notificationTemplates = sqliteTable('notification_templates', {
	key: text('key').primaryKey(),
	name: text('name').notNull(),
	channel: text('channel').notNull(),
	body: text('body').notNull(),
	active: integer('active', { mode: 'boolean' }).notNull().default(true),
	createdAt: integer('created_at').notNull(),
	updatedAt: integer('updated_at').notNull()
});

export const notifications = sqliteTable('notifications', {
	id: text('id').primaryKey(),
	msgId: text('msg_id').notNull().unique(),
	channel: text('channel', { enum: ['sms', 'whatsapp', 'webhook'] }).notNull(),
	recipient: text('recipient').notNull(),
	recipientName: text('recipient_name').notNull().default(''),
	templateKey: text('template_key').notNull(),
	templateName: text('template_name').notNull(),
	shipmentId: text('shipment_id'),
	payload: text('payload', { mode: 'json' }).$type<Record<string, unknown>>(),
	body: text('body').notNull(),
	status: text('status', { enum: ['sent', 'failed', 'pending', 'sending'] })
		.notNull()
		.default('pending'),
	attempts: integer('attempts').notNull().default(0),
	lastError: text('last_error'),
	providerMessageId: text('provider_message_id'),
	nextAttemptAt: integer('next_attempt_at'),
	createdAt: integer('created_at').notNull(),
	sentAt: integer('sent_at'),
	/** when an operator read it in the inbox; null means unread. Nothing else depends on it. */
	readAt: integer('read_at')
});

export const notificationAttempts = sqliteTable('notification_attempts', {
	id: text('id').primaryKey(),
	notificationId: text('notification_id').notNull(),
	attemptNo: integer('attempt_no').notNull(),
	status: text('status', { enum: ['sent', 'failed'] }).notNull(),
	error: text('error'),
	response: text('response').notNull().default(''),
	createdAt: integer('created_at').notNull()
});

/* ------------------------------------------------------------------ */
/* Webhooks & API keys                                                 */
/* ------------------------------------------------------------------ */

export const webhookEndpoints = sqliteTable('webhook_endpoints', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	url: text('url').notNull(),
	secret: text('secret').notNull(),
	events: text('events', { mode: 'json' }).$type<string[]>().notNull(),
	status: text('status', { enum: ['active', 'failing', 'disabled'] })
		.notNull()
		.default('active'),
	createdAt: integer('created_at').notNull(),
	lastDeliveryAt: integer('last_delivery_at')
});

/**
 * Outbound events written in the same batch as the ledger, so a webhook can never be
 * fired around the money: the row exists before anything is sent, and a dispatcher reads it.
 */
export const webhookOutbox = sqliteTable('webhook_outbox', {
	id: text('id').primaryKey(),
	eventType: text('event_type').notNull(),
	shipmentCode: text('shipment_code').notNull().default(''),
	payload: text('payload', { mode: 'json' }).$type<Record<string, unknown>>(),
	state: text('state', { enum: ['pending', 'sending', 'sent', 'failed', 'dead'] })
		.notNull()
		.default('pending'),
	/** set by the dispatcher when it claims a row, so two runs cannot take the same one */
	claimToken: text('claim_token'),
	/** lease expiry for the claim; a crashed dispatcher's rows are reclaimable after this */
	leaseUntil: integer('lease_until'),
	attempts: integer('attempts').notNull().default(0),
	nextAttemptAt: integer('next_attempt_at').notNull(),
	lastResponseCode: integer('last_response_code'),
	lastError: text('last_error').notNull().default(''),
	createdAt: integer('created_at').notNull(),
	updatedAt: integer('updated_at').notNull()
});

export const webhookDeliveries = sqliteTable('webhook_deliveries', {
	id: text('id').primaryKey(),
	deliveryId: text('delivery_id').notNull().unique(),
	/** outbox row this attempt belongs to; also the stable event id receivers dedupe on */
	outboxId: text('outbox_id'),
	endpointId: text('endpoint_id').notNull(),
	eventType: text('event_type').notNull(),
	shipmentCode: text('shipment_code').notNull().default(''),
	payload: text('payload', { mode: 'json' }).$type<Record<string, unknown>>(),
	status: text('status', { enum: ['success', 'failed', 'rate_limited', 'pending'] })
		.notNull()
		.default('pending'),
	responseCode: integer('response_code'),
	durationMs: integer('duration_ms').notNull().default(0),
	note: text('note').notNull().default(''),
	attempt: integer('attempt').notNull().default(1),
	createdAt: integer('created_at').notNull()
});

export const apiKeys = sqliteTable('api_keys', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	prefix: text('prefix').notNull(),
	keyHash: text('key_hash').notNull().unique(),
	scopes: text('scopes', { mode: 'json' }).$type<string[]>().notNull(),
	status: text('status', { enum: ['active', 'revoked'] })
		.notNull()
		.default('active'),
	createdAt: integer('created_at').notNull(),
	lastUsedAt: integer('last_used_at'),
	revokedAt: integer('revoked_at'),
	createdBy: text('created_by').notNull()
});

/* ------------------------------------------------------------------ */
/* Audit & auth helpers                                                */
/* ------------------------------------------------------------------ */

export const auditEvents = sqliteTable('audit_events', {
	id: text('id').primaryKey(),
	eventCode: text('event_code').notNull().unique(),
	category: text('category', { enum: ['shipment', 'money', 'system', 'login'] }).notNull(),
	title: text('title').notNull(),
	pill: text('pill', { enum: ['success', 'info', 'change', 'sensitive', 'failed'] }).notNull(),
	actorName: text('actor_name').notNull(),
	actorRole: text('actor_role').notNull(),
	actorId: text('actor_id'),
	note: text('note').notNull().default(''),
	device: text('device').notNull().default(''),
	ip: text('ip').notNull().default(''),
	beforeJson: text('before_json'),
	afterJson: text('after_json'),
	meta: text('meta', { mode: 'json' }).$type<Record<string, unknown>>(),
	createdAt: integer('created_at').notNull()
});

/** Brute-force guard: 3 failed logins lock the email for 15 minutes. */
export const loginChallenges = sqliteTable('login_challenges', {
	sessionId: text('session_id').primaryKey(),
	/** Better Auth session this challenge gates; hooks require a verified row for the exact session */
	authSessionId: text('auth_session_id'),
	userId: text('user_id').notNull(),
	code: text('code').notNull(),
	expiresAt: integer('expires_at').notNull(),
	verifiedAt: integer('verified_at'),
	createdAt: integer('created_at').notNull()
});

export const loginGuards = sqliteTable('login_guards', {
	email: text('email').primaryKey(),
	failedAttempts: integer('failed_attempts').notNull().default(0),
	lockedUntil: integer('locked_until'),
	updatedAt: integer('updated_at').notNull()
});

export * from './auth.schema';
