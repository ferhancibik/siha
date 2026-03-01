import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useTelemetryStore } from '../../store/telemetryStore'

// ─── LED Watchdog Indicator ───────────────────────────────────────────────────
function LEDIndicator({ label, healthy, ageMs }: { label: string; healthy: boolean; ageMs: number }) {
  const color = healthy ? '#d4d4d8' : '#e05555'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
      <motion.div
        style={{
          width: 8, height: 8, borderRadius: '50%',
          background: color,
          boxShadow: `0 0 ${healthy ? 6 : 10}px ${color}, 0 0 ${healthy ? 2 : 4}px ${color}`,
        }}
        animate={!healthy ? { opacity: [1, 0.1, 1], scale: [1, 1.3, 1] } : { opacity: 1, scale: 1 }}
        transition={{ duration: 0.4, repeat: Infinity }}
      />
      <div>
        <div style={{ fontSize: 9, fontWeight: 700, color, letterSpacing: 1, lineHeight: 1 }}>{label}</div>
        <div style={{ fontSize: 8, color: healthy ? '#44474f' : '#7a1a1a', lineHeight: 1, marginTop: 1 }}>
          {healthy ? `${ageMs}ms` : 'TIMEOUT'}
        </div>
      </div>
    </div>
  )
}

// ─── Watchdog Panel ───────────────────────────────────────────────────────────
function WatchdogPanel() {
  const serviceHealth = useTelemetryStore((s) => s.serviceHealth)
  const connectionStatus = useTelemetryStore((s) => s.connectionStatus)

  // Always show these 3 services
  const services = [
    {
      key: 'go-backend',
      label: 'GO',
      health: serviceHealth.find((s) => s.name === 'go-backend'),
    },
    {
      key: 'python-sim',
      label: 'AI',
      health: serviceHealth.find((s) => s.name === 'python-sim'),
    },
    {
      key: 'controller',
      label: 'CTRL',
      health: serviceHealth.find((s) => s.name === 'controller'),
    },
  ]

  const wsHealthy = connectionStatus === 'connected'

  return (
    <div style={{
      padding: '6px 10px',
      borderBottom: '1px solid #23252a',
      background: '#18191d',
    }}>
      <div style={{ fontSize: 8, color: '#44474f', letterSpacing: 2, marginBottom: 5 }}>WATCHDOG SERVİSLERİ</div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        {/* WebSocket connection as first LED */}
        <LEDIndicator
          label="WS"
          healthy={wsHealthy}
          ageMs={0}
        />
        {services.map(({ key, label, health }) => (
          <LEDIndicator
            key={key}
            label={label}
            healthy={health ? health.healthy : false}
            ageMs={health ? health.age_ms : 999}
          />
        ))}
      </div>
    </div>
  )
}

// ─── Server Clock (ms precision) ─────────────────────────────────────────────
function ServerClock() {
  const telemetry = useTelemetryStore((s) => s.telemetry)
  const serverTimeMs = telemetry?.server_time_ms ?? 0
  const localOffsetRef = useRef(0)
  const [displayMs, setDisplayMs] = useState(0)

  useEffect(() => {
    if (serverTimeMs > 0) {
      localOffsetRef.current = serverTimeMs - Date.now()
    }
  }, [serverTimeMs])

  useEffect(() => {
    const iv = setInterval(() => {
      setDisplayMs(Date.now() + localOffsetRef.current)
    }, 16) // ~60fps
    return () => clearInterval(iv)
  }, [])

  const d = new Date(displayMs || Date.now())
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const ss = String(d.getSeconds()).padStart(2, '0')
  const ms = String(d.getMilliseconds()).padStart(3, '0')

  return (
    <div style={{ padding: '6px 10px', borderBottom: '1px solid #23252a', background: '#18191d' }}>
      <div style={{ fontSize: 8, color: '#44474f', letterSpacing: 2, marginBottom: 3 }}>SUNUCU SAATİ (UTC+3)</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
        <span style={{
          fontSize: 18, fontWeight: 700, color: '#6ec6d8', fontFamily: 'Roboto Mono',
          textShadow: '0 0 10px #6ec6d8',
          letterSpacing: 2,
        }}>
          {hh}:{mm}:{ss}
        </span>
        <span style={{
          fontSize: 12, fontWeight: 700, color: '#6ec6d8', fontFamily: 'Roboto Mono',
          opacity: 0.7,
        }}>
          .{ms}
        </span>
      </div>
    </div>
  )
}

