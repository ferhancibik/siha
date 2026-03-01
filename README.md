# AYDAKAR — 4D Dijital İkiz Taktik Komuta Merkezi

**TEKNOFEST 2025 | Savaşan İHA Yarışması**

---

## Mimari Genel Bakış

```
┌─────────────────────────────────────────────────────────────┐
│                    AYDAKAR EKOSİSTEMİ                       │
│                                                             │
│  ┌──────────────┐    WebSocket    ┌──────────────────────┐  │
│  │   Python AI  │ ─────────────► │   Go Backend         │  │
│  │   Simulator  │                │   WebSocket Hub       │  │
│  └──────────────┘                │   Telemetry Engine    │  │
│                                  └──────────┬───────────┘  │
│                                             │ WebSocket     │
│                                  ┌──────────▼───────────┐  │
│                                  │   React Frontend      │  │
│                                  │   - 4D Radar (Three)  │  │
│                                  │   - AR HUD Canvas     │  │
│                                  │   - Telemetry Panel   │  │
│                                  │   - FailSafe Controls │  │
│                                  │   - Vuln. Analysis    │  │
│                                  └──────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

## Hızlı Başlangıç

### Docker ile (Önerilen)

```bash
docker-compose up --build
```

Tarayıcıda aç: http://localhost:3000

### Manuel Geliştirme

**Backend (Go):**
```bash
cd backend-go
go mod tidy
go run ./cmd/main.go
```

**Simulator (Python):**
```bash
cd simulator-python
pip install -r requirements.txt
python simulator.py
```

**Frontend (React):**
```bash
cd frontend-react
npm install
cp .env.example .env
npm run dev
```

---

## Özellikler

### 4D Dijital İkiz Radar (Three.js/WebGL)
- Gerçek zamanlı 3B uzay görselleştirmesi
- İHA konum, irtifa ve yön takibi
- Düşman İHA "Hayalet Uçak" ikonları
- Uçuş rotası "Sanal Tünel" halkaları
- Yasaklı bölge 3B silindir görselleştirmesi (Hava Savunma + Sinyal Karıştırma)
- Dönen radar süpürme animasyonu
- İHA uçuş izi takibi

### AR HUD Katmanı (Canvas API)
- Uçuş tüneli halkaları (Flight Tunnel)
- Yapay ufuk (Artificial Horizon) + pitch merdiveni
- Heading bandı (Heading Tape)
- İrtifa bandı (Altitude Tape)
- Hız bandı (Speed Tape)
- Mod göstergesi (Otonom/Manuel)

### Telemetri Paneli
- İrtifa, hız, yön, batarya
- Milisaniye hassasiyetli sunucu saati
- Tutum göstergesi (roll/pitch)
- Pusula gülü
- Anlık güncelleme hızı (Hz)
- Sistem log akışı

### Vurulabilirlik Analizi
- Çok faktörlü AI skoru (irtifa, batarya, hız, mod, bölge yakınlığı)
- Renk kodlu: Yeşil (Kolay) → Sarı (Orta) → Kırmızı (Zor)
- Gerçek zamanlı AI kilitleme simülasyonu
- Tüm İHA'lar için bireysel kart görünümü

### Fail-Safe Kontrol Paneli
- RTL (Return To Launch)
- Otonom İniş (Emergency Land)
- Mod Değiştirme (Otonom ↔ Manuel)
- Acil Kesici (Kill Switch) — onay diyaloğu ile
- Komut geçmişi ve zaman damgası

---

## Teknik Detaylar

| Bileşen | Teknoloji | Port |
|---------|-----------|------|
| Backend | Go 1.21 + gorilla/websocket | 8080 |
| Simulator | Python 3.11 + websockets | — |
| Frontend | React 18 + Vite + Three.js | 3000 |

### WebSocket Mesaj Formatı

**Telemetri (Server → Client):**
```json
{
  "type": "telemetry",
  "timestamp_ms": 1708650000000,
  "server_time_ms": 1708650000000,
  "uavs": [...],
  "zones": [...]
}
```

**Komut (Client → Server):**
```json
{
  "type": "command",
  "command": "RTL",
  "uav_id": "AYDAKAR-01"
}
```

### Güncelleme Hızı
- Backend telemetri döngüsü: **5 Hz (200ms)**
- Şartname gereksinimi: 1-5 Hz ✓
- Sunucu saati hassasiyeti: **milisaniye** ✓

---

## Proje Yapısı

```
aydakar/
├── backend-go/
│   ├── cmd/main.go              # Ana sunucu + telemetri motoru
│   ├── internal/
│   │   ├── hub/hub.go           # WebSocket hub (fan-out)
│   │   └── models/telemetry.go  # Veri modelleri
│   ├── Dockerfile
│   └── go.mod
├── simulator-python/
│   ├── simulator.py             # AI taktik simülatörü
│   ├── requirements.txt
│   └── Dockerfile
├── frontend-react/
│   ├── src/
│   │   ├── components/
│   │   │   ├── Radar3D/         # Three.js 3D radar
│   │   │   ├── HUD/             # AR HUD canvas
│   │   │   ├── Telemetry/       # Telemetri paneli
│   │   │   ├── FailSafe/        # Fail-safe kontroller
│   │   │   └── VulnerabilityPanel/ # Vuln. analizi
│   │   ├── hooks/useWebSocket.ts
│   │   ├── store/telemetryStore.ts
│   │   └── App.tsx
│   ├── Dockerfile
│   └── nginx.conf
└── docker-compose.yml
```

---

**AYDAKAR Takımı | TEKNOFEST 2025**
