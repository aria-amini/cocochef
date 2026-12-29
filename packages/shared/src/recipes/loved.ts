// How the finder can order what it finds besides by match: the most loved
// first (stars weighed by how many gave them), the most rated first, whatever
// they gave, or the ones gaining ratings fastest.
export const recipeSorts = ['loved', 'votes', 'rising'] as const

export type RecipeSort = (typeof recipeSorts)[number]

export const sortNames: Record<RecipeSort, string> = {
	loved: 'rating',
	votes: 'votes',
	rising: 'popular now',
}
