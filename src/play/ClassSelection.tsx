import { useState } from 'react'
import { getLang } from './i18n'
import { ui, useLang } from './uiText'
import { useCollection, heroLevel, heroExp, heroExpToNext, equippedItems } from './collection'
import { GEAR_BY_ID, itemLines } from '../lib/gear'
import { playerBattleStats } from './stageBattleSimulation'
import { EFFECT_LABEL_ZH, type GameplayEffect, type LocalizedNames } from '../lib/gameplaySchema'
import { groupPlayerCharacters, type RangerData } from './playerRoster'
import HeroArt from './HeroArt'

const PREFERENCE_KEY = 'rangerepic:classes:v1'
export const localizedName = (names: LocalizedNames, fallback: string) => names.th?.trim() || fallback
export const nameOf = (d: RangerData) => localizedName(d.gameplayClass.names, d.playId)
export const characterNameOf = (d: RangerData) => localizedName(d.gameplayCharacter.names, d.gameplayCharacter.id)
const elementInfo = (element: string) => {
  const labels: Record<string, string[]> = { fire: ['Fire','ธาตุไฟ','火','火'], water: ['Water','ธาตุน้ำ','水','水'], wood: ['Wood','ธาตุไม้','木','木'], light: ['Light','ธาตุแสง','光','光'], dark: ['Dark','ธาตุมืด','暗','闇'] }
  const icons: Record<string,string> = { fire:'🔥', water:'💧', wood:'🌿', light:'✨', dark:'🌑' }
  const i = ({ en:0, th:1, zh:2, jp:3 } as Record<string,number>)[getLang()] ?? 0
  return { icon: icons[element] ?? '✦', label: labels[element]?.[i] ?? element }
}
const ElementTag = ({ element }: { element: string }) => { const e = elementInfo(element); return <span className={'ep-element-tag ep-element-'+element}>{e.icon} {e.label}</span> }

function readChoices(): Record<string, string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(PREFERENCE_KEY) ?? '{}')
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, string> : {}
  } catch { return {} }
}
export function rememberClass(row: RangerData) {
  try { localStorage.setItem(PREFERENCE_KEY, JSON.stringify({ ...readChoices(), [row.gameplayCharacter.id]: row.playId })) } catch { /* selection still works without storage */ }
}

export function ClassSelection({ data, initialClassId, onConfirm, onBack, confirmLabel = ui('teamConfirmAdd') }: {
  data: RangerData[]; initialClassId?: string | null; onConfirm: (row: RangerData) => void; onBack: () => void; confirmLabel?: string
}) {
  useLang()
  const initial = data.find(d => d.playId === initialClassId)
  const [characterId, setCharacterId] = useState<string | null>(initial?.gameplayCharacter.id ?? null)
  const [classId, setClassId] = useState<string | null>(initial?.playId ?? null)
  const collection = useCollection()
  const groups = groupPlayerCharacters(data).filter(g => collection.ownedCharacters.includes(g.character.id))
  const group = groups.find(g => g.character.id === characterId)
  const selected = group?.classes.find(d => d.playId === classId) ?? group?.classes[0]
  const chooseCharacter = (id: string) => {
    setCharacterId(id)
    setClassId(readChoices()[id] ?? null)
  }
  return <section className="ep-selection">
    <div className="ep-page-heading">
      <button className="ep-back" onClick={() => group ? setCharacterId(null) : onBack()}>← {group ? ui('selectionBackCharacters') : ui('selectionBack')}</button>
      <span className="ep-eyebrow">{group ? '02 / CLASS' : '01 / CHARACTER'}</span>
      <h1>{group ? ui('selectionClassTitle',{name:localizedName(group.character.names, group.character.id)}) : ui('selectionCharacterTitle')}</h1>
      <p>{group ? ui('selectionClassIntro') : ui('selectionCharacterIntro')}</p>
    </div>
    {!groups.length && <p className="ep-empty">{ui('selectionNoCharacters')}</p>}
    {!group && <div className="ep-character-grid">{groups.map(g => {
      const row = g.classes.find(d => d.playId === readChoices()[g.character.id]) ?? g.classes[0]
      return <button className="ep-character-card" key={g.character.id} onClick={() => chooseCharacter(g.character.id)}>
        <span className="ep-character-art"><img src={`/rangers/${row.item.id}/thumb.png`} alt="" /></span>
        <strong>{localizedName(g.character.names, g.character.id)}</strong>
        <ElementTag element={row.config.element} />
        <span>{ui('selectionClassCount',{n:String(g.classes.length)})}</span><span className="ep-card-link">{ui('selectionChooseClass')}</span>
      </button>
    })}</div>}
    {group && selected && <div className="ep-class-layout">
      <aside className="ep-class-list" aria-label={ui('selectionAvailableClasses')}>{group.classes.map(row => <button key={row.playId} className={'ep-class-option' + (row.playId === selected.playId ? ' selected' : '')} aria-pressed={row.playId === selected.playId} onClick={() => setClassId(row.playId)}>
        <img src={`/rangers/${row.item.id}/thumb.png`} alt="" /><span><strong>{nameOf(row)}</strong><small>{roleLabel(row.gameplayClass.role)}</small><ElementTag element={row.config.element} /></span>
      </button>)}</aside>
      <div className="ep-class-preview"><HeroArt id={selected.item.id} config={selected.config} /><h2>{nameOf(selected)}</h2><ElementTag element={selected.config.element} /><p>{thaiDescription(group.character.description) ? group.character.description : ''}</p>
        <button className="ep-primary" onClick={() => { rememberClass(selected); onConfirm(selected) }}>{confirmLabel}</button>
      </div>
      <ClassDetails row={selected} />
    </div>}
  </section>
}

