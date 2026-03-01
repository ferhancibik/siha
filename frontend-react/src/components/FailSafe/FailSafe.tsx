import { useState, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

interface FailSafeProps {
  onCommand: (command: string) => void
}

const BUTTONS = [
  { id: 'rtl', label: 'RTL', sub: 'Return To Launch', cmd: 'RTL', color: '#d4943a', icon: '⟲', confirm: true, danger: false },
  { id: 'land', label: 'OTONOM İNİŞ', sub: 'Auto Landing', cmd: 'EMERGENCY_LAND', color: '#6ec6d8', icon: '↓', confirm: true, danger: false },
  { id: 'mode', label: 'MOD DEĞİŞTİR', sub: 'Autonomous / Manual', cmd: 'MODE_TOGGLE', color: '#d4d4d8', icon: '⇄', confirm: false, danger: false },
  { id: 'kill', label: 'ACİL KESİCİ', sub: 'KILL SWITCH', cmd: 'KILL_SWITCH', color: '#e05555', icon: '✕', confirm: true, danger: true },
]

function ConfirmDialog({ btn, onOk, onCancel }: { btn: typeof BUTTONS[0]; onOk: () => void; onCancel: () => void }) {
  return (
    <motion.div initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.92 }}
      style={{
        position: 'absolute', inset: 0, zIndex: 50,
        background: 'rgba(5,5,5,0.96)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: 'Roboto Mono, monospace',
      }}
    >
      <div style={{ border: `1px solid ${btn.color}`, padding: 16, width: '90%', boxShadow: `0 0 20px ${btn.color}33` }}>
        <div style={{ textAlign: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 28, color: btn.color, textShadow: `0 0 16px ${btn.color}`, marginBottom: 4 }}>{btn.icon}</div>
          <div style={{ fontSize: 12, fontWeight: 700, color: btn.color, letterSpacing: 3 }}>{btn.label} ONAYLA</div>
          <div style={{ fontSize: 9, color: '#5a5e68', marginTop: 3 }}>{btn.sub}</div>
        </div>
        {btn.danger && (
          <motion.div animate={{ opacity: [1, 0.4, 1] }} transition={{ duration: 0.5, repeat: Infinity }}
            style={{ textAlign: 'center', fontSize: 9, color: '#e05555', border: '1px solid #e0555544', padding: '4px 0', marginBottom: 10, letterSpacing: 2 }}>
            ⚠ KRİTİK — GERİ ALINAMAZ
          </motion.div>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onCancel} style={{
            flex: 1, padding: '7px 0', fontSize: 10, fontWeight: 700, letterSpacing: 2,
            border: '1px solid #44474f', color: '#5a5e68', background: 'none', cursor: 'pointer', fontFamily: 'Roboto Mono',
          }}>İPTAL</button>
          <button onClick={onOk} style={{
            flex: 1, padding: '7px 0', fontSize: 10, fontWeight: 700, letterSpacing: 2,
            border: `1px solid ${btn.color}`, color: btn.color, background: `${btn.color}18`, cursor: 'pointer', fontFamily: 'Roboto Mono',
          }}>ONAYLA ✓</button>
        </div>
      </div>
    </motion.div>
  )
}

export default function FailSafe({ onCommand }: FailSafeProps) {
  const [confirmBtn, setConfirmBtn] = useState<typeof BUTTONS[0] | null>(null)
  const [lastCmd, setLastCmd] = useState<string | null>(null)
  const [lastAt, setLastAt] = useState(0)

  const execute = useCallback((btn: typeof BUTTONS[0]) => {
    onCommand(btn.cmd)
    setLastCmd(btn.cmd)
    setLastAt(Date.now())
    setConfirmBtn(null)
  }, [onCommand])

  const isRecent = (cmd: string) => lastCmd === cmd && Date.now() - lastAt < 3000

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative', fontFamily: 'Roboto Mono, monospace' }}>
      <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: 3, color: '#e05555', padding: '6px 10px', borderBottom: '1px solid #2f1a1a', textShadow: '0 0 8px #e05555' }}>
        ◈ FAIL-SAFE KONTROL PANELİ
      </div>

      <div style={{ flex: 1, padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: 5, overflow: 'auto' }}>
        {BUTTONS.map((btn) => {
          const recent = isRecent(btn.cmd)
          return (
            <motion.button key={btn.id}
              onClick={() => btn.confirm ? setConfirmBtn(btn) : execute(btn)}
              whileHover={{ scale: 1.015 }} whileTap={{ scale: 0.985 }}
              style={{
                width: '100%', padding: '9px 10px', cursor: 'pointer',
                background: recent ? `${btn.color}28` : btn.danger ? 'rgba(30,5,5,0.8)' : 'rgba(5,12,5,0.8)',
                border: `1px solid ${recent ? btn.color : btn.danger ? '#e0555533' : `${btn.color}33`}`,
                boxShadow: recent ? `0 0 12px ${btn.color}44` : 'none',
                display: 'flex', alignItems: 'center', gap: 10,
                transition: 'all 0.2s',
              }}
            >
              <span style={{ fontSize: 22, color: btn.color, textShadow: `0 0 10px ${btn.color}`, width: 28, textAlign: 'center' }}>{btn.icon}</span>
              <div style={{ flex: 1, textAlign: 'left' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: btn.color, letterSpacing: 2 }}>{btn.label}</div>
                <div style={{ fontSize: 8, color: '#5a5e68' }}>{btn.sub}</div>
              </div>
              {recent && <span style={{ fontSize: 9, color: btn.color, fontWeight: 700 }}>✓ ÇALIŞTI</span>}
              {btn.confirm && !recent && <span style={{ fontSize: 8, color: '#44474f' }}>ONAY</span>}
            </motion.button>
          )
        })}
      </div>

      {/* Last command log */}
      <div style={{ borderTop: '1px solid #1a2f1a', padding: '5px 10px', background: '#040804' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9 }}>
          <span style={{ color: '#374137' }}>SON KOMUT</span>
          <span style={{ color: '#d4d4d8', fontFamily: 'Roboto Mono' }}>{lastCmd ?? '—'}</span>
        </div>
        {lastAt > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 8, marginTop: 2 }}>
            <span style={{ color: '#374137' }}>ZAMAN</span>
            <span style={{ color: '#6ec6d8', fontFamily: 'Roboto Mono' }}>{new Date(lastAt).toISOString().slice(11, 23)}</span>
          </div>
        )}
      </div>

      <AnimatePresence>
        {confirmBtn && (
          <ConfirmDialog btn={confirmBtn} onOk={() => execute(confirmBtn)} onCancel={() => setConfirmBtn(null)} />
        )}
      </AnimatePresence>
    </div>
  )
}
