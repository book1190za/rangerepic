// ====================================================
// test-gear.mjs — อุปกรณ์ · เซ็ต · ตีบวก · เลเวลฮีโร่ · การใส่/ถอด (lib/gear.ts + play/collection.ts)
//   node scripts/test-gear.mjs
// ====================================================

import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = process.cwd()
const memory = new Map([['lr:profile', JSON.stringify({ name:'Tester', level:1, exp:0, gold:1000000, gem:0, energy:60, energyMax:60 })]])
globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: key => memory.delete(key) }
const out = n => path.join(ROOT, 'node_modules', `.tmp-${n}.mjs`)
const bundle = async (entry, n) => {
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out(n), logLevel: 'silent', alias: { '@': path.join(ROOT, 'src') } })
  return import(pathToFileURL(out(n)).href)
}
const G = await bundle('src/lib/gear.ts', 'gear-lib')
const C = await bundle('src/play/collection.ts', 'gear-col')
const B = await bundle('src/play/battle.ts', 'gear-battle')
const S = await bundle('src/play/stageBattleSimulation.ts', 'gear-stage-sim')

let pass = 0, fail = 0
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  console.log(`${ok ? '✓' : '✗'} ${name.padEnd(62)} ได้ ${JSON.stringify(got)}${ok ? '' : `  (ควรได้ ${JSON.stringify(want)})`}`)
  ok ? pass++ : fail++
}
const base = { hp: 5000, atk: 400, def: 250, spd: 100, crit: 10, critDmg: 150, evade: 5, hit: 5, skillEvade: 5, skillHit: 5, skillRes: 10 }

// ── ข้อมูลอุปกรณ์ ──
check('อุปกรณ์ 18 แบบ รวมเกียร์คริสต์มาสต้นแบบ', G.GEAR.length, 18)
check('อาวุธ/เกราะ/เครื่องประดับ อย่างละ 6', G.GEAR_SLOTS.map(s => G.GEAR.filter(g => g.slot === s).length), [6, 6, 6])
check('มีครบ 5 ระดับ', G.RARITIES.every(r => G.GEAR.some(g => g.rarity === r)), true)
check('ทุกชิ้นมีชื่อครบ 4 ภาษา', G.GEAR.every(g => ['en', 'th', 'zh', 'jp'].every(l => g.name[l])), true)
check('เซ็ตละ 3 ชิ้น ครบทุกช่อง', G.SET_IDS.every(id => {
  const p = G.GEAR.filter(g => g.set === id)
  return p.length === 3 && new Set(p.map(g => g.slot)).size === 3
}), true)
check('ทุกชิ้นธาตุตรงกับเซ็ตของตัวเอง', G.GEAR.every(g => G.SETS[g.set].element === g.element), true)
check('โบนัสเซ็ตไม่ซ้ำกันเลยสักชุด', new Set(G.SET_IDS.map(id => JSON.stringify([G.SETS[id].two, G.SETS[id].three]))).size, 6)

check('มีเกียร์คริสต์มาส 9 ดาวครบ 3 ช่องและชื่ออ้างอิงต้นแบบ', (() => { const xs=G.GEAR.filter(g=>g.set==='christmas'); return [xs.length, xs.map(g=>g.slot).sort(), xs.every(g=>g.rarity==='mythic' && g.category)] })(), [3,['acc','armor','weapon'],true])
check('ค้อนหิมะมี ATK +74% และ Skill Hit +4%', G.gearStatLines([{uid:'x',tpl:'christmas_snowman_hammer',level:0,subs:[],elem:{stat:'hit',value:1}}]).filter(x=>x.stat==='atk'||x.stat==='skillHit'), [{stat:'atk',value:74},{stat:'skillHit',value:4}])
check('พวงกุญแจคริสต์มาสมี Move Speed +7.0 และ Skill Resistance +8.4%', G.gearStatLines([{uid:'x',tpl:'christmas_blessing_keychain',level:0,subs:[],elem:{stat:'hit',value:1}}]).filter(x=>x.stat==='spd'||x.stat==='skillRes'), [{stat:'spd',value:7},{stat:'skillRes',value:8.4}])
check('เกียร์คริสต์มาสไม่ให้โบนัสเซ็ตที่แต่งขึ้นเอง', G.activeSetBonuses(['christmas_snowman_hammer','christmas_tree_skate_boots','christmas_blessing_keychain'].map((tpl,i)=>({uid:String(i),tpl,level:0,subs:[],elem:{stat:'hit',value:1}}))).flatMap(b=>b.stats??[]), [])