// ─── Telemetry Value ──────────────────────────────────────────────────────────
function TVal({
  label, value, unit, color = '#d4d4d8', warn = false, crit = false,
}: {
  label: string; value: string | number; unit?: string
  color?: string; warn?: boolean; crit?: boolean
}) {
  const c = crit ? '#e05555' : warn ? '#d4943a' : color
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ fontSize: 8, color: '#4b5563', letterSpacing: 2, textTransform: 'uppercase' }}>{label}</span>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 3 }}>
        <motion.span
          key={String(value)}
          initial={{ opacity: 0.5 }}
          animate={{ opacity: 1 }}
          style={{ fontSize: 16, fontWeight: 700, color: c, fontFamily: 'Roboto Mono', textShadow: `0 0 6px ${c}` }}
        >
          {value}
        </motion.span>
        {unit && <span style={{ fontSize: 9, color: '#4b5563' }}>{unit}</span>}
      </div>
    </div>
  )
}

// ─── Battery Bar ──────────────────────────────────────────────────────────────
function BatteryBar({ pct }: { pct: number }) {
  const color = pct < 20 ? '#e05555' : pct < 40 ? '#d4943a' : '#d4d4d8'
  const segs = 10
  const filled = Math.round((pct / 100) * segs)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 8, color: '#4b5563', letterSpacing: 2 }}>BATARYA</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <div style={{ display: 'flex', gap: 2 }}>
          {Array.from({ length: segs }, (_, i) => (
            <motion.div
              key={i}
              style={{
                width: 10, height: 14,
                background: i < filled ? color : '#111',
                boxShadow: i < filled ? `0 0 4px ${color}` : 'none',
              }}
              animate={i < filled && pct < 20 ? { opacity: [1, 0.3, 1] } : { opacity: 1 }}
              transition={{ duration: 0.7, repeat: Infinity }}
            />
          ))}
        </div>
        <span style={{ fontSize: 12, fontWeight: 700, color, fontFamily: 'Roboto Mono', textShadow: `0 0 6px ${color}` }}>
          {pct.toFixed(1)}%
        </span>
      </div>
    </div>
  )
}

// ─── Attitude Ball ────────────────────────────────────────────────────────────
function AttitudeBall({ roll, pitch }: { roll: number; pitch: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 8, color: '#4b5563', letterSpacing: 2 }}>TUTUM</span>
      <div style={{ position: 'relative', width: 56, height: 56, borderRadius: '50%', border: '1px solid #d4d4d8', overflow: 'hidden', boxShadow: '0 0 8px #d4d4d844' }}>
        <div style={{
          position: 'absolute', inset: 0,
          background: 'linear-gradient(to bottom, #001a33 50%, #0a1a0a 50%)',
          transform: `rotate(${roll}deg) translateY(${pitch * 0.4}px)`,
          transition: 'transform 0.1s ease',
        }} />
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
          <div style={{ width: 28, height: 1, background: '#d4d4d8', opacity: 0.9 }} />
        </div>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
          <div style={{ width: 1, height: 28, background: '#d4d4d8', opacity: 0.9 }} />
        </div>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
          <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#d4d4d8' }} />
        </div>
      </div>
      <div style={{ fontSize: 9, color: '#4b5563', fontFamily: 'Roboto Mono' }}>
        <span style={{ color: '#d4d4d8' }}>{roll.toFixed(1)}°</span>R{' '}
        <span style={{ color: '#6ec6d8' }}>{pitch.toFixed(1)}°</span>P
      </div>
    </div>
  )
}

