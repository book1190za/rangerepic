import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const css = await readFile('src/play/player.css', 'utf8')
const page = await readFile('src/play/GearPage.tsx', 'utf8')
const notes = await readFile('src/play/PatchNotes.tsx', 'utf8')

assert.match(css, /@media\(max-width:640px\)\{[^}]*\.rd-armory-slots>div\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/, 'mobile gear slots must use a compact two-column layout')
assert.match(css, /\.rd-armory-item footer button\{min-height:44px;flex:1 1 110px\}/, 'mobile gear actions must have touch-friendly 44px minimum height')
assert.match(css, /\.rd-armory-item-top b,\.rd-armory-item-top small\{overflow-wrap:anywhere\}/, 'long gear names and metadata must wrap instead of overflowing')
assert.match(page, /onClick=\{runUnequip\}/, 'unequip action remains wired')
assert.match(page, /onClick=\{\(\)=>runEquip\(it\.uid\)\}/, 'equip action remains wired')
assert.match(page, /onClick=\{\(\)=>runEnhance\(it\.uid\)\}/, 'enhance action remains wired')
assert.match(notes, /MOBILE ARMORY TOUCH & READABILITY/, 'in-game Patch Notes must document the mobile armory update')
console.log('✓ Mobile Armory responsive layout, touch targets, action wiring and Patch Notes')
