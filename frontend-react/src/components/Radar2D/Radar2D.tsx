import { useEffect, useRef, useCallback } from 'react'
import { useTelemetryStore, UAV, Zone } from '../../store/telemetryStore'

const BASE_LAT = 39.9334
const BASE_LON = 32.8597
const RANGE_M  = 4000

function latLonToCanvas(lat: number, lon: number, cx: number, cy: number, scale: number) {
  const dx = (lon - BASE_LON) * 111320 * Math.cos((BASE_LAT * Math.PI) / 180)
  const dy = -(lat - BASE_LAT) * 111320
  return { x: cx + dx * scale, y: cy + dy * scale }
}

function vulnColor(score: number): string {
  if (score >= 60) return '#50e870'   // kolay — parlak yeşil
  if (score >= 30) return '#f0a040'   // orta — turuncu
  return '#f06060'                     // zor — kırmızı
}

// ─── Uçak silüeti ─────────────────────────────────────────────────────────────
function drawAircraft(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, heading: number,
  size: number, color: string, alpha: number, isGhost: boolean
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate((heading * Math.PI) / 180)
  ctx.globalAlpha = alpha

  if (isGhost) {
    ctx.strokeStyle = '#555'
    ctx.fillStyle = 'rgba(90,90,90,0.20)'
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
  } else {
    ctx.strokeStyle = color
    ctx.fillStyle = color + '44'
    ctx.lineWidth = 2
    ctx.setLineDash([])
    // Glow efekti
    ctx.shadowColor = color
    ctx.shadowBlur = 8
  }

  // Gövde
  ctx.beginPath()
  ctx.moveTo(0, -size * 1.5)
  ctx.lineTo(size * 0.35, size * 0.7)
  ctx.lineTo(0, size * 0.4)
  ctx.lineTo(-size * 0.35, size * 0.7)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Kanatlar
  ctx.beginPath()
  ctx.moveTo(-size * 1.3, size * 0.15)
  ctx.lineTo(size * 1.3, size * 0.15)
  ctx.lineWidth = isGhost ? 1 : 2
  ctx.stroke()

  // Kuyruk
  ctx.beginPath()
  ctx.moveTo(-size * 0.55, size * 0.7)
  ctx.lineTo(size * 0.55, size * 0.7)
  ctx.lineWidth = isGhost ? 0.8 : 1.5
  ctx.stroke()

  ctx.shadowBlur = 0
  ctx.restore()
}

// ─── Yasaklı bölge ───────────────────────────────────────────────────────────
function drawZone(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, type: string) {
  const color = type === 'air_defense' ? '#f06060' : '#f0a040'

  // Dolgu
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = color + '15'
  ctx.fill()

  // Dış halka (parlak, kesik çizgi)
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.strokeStyle = color + 'bb'
  ctx.lineWidth = 2
  ctx.setLineDash([8, 5])
  ctx.stroke()
  ctx.setLineDash([])

  // İç halka
  ctx.beginPath()
  ctx.arc(x, y, r * 0.88, 0, Math.PI * 2)
  ctx.strokeStyle = color + '44'
  ctx.lineWidth = 0.8
  ctx.stroke()

  // Çarpı işareti (tehlike)
  const s = Math.min(r * 0.3, 12)
  ctx.strokeStyle = color + '66'
  ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.stroke()
}

