// Guards the transition from asset-based prototype rosters to authored classes.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { readFile, rm } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
const output = path.resolve('node_modules/.tmp-player-roster.mjs')
try {
  await build({ entryPoints: ['src/play/playerRoster.ts'], bundle: true, format: 'esm', platform: 'node', outfile: output, logLevel: 'silent' })
  const { buildPlayerRoster, filterOwnedRoster, groupPlayerCharacters, cleanFormation, placeClass, emptyTeam, SLOT_KEYS, MAX_BATTLE_RANGERS } = await import(pathToFileURL(output))
  const read = async file => JSON.parse(await readFile(file, 'utf8'))
  const brown = await read('data/game/characters/brown.json')
  const cony = await read('data/game/characters/cony.json')
  const cls = await read('data/game/classes/brown_test.json')
  const base = await read(`public/rangers/${cls.assetVariantId}/ranger.json`)
  const alt = { ...cls, id: 'brown_second', stats: { ...cls.stats, attack: 321 } }
  const leonard = { ...brown, id: 'leonard', names: { ...brown.names, en: 'Leonard', th: 'ลีโอนาด' } }
  const frog = { ...brown, id: 'frog', names: { ...brown.names, en: 'Frog' } }
  const enemyOnlyClass = { ...cls, id: 'enemy_only_class', assetVariantId: 'u123-cony' }
  const disabledSkillClass = { ...cls, id: 'disabled_skill_class', skillEnabled: false }
  const catalog = { characters: [brown, cony, leonard, frog], classes: [cls, alt, enemyOnlyClass, disabledSkillClass, { ...cls, id: 'leonard_test', characterId: 'leonard' }, { ...cls, id: 'frog_test', characterId: 'frog' }, { ...cls, id: 'orphan', characterId: 'missing' }, { ...cls, id: 'missing_asset', assetVariantId: 'missing' }] }
  const assets = [{ id: cls.assetVariantId, approved: true }, { id: 'u123-cony', approved: true }]
  const configs = new Map([[cls.assetVariantId, base], ['u123-cony', { ...base, id: 'u123-cony', enemyOnly: true }]])
  const rows = buildPlayerRoster(catalog, assets, configs)
  assert.deepEqual(rows.map(r => r.playId), [cls.id, alt.id, disabledSkillClass.id], 'unsupported skills do not remove otherwise playable characters; asset-only, orphan, missing-asset, Leonard and frog rows stay hidden')
  assert.equal(groupPlayerCharacters(rows).length, 1, 'two classes on one asset remain one character')
  assert.deepEqual(filterOwnedRoster(rows, ['brown']).map(r => r.playId), [cls.id, alt.id, disabledSkillClass.id], 'owned character exposes its valid classes')
  assert.deepEqual(filterOwnedRoster(rows, []).map(r => r.playId), [], 'unowned catalog characters never enter battle roster')
  assert.deepEqual(filterOwnedRoster(rows, ['cony']).map(r => r.playId), [], 'owning another character does not unlock this character');
  assert.equal(rows[1].config.stats.atk, 321, 'each class retains its own combat data')
  assert.equal(rows[0].config.stats.def, 0, 'legacy defense is neutralized')
  assert.equal(buildPlayerRoster({ ...catalog, classes: [enemyOnlyClass] }, assets, configs).length, 0, 'enemy-only assets never enter the player roster even if mistakenly approved')
  assert.equal(buildPlayerRoster({ ...catalog, classes: [disabledSkillClass] }, assets, configs).length, 1, 'a character with an unsupported skill remains playable with normal attacks')
  assert.equal(buildPlayerRoster({ ...catalog, classes: [] }, assets, configs).length, 0, 'empty catalog never falls back to legacy assets')
  assert.equal(buildPlayerRoster(catalog, assets.map(a => ({ ...a, approved: false })), configs).length, 0, 'unapproved assets stay hidden')
  assert.equal(buildPlayerRoster(catalog, assets, new Map()).length, 0, 'missing configs cannot produce playable rows')
  const migrated = cleanFormation([{ 'front-0': cls.assetVariantId, 'front-1': alt.id, 'back-0': 'u123-cony', 'sup-0': cls.id }, { 'back-0': cls.id }], rows)
  assert.equal(migrated[0]['front-0'], cls.id, 'old asset save migrates to authored class')
  assert.equal(migrated[0]['front-1'], null, 'duplicate character in saved team removed')
  assert.equal(migrated[0]['back-0'], null, 'retired asset removed')
  assert.equal(migrated[0]['sup-0'], undefined, 'retired reserve slots removed')
  assert.equal(migrated[1]['back-0'], cls.id, 'mirror match on opposite team remains valid')
  const moved = placeClass(migrated, rows, 0, 'back-1', alt.id)
  assert.equal(moved[0]['front-0'], null, 'switching class and slot moves the character')
  assert.equal(moved[0]['back-1'], alt.id)
  assert.equal(moved[1]['back-0'], cls.id, 'other side unchanged')
  const distinct = Array.from({ length: 5 }, (_, i) => ({
    ...rows[0],
    playId: `party_${i}`,
    item: { ...rows[0].item, id: `asset_${i}` },
    gameplayCharacter: { ...rows[0].gameplayCharacter, id: `character_${i}` },
  }))
  const capped = cleanFormation([{
    'front-0': 'party_0', 'front-1': 'party_1', 'back-0': 'party_2', 'back-1': 'party_3', 'back-2': 'party_4',
  }, emptyTeam()], distinct)
  assert.equal(SLOT_KEYS.length, 4, 'formation exposes exactly four slots')
  assert.equal(SLOT_KEYS.includes('back-2'), false, 'fifth slot is removed from the formation contract')
  assert.equal(SLOT_KEYS.filter(k => capped[0][k]).length, MAX_BATTLE_RANGERS, 'saved formations keep four Rangers')
  assert.equal(capped[0]['back-1'], 'party_3', 'fourth saved Ranger is retained')
  assert.equal(capped[0]['back-2'], undefined, 'legacy fifth slot is discarded during migration')
  const added = placeClass(capped, distinct, 0, 'back-1', 'party_4')
  assert.equal(SLOT_KEYS.filter(k => added[0][k]).length, MAX_BATTLE_RANGERS, 'replacing a Ranger keeps the four-Ranger cap')
  assert.equal(added[0]['back-1'], 'party_4')
  assert.equal(SLOT_KEYS.includes('back-2'), false, 'there is no fifth slot to add another Ranger')
  assert.deepEqual(cleanFormation(null, rows), [emptyTeam(), emptyTeam()])
  assert.deepEqual(cleanFormation(['bad', 123], rows), [emptyTeam(), emptyTeam()])
  const lobbySource = await readFile('src/play/Lobby.tsx', 'utf8')
  const showcaseCss = await readFile('src/play/lobby-clean.css', 'utf8')
  assert.match(lobbySource, /SLOT_KEYS\.map\(slot =>/, 'lobby renders the four saved formation slots')
  assert.match(lobbySource, /rd-showcase-grid-four/, 'lobby uses the responsive four-slot formation layout')
  assert.match(lobbySource, /formation: Formation/, 'lobby receives the saved formation instead of a device-only showcase')
  assert.match(lobbySource, /<HeroArt id=\{row\.item\.id\} config=\{row\.config\} \/>/, 'each selected Ranger uses the same animated HeroArt renderer as the featured Ranger above')
  assert.match(showcaseCss, /\.rd-showcase-art\s*\{[^}]*height:120px/, 'showcase animation has a bounded desktop viewport')
  assert.match(showcaseCss, /\.rd-showcase-art,\.rd-showcase-empty\s*\{height:96px\}/, 'showcase animation has a responsive mobile viewport')
  console.log('✓ Player roster: authored classes, grouping, migration, duplicate prevention, four-Ranger cap, removed fifth slot and empty catalogs')
} finally { await rm(output, { force: true }) }
