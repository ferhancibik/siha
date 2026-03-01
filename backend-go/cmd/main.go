package main

import (
	"encoding/json"
	"fmt"
	"log"
	"math"
	"math/rand"
	"net/http"
	"sync"
	"time"

	"aydakar/backend/internal/hub"
	"aydakar/backend/internal/models"

	"github.com/gorilla/websocket"
	"github.com/rs/cors"
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 4096,
	CheckOrigin:     func(r *http.Request) bool { return true },
}

// ─── Kalman Filter ────────────────────────────────────────────────────────────

type KalmanState struct {
	lat, lon, alt float64
	vLat, vLon, vAlt float64
	p [6][6]float64
}

func newKalman(lat, lon, alt float64) *KalmanState {
	k := &KalmanState{lat: lat, lon: lon, alt: alt}
	for i := range k.p {
		k.p[i][i] = 1.0
	}
	return k
}

func (k *KalmanState) predict(dt float64) {
	k.lat += k.vLat * dt
	k.lon += k.vLon * dt
	k.alt += k.vAlt * dt
	q := 0.01
	for i := range k.p {
		k.p[i][i] += q
	}
}

func (k *KalmanState) update(lat, lon, alt float64) {
	r := 0.1
	for i, obs := range []float64{lat, lon, alt} {
		states := []float64{k.lat, k.lon, k.alt}
		innov := obs - states[i]
		s := k.p[i][i] + r
		kg := k.p[i][i] / s
		states[i] += kg * innov
		k.p[i][i] *= (1 - kg)
		switch i {
		case 0:
			k.lat = states[i]
		case 1:
			k.lon = states[i]
		case 2:
			k.alt = states[i]
		}
		// update velocity estimate
		vStates := []float64{k.vLat, k.vLon, k.vAlt}
		vStates[i] += kg * innov / 0.2
		switch i {
		case 0:
			k.vLat = vStates[i]
		case 1:
			k.vLon = vStates[i]
		case 2:
			k.vAlt = vStates[i]
		}
	}
}

func (k *KalmanState) futurePos(dt float64) (float64, float64, float64) {
	return k.lat + k.vLat*dt, k.lon + k.vLon*dt, k.alt + k.vAlt*dt
}

// ─── Vulnerability Calculator ─────────────────────────────────────────────────

func calcVulnerability(enemy, friendly *models.UAV) float64 {
	score := 0.0

	// Distance factor
	dist := haversine(friendly.Latitude, friendly.Longitude, enemy.Latitude, enemy.Longitude)
	if dist < 500 {
		score += 35.0
	} else if dist < 1000 {
		score += 20.0
	} else if dist < 2000 {
		score += 10.0
	}

	// Altitude difference: lower enemy = more vulnerable
	altDiff := friendly.AltitudeM - enemy.AltitudeM
	if altDiff > 50 {
		score += 20.0
	} else if altDiff > 0 {
		score += 10.0
	} else {
		score -= 10.0
	}

	// Approach angle: enemy heading toward friendly = more vulnerable
	bearingToFriendly := bearing(enemy.Latitude, enemy.Longitude, friendly.Latitude, friendly.Longitude)
	angleDiff := math.Abs(enemy.HeadingDeg - bearingToFriendly)
	if angleDiff > 180 {
		angleDiff = 360 - angleDiff
	}
	if angleDiff < 30 {
		score += 25.0 // heading straight at us
	} else if angleDiff < 60 {
		score += 15.0
	} else if angleDiff > 150 {
		score -= 10.0 // flying away
	}

	// Speed: slower = easier target
	if enemy.SpeedKmh < 40 {
		score += 15.0
	} else if enemy.SpeedKmh < 70 {
		score += 8.0
	} else if enemy.SpeedKmh > 100 {
		score -= 8.0
	}

	// Battery
	if enemy.BatteryPct < 25 {
		score += 10.0
	}

	// Mode
	if enemy.Mode == "manual" {
		score += 5.0
	}

	return math.Max(0, math.Min(100, score))
}

func haversine(lat1, lon1, lat2, lon2 float64) float64 {
	R := 6371000.0
	phi1 := lat1 * math.Pi / 180
	phi2 := lat2 * math.Pi / 180
	dphi := (lat2 - lat1) * math.Pi / 180
	dlambda := (lon2 - lon1) * math.Pi / 180
	a := math.Sin(dphi/2)*math.Sin(dphi/2) +
		math.Cos(phi1)*math.Cos(phi2)*math.Sin(dlambda/2)*math.Sin(dlambda/2)
	return R * 2 * math.Atan2(math.Sqrt(a), math.Sqrt(1-a))
}

