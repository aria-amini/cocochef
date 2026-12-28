const path = require('node:path')

const { getDefaultConfig } = require('expo/metro-config')
const { withUniwindConfig } = require('uniwind/metro')

const config = getDefaultConfig(__dirname)

const shared = path.resolve(__dirname, '../../packages/shared/src')

// The app runs the same code as the website for everything but drawing: its
// hooks, its rules and its API's types. The packages that code imports still
// come from here, so the app never loads two copies of one.
config.watchFolders = [shared]

const here = (file) => ({
	type: 'sourceFile',
	filePath: path.join(__dirname, file),
})

// What shared code imports from the client it runs in (`@/`), and what answers
// here in place of the website's.
const standIns = new Map([
	['@/lib/auth/client', here('shims/auth-client.ts')],
	['@/lib/auth/session', here('remote/session.js')],
	['@/lib/pantry/photo', here('remote/photos.js')],
	['@/lib/s3', here('remote/photos.js')],
	['sonner', here('shims/toast.tsx')],
])

const serverModule = /^@\/lib\/([a-z]+)\/server$/

const sharedPackage = '@cocochef/shared/'

config.resolver.resolveRequest = (context, name, platform) => {
	const standIn = standIns.get(name)

	if (standIn) return standIn

	const server = serverModule.exec(name)

	if (server) return here(`remote/${server[1]}.js`)

	if (name.startsWith(sharedPackage))
		return context.resolveRequest(
			context,
			path.join(shared, name.slice(sharedPackage.length)),
			platform,
		)

	if (name === '@phosphor-icons/react') name = 'phosphor-react-native'

	const fromShared = context.originModulePath.startsWith(shared + path.sep)

	return context.resolveRequest(
		fromShared && !name.startsWith('.')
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
