import { create } from 'zustand'

export interface UAV {
  id: string
  team: 'friendly' | 'enemy'
  latitude: number
  longitude: number
  altitude_m: number
  speed_kmh: number
  heading_deg: number
  battery_pct: number
  mode: 'autonomous' | 'manual'
  is_locked: boolean
  vulnerability_score: number
  roll_deg: number
  pitch_deg: number
  yaw_deg: number
  // Kalman ghost plane
  predicted_lat: number
  predicted_lon: number
  predicted_alt: number
  // Zone breach
  in_restricted_zone: boolean
}

export interface Zone {
  id: string
  type: 'air_defense' | 'jamming'
  latitude: number
  longitude: number
  radius_m: number
  altitude_m: number
  active: boolean
  label: string
}

export interface TelemetryData {
  type: string
  timestamp_ms: number
  server_time_ms: number
  uavs: UAV[]
  zones: Zone[]
  watchdog?: Record<string, { last_beat_ms: number; age_ms: number; healthy: boolean }>
}

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error'

export interface LockStatus {
  state: 'idle' | 'tracking' | 'locked'
  progress: number
  countdown_sec: number
  tracking_sec: number
  overlap_ratio: number
  obj_size_ratio: number
  target_x: number
  target_y: number
  target_w: number
  target_h: number
  frame_w: number
  frame_h: number
  timestamp_ms: number
  server_time_ms: number
}

export interface ServiceHealth {
  name: string
  healthy: boolean
  age_ms: number
}

interface CommandLog {
  id: string
  command: string
  status: string
  time_ms: number
}

interface TelemetryStore {
  telemetry: TelemetryData | null
  connectionStatus: ConnectionStatus
  lastUpdateMs: number
  updateHz: number
  commandLogs: CommandLog[]
  selectedUAVId: string | null
  alertMessages: { id: string; msg: string; level: 'info' | 'warn' | 'critical' }[]
  zoneBreachActive: boolean
  serviceHealth: ServiceHealth[]
  lockStatus: LockStatus | null

  setTelemetry: (data: TelemetryData) => void
  setConnectionStatus: (status: ConnectionStatus) => void
  addCommandLog: (log: CommandLog) => void
  setSelectedUAV: (id: string | null) => void
  addAlert: (msg: string, level?: 'info' | 'warn' | 'critical') => void
  clearAlerts: () => void
  setZoneBreach: (active: boolean) => void
  setServiceHealth: (health: ServiceHealth[]) => void
  setLockStatus: (lock: LockStatus) => void
}

export const useTelemetryStore = create<TelemetryStore>((set, get) => ({
  telemetry: null,
  connectionStatus: 'connecting',
  lastUpdateMs: 0,
  updateHz: 0,
  commandLogs: [],
  selectedUAVId: null,
  alertMessages: [],
  zoneBreachActive: false,
  serviceHealth: [],
  lockStatus: null,

  setTelemetry: (data) => {
    const prev = get().lastUpdateMs
    const now = Date.now()
    const hz = prev > 0 ? Math.min(99, Math.round(1000 / Math.max(1, now - prev))) : 0

    // Check zone breaches
    const breach = data.uavs.some((u) => u.team === 'friendly' && u.in_restricted_zone)

    // Parse watchdog
    const health: ServiceHealth[] = []
    if (data.watchdog) {
      for (const [name, info] of Object.entries(data.watchdog)) {
        health.push({ name, healthy: info.healthy, age_ms: info.age_ms })
      }
    }

    set({
      telemetry: data,
      lastUpdateMs: now,
      updateHz: hz,
      zoneBreachActive: breach,
      serviceHealth: health,
    })
  },

  setConnectionStatus: (status) => set({ connectionStatus: status }),

  addCommandLog: (log) =>
    set((state) => ({
      commandLogs: [log, ...state.commandLogs].slice(0, 50),
    })),

  setSelectedUAV: (id) => set({ selectedUAVId: id }),

  addAlert: (msg, level = 'info') =>
    set((state) => ({
      alertMessages: [
        { id: `${Date.now()}-${Math.random()}`, msg, level },
        ...state.alertMessages,
      ].slice(0, 20),
    })),

  clearAlerts: () => set({ alertMessages: [] }),
  setZoneBreach: (active) => set({ zoneBreachActive: active }),
  setServiceHealth: (health) => set({ serviceHealth: health }),
  setLockStatus: (lock) => set({ lockStatus: lock }),
}))
