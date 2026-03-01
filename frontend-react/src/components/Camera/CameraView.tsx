import { useEffect, useRef, useState, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useTelemetryStore } from '../../store/telemetryStore'

// ─── Sabit ────────────────────────────────────────────────────────────────────
const LOCK_HOLD_SEC   = 4.0
const OVERLAP_THRESH  = 0.80
const MIN_OBJ_RATIO   = 0.003   // frame'in %0.3'ü
const AV_RATIO        = 0.55    // AV kare boyutu — büyük kırmızı kare

// ─── RGB → HSV ────────────────────────────────────────────────────────────────
function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  let h = 0
  if (d !== 0) {
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break
      case g: h = ((b - r) / d + 2) / 6; break
      case b: h = ((r - g) / d + 4) / 6; break
    }
  }
  return [h * 360, max === 0 ? 0 : d / max, max]
}

// ─── Mavi piksel mi? ─────────────────────────────────────────────────────────
// Açık mavi, koyu mavi, turkuaz, bebek mavisi hepsini yakalar
// Cilt tonu (H<70 veya H>160, düşük S) ve gri (S<%15) hariç
function isBlue(r: number, g: number, b: number): boolean {
  const [h, s, v] = rgbToHsv(r, g, b)

  // Mavi hue aralığı: 85° – 150° (turkuaz → mavi → indigo)
  if (h < 85 || h > 150) return false

  // Gri/beyaz hariç: minimum doygunluk
  if (s < 0.15) return false

  // Çok karanlık hariç
  if (v < 0.12) return false

  // Açık mavi (bebek mavisi, turkuaz): düşük S ama B > R ve B > G
  if (s < 0.30) {
    // Mavi kanal baskın olmalı
    return b > r + 15 && b > g - 20
  }

  return true
}

// ─── Görüntüden en yoğun mavi kümeyi bul ─────────────────────────────────────
function detectBlue(
  ctx: CanvasRenderingContext2D,
  W: number, H: number
): { x: number; y: number; w: number; h: number; ratio: number } | null {
  // Küçültülmüş boyutta analiz (performans)
  const SW = Math.floor(W / 2), SH = Math.floor(H / 2)
  const imageData = ctx.getImageData(0, 0, W, H)
  const data = imageData.data

  // Grid hücrelerine böl (8x6), en yoğun hücreyi bul
  const COLS = 12, ROWS = 9
  const cellW = W / COLS, cellH = H / ROWS
  const cells = new Array(COLS * ROWS).fill(0)

  for (let y = 0; y < H; y += 2) {       // her 2 pikselde bir örnekle
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4
      if (isBlue(data[i], data[i + 1], data[i + 2])) {
        const col = Math.min(COLS - 1, Math.floor(x / cellW))
        const row = Math.min(ROWS - 1, Math.floor(y / cellH))
        cells[row * COLS + col]++
      }
    }
  }

  // En yoğun hücreyi bul
  let maxVal = 0, maxIdx = -1
  cells.forEach((v, i) => { if (v > maxVal) { maxVal = v; maxIdx = i } })

  // Minimum piksel eşiği (hücre başına)
  const minCellPx = 8
  if (maxVal < minCellPx) return null

  // En yoğun hücre etrafındaki bölgeyi topla (3x3 komşuluk)
  const centerCol = maxIdx % COLS
  const centerRow = Math.floor(maxIdx / COLS)

  let minX = W, maxX = 0, minY = H, maxY = 0, totalCount = 0

  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const col = Math.min(COLS - 1, Math.floor(x / cellW))
      const row = Math.min(ROWS - 1, Math.floor(y / cellH))
      // Sadece merkez hücre ve 2 hücre komşuluğu
      if (Math.abs(col - centerCol) > 2 || Math.abs(row - centerRow) > 2) continue
      const i = (y * W + x) * 4
      if (isBlue(data[i], data[i + 1], data[i + 2])) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
        totalCount++
      }
    }
  }

  if (totalCount < 15) return null

  const ratio = totalCount / ((W * H) / 4)  // örnekleme faktörü
  if (ratio < MIN_OBJ_RATIO) return null

  // Sıkı padding — obje boyutunun %10'u kadar
  const objW = maxX - minX, objH = maxY - minY
  const pad = Math.max(6, Math.min(20, Math.floor(Math.min(objW, objH) * 0.10)))

  return {
    x: Math.max(0, minX - pad),
    y: Math.max(0, minY - pad),
    w: Math.min(W - (minX - pad), objW + pad * 2),
    h: Math.min(H - (minY - pad), objH + pad * 2),
    ratio,
  }
}

