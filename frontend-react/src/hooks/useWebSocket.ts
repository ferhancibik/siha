import { useEffect, useRef, useCallback } from 'react'
import { useTelemetryStore } from '../store/telemetryStore'

const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:8080/ws'
const RECONNECT_BASE_MS = 1500
const MAX_RECONNECT_MS = 20000
const HEARTBEAT_INTERVAL_MS = 300  // send heartbeat every 300ms
const WATCHDOG_TIMEOUT_MS = 500    // warn if service silent > 500ms

export function useWebSocket() {
  const wsRef = useRef<WebSocket | null>(null)
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const watchdogTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const reconnectDelayRef = useRef(RECONNECT_BASE_MS)
  const mountedRef = useRef(true)
  const lastBackendBeatRef = useRef(Date.now())
  const serviceAlertedRef = useRef<Set<string>>(new Set())

  const { setTelemetry, setConnectionStatus, addCommandLog, addAlert, setLockStatus } = useTelemetryStore()

  const stopTimers = useCallback(() => {
    if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current)
    if (watchdogTimerRef.current) clearInterval(watchdogTimerRef.current)
  }, [])

  const startHeartbeat = useCallback((ws: WebSocket) => {
    stopTimers()

    // Send heartbeat to backend
    heartbeatTimerRef.current = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'heartbeat',
          service: 'react-frontend',
          timestamp_ms: Date.now(),
        }))
      }
    }, HEARTBEAT_INTERVAL_MS)

    // Watchdog: check if backend is responding
    watchdogTimerRef.current = setInterval(() => {
      const age = Date.now() - lastBackendBeatRef.current
      if (age > WATCHDOG_TIMEOUT_MS) {
        if (!serviceAlertedRef.current.has('go-backend')) {
          serviceAlertedRef.current.add('go-backend')
          addAlert('KRİTİK HATA: GO-BACKEND SERVİSİ YENİDEN BAŞLATILIYOR', 'critical')
          useTelemetryStore.getState().setConnectionStatus('error')
        }
      } else {
        serviceAlertedRef.current.delete('go-backend')
      }
    }, 500)
  }, [stopTimers, addAlert])

  const connect = useCallback(() => {
    if (!mountedRef.current) return
    if (wsRef.current?.readyState === WebSocket.OPEN) return

    setConnectionStatus('connecting')
    const ws = new WebSocket(WS_URL)
    wsRef.current = ws

    ws.onopen = () => {
      if (!mountedRef.current) return
      setConnectionStatus('connected')
      reconnectDelayRef.current = RECONNECT_BASE_MS
      lastBackendBeatRef.current = Date.now()
      addAlert('BAĞLANTI KURULDU — Backend WebSocket aktif', 'info')
      startHeartbeat(ws)
    }

    ws.onmessage = (event) => {
      if (!mountedRef.current) return
      try {
        const data = JSON.parse(event.data)
        lastBackendBeatRef.current = Date.now()

        if (data.type === 'lock_status') {
          setLockStatus(data)
          if (data.state === 'locked') {
            addAlert('🎯 BAŞARILI KİLİTLENME — Vuruş paketi gönderildi', 'critical')
          }
          return
        }

        if (data.type === 'telemetry') {
          setTelemetry(data)

          // Check watchdog from server
          if (data.watchdog) {
            for (const [svc, info] of Object.entries(data.watchdog as Record<string, { healthy: boolean; age_ms: number }>)) {
              if (!info.healthy) {
                if (!serviceAlertedRef.current.has(svc)) {
                  serviceAlertedRef.current.add(svc)
                  addAlert(`KRİTİK HATA: ${svc.toUpperCase()} SERVİSİ YENİDEN BAŞLATILIYOR`, 'critical')
                }
              } else {
                serviceAlertedRef.current.delete(svc)
              }
            }
          }

          // Zone breach alert
          const breach = data.uavs?.some((u: { team: string; in_restricted_zone: boolean }) => u.team === 'friendly' && u.in_restricted_zone)
          if (breach) {
            if (!serviceAlertedRef.current.has('zone-breach')) {
              serviceAlertedRef.current.add('zone-breach')
              addAlert('⚠ SAHA İHLALİ — DOST İHA YASAKLI BÖLGEDE', 'critical')
            }
          } else {
            serviceAlertedRef.current.delete('zone-breach')
          }

        } else if (data.type === 'command_ack') {
          addCommandLog({
            id: `cmd-${Date.now()}`,
            command: data.command,
            status: data.status,
            time_ms: data.time_ms,
          })
          addAlert(`KOMUT ONAYLANDI: ${data.command}`, 'info')

        } else if (data.type === 'zone_ack') {
          addAlert(`BÖLGE ${data.action === 'added' ? 'EKLENDİ' : 'SİLİNDİ'}`, 'info')
        }
      } catch (e) {
        console.error('[WS] Parse error:', e)
      }
    }

    ws.onerror = () => {
      if (!mountedRef.current) return
      setConnectionStatus('error')
    }

    ws.onclose = () => {
      if (!mountedRef.current) return
      setConnectionStatus('disconnected')
      wsRef.current = null
      stopTimers()

      reconnectTimerRef.current = setTimeout(() => {
        reconnectDelayRef.current = Math.min(reconnectDelayRef.current * 1.5, MAX_RECONNECT_MS)
        connect()
      }, reconnectDelayRef.current)
    }
  }, [setTelemetry, setConnectionStatus, addCommandLog, addAlert, startHeartbeat, stopTimers, setLockStatus])

  const sendCommand = useCallback((command: string, uavId?: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'command', command, uav_id: uavId || 'AYDAKAR-01' }))
    } else {
      addAlert('HATA: Komut gönderilemedi — Bağlantı yok', 'warn')
    }
  }, [addAlert])

  const sendZoneCommand = useCallback((payload: object) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload))
    } else {
      addAlert('HATA: Bölge komutu gönderilemedi', 'warn')
    }
  }, [addAlert])

  useEffect(() => {
    mountedRef.current = true
    connect()
    return () => {
      mountedRef.current = false
      stopTimers()
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current)
      wsRef.current?.close()
    }
  }, [connect, stopTimers])

  return { sendCommand, sendZoneCommand }
}
