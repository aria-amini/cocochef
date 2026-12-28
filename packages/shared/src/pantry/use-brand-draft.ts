import { useEffect, useRef, useState } from 'react'

import { useBrands } from './use-brands'

// The brand being typed for a food, kept once it's committed. It follows the
// brand it was given, so one that couldn't be saved goes back to what it was,
// and can be tried again.
export function useBrandDraft(
	food: string,
	brand: string | null,
	onBrand: (brand: string | null) => void,
) {
	const [draft, setDraft] = useState(brand ?? '')
	const kept = useRef(brand)
	const { offered, use } = useBrands(food)

	useEffect(() => {
		const before = kept.current ?? ''

		if (brand === kept.current) return
		kept.current = brand
		// Not while another is being typed.
		setDraft((now) => (now.trim() === before ? (brand ?? '') : now))
	}, [brand])

	function commit(value = draft) {
		const next = value.trim() || null

		if (next === kept.current) return
		kept.current = next
		onBrand(next)

		if (next) use(next)
	}

	return { draft, setDraft, offered, commit }
}
