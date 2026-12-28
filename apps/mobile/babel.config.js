const icons = new Set(['phosphor-react-native', '@phosphor-icons/react'])

// Each icon from its own file: the package's index is every icon there is,
// and Metro bundles all of what it reaches.
const oneIconEach = ({ types: t }) => ({
	visitor: {
		ImportDeclaration(path) {
			if (!icons.has(path.node.source.value)) return

			const wanted = path.node.specifiers.filter(
				(each) => path.node.importKind !== 'type' && each.importKind !== 'type',
			)

			path.replaceWithMultiple(
				wanted.map((each) =>
					t.importDeclaration(
						[each],
						t.stringLiteral(
							`phosphor-react-native/src/icons/${each.imported.name.replace(/Icon$/, '')}`,
						),
					),
				),
			)
		},
	},
})

module.exports = (api) => {
	api.cache(true)

	return { presets: ['babel-preset-expo'], plugins: [oneIconEach] }
}
