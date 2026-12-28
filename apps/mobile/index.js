// What shared code expects of a browser, before any of it runs.
import 'expo-sqlite/localStorage/install'
import { randomUUID } from 'expo-crypto'

globalThis.crypto ??= {}
globalThis.crypto.randomUUID ??= randomUUID

// Required, not imported: imports run first, and the screens use these.
require('expo-router/entry')
