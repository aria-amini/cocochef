import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils/ui'

// One button family for every screen: ink for the one primary action, paper
// with a field line for the rest, 12px corners, semibold lowercase labels, and
// the blue focus outline.
const buttonStyles = cva(
	"group/button inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-transparent text-sm font-semibold whitespace-nowrap transition-colors select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
	{
		variants: {
			variant: {
				default: 'bg-foreground text-background hover:bg-foreground/85',
				outline: 'border-input bg-background hover:bg-muted/60',
				// A second choice, or one of a few not picked.
				secondary:
					'bg-secondary text-secondary-foreground hover:bg-secondary/70',
				saved:
					'border-kitchen-eggplant/35 bg-kitchen-eggplant/10 text-kitchen-eggplant hover:bg-kitchen-eggplant/20',
				ghost: 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
				// Most likely too soon, so it's grey, but a tap still asks.
				early: 'bg-muted text-muted-foreground hover:bg-muted/70',
				// Already going: where the cook is, still there to press.
				underway:
					'bg-kitchen-yolk/40 text-foreground border-kitchen-yolk hover:bg-kitchen-yolk/55',
				// Something that could be here and isn't yet: a tap adds it.
				ghosted:
					'border-foreground/30 text-muted-foreground hover:border-foreground/60 hover:text-foreground border-dashed',
				// At the top of a page: on blue on a phone, on paper wide.
				frame:
					'text-frame-foreground hover:bg-frame-foreground/15 focus-visible:outline-frame-foreground md:text-muted-foreground md:hover:bg-muted/60 md:hover:text-foreground md:focus-visible:outline-ring',
				destructive: 'bg-kitchen-tomato/20 hover:bg-kitchen-tomato/30',
			},
			size: {
				default: 'min-h-10 px-4 py-2',
				// An action inside a row, beside the food it acts on.
				sm: 'min-h-9 px-3 py-1',
				// A full finger's reach, for an action that stands on its own.
				lg: 'min-h-11 px-4 py-2',
				// The one thing a page is for.
				xl: 'min-h-14 px-5 py-2 text-lg',
				icon: 'size-10',
				'icon-sm': 'size-8',
				// A full finger's reach, for a mark that stands on its own.
				'icon-lg': 'size-11',
			},
			// In the round dock that floats over a page, round like it.
			docked: {
				true: 'rounded-full',
				false: '',
			},
		},
		compoundVariants: [
			// The dock's one solid action gets more room than the rest.
			{
				docked: true,
				variant: ['default', 'destructive'],
				size: 'default',
				className: 'px-6',
			},
		],
		defaultVariants: {
			variant: 'default',
			size: 'default',
			docked: false,
		},
	},
)

// Merged, so a variant's border color wins over the base's transparent one
// wherever the classes land on a plain element.
function buttonVariants(...args: Parameters<typeof buttonStyles>) {
	return cn(buttonStyles(...args))
}

function Button({
	className,
	variant = 'default',
	size = 'default',
	docked = false,
	...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonStyles>) {
	return (
		<ButtonPrimitive
			data-slot="button"
			data-variant={variant}
			data-size={size}
			className={buttonVariants({ variant, size, docked, className })}
			{...props}
		/>
	)
}

export { Button, buttonVariants }
