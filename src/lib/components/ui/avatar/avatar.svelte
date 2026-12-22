<script lang="ts">
	import { Avatar as UiAvatar } from '@ui-sdk/svelte/avatar';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import type { HTMLAttributes } from 'svelte/elements';

	export type AvatarLoadingStatus = 'loading' | 'loaded' | 'error';

	type Props = WithElementRef<
		HTMLAttributes<HTMLSpanElement> & {
			loadingStatus?: AvatarLoadingStatus;
			size?: 'default' | 'sm' | 'lg';
			onLoadingStatusChange?: (status: AvatarLoadingStatus) => void;
		}
	>;

	let {
		ref = $bindable(null),
		loadingStatus = $bindable('loading'),
		size = 'default',
		class: className,
		onLoadingStatusChange,
		'data-slot': dataSlot = 'avatar',
		children,
		...restProps
	}: Props = $props();
</script>

<UiAvatar
	onLoadingStatusChange={(status) => {
		if (status === 'idle') return;
		loadingStatus = status;
		onLoadingStatusChange?.(status);
	}}
	class={cn(
		'group/avatar relative flex size-11 shrink-0 overflow-hidden rounded-full bg-muted select-none data-[size=lg]:size-14 data-[size=sm]:size-9',
		className
	)}
	{...restProps}
>
	{#snippet render({ props })}
		<span {...props} bind:this={ref} data-slot={dataSlot} data-size={size}>
			{@render children?.()}
		</span>
	{/snippet}
</UiAvatar>
