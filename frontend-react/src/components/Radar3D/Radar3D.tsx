import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useTelemetryStore, UAV, Zone } from '../../store/telemetryStore'

const BASE_LAT = 39.9334
const BASE_LON = 32.8597
const WORLD_SCALE = 0.00008
const ZONE_HEIGHT = 80 // "infinite" visual height

function latLonToWorld(lat: number, lon: number, alt: number): THREE.Vector3 {
  const x = (lon - BASE_LON) * 111320 * Math.cos((BASE_LAT * Math.PI) / 180) * WORLD_SCALE
  const y = alt * WORLD_SCALE * 4
  const z = -(lat - BASE_LAT) * 111320 * WORLD_SCALE
  return new THREE.Vector3(x, y, z)
}

// ─── Zone cylinder (tall / "infinite") ────────────────────────────────────────
function buildZoneCylinder(zone: Zone): THREE.Group {
  const group = new THREE.Group()
  const isAD = zone.type === 'air_defense'
  const color = isAD ? 0xff2222 : 0xff8800
  const r = zone.radius_m * WORLD_SCALE
  const h = ZONE_HEIGHT

  // Outer wireframe
  const wireMat = new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.22 })
  group.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 32, 8, true), wireMat))

  // Inner semi-transparent fill
  const fillMat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.055 })
  group.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 32, 1, true), fillMat))

  // Top ring (bright)
  const ringMat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
  const topRing = new THREE.Mesh(new THREE.RingGeometry(r - 0.025, r, 64), ringMat)
  topRing.rotation.x = Math.PI / 2
  topRing.position.y = h / 2
  group.add(topRing)

  // Bottom ring
  const botRing = topRing.clone()
  botRing.position.y = -h / 2
  group.add(botRing)

  // Vertical stripes every 45°
  const stripeMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.3 })
  for (let a = 0; a < 360; a += 45) {
    const rad = (a * Math.PI) / 180
    const pts = [
      new THREE.Vector3(Math.cos(rad) * r, -h / 2, Math.sin(rad) * r),
      new THREE.Vector3(Math.cos(rad) * r, h / 2, Math.sin(rad) * r),
    ]
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), stripeMat))
  }

  // Pulsing top glow ring
  const glowMat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.5 })
  const glowRing = new THREE.Mesh(new THREE.RingGeometry(r - 0.04, r + 0.04, 64), glowMat)
  glowRing.rotation.x = Math.PI / 2
  glowRing.position.y = h / 2
  glowRing.userData.pulse = true
  group.add(glowRing)

  const pos = latLonToWorld(zone.latitude, zone.longitude, 0)
  group.position.set(pos.x, 0, pos.z)
  group.userData = { isZone: true, zoneId: zone.id }
  return group
}

// ─── UAV mesh ─────────────────────────────────────────────────────────────────
function buildUAVMesh(uav: UAV): THREE.Group {
  const group = new THREE.Group()
  const isFriendly = uav.team === 'friendly'
  const color = isFriendly ? 0x39ff14 : uav.is_locked ? 0xff2222 : 0x00eaff

  const mat = (emissive = 0.6, op = 0.92) =>
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: emissive, transparent: true, opacity: op })

  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.09, 0.16), mat()))
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.65), mat(0.3, 0.8)))

  if (uav.is_locked) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.52, 32),
      new THREE.MeshBasicMaterial({ color: 0xff2222, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    )
    ring.rotation.x = Math.PI / 2
    group.add(ring)
  }

  const light = new THREE.PointLight(color, 0.6, 3)
  group.add(light)
  group.userData = { uavId: uav.id, isFriendly, color }
  return group
}

// ─── Ghost plane (Kalman predicted) ──────────────────────────────────────────
function buildGhostMesh(color: number): THREE.Group {
  const group = new THREE.Group()
  const mat = new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.3 })
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.09, 0.16), mat))
  group.add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.65), mat.clone()))
  group.add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8),
    new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.12 })))
  group.userData = { isGhost: true }
  return group
}

