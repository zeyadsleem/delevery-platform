<script lang="ts">
	import AppShell from '#lib/features/shell/AppShell.svelte';
	import { APP_GROUPS } from '#lib/apps.ts';
	import { resolve } from '$app/paths';
	import { Input } from '#lib/components/ui/input/index.js';
	import SearchIcon from '@lucide/svelte/icons/search';

	let query = $state('');
	const groups = $derived(
		APP_GROUPS.map((g) => ({
			...g,
			items: g.items.filter(
				(a) => !query.trim() || a.label.includes(query.trim()) || a.desc.includes(query.trim())
			)
		})).filter((g) => g.items.length > 0)
	);
</script>

<AppShell title="التطبيقات" active="apps">
	<div class="mx-auto w-full max-w-6xl px-4 py-5 md:px-6">
		<div class="relative max-w-md">
			<SearchIcon
				size={18}
				class="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground"
				aria-hidden="true"
			/>
			<Input
				bind:value={query}
				placeholder="ابحث عن تطبيق…"
				class="ps-10"
				aria-label="ابحث عن تطبيق"
			/>
		</div>

		{#each groups as g (g.label)}
			<section class="mt-12 first:mt-8">
				<h2
					class="text-lg leading-relaxed font-extrabold text-foreground"
					style="margin-bottom:16px"
				>
					{g.label}
				</h2>
				<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
					{#each g.items as a (a.key)}
						<a
							href={resolve(a.href)}
							class="group flex flex-col items-center gap-1 rounded-2xl border bg-card p-3.5 text-center shadow-sm transition hover:border-primary hover:shadow"
						>
							<span
								class="mb-1 grid size-10 place-items-center rounded-xl bg-primary text-primary-foreground"
							>
								<a.icon size={20} aria-hidden="true" />
							</span>
							<b class="text-[15px] leading-relaxed">{a.label}</b>
							<small class="text-[13.5px] leading-relaxed text-muted-foreground">{a.desc}</small>
						</a>
					{/each}
				</div>
			</section>
		{:else}
			<p class="mt-10 text-center text-muted-foreground">مفيش تطبيق بالاسم ده.</p>
		{/each}
	</div>
</AppShell>
