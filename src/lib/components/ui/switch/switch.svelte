<script lang="ts">
	import { Switch as UiSwitch, SwitchThumb } from '@ui-sdk/svelte/switch';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	type Props = WithElementRef<
		Omit<HTMLButtonAttributes, 'type' | 'value' | 'checked'> & {
			checked?: boolean;
			defaultChecked?: boolean;
			disabled?: boolean;
			required?: boolean;
			name?: string;
			value?: string;
			size?: 'sm' | 'default';
			onCheckedChange?: (checked: boolean) => void;
		}
	>;

	let {
		ref = $bindable(null),
		class: className,
		checked = $bindable(false),
		defaultChecked,
		disabled,
		required,
		name,
		value,
		form,
		size = 'default',
		onCheckedChange,
		'data-slot': dataSlot = 'switch',
		...restProps
	}: Props = $props();
</script>

<UiSwitch
	bind:checked
	{defaultChecked}
	disabled={disabled ?? undefined}
	required={required ?? undefined}
	{name}
	{value}
	form={form ?? undefined}
	onCheckedChange={(next) => onCheckedChange?.(next === true)}
	class={cn(
		'peer group/switch relative inline-flex shrink-0 cursor-pointer items-center rounded-full border border-input bg-input px-[3px] transition-colors outline-none after:absolute after:-inset-x-1 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-checked:border-primary data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-50 dark:bg-input/80 dark:data-checked:bg-primary',
		size === 'sm' ? 'h-6 w-10' : 'h-7 w-12',
		className
	)}
	{...restProps}
>
	{#snippet render({ props })}
		<button {...props} bind:this={ref} data-slot={dataSlot} data-size={size}>
			<SwitchThumb
				data-slot="switch-thumb"
				class={cn(
					'pointer-events-none block rounded-full bg-background shadow-sm ring-0 transition-transform data-checked:bg-primary-foreground',
					size === 'sm'
						? 'size-4 data-checked:translate-x-4 rtl:data-checked:-translate-x-4'
						: 'size-5 data-checked:translate-x-5 rtl:data-checked:-translate-x-5'
				)}
			/>
		</button>
	{/snippet}
</UiSwitch>
