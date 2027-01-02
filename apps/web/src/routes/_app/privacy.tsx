import { createFileRoute } from '@tanstack/react-router'

import { PageTitle } from '@/components/page'

// Google's consent screen links here, and needs it public to publish the app.
export const Route = createFileRoute('/_app/privacy')({
	head: () => ({ meta: [{ title: 'privacy · cocochef' }] }),
	component: Privacy,
})

const issues = 'https://github.com/aria-amini/cocochef/issues'

function Privacy() {
	return (
		<main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6 md:p-10">
			<PageTitle>privacy</PageTitle>

			<Section title="what cocochef keeps">
				<p>
					your name, email and profile picture, from Google or from the form you
					signed up with. the recipes, pantry, grocery list, notes and photos
					you add.
				</p>
				<p>
					to keep you signed in, it also keeps a hash of your password if you
					set one, the sign-in tokens Google returns, and the IP address and
					browser of each session.
				</p>
			</Section>

			<Section title="who else sees it">
				<p>
					no one, unless you share it, apart from whoever runs cocochef: they
					can reach its database and backups to keep it working, and they copy
					it, without passwords, to a test site where new versions are tried
					first. anyone can find a recipe you publish and the profile it sits
					on; a grocery list you share can be read by anyone with its link,
					until you stop sharing it. a few services help run the app and see
					only what they need: Railway hosts it, Sentry receives error reports
					and timings, and OpenRouter reads a recipe&apos;s text when cocochef
					suggests tags or edits for it. when you import a recipe by link,
					cocochef fetches that page for you, and the recipe on it joins the
					ones everyone can search, without your name.
				</p>
				<p>
					cocochef has no ads, no trackers and no analytics, and never sells or
					trades your data. whoever runs it has a page of totals, such as how
					many recipes were cooked this week, that doesn&apos;t say whose they
					are.
				</p>
			</Section>

			<Section title="Google sign-in">
				<p>
					signing in with Google gives cocochef your name, email and profile
					picture, and nothing from the rest of your Google account. it uses
					them only to sign you in and show who you are.
				</p>
			</Section>

			<Section title="deleting your data">
				<p>
					to have your account and everything in it deleted, or to ask anything
					about this page, open an issue at{' '}
					<a href={issues} className="underline underline-offset-2">
						github.com/aria-amini/cocochef
					</a>
					. anyone can read it, so leave your email out. a recipe you imported
					by link stays for everyone to search, as it came.
				</p>
			</Section>
		</main>
	)
}

function Section({
	title,
	children,
}: {
	title: string
	children: React.ReactNode
}) {
	return (
		<section className="flex flex-col gap-2">
			<h2 className="text-lg font-bold">{title}</h2>
			{children}
		</section>
	)
}
