<script lang="ts" module>
	import { type VariantProps, tv } from 'tailwind-variants';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

	// وصل tokens: every control is 44px tall, 12px radius, 15px text, 18px icons.
	export const buttonVariants = tv({
		base: "group/button inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-transparent bg-clip-padding text-[15px] font-semibold whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-disabled:pointer-events-none data-disabled:opacity-50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[18px]",
		variants: {
			variant: {
				default: 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90',
				outline:
					'border-input bg-card text-foreground shadow-sm hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground',
				secondary:
					'bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground',
				ghost:
					'hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50',
				destructive:
					'bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40',
				link: 'text-primary underline-offset-4 hover:underline'
			},
			size: {
				default: 'h-11 px-4 has-data-[icon=inline-end]:pe-3 has-data-[icon=inline-start]:ps-3',
				xs: 'h-11 px-2.5 has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2',
				sm: 'h-11 px-3 has-data-[icon=inline-end]:pe-2.5 has-data-[icon=inline-start]:ps-2.5',
				lg: 'h-11 px-5 has-data-[icon=inline-end]:pe-4 has-data-[icon=inline-start]:ps-4',
				icon: 'size-11',
				'icon-xs': 'size-11',
				'icon-sm': 'size-11',
				'icon-lg': 'size-11'
			}
		},
		defaultVariants: {
			variant: 'default',
			size: 'default'
		}
	});

	export type ButtonVariant = VariantProps<typeof buttonVariants>['variant'];
	export type ButtonSize = VariantProps<typeof buttonVariants>['size'];

	export type ButtonProps = WithElementRef<HTMLButtonAttributes> &
		WithElementRef<HTMLAnchorAttributes> & {
			variant?: ButtonVariant;
			size?: ButtonSize;
			pendingAnnouncement?: string;
		};
</script>

<script lang="ts">
	import { Button as UiButton } from '@ui-sdk/svelte/button';

	let {
		class: className,
		variant = 'default',
		size = 'default',
		ref = $bindable(null),
		href = undefined,
		type = 'button',
		disabled,
		onclick,
		pendingAnnouncement = 'جارٍ التنفيذ…',
		'data-slot': dataSlot = 'button',
		children,
		...restProps
	}: ButtonProps = $props();

	const classes = $derived(cn(buttonVariants({ variant, size }), className));
	const handleClick = $derived(
		onclick
			? (event: MouseEvent) =>
					onclick(
						event as MouseEvent & {
							currentTarget: EventTarget & HTMLButtonElement & HTMLAnchorElement;
						}
					)
			: undefined
	);
</script>

{#if href}
	<UiButton
		class={classes}
		disabled={disabled ?? undefined}
		{pendingAnnouncement}
		onclick={handleClick}
		{...restProps}
	>
		{#snippet render({ props: { type: _type, ...props } })}
			<a
				{...props}
				bind:this={ref}
				data-slot={dataSlot}
				data-variant={variant}
				href={disabled ? undefined : href}
				aria-disabled={disabled || undefined}
				role={disabled ? 'link' : undefined}
				tabindex={disabled ? -1 : undefined}
			>
				{@render children?.()}
			</a>
		{/snippet}
	</UiButton>
{:else}
	<UiButton
		type={type ?? 'button'}
		class={classes}
		disabled={disabled ?? undefined}
		{pendingAnnouncement}
		onclick={handleClick}
		{...restProps}
	>
		{#snippet render({ props })}
			<button {...props} bind:this={ref} data-slot={dataSlot} data-variant={variant}>
				{@render children?.()}
			</button>
		{/snippet}
	</UiButton>
{/if}
