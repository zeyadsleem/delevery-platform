<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	type Props = { active?: string };

	let { active = '' }: Props = $props();

	type Shell = {
		name: string;
		title: string;
		initials: string;
		role: string;
		branchName: string;
		counts: { dispatch: number; linehaul: number; notifications: number };
	};

	const shell = $derived((page.data as { shell?: Shell | null }).shell ?? null);
</script>

<aside class="side">
	<div class="side-top">
		<div class="mark">ن</div>
		<div class="who"><b>شركة النور للتوصيل</b><span>لوحة التشغيل</span></div>
	</div>
	<div class="branch-pick">
		<svg
			class=""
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
				d="M2.5 13.5V3.2h6.2v10.3M8.7 7h4.8v6.5M4.4 5.4h1.6M4.4 7.8h1.6M4.4 10.2h1.6M10.6 9h1.2M10.6 11.2h1.2"
			/>
		</svg><span>الفرع: <b>{shell?.branchName ?? '—'}</b></span><svg
			class=""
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
			<path d="M4.2 6.2L8 10l3.8-3.8" />
		</svg>
	</div>
	<nav class="nav">
		<div class="nav-label">التشغيل</div>
		<a class={active === 'dashboard' ? 'on' : ''} href={resolve('/admin')}>
			<svg
				class=""
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path
					d="M2.5 2.5h4.5v4.5h-4.5zM9 2.5h4.5v4.5h-4.5zM2.5 9h4.5v4.5h-4.5zM9 9h4.5v4.5h-4.5z"
				/>
			</svg><span>لوحة التشغيل</span>
		</a><a class={active === 'dispatch' ? 'on' : ''} href={resolve('/admin/dispatch')}>
			<svg
				class=""
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="M2.5 3.5h3v9h-3zM6.5 3.5h3v6h-3zM10.5 3.5h3v7.5h-3z" />
			</svg><span>لوحة التوزيع</span>
			{#if shell && shell.counts.dispatch > 0}<span class="count">
					{shell.counts.dispatch}
				</span>{/if}
		</a><a class={active === 'live-map' ? 'on' : ''} href={resolve('/admin/live')}>
			<svg
				class=""
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path
					d="M8 14.5s4.5-4 4.5-7a4.5 4.5 0 10-9 0c0 3 4.5 7 4.5 7z M8 7.6a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2z"
				/>
			</svg><span>الخريطة المباشرة</span>
		</a><a class={active === 'linehaul' ? 'on' : ''} href={resolve('/admin/linehaul')}>
			<svg
				class=""
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path
					d="M1.5 4.5h7v6.2h-7zM8.5 6.6h2.8l2.2 2.2v1.9h-5zM4 12.6a1.2 1.2 0 100-2.4 1.2 1.2 0 000 2.4zM11.2 12.6a1.2 1.2 0 100-2.4 1.2 1.2 0 000 2.4z"
				/>
			</svg><span>النقل بين الفروع</span>
			{#if shell && shell.counts.linehaul > 0}<span class="count">
					{shell.counts.linehaul}
				</span>{/if}
		</a>
		<div class="nav-label">المال</div>
		<a class={active === 'money' ? 'on' : ''} href={resolve('/admin/money')}>
			<svg
				class=""
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path
					d="M2 4.8h10.5a1.5 1.5 0 011.5 1.5v5.2a1.5 1.5 0 01-1.5 1.5H3.5A1.5 1.5 0 012 11.5zM2 4.8V4a1 1 0 011-1h8M11 9h1.5"
				/>
			</svg><span>الفلوس والقيود</span>
		</a><a class={active === 'reports' ? 'on' : ''} href={resolve('/admin/reports')}>
			<svg
				class=""
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="M2.5 13.5V8M6.2 13.5V4.5M9.8 13.5V6.5M13.5 13.5V2.5" />
			</svg><span>التقارير</span>
		</a>
		<a class={active === 'settlements' ? 'on' : ''} href={resolve('/admin/settlements')}>
			<svg
				class=""
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="M2.5 4.2h11v8.4l-2-1.4-1.7 1.4-1.8-1.4-1.8 1.4-1.7-1.4-2 1.4zM5 6.6h6M5 9h4" />
			</svg><span>التسويات</span>
		</a>
		<a class={active === 'tariffs' ? 'on' : ''} href={resolve('/admin/tariffs')}>
			<svg
				class=""
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="M2.2 8.8V3.2h5.6l6 6-5.6 5.6zM5.2 5.6a.8.8 0 100-1.6.8.8 0 000 1.6z" />
			</svg><span>التعريفات</span>
		</a>
		<div class="nav-label">الشركاء</div>
		<a class={active === 'merchant' ? 'on' : ''} href={resolve('/merchant')}>
			<svg
				class=""
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="M2 6.2L3.2 2.5h9.6L14 6.2M2 6.2h12M2 6.2v7.3h12V6.2M6.4 13.5V9.4h3.2v4.1" />
			</svg><span>واجهة التاجر</span>
		</a><a class={active === 'branch' ? 'on' : ''} href={resolve('/admin/branch')}>
			<svg
				class=""
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path
					d="M2.5 13.5V3.2h6.2v10.3M8.7 7h4.8v6.5M4.4 5.4h1.6M4.4 7.8h1.6M4.4 10.2h1.6M10.6 9h1.2M10.6 11.2h1.2"
				/>
			</svg><span>لوحة الفرع</span>
		</a>
		<div class="nav-label">النظام</div>
		<a class={active === 'notifications' ? 'on' : ''} href={resolve('/admin/notifications')}>
			<svg
				class=""
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path
					d="M8 2.2a4 4 0 00-4 4v2.9L2.8 11.4h10.4L12 9.1V6.2a4 4 0 00-4-4zM6.4 11.4a1.6 1.6 0 003.2 0"
				/>
			</svg><span>صندوق الرسائل</span>
			{#if shell && shell.counts.notifications > 0}<span class="count">
					{shell.counts.notifications}
				</span>{/if}
		</a><a class={active === 'webhooks' ? 'on' : ''} href={resolve('/admin/webhooks')}>
			<svg
				class=""
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path
					d="M6.4 9.6l3.2-3.2M5.2 6.4a2.4 2.4 0 013.4-3.4l1.2 1.2a2.4 2.4 0 010 3.4M10.8 9.6a2.4 2.4 0 01-3.4 3.4l-1.2-1.2a2.4 2.4 0 010-3.4"
				/>
			</svg><span>Webhooks</span>
		</a><a class={active === 'api-keys' ? 'on' : ''} href={resolve('/admin/api-keys')}>
			<svg
				class=""
				width="16"
				height="16"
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
			</svg><span>API Keys</span>
		</a><a class={active === 'audit' ? 'on' : ''} href={resolve('/admin/audit')}>
			<svg
				class=""
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path
					d="M8 1.8l5.2 2v4.4c0 3-2.2 5.2-5.2 6-3-.8-5.2-3-5.2-6V3.8zM5.9 7.9l1.5 1.5 2.8-2.9"
				/>
			</svg><span>سجل العمليات</span>
		</a>
	</nav>
	<div class="side-foot">
		<div class="avatar a1">{shell?.initials ?? '؟'}</div>
		<div>
			<div class="nm">{shell?.name ?? '—'}</div>
			<div class="rl">{shell?.title ?? ''}</div>
		</div>
		<form method="POST" action="/logout" style="margin-inline-start:auto">
			<button class="iconbtn" type="submit" title="خروج" aria-label="تسجيل الخروج">
				<svg
					class=""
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
					<path d="M6 2.5H3.2v11H6M9.6 5.2L12.8 8l-3.2 2.8M12.8 8H6.4" />
				</svg>
			</button>
		</form>
	</div>
</aside>
