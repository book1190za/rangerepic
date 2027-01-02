import fs from 'node:fs/promises'
import path from 'node:path'
import { validateCharacter, validateClass } from './gameplay-schema.mjs'

const root = process.cwd()
const catalogPath = path.join(root, 'public/miku-collab/catalog.json')
const catalog = JSON.parse(await fs.readFile(catalogPath, 'utf8'))
const rangerTemplate = JSON.parse(await fs.readFile(path.join(root, 'public/rangers/u1137h-cony/ranger.json'), 'utf8'))
const characterTemplate = JSON.parse(await fs.readFile(path.join(root, 'data/game/characters/cony.json'), 'utf8'))
const classTemplate = JSON.parse(await fs.readFile(path.join(root, 'data/game/classes/cony.json'), 'utf8'))
const roleNames = { support: 'Support', mage: 'Mage' }
const elementByKey = { 'hatsune-miku': 'light', 'snow-miku': 'water', 'megurine-luka': 'light', 'kagamine-rin': 'fire' }
const categoryByRole = { support: 'str', mage: 'int' }
const results = []
for (const character of catalog.characters) {
  const characterDoc = {
    ...characterTemplate, id: character.id,
    names: { zh: character.jp, en: character.en, th: character.th, jp: character.jp },
    description: 'Official LINE Rangers collaboration character. Original sprite and animation assets are imported from the catalogued game unit.',
  }
  const characterErrors = validateCharacter(characterDoc, character.id)
  if (characterErrors.length) throw new Error(character.id + ': ' + characterErrors.join('; '))
  await fs.writeFile(path.join(root, 'data/game/characters', character.id + '.json'), JSON.stringify(characterDoc, null, 2) + '\n')
  for (const unit of character.units) {
    const dir = path.join(root, 'public/rangers', unit.id)
    const present = await fs.readdir(dir).catch(() => [])
    const missing = ['body.sam','body.png','body.plist','thumb.png'].filter(file => !present.includes(file))
    if (missing.length) throw new Error(unit.id + ' missing original animation assets: ' + missing.join(', '))
    const element = elementByKey[character.key]
    const ranger = { ...rangerTemplate, id: unit.id, name: character.jp, element, category: categoryByRole[character.role], role: character.role === 'support' ? 'support' : 'mage', approved: true }
    await fs.writeFile(path.join(dir, 'ranger.json'), JSON.stringify(ranger, null, 2) + '\n')
    const grade = Number(unit.grade.match(/[0-9]+/)?.[0] || 8)
    const sourceStatsAvailable = Number.isFinite(unit.hp) && unit.hp > 0 && Number.isFinite(unit.attack) && unit.attack > 0
    const stats = {
      id: unit.id,
      name: { en: character.en, th: character.th, zh: character.jp, jp: character.jp },
      grade,
      tier: unit.form === 'evolved' ? 'ultra' : 'base8',
      suggest: { element, category: categoryByRole[character.role], role: character.role },
      sourceStatsAvailable,
      sourceStatsNote: sourceStatsAvailable ? 'HP and ATK are from the original LINE Rangers catalog.' : 'Original HP/ATK are absent from the source catalog; do not treat balance values as original game stats.',
      stats: { hp: { initial: sourceStatsAvailable ? unit.hp : null }, atk: { initial: sourceStatsAvailable ? unit.attack : null } },
    }
    await fs.writeFile(path.join(dir, 'stats.json'), JSON.stringify(stats, null, 2) + '\n')
    const classId = character.id + '_' + unit.id
    // Gameplay V1 requires numeric combat stats. When the source catalog has no HP/ATK,
    // use an explicit RangersDark balance baseline rather than fabricated source values.
    const balanceFallback = { hp: 2220, attack: 352 }
    const hp = sourceStatsAvailable
      ? Math.round(900 + Math.log10(unit.hp) * 220)
      : balanceFallback.hp
    const attack = sourceStatsAvailable
      ? Math.round(100 + Math.log10(unit.attack) * 48)
      : balanceFallback.attack
    const cls = {
      ...classTemplate, id: classId, characterId: character.id, assetVariantId: unit.id,
      role: roleNames[character.role], names: { zh: character.jp, en: character.en + ' · ' + unit.grade, th: character.th + ' · ' + unit.grade, jp: character.jp + ' · ' + unit.grade },
      stats: { hp, attack, critRate: character.role === 'mage' ? 12 : 8, critDamage: 3, hitRate: 95 },
      normalAttack: { target: 'single', hits: 1, description: 'Basic attack based on the original Ranger unit.', animation: 'attack', skillGaugeGain: 5 },
      normalSupport: { target: 'allAllies', description: character.support.name, animation: 'skill2', effects: character.support.effects },
      skill: { name: character.skill.name, description: character.skill.name + ' — original collaboration skill adapted to RangersDark combat balance.', icon: '', animation: 'skill1', target: { side: 'enemy', count: 'all', selector: 'random' }, effects: character.skill.effects },
      statProvenance: sourceStatsAvailable
        ? { kind: 'source-derived', note: 'Base HP/ATK are scaled from original LINE Rangers catalog values.' }
        : { kind: 'balance-derived', note: 'Original HP/ATK are unavailable; these are RangersDark balance values, not original LINE Rangers stats.' },
      skillEnabled: true, abilities: [],
    }
    const errors = validateClass(cls, classId)
    if (errors.length) throw new Error(classId + ': ' + errors.join('; '))
    await fs.writeFile(path.join(root, 'data/game/classes', classId + '.json'), JSON.stringify(cls, null, 2) + '\n')
    results.push({ character: character.id, unit: unit.id, classId, element, role: character.role })
  }
}
catalog.status = 'gameplay-integrated'
await fs.writeFile(catalogPath, JSON.stringify(catalog, null, 2) + '\n')
const assetsPath = path.join(root, 'public/miku-collab/assets-manifest.json')
const assets = JSON.parse(await fs.readFile(assetsPath, 'utf8'))
assets.status = 'gameplay-integrated'
assets.playableClassCount = results.length
await fs.writeFile(assetsPath, JSON.stringify(assets, null, 2) + '\n')
await fs.writeFile(path.join(root, 'public/miku-collab/gameplay-manifest.json'), JSON.stringify({
  schemaVersion: 1, status: 'gameplay-integrated', characterCount: catalog.characters.length,
  playableClassCount: results.length, playableClasses: results, generatedAt: new Date().toISOString()
}, null, 2) + '\n')
console.log('Miku gameplay integration ready:', catalog.characters.length, 'characters,', results.length, 'classes.')
