<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import { formatDateTime, formatNumber } from '#lib/format.ts';
	const API_SCOPES = [
		'orders:write',
		'shipments:read',
		'shipments:write',
		'quotes:read',
		'notifications:write',
		'webhooks:read',
		'courier:position'
	] as const;
	const SCOPE_LABELS: Record<string, string> = {
		'orders:write': 'إنشاء الطلبات',
		'shipments:read': 'قراءة الشحنات',
		'shipments:write': 'تحديث حالات الشحنات',
		'quotes:read': 'حساب الأسعار',
		'notifications:write': 'إعادة إرسال الإشعارات',
		'webhooks:read': 'قراءة سجل الويبهوك',
		'courier:position': 'تحديث موقع المندوب'
	};

	type FormState = {
		error?: string;
		ok?: boolean;
		message?: string;
		createdKey?: string;
		createdName?: string;
	} | null;
	let { data, form }: Omit<PageProps, 'form'> & { form: FormState } = $props();
	const f = $derived(form);

	const page = $derived(data);
	let filter = $state<'all' | 'active' | 'revoked'>('all');
	const keys = $derived(page.keys.filter((k) => (filter === 'all' ? true : k.status === filter)));

	let createOpen = $state(false);
	let createdKey = $state('');
	let revokeId = $state('');

	$effect(() => {
		if (f?.createdKey) createdKey = f.createdKey;
	});

	const closeCreate = () => {
		return async ({
			result,
			update
		}: {
			result: { type: string };
			update: () => Promise<void>;
		}) => {
			if (result.type === 'success') createOpen = false;
			await update();
		};
	};

	const curlExample = `curl -X POST https://api.nour.iq/v1/shipments \\
  -H "Authorization: Bearer bgd_live_…" \\
  -H "Content-Type: application/json" \\
  -d '{"merchant_id":"mr_rahma","area_id":"ar_krd","recipient_name":"سجى الجبوري","recipient_phone":"01001111100","cod_amount":30000}'`;
</script>

<svelte:head>
	<title>مفاتيح API · شركة النور للتوصيل</title>
</svelte:head>

