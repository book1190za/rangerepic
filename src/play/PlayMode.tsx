// Player frontend: only authored Gameplay classes enter the roster or battle.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { listRangers, loadRangerConfig } from '@/lib/rangerApi'
import { loadRangerAssets } from '@/lib/rangerAssets'
import { migrateRangerConfig, withDefaultGround, type ActionName, type Row } from '@/lib/rangerConfig'
import { Battle, type Team, type Unit, type UnitSetup } from './battle'
import { BattleScene, VIEW_H, VIEW_W, type RangerKit } from './battleScene'
import { toggleUnitCard, type HudHit } from './battleHud'
import { LANG_LABEL, cycleLang, setLang, statusLabel, type Lang } from './i18n'
import { toggleCutins } from '@/lib/cutin'
import SoundSettings from './SoundSettings'
import RedeemCode from './RedeemCode'
import { playGameSfx, setMusicScene, unlockGameAudio } from './audio'
import TeamBuilder from './TeamBuilder'
import { SLOT_KEYS, emptyTeam, cleanFormation, buildPlayerRoster, filterOwnedRoster, type Formation, type RangerData } from './playerRoster'
import Lobby from './Lobby'
import { ClassSelection, localizedName, nameOf } from './ClassSelection'
import { canFullscreen, enterGameFullscreen, inAppBrowser, isIOS, isTouchDevice, openInExternalBrowser, useFullscreen } from './screen'
import { ui, useLang } from './uiText'
import { loadGameplayCatalog } from '@/lib/gameplayApi'
import { DEFAULT_BATTLE_RULES, type BattleRulesV1 } from '@/lib/gameplaySchema'
import { loadAdventureCatalog } from '@/lib/adventureApi'
import { enemyAsCombatClass, newGameplayStage, type GameplayEnemy, type GameplayStage } from '@/lib/adventureSchema'
import { adaptRangerConfigForGameplay } from '@/lib/gameplayAdapter'
import { ENERGY_STONE_FULL } from './energyStone'
import StageSelection from './StageSelection'
import { syncStageClears } from './stageProgress'
import { STAGE_DROP_ITEMS, stageGuaranteedItemsFor, type StageDropId } from './stageDrops'
import { applyServerProfile } from './profile'
import './player.css'
import PWAInstall from './PWAInstall'
import AccountPanel from './AccountPanel'
import GachaPage from './GachaPage'
import GearPage from './GearPage'
import GuildPage from './GuildPage'
import PatchNotes from './PatchNotes'
import DailyQuestsPage from './DailyQuestsPage'
import TowerPage from './TowerPage'
import { buildTowerFloor } from './towerCatalog'
import { type RaidBoss } from './guildApi'
import { heartbeatPlayerPresence, getOnlinePlayerCount, initializeServerProgress } from './account'
import { startPlayerStageBattle, finishPlayerStageBattle, failPlayerStageBattle, cancelPlayerStageBattle, startPlayerGuildRaidBattle, finishPlayerGuildRaidBattle, cancelPlayerGuildRaidBattle, startPlayerTowerBattle, finishPlayerTowerBattle, failPlayerTowerBattle, cancelPlayerTowerBattle, getPendingBattleRequest, clearPendingBattleRequestId, type StageBattleFinish, type StageWaveActionLog, type StageTeamSlot, type TowerServerTeamSlot } from './stageBattleApi'
import { ensureStarterCharacters, useCollection, heroStats, heroPassives, heroLevel, equippedItems, applyServerCollection, applyServerGear } from './collection'
import { syncPlayerGear } from './gearApi'
import { enemyBattleStats, playerBattleStats } from './stageBattleSimulation'

type Page = 'lobby' | 'stages' | 'team' | 'tower' | 'setup' | 'characters' | 'gacha' | 'gear' | 'guild' | 'patchnotes' | 'dailyquests'
const APP_BASE_PATH = (() => {
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
  try {
    const path = new URL('.', manifest?.href || location.href).pathname
    return path.endsWith('/') ? path : path + '/'
  } catch { return '/' }
})()
const appRoute = (path = '') => APP_BASE_PATH + path.replace(/^\/+/, '')
const pageFromPath = (): Page => {
  const path = location.pathname.replace(/\/+$/, '').toLowerCase()
  return path.endsWith('/stages') ? 'stages' : path.endsWith('/team') ? 'team' : path.endsWith('/characters') ? 'characters' : path.endsWith('/gacha') ? 'gacha' : path.endsWith('/gear') ? 'gear' : path.endsWith('/guild') ? 'guild' : path.endsWith('/patch-notes') ? 'patchnotes' : path.endsWith('/daily-quests') ? 'dailyquests' : path.endsWith('/tower') ? 'tower' : 'lobby'
}
const FORMATION_KEY = 'lr:formation'
const MAX_CANVAS_W = 2560
const SPEED_STEPS = [1, 2, 4]
const RIPPLE_MS = 600
const MAX_RIPPLES = 6
const LONG_PRESS_MS = 1000
const DRAG_THRESHOLD = 14

type BattleGesture = {
  pointerId: number
  mode: 'unit' | 'skill'
  sourceUid: string | null
  startView: { x: number; y: number }
  moved: boolean
  longPressed: boolean
}
type DragLine = { x1: number; y1: number; x2: number; y2: number; mode: 'unit' | 'skill' }
function savedFormation(): unknown {
  try { return JSON.parse(localStorage.getItem(FORMATION_KEY) ?? 'null') } catch { return null }
}

