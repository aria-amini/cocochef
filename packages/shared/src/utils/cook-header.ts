// Names the cook a change was made by. Tabs share one sign-in, so by the time
// it's sent another cook may have signed in, and the server must not take it as
// theirs.
export const cookHeader = 'x-cocochef-cook'
