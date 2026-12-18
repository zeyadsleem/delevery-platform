CREATE TABLE `accounts` (
	`code` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`normal_side` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `api_keys` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`prefix` text NOT NULL,
	`key_hash` text NOT NULL,
	`scopes` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`last_used_at` integer,
	`revoked_at` integer,
	`created_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `api_keys_key_hash_unique` ON `api_keys` (`key_hash`);--> statement-breakpoint
CREATE TABLE `areas` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`city` text NOT NULL,
	`branch_id` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL
);
--> statement-breakpoint
CREATE TABLE `audit_events` (
	`id` text PRIMARY KEY NOT NULL,
	`event_code` text NOT NULL,
	`category` text NOT NULL,
	`title` text NOT NULL,
	`pill` text NOT NULL,
	`actor_name` text NOT NULL,
	`actor_role` text NOT NULL,
	`actor_id` text,
	`note` text DEFAULT '' NOT NULL,
	`device` text DEFAULT '' NOT NULL,
	`ip` text DEFAULT '' NOT NULL,
	`before_json` text,
	`after_json` text,
	`meta` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `audit_events_event_code_unique` ON `audit_events` (`event_code`);--> statement-breakpoint
CREATE TABLE `branches` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`city` text NOT NULL,
	`manager_name` text NOT NULL,
	`phone` text NOT NULL,
	`address` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `couriers` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`branch_id` text NOT NULL,
	`vehicle` text NOT NULL,
	`capacity` integer DEFAULT 35 NOT NULL,
	`status` text DEFAULT 'available' NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`zone` text NOT NULL,
	`last_ping_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `couriers_code_unique` ON `couriers` (`code`);--> statement-breakpoint
CREATE TABLE `journal_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`entry_no` text NOT NULL,
	`description` text NOT NULL,
	`ref_type` text DEFAULT 'manual' NOT NULL,
	`ref_id` text,
	`branch_id` text,
	`memo` text DEFAULT '' NOT NULL,
	`posted_at` integer NOT NULL,
	`posted_by` text DEFAULT 'system' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `journal_entries_entry_no_unique` ON `journal_entries` (`entry_no`);--> statement-breakpoint
CREATE TABLE `journal_lines` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entry_id` text NOT NULL,
	`account_code` text NOT NULL,
	`debit` integer DEFAULT 0 NOT NULL,
	`credit` integer DEFAULT 0 NOT NULL,
	`memo` text DEFAULT '' NOT NULL,
	`branch_id` text,
	`party_type` text,
	`party_id` text
);
--> statement-breakpoint
CREATE TABLE `linehaul_events` (
	`id` text PRIMARY KEY NOT NULL,
	`linehaul_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`actor_name` text DEFAULT '' NOT NULL,
	`occurred_at` integer
);
--> statement-breakpoint
CREATE TABLE `linehaul_shipments` (
	`linehaul_id` text NOT NULL,
	`shipment_id` text NOT NULL,
	`loaded` integer DEFAULT false NOT NULL,
	`loaded_at` integer,
	`loaded_by` text,
	PRIMARY KEY(`linehaul_id`, `shipment_id`)
);
--> statement-breakpoint
CREATE TABLE `linehauls` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`origin_branch_id` text NOT NULL,
	`dest_branch_id` text NOT NULL,
	`truck_plate` text NOT NULL,
	`truck_make` text NOT NULL,
	`driver_name` text NOT NULL,
	`seal_no` text NOT NULL,
	`status` text DEFAULT 'loading' NOT NULL,
	`capacity` integer DEFAULT 90 NOT NULL,
	`departed_at` integer,
	`expected_arrival_at` integer NOT NULL,
	`arrived_at` integer,
	`closed_at` integer,
	`created_by_name` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `linehauls_code_unique` ON `linehauls` (`code`);--> statement-breakpoint
CREATE TABLE `login_challenges` (
	`session_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`code` text NOT NULL,
	`expires_at` integer NOT NULL,
	`verified_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `login_guards` (
	`email` text PRIMARY KEY NOT NULL,
	`failed_attempts` integer DEFAULT 0 NOT NULL,
	`locked_until` integer,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `merchants` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`contact_name` text NOT NULL,
	`phone` text NOT NULL,
	`email` text NOT NULL,
	`branch_id` text NOT NULL,
	`credit_limit` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `merchants_code_unique` ON `merchants` (`code`);--> statement-breakpoint
CREATE TABLE `notification_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`notification_id` text NOT NULL,
	`attempt_no` integer NOT NULL,
	`status` text NOT NULL,
	`error` text,
	`response` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `notification_templates` (
	`key` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`channel` text NOT NULL,
	`body` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`msg_id` text NOT NULL,
	`channel` text NOT NULL,
	`recipient` text NOT NULL,
	`recipient_name` text DEFAULT '' NOT NULL,
	`template_key` text NOT NULL,
	`template_name` text NOT NULL,
	`shipment_id` text,
	`payload` text,
	`body` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`provider_message_id` text,
	`next_attempt_at` integer,
	`created_at` integer NOT NULL,
	`sent_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notifications_msg_id_unique` ON `notifications` (`msg_id`);--> statement-breakpoint
CREATE TABLE `pickup_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`merchant_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`shipment_count` integer NOT NULL,
	`area` text NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`window_start` integer NOT NULL,
	`window_end` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`display_name` text NOT NULL,
	`title` text NOT NULL,
	`branch_id` text,
	`courier_id` text,
	`merchant_id` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `profiles_user_id_unique` ON `profiles` (`user_id`);--> statement-breakpoint
CREATE TABLE `rate_cards` (
	`id` text PRIMARY KEY NOT NULL,
	`area_id` text NOT NULL,
	`base_fee` integer NOT NULL,
	`cod_fee_bps` integer DEFAULT 0 NOT NULL,
	`return_fee` integer DEFAULT 0 NOT NULL,
	`weight_included_g` integer DEFAULT 1000 NOT NULL,
	`extra_kg_fee` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rate_cards_area_id_unique` ON `rate_cards` (`area_id`);--> statement-breakpoint
CREATE TABLE `settlement_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`settlement_id` text NOT NULL,
	`shipment_id` text NOT NULL,
	`code` text NOT NULL,
	`cod` integer NOT NULL,
	`fee` integer NOT NULL,
	`net` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settlements` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`merchant_id` text NOT NULL,
	`period_start` integer NOT NULL,
	`period_end` integer NOT NULL,
	`shipment_count` integer NOT NULL,
	`cod_collected` integer NOT NULL,
	`fees` integer NOT NULL,
	`prior_adjustments` integer DEFAULT 0 NOT NULL,
	`net_payable` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`journal_entry_id` text,
	`paid_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `settlements_code_unique` ON `settlements` (`code`);--> statement-breakpoint
CREATE TABLE `shipment_events` (
	`id` text PRIMARY KEY NOT NULL,
	`shipment_id` text NOT NULL,
	`type` text NOT NULL,
	`from_status` text,
	`to_status` text,
	`actor_id` text,
	`actor_name` text DEFAULT 'system' NOT NULL,
	`actor_role` text DEFAULT 'system' NOT NULL,
	`branch_id` text,
	`courier_id` text,
	`note` text DEFAULT '' NOT NULL,
	`payload` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `shipments` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`tracking_token` text NOT NULL,
	`merchant_id` text NOT NULL,
	`order_ref` text DEFAULT '' NOT NULL,
	`branch_id` text NOT NULL,
	`dest_branch_id` text NOT NULL,
	`area_id` text NOT NULL,
	`recipient_name` text NOT NULL,
	`recipient_phone` text NOT NULL,
	`recipient_address` text NOT NULL,
	`cod_amount` integer DEFAULT 0 NOT NULL,
	`delivery_fee` integer DEFAULT 0 NOT NULL,
	`cod_fee` integer DEFAULT 0 NOT NULL,
	`return_fee` integer DEFAULT 0 NOT NULL,
	`total_fee` integer DEFAULT 0 NOT NULL,
	`weight_grams` integer DEFAULT 500 NOT NULL,
	`status` text DEFAULT 'registered' NOT NULL,
	`assigned_courier_id` text,
	`linehaul_id` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`failure_reason` text,
	`idempotency_key` text,
	`created_by` text DEFAULT 'system' NOT NULL,
	`created_at` integer NOT NULL,
	`picked_up_at` integer,
	`delivered_at` integer,
	`status_changed_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shipments_code_unique` ON `shipments` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `shipments_tracking_token_unique` ON `shipments` (`tracking_token`);--> statement-breakpoint
CREATE TABLE `webhook_deliveries` (
	`id` text PRIMARY KEY NOT NULL,
	`delivery_id` text NOT NULL,
	`endpoint_id` text NOT NULL,
	`event_type` text NOT NULL,
	`shipment_code` text DEFAULT '' NOT NULL,
	`payload` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`response_code` integer,
	`duration_ms` integer DEFAULT 0 NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`attempt` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `webhook_deliveries_delivery_id_unique` ON `webhook_deliveries` (`delivery_id`);--> statement-breakpoint
CREATE TABLE `webhook_endpoints` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`url` text NOT NULL,
	`secret` text NOT NULL,
	`events` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`last_delivery_at` integer
);
--> statement-breakpoint
CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_userId_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_userId_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);