import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = await readFile('src/play/PlayMode.tsx', 'utf8')
assert.match(source, /const goToTeam = \(\) => \{ history\.pushState\(\{\}, '', appRoute\('team'\)\); setStage\('team'\) \}/, 'team navigation must update the URL using the app base path')
assert.match(source, /const goToLobby = \(\) => \{ history\.pushState\(\{\}, '', appRoute\(\)\); setStage\('lobby'\) \}/, 'returning to lobby must clear the team route using the app base path')
assert.match(source, /onClick=\{goToTeam\}/, 'the top navigation Team button must use URL-aware navigation')
assert.match(source, /onTeam=\{goToTeam\}/, 'the lobby Team action must use URL-aware navigation')
assert.match(source, /onDone=\{goToLobby\}/, 'the formation manager return button must restore the lobby URL')
assert.equal((source.match(/onClick=\{goToTeam\}/g) ?? []).length, 1, 'there must be one top navigation Team handler')
console.log('✓ Formation navigation keeps the browser URL, app route and rendered page synchronized.')
