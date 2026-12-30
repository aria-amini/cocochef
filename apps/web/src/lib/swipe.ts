import type { PanInfo } from 'framer-motion'

// How far a row slides left before letting go takes it off its list.
const swipeAway = 96

// Whether a row let go of here is on its way out: slid far enough, or flicked
// hard enough to get there.
export const swipedAway = ({ offset, velocity }: PanInfo) =>
	offset.x + Math.min(0, velocity.x) * 0.2 < -swipeAway