// ── ค่าสุ่ม ──
const tpl = G.GEAR_BY_ID.katana_blaze
const r1 = G.rollLines(tpl, 42), r2 = G.rollLines(tpl, 42), r3 = G.rollLines(tpl, 43)
check('สุ่มเมล็ดเดิม → ได้ผลเดิม', JSON.stringify(r1) === JSON.stringify(r2), true)
check('เมล็ดต่าง → ค่าต่าง', JSON.stringify(r1) !== JSON.stringify(r3), true)
check('ค่าสุ่ม 3 บรรทัด', r1.subs.length, 3)
check('ค่าสุ่ม + ค่าธาตุ ไม่ซ้ำกันและไม่ซ้ำค่าหลัก', (() => {
  const ks = [...r1.subs.map(l => l.stat), r1.elem.stat]
  return new Set(ks).size === 4 && !ks.includes(tpl.main.stat)
})(), true)
check('ของ common ค่าสุ่มต่ำกว่า mythic (เฉลี่ย 100 ครั้ง)', (() => {
  const avg = t => { let n = 0; for (let i = 0; i < 100; i++) n += G.rollLines(G.GEAR_BY_ID[t], i).subs.reduce((a, l) => a + l.value, 0); return n }
  return avg('bouquet_spring') < avg('blade_frost')
})(), true)

// ── ตีบวก ──
check('ค่าหลัก +0 = ค่าตั้งต้น', G.mainAt({ stat: 'atk', value: 24 }, 0).value, 24)
check('ค่าหลัก +20 = ×2', G.mainAt({ stat: 'atk', value: 24 }, 20).value, 48)
check('ค่าสุ่ม +20 = ×1.5', G.subAt({ stat: 'crit', value: 6 }, 20).value, 9)
check('ตีบวกเกิน +20 / ต่ำกว่า 0 ถูกตัด', [G.clampGearLevel(99), G.clampGearLevel(-3)], [20, 0])

// ── เลเวลฮีโร่ ──
check('Lv.1 = ×1', G.heroLevelMul(1), 1)
check('Lv.60 = ×3', +G.heroLevelMul(60).toFixed(6), 3)
check('Lv.30 อยู่กลางทาง (≈ ×1.98)', +G.heroLevelMul(30).toFixed(2), 1.98)
check('เลเวลเกิน 60 / ต่ำกว่า 1 ถูกตัด', [G.clampHeroLevel(500), G.clampHeroLevel(0)], [60, 1])
check('Lv.1 ไม่มีอุปกรณ์ = ค่าตั้งต้น', G.effectiveStats(base, 1, []), { ...base, skillDmgRes: 0 })
check('Lv.60 เพิ่มแค่ HP/ATK/DEF (×3)', (() => {
  const s = G.effectiveStats(base, 60, [])
  return [s.hp, s.atk, s.def, s.spd, s.crit, s.evade]
})(), [15000, 1200, 750, 100, 10, 5])

