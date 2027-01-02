import {
	exportTo,
	useRecipeTransfer,
} from '@cocochef/shared/recipes/use-transfer'
import {
	CaretDownIcon,
	DownloadSimpleIcon,
	UploadSimpleIcon,
} from '@phosphor-icons/react'
import { useRouter } from '@tanstack/react-router'
import { toast } from 'sonner'

import {
	SettingsGroup,
	settingsActionClassName,
	settingsRowClassName,
} from '@/components/settings-group'
import { cn } from '@/lib/utils/ui'

function download(text: string, filename: string) {
	const url = URL.createObjectURL(
		new Blob([text], { type: 'application/json' }),
	)

	const link = document.createElement('a')

	link.href = url
	link.download = filename
	document.body.append(link)
	link.click()
	link.remove()
	URL.revokeObjectURL(url)
}

// Saves one recipe as a file that another cocochef can import, notes and all.
export const exportRecipe = (recipe: { id: string; title: string }) =>
	exportTo(download, recipe).catch(() =>
		toast.error("couldn't export that — try again"),
	)

// All of your recipes out as a file, and a file back in.
export function RecipeTransfer() {
	const router = useRouter()

	const { busy, result, exportAll, importFile } = useRecipeTransfer(
		download,
		() => router.invalidate(),
	)

	// Rarely needed, so it waits folded at the foot of settings.
	return (
		<details className="group">
			<summary className="flex cursor-pointer list-none items-center gap-1.5 px-1 text-sm font-bold [&::-webkit-details-marker]:hidden">
				advanced
				<CaretDownIcon
					size={14}
					weight="bold"
					aria-hidden
					className="transition-transform group-open:rotate-180"
				/>
			</summary>
			<div className="mt-2">
				<SettingsGroup hint="a file of all your recipes, to bring into another account. cooking history stays behind.">
					<button
						type="button"
						disabled={busy !== undefined}
						onClick={() => void exportAll()}
						className={settingsActionClassName}
					>
						<span className="flex-1">
							{busy === 'export' ? 'exporting…' : 'export all recipes'}
						</span>
						<DownloadSimpleIcon size={16} weight="bold" aria-hidden />
					</button>
					<label
						className={cn(
							settingsActionClassName,
							'focus-within:bg-kitchen-yolk/20',
							busy !== undefined && 'pointer-events-none opacity-50',
						)}
					>
						<span className="flex-1">
							{busy === 'import' ? 'importing…' : 'import recipes'}
						</span>
						<UploadSimpleIcon size={16} weight="bold" aria-hidden />
						<input
							type="file"
							accept="application/json,.json"
							aria-label="recipe file"
							disabled={busy !== undefined}
							className="sr-only"
							onChange={(event) => {
								const file = event.target.files?.[0]

								event.target.value = ''

								if (file) void importFile(file)
							}}
						/>
					</label>
					{result ? (
						<output
							className={cn(
								settingsRowClassName,
								'text-sm',
								result.failed && 'font-semibold',
							)}
							role={result.failed ? 'alert' : undefined}
						>
							{result.text}
						</output>
					) : null}
				</SettingsGroup>
			</div>
		</details>
	)
}
