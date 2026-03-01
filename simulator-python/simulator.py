"""
AYDAKAR - AI Tactical Simulator
Generates realistic UAV telemetry data and AI lock-on scenarios
Connects to Go backend via WebSocket
"""

import asyncio
import json
import math
import random
import time
import websockets
import logging
from dataclasses import dataclass, asdict
from typing import List, Optional

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s.%(msecs)03d [%(levelname)s] %(message)s',
    datefmt='%H:%M:%S'
)
logger = logging.getLogger("AYDAKAR-SIM")

BACKEND_WS_URL = "ws://localhost:8080/ws"
UPDATE_INTERVAL = 0.2  # 5 Hz


@dataclass
class UAVState:
    id: str
    team: str
    latitude: float
    longitude: float
    altitude_m: float
    speed_kmh: float
    heading_deg: float
    battery_pct: float
    mode: str
    is_locked: bool
    vulnerability_score: float
    roll_deg: float
    pitch_deg: float
    yaw_deg: float


@dataclass
class Zone:
    id: str
    type: str
    latitude: float
    longitude: float
    radius_m: float
    altitude_m: float
    active: bool


class AITacticalEngine:
    """Simulates AI-driven tactical decisions and threat assessment"""

    def __init__(self):
        self.lock_on_probability = {}
        self.threat_vectors = {}
        self.engagement_history = []

    def calculate_lock_on(self, uav: UAVState, friendly: UAVState) -> float:
        """Calculate probability of AI lock-on based on tactical factors"""
        distance = self._haversine(
            friendly.latitude, friendly.longitude,
            uav.latitude, uav.longitude
        )

        # Base probability decreases with distance
        base_prob = max(0, 1.0 - (distance / 2000.0))

        # Altitude factor - lower altitude = easier target
        alt_factor = 1.0 - (uav.altitude_m / 500.0) * 0.3

        # Speed factor - higher speed = harder target
        speed_factor = 1.0 - (uav.speed_kmh / 150.0) * 0.2

        # Mode factor - manual mode = harder to predict
        mode_factor = 0.8 if uav.mode == "manual" else 1.0

        probability = base_prob * alt_factor * speed_factor * mode_factor
        return max(0.0, min(1.0, probability))

    def calculate_vulnerability(self, uav: UAVState, zones: List[Zone]) -> float:
        """Multi-factor vulnerability assessment"""
        score = 0.0

        # Altitude vulnerability
        if uav.altitude_m < 80:
            score += 0.35
        elif uav.altitude_m < 150:
            score += 0.20
        elif uav.altitude_m < 250:
            score += 0.10

        # Battery vulnerability
        if uav.battery_pct < 20:
            score += 0.40
        elif uav.battery_pct < 40:
            score += 0.25
        elif uav.battery_pct < 60:
            score += 0.10

        # Speed vulnerability
        if uav.speed_kmh < 40:
            score += 0.20
        elif uav.speed_kmh > 90:
            score -= 0.10

        # Mode vulnerability
        if uav.mode == "manual":
            score += 0.15

        # Zone proximity vulnerability
        for zone in zones:
            if zone.active:
                dist = self._haversine(
                    uav.latitude, uav.longitude,
                    zone.latitude, zone.longitude
                )
                if dist < zone.radius_m:
                    if zone.type == "jamming":
                        score += 0.30
                    elif zone.type == "air_defense":
                        score += 0.25

        return max(0.0, min(1.0, score))

    def _haversine(self, lat1, lon1, lat2, lon2) -> float:
        """Calculate distance in meters between two coordinates"""
        R = 6371000
        phi1, phi2 = math.radians(lat1), math.radians(lat2)
        dphi = math.radians(lat2 - lat1)
        dlambda = math.radians(lon2 - lon1)
        a = math.sin(dphi/2)**2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda/2)**2
        return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