// ─── Örtüşme hesabı ───────────────────────────────────────────────────────────
function calcOverlap(
  ah: { x: number; y: number; w: number; h: number },
  av: { x: number; y: number; w: number; h: number }
): number {
  const ix = Math.max(0, Math.min(ah.x + ah.w, av.x + av.w) - Math.max(ah.x, av.x))
  const iy = Math.max(0, Math.min(ah.y + ah.h, av.y + av.h) - Math.max(ah.y, av.y))
  const inter = ix * iy
  const ahArea = ah.w * ah.h
  return ahArea > 0 ? inter / ahArea : 0
}

// ─── Milisaniye saat ──────────────────────────────────────────────────────────
function ServerClock({ serverMs }: { serverMs: number }) {
  const [ms, setMs] = useState(Date.now())
  const off = useRef(0)
  useEffect(() => { if (serverMs > 0) off.current = serverMs - Date.now() }, [serverMs])
  useEffect(() => { const iv = setInterval(() => setMs(Date.now() + off.current), 16); return () => clearInterval(iv) }, [])
  const d = new Date(ms)
  const p = (n: number, l = 2) => String(n).padStart(l, '0')
  return (
    <span style={{ fontFamily: 'Roboto Mono', fontSize: 11, letterSpacing: 1 }}>
      <span style={{ color: '#9aa0aa' }}>{p(d.getHours())}:{p(d.getMinutes())}:{p(d.getSeconds())}</span>
      <span style={{ color: '#5a5e68' }}>.{p(d.getMilliseconds(), 3)}</span>
      <span style={{ color: '#44474f', fontSize: 8, marginLeft: 4 }}>UTC+3</span>
    </span>
  )
}

// ─── Progress ring ────────────────────────────────────────────────────────────
function ProgressRing({ progress, state }: { progress: number; state: string }) {
  const r = 22, circ = 2 * Math.PI * r
  const col = state === 'locked' ? '#d4d4d8' : state === 'tracking' ? '#d4943a' : '#44474f'
  return (
    <div style={{ position: 'relative', width: 52, height: 52, flexShrink: 0 }}>
      <svg width={52} height={52} style={{ transform: 'rotate(-90deg)', position: 'absolute', inset: 0 }}>
        <circle cx={26} cy={26} r={r} fill="none" stroke="#23252a" strokeWidth={3} />
        <circle cx={26} cy={26} r={r} fill="none" stroke={col} strokeWidth={3}
          strokeDasharray={`${circ * progress} ${circ}`} strokeLinecap="round"
          style={{ transition: 'stroke-dasharray 0.1s linear', filter: state !== 'idle' ? `drop-shadow(0 0 4px ${col})` : 'none' }} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: col, fontFamily: 'Roboto Mono' }}>
          {(progress * 100).toFixed(0)}%
        </span>
      </div>
    </div>
  )
}