// ── ค่าพลังจากอุปกรณ์ ──
const item = (tplId, level = 0, subs = [], elem = { stat: 'hit', value: 10 }) => ({ uid: tplId + '#t', tpl: tplId, level, subs, elem })
check('อาวุธ ATK 24% → ATK ×1.24', G.effectiveStats(base, 1, [item('katana_blaze')]).atk, 496)
check('ATK% คิดจากค่าหลังเลเวล (Lv.60 + 24%)', G.effectiveStats(base, 60, [item('katana_blaze')]).atk, Math.round(1200 * 1.24))
check('ค่าอัตรา (คริ) บวกตรงเป็นแต้ม', G.effectiveStats(base, 1, [item('brush_flame')]).crit, 18)
check('ค่าสุ่มนับรวม', G.effectiveStats(base, 1, [item('katana_blaze', 0, [{ stat: 'spd', value: 5 }])]).spd, 105)
check('ค่าธาตุ: ธาตุตรง → นับ', G.effectiveStats(base, 1, [item('katana_blaze')], 'fire').hit, 15)
check('ค่าธาตุ: ธาตุไม่ตรง → ไม่นับ', G.effectiveStats(base, 1, [item('katana_blaze')], 'water').hit, 5)
check('ตีบวก +20 ค่าหลักคูณ 2 (ATK 48%)', G.effectiveStats(base, 1, [item('katana_blaze', 20)]).atk, 592)
const enhancedLines = G.itemLines(item('katana_blaze', 20, [{ stat: 'spd', value: 4 }], { stat: 'hit', value: 10 }), 'fire')
check('รายละเอียดเกียร์ใช้ค่าหลังตีบวกจริงทั้งค่าหลัก/สุ่ม/ธาตุ', [enhancedLines.main.value, enhancedLines.subs[0].value, enhancedLines.elem.value, enhancedLines.elemOn], [48, 6, 15, true])
const combatClass = { id: 'hero-class', characterId: 'hero', assetVariantId: 'hero-asset', element: 'fire', stats: { hp: 5000, attack: 400, critRate: 10, critDamage: 1.5, hitRate: 5 } }
const fireCombatStats = S.playerBattleStats(combatClass, 1, 10, [item('katana_blaze', 0, [], { stat: 'hit', value: 10 })])
const noElementCombatStats = S.playerBattleStats({ ...combatClass, element: undefined }, 1, 10, [item('katana_blaze', 0, [], { stat: 'hit', value: 10 })])
check('ระบบต่อสู้ใช้ค่าธาตุเกียร์เมื่อธาตุตรงกัน', [fireCombatStats.atk, fireCombatStats.hit], [496, 15])
check('ระบบต่อสู้ไม่คิดค่าธาตุเกียร์เมื่อไม่มีธาตุตรงกัน', noElementCombatStats.hit, 5)

// ── เซ็ต ──
const blaze2 = [item('katana_blaze'), item('coat_crimson')]
const blaze3 = [...blaze2, item('brush_flame')]
check('ใส่เซ็ตเดียว 1 ชิ้น → ไม่มีโบนัส', G.activeSetBonuses([item('katana_blaze')]).length, 0)
check('ครบ 2 ชิ้น → ATK +10% (รวมกับ 24% = 34%)', G.effectiveStats(base, 1, blaze2).atk, 536)
check('ครบ 2 ชิ้นยังไม่มีพาสซีฟ', G.gearPassives(blaze2), [])
check('ครบ 3 ชิ้น → พาสซีฟลอบสังหาร 25%', G.gearPassives(blaze3), [{ type: 'execute', pct: 25 }])
check('ต่างเซ็ตกัน → ไม่นับเป็นเซ็ต', G.setCounts([item('katana_blaze'), item('haori_tide')]), { blaze: 1, tide: 1 })
check('เซ็ตหน้ากาก 3 ชิ้น → คริ +8 · คริดาเมจ +30 · แม่นสกิล +10', (() => {
  const s = G.effectiveStats(base, 1, [item('katana_shade'), item('tux_masque'), item('bandana_star')])
  return [s.crit, s.critDmg - 15, s.skillHit]  // −15 = ค่าหลักของผ้าโพกหัว (คริดาเมจ)
})(), [18, 180, 15])

// ── กระเป๋าเริ่มต้น + ใส่/ถอด ──
const start = C.starterCollection()
check('กระเป๋าใหม่เริ่มว่าง', start.gear.length, 0)
check('ยังไม่มีอุปกรณ์สวมใส่', Object.keys(start.equip).length, 0)