const localeIndex = () => ({ en: 0, th: 1, zh: 2, jp: 3 }[getLang()])
const words = {
 targets: { single: ['1 enemy (choose target)', 'ศัตรู 1 ตัว (เลือกเป้าหมาย)', '1名敵人（玩家決定）', '敵1体（対象を選択）'], random: ['1 random enemy', 'ศัตรูสุ่ม 1 ตัว', '隨機1名敵人', 'ランダムな敵1体'], lowestHp: ['Enemy with lowest HP', 'ศัตรูที่มี HP ต่ำสุด', '體力最低的1名敵人', 'HPが最も低い敵1体'], highestHp: ['Enemy with highest HP', 'ศัตรูที่มี HP สูงสุด', '體力最高的1名敵人', 'HPが最も高い敵1体'], all: ['All enemies', 'ศัตรูทั้งหมด', '全體敵人', '敵全体'], singleAlly: ['1 ally (including self)', 'เพื่อนร่วมทีม 1 ตัว (เลือกตัวเองได้)', '一名友軍（可選自己）', '味方1体（自分も選択可）'], allAllies: ['All allies', 'เพื่อนร่วมทีมทั้งหมด', '全體友軍', '味方全体'] },
 selectors: { manual: ['Choose manually', 'เลือกเป้าหมายเอง', '手動選擇', '手動選択'], random: ['Random', 'สุ่ม', '隨機', 'ランダム'], lowestHp: ['Lowest HP first', 'เรียงจาก HP ต่ำสุด', '體力由低至高', 'HPが低い順'], highestHp: ['Highest HP first', 'เรียงจาก HP สูงสุด', '體力由高至低', 'HPが高い順'], lowestAttack: ['Lowest ATK first', 'เรียงจากพลังโจมตีต่ำสุด', '攻擊力由低至高', '攻撃力が低い順'], highestAttack: ['Highest ATK first', 'เรียงจากพลังโจมตีสูงสุด', '攻擊力由高至低', '攻撃力が高い順'] },
 effects: {
 damage:['Damage (N% ATK)','สร้างความเสียหาย (N% ของ ATK)','傷害（攻擊力 N%）','ダメージ（攻撃力 N%）'], damageOverTime:['Damage over time (N% ATK)','สร้างความเสียหายต่อเนื่อง (N% ของ ATK)','持續傷害（攻擊力 N%）','継続ダメージ（攻撃力 N%）'], poison:['Poison','พิษ','中毒','毒'], deadlyPoison:['Deadly poison','พิษร้ายแรง','劇毒','猛毒'], attackDown:['Reduce ATK','ลดพลังโจมตี','降低攻擊力','攻撃力低下'], critRateDown:['Reduce critical rate','ลดอัตราคริติคอล','降低爆擊機率','クリティカル率低下'], critDamageDown:['Reduce critical damage','ลดความเสียหายคริติคอล','降低爆擊傷害','クリティカルダメージ低下'], hitRateDown:['Reduce accuracy','ลดความแม่นยำ','降低命中率','命中率低下'], vulnerable:['Vulnerable','ทำให้ได้รับความเสียหายเพิ่ม','脆弱','被ダメージ増加'], stun:['Stun','ทำให้ชะงัก','暈眩','気絶'], silence:['Silence','ปิดผนึกสกิล','沈默','沈黙'], healingDown:['Reduce healing','ลดการฟื้นฟู','妨礙回復','回復量低下'], removeShield:['Remove shield','ทำลายโล่','解除護盾','シールド解除'], dispelBuffs:['Dispel buffs','ลบบัฟ','解除增益效果','強化効果解除'], shield:['Shield','สร้างโล่','護盾','シールド'], heal:['Restore HP','ฟื้นฟู HP','回復體力','HP回復'], attackUp:['Increase ATK','เพิ่มพลังโจมตี','提升攻擊力','攻撃力上昇'], critRateUp:['Increase critical rate','เพิ่มอัตราคริติคอล','提升爆擊機率','クリティカル率上昇'], critDamageUp:['Increase critical damage','เพิ่มความเสียหายคริติคอล','提升爆擊傷害','クリティカルダメージ上昇'], reflect:['Reflect','สะท้อนความเสียหาย','反射','反射'], taunt:['Taunt','ยั่วยุ','挑釁','挑発'], damageReduction:['Damage reduction','ลดความเสียหายที่ได้รับ','減傷','被ダメージ軽減'], cleanseDebuffs:['Remove debuffs','ลบสถานะด้านลบ','解除負面效果','弱体効果解除'], cleanseDamageOverTime:['Remove damage over time','ล้างความเสียหายต่อเนื่อง','解除持續傷害','継続ダメージ解除'], cleansePoison:['Cure poison','ล้างพิษ','解除中毒／劇毒','毒解除'], fixedDamage:['Fixed damage','ความเสียหายคงที่','固定傷害','固定ダメージ'], removeTaunt:['Remove taunt','ยกเลิกยั่วยุ','解除挑釁','挑発解除'], removeStun:['Remove stun','แก้อาการชะงัก','解除暈眩','気絶解除'], removeSilence:['Remove silence','แก้ใบ้','解除沈默','沈黙解除'],
 skillResDown:['Reduce skill resistance','ลดต้านทานสกิล','降低技能抗性','スキル耐性低下'],
 skillEvadeDown:['Reduce skill evasion','ลดหลบสกิล','降低技能閃避','スキル回避低下'],
 evadeDown:['Reduce evasion','ลดอัตราหลบ','降低閃避率','回避率低下'],
 skillHitDown:['Reduce skill accuracy','ลดความแม่นยำสกิล','降低技能命中','スキル命中率低下'],
 skillHitUp:['Increase skill accuracy','เพิ่มความแม่นยำสกิล','提升技能命中','スキル命中率上昇'],
 skillEvadeUp:['Increase skill evasion','เพิ่มหลบสกิล','提升技能閃避','スキル回避率上昇'],
 evadeUp:['Increase evasion','เพิ่มอัตราหลบ','提升閃避率','回避率上昇'],
 speedUp:['Increase speed','เพิ่มความเร็วและได้เทิร์นไวขึ้น','提升速度','速度上昇'],
 speedDown:['Reduce speed','ลดความเร็วและทำให้ได้เทิร์นช้าลง','降低速度','速度低下'],
 breakInvincible:['Break invincibility barrier','ทำลายบาเรียอมตะ','解除無敵屏障','無敵バリア解除'],
 skillGaugeGainModifier:['Modify skill-gauge gain','ปรับปริมาณเกจสกิลที่สะสม','技能量表累積量調整','スキルゲージ獲得量変更'],
 poisonDamageReduction:['Reduce poison damage','ลดความเสียหายจากพิษ','降低中毒傷害','毒ダメージ軽減'],
 deadlyPoisonDamageReduction:['Reduce deadly-poison damage','ลดความเสียหายจากพิษร้ายแรง','降低劇毒傷害','猛毒ダメージ軽減']
 } }
