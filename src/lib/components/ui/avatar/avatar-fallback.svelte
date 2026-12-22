<script lang="ts">
	import { AvatarFallback as UiAvatarFallback } from '@ui-sdk/svelte/avatar';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import type { HTMLAttributes } from 'svelte/elements';

	type Props = WithElementRef<
		HTMLAttributes<HTMLSpanElement> & {
			delay?: number;
			/** bits-ui name, kept for compatibility */
			delayMs?: number;
		}
	>;

	let {
		ref = $bindable(null),
		class: className,
		delay,
		delayMs,
		'data-slot': dataSlot = 'avatar-fallback',
		children,
		...restProps
	}: Props = $props();
</script>

<UiAvatarFallback
	delay={delay ?? delayMs}
	class={cn(
		'flex size-full items-center justify-center rounded-full bg-muted text-[15px] font-semibold text-muted-foreground group-data-[size=sm]/avatar:text-[14px]',
		className
	)}
	{...restProps}
>
	{#snippet render({ props })}
		<span {...props} bind:this={ref} data-slot={dataSlot}>
			{@render children?.()}
		</span>
	{/snippet}
</UiAvatarFallback>
