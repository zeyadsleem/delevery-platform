<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>تتبع شحنتك · شركة النور للتوصيل</title>
</svelte:head>

<div class="phone-stage">
	<div class="phone" style="background:#F4F0E8">
		<div class="ph-status">
			<span>9:41</span>
			<span class="r">
				<span class="mono" style="font-size:10px">4G</span>
				<svg
					width="17"
					height="10"
					viewBox="0 0 17 10"
					fill="none"
					stroke="currentColor"
					stroke-width="1.2"
					aria-hidden="true"
				>
					<rect x="0.6" y="0.6" width="13" height="8.8" rx="2.4" /><rect
						x="2"
						y="2"
						width="9.5"
						height="6"
						rx="1.4"
						fill="currentColor"
						stroke="none"
					/><path d="M15.4 3.6v2.8" />
				</svg>
			</span>
		</div>

		<div class="ph-head" style="padding-top:0">
			<div class="mark" style="width:30px;height:30px;border-radius:9px;font-size:14px">ن</div>
			<div style="min-width:0">
				<div class="b" style="font-size:13px">شركة النور للتوصيل</div>
				<div class="tiny muted">تتبع شحنتك</div>
			</div>
			<a
				href={resolve('/login')}
				class="tiny"
				style="margin-inline-start:auto;color:var(--primary);font-weight:600"
			>
				بوابة التاجر
			</a>
		</div>

		<div class="ph-body">
			<div class="ph-card" style="padding:20px 16px">
				<div class="b" style="font-size:16px">أين شحنتي؟</div>
				<div style="font-size:12.5px;color:var(--ink-500);margin-top:5px;line-height:1.7">
					أدخل رمز المتابعة المطبوع على الوصل، أو رمز الشحنة الذي أرسله لك التاجر، لمعرفة حالتها
					لحظة بلحظة.
				</div>
				<form method="GET" action={resolve('/track')} style="margin-top:14px">
					<label class="field" style="margin:0">
						<span class="lb">رمز المتابعة أو رمز الشحنة</span>
						<div class="input">
							<input
								type="text"
								name="q"
								value={data.q}
								placeholder="مثال: 2YH3U-ZVAY أو EG-000214"
								autocomplete="off"
								autocapitalize="characters"
								spellcheck="false"
								dir="ltr"
								required
							/>
						</div>
					</label>
					{#if data.notFound}
						<div class="banner danger" role="alert" style="margin:10px 0 0">
							لم نعثر على شحنة بهذا الرمز. تأكد من كتابته كما هو في الوصل.
						</div>
					{/if}
					<button
						type="submit"
						class="btn pri"
						style="width:100%;margin-top:12px;justify-content:center"
					>
						تتبع الشحنة
					</button>
				</form>
			</div>

			<div class="ph-card" style="background:var(--surface-2)">
				<div class="b" style="font-size:12.5px">ماذا تعرض صفحة المتابعة؟</div>
				<ul style="margin-top:7px;display:flex;flex-direction:column;gap:6px">
					<li style="font-size:12px;color:var(--ink-600);line-height:1.6">
						حالة الشحنة الحالية ومراحل رحلتها فقط.
					</li>
					<li style="font-size:12px;color:var(--ink-600);line-height:1.6">
						بلا اسم مندوب، بلا هاتف، وبلا عنوان كامل حفاظا على خصوصيتك.
					</li>
					<li style="font-size:12px;color:var(--ink-600);line-height:1.6">
						تتحدث الصفحة تلقائيا عند تغير حالة الشحنة.
					</li>
				</ul>
			</div>

			<div
				style="font-size:10.5px;color:var(--ink-400);text-align:center;line-height:1.7;padding:2px 8px 6px"
			>
				شركة النور للتوصيل · القاهرة<br />
				للاستفسار: <span class="code" style="color:var(--ink-600)">0780 000 0000</span>
			</div>
		</div>
	</div>
</div>