const pick = (a: string[]) => a[localeIndex()]
const targetLabel = (key: keyof typeof words.targets) => pick(words.targets[key])
const selectorLabel = (key: keyof typeof words.selectors) => pick(words.selectors[key])
const hasCjk = (s: string) => /[\u3400-\u9fff]/.test(s)
const authored = (s: string | undefined) => !!s?.trim() && (getLang() === 'zh' || !hasCjk(s))
const thaiDescription = (s: string | undefined) => !!s?.trim() && /[\u0E00-\u0E7F]/.test(s) && !hasCjk(s)

const triggerWords: Record<string, string[]> = {
 whileOnField:['While on the field','ขณะอยู่ในสนาม','在場上時','フィールドにいる間'],
 battleStart:['At battle start','เมื่อเริ่มการต่อสู้','戰鬥開始時','バトル開始時'],
 roundStart:['At round start','เมื่อเริ่มเทิร์น','回合開始時','ターン開始時'],
 roundEnd:['At round end','เมื่อจบเทิร์น','回合結束時','ターン終了時'],
 everyNRounds:['Every N rounds','ทุก N เทิร์น','每 N 回合','Nターンごと'],
 selfDied:['When defeated','เมื่อตัวละครนี้หมดสภาพ','自身退場時','自身が倒れた時'],
 allyDied:['When an ally is defeated','เมื่อเพื่อนร่วมทีมหมดสภาพ','我方角色退場時','味方が倒れた時'],
 enemyDied:['When an enemy is defeated','เมื่อศัตรูหมดสภาพ','敵方角色退場時','敵が倒れた時'],
 damaged:['When taking damage','เมื่อได้รับความเสียหาย','受到傷害時','ダメージを受けた時'],
 beforeDamaged:['Before taking damage','ก่อนรับความเสียหาย','受到傷害前','ダメージを受ける前'],
 afterDamaged:['After taking damage','หลังได้รับความเสียหาย','受到傷害後','ダメージを受けた後'],
 statusApplied:['When a status is applied','เมื่อได้รับสถานะ','被施加狀態時','状態を受けた時'],
 hpChanged:['When HP changes','เมื่อ HP เปลี่ยน','HP變化時','HPが変化した時']
};
const conditionWords: Record<string, string[]> = {
 round:['Current round','เทิร์นปัจจุบัน','目前回合','現在のターン'],
 allyAliveCount:['Living allies','จำนวนเพื่อนร่วมทีมที่ยังอยู่','我方存活數','生存している味方数'],
 enemyAliveCount:['Living enemies','จำนวนศัตรูที่ยังอยู่','敵方存活數','生存している敵数'],
 selfHpPercent:['Own HP','HP ของตัวเอง','自身 HP','自身の HP'],
 receivedDamage:['Damage received','ความเสียหายที่ได้รับ','受到的傷害','受けたダメージ'],
 statusType:['Status type','ประเภทสถานะ','狀態類型','状態の種類'],
 hasStatus:['Has status','มีสถานะ','持有狀態','状態を持っている'],
 hasEffect:['Has effect','มีเอฟเฟกต์','持有效果','効果を持っている'],
 hasShield:['Has shield','มีโล่ป้องกัน','持有護盾','シールドを持っている']
};
const opWords: Record<string,string[]> = {
 '<':['<','น้อยกว่า','小於','未満'], '<=':['≤','ไม่เกิน','以下','以下'], '=':['=','เท่ากับ','等於','等しい'], '>=':['≥','ตั้งแต่','以上','以上'], '>':['>','มากกว่า','大於','超える']
};
const triggerLabel=(key:string)=>triggerWords[key]?.[localeIndex()] ?? (getLang()==='th'?'เมื่อเกิดเงื่อนไขพิเศษ':getLang()==='jp'?'特殊条件成立時':getLang()==='zh'?'特殊條件成立時':'When a special condition occurs');
const conditionLabel=(c:{type:string;operator?:string;value:number|string})=>{
 const label=conditionWords[c.type]?.[localeIndex()] ?? (getLang()==='th'?'เงื่อนไขพิเศษ':getLang()==='jp'?'特殊条件':getLang()==='zh'?'特殊條件':'Special condition');
 if(c.type==='selfHpPercent') return label+' '+(opWords[c.operator ?? '=']?.[localeIndex()] ?? '')+' '+String(c.value)+'%';
 if(c.type==='hasEffect'||c.type==='hasStatus'||c.type==='statusType') return label+': '+String(c.value);
 return label+(c.operator ? ' '+(opWords[c.operator]?.[localeIndex()] ?? '')+' ' : ' ')+String(c.value);
};
const roleLabel=(role:string)=>{
 const map:Record<string,string[]>={tank:['Tank','แทงก์','坦克','タンク'],fighter:['Fighter','นักสู้','戰士','ファイター'],shooter:['Shooter','มือยิง','射手','シューター'],assassin:['Assassin','นักลอบสังหาร','刺客','アサシン'],mage:['Mage','นักเวท','法師','魔法使い'],support:['Support','สนับสนุน','輔助','サポート'],'未分類':['Unassigned','ยังไม่ระบุ','未分類','未設定']};
 return map[role]?.[localeIndex()] ?? (getLang()==='th'?'ไม่ระบุ':getLang()==='jp'?'未設定':getLang()==='zh'?'未分類':'Unassigned');
};
const skillNames:Record<string,string[]>={'火焰拳':['Fire Fist','หมัดเพลิง','火焰拳','炎の拳'],'終極回復':['Ultimate Healing','ฟื้นฟูขั้นสูง','終極回復','究極回復'],'正義雷射光':['Justice Laser','เลเซอร์แห่งความยุติธรรม','正義雷射光','正義のレーザー'],'焦糖爆米花':['Caramel Popcorn','ป๊อปคอร์นคาราเมล','焦糖爆米花','キャラメルポップコーン']};
const localizedSkillName=(name?:string)=>name ? skillNames[name]?.[localeIndex()] : undefined;

