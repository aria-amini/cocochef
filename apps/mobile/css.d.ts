// The app's styles, which Metro turns into Uniwind's.
declare module '*.css'

// The website's server code reads some files as text. Only its types are
// used here.
declare module '*?raw' {
	const text: string
	export default text
}