// ─── Ana bileşen ──────────────────────────────────────────────────────────────
export default function CameraView() {
  const videoRef   = useRef<HTMLVideoElement>(null)
  const canvasRef  = useRef<HTMLCanvasElement>(null)   // hidden — piksel analizi
  const overlayRef = useRef<HTMLCanvasElement>(null)   // görünür overlay
  const streamRef  = useRef<MediaStream | null>(null)
  const animRef    = useRef<number>(0)
  const mountedRef = useRef(true)

  // Kilit durum makinesi (tarayıcı tarafında)
  const lockStartRef    = useRef<number | null>(null)
  const windowStartRef  = useRef<number | null>(null)
  const lockConfirmedRef= useRef(false)
  const confirmedAtRef  = useRef<number | null>(null)

  const [camActive, setCamActive] = useState(false)
  const [camError,  setCamError]  = useState('')

  // UI state
  const [lockState,    setLockState]    = useState<'idle' | 'tracking' | 'locked'>('idle')
  const [progress,     setProgress]     = useState(0)
  const [countdown,    setCountdown]    = useState(LOCK_HOLD_SEC)
  const [trackSec,     setTrackSec]     = useState(0)
  const [overlap,      setOverlap]      = useState(0)
  const [objPct,       setObjPct]       = useState(0)
  const [serverMs,     setServerMs]     = useState(0)

  const lockStatus = useTelemetryStore(s => s.lockStatus)
  const addAlert   = useTelemetryStore(s => s.addAlert)

  // Python'dan gelen veriyi de kullan (eğer varsa)
  useEffect(() => {
    if (lockStatus?.server_time_ms) setServerMs(lockStatus.server_time_ms)
  }, [lockStatus?.server_time_ms])

  const stateColor = lockState === 'locked' ? '#d4d4d8' : lockState === 'tracking' ? '#d4943a' : '#5a5e68'
  const stateLabel = lockState === 'locked'
    ? 'LOCK CONFIRMED'
    : lockState === 'tracking'
    ? `LOCKING... ${countdown.toFixed(1)}s`
    : 'STANDBY — MAVİ HEDEF'

  // ── Kamera başlat ──────────────────────────────────────────────────────────
  const startCam = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: false,
      })
      if (!mountedRef.current) { stream.getTracks().forEach(t => t.stop()); return }
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      setCamActive(true); setCamError('')
      addAlert('KAMERA AKTİF — Mavi objeyi kırmızı kareye getir', 'info')
    } catch {
      setCamError('Kamera izni reddedildi veya bulunamadı')
    }
  }, [addAlert])

  const stopCam = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
    setCamActive(false)
    setLockState('idle'); setProgress(0); setCountdown(LOCK_HOLD_SEC)
    lockStartRef.current = null; windowStartRef.current = null
    lockConfirmedRef.current = false
  }, [])

  // ── Ana işleme döngüsü ────────────────────────────────────────────────────
  useEffect(() => {
    if (!camActive) return

    const process = () => {
      const video   = videoRef.current
      const canvas  = canvasRef.current
      const overlay = overlayRef.current
      if (!video || !canvas || !overlay || video.readyState < 2) {
        animRef.current = requestAnimationFrame(process)
        return
      }

      const W = video.videoWidth  || 640
      const H = video.videoHeight || 480
      canvas.width  = W; canvas.height = H
      overlay.width  = overlay.parentElement?.clientWidth  || W
      overlay.height = overlay.parentElement?.clientHeight || H
      const OW = overlay.width, OH = overlay.height

      // Videoyu gizli canvas'a çiz (piksel analizi için)
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      ctx.save()
      ctx.scale(-1, 1)           // mirror (video zaten mirror)
      ctx.drawImage(video, -W, 0, W, H)
      ctx.restore()

      // ── Mavi tespit ──────────────────────────────────────────────────────
      const ah = detectBlue(ctx, W, H)

      // ── AV koordinatları (overlay boyutuna göre) ──────────────────────
      const avSide = Math.floor(Math.min(OW, OH) * AV_RATIO)
      const avX    = (OW - avSide) / 2
      const avY    = (OH - avSide) / 2
      const av     = { x: avX, y: avY, w: avSide, h: avSide }

      // AH'yi overlay boyutuna ölçekle
      let ahScaled: typeof ah = null
      let ovlRatio = 0
      let objRatio = 0
      if (ah) {
        const sx = OW / W, sy = OH / H
        ahScaled = { x: ah.x * sx, y: ah.y * sy, w: ah.w * sx, h: ah.h * sy, ratio: ah.ratio }
        ovlRatio = calcOverlap(ahScaled, av)
        objRatio = ah.ratio
      }

      // ── Kilit durum makinesi — merkez noktası AV içinde mi? (senin orijinal mantığın) ──
      let centerInAV = false
      if (ahScaled) {
        const cxAh = ahScaled.x + ahScaled.w / 2
        const cyAh = ahScaled.y + ahScaled.h / 2
        centerInAV = cxAh > avX && cxAh < avX + avSide && cyAh > avY && cyAh < avY + avSide
      }
      const inside = centerInAV
      const now    = Date.now()

      let state: 'idle' | 'tracking' | 'locked' = 'idle'
      let prog = 0, cd = LOCK_HOLD_SEC, tSec = 0

      if (!lockConfirmedRef.current) {
        if (inside) {
          if (lockStartRef.current === null) {
            lockStartRef.current   = now
            windowStartRef.current = now
          }
          const elapsed = (now - lockStartRef.current) / 1000
          prog  = Math.min(1, elapsed / LOCK_HOLD_SEC)
          cd    = Math.max(0, LOCK_HOLD_SEC - elapsed)
          tSec  = elapsed
          state = 'tracking'

          if (elapsed >= LOCK_HOLD_SEC) {
            lockConfirmedRef.current = true
            confirmedAtRef.current   = now
            state = 'locked'; prog = 1; cd = 0; tSec = LOCK_HOLD_SEC
            addAlert('🎯 BAŞARILI KİLİTLENME — Vuruş paketi gönderildi', 'critical')
          }
        } else {
          lockStartRef.current   = null
          windowStartRef.current = null
          state = 'idle'; prog = 0; cd = LOCK_HOLD_SEC; tSec = 0
        }
      } else {
        state = 'locked'; prog = 1; cd = 0; tSec = LOCK_HOLD_SEC
        if (now - (confirmedAtRef.current ?? 0) > 2500) {
          lockConfirmedRef.current = false; confirmedAtRef.current = null
          lockStartRef.current = null
        }
      }

      setLockState(state); setProgress(prog); setCountdown(cd)
      setTrackSec(tSec); setOverlap(ovlRatio); setObjPct(objRatio * 100)

      // ── Overlay çizimi ───────────────────────────────────────────────────
      const octx = overlay.getContext('2d')!
      octx.clearRect(0, 0, OW, OH)

      const isLocked   = state === 'locked'
      const isTracking = state === 'tracking'

      // Scanline
      for (let y = 0; y < OH; y += 4) {
        octx.fillStyle = 'rgba(0,0,0,0.022)'
        octx.fillRect(0, y, OW, 1)
      }

      // ── AV: Büyük kırmızı kare ────────────────────────────────────────
      const avCol = isLocked ? '#d4d4d8' : '#e05555'
      octx.fillStyle = isLocked ? 'rgba(34,197,94,0.07)' : 'rgba(239,68,68,0.07)'
      octx.fillRect(avX, avY, avSide, avSide)
      octx.strokeStyle = avCol
      octx.lineWidth   = isLocked ? 3 : 2.5
      octx.strokeRect(avX, avY, avSide, avSide)

      // AV köşe parantezleri
      const avCs = 28
      octx.lineWidth = 3; octx.strokeStyle = avCol
      ;[
        [avX,          avY,           avCs,  avCs],
        [avX + avSide, avY,          -avCs,  avCs],
        [avX,          avY + avSide,  avCs, -avCs],
        [avX + avSide, avY + avSide, -avCs, -avCs],
      ].forEach(([x, y, dx, dy]) => {
        octx.beginPath(); octx.moveTo(x + dx, y); octx.lineTo(x, y); octx.lineTo(x, y + dy); octx.stroke()
      })

      octx.fillStyle = avCol + 'cc'; octx.font = 'bold 11px Roboto Mono'; octx.textAlign = 'center'
      octx.fillText('VURUŞ ALANI (AV)', avX + avSide / 2, avY - 8)

      // ── AH: Hareketli sarı dörtgen ────────────────────────────────────
      if (ahScaled) {
        const { x: ax, y: ay, w: aw, h: ah2 } = ahScaled
        const ahCol = isLocked ? '#d4d4d8' : '#d4943a'

        octx.fillStyle = isLocked ? 'rgba(34,197,94,0.10)' : 'rgba(245,158,11,0.10)'
        octx.fillRect(ax, ay, aw, ah2)
        octx.strokeStyle = ahCol; octx.lineWidth = 2.5
        octx.strokeRect(ax, ay, aw, ah2)

        // AH köşe parantezleri
        const ahCs = 14; octx.lineWidth = 2.5
        ;[
          [ax,      ay,       ahCs,  ahCs],
          [ax + aw, ay,      -ahCs,  ahCs],
          [ax,      ay + ah2, ahCs, -ahCs],
          [ax + aw, ay + ah2,-ahCs, -ahCs],
        ].forEach(([x, y, dx, dy]) => {
          octx.beginPath(); octx.moveTo(x + dx, y); octx.lineTo(x, y); octx.lineTo(x, y + dy); octx.stroke()
        })

        // Örtüşme etiketi
        octx.fillStyle = ahCol + 'ee'; octx.font = 'bold 10px Roboto Mono'; octx.textAlign = 'left'
        octx.fillText(`AH  ${(ovlRatio * 100).toFixed(0)}%`, ax, ay - 6)

        // Merkez kare
        const cxAh = ax + aw / 2, cyAh = ay + ah2 / 2
        octx.fillStyle = ahCol
        octx.fillRect(cxAh - 5, cyAh - 5, 10, 10)

        // İp: AH merkez → AV merkez
        octx.beginPath()
        octx.moveTo(cxAh, cyAh)
        octx.lineTo(avX + avSide / 2, avY + avSide / 2)
        octx.strokeStyle = ahCol + '55'; octx.lineWidth = 1.5
        octx.setLineDash([4, 5]); octx.stroke(); octx.setLineDash([])
      }

      // ── İlerleme çubuğu ──────────────────────────────────────────────
      const bX = avX, bY = avY + avSide + 10, bW = avSide, bH = 6
      octx.fillStyle = '#1a1c1f'
      octx.beginPath(); octx.roundRect(bX, bY, bW, bH, 3); octx.fill()
      if (prog > 0) {
        const bCol = isLocked ? '#d4d4d8' : '#d4943a'
        octx.fillStyle = bCol; octx.shadowColor = bCol; octx.shadowBlur = 8
        octx.beginPath(); octx.roundRect(bX, bY, bW * prog, bH, 3); octx.fill()
        octx.shadowBlur = 0
      }

      // ── Sol üst bilgi kutusu ──────────────────────────────────────────
      const trackCol = isLocked ? '#d4d4d8' : isTracking ? '#d4943a' : '#5a5e68'
      octx.fillStyle = 'rgba(0,0,0,0.70)'
      octx.beginPath(); octx.roundRect(8, 8, 220, 96, 7); octx.fill()
      octx.strokeStyle = '#23252a'; octx.lineWidth = 1
      octx.beginPath(); octx.roundRect(8, 8, 220, 96, 7); octx.stroke()

      octx.font = 'bold 13px Roboto Mono'; octx.textAlign = 'left'
      octx.fillStyle = trackCol
      octx.fillText(`Takip Süresi: ${tSec.toFixed(2)} sn`, 16, 29)
      octx.font = '10px Roboto Mono'
      octx.fillStyle = '#7a7e88'
      octx.fillText(`Lock: ${state.toUpperCase()}`, 16, 47)
      octx.fillStyle = objRatio * 100 >= 0.5 ? '#e8e8ec' : '#e08080'
      octx.fillText(`Boyut: ${(objRatio * 100).toFixed(2)}%  ${objRatio * 100 < 0.5 ? '(küçük)' : '✓'}`, 16, 63)
      octx.fillStyle = '#7a7e88'
      octx.fillText(`Örtüşme: ${(ovlRatio * 100).toFixed(0)}%`, 16, 79)
      octx.fillText(`Kalan: ${cd.toFixed(1)} sn`, 120, 79)
      octx.fillStyle = ah ? '#e8e8ec' : '#e08080'
      octx.fillText(`Mavi: ${ah ? `ALGILANDI ✓  ${(ah.ratio*100).toFixed(2)}%` : 'YOK — nesneyi kameraya yaklaştır'}`, 16, 95)

      // ── Sağ üst: Sunucu saati ─────────────────────────────────────────
      const sMs = serverMs > 0 ? serverMs : Date.now()
      const d   = new Date(sMs)
      const p   = (n: number, l = 2) => String(n).padStart(l, '0')
      const ts  = `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`
      octx.fillStyle = 'rgba(0,0,0,0.5)'
      octx.beginPath(); octx.roundRect(OW - 150, 8, 142, 22, 4); octx.fill()
      octx.fillStyle = '#7a7e88'; octx.font = '10px Roboto Mono'; octx.textAlign = 'right'
      octx.fillText(ts + ' UTC+3', OW - 10, 23)

      // ── Crosshair ─────────────────────────────────────────────────────
      const cx = OW / 2, cy = OH / 2, cg = 10, cl = 18
      octx.strokeStyle = '#44474f66'; octx.lineWidth = 1
      octx.beginPath(); octx.moveTo(cx - cg - cl, cy); octx.lineTo(cx - cg, cy); octx.stroke()
      octx.beginPath(); octx.moveTo(cx + cg, cy); octx.lineTo(cx + cg + cl, cy); octx.stroke()
      octx.beginPath(); octx.moveTo(cx, cy - cg - cl); octx.lineTo(cx, cy - cg); octx.stroke()
      octx.beginPath(); octx.moveTo(cx, cy + cg); octx.lineTo(cx, cy + cg + cl); octx.stroke()

      animRef.current = requestAnimationFrame(process)
    }

    animRef.current = requestAnimationFrame(process)
    return () => cancelAnimationFrame(animRef.current)
  }, [camActive, serverMs, addAlert])

  // Overlay resize
  useEffect(() => {
    const overlay = overlayRef.current
    if (!overlay) return
    const parent = overlay.parentElement
    if (!parent) return
    const ro = new ResizeObserver(() => {
      overlay.width  = parent.clientWidth
      overlay.height = parent.clientHeight
    })
    ro.observe(parent)
    overlay.width  = parent.clientWidth
    overlay.height = parent.clientHeight
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false; streamRef.current?.getTracks().forEach(t => t.stop()) }
  }, [])

  return (
    <div style={{ width: '100%', height: '100%', background: '#131417', borderRadius: 10,
      display: 'flex', flexDirection: 'column', overflow: 'hidden',
      boxShadow: '0 1px 0 rgba(255,255,255,0.04) inset' }}>

      {/* ── Header ── */}
      <div className="panel-header" style={{ borderRadius: '10px 10px 0 0', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className={`led ${lockState === 'locked' ? 'led-green' : lockState === 'tracking' ? 'led-amber' : camActive ? 'led-green' : 'led-off'}`} />
          <span>KAMERA — OPTİK TAKİP</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <ServerClock serverMs={serverMs} />
          <div style={{ fontSize: 9, fontWeight: 700, padding: '2px 8px', borderRadius: 4,
            border: `1px solid ${stateColor}44`, background: `${stateColor}12`, color: stateColor }}>
            {stateLabel}
          </div>
          <button className={`btn ${camActive ? 'btn-danger' : 'btn-green'}`}
            onClick={camActive ? stopCam : startCam}
            style={{ padding: '2px 10px', fontSize: 9 }}>
            {camActive ? 'KAPAT' : 'BAŞLAT'}
          </button>
        </div>
      </div>

      {/* ── Video area ── */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden', background: '#0d0e10', minHeight: 420 }}>

        <video ref={videoRef}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%',
            objectFit: 'cover', transform: 'scaleX(-1)',
            display: camActive ? 'block' : 'none' }}
          muted playsInline />

        <canvas ref={canvasRef} style={{ display: 'none' }} />

        {!camActive && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <div style={{ position: 'absolute', inset: 0, opacity: 0.08,
              backgroundImage: 'linear-gradient(#23252a 1px,transparent 1px),linear-gradient(90deg,#23252a 1px,transparent 1px)',
              backgroundSize: '32px 32px' }} />
            <div style={{ position: 'relative', textAlign: 'center' }}>
              {camError
                ? <div style={{ fontSize: 12, color: '#e08080' }}>⚠ {camError}</div>
                : <>
                    <div style={{ fontSize: 44, opacity: 0.10, marginBottom: 12 }}>📷</div>
                    <div style={{ fontSize: 13, color: '#5a5e68', letterSpacing: 2 }}>KAMERA KAPALI</div>
                    <div style={{ fontSize: 10, color: '#44474f', marginTop: 8, lineHeight: 1.7 }}>
                      BAŞLAT butonuna bas<br />
                      Mavi objeyi kırmızı kareye getir → 4 sn tut
                    </div>
                  </>
              }
            </div>
          </div>
        )}

        {/* Overlay canvas */}
        <canvas ref={overlayRef}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />

        {/* BAŞARILI KİLİTLENME banner */}
        <AnimatePresence>
          {lockState === 'locked' && (
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
              style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
                zIndex: 30, pointerEvents: 'none' }}>
              <motion.div animate={{ opacity: [1, 0.5, 1] }} transition={{ duration: 0.45, repeat: Infinity }}
                style={{ fontFamily: 'Roboto Mono', fontSize: 18, fontWeight: 700, color: '#d4d4d8',
                  letterSpacing: 4, textShadow: '0 0 20px #d4d4d8, 0 0 40px #d4d4d888',
                  padding: '12px 28px', background: 'rgba(0,0,0,0.82)',
                  border: '1px solid #d4d4d844', borderRadius: 10,
                  backdropFilter: 'blur(8px)', whiteSpace: 'nowrap' }}>
                &gt;&gt;&gt; BAŞARILI KİLİTLENME &lt;&lt;&lt;
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {lockState === 'locked' && (
            <motion.div animate={{ opacity: [0.8, 0.15, 0.8] }} transition={{ duration: 0.4, repeat: Infinity }}
              style={{ position: 'absolute', inset: 0, border: '3px solid #d4d4d8', pointerEvents: 'none',
                boxShadow: 'inset 0 0 40px rgba(34,197,94,0.15)' }} />
          )}
        </AnimatePresence>
      </div>

      {/* ── Status bar ── */}
      <div style={{ flexShrink: 0, padding: '6px 14px', borderTop: '1px solid #23252a',
        background: '#131417', display: 'flex', alignItems: 'center', gap: 14,
        borderRadius: '0 0 10px 10px' }}>

        <ProgressRing progress={progress} state={lockState} />

        <div style={{ display: 'flex', gap: 16, flex: 1, flexWrap: 'wrap' }}>
          {[
            { l: 'TAKİP SÜRESİ', v: `${trackSec.toFixed(2)} sn`,
              c: lockState === 'tracking' ? '#d4943a' : lockState === 'locked' ? '#d4d4d8' : '#5a5e68' },
            { l: 'KALAN',   v: `${countdown.toFixed(1)} sn`, c: '#9aa0aa' },
            { l: 'ÖRTÜŞME', v: `${(overlap * 100).toFixed(0)}%`, c: '#9aa0aa' },
            { l: 'BOYUT',   v: `${objPct.toFixed(2)}%`, c: objPct >= 0.5 ? '#e8e8ec' : '#e08080' },
            { l: 'DURUM',   v: lockState.toUpperCase(), c: stateColor },
          ].map(({ l, v, c }) => (
            <div key={l}>
              <div style={{ fontSize: 7, color: '#5a5e68', letterSpacing: 1 }}>{l}</div>
              <div style={{ fontSize: 11, fontWeight: 600, color: c, fontFamily: 'Roboto Mono' }}>{v}</div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <div className={`led ${lockStatus ? 'led-green' : 'led-off'}`} />
          <span style={{ fontSize: 8, color: lockStatus ? '#e8e8ec' : '#44474f', letterSpacing: 1 }}>
            {lockStatus ? 'PY BAĞLI' : 'BROWSER MOD'}
          </span>
        </div>
      </div>
    </div>
  )
}