func bearing(lat1, lon1, lat2, lon2 float64) float64 {
	dLon := (lon2 - lon1) * math.Pi / 180
	lat1R := lat1 * math.Pi / 180
	lat2R := lat2 * math.Pi / 180
	y := math.Sin(dLon) * math.Cos(lat2R)
	x := math.Cos(lat1R)*math.Sin(lat2R) - math.Sin(lat1R)*math.Cos(lat2R)*math.Cos(dLon)
	b := math.Atan2(y, x) * 180 / math.Pi
	return math.Mod(b+360, 360)
}

func inZone(uav *models.UAV, zone *models.Zone) bool {
	if !zone.Active {
		return false
	}
	dist := haversine(uav.Latitude, uav.Longitude, zone.Latitude, zone.Longitude)
	return dist <= zone.RadiusM && uav.AltitudeM <= zone.AltitudeM
}

// ─── Telemetry Engine ─────────────────────────────────────────────────────────

type TelemetryEngine struct {
	mu      sync.RWMutex
	state   models.TelemetryData
	kalman  map[string]*KalmanState
	zoneIDX int
}

func NewTelemetryEngine() *TelemetryEngine {
	e := &TelemetryEngine{
		kalman: make(map[string]*KalmanState),
	}
	e.state = models.TelemetryData{
		Type: "telemetry",
		UAVs: []models.UAV{
			{
				ID: "AYDAKAR-01", Team: "friendly",
				Latitude: 39.9334, Longitude: 32.8597,
				AltitudeM: 120, SpeedKmh: 65, HeadingDeg: 45,
				BatteryPct: 87.5, Mode: "autonomous",
			},
			{
				ID: "ENEMY-01", Team: "enemy",
				Latitude: 39.9600, Longitude: 32.8900,
				AltitudeM: 95, SpeedKmh: 72, HeadingDeg: 225,
				BatteryPct: 65, Mode: "autonomous",
			},
			{
				ID: "ENEMY-02", Team: "enemy",
				Latitude: 39.9050, Longitude: 32.8200,
				AltitudeM: 140, SpeedKmh: 55, HeadingDeg: 180,
				BatteryPct: 43, Mode: "manual",
			},
			{
				ID: "ENEMY-03", Team: "enemy",
				Latitude: 39.9400, Longitude: 32.8100,
				AltitudeM: 80, SpeedKmh: 88, HeadingDeg: 90,
				BatteryPct: 78, Mode: "autonomous",
			},
		},
		Zones: []models.Zone{
			{
				ID: "ZONE-AD-01", Type: "air_defense",
				Latitude: 39.9500, Longitude: 32.8800,
				RadiusM: 500, AltitudeM: 300, Active: true,
				Label: "Hava Savunma Alpha",
			},
			{
				ID: "ZONE-JAM-01", Type: "jamming",
				Latitude: 39.9100, Longitude: 32.8300,
				RadiusM: 350, AltitudeM: 250, Active: true,
				Label: "Sinyal Karistirma Bravo",
			},
		},
	}
	// init Kalman for each UAV
	for _, u := range e.state.UAVs {
		e.kalman[u.ID] = newKalman(u.Latitude, u.Longitude, u.AltitudeM)
	}
	e.zoneIDX = 3
	return e
}

func (e *TelemetryEngine) Update() {
	e.mu.Lock()
	defer e.mu.Unlock()

	now := time.Now()
	e.state.TimestampMs = now.UnixMilli()
	e.state.ServerTimeMs = now.UnixMilli()

	dt := 0.2
	friendly := func() *models.UAV {
		for i := range e.state.UAVs {
			if e.state.UAVs[i].Team == "friendly" {
				return &e.state.UAVs[i]
			}
		}
		return nil
	}()

	for i := range e.state.UAVs {
		u := &e.state.UAVs[i]

		// Movement
		headRad := u.HeadingDeg * math.Pi / 180
		speedMs := u.SpeedKmh / 3.6
		u.Latitude += (speedMs * dt * math.Cos(headRad)) / 111320.0
		u.Longitude += (speedMs * dt * math.Sin(headRad)) / (111320.0 * math.Cos(u.Latitude*math.Pi/180))
		u.AltitudeM = math.Max(50, math.Min(350, u.AltitudeM+(rand.Float64()-0.5)*2))
		u.SpeedKmh = math.Max(30, math.Min(120, u.SpeedKmh+(rand.Float64()-0.5)*3))
		u.HeadingDeg = math.Mod(u.HeadingDeg+(rand.Float64()-0.5)*4+360, 360)

		// Attitude
		t := float64(now.UnixMilli()) / 1000.0
		u.RollDeg = math.Sin(t*0.7) * 12
		u.PitchDeg = math.Cos(t*0.5) * 6
		u.YawDeg = u.HeadingDeg

		// Battery drain (friendly only)
		if u.Team == "friendly" {
			u.BatteryPct = math.Max(0, u.BatteryPct-0.001)
		}

		// Kalman update + predict 2s ahead
		if k, ok := e.kalman[u.ID]; ok {
			k.predict(dt)
			k.update(u.Latitude, u.Longitude, u.AltitudeM)
			u.PredictedLat, u.PredictedLon, u.PredictedAlt = k.futurePos(2.0)
		}

		// Vulnerability (enemy vs friendly)
		if u.Team == "enemy" && friendly != nil {
			u.VulnerabilityScore = calcVulnerability(u, friendly)
			u.IsLocked = rand.Float64() > 0.75
		}

		// Zone breach check
		u.InRestrictedZone = false
		for _, z := range e.state.Zones {
			if inZone(u, &z) {
				u.InRestrictedZone = true
				break
			}
		}
	}
}