<AppShell title="مفاتيح API" crumb="النظام · التكامل" active="api-keys">
	<div class="page">
		<div class="phead">
			<div>
				<h2>مفاتيح API</h2>
				<div class="sub">
					مفاتيح الوصول لنظام التجار وتطبيق المندوب · لا يظهر المفتاح كاملا بعد الإنشاء
				</div>
			</div>
			<div class="act">
				<a class="btn" href="#docs">
					<svg
						width="14"
						height="14"
						viewBox="0 0 16 16"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path
							d="M1.8 8S4.2 3.8 8 3.8 14.2 8 14.2 8 11.8 12.2 8 12.2 1.8 8 1.8 8zM8 9.8a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.6z"
						/>
					</svg> التوثيق
				</a>
				<button class="btn pri" type="button" onclick={() => (createOpen = true)}>
					<svg
						width="14"
						height="14"
						viewBox="0 0 16 16"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M8 3.2v9.6M3.2 8h9.6" />
					</svg> مفتاح جديد
				</button>
			</div>
		</div>

		{#if f?.error}
			<div class="banner danger" role="alert" style="margin-bottom:12px"><div>{f.error}</div></div>
		{:else if f?.ok && f?.message}
			<div class="banner ok" role="status" style="margin-bottom:12px"><div>{f.message}</div></div>
		{/if}

		{#if createdKey}
			<div class="banner info" role="status" style="margin-bottom:12px;flex-wrap:wrap;gap:8px">
				<div>
					<b>المفتاح الجديد {f?.createdName ? `«${f.createdName}»` : ''}:</b> انسخه الآن — لن يظهر
					مرة أخرى.
					<div class="copyline" style="margin-top:6px">
						<code>{createdKey}</code>
						<button
							class="btn sm"
							type="button"
							onclick={() => navigator.clipboard?.writeText(createdKey)}
						>
							نسخ
						</button>
					</div>
				</div>
				<button
					class="btn sm close"
					type="button"
					onclick={() => (createdKey = '')}
					aria-label="إخفاء"
				>
					✕
				</button>
			</div>
		{/if}

		<div class="banner info" style="margin-bottom:12px">
			<svg
				width="15"
				height="15"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path
					d="M9.6 2.6a3.8 3.8 0 100 7.6 3.8 3.8 0 000-7.6zM6.9 8.3L2.5 12.7v1.6h1.6l.9-.9v-1.1h1.1l.9-.9V10h.6"
				/>
			</svg>
			<div>
				<b>المفتاح يظهر مرة واحدة عند الإنشاء.</b> احفظه في مدير أسرار. إذا ضاع، أوقف المفتاح وأنشئ غيره
				· لا يمكن استرجاعه.
			</div>
		</div>

		<div class="split">
			<div class="grid" style="gap:12px">
				<section class="card">
					<div class="card-hd">
						<h3>المفاتيح</h3>
						<span class="sub">{formatNumber(page.counts.all)} مفاتيح</span>
						<div class="r">
							<div class="seg">
								<button
									class={filter === 'all' ? 'on' : ''}
									type="button"
									onclick={() => (filter = 'all')}
								>
									الكل
								</button>
								<button
									class={filter === 'active' ? 'on' : ''}
									type="button"
									onclick={() => (filter = 'active')}
								>
									نشط
								</button>
								<button
									class={filter === 'revoked' ? 'on' : ''}
									type="button"
									onclick={() => (filter = 'revoked')}
								>
									معطل
								</button>
							</div>
						</div>
					</div>
					<div class="card-bd flush">
						<table class="tbl">
							<thead>
								<tr>
									<th>الاسم</th><th>المفتاح</th><th>الصلاحيات</th><th>تاريخ الإنشاء</th><th>
										آخر استخدام
									</th><th>الحالة</th><th class="w-act"></th>
								</tr>
							</thead>
							<tbody>
								{#each keys as k (k.id)}
									<tr>
										<td class="b">{k.name}</td>
										<td><span class="code">{k.prefix}••••••••</span></td>
										<td>
											{#each (k.scopes ?? []).slice(0, 2) as s (s)}
												<span class="tag">{SCOPE_LABELS[s] ?? s}</span>
											{/each}
											{(k.scopes ?? []).length > 2 ? ` +${(k.scopes ?? []).length - 2}` : ''}
										</td>
										<td class="muted tiny">{formatDateTime(k.createdAt)}</td>
										<td class="muted tiny">{k.lastUsedAt ? formatDateTime(k.lastUsedAt) : '—'}</td>
										<td>
											<span class="pill {k.status === 'active' ? 'ok' : 'neutral'}">
												{k.status === 'active' ? 'نشط' : 'معطل'}
											</span>
										</td>
										<td>
											{#if k.status === 'active'}
												<button class="btn sm" type="button" onclick={() => (revokeId = k.id)}>
													إلغاء
												</button>
											{/if}
										</td>
									</tr>
								{:else}
									<tr>
										<td colspan="7"><div class="empty">لا توجد مفاتيح في هذا التصنيف.</div></td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>
			</div>

			<div class="grid" style="gap:12px">
				<section class="card" id="docs">
					<div class="card-hd">
						<h3>كيف يستخدم المفتاح</h3>
						<div class="r">
							<button
								class="btn sm"
								type="button"
								aria-label="نسخ"
								onclick={() => navigator.clipboard?.writeText(curlExample)}
							>
								<svg
									width="12"
									height="12"
									viewBox="0 0 16 16"
									fill="none"
									stroke="currentColor"
									stroke-width="1.5"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="M5.6 5.6h7v7h-7zM3.4 10.4V3.4h7" />
								</svg>
							</button>
						</div>
					</div>
					<div class="card-bd">
						<div
							class="mono"
							style="direction:ltr;text-align:left;background:var(--bg-2);border:1px solid var(--line-1);padding:10px 11px;font-size:10.5px;line-height:1.7;color:var(--tx-2);white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%;min-width:0;"
						>
							{curlExample}
						</div>
					</div>
				</section>
				<section class="card">
					<div class="card-hd">
						<h3>صلاحيات بوابة التاجر</h3>
						<div class="r"><span class="tag">{API_SCOPES.length}</span></div>
					</div>
					<div class="card-bd">
						{#each API_SCOPES as s (s)}
							<div class="kv">
								<dt>
									<span class="code">{s}</span>
									<div class="tiny muted">{SCOPE_LABELS[s]}</div>
								</dt>
								<dd style="margin-inline-start:auto">
									{formatNumber(
										page.keys.filter((k) => k.status === 'active' && (k.scopes ?? []).includes(s))
											.length
									)} نشط
								</dd>
							</div>
						{/each}
					</div>
				</section>
				<section class="card">
					<div class="card-hd">
						<h3>منطقة الخطر</h3>
						<div class="r"></div>
					</div>
					<div class="card-bd">
						<div class="tiny muted">
							إلغاء المفتاح يمنع كل الطلبات التي تستخدمه فورا. لا يمكن التراجع.
						</div>
						{#if keys.length > 0}
							<button
								class="btn danger block"
								style="margin-top:10px"
								type="button"
								onclick={() => (revokeId = keys[0].id)}
							>
								إلغاء مفتاح
							</button>
						{/if}
					</div>
				</section>
			</div>
		</div>
	</div>
	<div
		class="foot-note"
		style="padding:0 22px 18px;font-size:11px;color:var(--ink-400);text-align:center"
	>
		كل الأوقات بتوقيت القاهرة · البيانات المعروضة من قاعدة بيانات التشغيل
	</div>
</AppShell>

{#if createOpen}
	<div
		class="modal-backdrop"
		role="presentation"
		onclick={(e) => e.target === e.currentTarget && (createOpen = false)}
	>
		<div class="modal" role="dialog" aria-modal="true" aria-label="مفتاح جديد">
			<div class="modal-hd">
				<h3>مفتاح API جديد</h3>
				<button class="btn sm" type="button" onclick={() => (createOpen = false)}>إغلاق</button>
			</div>
			<form method="POST" action="?/create" use:enhance={closeCreate}>
				<div class="modal-bd">
					<div class="field">
						<label class="lb" for="key-name">اسم المفتاح</label>
						<div class="input">
							<input id="key-name" name="name" required placeholder="نظام صيدلية الرحمة" />
						</div>
					</div>
					<div class="field" style="margin-top:10px">
						<div class="lb">الصلاحيات</div>
						<div class="input" style="display:flex;flex-direction:column;gap:6px;padding:8px 10px">
							{#each API_SCOPES as s (s)}
								<label style="display:flex;align-items:center;gap:8px;font-size:12px">
									<input
										type="checkbox"
										name="scopes"
										value={s}
										checked={s === 'orders:write' || s === 'shipments:read'}
									/>
									<span class="code">{s}</span><span class="muted">{SCOPE_LABELS[s]}</span>
								</label>
							{/each}
						</div>
					</div>
				</div>
				<div class="modal-ft">
					<button class="btn" type="button" onclick={() => (createOpen = false)}>إلغاء</button>
					<button class="btn pri" type="submit">إنشاء المفتاح</button>
				</div>
			</form>
		</div>
	</div>
{/if}

{#if revokeId}
	<div
		class="modal-backdrop"
		role="presentation"
		onclick={(e) => e.target === e.currentTarget && (revokeId = '')}
	>
		<div class="modal" role="dialog" aria-modal="true" aria-label="إلغاء المفتاح">
			<div class="modal-hd">
				<h3>إلغاء المفتاح</h3>
				<button class="btn sm" type="button" onclick={() => (revokeId = '')}>إغلاق</button>
			</div>
			<form
				method="POST"
				action="?/revoke"
				use:enhance={() =>
					async ({ result, update }) => {
						if (result.type === 'success') revokeId = '';
						await update();
					}}
			>
				<div class="modal-bd">
					<p style="margin:0;font-size:12.5px">
						هل تريد إلغاء المفتاح <b>{page.keys.find((k) => k.id === revokeId)?.name ?? ''}</b>؟
						ستفشل كل الطلبات التي تستخدمه فورا.
					</p>
					<input type="hidden" name="id" value={revokeId} />
				</div>
				<div class="modal-ft">
					<button class="btn" type="button" onclick={() => (revokeId = '')}>تراجع</button>
					<button class="btn danger" type="submit">إلغاء المفتاح</button>
				</div>
			</form>
		</div>
	</div>
{/if}

<style>
	/* this page still carries the older card vocabulary; it takes the console edges */
	.page :global(.card),
	.page :global(.btn),
	.page :global(.input),
	.page :global(.seg),
	.page :global(.tag) {
		border-radius: 0;
		box-shadow: none;
	}
	.page :global(.card) {
		background: var(--bg-1);
		border-color: var(--line-1);
	}
</style>