// ─── Dubins flight tunnel ─────────────────────────────────────────────────────
function buildFlightTunnel(uav: UAV, syncOffsetMs: number): THREE.Group {
  const group = new THREE.Group()
  const headingRad = (uav.heading_deg * Math.PI) / 180
  const pos = latLonToWorld(uav.latitude, uav.longitude, uav.altitude_m)

  // Dubins arc: blend arc + straight
  const points: THREE.Vector3[] = []
  const N = 40
  for (let i = 0; i <= N; i++) {
    const t = i / N
    const arcAngle = headingRad + t * 0.35
    const dist = t * 5.5
    points.push(new THREE.Vector3(
      pos.x + Math.sin(arcAngle) * dist,
      pos.y + Math.sin(t * Math.PI) * 0.25,
      pos.z - Math.cos(arcAngle) * dist,
    ))
  }

  // Animated ring offset based on server timestamp sync
  const animOffset = (syncOffsetMs % 800) / 800

  for (let i = 1; i <= 8; i++) {
    const frac = ((i / 8) + animOffset) % 1
    const idx = Math.floor(frac * N)
    const pt = points[Math.min(idx, points.length - 1)]
    const nextPt = points[Math.min(idx + 1, points.length - 1)]
    const dir = new THREE.Vector3().subVectors(nextPt, pt).normalize()
    if (dir.length() < 0.001) continue

    const radius = 0.26 + i * 0.032
    const opacity = 0.65 - i * 0.06

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.025, radius, 32),
      new THREE.MeshBasicMaterial({ color: 0x00eaff, side: THREE.DoubleSide, transparent: true, opacity })
    )
    ring.position.copy(pt)
    const q = new THREE.Quaternion()
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir)
    ring.setRotationFromQuaternion(q)
    group.add(ring)
  }

  // Path line
  group.add(new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color: 0x00eaff, transparent: true, opacity: 0.2 })
  ))

  group.userData = { isTunnel: true }
  return group
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function Radar3D() {
  const mountRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const uavMeshesRef = useRef<Map<string, THREE.Group>>(new Map())
  const ghostMeshesRef = useRef<Map<string, THREE.Group>>(new Map())
  const sweepRef = useRef<THREE.Mesh | null>(null)
  const animFrameRef = useRef<number>(0)
  const mouseRef = useRef({ down: false, lx: 0, ly: 0 })
  const camRef = useRef({ theta: 0.5, phi: 0.82, r: 14 })
  const syncOffsetRef = useRef(0)

  const telemetry = useTelemetryStore((s) => s.telemetry)

  // ── Scene init ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const el = mountRef.current
    if (!el) return
    const W = el.clientWidth || 800
    const H = el.clientHeight || 600

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setSize(W, H)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setClearColor(0x000000, 0)
    el.appendChild(renderer.domElement)
    rendererRef.current = renderer

    const scene = new THREE.Scene()
    sceneRef.current = scene

    const camera = new THREE.PerspectiveCamera(60, W / H, 0.1, 500)
    cameraRef.current = camera

    // Lights
    scene.add(new THREE.AmbientLight(0x050505, 1))
    const dir = new THREE.DirectionalLight(0x39ff14, 0.4)
    dir.position.set(5, 10, 5)
    scene.add(dir)
    const ptLight = new THREE.PointLight(0x00eaff, 0.5, 25)
    ptLight.position.set(0, 6, 0)
    scene.add(ptLight)

    // Grid
    scene.add(new THREE.GridHelper(22, 22, 0x1a3a1a, 0x0d1f0d))

    // Concentric rings on floor
    for (const r of [2, 4, 6, 8, 10]) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.025, r, 64),
        new THREE.MeshBasicMaterial({ color: 0x1a3a1a, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
      )
      m.rotation.x = -Math.PI / 2
      m.position.y = 0.01
      scene.add(m)
    }

    // Radar sweep
    const shape = new THREE.Shape()
    shape.moveTo(0, 0)
    const sa = Math.PI / 5
    for (let a = 0; a <= sa; a += sa / 32) shape.lineTo(Math.cos(a) * 11, Math.sin(a) * 11)
    shape.lineTo(0, 0)
    const sweep = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshBasicMaterial({ color: 0x39ff14, transparent: true, opacity: 0.065, side: THREE.DoubleSide })
    )
    sweep.rotation.x = -Math.PI / 2
    sweep.position.y = 0.05
    scene.add(sweep)
    sweepRef.current = sweep

    // Axis lines
    const lm = new THREE.LineBasicMaterial({ color: 0x1a4a1a })
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-11, 0.02, 0), new THREE.Vector3(11, 0.02, 0)]), lm))
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.02, -11), new THREE.Vector3(0, 0.02, 11)]), lm))

    // Mouse orbit
    const onDown = (e: MouseEvent) => { mouseRef.current = { down: true, lx: e.clientX, ly: e.clientY } }
    const onUp = () => { mouseRef.current.down = false }
    const onMove = (e: MouseEvent) => {
      if (!mouseRef.current.down) return
      camRef.current.theta -= (e.clientX - mouseRef.current.lx) * 0.008
      camRef.current.phi = Math.max(0.12, Math.min(1.45, camRef.current.phi + (e.clientY - mouseRef.current.ly) * 0.008))
      mouseRef.current.lx = e.clientX
      mouseRef.current.ly = e.clientY
    }
    const onWheel = (e: WheelEvent) => {
      camRef.current.r = Math.max(3, Math.min(32, camRef.current.r + e.deltaY * 0.02))
    }
    el.addEventListener('mousedown', onDown)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('mousemove', onMove)
    el.addEventListener('wheel', onWheel)

    const onResize = () => {
      const W2 = el.clientWidth; const H2 = el.clientHeight
      camera.aspect = W2 / H2; camera.updateProjectionMatrix()
      renderer.setSize(W2, H2)
    }
    window.addEventListener('resize', onResize)

    // Animate
    let t = 0
    const animate = () => {
      animFrameRef.current = requestAnimationFrame(animate)
      t += 0.016
      if (sweepRef.current) sweepRef.current.rotation.z -= 0.011

      // Zone pulse
      scene.children.forEach((c) => {
        if (c.userData.isZone) {
          c.traverse((child) => {
            if (child instanceof THREE.Mesh && child.userData.pulse) {
              const m = child.material as THREE.MeshBasicMaterial
              m.opacity = 0.35 + Math.sin(t * 3) * 0.25
            }
          })
        }
      })

      // Ghost pulse
      ghostMeshesRef.current.forEach((g) => {
        g.traverse((c) => {
          if (c instanceof THREE.Mesh) {
            const m = c.material as THREE.MeshBasicMaterial
            if (m.wireframe) m.opacity = 0.12 + Math.sin(t * 2.5) * 0.1
          }
        })
      })

      // UAV hover
      uavMeshesRef.current.forEach((mesh) => {
        mesh.position.y = (mesh.userData.baseY ?? 0) + Math.sin(t * 2 + (mesh.userData.phase ?? 0)) * 0.06
      })

      const { theta, phi, r } = camRef.current
      camera.position.set(r * Math.sin(phi) * Math.sin(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.cos(theta))
      camera.lookAt(0, 1, 0)
      renderer.render(scene, camera)
    }
    animate()

    return () => {
      cancelAnimationFrame(animFrameRef.current)
      el.removeEventListener('mousedown', onDown)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('mousemove', onMove)
      el.removeEventListener('wheel', onWheel)
      window.removeEventListener('resize', onResize)
      renderer.dispose()
      if (el.contains(renderer.domElement)) el.removeChild(renderer.domElement)
    }
  }, [])

  // ── Telemetry update ────────────────────────────────────────────────────────
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene || !telemetry) return

    // Sync offset for Dubins tunnel animation
    syncOffsetRef.current = telemetry.server_time_ms - Date.now()

    // Remove old zones & tunnels
    scene.children.filter((c) => c.userData.isZone || c.userData.isTunnel).forEach((c) => scene.remove(c))

    // Add zones
    telemetry.zones.forEach((z) => scene.add(buildZoneCylinder(z)))

    const activeIds = new Set(telemetry.uavs.map((u) => u.id))

    // Prune stale
    uavMeshesRef.current.forEach((m, id) => { if (!activeIds.has(id)) { scene.remove(m); uavMeshesRef.current.delete(id) } })
    ghostMeshesRef.current.forEach((m, id) => { if (!activeIds.has(id)) { scene.remove(m); ghostMeshesRef.current.delete(id) } })

    // Remove old ghost lines
    scene.children.filter((c) => c.name.startsWith('ghostLine-')).forEach((c) => scene.remove(c))

    telemetry.uavs.forEach((uav) => {
      const pos = latLonToWorld(uav.latitude, uav.longitude, uav.altitude_m)
      const isFriendly = uav.team === 'friendly'
      const color = isFriendly ? 0x39ff14 : uav.is_locked ? 0xff2222 : 0x00eaff

      // UAV mesh
      if (!uavMeshesRef.current.has(uav.id)) {
        const m = buildUAVMesh(uav)
        m.userData.phase = Math.random() * Math.PI * 2
        scene.add(m)
        uavMeshesRef.current.set(uav.id, m)
      }
      const mesh = uavMeshesRef.current.get(uav.id)!
      mesh.position.set(pos.x, pos.y, pos.z)
      mesh.userData.baseY = pos.y
      mesh.rotation.y = -((uav.heading_deg * Math.PI) / 180)

      // Update color
      mesh.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          const m = c.material as THREE.MeshStandardMaterial
          if (m.emissive) { m.color.setHex(color); m.emissive.setHex(color) }
        }
      })

      // Altitude drop line
      const old = mesh.getObjectByName('altLine')
      if (old) mesh.remove(old)
      const altLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -pos.y, 0)]),
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.18 })
      )
      altLine.name = 'altLine'
      mesh.add(altLine)

      // Ghost plane (enemy)
      if (!isFriendly && uav.predicted_lat && uav.predicted_lon) {
        const gPos = latLonToWorld(uav.predicted_lat, uav.predicted_lon, uav.predicted_alt || uav.altitude_m)
        if (!ghostMeshesRef.current.has(uav.id)) {
          const g = buildGhostMesh(color)
          scene.add(g)
          ghostMeshesRef.current.set(uav.id, g)
        }
        const ghost = ghostMeshesRef.current.get(uav.id)!
        ghost.position.set(gPos.x, gPos.y, gPos.z)
        ghost.rotation.y = -((uav.heading_deg * Math.PI) / 180)

        // Dashed connector
        const dashLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([pos, gPos]),
          new THREE.LineDashedMaterial({ color, dashSize: 0.14, gapSize: 0.09, transparent: true, opacity: 0.35 })
        )
        dashLine.computeLineDistances()
        dashLine.name = `ghostLine-${uav.id}`
        scene.add(dashLine)
      }

      // Dubins tunnel (friendly) — timestamp-synced
      if (isFriendly) {
        scene.add(buildFlightTunnel(uav, Date.now() + syncOffsetRef.current))
      }
    })
  }, [telemetry])

  const uavs = telemetry?.uavs || []
  const enemies = uavs.filter((u) => u.team === 'enemy')
  const locked = enemies.filter((u) => u.is_locked).length
  const breach = uavs.filter((u) => u.in_restricted_zone).length

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', background: '#020502' }}>
      {/* Corner brackets */}
      {[
        { top: 0, left: 0, borderTop: '1px solid #39FF14', borderLeft: '1px solid #39FF14' },
        { top: 0, right: 0, borderTop: '1px solid #39FF14', borderRight: '1px solid #39FF14' },
        { bottom: 0, left: 0, borderBottom: '1px solid #39FF14', borderLeft: '1px solid #39FF14' },
        { bottom: 0, right: 0, borderBottom: '1px solid #39FF14', borderRight: '1px solid #39FF14' },
      ].map((s, i) => (
        <div key={i} style={{ position: 'absolute', width: 18, height: 18, zIndex: 10, pointerEvents: 'none', ...s }} />
      ))}

      {/* Scanline */}
      <div style={{
        position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 5,
        backgroundImage: 'repeating-linear-gradient(0deg, transparent, transparent 3px, rgba(57,255,20,0.01) 3px, rgba(57,255,20,0.01) 4px)',
      }} />

      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

      {/* Legend */}
      <div style={{ position: 'absolute', bottom: 10, left: 10, zIndex: 20, pointerEvents: 'none' }}>
        {[
          { c: '#39FF14', l: 'DOST İHA' },
          { c: '#00EAFF', l: 'DÜŞMAN İHA' },
          { c: '#FF2222', l: 'KİLİTLENDİ' },
          { c: '#00EAFF', l: 'HAYALET (2s)' },
          { c: '#FF2222', l: 'HAVA SAVUNMA' },
          { c: '#FF8800', l: 'KARIŞTIRMA' },
        ].map(({ c, l }) => (
          <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
            <div style={{ width: 10, height: 2, background: c }} />
            <span style={{ fontSize: 9, color: c, opacity: 0.75, fontFamily: 'Roboto Mono' }}>{l}</span>
          </div>
        ))}
      </div>

      {/* Stats */}
      <div style={{ position: 'absolute', top: 28, right: 10, zIndex: 20, pointerEvents: 'none', textAlign: 'right', fontFamily: 'Roboto Mono' }}>
        <div style={{ fontSize: 10, color: '#39FF14' }}>DOST: {uavs.filter((u) => u.team === 'friendly').length}</div>
        <div style={{ fontSize: 10, color: '#00EAFF' }}>DÜŞMAN: {enemies.length}</div>
        {locked > 0 && <div style={{ fontSize: 10, color: '#FF2222', fontWeight: 700 }}>KİLİTLİ: {locked}</div>}
        {breach > 0 && <div style={{ fontSize: 10, color: '#FF2222', fontWeight: 700, animation: 'pulse 0.5s infinite' }}>İHLAL: {breach}</div>}
      </div>

      {/* Controls hint */}
      <div style={{ position: 'absolute', bottom: 10, right: 10, zIndex: 20, pointerEvents: 'none', textAlign: 'right', fontFamily: 'Roboto Mono' }}>
        <div style={{ fontSize: 9, color: '#2a3a2a' }}>Sürükle: Döndür</div>
        <div style={{ fontSize: 9, color: '#2a3a2a' }}>Scroll: Zoom</div>
      </div>
    </div>
  )
}
