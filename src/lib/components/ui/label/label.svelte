<script lang="ts">
	import { Label as UiLabel } from '@ui-sdk/svelte/label';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import type { HTMLLabelAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		class: className,
		'data-slot': dataSlot = 'label',
		children,
		...restProps
	}: WithElementRef<HTMLLabelAttributes, HTMLLabelElement> = $props();
</script>

<UiLabel
	class={cn(
		'flex items-center gap-2 text-[14px] leading-snug font-semibold select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 [&_svg]:size-[18px] [&_svg]:shrink-0',
		className
	)}
	{...restProps}
>
	{#snippet render({ props })}
		<label {...props} bind:this={ref} data-slot={dataSlot}>
			{@render children?.()}
		</label>
	{/snippet}
</UiLabel>
