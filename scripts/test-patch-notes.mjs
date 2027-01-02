import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const patch = await readFile('src/play/PatchNotes.tsx', 'utf8')
const styles = await readFile('src/play/patch-notes.css', 'utf8')
const app = await readFile('src/play/PlayMode.tsx', 'utf8')
const packageJson = JSON.parse(await readFile('package.json', 'utf8'))

assert.match(patch, /FOUR-SLOT FORMATION & TEAM NAVIGATION/, 'latest patch notes must describe the real four-slot formation')
assert.match(patch, /เปลี่ยนจากการจัดแสดงเรนเจอร์ 3 ช่องแบบเดิม เป็นทีมต่อสู้ Formation 4 ช่อง/, 'latest note must clarify that the old three-slot showcase was superseded')
assert.match(patch, /MIKU COLLAB DATA TRANSPARENCY/, 'latest patch notes must describe Miku collaboration data provenance')
assert.match(patch, /HP\/ATK ต้นฉบับของ Luka และ Rin ยังไม่มีข้อมูลแหล่งที่มายืนยัน/, 'patch notes must not claim unverified original stats')
assert.match(patch, /ค่าตัวเลขที่จำเป็นต่อการเล่นของ Luka และ Rin ถูกระบุเป็นค่าปรับสมดุลของ RangersDark/, 'patch notes must distinguish game balance values from source stats')
assert.match(patch, /GEAR SUMMON SERVER SAFETY/, 'latest patch notes must describe gear summon safety')
assert.match(patch, /rd-patch-new/, 'new entries must render a NEW marker')
assert.match(styles, /\.rd-patch-new/, 'NEW marker must have visible styling')
assert.match(app, /stage === 'patchnotes' \? <PatchNotes/, 'patch notes must remain wired into the game route')
assert.match(app, /PATCH NOTES/, 'players must have a visible navigation entry to patch notes')
assert.ok(packageJson.scripts.test.includes('node scripts/test-patch-notes.mjs'), 'patch notes regression must run in npm test')
console.log('✓ In-game Patch Notes cover four-slot formation, Miku stat provenance and gear safety; NEW markers and navigation are wired.')