// ─── Compass ──────────────────────────────────────────────────────────────────
function Compass({ heading }: { heading: number }) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 8, color: '#4b5563', letterSpacing: 2 }}>PUSULA</span>
      <div style={{ position: 'relative', width: 56, height: 56 }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '1px solid #23252a' }} />
        {dirs.map((d, i) => {
          const a = (i * 45 * Math.PI) / 180
          const r = 20
          const x = 28 + Math.sin(a) * r
          const y = 28 - Math.cos(a) * r
          const isCard = ['N', 'E', 'S', 'W'].includes(d)
          return (
            <span key={d} style={{
              position: 'absolute', left: x - 5, top: y - 6,
              fontSize: isCard ? 9 : 6, fontWeight: isCard ? 700 : 400,
              color: isCard ? '#d4d4d8' : '#1a4a1a',
              fontFamily: 'Roboto Mono',
            }}>{d}</span>
          )
        })}
        <div style={{
          position: 'absolute', left: '50%', top: '50%',
          width: 2, height: 18,
          background: 'linear-gradient(to top, #e05555, #d4d4d8)',
          transformOrigin: 'bottom center',
          transform: `translate(-50%, -100%) rotate(${heading}deg)`,
          boxShadow: '0 0 4px #d4d4d8',
        }} />
        <div style={{
          position: 'absolute', left: '50%', top: '50%',
          transform: 'translate(-50%, -50%)',
          width: 5, height: 5, borderRadius: '50%', background: '#d4d4d8',
        }} />
      </div>
      <span style={{ fontSize: 10, color: '#d4d4d8', fontFamily: 'Roboto Mono' }}>{heading.toFixed(0)}°</span>
    </div>
  )
}