C.resetCollection()
for (const id of ['katana_blaze','katana_shade','haori_tide']) C.addGear(id)
check('ได้รับอุปกรณ์จากระบบดรอป/สุ่มเข้ากระเป๋า', C.getCollection().gear.length, 3)
check('uid ของอุปกรณ์ไม่ซ้ำกัน', new Set(C.getCollection().gear.map(g => g.uid)).size, 3)
C.equipGear('heroA', 'katana_blaze#1')
check('ใส่อาวุธให้ A', C.getCollection().equip.heroA, { weapon: 'katana_blaze#1' })
C.equipGear('heroA', 'katana_shade#1')
check('ใส่อาวุธชิ้นใหม่ → แทนที่ชิ้นเดิมในช่อง', C.getCollection().equip.heroA, { weapon: 'katana_shade#1' })
C.equipGear('heroB', 'katana_shade#1')
check('ชิ้นเดียวกันใส่ให้ B → ย้ายออกจาก A', [C.getCollection().equip.heroA, C.ownerOf(C.getCollection(), 'katana_shade#1')], [undefined, 'heroB'])
C.equipGear('heroB', 'haori_tide#1')
check('คนละช่องใส่พร้อมกันได้', C.getCollection().equip.heroB, { weapon: 'katana_shade#1', armor: 'haori_tide#1' })
C.unequipGear('heroB', 'weapon')
check('ถอดอาวุธ เหลือเกราะ', C.getCollection().equip.heroB, { armor: 'haori_tide#1' })
const beforeGold = JSON.parse(memory.get('lr:profile')).gold
const blocked = C.enhanceGear('haori_tide#1', () => 0)
check('ไม่มีหิน → ไม่ให้ตีบวก', [blocked.ok, C.itemByUid(C.getCollection(), 'haori_tide#1').level], [false, 0])
C.addEnhancementMaterials(1, 0)
const first = C.enhanceGear('haori_tide#1', () => 0)
check('ตีบวกสำเร็จทีละ +1', [first.ok, first.success, C.itemByUid(C.getCollection(), 'haori_tide#1').level], [true, true, 1])
check('หัก Gold และหินตรงตามราคา +1', [JSON.parse(memory.get('lr:profile')).gold, C.getCollection().enhanceStones], [beforeGold - 350, 0])
C.addEnhancementMaterials(9, 10)
for (let i = 0; i < 19; i++) C.enhanceGear('haori_tide#1', () => 0)
check('ตีบวกทีละขั้นจนสุด +20', C.itemByUid(C.getCollection(), 'haori_tide#1').level, 20)
const capped = C.enhanceGear('haori_tide#1', () => 0)
check('ห้ามเกิน +20', [capped.ok, capped.reason], [false, 'max-level'])
C.setHeroLevel('heroB', 60)
check('เลเวลฮีโร่ 60', C.heroLevel(C.getCollection(), 'heroB'), 60)
check('ฮีโร่ที่ไม่เคยตั้ง = Lv.1', C.heroLevel(C.getCollection(), 'nobody'), 1)
check('ค่าพลังจริง: Lv.60 + เกราะ HP 24% +20 (48%)', C.heroStats(C.getCollection(), 'heroB', { stats: base, element: 'fire' }).hp,
  Math.round(5000 * 3 * (1 + 48 / 100 + C.itemByUid(C.getCollection(), 'haori_tide#1').subs.filter(l => l.stat === 'hp').reduce((n, l) => n + G.subAt(l, 20).value, 0) / 100)))
C.toggleFavorite('heroB'); C.toggleFavorite('heroA')
check('กดดาว 2 ตัว → เป็นที่ชอบทั้งคู่', [C.isFavorite(C.getCollection(), 'heroA'), C.isFavorite(C.getCollection(), 'heroB')], [true, true])
C.toggleFavorite('heroB')
check('กดดาวซ้ำ → เอาออก', C.getCollection().favorites, ['heroA'])
C.resetCollection()
check('รีเซ็ต → ของกลับเป็นค่าเริ่มต้น', [Object.keys(C.getCollection().equip).length, Object.keys(C.getCollection().levels).length, C.getCollection().favorites.length], [0, 0, 0])

