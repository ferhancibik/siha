import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useTelemetryStore } from '../../store/telemetryStore'

interface ZoneManagerProps {
  onAddZone: (payload: object) => void
  onRemoveZone: (zoneId: string) => void
}

const INPUT_STYLE: React.CSSProperties = {
  background: '#18191d',
  border: '1px solid #23252a',
  color: '#d4d4d8',
  fontFamily: 'Roboto Mono, monospace',
  fontSize: 11,
  padding: '4px 8px',
  width: '100%',
  outline: 'none',
}

const LABEL_STYLE: React.CSSProperties = {
  fontSize: 9,
  color: '#5a5e68',
  letterSpacing: 1,
  textTransform: 'uppercase' as const,
  marginBottom: 2,
  display: 'block',
}

export default function ZoneManager({ onAddZone, onRemoveZone }: ZoneManagerProps) {
  const telemetry = useTelemetryStore((s) => s.telemetry)
  const zones = telemetry?.zones || []

  const [form, setForm] = useState({
    type: 'air_defense',
    latitude: '39.9500',
    longitude: '32.8800',
    radius_m: '400',
    altitude_m: '300',
    label: '',
  })
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState(false)

  const handleAdd = () => {
    const lat = parseFloat(form.latitude)
    const lon = parseFloat(form.longitude)
    const r = parseFloat(form.radius_m)
    const alt = parseFloat(form.altitude_m)

    if (isNaN(lat) || isNaN(lon) || isNaN(r) || isNaN(alt)) {
      setError('Tüm alanlar geçerli sayı olmalı')
      return
    }
    if (lat < -90 || lat > 90) { setError('Enlem -90 ile 90 arasında olmalı'); return }
    if (lon < -180 || lon > 180) { setError('Boylam -180 ile 180 arasında olmalı'); return }
    if (r < 50 || r > 5000) { setError('Yarıçap 50-5000m arasında olmalı'); return }

    setError('')
    onAddZone({
      type: 'add_zone',
      zone_type: form.type,
      latitude: lat,
      longitude: lon,
      radius_m: r,
      altitude_m: alt,
      label: form.label || undefined,
    })
    setForm((f) => ({ ...f, label: '' }))
  }

  const zoneColor = (type: string) => type === 'air_defense' ? '#e05555' : '#fb923c'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Header */}
      <button
        onClick={() => setExpanded(!expanded)}
        style={{
          fontSize: 10, fontWeight: 700, letterSpacing: 3, color: '#e05555',
          padding: '6px 10px',
          textShadow: '0 0 8px #e05555', background: 'none', border: 'none',
          borderBottom: '1px solid #23252a',
          cursor: 'pointer', textAlign: 'left', width: '100%',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        } as React.CSSProperties}
      >
        <span>◈ YASAKLI BÖLGE YÖNETİMİ</span>
        <span style={{ color: '#e05555', fontSize: 12 }}>{expanded ? '▲' : '▼'}</span>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            style={{ overflow: 'hidden' }}
          >
            {/* Add zone form */}
            <div style={{ padding: '8px 10px', borderBottom: '1px solid #1a1a1a' }}>
              <div style={{ fontSize: 10, color: '#e05555', marginBottom: 8, letterSpacing: 2 }}>+ YENİ BÖLGE EKLE</div>

              {/* Type selector */}
              <div style={{ marginBottom: 6 }}>
                <label style={LABEL_STYLE}>Bölge Tipi</label>
                <div style={{ display: 'flex', gap: 4 }}>
                  {[
                    { value: 'air_defense', label: 'HAVA SAVUNMA' },
                    { value: 'jamming', label: 'SINYAL KARIŞTIRMA' },
                  ].map(({ value, label }) => (
                    <button
                      key={value}
                      onClick={() => setForm((f) => ({ ...f, type: value }))}
                      style={{
                        flex: 1, padding: '3px 0', fontSize: 9, fontFamily: 'Roboto Mono',
                        cursor: 'pointer', letterSpacing: 1,
                        background: form.type === value ? `${zoneColor(value)}22` : '#18191d',
                        border: `1px solid ${form.type === value ? zoneColor(value) : '#23252a'}`,
                        color: form.type === value ? zoneColor(value) : '#5a5e68',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Coordinate inputs */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
                {[
                  { key: 'latitude', label: 'Enlem (LAT)', placeholder: '39.9500' },
                  { key: 'longitude', label: 'Boylam (LON)', placeholder: '32.8800' },
                  { key: 'radius_m', label: 'Yarıçap (m)', placeholder: '400' },
                  { key: 'altitude_m', label: 'İrtifa (m)', placeholder: '300' },
                ].map(({ key, label, placeholder }) => (
                  <div key={key}>
                    <label style={LABEL_STYLE}>{label}</label>
                    <input
                      type="number"
                      step="any"
                      placeholder={placeholder}
                      value={form[key as keyof typeof form]}
                      onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                      style={INPUT_STYLE}
                    />
                  </div>
                ))}
              </div>

              {/* Label */}
              <div style={{ marginBottom: 6 }}>
                <label style={LABEL_STYLE}>Etiket (opsiyonel)</label>
                <input
                  type="text"
                  placeholder="Bölge adı..."
                  value={form.label}
                  onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
                  style={INPUT_STYLE}
                />
              </div>

              {error && (
                <div style={{ fontSize: 10, color: '#e05555', marginBottom: 6 }}>⚠ {error}</div>
              )}

              <button
                onClick={handleAdd}
                style={{
                  width: '100%', padding: '6px 0', fontSize: 10, fontWeight: 700,
                  letterSpacing: 2, fontFamily: 'Roboto Mono', cursor: 'pointer',
                  background: `${zoneColor(form.type)}18`,
                  border: `1px solid ${zoneColor(form.type)}`,
                  color: zoneColor(form.type),
                }}
              >
                + BÖLGE EKLE
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Zone list */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '6px 8px' }}>
        <div style={{ fontSize: 9, color: '#5a5e68', letterSpacing: 2, marginBottom: 6 }}>
          AKTİF BÖLGELER ({zones.length})
        </div>
        {zones.map((zone) => {
          const color = zoneColor(zone.type)
          return (
            <motion.div
              key={zone.id}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              style={{
                border: `1px solid ${color}33`,
                background: `${color}08`,
                padding: '6px 8px',
                marginBottom: 4,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, color, fontFamily: 'Roboto Mono' }}>
                  {zone.label || zone.id}
                </div>
                <div style={{ fontSize: 9, color: '#5a5e68', marginTop: 2 }}>
                  {zone.latitude.toFixed(4)}, {zone.longitude.toFixed(4)} · r={zone.radius_m}m · h={zone.altitude_m}m
                </div>
                <div style={{ fontSize: 9, color, marginTop: 1 }}>
                  {zone.type === 'air_defense' ? '⚠ HAVA SAVUNMA' : '⚡ SINYAL KARIŞTIRMA'}
                </div>
              </div>
              <button
                onClick={() => onRemoveZone(zone.id)}
                style={{
                  background: '#1a0505', border: '1px solid #e0555544',
                  color: '#e05555', fontSize: 10, padding: '3px 8px',
                  cursor: 'pointer', fontFamily: 'Roboto Mono',
                }}
              >
                SİL
              </button>
            </motion.div>
          )
        })}
        {zones.length === 0 && (
          <div style={{ textAlign: 'center', color: '#374137', fontSize: 10, padding: 12 }}>
            Aktif bölge yok
          </div>
        )}
      </div>
    </div>
  )
}
