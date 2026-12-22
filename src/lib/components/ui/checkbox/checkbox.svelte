<script lang="ts">
	import { Checkbox as UiCheckbox, CheckboxIndicator } from '@ui-sdk/svelte/checkbox';
	import MinusIcon from '@lucide/svelte/icons/minus';
	import CheckIcon from '@lucide/svelte/icons/check';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	type Props = WithElementRef<
		Omit<HTMLButtonAttributes, 'type' | 'value' | 'checked'> & {
			checked?: boolean;
			indeterminate?: boolean;
			disabled?: boolean;
			required?: boolean;
			name?: string;
			value?: string;
			onCheckedChange?: (checked: boolean) => void;
			onIndeterminateChange?: (indeterminate: boolean) => void;
		}
	>;

	let {
		ref = $bindable(null),
		checked = $bindable(false),
		indeterminate = $bindable(false),
		class: className,
		disabled,
		required,
		name,
		value,
		form,
		onCheckedChange,
		onIndeterminateChange,
		'data-slot': dataSlot = 'checkbox',
		...restProps
	}: Props = $props();

	const state = $derived(indeterminate ? 'indeterminate' : checked);

	function onChange(next: boolean | 'indeterminate') {
		checked = next === true;
		indeterminate = next === 'indeterminate';
		onCheckedChange?.(checked);
		onIndeterminateChange?.(indeterminate);
	}
</script>

<UiCheckbox
	checked={state}
	disabled={disabled ?? undefined}
	required={required ?? undefined}
	{name}
	{value}
	form={form ?? undefined}
	onCheckedChange={onChange}
	class={cn(
		'peer relative flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md border border-input bg-card text-transparent transition-colors outline-none after:absolute after:-inset-3 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground data-disabled:cursor-not-allowed data-disabled:opacity-50 data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-foreground dark:bg-input/30 dark:data-checked:bg-primary dark:data-indeterminate:bg-primary',
		className
	)}
	{...restProps}
>
	{#snippet render({ props })}
		<button {...props} bind:this={ref} data-slot={dataSlot}>
			<CheckboxIndicator
				data-slot="checkbox-indicator"
				class="grid place-content-center text-current [&>svg]:size-3.5"
			>
				{#if indeterminate}
					<MinusIcon aria-hidden="true" />
				{:else}
					<CheckIcon aria-hidden="true" />
				{/if}
			</CheckboxIndicator>
		</button>
	{/snippet}
</UiCheckbox>