func (e *TelemetryEngine) GetState() models.TelemetryData {
	e.mu.RLock()
	defer e.mu.RUnlock()
	return e.state
}

func (e *TelemetryEngine) ApplyCommand(cmd models.CommandMessage) {
	e.mu.Lock()
	defer e.mu.Unlock()
	for i := range e.state.UAVs {
		if e.state.UAVs[i].Team == "friendly" {
			switch cmd.Command {
			case "RTL":
				e.state.UAVs[i].Mode = "autonomous"
				e.state.UAVs[i].HeadingDeg = 225
			case "EMERGENCY_LAND":
				e.state.UAVs[i].SpeedKmh = 15
				e.state.UAVs[i].AltitudeM = 10
			case "KILL_SWITCH":
				e.state.UAVs[i].SpeedKmh = 0
			case "MODE_TOGGLE":
				if e.state.UAVs[i].Mode == "autonomous" {
					e.state.UAVs[i].Mode = "manual"
				} else {
					e.state.UAVs[i].Mode = "autonomous"
				}
			}
		}
	}
}

func (e *TelemetryEngine) AddZone(zc models.ZoneCommand) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.zoneIDX++
	z := models.Zone{
		ID:        fmt.Sprintf("ZONE-%s-%02d", zc.ZoneType, e.zoneIDX),
		Type:      zc.ZoneType,
		Latitude:  zc.Latitude,
		Longitude: zc.Longitude,
		RadiusM:   zc.RadiusM,
		AltitudeM: zc.AltitudeM,
		Active:    true,
		Label:     zc.Label,
	}
	if z.Type == "" {
		z.Type = "air_defense"
	}
	if z.Label == "" {
		z.Label = fmt.Sprintf("Bolge-%02d", e.zoneIDX)
	}
	e.state.Zones = append(e.state.Zones, z)
	log.Printf("[ZONE] Added: %s at %.4f,%.4f r=%.0fm", z.ID, z.Latitude, z.Longitude, z.RadiusM)
}

func (e *TelemetryEngine) RemoveZone(id string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	zones := e.state.Zones[:0]
	for _, z := range e.state.Zones {
		if z.ID != id {
			zones = append(zones, z)
		}
	}
	e.state.Zones = zones
	log.Printf("[ZONE] Removed: %s", id)
}

// ─── Watchdog ─────────────────────────────────────────────────────────────────

type Watchdog struct {
	mu       sync.RWMutex
	services map[string]int64 // service -> last heartbeat ms
}

func NewWatchdog() *Watchdog {
	return &Watchdog{services: make(map[string]int64)}
}

func (w *Watchdog) Beat(service string) {
	w.mu.Lock()
	w.services[service] = time.Now().UnixMilli()
	w.mu.Unlock()
}

func (w *Watchdog) Status() map[string]interface{} {
	w.mu.RLock()
	defer w.mu.RUnlock()
	now := time.Now().UnixMilli()
	result := make(map[string]interface{})
	for svc, ts := range w.services {
		diff := now - ts
		result[svc] = map[string]interface{}{
			"last_beat_ms": ts,
			"age_ms":       diff,
			"healthy":      diff < 2000,
		}
	}
	return result
}

// ─── Globals ──────────────────────────────────────────────────────────────────

var (
	globalHub    = hub.NewHub()
	telemetryEng = NewTelemetryEngine()
	watchdog     = NewWatchdog()
)

// ─── WebSocket Handler ────────────────────────────────────────────────────────