export default function PlayMode({ onSessionChange }: { onSessionChange?: (authenticated: boolean) => void } = {}) {
  const lang = useLang()
  const [data, setData] = useState<RangerData[]>([])
  const collection = useCollection()
  const ownedData = useMemo(() => filterOwnedRoster(data, collection.ownedCharacters), [data, collection.ownedCharacters])
  const [rules, setRules] = useState<BattleRulesV1>(DEFAULT_BATTLE_RULES)
  const [enemies, setEnemies] = useState<GameplayEnemy[]>([])
  const [stages, setStages] = useState<GameplayStage[]>([])
  const [assetItems, setAssetItems] = useState<Awaited<ReturnType<typeof listRangers>>>([])
  const [selectedStage, setSelectedStage] = useState<GameplayStage | null>(null)
  const [raidMode, setRaidMode] = useState(false)
  const [towerMode, setTowerMode] = useState(false)
  const [towerFloor, setTowerFloor] = useState(0)
  const [towerRequestIdOverride, setTowerRequestIdOverride] = useState<string | null>(null)
  const [battleEnemies, setBattleEnemies] = useState<GameplayEnemy[]>([])
  const [formation, setFormation] = useState<Formation>([emptyTeam(), emptyTeam()])
  const [stage, setStage] = useState<Page | 'loading' | 'battle'>(pageFromPath)
  const goToTeam = () => { history.pushState({}, '', appRoute('team')); setStage('team') }
  const goToLobby = () => { history.pushState({}, '', appRoute()); setStage('lobby') }
  const [ready, setReady] = useState(false)
  const [onlinePlayers, setOnlinePlayers] = useState<number | null>(null)
  const [ownershipReady, setOwnershipReady] = useState(false)
  const [ownershipError, setOwnershipError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [message, setMessage] = useState('')
  const [notice, setNotice] = useState('')
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [kits, setKits] = useState<Map<string, RangerKit> | null>(null)
  const [seed, setSeed] = useState(1)
  const [stageBattleId, setStageBattleId] = useState<string | null>(null)
  const [raidBattleId, setRaidBattleId] = useState<string | null>(null)
  const [autoNextStage, setAutoNextStage] = useState(false)
  const stageRequestIdentity = useRef<string | null>(null)
  const raidRequestIdentity = useRef<string | null>(null)
  const towerRequestIdentity = useRef<string | null>(null)
  const startLock = useRef(false)


  useEffect(() => {
    let active = true
    let busy = false
    const refreshPresence = async () => {
      if (busy || document.visibilityState === 'hidden') return
      busy = true
      try {
        const count = await heartbeatPlayerPresence()
        if (active) setOnlinePlayers(count)
      } catch {
        try {
          const count = await getOnlinePlayerCount()
          if (active) setOnlinePlayers(count)
        } catch {
          if (active) setOnlinePlayers(null)
        }
      } finally {
        busy = false
      }
    }
    void refreshPresence()
    const timer = window.setInterval(() => { void refreshPresence() }, 30_000)
    const onVisible = () => { if (document.visibilityState === 'visible') void refreshPresence() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  useEffect(() => { document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : lang === 'jp' ? 'ja' : lang }, [lang])
  useEffect(() => {
    const unlock = () => unlockGameAudio()
    const click = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element) || target.closest('.rd-sound-settings')) return
      const button = target.closest('button')
      if (button && !button.disabled) playGameSfx('ui')
    }
    window.addEventListener('pointerdown', unlock, { once: true, passive: true })
    window.addEventListener('keydown', unlock, { once: true })
    document.addEventListener('click', click, true)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
      document.removeEventListener('click', click, true)
    }
  }, [])
  useEffect(() => {
    const back = () => setStage(current => current === 'battle' || current === 'loading' ? current : pageFromPath())
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  useEffect(() => {
    let cancelled = false
    setReady(false)
    setLoadError('')
    void (async () => {
      try {
        const namedLoad = async <T,>(label: string, task: Promise<T>): Promise<T> => {
          try { return await task } catch (error) {
            throw new Error(label + ' — ' + (error instanceof Error ? error.message : String(error)))
          }
        }
        const [assets, catalog, adventure] = await Promise.all([
          namedLoad('เรนเจอร์และไฟล์ภาพ', listRangers()),
          namedLoad('ตัวละครและอาชีพ', loadGameplayCatalog()),
          namedLoad('ข้อมูลด่านและศัตรู', loadAdventureCatalog()),
        ])
        const approved = new Set(assets.filter(a => a.approved).map(a => a.id))
        const ids = [...new Set(catalog.classes.map(c => c.assetVariantId))].filter(id => approved.has(id))
        const configs = new Map(await Promise.all(ids.map(async id => {
          const config = await loadRangerConfig(id)
          if (!config) throw new Error(`ไม่สามารถโหลดภาพตัวละครได้: ${id}`)
          return [id, migrateRangerConfig(config)] as const
        })))
        const rows = buildPlayerRoster(catalog, assets, configs)
        ensureStarterCharacters([...new Set(rows.map(row => row.gameplayCharacter.id))])
        if (cancelled) return
        setData(rows)
        setRules(catalog.rules)
        setEnemies(adventure.enemies)
        setStages(adventure.stages)
        setAssetItems(assets)
        setFormation(cleanFormation(savedFormation(), rows))
        setReady(true)
      } catch (error) {
        if (!cancelled) setLoadError(`โหลดข้อมูลตัวละครไม่สำเร็จ: ${String(error)}`)
      }
    })()
    return () => { cancelled = true }
  }, [attempt])
  useEffect(() => {
    if (!ready) return
    try { localStorage.setItem(FORMATION_KEY, JSON.stringify(formation)) } catch { /* optional persistence */ }
  }, [formation, ready])

  useEffect(() => {
    if (!ready || !data.length) return
    let cancelled = false
    void initializeServerProgress().then(snapshot => {
      if (cancelled) return
      const classToCharacter = Object.fromEntries(data.map(item => [item.playId, item.gameplayCharacter.id]))
      applyServerCollection(snapshot.characters, snapshot.inventory, classToCharacter)
      const serverOwnedRoster = filterOwnedRoster(data, snapshot.characters.map(character => character.character_id))
      setFormation(current => cleanFormation(current, serverOwnedRoster))
      syncStageClears(snapshot.stage_clears.map(item => item.stage_id))
      const profile = snapshot.profile
      applyServerProfile(profile)
      setOwnershipError('')
      setOwnershipReady(true)
    }).catch(error => {
      if (!cancelled) setOwnershipError('ตรวจสอบสิทธิ์ตัวละครจากเซิร์ฟเวอร์ไม่สำเร็จ กรุณาโหลดหน้าเกมใหม่ · ' + (error instanceof Error ? error.message : String(error)))
    })
    return () => { cancelled = true }
  }, [ready, data])

  const startInternal = async (stageOverride: GameplayStage | null = selectedStage) => {
    if (!ownershipReady) {
      setMessage(ownershipError || 'กำลังตรวจสอบสิทธิ์ตัวละครจากเซิร์ฟเวอร์ กรุณารอสักครู่')
      return
    }
    const targetStage = stageOverride
    let cleaned = cleanFormation(formation, ownedData)
    const playerReady = SLOT_KEYS.some(key => cleaned[0][key])
    const practiceReady = cleaned.every(team => SLOT_KEYS.some(key => team[key]))
    if (targetStage ? !playerReady : !practiceReady) return

    // Recover the exact team payload bound to an outstanding idempotency key.
    // This safely resumes a server-created challenge without charging energy twice.
    let pendingStart: { requestId: string; team: StageTeamSlot[] } | null = null
    if (targetStage) {
      try {
        const currentTeam: StageTeamSlot[] = SLOT_KEYS.flatMap(key => {
          const playId = cleaned[0][key]
          if (!playId) return []
          const row = ownedData.find(item => item.playId === playId)
          if (!row) return []
          const [position, lane] = key.split('-') as [Row, string]
          return [{ classId: row.playId, characterId: row.gameplayCharacter.id, row: position, lane: Number(lane) }]
        })
        const identity = raidMode ? targetStage.id.replace(/^guild-raid-/, '') : towerMode ? String(towerFloor) : targetStage.id
        const requestContext = raidMode
          ? JSON.stringify({ bossId: identity, team: currentTeam })
          : towerMode
            ? JSON.stringify({ floor: towerFloor, team: currentTeam })
            : JSON.stringify({ stageId: targetStage.id, team: currentTeam })
        const pendingScope = raidMode ? 'guild-raid' : towerMode ? 'tower' : 'campaign'
        const pending = await getPendingBattleRequest(pendingScope, identity, requestContext, towerMode ? towerRequestIdOverride ?? undefined : undefined)
        if (towerMode) setTowerRequestIdOverride(null)
        let resumeTeam = currentTeam
        if (!pending.contextMatches) {
          const saved = JSON.parse(pending.context) as { stageId?: string; bossId?: string; floor?: number; team?: StageTeamSlot[] }
          const identityMatches = raidMode ? saved.bossId === identity : towerMode ? saved.floor === towerFloor : saved.stageId === targetStage.id
          if (!identityMatches || !Array.isArray(saved.team) || saved.team.length < 1 || saved.team.length > 4) {
            throw new Error('พบรายการต่อสู้ค้าง แต่ข้อมูลทีมเดิมไม่ถูกต้อง กรุณาติดต่อผู้ดูแล')
          }
          const seenCharacters = new Set<string>()
          const seenSlots = new Set<string>()
          const restoredPlayIds = new Map<string, string>()
          resumeTeam = saved.team.map(rawSlot => {
            const slot = rawSlot as StageTeamSlot & { class_id?: string; character_id?: string }
            const characterId = typeof slot?.characterId === 'string' ? slot.characterId : typeof slot?.character_id === 'string' ? slot.character_id : ''
            const classId = typeof slot?.classId === 'string' ? slot.classId : typeof slot?.class_id === 'string' ? slot.class_id : ''
            const row = slot?.row
            const lane = Number(slot?.lane)
            const slotKey = `${row}-${lane}` as typeof SLOT_KEYS[number]
            // The server-synced account snapshot is authoritative for ownership.
            // Resolve the visible class by character ID, but preserve the exact
            // original class ID in the pending payload for idempotent recovery.
            const roster = data.find(item => item.gameplayCharacter.id === characterId)
            const isOwned = collection.ownedCharacters.includes(characterId)
            if (!characterId || !classId || !isOwned || !roster || !SLOT_KEYS.includes(slotKey) || !Number.isInteger(lane) || seenCharacters.has(characterId) || seenSlots.has(slotKey)) {
              throw new Error('กู้คืนทีมเดิมไม่ได้: ตรวจไม่พบตัวละครที่เป็นเจ้าของในข้อมูลบัญชี หรือช่องทีมเดิมไม่ถูกต้อง')
            }
            seenCharacters.add(characterId)
            seenSlots.add(slotKey)
            restoredPlayIds.set(slotKey, roster.playId)
            return { classId, characterId, row: row as StageTeamSlot['row'], lane }
          })
          const restored = [emptyTeam(), cleaned[1]] as Formation
          for (const slot of resumeTeam) {
            const key = `${slot.row}-${slot.lane}` as typeof SLOT_KEYS[number]
            const currentPlayId = restoredPlayIds.get(key)
            if (!currentPlayId) throw new Error('ไม่สามารถคืนค่าตัวละครเดิมลงช่องทีมได้')
            restored[0][key] = currentPlayId
          }
          cleaned = restored
          setFormation(restored)
          setMessage('กู้คืนทีมเดิมสำหรับรายการต่อสู้ที่ค้างอยู่แล้ว')
        }
        pendingStart = { requestId: pending.requestId, team: resumeTeam }
        if (raidMode) raidRequestIdentity.current = identity
        else if (towerMode) towerRequestIdentity.current = identity
        else stageRequestIdentity.current = targetStage.id
      } catch (error) {
        setMessage('โหลดการต่อสู้ไม่สำเร็จ: ' + (error instanceof Error ? error.message : String(error)))
        return
      }
    }

    setFormation(cleaned)
    setMessage('')
    setStage('loading')
    if (isTouchDevice()) enterGameFullscreen()

    const playerPlayIds = (targetStage ? Object.values(cleaned[0]) : cleaned.flatMap(t => Object.values(t))).filter((x): x is string => !!x)
    const playerAssetIds = playerPlayIds.map(id => ownedData.find(d => d.playId === id)?.item.id).filter((x): x is string => !!x)
    const stageAssetIds = targetStage
      ? targetStage.waves.flatMap(w => w.enemies.map(row => enemies.find(e => e.id === row.enemyId)?.assetVariantId).filter((x): x is string => !!x))
      : []
    const ids = [...new Set([...playerAssetIds, ...stageAssetIds])]
    const map = new Map<string, RangerKit>()
    setProgress({ done: 0, total: ids.length })
    try {
      for (const [i, id] of ids.entries()) {
        const assetItem = assetItems.find(a => a.id === id)
        if (!assetItem) throw new Error(`ไม่พบไฟล์ภาพตัวละคร: ${id}`)
        // Keep the battle kit on the original asset config. Gameplay animation
        // mapping is class-specific and is applied per UnitView in BattleScene.
        // Reusing an already-adapted roster config here would make classes that share
        // one assetVariantId inherit another class's visual action mapping.
        const raw = migrateRangerConfig(await loadRangerConfig(id) ?? (() => { throw new Error(`ไม่สามารถโหลดการตั้งค่าภาพตัวละคร: ${id}`) })())
        const assets = await loadRangerAssets(id, assetItem.bullets)
        const config = withDefaultGround(raw, assets.geometry.autoStand)
        map.set(id, { assets, config, info: null })
        setProgress({ done: i + 1, total: ids.length })
      }
      let challenge: Awaited<ReturnType<typeof startPlayerStageBattle>> | null = null
      let raidChallenge: Awaited<ReturnType<typeof startPlayerGuildRaidBattle>> | null = null
      let towerChallenge: Awaited<ReturnType<typeof startPlayerTowerBattle>> | null = null
      if (targetStage) {
        const team: StageTeamSlot[] = pendingStart?.team ?? SLOT_KEYS.flatMap(key => {
          const playId = cleaned[0][key]
          if (!playId) return []
          const row = ownedData.find(item => item.playId === playId)
          if (!row) return []
          const [position, lane] = key.split('-') as [Row, string]
          return [{ classId: row.playId, characterId: row.gameplayCharacter.id, row: position, lane: Number(lane) }]
        })
        if (raidMode) {
          const bossId = targetStage.id.replace(/^guild-raid-/, '')
          const requestId = pendingStart?.requestId
          if (!requestId) throw new Error('ไม่พบรหัสคำขอกิลเรดที่ต้องกู้คืน')
          raidChallenge = await startPlayerGuildRaidBattle(bossId, team, requestId)
          setRaidBattleId(raidChallenge.battle_id)
        } else if (towerMode) {
          const requestId = pendingStart?.requestId
          if (!requestId) throw new Error('ไม่พบรหัสคำขอหอคอยที่ต้องกู้คืน')
          towerChallenge = await startPlayerTowerBattle(towerFloor, team, requestId)
          setStageBattleId(towerChallenge.battle_id)
        } else {
          const requestId = pendingStart?.requestId
          if (!requestId) throw new Error('ไม่พบรหัสคำขอเริ่มด่านที่ต้องกู้คืน')
          challenge = await startPlayerStageBattle(targetStage, team, requestId)
          setStageBattleId(challenge.battle_id)
          const classToCharacter = Object.fromEntries(data.map(item => [item.playId, item.gameplayCharacter.id]))
          applyServerCollection(challenge.characters, challenge.inventory, classToCharacter)
          syncStageClears(challenge.stage_clears.map(item => item.stage_id))
          applyServerProfile(challenge.profile)
        }
      }
      // Load the server-owned loadout before constructing live battle units.
      const classToCharacter = Object.fromEntries(data.map(item => [item.playId, item.gameplayCharacter.id]))
      const gearSnapshot = await syncPlayerGear()
      applyServerGear(gearSnapshot.gear, gearSnapshot.equipment, gearSnapshot.inventory, classToCharacter)
      setKits(map)
      setSeed(challenge?.seed ?? raidChallenge?.seed ?? towerChallenge?.seed ?? (Date.now() % 100000))
      setStage('battle')
    } catch (error) {
      for (const kit of map.values()) kit.assets.dispose()
      setMessage(`โหลดการต่อสู้ไม่สำเร็จ: ${String(error)}`)
      setStage('setup')
    }
  }
  // Lock synchronously before the first await. Otherwise rapid taps can create
  // multiple server challenges for one stage and charge energy more than once.
  const start = async (stageOverride: GameplayStage | null = selectedStage) => {
    if (startLock.current) return
    startLock.current = true
    try {
      await startInternal(stageOverride)
    } finally {
      startLock.current = false
    }
  }
  const backToSetup = () => {
    if (stageBattleId && towerMode) void cancelPlayerTowerBattle(stageBattleId).then(async () => {
      if (towerRequestIdentity.current) await clearPendingBattleRequestId('tower', towerRequestIdentity.current)
      towerRequestIdentity.current = null
    }).catch(() => {})
    else if (stageBattleId) void cancelPlayerStageBattle(stageBattleId).then(async () => {
      if (stageRequestIdentity.current) await clearPendingBattleRequestId('campaign', stageRequestIdentity.current)
      stageRequestIdentity.current = null
    }).catch(() => {})
    if (raidBattleId) void cancelPlayerGuildRaidBattle(raidBattleId).then(async () => {
      if (raidRequestIdentity.current) await clearPendingBattleRequestId('guild-raid', raidRequestIdentity.current)
      raidRequestIdentity.current = null
    }).catch(() => {})
    setStageBattleId(null)
    setRaidBattleId(null)
    if (kits) for (const kit of kits.values()) kit.assets.dispose()
    setKits(null)
    if (raidMode) { setRaidMode(false); setSelectedStage(null); setStage('guild') }
    else if (towerMode) { setTowerMode(false); setSelectedStage(null); setBattleEnemies([]); setStage('tower') }
    else setStage('setup')
  }
  const startTowerFloor = (floor: number, resume?: { requestId: string; team: TowerServerTeamSlot[] }) => {
    try {
      const built = buildTowerFloor(floor, enemies)
      setTowerMode(true)
      setTowerFloor(floor)
      setTowerRequestIdOverride(resume?.requestId ?? null)
      setBattleEnemies(built.enemies)
      setRaidMode(false)
      setSelectedStage(built.stage)
      setMessage('จัดทีมเรนเจอร์สำหรับหอคอย ชั้น ' + floor + ' · ไม่มีค่าใช้พลังงาน')
      setStage('setup')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'ไม่สามารถเตรียมชั้นหอคอยได้')
    }
  }
  const startGuildRaid = (boss: RaidBoss) => {
    const enemy = enemies.find(item => item.assetVariantId === boss.asset_variant_id)
    if (!enemy) { setMessage('ไม่พบข้อมูลศัตรูของบอสประจำสัปดาห์ จึงยังเริ่มกิลเรดไม่ได้'); return }
    const raidStage = newGameplayStage('guild-raid-' + boss.id)
    raidStage.chapter = 0
    raidStage.order = 0
    raidStage.names = { th: boss.name, en: boss.name, zh: boss.name, jp: boss.name }
    raidStage.description = boss.description
    raidStage.mapImage = stages[0]?.mapImage ?? '/maps/map1_full.jpg'
    raidStage.waves = [{ id: 'guild-boss', name: boss.name, enemies: [{ enemyId: enemy.id, slot: 'front-0' }] }]
    setTowerMode(false)
    setBattleEnemies([])
    setRaidMode(true)
    setSelectedStage(raidStage)
    setMessage('จัดทีมเรนเจอร์สำหรับกิลเรด แล้วเริ่มต่อสู้แบบ Turn-Based')
    setStage('setup')
  }
  if (stage === 'battle' && kits) return <BattleView key={`${seed}:${selectedStage?.id ?? 'practice'}`} formation={formation} kits={kits} seed={seed} data={data} rules={rules} stageDef={selectedStage} enemies={battleEnemies.length ? battleEnemies : enemies} isGuildRaid={raidMode} isTower={towerMode} stageBattleId={stageBattleId} raidBattleId={raidBattleId} autoNextStage={autoNextStage} onToggleAutoNextStage={() => setAutoNextStage(enabled => !enabled)} onStageComplete={async (battleId, actionLogs) => {
    if (towerMode) {
      const result = await finishPlayerTowerBattle(battleId, actionLogs)
      if (towerRequestIdentity.current) await clearPendingBattleRequestId('tower', towerRequestIdentity.current)
      towerRequestIdentity.current = null
      setStageBattleId(null)
      if (result.won && result.profile && result.characters && result.inventory) {
        const classToCharacter = Object.fromEntries(data.map(item => [item.playId, item.gameplayCharacter.id]))
        applyServerCollection(result.characters, result.inventory, classToCharacter)
        applyServerProfile(result.profile)
      }
      return {
        battle_id: battleId,
        stage_id: 'tower-' + towerFloor,
        won: result.won,
        first_clear: result.first_clear,
        rewards: result.rewards ? {
          gold: result.rewards.gold, gems: result.rewards.gems, account_exp: result.rewards.account_exp,
          hero_exp_each: result.rewards.hero_exp_each, drop_id: result.rewards.item_id, drop_amount: result.rewards.item_quantity,
        } : null,
        profile: result.profile,
        characters: result.characters,
        inventory: result.inventory,
        stage_clears: [],
        battle: result.battle,
      } as StageBattleFinish
    }
    const result = await finishPlayerStageBattle(battleId, actionLogs)
    if (stageRequestIdentity.current) await clearPendingBattleRequestId('campaign', stageRequestIdentity.current)
    stageRequestIdentity.current = null
    setStageBattleId(null)
    if (result.won && result.profile && result.characters && result.inventory && result.stage_clears) {
      const classToCharacter = Object.fromEntries(data.map(item => [item.playId, item.gameplayCharacter.id]))
      applyServerCollection(result.characters, result.inventory, classToCharacter)
      syncStageClears(result.stage_clears.map(item => item.stage_id))
      applyServerProfile(result.profile)
    }
    return result
  }} onStageFail={async battleId => {
    if (towerMode) {
      await failPlayerTowerBattle(battleId)
      if (towerRequestIdentity.current) await clearPendingBattleRequestId('tower', towerRequestIdentity.current)
      towerRequestIdentity.current = null
    } else {
      await failPlayerStageBattle(battleId)
      if (stageRequestIdentity.current) await clearPendingBattleRequestId('campaign', stageRequestIdentity.current)
      stageRequestIdentity.current = null
    }
    setStageBattleId(null)
  }} onRaidComplete={async (battleId, actionLogs, timedOut) => {
    const result = await finishPlayerGuildRaidBattle(battleId, actionLogs, timedOut)
    if (raidRequestIdentity.current) await clearPendingBattleRequestId('guild-raid', raidRequestIdentity.current)
    raidRequestIdentity.current = null
    setRaidBattleId(null)
    return { won: result.won, damage: result.damage }
  }} onBack={backToSetup} onRestart={() => {
    if (selectedStage) backToSetup()
    else setSeed(s => s + 1)
  }} onNext={() => {
    if (raidMode) { backToSetup(); return }
    if (towerMode) {
      if (kits) for (const kit of kits.values()) kit.assets.dispose()
      setKits(null)
      setStageBattleId(null)
      setTowerMode(false)
      setSelectedStage(null)
      setBattleEnemies([])
      setStage('tower')
      return
    }
    const ordered = [...stages].sort((a, b) => a.chapter - b.chapter || a.order - b.order)
    const index = ordered.findIndex(item => item.id === selectedStage?.id)
    const next = index >= 0 ? ordered[index + 1] : undefined
    if (kits) for (const kit of kits.values()) kit.assets.dispose()
    setKits(null)
    if (next) {
      setSelectedStage(next)
      void start(next)
    } else {
      setStage('stages')
    }
  }} />

  return <div className="play-app ep-app ep-new-year">
    <div className="ep-game-shell">
      <header className="ep-game-topbar">
        <button className="ep-brand" onClick={() => { if (stage !== 'loading') setStage('lobby') }}>RANGERS<span>DARK</span><small>NEW YEAR FESTIVAL · 2027</small></button>
        <div className="ep-topbar-right"><div className="ep-online-count" role="status" aria-live="polite"><i /> <span>ผู้เล่นออนไลน์</span><b>{onlinePlayers === null ? '—' : onlinePlayers.toLocaleString('th-TH')}</b></div><PWAInstall /><AccountPanel onSessionChange={onSessionChange} /><RedeemCode onRedeemed={() => setNotice('แลกรหัสสำเร็จ! ของรางวัลถูกเพิ่มเข้าบัญชีแล้ว')} /><SoundSettings /><LangSwitch /></div>
      </header>
      <div className="ep-game-body">
        <nav className="ep-game-nav" aria-label={ui("lobby")}>
          <button className={stage === 'lobby' ? 'active' : ''} onClick={() => setStage('lobby')}><b>⌂</b><span>{ui("lobby")}</span></button>
          <button className={stage === 'stages' ? 'active' : ''} onClick={() => setStage('stages')}><b>⚔</b><span>{ui("navStages")}</span></button>
          <button className={stage === 'characters' ? 'active' : ''} onClick={() => setStage('characters')}><b>♙</b><span>{ui("navCharacters")}</span></button>
          <button className={stage === 'setup' || stage === 'team' ? 'active' : ''} onClick={goToTeam}><b>✥</b><span>{ui("navTeam")}</span></button>
          <button className={stage === 'gacha' ? 'active' : ''} onClick={() => setStage('gacha')}><b>✦</b><span>GACHA</span></button>
          <button className={stage === 'gear' ? 'active' : ''} onClick={() => setStage('gear')}><b>⚒</b><span>ARMORY</span></button>
          <button className={stage === 'guild' ? 'active' : ''} onClick={() => setStage('guild')}><b>♛</b><span>GUILD</span></button>
          <button className={stage === 'patchnotes' ? 'active' : ''} onClick={() => { history.pushState({}, '', appRoute('patch-notes')); setStage('patchnotes') }}><b>▤</b><span>PATCH NOTES</span></button>
        </nav>
        <main className="ep-game-content">
          <InAppNotice />
          {notice && <p className="ep-notice" role="status">{notice}</p>}
          {loadError ? <div className="ep-load-state" role="alert"><h1>ยังไม่สามารถโหลดตัวละครได้</h1><p>{loadError}</p><button className="ep-primary" onClick={() => setAttempt(a => a + 1)}>โหลดใหม่</button></div>
            : !ready ? <div className="ep-load-state" role="status"><div className="pa-spinner" /><p>กำลังโหลดตัวละครและคลาส…</p></div>
            : stage === 'lobby' ? <Lobby data={ownedData} formation={formation} onBattle={() => setStage('stages')} onCharacters={() => setStage('characters')} onTeam={goToTeam} onGuild={() => setStage('guild')} onPatchNotes={() => { history.pushState({}, '', '/patch-notes'); setStage('patchnotes') }} onDailyQuests={() => { history.pushState({}, '', appRoute('daily-quests')); setStage('dailyquests') }} onTower={() => { history.pushState({}, '', appRoute('tower')); setStage('tower') }} />
            : stage === 'stages' ? <StageSelection stages={stages} enemies={enemies} onBack={() => setStage('lobby')} onSelect={picked => { setTowerMode(false); setBattleEnemies([]); setSelectedStage(picked); setStage('setup') }} />
            : stage === 'tower' ? <TowerPage onBack={() => { history.pushState({}, '', appRoute()); setStage('lobby') }} onStart={startTowerFloor} />
            : stage === 'gacha' ? <GachaPage data={data} onBack={() => setStage('lobby')} />
            : stage === 'gear' ? <GearPage data={data} onBack={() => setStage('lobby')} />
            : stage === 'guild' ? <GuildPage onRaidStart={startGuildRaid} />
            : stage === 'patchnotes' ? <PatchNotes onBack={() => { history.pushState({}, '', appRoute()); setStage('lobby') }} />
            : stage === 'dailyquests' ? <DailyQuestsPage onBack={() => { history.pushState({}, '', '/'); setStage('lobby') }} />
            : stage === 'characters' ? <ClassSelection data={data} onBack={() => setStage('lobby')} onConfirm={row => {
              setFormation(f => cleanFormation(f.map(team => Object.fromEntries(Object.entries(team).map(([key, id]) => [key, data.find(d => d.playId === id)?.gameplayCharacter.id === row.gameplayCharacter.id ? row.playId : id]))), data))
              setNotice(`เลือก ${nameOf(row)} แล้ว สามารถเพิ่มตัวละครนี้เข้าทีมได้`)
              setStage('setup')
            }} />
            : <TeamBuilder data={ownedData} formation={formation} setFormation={setFormation} onStart={() => void start()} onDone={goToLobby} busy={stage === 'loading' || !ownershipReady} message={ownershipError || (!ownershipReady ? 'กำลังตรวจสอบสิทธิ์ตัวละครจากเซิร์ฟเวอร์…' : message)} playerOnly={stage === 'setup' && !!selectedStage} manageOnly={stage === 'team'} stageName={selectedStage ? localizedName(selectedStage.names, selectedStage.id) : ''} />}
        </main>
      </div>
    </div>
    {stage === 'loading' && <div className="pa-overlay"><div className="pa-load-card" role="status"><p>กำลังโหลดการต่อสู้ {progress.done}/{progress.total}</p><div className="pa-bar"><i style={{ width: `${progress.total ? progress.done / progress.total * 100 : 0}%` }} /></div></div></div>}
  </div>
}

/**
 * เปิดจากเบราว์เซอร์ในแอป (Facebook / Messenger / LINE ...) → เต็มจอไม่ได้
 * แถบแจ้งบนหน้าจัดทีม + ปุ่มเปิดในเบราว์เซอร์จริง (iOS กดเองไม่ได้ → บอกวิธี) · ปิดแถบได้
 */
function InAppNotice() {
  useLang()
  const [kind] = useState(inAppBrowser)
  const [hidden, setHidden] = useState(false)
  const [manual, setManual] = useState(false)
  if (!kind || hidden) return null
  return (
    <div className="inapp-notice" role="status">
      <span>{manual || isIOS() ? ui('inAppHowTo') : ui('inAppWarn')}</span>
      {!isIOS() && !manual && (
        <button className="primary" onClick={() => { if (!openInExternalBrowser()) setManual(true) }}>{ui('openBrowser')}</button>
      )}
      <button className="inapp-notice-dismiss" type="button" title={ui('close')} onClick={() => setHidden(true)}>{ui('close')}</button>
    </div>
  )
}

/** มือถือถือแนวตั้ง → ป้ายเต็มจอให้หมุนเป็นแนวนอน (แสดงด้วย CSS @media เท่านั้น) */
function RotateHint() {
  useLang()
  return (
    <div className="rotate-hint" aria-live="polite">
      <svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect className="rh-phone" x="7" y="3" width="10" height="18" rx="2" />
        <path d="M11 18h2" className="rh-phone" />
      </svg>
      <p>{ui('rotate')}</p>
    </div>
  )
}

/** ปุ่มเลือกภาษา ไทย / อังกฤษ (ค่าเดียวกับเมนูในจอดวล) */
function LangSwitch() {
  const lang = useLang()
  const opt = (l: Lang, label: string) => (
    <button key={l} className={lang === l ? 'on' : ''} aria-pressed={lang === l} onClick={() => setLang(l)}>{label}</button>
  )
  return <div className="pa-lang-wrap"><span className="pa-lang-title">{ui("language")}</span><div className="pa-lang" role="group" aria-label={ui("language")}>{(['th'] as Lang[]).map(l => opt(l, LANG_LABEL[l]))}</div></div>
}


// ────────────────────────────────────────────────────────────

function BattleView({ formation, kits, seed, data, rules, stageDef, enemies, isGuildRaid, isTower, stageBattleId, raidBattleId, autoNextStage, onToggleAutoNextStage, onStageComplete, onStageFail, onRaidComplete, onBack, onRestart, onNext }: {
  formation: Formation
  kits: Map<string, RangerKit>
  seed: number
  data: RangerData[]
  rules: BattleRulesV1
  stageDef: GameplayStage | null
  enemies: GameplayEnemy[]
  isGuildRaid: boolean
  isTower: boolean
  stageBattleId: string | null
  raidBattleId: string | null
  autoNextStage: boolean
  onToggleAutoNextStage: () => void
  onStageComplete: (battleId: string, actionLogs: StageWaveActionLog[]) => Promise<StageBattleFinish>
  onStageFail: (battleId: string) => Promise<void>
  onRaidComplete: (battleId: string, actionLogs: StageWaveActionLog[], timedOut?: boolean) => Promise<{ won: boolean; damage: number }>
  onBack: () => void
  onRestart: () => void
  onNext: () => void
}) {
  const lang = useLang()
  const collection = useCollection()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [revision, force] = useState(0)
  const rerender = useCallback(() => force(n => n + 1), [])
  const [waveIndex, setWaveIndex] = useState(0)
  const [stageComplete, setStageComplete] = useState(false)
  useEffect(() => { setMusicScene(stageComplete ? 'lobby' : 'battle') }, [stageComplete])
  const [autoNextCountdown, setAutoNextCountdown] = useState<number | null>(null)
  const onNextRef = useRef(onNext)
  onNextRef.current = onNext
  const [stageFailed, setStageFailed] = useState(false)
  const [stageSubmitError, setStageSubmitError] = useState('')
  const [raidDamage, setRaidDamage] = useState(0)
  const [raidSecondsLeft, setRaidSecondsLeft] = useState(180)
  const raidStartedAt = useRef(Date.now())
  const [raidFailed, setRaidFailed] = useState(false)
  const [raidError, setRaidError] = useState('')
  const [raidSubmitting, setRaidSubmitting] = useState(false)
  const [dropReward, setDropReward] = useState<StageDropId | null>(null)
  const [goldReward, setGoldReward] = useState(0)
  const [gemReward, setGemReward] = useState(0)
  const [firstClearReward, setFirstClearReward] = useState(false)
  const [heroExpReward, setHeroExpReward] = useState(0)
  const [accountExpReward, setAccountExpReward] = useState(0)
  const carryRef = useRef<{ hp: Map<string, number>; gauge: number } | null>(null)
  const actionLogsRef = useRef<StageWaveActionLog[]>([])
  const pendingActionLogsRef = useRef<StageWaveActionLog[] | null>(null)
  const pendingRaidActionLogsRef = useRef<StageWaveActionLog[] | null>(null)
  const pendingRaidTimedOutRef = useRef(false)
  const advanceLock = useRef(false)
  // เริ่มเกม: AUTO ปิด · ความเร็ว x1 (ผู้เล่นเลือกเปิดเอง)
  const [speed, setSpeed] = useState(1)
  const [auto, setAuto] = useState(false)
  const [paused, setPaused] = useState(false)

  const resultSoundPlayed = useRef(false)
  useEffect(() => {
    if (!stageComplete) { resultSoundPlayed.current = false; return }
    if (resultSoundPlayed.current) return
    resultSoundPlayed.current = true
    const won = !stageFailed && !raidFailed && !stageSubmitError && !raidError
    playGameSfx(won ? 'victory' : 'defeat')
    if (won) window.setTimeout(() => playGameSfx('reward'), 420)
  }, [stageComplete, stageFailed, raidFailed, stageSubmitError, raidError])

  // When auto-next is enabled, each newly entered campaign stage starts in AUTO x2.
  // Do not affect guild raids or the completed result screen.
  useEffect(() => {
    if (!autoNextStage || !stageDef || isGuildRaid || isTower || stageComplete) return
    setAuto(true)
    setSpeed(2)
  }, [autoNextStage, stageDef?.id, isGuildRaid, isTower, stageComplete])
  const [detailUid, setDetailUid] = useState<string | null>(null)
  const gestureRef = useRef<BattleGesture | null>(null)
  const longPressRef = useRef<number | null>(null)
  const [dragLine, setDragLine] = useState<DragLine | null>(null)

  const clearLongPress = useCallback(() => {
    if (longPressRef.current != null) {
      window.clearTimeout(longPressRef.current)
      longPressRef.current = null
    }
  }, [])

  useEffect(() => () => clearLongPress(), [clearLongPress])

  const thumbs = useMemo(() => {
    const m = new Map<string, HTMLImageElement>()
    for (const id of kits.keys()) { const img = new Image(); img.src = `/rangers/${id}/thumb.png`; m.set(id, img) }
    return m
  }, [kits])

  const scene = useMemo(() => {
    const byPlayId = new Map(data.map(d => [d.playId, d]))
    const setupOf = (playId: string, row: Row, lane: number): UnitSetup[] => {
      const d = byPlayId.get(playId)
      if (!d || !kits.has(d.item.id)) return []
      return [{
        rangerId: d.item.id,
        characterId: d.gameplayCharacter.id,
        classId: d.playId,
        assetVariantId: d.item.id,
        gameplayClass: d.gameplayClass,
        gameplayRules: rules,
        row, lane,
        element: d.config.element,
        category: d.config.category,
        role: d.config.role,
        skills: d.config.skills,
        stats: stageDef
          ? playerBattleStats(d.gameplayClass, heroLevel(collection, d.playId), Math.max(0, Number(d.config.stats.skillRes) || 0), equippedItems(collection, d.playId), d.config.element)
          : heroStats(collection, d.playId, d.config),
        passives: stageDef ? heroPassives(collection, d.playId, []) : heroPassives(collection, d.playId, d.config.passives),
        level: heroLevel(collection, d.playId),
      }]
    }
    const setups = (team: Team): UnitSetup[] => SLOT_KEYS.flatMap(k => {
      const playId = formation[team][k]
      if (!playId) return []
      const [row, lane] = k.split('-') as [Row, string]
      return setupOf(playId, row, Number(lane))
    })
    const enemyById = new Map(enemies.map(e => [e.id, e]))
    const waveSetups = (): UnitSetup[] => {
      if (!stageDef) return setups(1)
      const wave = stageDef.waves[waveIndex]
      if (!wave) return []
      return wave.enemies.flatMap(entry => {
        const enemy = enemyById.get(entry.enemyId)
        const kit = enemy ? kits.get(enemy.assetVariantId) : undefined
        if (!enemy || !kit) return []
        const combatEnemy = isGuildRaid ? { ...enemy, stats: { ...enemy.stats, hp: Number.MAX_SAFE_INTEGER } } : enemy
        const cls = enemyAsCombatClass(combatEnemy)
        const adapted = adaptRangerConfigForGameplay(kit.config, cls)
        const [row, lane] = entry.slot.split('-') as [Row, string]
        return [{
          rangerId: enemy.assetVariantId,
          characterId: cls.characterId,
          classId: cls.id,
          assetVariantId: enemy.assetVariantId,
          gameplayClass: cls,
          gameplayRules: rules,
          row,
          lane: Number(lane),
          element: adapted.element,
          category: adapted.category,
          role: adapted.role,
          skills: adapted.skills,
          // Match the authoritative replay engine exactly; adapted legacy stats can drift from the gameplay catalog.
          stats: enemyBattleStats(cls.stats, adapted.stats.skillRes),
          passives: [],
          level: 1,
        }]
      })
    }
    const battle = new Battle([setups(0), waveSetups()], seed + waveIndex)
    if (stageDef && carryRef.current) {
      for (const unit of battle.units.filter(u => u.team === 0)) {
        const hp = carryRef.current.hp.get(unit.uid)
        if (hp != null) {
          const carriedHp = Math.max(0, Math.min(unit.maxHp, hp))
          unit.hp = carriedHp
          unit.alive = carriedHp > 0
        }
      }
      battle.gameplayGauge[0] = carryRef.current.gauge
    }
    return new BattleScene(battle, kits, thumbs, rerender, { keepKoVisible: isGuildRaid })
  }, [formation, kits, thumbs, seed, rerender, data, rules, stageDef, enemies, waveIndex, collection, isGuildRaid])

  // เปิดให้เครื่องมือตรวจภาพเรียก scene ได้ (เช่นสั่งเดินเฟรมแล้วดัมพ์ภาพ) — ใช้ตอนพัฒนา
  useEffect(() => {
    (window as unknown as { __scene?: BattleScene }).__scene = scene
  }, [scene])

  useEffect(() => { advanceLock.current = false }, [scene])

  // Auto-next is opt-in and only runs after a successfully saved campaign clear.
  // The preference lives in PlayMode so it remains enabled across stage remounts.
  useEffect(() => {
    if (!autoNextStage || !stageComplete || isGuildRaid || isTower || stageFailed || stageSubmitError) {
      setAutoNextCountdown(null)
      return
    }
    let remaining = 3
    setAutoNextCountdown(remaining)
    const timer = window.setInterval(() => {
      remaining -= 1
      if (remaining <= 0) {
        window.clearInterval(timer)
        setAutoNextCountdown(null)
        onNextRef.current()
      } else {
        setAutoNextCountdown(remaining)
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [autoNextStage, stageComplete, isGuildRaid, isTower, stageFailed, stageSubmitError])

  const submitStageClear = async (logs: StageWaveActionLog[]) => {
    if (!stageBattleId) {
      setStageSubmitError('ไม่พบรหัสการต่อสู้จากเซิร์ฟเวอร์')
      setStageComplete(true)
      return
    }
    pendingActionLogsRef.current = logs
    try {
      const result = await onStageComplete(stageBattleId, logs)
      pendingActionLogsRef.current = null
      if (!result.won || !result.rewards) {
        setStageFailed(true)
        setStageSubmitError('เซิร์ฟเวอร์ตรวจสอบแล้วว่าผลการต่อสู้ไม่ผ่าน จึงไม่ได้รับรางวัล')
        setStageComplete(true)
        return
      }
      setGoldReward(result.rewards.gold)
      setGemReward(result.rewards.gems)
      setFirstClearReward(Boolean(result.first_clear))
      setHeroExpReward(result.rewards.hero_exp_each)
      setAccountExpReward(result.rewards.account_exp)
      const drop = result.rewards.drop_id
      setDropReward(drop && Object.prototype.hasOwnProperty.call(STAGE_DROP_ITEMS, drop) ? drop as StageDropId : null)
      setStageComplete(true)
    } catch (error) {
      setStageSubmitError(error instanceof Error ? error.message : 'ส่งผลการต่อสู้ไปยังเซิร์ฟเวอร์ไม่สำเร็จ')
      setStageComplete(true)
    }
  }

  const retryStageSubmission = () => {
    if (pendingActionLogsRef.current) void submitStageClear(pendingActionLogsRef.current)
  }

  const submitRaidBattle = useCallback((battleId: string, logs: StageWaveActionLog[], timedOut = false) => {
    pendingRaidActionLogsRef.current = logs
    pendingRaidTimedOutRef.current = timedOut
    setRaidSubmitting(true)
    void onRaidComplete(battleId, logs, timedOut).then(result => {
      pendingRaidActionLogsRef.current = null
      pendingRaidTimedOutRef.current = false
      setRaidSubmitting(false)
      setRaidError('')
      setRaidFailed(!result.won)
      setRaidDamage(result.damage)
      setStageComplete(true)
    }).catch(error => {
      setRaidSubmitting(false)
      setRaidError(error instanceof Error ? error.message : 'ส่งผลกิลเรดไม่สำเร็จ')
      setStageComplete(true)
    })
  }, [onRaidComplete])
  const retryRaidSubmission = useCallback(() => {
    if (raidBattleId && pendingRaidActionLogsRef.current) submitRaidBattle(raidBattleId, pendingRaidActionLogsRef.current, pendingRaidTimedOutRef.current)
  }, [raidBattleId, submitRaidBattle])

  useEffect(() => {
    if (!isGuildRaid || stageComplete) return
    const tick = () => {
      const left = Math.max(0, Math.ceil((180_000 - (Date.now() - raidStartedAt.current)) / 1000))
      setRaidSecondsLeft(left)
      if (left === 0 && !advanceLock.current) {
        advanceLock.current = true
        setPaused(true)
        if (!raidBattleId) {
          setRaidError('ไม่พบรหัสคำขอกิลเรดจากเซิร์ฟเวอร์')
          setStageComplete(true)
          return
        }
        submitRaidBattle(raidBattleId, [{ waveIndex: 0, actions: [...scene.battle.playerActionLog] }], true)
      }
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [isGuildRaid, stageComplete, raidBattleId, scene, submitRaidBattle])

  useEffect(() => {
    if (!stageDef || stageComplete || advanceLock.current || !scene.battle.over) return
    const waveLogs = [...actionLogsRef.current, {
      waveIndex,
      actions: [...scene.battle.playerActionLog],
    }]
    if (isGuildRaid && scene.battle.winner !== 0) {
      advanceLock.current = true
      if (!raidBattleId) {
        setRaidError('ไม่พบรหัสคำขอกิลเรดจากเซิร์ฟเวอร์')
        setStageComplete(true)
        return
      }
      submitRaidBattle(raidBattleId, waveLogs)
      return
    }
    if (scene.battle.winner !== 0) {
      if (!stageBattleId) return
      advanceLock.current = true
      void onStageFail(stageBattleId).then(() => {
        setStageFailed(true)
        setStageComplete(true)
      }).catch(error => {
        setStageFailed(true)
        setStageSubmitError(error instanceof Error ? error.message : 'ไม่สามารถบันทึกผลแพ้ของด่านได้')
        setStageComplete(true)
      })
      return
    }
    advanceLock.current = true
    const carry = {
      hp: new Map(scene.battle.units.filter(u => u.team === 0).map(u => [u.uid, u.hp])),
      gauge: scene.battle.gameplayGauge[0],
    }
    scene.beginWaveExit(() => {
      if (waveIndex + 1 < stageDef.waves.length) {
        actionLogsRef.current = waveLogs
        carryRef.current = carry
        setWaveIndex(i => i + 1)
      } else if (isGuildRaid) {
        if (!raidBattleId) {
          setRaidError('ไม่พบรหัสคำขอกิลเรดจากเซิร์ฟเวอร์')
          setStageComplete(true)
          return
        }
        submitRaidBattle(raidBattleId, waveLogs)
      } else {
        void submitStageClear(waveLogs)
      }
    })
  }, [revision, scene, stageDef, stageComplete, waveIndex, isGuildRaid, stageBattleId, raidBattleId, onStageFail, onStageComplete, onRaidComplete, submitRaidBattle])

  useEffect(() => { scene.speed = speed }, [scene, speed])
  useEffect(() => { scene.auto = auto }, [scene, auto])
  // มือถือหลุดจากเต็มจอ (ปัดออก/กดย้อนกลับ) → หยุดเกมไว้ + ปุ่มแตะกลับเข้าเต็มจอ
  const fullscreen = useFullscreen()
  const needFs = isTouchDevice() && canFullscreen() && !fullscreen
  useEffect(() => { scene.paused = paused || needFs }, [scene, paused, needFs])

  // ความละเอียดแคนวาส = ขนาดที่แสดงจริง × DPR (เต็มจอ/F11 ก็คมชัด) · ภาพยังเป็นพิกัด VIEW_W×VIEW_H เหมือนเดิม
  useEffect(() => {
    const cv = canvasRef.current
    if (!cv) return
    // ขนาดที่แสดง: คำนวณเองจากพื้นที่จริง (16:9 ใหญ่สุดที่ใส่ได้) — ไม่พึ่ง CSS min()/dvh
    // (บางเบราว์เซอร์/แคชเก่าไม่รองรับ → แคนวาสค้างที่ขนาดเดิม ไม่เต็มจอ)
    const stage = cv.parentElement ?? document.body
    const fit = () => {
      const aw = stage.clientWidth || window.innerWidth
      const ah = stage.clientHeight || window.innerHeight
      const s = Math.min(aw / VIEW_W, ah / VIEW_H)
      const cssW = Math.floor(VIEW_W * s), cssH = Math.floor(VIEW_H * s)
      if (cssW <= 0 || cssH <= 0) return
      if (cv.style.width !== cssW + 'px') cv.style.width = cssW + 'px'
      if (cv.style.height !== cssH + 'px') cv.style.height = cssH + 'px'
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = Math.round(Math.min(cssW * dpr, MAX_CANVAS_W))
      if (cv.width !== w) { cv.width = w; cv.height = Math.round(w * VIEW_H / VIEW_W) }
    }
    fit()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null
    ro?.observe(stage)
    window.addEventListener('resize', fit)
    window.addEventListener('orientationchange', fit)
    document.addEventListener('fullscreenchange', fit)
    // กันพลาด: บางเบราว์เซอร์/แอปไม่ส่งอีเวนต์ตอนเปลี่ยนขนาด (หมุนจอ · แถบเบราว์เซอร์หด) → เช็คซ้ำเรื่อยๆ (ถูกมาก ไม่เปลี่ยนก็ไม่ทำอะไร)
    const poll = window.setInterval(fit, 500)
    return () => {
      window.clearInterval(poll)
      ro?.disconnect()
      window.removeEventListener('resize', fit)
      window.removeEventListener('orientationchange', fit)
      document.removeEventListener('fullscreenchange', fit)
    }
  }, [])

  useEffect(() => {
    const cv = canvasRef.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx) return
    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      const dt = Math.min(now - last, 100)
      last = now
      try {
        scene.update(dt)
        scene.render(ctx)
      } catch (err) {
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        console.error('[BattleView]', err)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [scene])

  /** พิกัดเมาส์ → พิกัดจอตรรกะ 1280×720 */
  const toView = (e: React.PointerEvent<HTMLCanvasElement> | React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: (e.clientX - rect.left) * (VIEW_W / rect.width), y: (e.clientY - rect.top) * (VIEW_H / rect.height) }
  }

  // คีย์ลัดเลือกท่า: Z = ตีธรรมดา · X = สกิล 1 · C = สกิล 2 (ใช้ตำแหน่งปุ่ม — แป้นไทยก็กดได้) · กดซ้ำ = เล็งเองถ้ามีเป้าเดียว
  // แถวพิเศษ: A / S = ตัวที่ 1 สกิล 1 / 2 · D / F = ตัวที่ 2
  useEffect(() => {
    const KEYS: Record<string, ActionName> = { KeyZ: 'attack', KeyX: 'skill1', KeyC: 'skill2' }
    const SUMMON: Record<string, [number, ActionName]> = { KeyA: [0, 'skill1'], KeyS: [0, 'skill2'], KeyD: [1, 'skill1'], KeyF: [1, 'skill2'] }
    const onKey = (e: KeyboardEvent) => {
      const action = KEYS[e.code]
      const summon = SUMMON[e.code]
      if ((!action && !summon) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (scene.hud.menuOpen || scene.phase !== 'input') return
      e.preventDefault()
      onHudRef.current(action ? { kind: 'action', action } : { kind: 'summon', index: summon[0], action: summon[1] })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [scene])

  const onHud = (hit: HudHit) => {
    // กดซ้ำเร็วๆ (ดับเบิลคลิก) ที่ปุ่มสลับ → นับครั้งเดียว ไม่งั้นเปิดแล้วปิดทันที / เปิดแล้วปิด AUTO ดูเหมือนกดไม่ติด
    if (!scene.hud.press(hit)) return
    if (hit.kind !== 'action' && hit.kind !== 'summon' && hit.kind !== 'skillGauge' && hit.kind !== 'block') playGameSfx('ui')
    switch (hit.kind) {
      case 'action': scene.chooseAction(hit.action); break
      case 'summon': scene.chooseSummon(hit.index, hit.action); break
      case 'auto': setAuto(a => !a); break
      case 'speed': setSpeed(s => SPEED_STEPS[(SPEED_STEPS.indexOf(s) + 1) % SPEED_STEPS.length]); break
      case 'skillGauge': break
      case 'settings': scene.hud.menuOpen = true; break
      case 'closeMenu': scene.hud.menuOpen = false; break
      case 'pause': setPaused(p => !p); scene.hud.menuOpen = false; break
      case 'restart': scene.hud.menuOpen = false; onRestart(); break
      case 'lang': cycleLang(); break
      case 'cutin': toggleCutins(); break
      case 'unitCard': toggleUnitCard(); break
      case 'back': onBack(); break
      case 'block': break
    }
    rerender()
  }
  const onHudRef = useRef(onHud)
  onHudRef.current = onHud


  // Angry Birds Epic-style interaction:
  // drag Ranger → enemy = normal attack; drag Ranger → ally / tap self = normal support.
  // When the shared energy stone is full, drag the stone onto a Ranger to arm/use that Ranger's Energy Move.
  // Holding any Ranger/enemy for 1 second opens the detailed information panel.
  const onCanvasDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    const p = toView(e)
    if (scene.cutinActive) { scene.skipCutin(); return }
    const hit = scene.hud.hitAt(p.x, p.y)
    if (hit && hit.kind !== 'skillGauge') { onHud(hit); return }
    if (scene.phase === 'intro') { scene.skipIntro(); return }

    if (detailUid) setDetailUid(null)
    clearLongPress()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* optional */ }

    if (hit?.kind === 'skillGauge') {
      gestureRef.current = { pointerId: e.pointerId, mode: 'skill', sourceUid: null, startView: p, moved: false, longPressed: false }
      setDragLine({ x1: e.clientX, y1: e.clientY, x2: e.clientX, y2: e.clientY, mode: 'skill' })
      return
    }

    const uid = scene.unitAt(p.x, p.y)
    if (!uid) return
    const unit = scene.battle.unit(uid)
    gestureRef.current = { pointerId: e.pointerId, mode: 'unit', sourceUid: uid, startView: p, moved: false, longPressed: false }

    const armedSkill = scene.pendingAction === 'skill1' && scene.pendingActor?.uid === uid
    const canAct = !!unit && unit.team === 0 && scene.phase === 'input'
    if (canAct && !armedSkill) scene.selectPlayerActor(uid)
    if (canAct) setDragLine({ x1: e.clientX, y1: e.clientY, x2: e.clientX, y2: e.clientY, mode: 'unit' })

    longPressRef.current = window.setTimeout(() => {
      const g = gestureRef.current
      if (!g || g.pointerId !== e.pointerId || g.moved || g.mode !== 'unit' || g.sourceUid !== uid) return
      g.longPressed = true
      setDragLine(null)
      setDetailUid(uid)
      rerender()
    }, LONG_PRESS_MS)
  }

  const onCanvasMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = toView(e)
    scene.hud.hover = p
    const g = gestureRef.current
    if (!g || g.pointerId !== e.pointerId) return
    const moved = Math.hypot(p.x - g.startView.x, p.y - g.startView.y) >= DRAG_THRESHOLD
    if (moved && !g.moved) {
      g.moved = true
      clearLongPress()
    }
    if (dragLine) setDragLine(line => line ? { ...line, x2: e.clientX, y2: e.clientY } : line)
  }

  const endGesture = (e: React.PointerEvent<HTMLCanvasElement>, cancelled = false) => {
    const g = gestureRef.current
    if (!g || g.pointerId !== e.pointerId) return
    clearLongPress()
    gestureRef.current = null
    setDragLine(null)
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* optional */ }
    if (cancelled || g.longPressed) return

    const p = toView(e)
    const targetUid = scene.unitAt(p.x, p.y)

    if (g.mode === 'skill') {
      const caster = targetUid ? scene.battle.unit(targetUid) : undefined
      if (caster && caster.team === 0 && scene.selectPlayerActor(caster.uid) && scene.battle.canUse(caster, 'skill1')) {
        scene.chooseAction('skill1')
        // Non-manual authored skills already know how targets are selected; execute immediately.
        // Manual skills stay armed and the player drags that Ranger to the desired target next.
        if (scene.pendingAction === 'skill1' && caster.gameplayClass?.skill.target.selector !== 'manual') {
          const autoTarget = scene.battle.autoTarget(caster, 'skill1')
          if (autoTarget) scene.chooseTarget(autoTarget.uid)
        }
      }
      rerender()
      return
    }

    const source = g.sourceUid ? scene.battle.unit(g.sourceUid) : undefined
    if (!source || source.team !== 0 || scene.phase !== 'input') return

    // A manual skill armed by the shared gauge uses the next drag from that Ranger to choose its target.
    if (scene.pendingAction === 'skill1' && scene.pendingActor?.uid === source.uid) {
      if (targetUid) scene.chooseTarget(targetUid)
      else scene.cancelPendingAction()
      rerender()
      return
    }

    const actualTargetUid = targetUid ?? (!g.moved ? source.uid : null)
    const target = actualTargetUid ? scene.battle.unit(actualTargetUid) : undefined
    if (!target || !scene.selectPlayerActor(source.uid)) return
    const action: ActionName = target.team === 0 ? 'skill2' : 'attack'
    if (!scene.battle.canUse(source, action)) return
    scene.chooseAction(action)
    if (scene.pendingAction === action) {
      scene.chooseTarget(target.uid)
      // Dropping on an invalid target (for example because of taunt) should not leave a hidden action armed.
      if (scene.pendingAction === action) scene.cancelPendingAction()
    }
    rerender()
  }

  const onCanvasUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    endGesture(e)
  }

  const onCanvasCancel = (e: React.PointerEvent<HTMLCanvasElement>) => endGesture(e, true)

  // ── กดเมาส์: เคอร์เซอร์ถุงมือแบบกด (คลาส .pressing — lib/gameCursor.ts) + วงคลื่นจุดที่คลิก ──
  const [pressing, setPressing] = useState(false)
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([])
  const rippleId = useRef(0)
  const onRootDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    setPressing(true)
    const r = e.currentTarget.getBoundingClientRect()
    const id = ++rippleId.current
    setRipples(list => [...list.slice(-MAX_RIPPLES + 1), { id, x: e.clientX - r.left, y: e.clientY - r.top }])
    window.setTimeout(() => setRipples(list => list.filter(q => q.id !== id)), RIPPLE_MS)
  }
  useEffect(() => {
    // ปล่อยเมาส์ที่ไหนก็ได้ (แม้ลากออกนอกจอดวล) → กลับเป็นถุงมือปกติ
    const up = () => setPressing(false)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    window.addEventListener('blur', up)
    return () => {
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('blur', up)
    }
  }, [])

  return (
    <div className={'battle' + (pressing ? ' pressing' : '')} onPointerDownCapture={onRootDown}>
      {/* วงคลื่นตอนคลิก — ลอยทับทุกอย่าง ไม่รับเมาส์ */}
      {ripples.map(q => (
        <span key={q.id} className="click-ripple" style={{ left: q.x, top: q.y }}>
          <i className="cr-ring" />
          <i className="cr-ring cr-ring2" />
        </span>
      ))}
      {stageDef && stageDef.waves.length > 1 && <div className="ep-wave-hud"><b>{stageDef.names.zh || stageDef.names.en || stageDef.id}</b><span>Wave {Math.min(waveIndex + 1, stageDef.waves.length)}/{stageDef.waves.length}</span></div>}
      {dragLine && <svg className={'ep-drag-guide' + (dragLine.mode === 'skill' ? ' energy' : '')} aria-hidden="true"><line x1={dragLine.x1} y1={dragLine.y1} x2={dragLine.x2} y2={dragLine.y2} />{dragLine.mode === 'unit' && <circle cx={dragLine.x2} cy={dragLine.y2} r="12" />}</svg>}
      {dragLine?.mode === 'skill' && <img className="ep-drag-energy-stone" src={ENERGY_STONE_FULL} style={{ left: dragLine.x2, top: dragLine.y2 }} alt="" aria-hidden="true" />}
      {detailUid && <UnitDetailModal unit={scene.battle.unit(detailUid) ?? null} scene={scene} lang={lang} onClose={() => setDetailUid(null)} />}
      {isGuildRaid && raidSubmitting && !stageComplete && <div className="ep-stage-clear" role="status" aria-live="polite"><div><span>GUILD RAID VERIFYING</span><h2>กำลังตรวจสอบผลการโจมตี</h2><p>ระบบกำลังคำนวณดาเมจจากบันทึกการต่อสู้และบันทึกคะแนนกิล กรุณารอสักครู่</p><i className="ep-raid-submit-spinner" aria-hidden="true" /></div></div>}
      {stageComplete && <div className="ep-stage-clear"><div><span>{isGuildRaid ? (raidError ? 'GUILD RAID NOT SUBMITTED' : raidFailed ? 'GUILD RAID ENDED' : 'GUILD RAID CLEAR') : stageSubmitError && !stageFailed ? 'STAGE RESULT NOT SUBMITTED' : stageFailed ? 'STAGE FAILED' : 'STAGE CLEAR'}</span><h2>{stageDef?.names[lang] || stageDef?.names.en || stageDef?.id}</h2><p>{isGuildRaid ? (raidError ? 'ผลการต่อสู้ยังไม่ถูกบันทึกเข้าคะแนนกิล: ' + raidError : raidFailed ? 'ทีมพ่ายแพ้ก่อนครบเวลา · ระบบบันทึกดาเมจที่ทำได้จริงเข้าคะแนนกิลแล้ว และใช้สิทธิ์โจมตี 1 ครั้ง' : 'จบรอบโจมตีบอส · ส่งผลการต่อสู้เข้าคะแนนกิลแล้ว') : stageSubmitError || (stageFailed ? 'การต่อสู้ไม่สำเร็จ · ไม่ได้รับรางวัลและต้องใช้ขนนกเริ่มใหม่' : (lang === 'th' ? 'ผ่านด่านสำเร็จ · รางวัลถูกบันทึกโดยเซิร์ฟเวอร์แล้ว' : 'Stage cleared · Server rewards have been saved'))}</p>{isGuildRaid ? (!raidError ? <p className="ep-account-exp-reward">ดาเมจที่ทำได้จริงในรอบนี้: {raidDamage.toLocaleString('en-US')} DMG · บันทึกคะแนนแล้ว</p> : null) : !stageFailed && !stageSubmitError ? <><p className="ep-account-exp-reward">+{accountExpReward} Account EXP · +{heroExpReward} Hero EXP / {lang === 'th' ? 'ตัวละครที่เข้าร่วม' : 'participating Ranger'}</p><section className="ep-stage-loot-reward"><h3>{lang === 'th' ? 'รางวัลที่ได้รับ' : lang === 'zh' ? '獲得獎勵' : lang === 'jp' ? '獲得報酬' : 'REWARDS'}</h3><div><img src="/items/gold.svg" alt="" /><span><b>{lang === 'th' ? 'ทอง' : 'Gold'}</b><small>+{goldReward.toLocaleString('en-US')} · {lang === 'th' ? 'เข้ากระเป๋าแล้ว' : 'Added to wallet'}</small></span></div>{gemReward > 0 ? <div><img src="/items/gem.svg" alt="" /><span><b>{lang === 'th' ? 'เพชร · รางวัลชนะครั้งแรก' : 'First-clear gems'}</b><small>+{gemReward} · {lang === 'th' ? 'เข้ากระเป๋าแล้ว' : 'Added to wallet'}</small></span></div> : <p>{lang === 'th' ? 'เพชรรางวัลครั้งแรกของด่านนี้รับไปแล้ว' : 'First-clear gems for this stage were already claimed.'}</p>}{firstClearReward && stageDef ? stageGuaranteedItemsFor(stageDef).map(id => <div key={id}><img src={STAGE_DROP_ITEMS[id].icon} alt="" /><span><b>{STAGE_DROP_ITEMS[id].name[lang]}</b><small>×1 · {lang === 'th' ? 'รางวัลชนะครั้งแรก · เข้าคลังแล้ว' : 'First-clear reward · Added to inventory'}</small></span></div>) : <p>{lang === 'th' ? 'รับรางวัลชนะครั้งแรกของด่านนี้ไปแล้ว รอบนี้ได้รับเฉพาะรางวัลปกติและไอเทมโบนัสที่สุ่มได้' : 'First-clear guaranteed items were already claimed. This run received regular rewards and any random bonus drop.'}</p>}{dropReward ? <div><img src={STAGE_DROP_ITEMS[dropReward].icon} alt="" /><span><b>{STAGE_DROP_ITEMS[dropReward].name[lang]}</b><small>×{STAGE_DROP_ITEMS[dropReward].amount} · {lang === 'th' ? 'ไอเทมใช้งาน · เข้าคลังแล้ว' : 'Usable item · Added to inventory'}</small></span></div> : <p>{lang === 'th' ? 'รอบนี้ไม่ได้รับไอเทมโบนัส' : 'No bonus item this run'}</p>}</section></> : null}<div className="ep-stage-clear-actions"><button type="button" className="ep-primary" onClick={onBack}>{lang === 'th' ? 'ปิด' : 'CLOSE'}</button>{!isGuildRaid && stageSubmitError && !stageFailed && pendingActionLogsRef.current && <button type="button" onClick={retryStageSubmission}>{lang === 'th' ? 'ส่งผลอีกครั้ง' : 'RETRY SUBMISSION'}</button>}{isGuildRaid && raidError && raidBattleId && pendingRaidActionLogsRef.current && <button type="button" onClick={retryRaidSubmission}>{lang === 'th' ? 'ส่งผลอีกครั้ง' : 'RETRY SUBMISSION'}</button>}{stageFailed && <button type="button" onClick={onRestart}>{isTower ? (lang === 'th' ? 'กลับไปหอคอย' : 'BACK TO TOWER') : (lang === 'th' ? 'ลองใหม่ (ใช้ขนนก)' : 'RETRY · USE ENERGY')}</button>}{!isGuildRaid && !isTower && !stageFailed && !stageSubmitError && <button type="button" className={autoNextStage ? 'ep-primary' : ''} aria-pressed={autoNextStage} onClick={onToggleAutoNextStage}>{lang === 'th' ? `ออโต้ด่านถัดไป: ${autoNextStage ? 'เปิด' : 'ปิด'}` : `AUTO NEXT STAGE: ${autoNextStage ? 'ON' : 'OFF'}`}</button>}{!isTower && autoNextCountdown != null && <p className="ep-auto-next-countdown" role="status">{lang === 'th' ? `กำลังเริ่มด่านถัดไปใน ${autoNextCountdown} วินาที…` : `Starting next stage in ${autoNextCountdown}s…`}</p>}</div></div></div>}
      <RotateHint />
      {needFs && (
        <button className="fs-gate" onClick={() => enterGameFullscreen()}>
          <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9V4h5" /><path d="M20 9V4h-5" /><path d="M4 15v5h5" /><path d="M20 15v5h-5" />
          </svg>
          <span>{ui('tapFullscreen')}</span>
        </button>
      )}
      {isGuildRaid && !stageComplete && <div className="ep-raid-timer" role="timer">เวลาต่อสู้บอส <b>{Math.floor(raidSecondsLeft / 60)}:{String(raidSecondsLeft % 60).padStart(2, "0")}</b> / 03:00</div>}
      <div className="battle-stage">
        <canvas
          ref={canvasRef}
          width={VIEW_W}
          height={VIEW_H}
          onPointerDown={onCanvasDown}
          onPointerMove={onCanvasMove}
          onPointerUp={onCanvasUp}
          onPointerCancel={onCanvasCancel}
          onDoubleClick={e => e.preventDefault()}
          onContextMenu={e => e.preventDefault()}
          onPointerLeave={() => { if (!gestureRef.current) scene.hud.hover = null }}
        />
      </div>
    </div>
  )
}




function UnitDetailModal({ unit, scene, lang, onClose }: {
  unit: Unit | null
  scene: BattleScene
  lang: Lang
  onClose: () => void
}) {
  if (!unit) return null
  const cls = unit.gameplayClass
  const zh = lang === 'zh'
  const th = lang === 'th'
  const label = (z: string, e: string, t = e) => zh ? z : th ? t : e
  const stats = cls?.stats
  const thaiText = (value: string | undefined) => value?.trim() && /[\u0E00-\u0E7F]/.test(value) && !/[\u3400-\u9fff]/.test(value) ? value.trim() : ''
  const attackDescription = thaiText(cls?.normalAttack.description)
  const supportDescription = thaiText(cls?.normalSupport.description)
  const energyMoveDescription = cls && cls.skillEnabled !== false ? thaiText(cls.skill.description) : ''
  const abilityDescriptions = cls?.abilities.map(ability => thaiText(ability.description)).filter(Boolean) ?? []
  const statuses = unit.statuses

  const attack = Math.round(stats?.attack ?? unit.atk)
  const hp = Math.round(stats?.hp ?? unit.maxHp)
  const critRate = Math.round(stats?.critRate ?? unit.crit)
  const critDamage = Math.round(stats ? stats.critDamage * 100 : unit.critDmg)

  return <div className="ep-unit-detail-backdrop" role="presentation" onPointerDown={e => { if (e.target === e.currentTarget) onClose() }}>
    <section className="ep-unit-detail" role="dialog" aria-modal="true" aria-label={label('รายละเอียดตัวละคร', 'Unit details', 'รายละเอียดตัวละคร')}>
      <header>
        <div><small>{unit.team === 0 ? label('ตัวละครฝ่ายเรา', 'Ally', 'ฝ่ายเรา') : label('ตัวละครศัตรู', 'Enemy', 'ศัตรู')}</small><h2>{scene.nameOf(unit)}</h2></div>
      </header>

      <div className="ep-detail-stats">
        <div><span>{label('พลังโจมตี', 'Attack', 'พลังโจมตี')}</span><b>{attack}</b></div>
        <div><span>{label('พลังชีวิต', 'HP', 'HP')}</span><b>{hp}</b></div>
        <div><span>{label('อัตราคริติคอล', 'Crit Rate', 'อัตราคริติคอล')}</span><b>{critRate}%</b></div>
        <div><span>{label('ความเสียหายคริติคอล', 'Crit Damage', 'ความเสียหายคริติคอล')}</span><b>{critDamage}%</b></div>
      </div>

      <div className="ep-detail-sections">
        {attackDescription && <article><h3>{label('การโจมตีปกติ', 'Normal Attack', 'โจมตีปกติ')}</h3><p>{attackDescription}</p></article>}
        {supportDescription && <article><h3>{label('การช่วยเหลือปกติ', 'Normal Support', 'ช่วยเหลือปกติ')}</h3><p>{supportDescription}</p></article>}
        {energyMoveDescription && <article><h3>{label('ท่าพลังงาน', 'Energy Move', 'ท่าพลังงาน')}</h3><p>{energyMoveDescription}</p></article>}
        {abilityDescriptions.length > 0 && <article><h3>{label('ความสามารถ', 'Abilities', 'ความสามารถ')}</h3>{abilityDescriptions.map((description, i) => <p key={i}>{description}</p>)}</article>}
        {statuses.length > 0 && <article className="ep-detail-status"><h3>{label('สถานะ', 'Status', 'สถานะ')}</h3><div>{statuses.map((status, i) => <span key={`${status.type}:${i}`}>{statusLabel(status.type)}{status.pct ? ` ${status.pct}%` : ''}{status.shieldHp ? ` ${Math.round(status.shieldHp)}` : ''}{status.turns ? ` · ${status.turns}R` : ''}</span>)}</div></article>}
      </div>
      <button type="button" className="rd-modal-dismiss" onClick={onClose}>{label('ปิด', 'CLOSE', 'ปิดหน้าต่าง')}</button>
    </section>
  </div>
}