class UAVSimulator:
    """Main UAV flight simulator with realistic physics"""

    def __init__(self):
        self.ai_engine = AITacticalEngine()
        self.t = 0.0
        self.uavs: List[UAVState] = self._init_uavs()
        self.zones: List[Zone] = self._init_zones()

    def _init_uavs(self) -> List[UAVState]:
        return [
            UAVState(
                id="AYDAKAR-01",
                team="friendly",
                latitude=39.9334,
                longitude=32.8597,
                altitude_m=120.0,
                speed_kmh=65.0,
                heading_deg=45.0,
                battery_pct=87.5,
                mode="autonomous",
                is_locked=False,
                vulnerability_score=0.0,
                roll_deg=0.0,
                pitch_deg=0.0,
                yaw_deg=45.0,
            ),
            UAVState(
                id="ENEMY-01",
                team="enemy",
                latitude=39.9600,
                longitude=32.8900,
                altitude_m=95.0,
                speed_kmh=72.0,
                heading_deg=225.0,
                battery_pct=65.0,
                mode="autonomous",
                is_locked=False,
                vulnerability_score=0.0,
                roll_deg=0.0,
                pitch_deg=0.0,
                yaw_deg=225.0,
            ),
            UAVState(
                id="ENEMY-02",
                team="enemy",
                latitude=39.9050,
                longitude=32.8200,
                altitude_m=140.0,
                speed_kmh=55.0,
                heading_deg=180.0,
                battery_pct=43.0,
                mode="manual",
                is_locked=False,
                vulnerability_score=0.0,
                roll_deg=0.0,
                pitch_deg=0.0,
                yaw_deg=180.0,
            ),
            UAVState(
                id="ENEMY-03",
                team="enemy",
                latitude=39.9400,
                longitude=32.8100,
                altitude_m=80.0,
                speed_kmh=88.0,
                heading_deg=90.0,
                battery_pct=78.0,
                mode="autonomous",
                is_locked=False,
                vulnerability_score=0.0,
                roll_deg=0.0,
                pitch_deg=0.0,
                yaw_deg=90.0,
            ),
        ]

    def _init_zones(self) -> List[Zone]:
        return [
            Zone(
                id="ZONE-AD-01",
                type="air_defense",
                latitude=39.9500,
                longitude=32.8800,
                radius_m=500.0,
                altitude_m=300.0,
                active=True,
            ),
            Zone(
                id="ZONE-JAM-01",
                type="jamming",
                latitude=39.9100,
                longitude=32.8300,
                radius_m=350.0,
                altitude_m=250.0,
                active=True,
            ),
        ]

    def update(self, dt: float):
        """Update all UAV states with realistic physics"""
        self.t += dt

        friendly = next((u for u in self.uavs if u.team == "friendly"), None)

        for uav in self.uavs:
            self._update_position(uav, dt)
            self._update_attitude(uav)
            self._update_battery(uav, dt)

            # AI vulnerability assessment
            uav.vulnerability_score = self.ai_engine.calculate_vulnerability(uav, self.zones)

            # AI lock-on for enemies
            if uav.team == "enemy" and friendly:
                lock_prob = self.ai_engine.calculate_lock_on(uav, friendly)
                uav.is_locked = random.random() < lock_prob * 0.3

    def _update_position(self, uav: UAVState, dt: float):
        """Update UAV position with realistic flight dynamics"""
        # Add slight heading variation for realistic flight path
        heading_noise = (random.random() - 0.5) * 4.0
        uav.heading_deg = (uav.heading_deg + heading_noise) % 360

        heading_rad = math.radians(uav.heading_deg)
        speed_ms = uav.speed_kmh / 3.6

        lat_delta = (speed_ms * dt * math.cos(heading_rad)) / 111320.0
        lon_delta = (speed_ms * dt * math.sin(heading_rad)) / (
            111320.0 * math.cos(math.radians(uav.latitude))
        )

        uav.latitude += lat_delta
        uav.longitude += lon_delta

        # Altitude oscillation with sinusoidal component
        alt_change = math.sin(self.t * 0.5) * 1.5 + (random.random() - 0.5) * 2.0
        uav.altitude_m = max(50, min(350, uav.altitude_m + alt_change * dt))

        # Speed variation
        speed_change = (random.random() - 0.5) * 5.0
        uav.speed_kmh = max(30, min(120, uav.speed_kmh + speed_change * dt))

    def _update_attitude(self, uav: UAVState):
        """Simulate realistic attitude changes"""
        uav.roll_deg = math.sin(self.t * 0.7) * 12.0 + (random.random() - 0.5) * 3.0
        uav.pitch_deg = math.cos(self.t * 0.5) * 6.0 + (random.random() - 0.5) * 2.0
        uav.yaw_deg = uav.heading_deg

    def _update_battery(self, uav: UAVState, dt: float):
        """Simulate battery consumption"""
        if uav.team == "friendly":
            drain_rate = 0.005 * (uav.speed_kmh / 60.0)
            uav.battery_pct = max(0, uav.battery_pct - drain_rate * dt)

    def get_telemetry_payload(self) -> dict:
        """Generate complete telemetry payload"""
        now_ms = int(time.time() * 1000)
        return {
            "type": "telemetry",
            "timestamp_ms": now_ms,
            "server_time_ms": now_ms,
            "source": "python_simulator",
            "uavs": [asdict(u) for u in self.uavs],
            "zones": [asdict(z) for z in self.zones],
        }


async def run_simulator():
    """Main simulator loop with WebSocket connection"""
    simulator = UAVSimulator()
    logger.info("╔══════════════════════════════════════╗")
    logger.info("║   AYDAKAR Python AI Simulator        ║")
    logger.info("║   TEKNOFEST 2025 - Tactical AI       ║")
    logger.info("╚══════════════════════════════════════╝")

    reconnect_delay = 1.0

    while True:
        try:
            logger.info(f"Connecting to {BACKEND_WS_URL}...")
            async with websockets.connect(BACKEND_WS_URL) as ws:
                logger.info("Connected to backend WebSocket")
                reconnect_delay = 1.0

                while True:
                    start = time.time()
                    simulator.update(UPDATE_INTERVAL)
                    payload = simulator.get_telemetry_payload()

                    await ws.send(json.dumps(payload))

                    elapsed = time.time() - start
                    sleep_time = max(0, UPDATE_INTERVAL - elapsed)
                    await asyncio.sleep(sleep_time)

        except websockets.exceptions.ConnectionClosed:
            logger.warning("Connection closed. Reconnecting...")
        except ConnectionRefusedError:
            logger.warning(f"Backend not available. Retrying in {reconnect_delay}s...")
            await asyncio.sleep(reconnect_delay)
            reconnect_delay = min(reconnect_delay * 2, 30.0)
        except Exception as e:
            logger.error(f"Simulator error: {e}")
            await asyncio.sleep(reconnect_delay)


if __name__ == "__main__":
    asyncio.run(run_simulator())
