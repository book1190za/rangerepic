import { useState } from 'react'
import { ClassSelection, characterNameOf, nameOf } from './ClassSelection'
import { ui, useLang } from './uiText'
import { MAX_BATTLE_RANGERS, SLOT_KEYS, emptyTeam, placeClass, type Formation, type RangerData, type SlotKey } from './playerRoster'
export { SLOT_KEYS, emptyTeam, type Formation, type RangerData, type TeamSlots } from './playerRoster'

export default function TeamBuilder({ data, formation, setFormation, onStart, onDone, busy, message, playerOnly = false, manageOnly = false, stageName = '' }: {
  data: RangerData[]; formation: Formation; setFormation: (f: Formation | ((f: Formation) => Formation)) => void; onStart: () => void; onDone?: () => void; busy: boolean; message: string
  playerOnly?: boolean; manageOnly?: boolean; stageName?: string
}) {
  useLang()
  const [picker, setPicker] = useState<{ side: 0 | 1; slot: SlotKey } | null>(null)
  const rowOf = (id: string | null) => data.find(d => d.playId === id)
  const canStart = SLOT_KEYS.some(k => rowOf(formation[0][k]))
  if (picker) return <ClassSelection key={`${picker.side}:${picker.slot}`} data={data} initialClassId={formation[picker.side][picker.slot]} onBack={() => setPicker(null)} confirmLabel={ui('teamConfirmAdd')} onConfirm={row => {
    setFormation(f => placeClass(f, data, picker.side, picker.slot, row.playId)); setPicker(null)
  }} />
  return <main className="ep-team-page">
    <div className="ep-page-heading ep-team-heading"><span className="ep-eyebrow">{manageOnly ? 'TEAM / FORMATION' : playerOnly ? 'TEAM / STAGE' : 'TEAM / PRACTICE'}</span><h1>{manageOnly ? 'จัดทีมเรนเจอร์' : playerOnly ? ui('teamStageTitle') : ui('teamPracticeTitle')}</h1><p>{manageOnly ? 'เลือกตัวละครที่เป็นเจ้าของได้สูงสุด 4 ตัว · แนวหน้า 2 ตัว · แนวหลัง 2 ตัว' : playerOnly ? ui('teamStageIntro',{stage:stageName,max:String(MAX_BATTLE_RANGERS)}) : ui('teamPracticeIntro',{max:String(MAX_BATTLE_RANGERS)})}</p><div className="ep-team-proof"><span className="ep-team-proof-dot" /><span>แสดงเฉพาะตัวละครที่บัญชีเป็นเจ้าของ</span><strong>{data.length} คลาสที่ใช้ได้</strong></div></div>
    <div className="ep-team-boards">{([0] as const).map(side => {
      const count = SLOT_KEYS.filter(k => rowOf(formation[side][k])).length
      return <section className={'ep-team-board side-' + side} key={side}>
      <header><h2>{ui('teamOurs')} <small>{count} / {MAX_BATTLE_RANGERS}</small></h2><button disabled={busy} onClick={() => setFormation(f => [emptyTeam(), f[1]])}>{ui('clear')}</button></header>
      <div className="ep-slots">{SLOT_KEYS.map((slot, i) => {
        const row = rowOf(formation[side][slot])
        const full = !row && count >= MAX_BATTLE_RANGERS
        const position = ui('teamPosition',{n:String(i+1)})
        return <div className={'ep-slot' + (row ? ' filled' : '') + (full ? ' capped' : '')} key={slot}>
          <button className="ep-slot-select" disabled={busy || !data.length || full} onClick={() => setPicker({ side, slot })} aria-label={`${side === 0 ? ui('teamOurs') : ui('teamOpponent')} ${position}: ${row ? ui('teamReplace') : ui('teamChooseCharacter')}`}>
            <small>{position}</small>{row ? <><img src={`/rangers/${row.item.id}/thumb.png`} alt="" /><strong>{characterNameOf(row)}</strong><span>{nameOf(row)}</span><small className={'ep-element-tag ep-element-'+row.config.element}>{({fire:'🔥 Fire',water:'💧 Water',wood:'🌿 Wood',light:'✨ Light',dark:'🌑 Dark'} as Record<string,string>)[row.config.element] ?? row.config.element}</small><em>{ui('teamReplace')}</em></> : <><b className="ep-plus">＋</b><span>{ui('teamChooseCharacter')}</span></>}
          </button>
          {row && <button className="ep-slot-remove" disabled={busy} aria-label={ui('teamRemoveCharacter',{name:characterNameOf(row)})} onClick={() => setFormation(f => placeClass(f, data, side, slot, null))}>×</button>}
        </div>
      })}</div>
    </section>})}</div>
    {message && <p className="ep-error" role="alert">{message}</p>}
    <footer className="ep-team-footer"><p>{manageOnly ? (canStart ? 'ทีมจะบันทึกอัตโนมัติเมื่อเปลี่ยนตำแหน่ง' : 'เลือกตัวละครเพื่อจัดทีมของคุณ') : canStart ? ui('teamReadyText') : (playerOnly ? ui('teamNeedPlayer') : ui('teamNeedBoth'))}</p>{manageOnly ? <button className="ep-primary" disabled={busy} onClick={onDone}>กลับล็อบบี้</button> : <button className="ep-primary" disabled={busy || !canStart} onClick={onStart}>{busy ? ui('uiLoading') : (playerOnly ? ui('teamStartStage') : ui('teamStartBattle'))}</button>}</footer>
  </main>
}