// ── เซ็ตทีม ──
C.resetCollection()
const t1 = C.addTeam()
check('เพิ่มทีม → ทีมว่าง 7 ช่อง', [C.getCollection().teams.length, Object.values(C.getCollection().teams[0].slots).every(v => v === null), C.TEAM_KEYS.length], [1, true, 7])
C.setTeamSlot(t1, 'front-0', 'heroA'); C.setTeamSlot(t1, 'back-1', 'heroB')
check('ใส่ฮีโร่ลงช่อง', [C.getCollection().teams[0].slots['front-0'], C.getCollection().teams[0].slots['back-1']], ['heroA', 'heroB'])
C.setTeamSlot(t1, 'back-1', 'heroA')
check('ใส่ตัวที่อยู่ช่องอื่นแล้ว → สลับกัน (ไม่ซ้ำในทีม)', [C.getCollection().teams[0].slots['front-0'], C.getCollection().teams[0].slots['back-1']], ['heroB', 'heroA'])
C.setTeamSlot(t1, 'back-1', null)
check('ถอดออกจากช่อง', C.getCollection().teams[0].slots['back-1'], null)
C.renameTeam(t1, 'x'.repeat(40))
check('ชื่อทีมยาวเกิน → ตัดที่ 20 ตัว', C.getCollection().teams[0].name.length, 20)
C.renameTeam(t1, '')
check('ไม่ตั้งชื่อ → ใช้ชื่ออัตโนมัติ', C.teamName(C.getCollection().teams[0], 0).includes('1'), true)
for (let i = 0; i < 20; i++) C.addTeam()
check('จัดได้สูงสุด 10 ทีม', [C.getCollection().teams.length, C.addTeam()], [10, null])
check('รหัสทีมไม่ซ้ำแม้เพิ่มติดกันในมิลลิวินาทีเดียว', new Set(C.getCollection().teams.map(t => t.id)).size, 10)
C.deleteTeam(t1)
check('ลบทีม', [C.getCollection().teams.length, C.getCollection().teams.some(t => t.id === t1)], [9, false])
C.resetCollection()
check('รีเซ็ต → ไม่มีเซ็ตทีม', C.getCollection().teams.length, 0)

