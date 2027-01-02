import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { IMPLEMENTED_EFFECT_TYPES, validateCharacter, validateClass } from './gameplay-schema.mjs'

const catalog = JSON.parse(await readFile('public/miku-collab/catalog.json', 'utf8'))
assert.equal(catalog.characters.length, 4, 'the source catalog contains Miku, Snow Miku, Luka and Rin')
if (catalog.status !== 'gameplay-integrated') {
  console.log('↷ Original Miku asset import is pending; full asset/gameplay assertions run in the import workflow after SAM resources are downloaded.')
  process.exit(0)
}
const assets = JSON.parse(await readFile('public/miku-collab/assets-manifest.json', 'utf8'))
const manifest = JSON.parse(await readFile('public/miku-collab/gameplay-manifest.json', 'utf8'))
assert.equal(manifest.characterCount, 4)
assert.equal(manifest.playableClassCount, 7)
assert.equal(assets.status, 'gameplay-integrated')
assert.equal(assets.characterCount, 4)
assert.equal(assets.unitCount, 7)

const units = manifest.playableClasses
assert.equal(units.length, 7)
assert.deepEqual(units.map(item => item.unit).sort(), [
  'u423e-miku', 'u423u-miku', 'u424e-yukimiku',
  'u425e-luka', 'u425u-luka', 'u426e-rin', 'u426u-rin'
].sort())

const characterIds = [...new Set(units.map(item => item.character))]
for (const characterId of characterIds) {
  assert.deepEqual(
    validateCharacter(JSON.parse(await readFile('data/game/characters/' + characterId + '.json', 'utf8')), characterId),
    [],
    characterId + ' must satisfy Gameplay V1'
  )
}
for (const item of units) {
  const cls = JSON.parse(await readFile('data/game/classes/' + item.classId + '.json', 'utf8'))
  assert.deepEqual(validateClass(cls, item.classId), [], item.classId + ' must satisfy Gameplay V1')
  assert.equal(cls.characterId, item.character)
  assert.equal(cls.assetVariantId, item.unit)
  assert.equal(cls.skillEnabled, true)
  assert.ok(cls.skill.effects.length > 0)
  for (const effect of [...cls.skill.effects, ...cls.normalSupport.effects]) {
    assert.ok(IMPLEMENTED_EFFECT_TYPES.includes(effect.type), item.classId + ' has an unimplemented effect: ' + effect.type)
  }
  const ranger = JSON.parse(await readFile('public/rangers/' + item.unit + '/ranger.json', 'utf8'))
  assert.equal(ranger.approved, true)
  const sourceUnit = catalog.characters.flatMap(character => character.units).find(unit => unit.id === item.unit)
  const sourceStatsAvailable = Number.isFinite(sourceUnit.hp) && sourceUnit.hp > 0 && Number.isFinite(sourceUnit.attack) && sourceUnit.attack > 0
  const gameInfo = JSON.parse(await readFile('public/rangers/' + item.unit + '/stats.json', 'utf8'))
  assert.equal(gameInfo.sourceStatsAvailable, sourceStatsAvailable, item.unit + ' source stat availability must be explicit')
  if (sourceStatsAvailable) {
    assert.equal(cls.statProvenance.kind, 'source-derived', item.unit + ' must identify source-derived combat stats')
    assert.equal(gameInfo.stats.hp.initial, sourceUnit.hp)
    assert.equal(gameInfo.stats.atk.initial, sourceUnit.attack)
  } else {
    assert.equal(cls.statProvenance.kind, 'balance-derived', item.unit + ' must not misrepresent fallback values as original stats')
    assert.match(cls.statProvenance.note, /not original LINE Rangers stats/)
    assert.equal(gameInfo.stats.hp.initial, null)
    assert.equal(gameInfo.stats.atk.initial, null)
    assert.match(gameInfo.sourceStatsNote, /absent from the source catalog/)
  }
  for (const file of ['body.sam','body.png','body.plist','thumb.png']) {
    await readFile('public/rangers/' + item.unit + '/' + file)
  }
}
console.log('✓ Miku collaboration: 4 characters, 7 original sprite variants, valid playable classes and implemented source-mapped skills.')