func serveWs(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("[WS] Upgrade error: %v", err)
		return
	}

	client := &hub.Client{
		ID:   fmt.Sprintf("client-%d", time.Now().UnixNano()),
		Conn: conn,
		Send: make(chan []byte, 512),
	}

	globalHub.Register(client)

	// Send initial state
	initial := telemetryEng.GetState()
	if b, err := json.Marshal(initial); err == nil {
		client.Send <- b
	}

	go client.WritePump()

	// Read pump
	go func() {
		defer func() {
			globalHub.Unregister(client)
			conn.Close()
		}()
		conn.SetReadLimit(1024 * 1024)
		conn.SetReadDeadline(time.Now().Add(120 * time.Second))
		conn.SetPongHandler(func(string) error {
			conn.SetReadDeadline(time.Now().Add(120 * time.Second))
			return nil
		})

		for {
			_, msg, err := conn.ReadMessage()
			if err != nil {
				break
			}

			// Detect message type
			var raw map[string]interface{}
			if err := json.Unmarshal(msg, &raw); err != nil {
				continue
			}

			msgType, _ := raw["type"].(string)

			switch msgType {
			case "command":
				var cmd models.CommandMessage
				if err := json.Unmarshal(msg, &cmd); err == nil {
					telemetryEng.ApplyCommand(cmd)
					ack := map[string]interface{}{
						"type":    "command_ack",
						"command": cmd.Command,
						"status":  "executed",
						"time_ms": time.Now().UnixMilli(),
					}
					globalHub.Broadcast(ack)
				}

			case "add_zone":
				var zc models.ZoneCommand
				if err := json.Unmarshal(msg, &zc); err == nil {
					telemetryEng.AddZone(zc)
					ack := map[string]interface{}{
						"type":    "zone_ack",
						"action":  "added",
						"time_ms": time.Now().UnixMilli(),
					}
					globalHub.Broadcast(ack)
				}

			case "remove_zone":
				var zc models.ZoneCommand
				if err := json.Unmarshal(msg, &zc); err == nil {
					telemetryEng.RemoveZone(zc.ZoneID)
					ack := map[string]interface{}{
						"type":    "zone_ack",
						"action":  "removed",
						"zone_id": zc.ZoneID,
						"time_ms": time.Now().UnixMilli(),
					}
					globalHub.Broadcast(ack)
				}

		case "heartbeat":
			var hb models.HeartbeatMessage
			if err := json.Unmarshal(msg, &hb); err == nil {
				watchdog.Beat(hb.Service)
			}

		case "lock_status":
			// Python OpenCV tracker verisi — tüm clientlara broadcast et
			watchdog.Beat("python-cv")
			var lockPayload map[string]interface{}
			if err := json.Unmarshal(msg, &lockPayload); err == nil {
				lockPayload["server_relay_ms"] = time.Now().UnixMilli()
				globalHub.Broadcast(lockPayload)
			}
		}
		}
	}()
}

func healthHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"status":   "operational",
		"service":  "AYDAKAR Backend",
		"version":  "2.0.0",
		"time_ms":  time.Now().UnixMilli(),
		"watchdog": watchdog.Status(),
	})
}

func main() {
	log.SetFlags(log.Ldate | log.Ltime | log.Lmicroseconds)
	log.Println("╔══════════════════════════════════════════╗")
	log.Println("║  AYDAKAR Tactical Command Center v2.0   ║")
	log.Println("║  TEKNOFEST 2026 - Savasan IHA            ║")
	log.Println("╚══════════════════════════════════════════╝")

	go globalHub.Run()

	// Self heartbeat
	go func() {
		for {
			watchdog.Beat("go-backend")
			time.Sleep(200 * time.Millisecond)
		}
	}()

	// Telemetry broadcast @ 5 Hz
	go func() {
		ticker := time.NewTicker(200 * time.Millisecond)
		defer ticker.Stop()
		for range ticker.C {
			telemetryEng.Update()
			state := telemetryEng.GetState()
			// Attach watchdog status
			payload := map[string]interface{}{
				"type":          "telemetry",
				"timestamp_ms":  state.TimestampMs,
				"server_time_ms": state.ServerTimeMs,
				"uavs":          state.UAVs,
				"zones":         state.Zones,
				"watchdog":      watchdog.Status(),
			}
			globalHub.Broadcast(payload)
		}
	}()

	mux := http.NewServeMux()
	mux.HandleFunc("/ws", serveWs)
	mux.HandleFunc("/health", healthHandler)

	c := cors.New(cors.Options{
		AllowedOrigins: []string{"*"},
		AllowedMethods: []string{"GET", "POST", "OPTIONS"},
		AllowedHeaders: []string{"*"},
	})

	addr := ":8080"
	log.Printf("[SERVER] WebSocket: ws://localhost%s/ws", addr)
	log.Printf("[SERVER] Health:    http://localhost%s/health", addr)

	if err := http.ListenAndServe(addr, c.Handler(mux)); err != nil {
		log.Fatalf("[SERVER] Fatal: %v", err)
	}
}
