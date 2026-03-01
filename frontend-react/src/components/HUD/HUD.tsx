import { useRef, useEffect, useCallback } from 'react'
import { motion } from 'framer-motion'
import { useTelemetryStore } from '../../store/telemetryStore'

// Canvas-based AR HUD overlay
function HUDCanvas({ uav }: { uav: NonNullable<ReturnType<typeof useTelemetryStore>['telemetry']>['uavs'][0] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const animRef = useRef<number>(0)
  const frameRef = useRef(0)

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const W = canvas.width
    const H = canvas.height
    ctx.clearRect(0, 0, W, H)

    frameRef.current += 0.02

    // ─── Flight Tunnel Rings ───────────────────────────────────────────────
    const cx = W / 2
    const cy = H / 2
    const headingRad = (uav.heading_deg * Math.PI) / 180

    for (let i = 0; i < 6; i++) {
      const depth = i / 6
      const rx = cx + Math.sin(headingRad) * (i + 1) * 35
      const ry = cy - (i + 1) * 20
      const radiusX = 60 - i * 8
      const radiusY = 35 - i * 4

      ctx.beginPath()
      ctx.ellipse(rx, ry, Math.max(4, radiusX), Math.max(2, radiusY), 0, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(0, 234, 255, ${0.7 - depth * 0.5})`
      ctx.lineWidth = 2 - depth
      ctx.stroke()

      // Tunnel connector lines
      if (i > 0) {
        const prevRx = cx + Math.sin(headingRad) * i * 35
        const prevRy = cy - i * 20
        const prevRadiusX = 60 - (i - 1) * 8
        const prevRadiusY = 35 - (i - 1) * 4

        ctx.beginPath()
        ctx.moveTo(prevRx - prevRadiusX, prevRy)
        ctx.lineTo(rx - radiusX, ry)
        ctx.strokeStyle = `rgba(0, 234, 255, ${0.2 - depth * 0.1})`
        ctx.lineWidth = 0.5
        ctx.stroke()

        ctx.beginPath()
        ctx.moveTo(prevRx + prevRadiusX, prevRy)
        ctx.lineTo(rx + radiusX, ry)
        ctx.strokeStyle = `rgba(0, 234, 255, ${0.2 - depth * 0.1})`
        ctx.lineWidth = 0.5
        ctx.stroke()
      }
    }

    // ─── Center Crosshair ─────────────────────────────────────────────────
    const crossSize = 20
    const crossGap = 6
    ctx.strokeStyle = '#39FF14'
    ctx.lineWidth = 1.5
    ctx.shadowColor = '#39FF14'
    ctx.shadowBlur = 8

    // Horizontal lines
    ctx.beginPath()
    ctx.moveTo(cx - crossSize - crossGap, cy)
    ctx.lineTo(cx - crossGap, cy)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx + crossGap, cy)
    ctx.lineTo(cx + crossSize + crossGap, cy)
    ctx.stroke()

    // Vertical lines
    ctx.beginPath()
    ctx.moveTo(cx, cy - crossSize - crossGap)
    ctx.lineTo(cx, cy - crossGap)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx, cy + crossGap)
    ctx.lineTo(cx, cy + crossSize + crossGap)
    ctx.stroke()

    // Center dot
    ctx.beginPath()
    ctx.arc(cx, cy, 2, 0, Math.PI * 2)
    ctx.fillStyle = '#39FF14'
    ctx.fill()

    ctx.shadowBlur = 0

    // ─── Horizon Line ─────────────────────────────────────────────────────
    const pitchOffset = uav.pitch_deg * 3
    const rollRad = (uav.roll_deg * Math.PI) / 180

    ctx.save()
    ctx.translate(cx, cy + pitchOffset)
    ctx.rotate(rollRad)

    // Horizon line
    ctx.beginPath()
    ctx.moveTo(-W * 0.3, 0)
    ctx.lineTo(W * 0.3, 0)
    ctx.strokeStyle = 'rgba(57, 255, 20, 0.6)'
    ctx.lineWidth = 1
    ctx.stroke()

    // Pitch ladder
    for (let p = -20; p <= 20; p += 5) {
      if (p === 0) continue
      const py = -p * 3
      const lineW = p % 10 === 0 ? 40 : 20
      ctx.beginPath()
      ctx.moveTo(-lineW, py)
      ctx.lineTo(lineW, py)
      ctx.strokeStyle = `rgba(57, 255, 20, ${Math.abs(p) % 10 === 0 ? 0.5 : 0.3})`
      ctx.lineWidth = 0.8
      ctx.stroke()

      if (Math.abs(p) % 10 === 0) {
        ctx.fillStyle = 'rgba(57, 255, 20, 0.5)'
        ctx.font = '10px Roboto Mono'
        ctx.fillText(`${p}°`, lineW + 4, py + 4)
        ctx.fillText(`${p}°`, -lineW - 28, py + 4)
      }
    }

    ctx.restore()

    // ─── Heading Tape ─────────────────────────────────────────────────────
    const tapeY = 30
    const tapeH = 24
    const heading = uav.heading_deg

    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
    ctx.fillRect(cx - 120, tapeY - 2, 240, tapeH + 4)
    ctx.strokeStyle = 'rgba(57, 255, 20, 0.3)'
    ctx.lineWidth = 0.5
    ctx.strokeRect(cx - 120, tapeY - 2, 240, tapeH + 4)

    for (let h = -30; h <= 30; h += 5) {
      const hVal = ((heading + h) % 360 + 360) % 360
      const x = cx + (h / 30) * 120

      ctx.beginPath()
      ctx.moveTo(x, tapeY)
      ctx.lineTo(x, tapeY + (h % 10 === 0 ? 10 : 5))
      ctx.strokeStyle = 'rgba(57, 255, 20, 0.5)'
      ctx.lineWidth = 0.8
      ctx.stroke()

      if (h % 10 === 0) {
        ctx.fillStyle = 'rgba(57, 255, 20, 0.7)'
        ctx.font = '9px Roboto Mono'
        ctx.textAlign = 'center'
        const label = hVal === 0 ? 'N' : hVal === 90 ? 'E' : hVal === 180 ? 'S' : hVal === 270 ? 'W' : `${Math.round(hVal)}`
        ctx.fillText(label, x, tapeY + 22)
      }
    }

    // Heading pointer
    ctx.beginPath()
    ctx.moveTo(cx, tapeY - 2)
    ctx.lineTo(cx - 6, tapeY - 10)
    ctx.lineTo(cx + 6, tapeY - 10)
    ctx.closePath()
    ctx.fillStyle = '#39FF14'
    ctx.fill()

    // ─── Altitude Tape (right side) ───────────────────────────────────────
    const altTapeX = W - 80
    const altTapeW = 55
    const alt = uav.altitude_m

    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
    ctx.fillRect(altTapeX, cy - 80, altTapeW, 160)
    ctx.strokeStyle = 'rgba(0, 234, 255, 0.3)'
    ctx.lineWidth = 0.5
    ctx.strokeRect(altTapeX, cy - 80, altTapeW, 160)

    for (let a = -80; a <= 80; a += 20) {
      const aVal = alt + a
      const y = cy - a
      if (y < cy - 80 || y > cy + 80) continue

      ctx.beginPath()
      ctx.moveTo(altTapeX, y)
      ctx.lineTo(altTapeX + (a % 40 === 0 ? 12 : 6), y)
      ctx.strokeStyle = 'rgba(0, 234, 255, 0.5)'
      ctx.lineWidth = 0.8
      ctx.stroke()

      if (a % 40 === 0) {
        ctx.fillStyle = 'rgba(0, 234, 255, 0.7)'
        ctx.font = '9px Roboto Mono'
        ctx.textAlign = 'left'
        ctx.fillText(`${Math.round(aVal)}`, altTapeX + 14, y + 4)
      }
    }

    // Current altitude box
    ctx.fillStyle = 'rgba(0, 234, 255, 0.2)'
    ctx.fillRect(altTapeX, cy - 10, altTapeW, 20)
    ctx.strokeStyle = '#00EAFF'
    ctx.lineWidth = 1
    ctx.strokeRect(altTapeX, cy - 10, altTapeW, 20)
    ctx.fillStyle = '#00EAFF'
    ctx.font = 'bold 11px Roboto Mono'
    ctx.textAlign = 'center'
    ctx.fillText(`${Math.round(alt)}m`, altTapeX + altTapeW / 2, cy + 4)

    // ─── Speed Tape (left side) ────────────────────────────────────────────
    const spdTapeX = 25
    const spdTapeW = 55
    const speed = uav.speed_kmh

    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
    ctx.fillRect(spdTapeX, cy - 80, spdTapeW, 160)
    ctx.strokeStyle = 'rgba(57, 255, 20, 0.3)'
    ctx.lineWidth = 0.5
    ctx.strokeRect(spdTapeX, cy - 80, spdTapeW, 160)

    for (let s = -80; s <= 80; s += 20) {
      const sVal = speed + s
      const y = cy - s
      if (y < cy - 80 || y > cy + 80 || sVal < 0) continue

      ctx.beginPath()
      ctx.moveTo(spdTapeX + spdTapeW, y)
      ctx.lineTo(spdTapeX + spdTapeW - (s % 40 === 0 ? 12 : 6), y)
      ctx.strokeStyle = 'rgba(57, 255, 20, 0.5)'
      ctx.lineWidth = 0.8
      ctx.stroke()

      if (s % 40 === 0) {
        ctx.fillStyle = 'rgba(57, 255, 20, 0.7)'
        ctx.font = '9px Roboto Mono'
        ctx.textAlign = 'right'
        ctx.fillText(`${Math.round(sVal)}`, spdTapeX + spdTapeW - 14, y + 4)
      }
    }

    // Current speed box
    ctx.fillStyle = 'rgba(57, 255, 20, 0.2)'
    ctx.fillRect(spdTapeX, cy - 10, spdTapeW, 20)
    ctx.strokeStyle = '#39FF14'
    ctx.lineWidth = 1
    ctx.strokeRect(spdTapeX, cy - 10, spdTapeW, 20)
    ctx.fillStyle = '#39FF14'
    ctx.font = 'bold 11px Roboto Mono'
    ctx.textAlign = 'center'
    ctx.fillText(`${Math.round(speed)}`, spdTapeX + spdTapeW / 2, cy + 4)

    // ─── Mode indicator ────────────────────────────────────────────────────
    const modeColor = uav.mode === 'autonomous' ? '#39FF14' : '#FFB800'
    ctx.fillStyle = `${modeColor}33`
    ctx.fillRect(cx - 50, H - 40, 100, 22)
    ctx.strokeStyle = modeColor
    ctx.lineWidth = 1
    ctx.strokeRect(cx - 50, H - 40, 100, 22)
    ctx.fillStyle = modeColor
    ctx.font = 'bold 11px Roboto Mono'
    ctx.textAlign = 'center'
    ctx.fillText(uav.mode === 'autonomous' ? '◆ OTONOM' : '◇ MANUEL', cx, H - 24)

    animRef.current = requestAnimationFrame(draw)
  }, [uav])

  useEffect(() => {
    animRef.current = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(animRef.current)
  }, [draw])

  return (
    <canvas
      ref={canvasRef}
      width={800}
      height={500}
      className="absolute inset-0 w-full h-full"
      style={{ imageRendering: 'pixelated' }}
    />
  )
}

export default function HUD() {
  const telemetry = useTelemetryStore((s) => s.telemetry)
  const friendlyUAV = telemetry?.uavs.find((u) => u.team === 'friendly')

  return (
    <div className="w-full h-full relative bg-black overflow-hidden">
      {/* Video feed placeholder */}
      <div className="absolute inset-0 bg-gradient-to-b from-gray-900 via-gray-950 to-black">
        <div className="absolute inset-0 opacity-20"
          style={{
            backgroundImage: 'repeating-linear-gradient(0deg, transparent, transparent 3px, rgba(57,255,20,0.03) 3px, rgba(57,255,20,0.03) 4px)',
          }}
        />
        {/* Simulated terrain */}
        <svg className="absolute bottom-0 w-full" viewBox="0 0 800 200" preserveAspectRatio="none">
          <path d="M0,200 L0,120 Q100,80 200,100 Q300,120 400,90 Q500,60 600,95 Q700,130 800,110 L800,200 Z"
            fill="rgba(20,40,20,0.4)" />
          <path d="M0,200 L0,150 Q150,130 300,140 Q450,150 600,135 Q700,125 800,140 L800,200 Z"
            fill="rgba(15,30,15,0.6)" />
        </svg>
        <div className="absolute top-4 left-1/2 -translate-x-1/2 text-xs text-gray-600 tracking-widest">
          ◈ CANLI VİDEO AKIŞI - PLACEHOLDER ◈
        </div>
      </div>

      {/* AR HUD Canvas overlay */}
      {friendlyUAV && <HUDCanvas uav={friendlyUAV} />}

      {/* Corner brackets */}
      <div className="absolute top-2 left-2 w-8 h-8 border-l-2 border-t-2 border-neon-green opacity-60" />
      <div className="absolute top-2 right-2 w-8 h-8 border-r-2 border-t-2 border-neon-green opacity-60" />
      <div className="absolute bottom-2 left-2 w-8 h-8 border-l-2 border-b-2 border-neon-green opacity-60" />
      <div className="absolute bottom-2 right-2 w-8 h-8 border-r-2 border-b-2 border-neon-green opacity-60" />

      {/* Battery warning */}
      {friendlyUAV && friendlyUAV.battery_pct < 30 && (
        <motion.div
          animate={{ opacity: [1, 0.3, 1] }}
          transition={{ duration: 0.8, repeat: Infinity }}
          className="absolute top-12 left-1/2 -translate-x-1/2 bg-red-900 bg-opacity-80 border border-danger-red px-4 py-1 text-danger-red text-xs font-bold tracking-widest"
        >
          ⚠ DÜŞÜK BATARYA: {friendlyUAV.battery_pct.toFixed(1)}%
        </motion.div>
      )}

      {/* No signal overlay */}
      {!friendlyUAV && (
        <div className="absolute inset-0 flex items-center justify-center">
          <motion.div
            animate={{ opacity: [0.5, 1, 0.5] }}
            transition={{ duration: 1.5, repeat: Infinity }}
            className="text-neon-green text-sm tracking-widest"
          >
            ◈ TELEMETRI BEKLENİYOR...
          </motion.div>
        </div>
      )}
    </div>
  )
}
