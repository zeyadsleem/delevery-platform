<script lang="ts">
	import { Input as UiInput } from '@ui-sdk/svelte/input';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import type { HTMLInputAttributes, HTMLInputTypeAttribute } from 'svelte/elements';

	type InputType = Exclude<HTMLInputTypeAttribute, 'file'>;

	type Props = WithElementRef<
		Omit<HTMLInputAttributes, 'type'> &
			({ type: 'file'; files?: FileList | null } | { type?: InputType; files?: undefined })
	>;

	let {
		ref = $bindable(null),
		value = $bindable(),
		checked = $bindable(),
		type,
		files = $bindable(),
		class: className,
		disabled,
		required,
		readonly,
		defaultValue,
		'data-slot': dataSlot = 'input',
		...restProps
	}: Props = $props();

	// وصل field tokens: 44px tall, 16px radius (rounded-xl), 15px text.
	// layout.css repeats these as --field-h/--field-radius so legacy
	// wrappers, native selects and focus rings match this component.
	const classes = $derived(
		cn(
			'h-11 w-full min-w-0 rounded-xl border border-input bg-card px-3.5 py-2 text-[15px] transition-colors outline-none file:inline-flex file:h-8 file:border-0 file:bg-transparent file:text-[15px] file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40',
			className
		)
	);

	// Types the text control does not model (file/checkbox/radio/range/color)
	// keep the native element below, with the same API. They do not get the
	// text-field chrome: a checkbox is 18px with the brand accent, not a
	// 44px full-width box.
	const nativeClasses = $derived(
		cn(
			type === 'checkbox' || type === 'radio'
				? 'size-[18px] shrink-0 accent-primary'
				: type === 'file'
					? classes
					: 'w-full accent-primary',
			className
		)
	);
	function onValueChange(next: string) {
		// Native bind:value on type=number yields number | null; keep that.
		value = type === 'number' ? (next === '' ? null : Number(next)) : next;
	}
</script>

{#if type === 'file'}
	<input
		bind:this={ref}
		data-slot={dataSlot}
		class={classes}
		type="file"
		{disabled}
		{required}
		{readonly}
		bind:files
		bind:value
		{...restProps}
	/>
{:else if type === 'checkbox'}
	<input
		bind:this={ref}
		data-slot={dataSlot}
		class={nativeClasses}
		type="checkbox"
		{disabled}
		{required}
		{readonly}
		bind:checked
		value={value == null ? undefined : String(value)}
		{...restProps}
	/>
{:else if type === 'radio'}
	<input
		bind:this={ref}
		data-slot={dataSlot}
		class={nativeClasses}
		type="radio"
		{disabled}
		{required}
		{readonly}
		{checked}
		value={value == null ? undefined : String(value)}
		{...restProps}
	/>
{:else if type === 'range'}
	<input
		bind:this={ref}
		data-slot={dataSlot}
		class={nativeClasses}
		type="range"
		{disabled}
		{required}
		{readonly}
		bind:value
		{...restProps}
	/>
{:else if type === 'color'}
	<input
		bind:this={ref}
		data-slot={dataSlot}
		class={nativeClasses}
		type="color"
		{disabled}
		{required}
		{readonly}
		bind:value
		{...restProps}
	/>
{:else}
	<UiInput
		{type}
		disabled={disabled ?? undefined}
		required={required ?? undefined}
		readonly={readonly ?? undefined}
		defaultValue={defaultValue == null ? undefined : String(defaultValue)}
		value={value == null ? undefined : String(value)}
		{onValueChange}
		class={classes}
		{...restProps}
	>
		{#snippet render({ props })}
			<input {...props} bind:this={ref} data-slot={dataSlot} />
		{/snippet}
	</UiInput>
{/if}