// ── Server gear hydration: every template slot + every playable class variant ──
C.resetCollection()
const serverGear = G.GEAR.map((tpl, i) => ({
  uid: 'server-gear-' + i, tpl: tpl.id, level: 0,
  subs: [{ stat: 'hp', value: 1 }, { stat: 'def', value: 1 }, { stat: 'spd', value: 1 }],
  elem: { stat: 'hit', value: 1 },
}))
const serverEquipment = G.GEAR.map((tpl, i) => ({
  character_id: 'character-' + i, slot: tpl.slot, gear_uid: 'server-gear-' + i,
}))
const classMap = Object.fromEntries(G.GEAR.map((tpl, i) => ['class-' + i, 'character-' + i]))
classMap['class-0-alt'] = 'character-0'
C.applyServerGear(serverGear, serverEquipment, [], classMap)
check('Server sync retains all 18 supported gear items', C.getCollection().gear.length, 18)
check('Every weapon/armor/accessory template hydrates into its declared slot', G.GEAR.every((tpl, i) => C.getCollection().equip['class-' + i]?.[tpl.slot] === 'server-gear-' + i), true)
check('Same canonical Ranger shares equipped gear across every playable class variant', [C.getCollection().equip['class-0']?.weapon, C.getCollection().equip['class-0-alt']?.weapon], ['server-gear-0', 'server-gear-0'])
const gearPageSource = await readFile('src/play/GearPage.tsx', 'utf8')
const gachaPageSource = await readFile('src/play/GachaPage.tsx', 'utf8')
const classSelectionSource = await readFile('src/play/ClassSelection.tsx', 'utf8')
const gameplayAdapterSource = await readFile('src/lib/gameplayAdapter.ts', 'utf8')
const stageReplaySource = await readFile('src/play/stageBattleSimulation.ts', 'utf8')
const edgeReplaySource = await readFile('supabase/functions/player-stage-battle/stageBattleSimulation.ts', 'utf8')
check('หน้าตัวละครคำนวณค่าพลังด้วยสูตรเดียวกับการต่อสู้และเกียร์ที่สวมใส่', classSelectionSource.includes('playerBattleStats(c, level') && classSelectionSource.includes('equippedItems(collection, row.playId)'), true)
check('ธาตุที่ใช้แสดงผลและคำนวณเกียร์ยึดตาม GameplayClass ก่อนค่าเดิมจากภาพตัวละคร', gameplayAdapterSource.includes('element: cls.element ?? base.element'), true)
check('หน้าตัวละครแสดงค่าหลัก ค่าสุ่ม และค่าธาตุที่ทำงาน/ไม่ทำงาน', classSelectionSource.includes('itemLines(item, row.config.element)') && classSelectionSource.includes('lines.elemOn ? gearText.active : gearText.inactive'), true)
check('หน้าคลังแสดงค่าหลังตีบวกและค่าธาตุจริง ไม่ใช้ค่าดิบจากแม่แบบ', gearPageSource.includes('itemLines(it,hero.config.element)') && gearPageSource.includes('lines.subs.map(gearLine)') && gearPageSource.includes('lines.elemOn?w.elementActive:w.elementInactive') && !gearPageSource.includes('tpl.main.value'), true)
check('หน้าคลังและหน้าตัวละครใช้สูตรค่าสถานะการต่อสู้ร่วมกัน', gearPageSource.includes('playerBattleStats(hero.gameplayClass') && classSelectionSource.includes('playerBattleStats(c, level'), true)
check('Client และ Edge replay คิดค่าธาตุเกียร์ด้วยสูตรเดียวกัน', stageReplaySource.includes('effectiveStats(base, level, gearItems, heroElement)') && edgeReplaySource.includes('effectiveStats(base, level, gearItems, heroElement)') && stageReplaySource.includes('playerBattleStats(cls, level, skillRes, gearItems, cls.element)') && edgeReplaySource.includes('playerBattleStats(cls, level, skillRes, gearItems, cls.element)'), true)
const gearEdgeSource = await readFile('supabase/functions/player-stage-battle/index.ts', 'utf8')
const christmasMigration = await readFile('supabase/migrations/20270101195135_line_rangers_christmas_2026_gear.sql', 'utf8')
const christmasSourceEffectsMigration = await readFile('supabase/migrations/20270101232309_christmas_gear_original_source_effects.sql', 'utf8')
check('Server gear summon accepts the complete 18-template catalog', gearEdgeSource.includes('engine.GEAR.length !== 18'), true)
check('Christmas 9-star templates are registered in the server database catalog', ['christmas_snowman_hammer','christmas_tree_skate_boots','christmas_blessing_keychain'].every(id => christmasMigration.includes(id)), true)
check('Original non-combat Christmas source effects are persisted in the server catalog', christmasSourceEffectsMigration.includes('source_effects') && christmasSourceEffectsMigration.includes('rangerRegenerationTime') && christmasSourceEffectsMigration.includes('skillAttackCancelRate') && christmasSourceEffectsMigration.includes('rangerMineralCost'), true)
check('Christmas featured gear references original LINE Rangers icon files', ['christmas_snowman_hammer','christmas_tree_skate_boots','christmas_blessing_keychain'].map(id=>G.GEAR_BY_ID[id].icon), ['/gear/eq_2612_wpn_39_icon.png','/gear/eq_2612_amr_49_icon.png','/gear/eq_2612_acc_59_icon.png'])
check('Christmas original icon PNGs are present and valid', await Promise.all(['eq_2612_wpn_39_icon.png','eq_2612_amr_49_icon.png','eq_2612_acc_59_icon.png'].map(async name => (await readFile('public/gear/'+name)).subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))).then(xs=>xs.every(Boolean)), true)
check('Original non-combat Christmas effects are preserved for display', [G.GEAR_BY_ID.christmas_snowman_hammer.sourceEffects?.[0]?.value, G.GEAR_BY_ID.christmas_tree_skate_boots.sourceEffects?.map(x=>x.value), G.GEAR_BY_ID.christmas_blessing_keychain.sourceEffects?.[0]?.value], [-5,[4,-5],-5])
check('Gear banner uses the complete catalog dynamically for per-item odds', gachaPageSource.includes('gearGachaItemChance(GEAR.length)'), true)
check('Gear banner labels the full 18-item pool', gachaPageSource.includes('18 DESIGNED ITEMS'), true)
check('Christmas role categories match source: STR, AGI, INT', ['christmas_snowman_hammer','christmas_tree_skate_boots','christmas_blessing_keychain'].map(id=>G.GEAR_BY_ID[id].category), ['int','agi','str'])
check('Christmas 9-star fixed effects are active in combat stat calculation', [
  G.gearStatLines([{uid:'x',tpl:'christmas_snowman_hammer',level:0,subs:[],elem:{stat:'hit',value:1}}]).filter(x=>x.stat==='atk'||x.stat==='skillHit'),
  G.gearStatLines([{uid:'y',tpl:'christmas_blessing_keychain',level:0,subs:[],elem:{stat:'spd',value:1}}]).filter(x=>x.stat==='spd'||x.stat==='skillRes'),
], [[{stat:'atk',value:74},{stat:'skillHit',value:4}],[{stat:'spd',value:7},{stat:'skillRes',value:8.4}]])
check('Christmas role-type gear has no fabricated element match or elemental bonus', [G.GEAR_BY_ID.christmas_snowman_hammer.element, G.itemLines({uid:'n',tpl:'christmas_snowman_hammer',level:0,subs:[],elem:{stat:'hit',value:10}},'light').elemOn], ['neutral',false])
check('Christmas 3-piece set does not add invented bonuses', G.activeSetBonuses(['christmas_snowman_hammer','christmas_tree_skate_boots','christmas_blessing_keychain'].map((tpl,i)=>({uid:String(i),tpl,level:0,subs:[],elem:{stat:'hit',value:1}}))).flatMap(b=>b.stats??[]), [])
check('Database migration keeps the original 9-star base stats and role types', christmasMigration.includes("'atk',74,'int'") && christmasMigration.includes("'skillEvade',8.4,'agi'") && christmasMigration.includes("'spd',7,'str'"), true)

