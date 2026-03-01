import { useEffect, useState, lazy, Suspense } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useWebSocket } from './hooks/useWebSocket'
import { useTelemetryStore } from './store/telemetryStore'

const Radar2D          = lazy(() => import('./components/Radar2D/Radar2D'))
const CameraView       = lazy(() => import('./components/Camera/CameraView'))
const Telemetry        = lazy(() => import('./components/Telemetry/Telemetry'))
const FailSafe         = lazy(() => import('./components/FailSafe/FailSafe'))
const VulnerabilityPanel = lazy(() => import('./components/VulnerabilityPanel/VulnerabilityPanel'))
const ZoneManager      = lazy(() => import('./components/ZoneManager/ZoneManager'))

// ─── Boot ─────────────────────────────────────────────────────────────────────
function BootSequence({ onComplete }: { onComplete: () => void }) {
  const [lines, setLines] = useState<string[]>([])
  const bootLines = [
    '> AYDAKAR Command Center v2.1',
    '> TEKNOFEST 2026 — Savasan IHA',
    '> Renk kilitleme modulu yukleniyor...',
    '> 2D Radar motoru baslatiliyor...',
    '> Kamera sistemi hazir...',
    '> WebSocket hub aktif...',
    '> Watchdog servisleri OK...',
    '> Fail-Safe kontrolleri test edildi... [OK]',
    '> TUM SISTEMLER HAZIR',
  ]
  useEffect(() => {
    let i = 0
    const iv = setInterval(() => {
      if (i < bootLines.length) setLines(p => [...p, bootLines[i++]])
      else { clearInterval(iv); setTimeout(onComplete, 400) }
    }, 140)
    return () => clearInterval(iv)
  }, [])

  return (
    <div style={{
      position:'fixed', inset:0, background:'#111214', zIndex:9999,
      display:'flex', alignItems:'center', justifyContent:'center',
      fontFamily:'Roboto Mono, monospace',
    }}>
      <div style={{ width:520, padding:'0 24px' }}>
        <div style={{ textAlign:'center', marginBottom:24 }}>
          <motion.div initial={{ opacity:0, scale:0.9 }} animate={{ opacity:1, scale:1 }}
            style={{ fontSize:38, fontWeight:700, color:'#e8eaed', letterSpacing:10, marginBottom:6,
              textShadow:'0 0 30px rgba(255,255,255,0.1)' }}>
            AYDAKAR
          </motion.div>
          <div style={{ fontSize:10, color:'#5a5e68', letterSpacing:5 }}>TACTICAL COMMAND CENTER</div>
        </div>
        <div style={{ background:'linear-gradient(160deg,#1c1c20,#18181b)', border:'1px solid #23252a',
          borderRadius:12, padding:20, minHeight:160,
          boxShadow:'0 4px 32px rgba(0,0,0,0.6), 0 1px 0 rgba(255,255,255,0.04) inset' }}>
          {lines.map((line, i) => (
            <div key={i} style={{ fontSize:11, padding:'2px 0',
              color: line.includes('HAZIR')||line.includes('[OK]') ? '#d4d4d8' : '#5a5e68',
              fontWeight: line.includes('HAZIR')||line.includes('[OK]') ? 700 : 400 }}>
              {line}
            </div>
          ))}
          <motion.span animate={{ opacity:[1,0,1] }} transition={{ duration:0.5, repeat:Infinity }}
            style={{ color:'#d4d4d8', fontSize:11 }}>█</motion.span>
        </div>
        <div style={{ marginTop:14, display:'flex', justifyContent:'center', gap:6 }}>
          {[0,1,2,3,4].map(i => (
            <motion.div key={i} style={{ width:5, height:5, borderRadius:'50%', background:'#44474f' }}
              animate={{ background:['#44474f','#d4d4d8','#44474f'] }}
              transition={{ duration:1, delay:i*0.15, repeat:Infinity }} />
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── Zone Breach Alert ────────────────────────────────────────────────────────
function ZoneBreachAlert() {
  const active = useTelemetryStore(s => s.zoneBreachActive)
  if (!active) return null
  return (
    <motion.div animate={{ opacity:[1,0.3,1] }} transition={{ duration:0.35, repeat:Infinity }}
      style={{ position:'fixed', inset:0, zIndex:8000, pointerEvents:'none',
        border:'2px solid #e05555', boxShadow:'inset 0 0 40px rgba(239,68,68,0.12)' }}>
      <div style={{ position:'absolute', top:'50%', left:'50%', transform:'translate(-50%,-50%)',
        background:'rgba(239,68,68,0.08)', border:'1px solid #e0555566', borderRadius:10,
        padding:'12px 32px', textAlign:'center', fontFamily:'Roboto Mono', backdropFilter:'blur(6px)' }}>
        <div style={{ fontSize:16, fontWeight:700, color:'#e08080', letterSpacing:5 }}>⚠ SAHA İHLALİ</div>
        <div style={{ fontSize:9, color:'#e0808066', letterSpacing:3, marginTop:3 }}>DOST İHA YASAKLI BÖLGEDE</div>
      </div>
    </motion.div>
  )
}

// ─── Alert Toasts ─────────────────────────────────────────────────────────────
function AlertToasts() {
  const alerts = useTelemetryStore(s => s.alertMessages).slice(0, 3)
  return (
    <div style={{ position:'fixed', bottom:12, right:12, zIndex:7000,
      display:'flex', flexDirection:'column-reverse', gap:5, pointerEvents:'none' }}>
      <AnimatePresence>
        {alerts.map(a => {
          const color = a.level==='critical'?'#e08080':a.level==='warn'?'#b0b0b8':'#e8e8ec'
          const bg    = a.level==='critical'?'#e0555518':a.level==='warn'?'#d4943a18':'#d4d4d818'
          return (
            <motion.div key={a.id} initial={{ opacity:0, x:30 }} animate={{ opacity:1, x:0 }} exit={{ opacity:0, x:30 }}
              style={{ background:bg, border:`1px solid ${color}33`, borderLeft:`3px solid ${color}`,
                padding:'6px 12px', fontSize:10, color, fontFamily:'Roboto Mono',
                maxWidth:340, borderRadius:8, boxShadow:'0 2px 12px rgba(0,0,0,0.4)' }}>
              {a.msg}
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}

// ─── Top Bar ──────────────────────────────────────────────────────────────────
function TopBar() {
  const conn         = useTelemetryStore(s => s.connectionStatus)
  const hz           = useTelemetryStore(s => s.updateHz)
  const telemetry    = useTelemetryStore(s => s.telemetry)
  const serviceHealth= useTelemetryStore(s => s.serviceHealth)
  const alerts       = useTelemetryStore(s => s.alertMessages)
  const [time, setTime] = useState(new Date())

  useEffect(() => { const t = setInterval(() => setTime(new Date()), 50); return () => clearInterval(t) }, [])

  const connColor = conn==='connected'?'#d4d4d8':conn==='connecting'?'#d4943a':'#e05555'
  const friendly  = telemetry?.uavs?.find(u => u.team==='friendly')
  const critical  = alerts.find(a => a.level==='critical')

  return (
    <div style={{ height:40, background:'linear-gradient(180deg,#1c1e22 0%,#18191d 100%)',
      borderBottom:'1px solid #23252a', display:'flex', alignItems:'center',
      padding:'0 16px', gap:14, flexShrink:0, fontFamily:'Roboto Mono',
      boxShadow:'0 1px 0 rgba(255,255,255,0.03)', position:'sticky', top:0, zIndex:100 }}>

      <div style={{ display:'flex', alignItems:'center', gap:8 }}>
        <div style={{ width:7, height:7, borderRadius:'50%', background:'#d4d4d8', boxShadow:'0 0 8px #d4d4d888' }}/>
        <span style={{ color:'#e8eaed', fontWeight:700, fontSize:13, letterSpacing:4 }}>AYDAKAR</span>
        <span style={{ color:'#23252a' }}>|</span>
        <span style={{ color:'#5a5e68', fontSize:9, letterSpacing:2 }}>TACTICAL COMMAND v2.1</span>
      </div>

      <div style={{ display:'flex', gap:8, alignItems:'center' }}>
        {[{label:'GO',key:'go-backend'},{label:'AI',key:'python-sim'},{label:'CV',key:'python-cv'}].map(({label,key}) => {
          const svc = serviceHealth.find(s => s.name===key)
          const ok  = svc?.healthy ?? false
          return (
            <div key={key} style={{ display:'flex', alignItems:'center', gap:5,
              background:'#23252a', borderRadius:5, padding:'2px 7px' }}>
              <div className={`led ${ok?'led-green':'led-red'}`}/>
              <span style={{ fontSize:9, color:ok?'#e8e8ec':'#e08080', letterSpacing:1 }}>{label}</span>
            </div>
          )
        })}
      </div>

      {critical && (
        <motion.div animate={{ opacity:[1,0.4,1] }} transition={{ duration:0.5, repeat:Infinity }}
          style={{ fontSize:9, color:'#e08080', fontWeight:700, borderLeft:'2px solid #e05555', paddingLeft:6 }}>
          ⚠ {critical.msg.slice(0,55)}
        </motion.div>
      )}

      <div style={{ flex:1 }}/>

      <div style={{ fontSize:11, color:'#7a7e88', letterSpacing:1, fontVariantNumeric:'tabular-nums' }}>
        {time.toISOString().slice(11,23)}
      </div>
      <div style={{ fontSize:9, color:'#5a5e68', background:'#23252a', borderRadius:4, padding:'2px 7px' }}>
        <span style={{ color:'#e8e8ec' }}>{hz}</span> Hz
      </div>
      {friendly && (
        <div style={{ fontSize:9, fontWeight:700, padding:'3px 10px', borderRadius:5,
          border:`1px solid ${friendly.mode==='autonomous'?'#d4d4d833':'#d4943a33'}`,
          background:friendly.mode==='autonomous'?'#d4d4d812':'#d4943a12',
          color:friendly.mode==='autonomous'?'#e8e8ec':'#b0b0b8' }}>
          {friendly.mode==='autonomous'?'◆ AUTO':'◇ MANUAL'}
        </div>
      )}
      <div style={{ display:'flex', alignItems:'center', gap:5, background:'#23252a', borderRadius:5, padding:'3px 9px' }}>
        <motion.div style={{ width:6, height:6, borderRadius:'50%', background:connColor, boxShadow:`0 0 6px ${connColor}88` }}
          animate={conn==='connected'?{opacity:[1,0.4,1]}:{opacity:1}} transition={{ duration:1.5, repeat:Infinity }}/>
        <span style={{ fontSize:9, fontWeight:600, color:connColor }}>
          {conn==='connected'?'CONNECTED':conn==='connecting'?'CONNECTING':'OFFLINE'}
        </span>
      </div>
      <div style={{ fontSize:8, color:'#44474f', border:'1px solid #23252a', padding:'2px 8px', borderRadius:4 }}>
        TEKNOFEST 2026
      </div>
    </div>
  )
}

function Panel({ title, children, style }: { title?: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div className="panel" style={{ display:'flex', flexDirection:'column', overflow:'hidden', ...style }}>
      {title && <div className="panel-header">{title}</div>}
      <div style={{ flex:1, overflow:'hidden', display:'flex', flexDirection:'column' }}>{children}</div>
    </div>
  )
}

function Fallback({ label }: { label: string }) {
  return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center',
      height:'100%', color:'#44474f', fontSize:10, fontFamily:'Roboto Mono', letterSpacing:2 }}>
      {label}...
    </div>
  )
}

// ─── Main App ─────────────────────────────────────────────────────────────────
export default function App() {
  const [booted, setBooted] = useState(false)
  const { sendCommand, sendZoneCommand } = useWebSocket()

  return (
    <div style={{ width:'100vw', height:'100vh', background:'#111214', overflow:'hidden',
      display:'flex', flexDirection:'column', fontFamily:'Roboto Mono, monospace' }}>
      <div className="scanline"/>

      <AnimatePresence>
        {!booted && (
          <motion.div key="boot" exit={{ opacity:0 }} transition={{ duration:0.3 }}
            style={{ position:'fixed', inset:0, zIndex:9999 }}>
            <BootSequence onComplete={() => setBooted(true)}/>
          </motion.div>
        )}
      </AnimatePresence>

      <ZoneBreachAlert/>
      <AlertToasts/>

      {booted && (
        <motion.div key="main" initial={{ opacity:0 }} animate={{ opacity:1 }} transition={{ duration:0.4 }}
          style={{ display:'flex', flexDirection:'column', height:'100%', position:'relative', zIndex:2 }}>

          <TopBar/>

          {/* ── Scrollable content ── */}
          <div style={{ flex:1, overflowY:'auto', overflowX:'hidden', padding:8, display:'flex', flexDirection:'column', gap:8 }}>

            {/* ── ROW 1: Sol telemetri | Kamera (geniş) | Sağ kontroller ── */}
            <div style={{ display:'grid', gridTemplateColumns:'260px 1fr 280px', gap:8, minHeight:560 }}>

              {/* LEFT: Telemetry */}
              <Panel style={{ minHeight:560 }}>
                <Suspense fallback={<Fallback label="Telemetri"/>}>
                  <Telemetry/>
                </Suspense>
              </Panel>

              {/* CENTER: Kamera — tam ortayı kaplar */}
              <div style={{ borderRadius:12, overflow:'hidden', boxShadow:'0 4px 24px rgba(0,0,0,0.5)', minHeight:560 }}>
                <Suspense fallback={<Fallback label="Kamera"/>}>
                  <CameraView/>
                </Suspense>
              </div>

              {/* RIGHT: Vulnerability + ZoneManager + FailSafe */}
              <div style={{ display:'flex', flexDirection:'column', gap:8, minHeight:560 }}>
                <Panel style={{ flex:'0 0 auto', minHeight:240 }}>
                  <Suspense fallback={<Fallback label="Analiz"/>}>
                    <VulnerabilityPanel/>
                  </Suspense>
                </Panel>
                <Panel style={{ flex:'0 0 auto', minHeight:190 }}>
                  <Suspense fallback={<Fallback label="Bölge"/>}>
                    <ZoneManager
                      onAddZone={p => sendZoneCommand(p)}
                      onRemoveZone={id => sendZoneCommand({ type:'remove_zone', zone_id:id })}
                    />
                  </Suspense>
                </Panel>
                <Panel style={{ flex:'0 0 auto', minHeight:240 }}>
                  <Suspense fallback={<Fallback label="Fail-Safe"/>}>
                    <FailSafe onCommand={sendCommand}/>
                  </Suspense>
                </Panel>
              </div>
            </div>

            {/* ── ROW 2: 2D Radar — tam genişlik, büyük ── */}
            <Panel title="2D TAKTİK RADAR" style={{ height:700, minHeight:700 }}>
              <Suspense fallback={<Fallback label="Radar"/>}>
                <Radar2D/>
              </Suspense>
            </Panel>

          </div>
        </motion.div>
      )}
    </div>
  )
}
