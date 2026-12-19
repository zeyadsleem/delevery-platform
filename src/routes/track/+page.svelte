<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>تتبع شحنتك · شركة النور للتوصيل</title>
	<meta
		name="description"
		content="أدخل رمز المتابعة أو رمز الشحنة لمعرفة حالتها ومرحلتها الحالية."
	/>
</svelte:head>

<div class="ptk">
	<header class="ptk-bar">
		<span class="ptk-mark" aria-hidden="true">ن</span>
		<div class="ptk-who">
			<b>شركة النور للتوصيل</b>
			<span>متابعة الشحنة</span>
		</div>
		<a class="ptk-link" href={resolve('/login')}>بوابة التاجر</a>
	</header>

	<main class="ptk-main">
		<div class="ptk-col">
			<div class="ptk-lede">
				<h1>أين شحنتي؟</h1>
				<p>
					أدخل رمز المتابعة المطبوع على الوصل، أو رمز الشحنة الذي أرسله لك التاجر، لتعرف أين وصلت
					وما الخطوة التالية.
				</p>
			</div>

			<form method="GET" action={resolve('/track')} class="ptk-form">
				<label for="q">رمز المتابعة أو رمز الشحنة</label>
				<div class="ptk-row">
					<input
						id="q"
						name="q"
						value={data.q}
						placeholder="EG-000214"
						autocomplete="off"
						autocapitalize="characters"
						spellcheck="false"
						dir="ltr"
						required
					/>
					<button type="submit">تتبع الشحنة</button>
				</div>
				{#if data.notFound}
					<p class="ptk-err" role="alert">
						لم نعثر على شحنة بهذا الرمز. تأكد من كتابته كما هو في الوصل.
					</p>
				{/if}
			</form>

			<dl class="ptk-notes">
				<div>
					<dt>حالة الشحنة فقط</dt>
					<dd>تعرض الصفحة الحالة والمراحل، بلا اسم مندوب وبلا عنوان كامل.</dd>
				</div>
				<div>
					<dt>تتحدث وحدها</dt>
					<dd>لا حاجة لتحديث الصفحة: تتغير مع تغير حالة الشحنة.</dd>
				</div>
				<div>
					<dt>الرابط خاص بك</dt>
					<dd>شارك رمز المتابعة فقط مع من ينتظر الشحنة.</dd>
				</div>
			</dl>
		</div>
	</main>

	<footer class="ptk-foot">
		<span>شركة النور للتوصيل · القاهرة</span>
		<span class="ptk-sep" aria-hidden="true">·</span>
		<span>للاستفسار تواصل مع التاجر</span>
	</footer>
</div>

<style>
	.ptk {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		background: var(--bg);
		color: var(--tx-1);
		font-family: var(--f-ar);
	}

	.ptk-bar {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 16px;
		min-height: 52px;
		background: var(--bg-2);
		border-bottom: 1px solid var(--line-1);
		position: sticky;
		top: 0;
		z-index: 5;
	}
	.ptk-mark {
		width: 26px;
		height: 26px;
		display: grid;
		place-items: center;
		background: var(--accent);
		color: var(--accent-ink);
		font-size: 13px;
		font-weight: 600;
		flex: none;
	}
	.ptk-who {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}
	.ptk-who b {
		font-size: 12.5px;
		font-weight: 600;
	}
	.ptk-who span {
		font-size: 10.5px;
		color: var(--tx-2);
	}
	.ptk-link {
		margin-inline-start: auto;
		font-size: 11px;
		color: var(--tx-2);
		text-decoration: none;
		border-bottom: 1px solid var(--line-2);
		padding-bottom: 1px;
		white-space: nowrap;
	}
	.ptk-link:hover {
		color: var(--tx-1);
		border-color: var(--tx-2);
	}

	.ptk-main {
		flex: 1;
		width: 100%;
		max-width: 640px;
		margin: 0 auto;
		padding: 28px 16px 40px;
	}
	.ptk-col {
		display: flex;
		flex-direction: column;
		gap: 26px;
	}

	.ptk-lede h1 {
		font-size: 21px;
		font-weight: 600;
		line-height: 1.3;
		margin: 0;
	}
	.ptk-lede p {
		margin: 7px 0 0;
		font-size: 13px;
		line-height: 1.75;
		color: var(--tx-2);
		max-width: 46ch;
	}

	.ptk-form {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.ptk-form label {
		font-size: 11px;
		color: var(--tx-2);
	}
	.ptk-row {
		display: flex;
		gap: 8px;
	}
	.ptk-row input {
		flex: 1;
		min-width: 0;
		height: 42px;
		padding: 0 12px;
		background: var(--bg-2);
		border: 1px solid var(--line-2);
		color: var(--tx-1);
		font-family: var(--f-mono);
		font-size: 13px;
		letter-spacing: 0.06em;
		direction: ltr;
		text-align: start;
	}
	.ptk-row input::placeholder {
		color: var(--tx-2);
		letter-spacing: 0;
	}
	.ptk-row input:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 1px;
		border-color: var(--line-3);
	}
	.ptk-row button {
		height: 42px;
		padding: 0 18px;
		border: 1px solid var(--accent);
		background: var(--accent);
		color: var(--accent-ink);
		font-family: inherit;
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
		flex: none;
	}
	.ptk-row button:hover {
		filter: brightness(1.06);
	}
	.ptk-row button:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.ptk-err {
		margin: 2px 0 0;
		padding: 9px 12px;
		border: 1px solid var(--st-fail);
		border-inline-start-width: 3px;
		background: var(--bg-2);
		color: var(--st-fail-tx);
		font-size: 12px;
		line-height: 1.6;
	}

	.ptk-notes {
		margin: 0;
		border-top: 1px solid var(--line-1);
	}
	.ptk-notes > div {
		display: grid;
		grid-template-columns: 132px minmax(0, 1fr);
		gap: 12px;
		padding: 10px 0;
		border-bottom: 1px solid var(--line-1);
	}
	.ptk-notes dt {
		font-size: 11.5px;
	}
	.ptk-notes dd {
		margin: 0;
		font-size: 12px;
		line-height: 1.7;
		color: var(--tx-2);
	}

	.ptk-sep {
		color: var(--tx-3);
	}
	.ptk-foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding: 14px 16px calc(18px + env(safe-area-inset-bottom));
		border-top: 1px solid var(--line-1);
		font-size: 10.5px;
		color: var(--tx-2);
	}

	@media (max-width: 560px) {
		.ptk-main {
			padding: 22px 16px 32px;
		}
		.ptk-lede h1 {
			font-size: 19px;
		}
		.ptk-row {
			flex-direction: column;
		}
		.ptk-row button {
			width: 100%;
		}
		.ptk-notes > div {
			grid-template-columns: 1fr;
			gap: 3px;
		}
	}
</style>