check('Equipped item labels resolve the localized template name, not the UID', gearPageSource.includes('GEAR_BY_ID[it.tpl]?.name[lang]'), true)
check('Gear equipped by another Ranger keeps the existing move-and-equip server action', gearPageSource.includes('owner&&owner!==hero.playId?w.moveEquip:w.equip') && gearPageSource.includes('onClick={()=>runEquip(it.uid)}'), true)
check('Gear ownership displays the actual localized Ranger name even when selected', gearPageSource.includes('owner?data.find(d=>d.playId===owner):undefined') && gearPageSource.includes('owner&&ownerRanger&&ownerRanger.gameplayCharacter.id!==hero.gameplayCharacter.id?<small className="rd-gear-owner"') && gearPageSource.includes('{w.equippedBy}: <strong>{ownerName}</strong>'), true)
check('Gear ownership does not expose playId or gear UID as the Ranger display name', gearPageSource.includes('characterNameOf(ownerRanger)') && !gearPageSource.includes('Equipped by another Ranger'), true)
const patchNotesSource = await readFile('src/play/PatchNotes.tsx', 'utf8')
check('Gear owner character-name fix is documented in in-game Patch Notes', patchNotesSource.includes('GEAR OWNER CHARACTER NAME & EQUIP CLARITY') && patchNotesSource.includes('แสดงชื่อเรนเจอร์จริงตามภาษาที่เลือก'), true)
check('Unknown gear templates remain visible instead of disappearing from inventory', gearPageSource.includes('unknownGear.length>0') && gearPageSource.includes('w.unrecognizedGear'), true)
check('All legacy local gear is clearly marked as server-unverified and read-only', gearPageSource.includes('w.legacyReadOnly'), true)
C.resetCollection()

// ── ใช้ได้จริงในจอดวล ──
const U = (id, stats, passives) => ({ rangerId: id, row: 'front', lane: 0, stats, role: 'fighter', passives })
const geared = G.effectiveStats(base, 11, blaze3, 'fire')
const b = new B.Battle([[U('a', geared, G.gearPassives(blaze3))], [U('b', base)]], 1)
const me = b.unit('0-front-0')
check('จอดวลรับค่าพลังจากเลเวล+อุปกรณ์ (ATK ไม่โดนโบนัสแถวหน้า)', me.atk, geared.atk)
check('จอดวลรับพาสซีฟจากเซ็ต 3 ชิ้น', b.passive(me, 'execute'), 25)

console.log(`\n${pass} ผ่าน · ${fail} ไม่ผ่าน`)
if (fail) process.exit(1)


