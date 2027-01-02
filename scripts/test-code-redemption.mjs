import { readFile, readdir } from 'node:fs/promises'
const [migrationFiles, migration, edge, api, modal, play, selection, notes] = await Promise.all([
  readdir('supabase/migrations'),
  readFile('supabase/migrations/20270101061525_first_clear_rewards_and_code_redemption.sql', 'utf8'),
  readFile('supabase/functions/player-stage-battle/index.ts', 'utf8'),
  readFile('src/play/stageBattleApi.ts', 'utf8'),
  readFile('src/play/RedeemCode.tsx', 'utf8'),
  readFile('src/play/PlayMode.tsx', 'utf8'),
  readFile('src/play/StageSelection.tsx', 'utf8'),
  readFile('src/play/PatchNotes.tsx', 'utf8'),
])
const assert = (ok, label) => { console.log((ok ? '✓ ' : '✗ ') + label); if (!ok) process.exitCode = 1 }
assert(migrationFiles.includes('20270102130000_reapply_increased_gacha_odds_and_daily_income.sql'), 'the distinct gacha and daily-income migration is preserved')
assert(!migrationFiles.includes('20270102130000_add_second_community_gift_code.sql'), 'the duplicate community gift-code migration is removed')
assert(migration.includes('if v_first_clear then') && migration.includes("values (p_user_id, 'exp_tome', 1), (p_user_id, 'basic_stone', 1)"), 'guaranteed consumables are awarded only on the first stage clear')
assert(migration.includes("values (p_user_id, 'advanced_stone', 1)") && migration.includes('if v_battle.stage_order % 5 = 0 then'), 'first-clear boss stages include the advanced stone reward')
assert(migration.includes('create table if not exists private.redemption_codes') && migration.includes('create table if not exists private.player_code_redemptions'), 'promo code and redemption ledger stay in the private schema')
assert(migration.includes('primary key (user_id, code)'), 'a database uniqueness constraint prevents one account redeeming the same code twice')
assert(migration.includes("values ('DARK2027', 300, 30000, null, true)"), 'the starter code grants 300 gems and 30000 gold')
assert(migration.includes('for update') && migration.includes('v_code.max_redemptions'), 'code capacity and redemption are serialized server-side')
assert(migration.includes('revoke all on function private.player_redeem_code(uuid, text) from public, anon, authenticated'), 'redemption RPC is not callable by browser roles')
assert(edge.includes('body.action === "redeem_code"') && edge.includes('player_redeem_code'), 'authenticated Edge Function routes code claims to the database')
assert(edge.includes('/^[A-Z0-9-]{4,32}$/'), 'server validates normalized code input')
assert(api.includes('redeemPlayerCode(code: string)') && api.includes("action: 'redeem_code'"), 'browser uses the authenticated server API')
assert(modal.includes('DARK2027') && modal.includes('300 เพชร') && modal.includes('30,000 ทอง'), 'the redemption dialog advertises the starter rewards')
assert(modal.includes('DARKGIFT27') && modal.includes('150 เพชร') && modal.includes('15,000 ทอง'), 'the redemption dialog advertises the second community gift')
assert(modal.includes('applyServerProfile(result.profile)'), 'successful redemption synchronizes the server wallet into the local profile')
assert(play.includes('<RedeemCode') && play.includes('firstClearReward && stageDef ? stageGuaranteedItemsFor(stageDef)'), 'the game shows redemption and only displays guaranteed items when the server marks first clear')
assert(selection.includes('FIRST-CLEAR GUARANTEED ITEMS') && selection.includes('stageGuaranteedItemsFor(detailStage)'), 'stage preview identifies first-clear-only guaranteed rewards')
assert(notes.includes('FIRST CLEAR + REDEEM CODE'), 'patch notes announce the new rewards and code system')
assert(notes.includes('DARKGIFT27') && notes.includes('150 เพชร'), 'patch notes explain the second community gift code')
if (process.exitCode) process.exit(1)
