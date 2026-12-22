<script lang="ts">
	import { AvatarImage as UiAvatarImage } from '@ui-sdk/svelte/avatar';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import type { HTMLImgAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		class: className,
		'data-slot': dataSlot = 'avatar-image',
		...restProps
	}: WithElementRef<HTMLImgAttributes> = $props();
</script>

<UiAvatarImage
	class={cn('aspect-square size-full rounded-full object-cover', className)}
	{...restProps}
>
	{#snippet render({ props })}
		<img {...props} bind:this={ref} data-slot={dataSlot} alt={restProps.alt ?? ''} />
	{/snippet}
</UiAvatarImage>
