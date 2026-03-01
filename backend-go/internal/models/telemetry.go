package models

// TelemetryData is the full outgoing payload
type TelemetryData struct {
	Type       string  `json:"type"`
	TimestampMs int64  `json:"timestamp_ms"`
	ServerTimeMs int64 `json:"server_time_ms"`
	UAVs       []UAV   `json:"uavs"`
	Zones      []Zone  `json:"zones"`
}

// UAV represents one aerial vehicle
type UAV struct {
	ID                 string  `json:"id"`
	Team               string  `json:"team"` // "friendly" | "enemy"
	Latitude           float64 `json:"latitude"`
	Longitude          float64 `json:"longitude"`
	AltitudeM          float64 `json:"altitude_m"`
	SpeedKmh           float64 `json:"speed_kmh"`
	HeadingDeg         float64 `json:"heading_deg"`
	BatteryPct         float64 `json:"battery_pct"`
	Mode               string  `json:"mode"` // "autonomous" | "manual"
	IsLocked           bool    `json:"is_locked"`
	VulnerabilityScore float64 `json:"vulnerability_score"`
	RollDeg            float64 `json:"roll_deg"`
	PitchDeg           float64 `json:"pitch_deg"`
	YawDeg             float64 `json:"yaw_deg"`
	// Kalman predicted future position (2 sec ahead)
	PredictedLat float64 `json:"predicted_lat"`
	PredictedLon float64 `json:"predicted_lon"`
	PredictedAlt float64 `json:"predicted_alt"`
	// Zone breach flag
	InRestrictedZone bool `json:"in_restricted_zone"`
}

// Zone is a restricted airspace cylinder
type Zone struct {
	ID        string  `json:"id"`
	Type      string  `json:"type"` // "air_defense" | "jamming"
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
	RadiusM   float64 `json:"radius_m"`
	AltitudeM float64 `json:"altitude_m"`
	Active    bool    `json:"active"`
	Label     string  `json:"label"`
}

// CommandMessage from frontend
type CommandMessage struct {
	Type    string `json:"type"`
	Command string `json:"command"`
	UAVID   string `json:"uav_id,omitempty"`
}

// ZoneCommand add/remove zone from frontend
type ZoneCommand struct {
	Type      string  `json:"type"` // "add_zone" | "remove_zone"
	ZoneID    string  `json:"zone_id,omitempty"`
	ZoneType  string  `json:"zone_type,omitempty"`
	Latitude  float64 `json:"latitude,omitempty"`
	Longitude float64 `json:"longitude,omitempty"`
	RadiusM   float64 `json:"radius_m,omitempty"`
	AltitudeM float64 `json:"altitude_m,omitempty"`
	Label     string  `json:"label,omitempty"`
}

// HeartbeatMessage for watchdog
type HeartbeatMessage struct {
	Type      string `json:"type"` // "heartbeat"
	Service   string `json:"service"`
	TimestampMs int64 `json:"timestamp_ms"`
}
