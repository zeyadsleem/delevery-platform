<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	type Props = { title: string; crumb?: string };

	let { title, crumb = '' }: Props = $props();

	type Shell = {
		name: string;
		title: string;
		initials: string;
		role: string;
		branchName: string;
		counts: { dispatch: number; linehaul: number; notifications: number };
	};

	const shell = $derived((page.data as { shell?: Shell | null }).shell ?? null);
	let searchInput: HTMLInputElement | undefined = $state();

	// theme: a real control with a real effect, remembered across visits
	let theme = $state<'light' | 'dark'>('light');
	$effect(() => {
		theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
	});
	function toggleTheme() {
		const next = theme === 'dark' ? 'light' : 'dark';
		theme = next;
		document.documentElement.dataset.theme = next;
		try {
			localStorage.setItem('theme', next);
		} catch {
			/* private mode: the choice lasts for this visit only */
		}
	}

	function onKeydown(event: KeyboardEvent) {
		if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
			event.preventDefault();
			searchInput?.focus();
		}
	}
</script>

<svelte:window onkeydown={onKeydown} />

<header class="top">
	<div class="ttl">{title}</div>
	<div class="crumb"><i></i><span>{crumb}</span></div>
	<div class="spacer"></div>
	<button
		class="themebtn"
		type="button"
		onclick={toggleTheme}
		aria-pressed={theme === 'dark'}
		aria-label={theme === 'dark' ? 'التبديل إلى المظهر النهاري' : 'التبديل إلى المظهر الليلي'}
		title={theme === 'dark' ? 'نهاري' : 'ليلي'}
	>
		<svg
			width="15"
			height="15"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.6"
			stroke-linecap="round"
		>
			{#if theme === 'dark'}
				<circle cx="12" cy="12" r="4.2" />
				<path
					d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4 17 7M7 17l-1.6 1.6"
				/>
			{:else}
				<path d="M20.5 14.6A8.6 8.6 0 1 1 9.4 3.5a6.9 6.9 0 0 0 11.1 11.1Z" />
			{/if}
		</svg>
	</button>
	<form class="search" action="/admin/search" method="GET" role="search">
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
			<path d="M7.2 2.6a4.6 4.6 0 100 9.2 4.6 4.6 0 000-9.2zM10.7 10.7l2.8 2.8" />
		</svg>
		<input
			bind:this={searchInput}
			type="search"
			name="q"
			placeholder="ابحث بكود الشحنة أو رقم الهاتف"
			aria-label="ابحث بكود الشحنة أو رقم الهاتف"
			autocomplete="off"
		/>
		<kbd>Ctrl K</kbd>
	</form>
	<a class="iconbtn" href={resolve('/admin/notifications')} aria-label="التنبيهات">
		<svg
			class=""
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
				d="M8 2.2a4 4 0 00-4 4v2.9L2.8 11.4h10.4L12 9.1V6.2a4 4 0 00-4-4zM6.4 11.4a1.6 1.6 0 003.2 0"
			/>
		</svg>
		{#if shell && shell.counts.notifications > 0}
			<span class="badge">{shell.counts.notifications}</span>
		{/if}
	</a>
	<div class="who-chip">
		<div class="avatar a2">{shell?.initials ?? '؟'}</div>
		<div>
			<div class="nm">{shell?.name ?? '—'}</div>
			<div class="rl">{shell?.title ?? ''}</div>
		</div>
		<svg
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
</header>
