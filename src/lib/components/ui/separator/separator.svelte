<script lang="ts">
	import { Separator as UiSeparator } from '@ui-sdk/svelte/separator';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import type { HTMLAttributes } from 'svelte/elements';

	type Props = WithElementRef<
		HTMLAttributes<HTMLDivElement> & {
			orientation?: 'horizontal' | 'vertical';
			decorative?: boolean;
		}
	>;

	let {
		ref = $bindable(null),
		class: className,
		orientation = 'horizontal',
		decorative,
		'data-slot': dataSlot = 'separator',
		...restProps
	}: Props = $props();
</script>

<UiSeparator
	{orientation}
	{decorative}
	class={cn(
		'shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-px data-[orientation=vertical]:self-stretch',
		className
	)}
	{...restProps}
>
	{#snippet render({ props })}
		<div {...props} bind:this={ref} data-slot={dataSlot}></div>
	{/snippet}
</UiSeparator>