export default function Radar2D() {
  const canvasRef     = useRef<HTMLCanvasElement>(null)
  const animRef       = useRef<number>(0)
  const sweepAngleRef = useRef(0)
  const telemetry     = useTelemetryStore((s) => s.telemetry)
  const telRef        = useRef(telemetry)
  telRef.current      = telemetry

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const W = canvas.width, H = canvas.height
    const cx = W / 2, cy = H / 2
    const R = Math.min(W, H) / 2 - 20  // padding artırıldı
    const scale = R / RANGE_M

    ctx.clearRect(0, 0, W, H)

    // ── Arka plan gradyan ─────────────────────────────────────────────────
    const bgGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.1)
    bgGrad.addColorStop(0, '#0f1014')
    bgGrad.addColorStop(0.85, '#0a0c0e')
    bgGrad.addColorStop(1, '#080a0c')
    ctx.fillStyle = bgGrad
    ctx.beginPath()
    ctx.arc(cx, cy, R + 2, 0, Math.PI * 2)
    ctx.fill()

    // ── Grid halkaları (parlak, okunaklı) ─────────────────────────────────
    for (let i = 1; i <= 4; i++) {
      const r = (R / 4) * i
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.strokeStyle = i === 4 ? '#2a2e35' : '#1e2228'
      ctx.lineWidth = i === 4 ? 1.5 : 1
      ctx.stroke()

      // Mesafe etiketi
      ctx.fillStyle = '#4a4e58'
      ctx.font = '10px Roboto Mono'
      ctx.textAlign = 'left'
      ctx.fillText(`${((RANGE_M / 4) * i / 1000).toFixed(1)}km`, cx + r + 4, cy - 4)
    }

    // ── Eksen çizgileri ───────────────────────────────────────────────────
    ctx.strokeStyle = '#1e2228'
    ctx.lineWidth = 1
    // Yatay
    ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.stroke()
    // Dikey
    ctx.beginPath(); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke()
    // 45° çapraz
    for (const a of [45, 135]) {
      const rad = (a * Math.PI) / 180
      ctx.beginPath()
      ctx.moveTo(cx - Math.cos(rad) * R, cy - Math.sin(rad) * R)
      ctx.lineTo(cx + Math.cos(rad) * R, cy + Math.sin(rad) * R)
      ctx.strokeStyle = '#161a1e'
      ctx.lineWidth = 0.6
      ctx.stroke()
    }

    // ── Radar sweep — parlak yeşil ────────────────────────────────────────
    sweepAngleRef.current = (sweepAngleRef.current + 0.015) % (Math.PI * 2)
    const sa = sweepAngleRef.current

    // Sweep trail (koni gradyan benzeri)
    for (let i = 0; i < 20; i++) {
      const ang = sa - (i / 20) * 0.7
      const opacity = 0.15 * (1 - i / 20)
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.lineTo(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R)
      ctx.strokeStyle = `rgba(60,220,120,${opacity})`
      ctx.lineWidth = 1
      ctx.stroke()
    }

    // Sweep ana çizgi (parlak)
    ctx.save()
    ctx.shadowColor = '#3cdc78'
    ctx.shadowBlur = 12
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(cx + Math.cos(sa) * R, cy + Math.sin(sa) * R)
    ctx.strokeStyle = '#3cdc78'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.shadowBlur = 0
    ctx.restore()

    // ── Clip to circle ────────────────────────────────────────────────────
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, R, 0, Math.PI * 2)
    ctx.clip()

    const data = telRef.current

    // ── Yasaklı bölgeler ──────────────────────────────────────────────────
    if (data?.zones) {
      data.zones.forEach((zone: Zone) => {
        const pos = latLonToCanvas(zone.latitude, zone.longitude, cx, cy, scale)
        const r = zone.radius_m * scale
        drawZone(ctx, pos.x, pos.y, r, zone.type)

        ctx.fillStyle = zone.type === 'air_defense' ? '#f06060bb' : '#f0a040bb'
        ctx.font = '9px Roboto Mono'
        ctx.textAlign = 'center'
        ctx.fillText(zone.label || zone.id, pos.x, pos.y - r - 6)
      })
    }

    // ── UAVlar ────────────────────────────────────────────────────────────
    if (data?.uavs) {
      data.uavs.forEach((uav: UAV) => {
        const pos = latLonToCanvas(uav.latitude, uav.longitude, cx, cy, scale)
        const isFriendly = uav.team === 'friendly'
        const color = isFriendly ? '#3cdc78' : vulnColor(uav.vulnerability_score)
        const size = isFriendly ? 11 : 9

        // Ghost plane
        if (!isFriendly && uav.predicted_lat && uav.predicted_lon) {
          const gPos = latLonToCanvas(uav.predicted_lat, uav.predicted_lon, cx, cy, scale)
          ctx.beginPath()
          ctx.moveTo(pos.x, pos.y); ctx.lineTo(gPos.x, gPos.y)
          ctx.strokeStyle = '#44444488'
          ctx.lineWidth = 0.8; ctx.setLineDash([4, 5]); ctx.stroke(); ctx.setLineDash([])
          drawAircraft(ctx, gPos.x, gPos.y, uav.heading_deg, size * 0.8, '#555', 0.4, true)
        }

        // Hız vektörü
        const speedPx = (uav.speed_kmh / 3.6) * scale * 3.5
        const headRad = (uav.heading_deg * Math.PI) / 180
        ctx.beginPath()
        ctx.moveTo(pos.x, pos.y)
        ctx.lineTo(pos.x + Math.sin(headRad) * speedPx, pos.y - Math.cos(headRad) * speedPx)
        ctx.strokeStyle = color + '55'
        ctx.lineWidth = 1.2
        ctx.stroke()

        // Ana uçak
        drawAircraft(ctx, pos.x, pos.y, uav.heading_deg, size, color, 1, false)

        // Kilit animasyonu
        if (uav.is_locked) {
          const t = Date.now() / 1000
          ctx.save()
          ctx.shadowColor = '#f06060'
          ctx.shadowBlur = 8
          ctx.beginPath()
          ctx.arc(pos.x, pos.y, size * 2.5, t * 3, t * 3 + Math.PI * 1.5)
          ctx.strokeStyle = '#f06060'
          ctx.lineWidth = 2
          ctx.stroke()
          ctx.beginPath()
          ctx.arc(pos.x, pos.y, size * 3.2, -t * 2, -t * 2 + Math.PI * 1.2)
          ctx.strokeStyle = '#f0606066'
          ctx.lineWidth = 1.5
          ctx.stroke()
          ctx.shadowBlur = 0
          ctx.restore()
        }

        // Etiket — parlak, okunaklı
        ctx.save()
        ctx.shadowColor = color
        ctx.shadowBlur = 4
        ctx.fillStyle = color
        ctx.font = `bold 10px Roboto Mono`
        ctx.textAlign = 'center'
        ctx.fillText(uav.id, pos.x, pos.y - size * 2 - 4)
        ctx.shadowBlur = 0
        ctx.restore()

        // Vulnerability badge (düşman)
        if (!isFriendly) {
          ctx.fillStyle = '#0a0c0ecc'
          const badgeW = 26, badgeH = 14
          ctx.fillRect(pos.x - badgeW/2, pos.y + size * 2, badgeW, badgeH)
          ctx.strokeStyle = color + '66'
          ctx.lineWidth = 0.5
          ctx.strokeRect(pos.x - badgeW/2, pos.y + size * 2, badgeW, badgeH)
          ctx.fillStyle = color
          ctx.font = 'bold 9px Roboto Mono'
          ctx.textAlign = 'center'
          ctx.fillText(`${uav.vulnerability_score.toFixed(0)}`, pos.x, pos.y + size * 2 + 11)
        }

        // İrtifa bilgisi
        ctx.fillStyle = '#5a5e68'
        ctx.font = '8px Roboto Mono'
        ctx.textAlign = 'left'
        ctx.fillText(`${uav.altitude_m.toFixed(0)}m`, pos.x + size * 1.5, pos.y + 4)
      })
    }

    ctx.restore()

    // ── Dış halka (çift çizgi — profesyonel) ─────────────────────────────
    // İç halka
    ctx.beginPath()
    ctx.arc(cx, cy, R, 0, Math.PI * 2)
    ctx.strokeStyle = '#2a2e35'
    ctx.lineWidth = 2
    ctx.stroke()
    // Dış halka
    ctx.beginPath()
    ctx.arc(cx, cy, R + 4, 0, Math.PI * 2)
    ctx.strokeStyle = '#1e2228'
    ctx.lineWidth = 1
    ctx.stroke()

    // ── Yön etiketleri ────────────────────────────────────────────────────
    const dirs: [string, number, number][] = [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]]
    dirs.forEach(([label, dx, dy]) => {
      const lx = cx + dx * (R + 14)
      const ly = cy + dy * (R + 14)
      // Arka plan kutusu
      ctx.fillStyle = '#0a0c0ecc'
      ctx.fillRect(lx - 8, ly - 7, 16, 14)
      ctx.fillStyle = label === 'N' ? '#e0e0e4' : '#5a5e68'
      ctx.font = `${label === 'N' ? 'bold ' : ''}11px Roboto Mono`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, lx, ly)
    })
    ctx.textBaseline = 'alphabetic'

    // ── Derece işaretleri (her 30°) ───────────────────────────────────────
    for (let deg = 0; deg < 360; deg += 30) {
      if (deg % 90 === 0) continue  // N,E,S,W zaten çizildi
      const rad = (deg * Math.PI) / 180
      const inner = R - 4
      const outer = R + 1
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner)
      ctx.lineTo(cx + Math.cos(rad) * outer, cy + Math.sin(rad) * outer)
      ctx.strokeStyle = '#2a2e35'
      ctx.lineWidth = 1.5
      ctx.stroke()

      // 30° aralık etiketleri
      const tx = cx + Math.cos(rad) * (R + 14)
      const ty = cy + Math.sin(rad) * (R + 14)
      ctx.fillStyle = '#3a3e48'
      ctx.font = '8px Roboto Mono'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(`${deg}°`, tx, ty)
    }
    ctx.textBaseline = 'alphabetic'

    // ── Merkez noktası (parlak + glow) ────────────────────────────────────
    ctx.save()
    ctx.shadowColor = '#3cdc78'
    ctx.shadowBlur = 10
    ctx.beginPath()
    ctx.arc(cx, cy, 4, 0, Math.PI * 2)
    ctx.fillStyle = '#3cdc78'
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.beginPath()
    ctx.arc(cx, cy, 7, 0, Math.PI * 2)
    ctx.strokeStyle = '#3cdc7844'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.restore()

    animRef.current = requestAnimationFrame(draw)
  }, [])

  useEffect(() => {
    animRef.current = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(animRef.current)
  }, [draw])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const parent = canvas.parentElement
    if (!parent) return
    const ro = new ResizeObserver(() => {
      canvas.width = parent.clientWidth
      canvas.height = parent.clientHeight
    })
    ro.observe(parent)
    canvas.width = parent.clientWidth
    canvas.height = parent.clientHeight
    return () => ro.disconnect()
  }, [])

  const uavs    = telemetry?.uavs || []
  const enemies = uavs.filter(u => u.team === 'enemy')
  const locked  = enemies.filter(u => u.is_locked).length

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', background: '#080a0c', borderRadius: '0 0 12px 12px' }}>
      <canvas ref={canvasRef} style={{ display: 'block', width: '100%', height: '100%' }} />

      {/* Sol üst stats */}
      <div style={{
        position: 'absolute', top: 10, left: 12,
        fontSize: 10, fontFamily: 'Roboto Mono', color: '#5a5e68',
        lineHeight: 1.8,
        background: '#0a0c0ecc', padding: '6px 10px', borderRadius: 6,
        border: '1px solid #1e2228',
      }}>
        <div>DOST: <span style={{ color: '#3cdc78', fontWeight: 700 }}>{uavs.filter(u => u.team === 'friendly').length}</span></div>
        <div>DÜŞMAN: <span style={{ color: '#f0a040', fontWeight: 700 }}>{enemies.length}</span></div>
        {locked > 0 && <div style={{ color: '#f06060', fontWeight: 700 }}>KİLİTLİ: {locked}</div>}
        <div style={{ color: '#3a3e48', fontSize: 8, marginTop: 2 }}>RANGE: {(RANGE_M / 1000).toFixed(0)}km</div>
      </div>

      {/* Sağ alt legend */}
      <div style={{
        position: 'absolute', bottom: 10, right: 12,
        fontSize: 9, fontFamily: 'Roboto Mono',
        lineHeight: 2, textAlign: 'right',
        background: '#0a0c0ecc', padding: '6px 10px', borderRadius: 6,
        border: '1px solid #1e2228',
      }}>
        {[
          { c: '#3cdc78', l: 'DOST İHA' },
          { c: '#50e870', l: 'KOLAY' },
          { c: '#f0a040', l: 'NÖTR' },
          { c: '#f06060', l: 'TEHLİKELİ' },
          { c: '#555',    l: 'HAYALET' },
        ].map(({ c, l }) => (
          <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
            <span style={{ color: '#4a4e58' }}>{l}</span>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: c, boxShadow: `0 0 4px ${c}66` }} />
          </div>
        ))}
      </div>
    </div>
  )
}
