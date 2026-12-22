<script lang="ts">
	import { Textarea as UiTextarea } from '@ui-sdk/svelte/textarea';
	import { cn, type WithElementRef, type WithoutChildren } from '#lib/utils.js';
	import type { HTMLTextareaAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		value = $bindable(),
		class: className,
		disabled,
		required,
		readonly,
		defaultValue,
		'data-slot': dataSlot = 'textarea',
		...restProps
	}: WithoutChildren<WithElementRef<HTMLTextareaAttributes>> = $props();
</script>

<UiTextarea
	disabled={disabled ?? undefined}
	required={required ?? undefined}
	readonly={readonly ?? undefined}
	defaultValue={defaultValue == null ? undefined : String(defaultValue)}
	value={value == null ? undefined : String(value)}
	onValueChange={(next) => (value = next)}
	class={cn(
		'flex field-sizing-content min-h-11 w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-[15px] transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40',
		className
	)}
	{...restProps}
>
	{#snippet render({ props })}
		<textarea {...props} bind:this={ref} data-slot={dataSlot}
			>{value ?? defaultValue ?? ''}</textarea
		>
	{/snippet}
</UiTextarea>