function Effects({ effects, ability = false }: { effects: GameplayEffect[]; ability?: boolean }) {
  const scope = (key: string) => ({ self:['Self','ตัวเอง','自身','自身'], allAllies:['All allies','เพื่อนร่วมทีมทั้งหมด','我方全體','味方全体'], allEnemies:['All enemies','ศัตรูทั้งหมด','敵方全體','敵全体'], attacker:['Attacker','ผู้โจมตี','攻擊者','攻撃者'] } as Record<string,string[]>)[key]?.[localeIndex()] ?? key
  return effects.length ? <ul className="ep-effects">{effects.map((effect, i) => {
    const template = words.effects[effect.type as keyof typeof words.effects]
    const zh = EFFECT_LABEL_ZH[effect.type] ?? ''
    const hasValueToken = !!template?.some(text => text.includes('N%')) || zh.includes('N%')
    const label = template
      ? pick(template).replace('N%', String(effect.value ?? 0) + '%')
      : (getLang() === 'zh' ? zh : getLang() === 'th' ? 'เอฟเฟกต์ ' + effect.type : getLang() === 'jp' ? '効果 ' + effect.type : 'Effect: ' + effect.type)
    const value = effect.value !== undefined && !hasValueToken ? ' ' + effect.value + (effect.type === 'fixedDamage' ? '' : '%') : ''
    const hits = effect.hits !== undefined ? ' · ' + effect.hits + (getLang() === 'th' ? ' ครั้ง' : getLang() === 'jp' ? ' 回' : ' Hit') : ''
    const duration = effect.duration !== undefined ? ' · ' + effect.duration + (getLang() === 'th' ? ' เทิร์น' : getLang() === 'jp' ? ' ターン' : ' Round') : ''
    return <li key={i}>{ability ? scope(effect.abilityTarget ?? 'self') + ': ' : effect.targetSide ? (getLang() === 'th' ? effect.targetSide === 'enemy' ? 'ศัตรู: ' : 'ฝ่ายเรา: ' : pick(effect.targetSide === 'enemy' ? ['Enemy: ','ศัตรู: ','敵方：','敵：'] : ['Ally: ','ฝ่ายเรา: ','我方：','味方：'])) : ''}{label}{value}{hits}{duration}</li>
  })}</ul> : <p className="ep-muted">{ui('classNoExtraEffects')}</p>
}
export function ClassDetails({ row }: { row: RangerData }) {
  const c = row.gameplayClass
  const collection = useCollection()
  const level = heroLevel(collection, row.playId)
  const exp = heroExp(collection, row.playId)
  const expNeed = heroExpToNext(level)
  const gearItems = equippedItems(collection, row.playId)
  const combatStats = playerBattleStats(c, level, Math.max(0, Number(row.config.stats.skillRes) || 0), gearItems, row.config.element)
  const levelText = getLang() === 'th' ? 'เลเวลเรนเจอร์' : getLang() === 'jp' ? 'レンジャーレベル' : getLang() === 'zh' ? '遊俠等級' : 'Ranger Level'
  const expText = getLang() === 'th' ? 'ประสบการณ์' : getLang() === 'jp' ? '経験値' : getLang() === 'zh' ? '經驗值' : 'EXP'
  const labels: Record<string, string> = {
    hp: ui('classHp'), atk: ui('classAttack'),
    def: getLang() === 'th' ? 'ป้องกัน' : getLang() === 'jp' ? '防御' : getLang() === 'zh' ? '防禦' : 'DEF',
    spd: getLang() === 'th' ? 'ความเร็ว' : getLang() === 'jp' ? '速度' : getLang() === 'zh' ? '速度' : 'SPD',
    crit: ui('classCritRate'), critDmg: ui('classCritDamage'),
    evade: getLang() === 'th' ? 'หลบหลีก' : getLang() === 'jp' ? '回避' : getLang() === 'zh' ? '閃避' : 'EVADE',
    hit: ui('classHitRate'),
    skillEvade: getLang() === 'th' ? 'หลบสกิล' : getLang() === 'jp' ? 'スキル回避' : getLang() === 'zh' ? '技能閃避' : 'SKILL EVADE',
    skillHit: getLang() === 'th' ? 'แม่นสกิล' : getLang() === 'jp' ? 'スキル命中' : getLang() === 'zh' ? '技能命中' : 'SKILL HIT',
    skillRes: getLang() === 'th' ? 'ต้านทานสกิล' : getLang() === 'jp' ? 'スキル耐性' : getLang() === 'zh' ? '技能抗性' : 'SKILL RES',
    skillDmgRes: getLang() === 'th' ? 'ลดความเสียหายสกิล' : getLang() === 'jp' ? 'スキルダメージ軽減' : getLang() === 'zh' ? '技能傷害減免' : 'SKILL DMG RES',
  }
  const rateStats = new Set(['crit', 'critDmg', 'evade', 'hit', 'skillEvade', 'skillHit', 'skillRes', 'skillDmgRes'])
  const stats = Object.entries(combatStats).map(([key, value]) => [labels[key] ?? key.toUpperCase(), `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 1 })}${rateStats.has(key) ? '%' : ''}`])
  const gearText = getLang() === 'th'
    ? { title: 'เกียร์ที่สวมใส่และค่าพลังจริง', main: 'ค่าหลัก', fixed: 'ค่าคงที่', options: 'ค่าสุ่ม', element: 'ค่าธาตุ', active: 'ทำงาน', inactive: 'ไม่ทำงาน · ธาตุไม่ตรง', empty: 'ยังไม่ได้สวมใส่เกียร์' }
    : getLang() === 'jp'
      ? { title: '装備中ギアと実際の能力値', main: 'メイン', fixed: '固定効果', options: '追加効果', element: '属性効果', active: '有効', inactive: '無効 · 属性不一致', empty: 'ギア未装備' }
      : getLang() === 'zh'
        ? { title: '已裝備裝備與實際能力值', main: '主要能力', fixed: '固定效果', options: '隨機能力', element: '屬性能力', active: '生效中', inactive: '未生效 · 屬性不符', empty: '尚未裝備' }
        : { title: 'Equipped gear · actual stat lines', main: 'Main', fixed: 'Fixed', options: 'Options', element: 'Element', active: 'Active', inactive: 'Inactive · element mismatch', empty: 'No gear equipped' }
  const gearStatName = (key: string) => labels[key] ?? key.toUpperCase()
  const gearLineText = (line: { stat: string; value: number }) => `${gearStatName(line.stat)} +${Number(line.value).toLocaleString(undefined, { maximumFractionDigits: 1 })}%`
  return <div className="ep-details">
    <section><h3>{ui('classStats')}</h3><ElementTag element={row.config.element} /><p><strong>{levelText} Lv.{level}</strong> · {level >= 60 ? (getLang() === 'th' ? 'เลเวลสูงสุด' : getLang() === 'jp' ? '最大レベル' : getLang() === 'zh' ? '最高等級' : 'MAX LEVEL') : `${expText} ${exp.toLocaleString()} / ${expNeed.toLocaleString()}`}</p><dl className="ep-stats">{stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><small>{getLang() === 'th' ? 'รวมเลเวล เกียร์ที่สวมใส่ โบนัสเซ็ต และค่าธาตุที่ตรงกันแล้ว · ใช้สูตรเดียวกับการต่อสู้' : getLang() === 'jp' ? 'レベル、装備、セット効果、属性一致効果を反映 · 戦闘と同じ計算式' : getLang() === 'zh' ? '已計入等級、裝備、套裝與相符屬性效果 · 與戰鬥使用相同公式' : 'Includes level, equipped gear, set bonuses and matching elemental lines · same formula as battle.'}</small>{c.statProvenance?.kind === 'balance-derived' && <small className="ep-muted">{getLang() === 'th' ? 'หมายเหตุ: HP/ATK ต้นฉบับไม่มีในแคตตาล็อก ค่าที่แสดงเป็นค่าปรับสมดุลของ RangersDark ไม่ใช่ค่าสถานะต้นฉบับ LINE Rangers' : getLang() === 'jp' ? '注記：原作カタログにHP/ATKがないため、表示値はRangersDark独自のバランス値であり、LINE Rangersの原作ステータスではありません。' : getLang() === 'zh' ? '注意：原始目錄沒有HP/ATK資料；此處顯示的是RangersDark平衡數值，並非LINE Rangers原始能力值。' : 'Note: Original HP/ATK are missing from the source catalog. Displayed values are RangersDark balance values, not original LINE Rangers stats.'}</small>}</section>
    <section><h3>{gearText.title}</h3>{gearItems.length ? gearItems.map(item => {
      const tpl = GEAR_BY_ID[item.tpl]
      if (!tpl) return null
      const lines = itemLines(item, row.config.element)
      const locale = getLang() as 'en' | 'th' | 'zh' | 'jp'
      return <div className="ep-gear-summary" key={item.uid}>
        <strong>{tpl.name[locale] ?? tpl.name.en} · +{item.level}</strong>
        <ul className="ep-effects">
          <li>{gearText.main}: {gearLineText(lines.main)}</li>
          {lines.fixed.map((line, index) => <li key={'f'+index}>{gearText.fixed}: {gearLineText(line)}</li>)}
          {lines.subs.map((line, index) => <li key={'s'+index}>{gearText.options}: {gearLineText(line)}</li>)}
          <li>{gearText.element}: {gearLineText(lines.elem)} · {lines.elemOn ? gearText.active : gearText.inactive}</li>
        </ul>
      </div>
    }) : <p>{gearText.empty}</p>}</section>
    <section><h3>{ui('classNormalAttack')}</h3><p>{targetLabel(c.normalAttack.target)} · {c.normalAttack.hits} {getLang() === 'th' ? 'ครั้ง' : getLang() === 'jp' ? '回' : 'Hit'}</p><p>{getLang() === 'th' ? 'โจมตีแต่ละครั้งสร้างความเสียหายพื้นฐาน ' + Math.round(combatStats.atk).toLocaleString() + ' หน่วย และสะสมเกจสกิล +' + c.normalAttack.skillGaugeGain + '% ต่อการกระทำ 1 ครั้ง' : getLang() === 'jp' ? '1回ごとに基礎ダメージ ' + Math.round(combatStats.atk).toLocaleString() + '。行動1回につきスキルゲージ+' + c.normalAttack.skillGaugeGain + '%。' : getLang() === 'zh' ? '每 Hit 造成 ' + Math.round(combatStats.atk).toLocaleString() + ' 基礎傷害，每次行動技能條 +' + c.normalAttack.skillGaugeGain + '%。' : 'Each hit deals ' + Math.round(combatStats.atk).toLocaleString() + ' base damage at the current Ranger level. Each action adds ' + c.normalAttack.skillGaugeGain + '% skill gauge.'}</p><Effects effects={c.normalAttack.effects ?? []} /></section>
    {(c.normalSupport.effects.length > 0 || thaiDescription(c.normalSupport.description)) && <section><h3>{ui('classNormalSupport')}</h3><p>{targetLabel(c.normalSupport.target)}</p>{thaiDescription(c.normalSupport.description) && <p className="ep-authored-description">{c.normalSupport.description}</p>}<Effects effects={c.normalSupport.effects} /></section>}
    <section><h3>{c.skill.icon && <img className="ep-effect-icon" src={c.skill.icon} alt="" />}{localizedSkillName(c.skill.name) ?? (authored(c.skill.name) ? c.skill.name : getLang() === 'th' ? 'สกิลพิเศษ' : getLang() === 'jp' ? '特殊スキル' : getLang() === 'zh' ? '技能' : 'Special Skill')}</h3>
      {c.skillEnabled === false && <p className="ep-muted">{getLang() === 'th' ? 'สกิลต้นฉบับนี้ยังไม่รองรับในระบบต่อสู้ชั่วคราว ตัวละครยังใช้การโจมตีปกติได้' : getLang() === 'jp' ? 'このスキルは現在の戦闘エンジンで未対応です。通常攻撃は使用できます。' : getLang() === 'zh' ? '此原始技能尚未受到戰鬥系統支援；角色仍可使用普通攻擊。' : 'This original skill is not supported by the battle engine yet. Normal attacks remain available.'}</p>}
      {thaiDescription(c.skill.description) && <p className="ep-authored-description">{c.skill.description}</p>}
      <p>{getLang() === 'th' ? (c.skill.target.side === 'enemy' ? 'เป้าหมาย: ฝ่ายศัตรู' : 'เป้าหมาย: ฝ่ายเรา') : c.skill.target.side === 'enemy' ? 'Target: Enemy' : 'Target: Ally'} · {c.skill.target.count === 'all' ? (getLang() === 'th' ? 'ทั้งหมด' : 'All') : c.skill.target.count + (getLang() === 'th' ? ' ตัว' : ' targets')} · {selectorLabel(c.skill.target.selector)}</p>
      <p>{getLang() === 'th' ? 'การใช้สกิล: สะสมเกจจากการโจมตีปกติ +' + c.normalAttack.skillGaugeGain + '% ต่อการกระทำ สูงสุด 100% เมื่อเกจเต็มจึงใช้สกิลได้' : getLang() === 'jp' ? 'スキル使用: 通常攻撃1回ごとにゲージ+' + c.normalAttack.skillGaugeGain + '%。100%で使用可能。' : getLang() === 'zh' ? '技能使用：每次普通攻擊累積 +' + c.normalAttack.skillGaugeGain + '%，能量達 100% 時可使用。' : 'Skill use: each normal-attack action adds ' + c.normalAttack.skillGaugeGain + '% gauge. Available at 100%.'}</p>
      {c.skill.chargeTurns ? <p>{getLang() === 'th' ? 'ใช้เวลาเตรียมท่า ' + c.skill.chargeTurns + ' เทิร์นก่อนปล่อยสกิล' : 'Charge time: ' + c.skill.chargeTurns + ' turns.'}</p> : null}
      <h4>{getLang() === 'th' ? 'ผลของสกิลที่เกิดขึ้นจริง' : getLang() === 'jp' ? '実際のスキル効果' : getLang() === 'zh' ? '實際技能效果' : 'Actual skill effects'}</h4>
      <Effects effects={c.skill.effects} />
    </section>
    <section><h3>{ui('classAbilities')}</h3>{c.abilities.length ? c.abilities.map((a, i) => <div className="ep-ability" key={a.id}>
      <h4>{a.icon && <img className="ep-effect-icon" src={a.icon} alt="" />}{authored(a.name) ? a.name : (getLang() === 'th' ? 'ความสามารถ ' : 'Ability ') + (i + 1)}</h4>
      {thaiDescription(a.description) ? <p className="ep-authored-description">{a.description}</p> : <><p>{pick(['Activation','เงื่อนไขการทำงาน','觸發條件','発動条件'])}: {triggerLabel(a.trigger)}</p>{a.conditions.map((condition, j) => <p key={j}>{conditionLabel(condition)}</p>)}<Effects effects={a.effects} ability /></>}
    </div>) : <p>{ui('classNone')}</p>}</section>
  </div>
}