// ─── Main Telemetry ───────────────────────────────────────────────────────────
export default function Telemetry() {
  const telemetry = useTelemetryStore((s) => s.telemetry)
  const connectionStatus = useTelemetryStore((s) => s.connectionStatus)
  const updateHz = useTelemetryStore((s) => s.updateHz)
  const alertMessages = useTelemetryStore((s) => s.alertMessages)

  const friendly = telemetry?.uavs?.find((u) => u.team === 'friendly')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', fontFamily: 'Roboto Mono, monospace' }}>

      {/* Watchdog LEDs */}
      <WatchdogPanel />

      {/* Server clock */}
      <ServerClock />

      {/* Connection status */}
      <div style={{ padding: '5px 10px', borderBottom: '1px solid #23252a', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <motion.div
            style={{
              width: 7, height: 7, borderRadius: '50%',
              background: connectionStatus === 'connected' ? '#d4d4d8' : '#e05555',
              boxShadow: `0 0 6px ${connectionStatus === 'connected' ? '#d4d4d8' : '#e05555'}`,
            }}
            animate={{ opacity: [1, 0.4, 1] }}
            transition={{ duration: 1.5, repeat: Infinity }}
          />
          <span style={{ fontSize: 9, fontWeight: 700, color: connectionStatus === 'connected' ? '#d4d4d8' : '#e05555', letterSpacing: 1 }}>
            {connectionStatus === 'connected' ? 'BAĞLI' : connectionStatus === 'connecting' ? 'BAĞLANIYOR...' : 'BAĞLANTI YOK'}
          </span>
        </div>
        <span style={{ fontSize: 9, color: '#44474f' }}>
          <span style={{ color: '#d4d4d8' }}>{updateHz}</span> Hz
        </span>
      </div>

      {/* Flight data */}
      {friendly ? (
        <div style={{ flex: 1, overflow: 'auto', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 10 }}>

          {/* Primary values */}
          <div style={{ border: '1px solid #23252a', padding: 8, background: '#18191d' }}>
            <div style={{ fontSize: 8, color: '#d4d4d8', letterSpacing: 3, marginBottom: 8, textShadow: '0 0 6px #d4d4d8' }}>◈ UÇUŞ VERİSİ</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <TVal label="İrtifa" value={friendly.altitude_m.toFixed(1)} unit="m" color="#6ec6d8"
                warn={friendly.altitude_m < 80} crit={friendly.altitude_m < 50} />
              <TVal label="Hız" value={friendly.speed_kmh.toFixed(1)} unit="km/h" />
              <TVal label="Yön" value={`${friendly.heading_deg.toFixed(0)}°`} />
              <TVal label="Mod"
                value={friendly.mode === 'autonomous' ? 'OTONOM' : 'MANUEL'}
                color={friendly.mode === 'autonomous' ? '#d4d4d8' : '#d4943a'}
                warn={friendly.mode === 'manual'} />
            </div>
          </div>

          {/* Battery */}
          <div style={{ border: '1px solid #23252a', padding: 8, background: '#18191d' }}>
            <BatteryBar pct={friendly.battery_pct} />
          </div>

          {/* Attitude + Compass */}
          <div style={{ border: '1px solid #23252a', padding: 8, background: '#18191d' }}>
            <div style={{ fontSize: 8, color: '#d4d4d8', letterSpacing: 3, marginBottom: 8 }}>◈ TUTUM & PUSULA</div>
            <div style={{ display: 'flex', gap: 12 }}>
              <AttitudeBall roll={friendly.roll_deg} pitch={friendly.pitch_deg} />
              <Compass heading={friendly.heading_deg} />
            </div>
          </div>

          {/* Position */}
          <div style={{ border: '1px solid #23252a', padding: 8, background: '#18191d' }}>
            <div style={{ fontSize: 8, color: '#d4d4d8', letterSpacing: 3, marginBottom: 6 }}>◈ KONUM (WGS-84)</div>
            {[
              { label: 'LAT', value: `${friendly.latitude.toFixed(6)}°`, color: '#d4d4d8' },
              { label: 'LON', value: `${friendly.longitude.toFixed(6)}°`, color: '#d4d4d8' },
              { label: 'ALT', value: `${friendly.altitude_m.toFixed(1)} m`, color: '#6ec6d8' },
            ].map(({ label, value, color }) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                <span style={{ fontSize: 9, color: '#4b5563' }}>{label}</span>
                <span style={{ fontSize: 10, color, fontFamily: 'Roboto Mono' }}>{value}</span>
              </div>
            ))}
          </div>

          {/* Zone breach warning */}
          {friendly.in_restricted_zone && (
            <motion.div
              animate={{ opacity: [1, 0.4, 1] }}
              transition={{ duration: 0.4, repeat: Infinity }}
              style={{
                border: '1px solid #e05555', padding: '6px 8px', background: '#1a0505',
                textAlign: 'center', fontSize: 10, fontWeight: 700, color: '#e05555', letterSpacing: 2,
              }}
            >
              ⚠ SAHA İHLALİ
            </motion.div>
          )}

        </div>
      ) : (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <motion.span
            animate={{ opacity: [0.3, 1, 0.3] }}
            transition={{ duration: 1.5, repeat: Infinity }}
            style={{ fontSize: 10, color: '#44474f', letterSpacing: 3 }}
          >
            VERİ BEKLENİYOR...
          </motion.span>
        </div>
      )}

      {/* System log */}
      <div style={{ borderTop: '1px solid #23252a', padding: '6px 8px', maxHeight: 110, overflow: 'auto', background: '#131417' }}>
        <div style={{ fontSize: 8, color: '#44474f', letterSpacing: 2, marginBottom: 4 }}>SİSTEM LOGU</div>
        <AnimatePresence>
          {alertMessages.slice(0, 6).map((alert) => {
            const text = typeof alert === 'string' ? alert : alert.msg
            const level = typeof alert === 'string' ? 'info' : alert.level
            const id = typeof alert === 'string' ? text : alert.id
            const color = level === 'critical' ? '#e05555' : level === 'warn' ? '#d4943a' : '#d4d4d8'
            return (
              <motion.div
                key={id}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0 }}
                style={{ fontSize: 9, color, borderLeft: `2px solid ${color}44`, paddingLeft: 6, marginBottom: 2 }}
              >
                {text}
              </motion.div>
            )
          })}
        </AnimatePresence>
        {alertMessages.length === 0 && (
          <div style={{ fontSize: 9, color: '#23252a', textAlign: 'center' }}>Sistem hazır</div>
        )}
      </div>
    </div>
  )
}
