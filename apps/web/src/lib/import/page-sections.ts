import { formatIngredientHeading } from '@cocochef/shared/recipes/ingredient-line'
import { formatSubStep } from '@cocochef/shared/recipes/step-groups'
import {
	type ChildNode,
	DomHandler,
	type Element,
	isTag,
	isText,
} from 'domhandler'
import { DomUtils, Parser } from 'htmlparser2'

import { tidyText } from './text'

// Some publishers (Webflow sites among them) give JSON-LD with no ingredients
// or steps, and write the recipe only on the page: an "Ingredients" and a
// "Directions" heading, each followed by lists under short labels.

const ingredientsTitle = /^ingredients?$/i

const directionsTitle =
	/^(?:directions?|instructions?|method|steps?|preparation)$/i

const notesTitle = /^(?:notes?|tips?|chef['’]?s notes?)$/i

const headingName = /^h[1-6]$/

const isList = (name: string) => name === 'ul' || name === 'ol'

const isBold = (name: string) => name === 'strong' || name === 'b'

// Never part of a recipe, so its section ends here.
const isOutside = (name: string) =>
	['form', 'footer', 'nav', 'aside'].includes(name)

const withoutColon = (text: string) => text.replace(/:$/, '').trim()

// Browsers nest no deeper than this. The parser slows with depth, so a page
// built to go on nesting would hold up the server.
const maxDepth = 512

class PageHandler extends DomHandler {
	override onopentag(name: string, attribs: Record<string, string>) {
		if (this.tagStack.length > maxDepth) throw new Error('page nests too deep')
		super.onopentag(name, attribs)
	}
}

function pageHeadings(html: string) {
	const page = new PageHandler()

	try {
		new Parser(page).end(html)
	} catch {
		return []
	}

	return DomUtils.getElementsByTagName(
		(name) => headingName.test(name),
		page.dom,
	).filter((heading) => !inMenu(heading))
}

// In a menu or a footer, which may share a recipe's headings. Not in a form:
// some sites wrap the whole page in one.
function inMenu(element: Element) {
	for (let node = element.parent; node; node = node.parent)
		if (isTag(node) && node.name !== 'form' && isOutside(node.name)) return true

	return false
}

// What an element says, leaving out the elements `skip` names.
function textOf(
	element: Element,
	skip: (name: string) => boolean = () => false,
) {
	const parts: string[] = []

	const read = (nodes: ChildNode[]) => {
		for (const node of nodes) {
			if (isText(node)) parts.push(node.data)
			else if (
				isTag(node) &&
				!['script', 'style'].includes(node.name) &&
				!skip(node.name)
			)
				read(node.children)
		}
	}

	read(element.children)

	return tidyText(parts.join(' '))
}

// A list's items in order, those of a list inside an item after it.
const listItems = (list: Element) =>
	DomUtils.getElementsByTagName('li', list)
		.map((item) => textOf(item, isList))
		.filter(Boolean)

// A short line that ends in a colon or is wholly bold, or a smaller heading,
// names the lists after it.
function labelOf(element: Element) {
	const text = textOf(element)

	const isLabel =
		headingName.test(element.name) ||
		text.endsWith(':') ||
		!textOf(element, isBold)

	return isLabel && text.length <= 60 ? withoutColon(text) : ''
}

// The headings, paragraphs and lists from a node on, inside its parent, and
// whatever ends a recipe. Any other element is looked into.
function* blocksFrom(first: ChildNode | null): Generator<Element> {
	for (let node = first; node; node = node.next) {
		if (!isTag(node)) continue

		if (
			isList(node.name) ||
			node.name === 'p' ||
			headingName.test(node.name) ||
			isOutside(node.name)
		)
			yield node
		else yield* blocksFrom(node.firstChild)
	}
}

type PageSection = { label: string; lines: string[] }

// The lists after a heading, inside the element that holds it, up to the next
// recipe heading or one as large that does not name its notes.
function sectionsAfter(heading: Element) {
	let section: PageSection = { label: '', lines: [] }
	const sections = [section]

	for (const block of blocksFrom(heading.next)) {
		if (isOutside(block.name)) break

		if (isList(block.name)) {
			for (const line of listItems(block)) section.lines.push(line)

			continue
		}

		if (headingName.test(block.name)) {
			const title = withoutColon(textOf(block))

			if (
				block.name < heading.name ||
				(block.name === heading.name && !notesTitle.test(title)) ||
				ingredientsTitle.test(title) ||
				directionsTitle.test(title)
			)
				break
		}

		// Notes come last: a label among them ("Storage") starts no new section.
		if (notesTitle.test(section.label)) continue
		const label = labelOf(block)

		if (label) {
			section = { label, lines: [] }
			sections.push(section)
		}
	}

	return sections.filter(({ lines }) => lines.length)
}

// The recipe as the page writes it out: ingredients under their section
// headings, steps under a line naming each section, and a "Notes" section in
// either as notes.
export function parsePageSections(html: string) {
	const headings = pageHeadings(html)
	const notes: string[] = []

	const sectionsUnder = (title: RegExp) => {
		for (const heading of headings) {
			if (!title.test(withoutColon(textOf(heading)))) continue
			const sections = sectionsAfter(heading)

			if (!sections.length) continue

			return sections.filter(({ label, lines }) => {
				if (!notesTitle.test(label)) return true

				for (const line of lines) notes.push(line)

				return false
			})
		}

		return []
	}

	const ingredients = sectionsUnder(ingredientsTitle).flatMap(
		({ label, lines }) =>
			label ? [formatIngredientHeading(label), ...lines] : lines,
	)

	const directions = sectionsUnder(directionsTitle)
	// One named section is no grouping.
	const grouped = directions.filter(({ label }) => label).length > 1

	const steps = directions.flatMap(({ label, lines }) =>
		label && grouped ? [label, ...lines.map(formatSubStep)] : lines,
	)

	return { ingredients, steps, notes: notes.join('\n\n') || undefined }
}