// ── Server economy, idempotency and persistent battle snapshot contracts ──
const gearSqlContract = await readFile('supabase/migrations/20270101015330_server_authoritative_gear_inventory.sql', 'utf8')
const gearEconomyMigration = await readFile('supabase/migrations/20270102120000_daily_quests_and_gear_summon_gold_cost.sql', 'utf8')
const summonSqlContract = await readFile('supabase/migrations/20270101002631_server_authoritative_normal_summon.sql', 'utf8')
const latestGachaCostMigration = await readFile('supabase/migrations/20270102141000_fix_normal_gacha_gem_cost_to_match_ui.sql', 'utf8')
const gachaUiContract = await readFile('src/play/GachaPage.tsx', 'utf8')
const gearEdgeContract = await readFile('supabase/functions/player-stage-battle/index.ts', 'utf8')
const gearApiContract = await readFile('src/play/gearApi.ts', 'utf8')
check('Character summon UI and latest SQL migration both charge 100 / 900 Gems', gachaUiContract.includes('100 / 900 Gems') && latestGachaCostMigration.includes('then 100 else 900'), true)
check('Gear summon UI and latest server migration both charge 10,000 / 100,000 Gold', gachaUiContract.includes('10,000 / 100,000 Gold') && /v_cost\s*:=\s*case\s+when\s+p_count\s*=\s*1\s+then\s+10000\s+else\s+100000\s+end/i.test(gearEconomyMigration), true)
check('Gear summon request IDs are unique per player', /primary key \(user_id, request_id\)/.test(gearSqlContract.slice(gearSqlContract.indexOf('create table if not exists public.player_gear_summon_requests'), gearSqlContract.indexOf('create table if not exists public.player_gear_enhance_requests'))), true)
check('Gear summon retries return the stored result without charging twice', gearSqlContract.includes('if v_existing.result is not null then return v_existing.result; end if;') && gearSqlContract.includes('on conflict(user_id,request_id) do nothing'), true)
check('Gear summon locks the player profile before balance deduction', /from public\.player_profiles where user_id=p_user_id for update/.test(gearEconomyMigration), true)
check('Gear enhancement retries use an idempotent request ledger', gearSqlContract.includes('player_gear_enhance_requests') && gearSqlContract.includes('where user_id=p_user_id and request_id=p_request_id for update'), true)
check('Character summon retries use a per-player request ledger', summonSqlContract.includes('on conflict (user_id, request_id) do nothing') && summonSqlContract.includes('for update'), true)
check('Server gear sync reloads inventory and equipped slots from persistent tables', gearSqlContract.includes('from public.player_gear g where g.user_id=p_user_id') && gearSqlContract.includes('from public.player_equipment e where e.user_id=p_user_id'), true)
check('Server equip validates owned gear and player-owned Ranger', gearSqlContract.includes('where g.user_id=p_user_id and g.uid=p_gear_uid') && gearSqlContract.includes('where user_id=p_user_id and character_id=p_character_id'), true)
check('One gear item cannot be equipped to multiple Rangers simultaneously', gearSqlContract.includes('unique (user_id, gear_uid)'), true)
check('Battle start snapshots server-equipped gear and replay uses that snapshot', gearEdgeContract.includes('equippedGearSnapshot(userId, team, serviceKey)') && gearEdgeContract.includes('persistGearSnapshot("player_stage_battles"') && gearEdgeContract.includes('challenge.gear_snapshot && typeof challenge.gear_snapshot === "object"'), true)
check('Gear summon, enhancement and EXP APIs require caller-supplied retry-safe request IDs', /summonServerGear\(count: 1 \| 10, requestId: string\)/.test(gearApiContract) && /enhanceServerGear\(gearUid: string, requestId: string\)/.test(gearApiContract) && /useServerHeroExp\(characterId: string, requestId: string\)/.test(gearApiContract) && !/requestId: string = crypto\.randomUUID\(\)/.test(gearApiContract), true)
check('Gear EXP consumption has a per-player idempotency ledger and rejects changed character payloads', gearSqlContract.includes('player_gear_exp_requests') && gearSqlContract.includes('where user_id=p_user_id and request_id=p_request_id for update') && gearSqlContract.includes('EXP request id already used for another character'), true)
check('Gear API exposes server sync/equip/unequip/enhance actions', ['gear_sync','gear_equip','gear_unequip','gear_enhance'].every(action => gearApiContract.includes(action)), true)
