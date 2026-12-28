const path = require('node:path')

const { getDefaultConfig } = require('expo/metro-config')
const { withUniwindConfig } = require('uniwind/metro')

const config = getDefaultConfig(__dirname)

const shared = path.resolve(__dirname, '../src')

// The app runs the website's own code for everything but drawing: its hooks,
// its rules and its API's types. Its packages still come from here, so the
// two never load two copies of one.
config.watchFolders = [shared]

const here = (file) => ({
	type: 'sourceFile',
	filePath: path.join(__dirname, file),
})

// What shared code imports that only the website has, and what stands in for
// it here.
const standIns = new Map([
	['@/lib/auth/client', here('shims/auth-client.ts')],
	['@/lib/auth/session', here('remote/session.js')],
	['@/lib/pantry/photo', here('remote/photos.js')],
	['@/lib/s3', here('remote/photos.js')],
	['sonner', here('shims/toast.tsx')],
])

const serverModule = /^@\/lib\/([a-z]+)\/server$/

config.resolver.resolveRequest = (context, name, platform) => {
	const fromShared = context.originModulePath.startsWith(shared + path.sep)

	// Shared code names its neighbors by a relative path.
	const alias =
		fromShared && name.startsWith('.')
			? `@/${path.relative(shared, path.resolve(path.dirname(context.originModulePath), name))}`
			: name

	const standIn = standIns.get(alias)

	if (standIn) return standIn

	const server = serverModule.exec(alias)

	if (server) return here(`remote/${server[1]}.js`)

	if (name === '@phosphor-icons/react') name = 'phosphor-react-native'

	const isPackage = !name.startsWith('.') && !name.startsWith('@/')

	return context.resolveRequest(
		fromShared && isPackage
			? { ...context, originModulePath: path.join(__dirname, 'package.json') }
			: context,
		name,
		platform,
	)
}

module.exports = withUniwindConfig(config, {
	cssEntryFile: './global.css',
	dtsFile: './uniwind-types.d.ts',
})
