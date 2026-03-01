"""
AYDAKAR — OpenCV Optik Takip & Kilitlenme
Senin orijinal çalışan mantığın baz alınarak mavi renk için düzenlendi.
Go backend'e 5Hz WebSocket akışı.
"""

import cv2
import numpy as np
import time
import asyncio
import websockets
import json
import threading
import logging
from dataclasses import dataclass, asdict

logging.basicConfig(level=logging.INFO,
    format='%(asctime)s.%(msecs)03d [%(levelname)s] %(message)s', datefmt='%H:%M:%S')
log = logging.getLogger("AYDAKAR-CV")

BACKEND_WS_URL = "ws://localhost:8080/ws"
SEND_HZ        = 5
LOCK_SEC       = 4.0   # 4 saniye kilitlenme

# ─── Paylaşılan veri ──────────────────────────────────────────────────────────
@dataclass
class LockData:
    type:           str   = "lock_status"
    timestamp_ms:   int   = 0
    server_time_ms: int   = 0
    state:          str   = "idle"   # idle | tracking | locked
    progress:       float = 0.0
    countdown_sec:  float = LOCK_SEC
    tracking_sec:   float = 0.0
    overlap_ratio:  float = 0.0
    obj_size_ratio: float = 0.0
    target_x:       int   = 0
    target_y:       int   = 0
    target_w:       int   = 0
    target_h:       int   = 0
    frame_w:        int   = 640
    frame_h:        int   = 480

lock_data = LockData()
data_lock = threading.Lock()

def now_ms():
    return int(time.time() * 1000) + 3 * 3600 * 1000  # UTC+3

def fmt_time(ms):
    t = ms / 1000.0
    h = int(t // 3600) % 24
    m = int((t % 3600) // 60)
    s = int(t % 60)
    ms_part = int(ms % 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{ms_part:03d}"

# ─── Kamera döngüsü ───────────────────────────────────────────────────────────
def camera_loop():
    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        log.error("Kamera açılamadı!")
        return

    cap.set(cv2.CAP_PROP_FRAME_WIDTH,  640)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
    cap.set(cv2.CAP_PROP_FPS, 30)

    kilitlenme_baslangic = None
    kilitli_saniye       = 0.0
    lock_confirmed       = False
    confirmed_at         = None

    log.info("Kamera hazır — Mavi objeyi sarı alana getir, 4 sn tut")

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        frame = cv2.flip(frame, 1)   # ayna
        height, width = frame.shape[:2]
        ts_ms = now_ms()

        # ── 1. HSV'ye çevir ───────────────────────────────────────────────
        hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)

        # ── 2. MAVİ RENK MASKESI ──────────────────────────────────────────
        # Koyu mavi
        alt_mavi1 = np.array([100, 100, 50])
        ust_mavi1 = np.array([130, 255, 255])
        mask1 = cv2.inRange(hsv, alt_mavi1, ust_mavi1)

        # Açık mavi / turkuaz
        alt_mavi2 = np.array([85, 60, 60])
        ust_mavi2 = np.array([100, 255, 255])
        mask2 = cv2.inRange(hsv, alt_mavi2, ust_mavi2)

        mask = cv2.bitwise_or(mask1, mask2)

        # Gürültü temizle
        kernel = np.ones((5, 5), np.uint8)
        mask   = cv2.morphologyEx(mask, cv2.MORPH_OPEN,  kernel)
        mask   = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)

        # ── 3. KONTUR BUL ─────────────────────────────────────────────────
        contours, _ = cv2.findContours(mask, cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)

        iha_merkez = None
        iha_rect   = None

        if contours:
            c = max(contours, key=cv2.contourArea)
            if cv2.contourArea(c) > 800:   # küçük lekeleri yoksay
                x, y, w, h = cv2.boundingRect(c)
                iha_merkez = (int(x + w / 2), int(y + h / 2))
                iha_rect   = (x, y, w, h)

                # Kilitlenme dörtgeni — SARI (AH)
                cv2.rectangle(frame, (x, y), (x + w, y + h), (0, 200, 255), 3)

                # Merkez nokta
                cv2.circle(frame, iha_merkez, 5, (0, 200, 255), -1)

                # Boyut yüzdesi
                obj_ratio = (w * h) / (width * height)
                cv2.putText(frame, f"Boyut: {obj_ratio*100:.1f}%",
                            (x, y - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 200, 255), 1)

        # ── 4. HEDEF VURUŞ ALANI (AV) — Kırmızı Kare ─────────────────────
        av_x1 = int(width  * 0.20)
        av_y1 = int(height * 0.15)
        av_x2 = int(width  * 0.80)
        av_y2 = int(height * 0.85)
        av_col = (0, 255, 0) if lock_confirmed else (0, 0, 255)
        cv2.rectangle(frame, (av_x1, av_y1), (av_x2, av_y2), av_col, 2)
        cv2.putText(frame, "VURUS ALANI (AV)",
                    (av_x1 + 4, av_y1 - 6), cv2.FONT_HERSHEY_SIMPLEX, 0.4, av_col, 1)

        # ── 5. KİLİTLENME MANTIĞI (senin orijinal mantığın) ──────────────
        state     = "idle"
        progress  = 0.0
        countdown = LOCK_SEC
        tracking  = 0.0
        overlap   = 0.0
        obj_ratio_val = 0.0

        if iha_rect:
            x, y, w, h = iha_rect
            obj_ratio_val = (w * h) / (width * height)

            # İHA merkezi AV içinde mi?
            if av_x1 < iha_merkez[0] < av_x2 and av_y1 < iha_merkez[1] < av_y2:
                # Örtüşme oranı hesapla
                ix = max(0, min(x + w, av_x2) - max(x, av_x1))
                iy = max(0, min(y + h, av_y2) - max(y, av_y1))
                inter = ix * iy
                ah_area = w * h
                overlap = inter / ah_area if ah_area > 0 else 0.0

                if not lock_confirmed:
                    if kilitlenme_baslangic is None:
                        kilitlenme_baslangic = time.time()

                    kilitli_saniye = time.time() - kilitlenme_baslangic
                    progress  = min(1.0, kilitli_saniye / LOCK_SEC)
                    countdown = max(0.0, LOCK_SEC - kilitli_saniye)
                    tracking  = kilitli_saniye
                    state     = "tracking"

                    cv2.putText(frame, f"Kilitleniyor: {kilitli_saniye:.1f}s",
                                (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 255), 2)

                    if kilitli_saniye >= LOCK_SEC:
                        lock_confirmed = True
                        confirmed_at   = time.time()
                        state          = "locked"
                        progress       = 1.0
                        countdown      = 0.0
                        tracking       = LOCK_SEC
                        log.info(">>> BAŞARILI KİLİTLENME <<<")
                else:
                    state    = "locked"
                    progress = 1.0
                    tracking = LOCK_SEC
                    countdown= 0.0
            else:
                # AV dışına çıktı — sayacı sıfırla
                if not lock_confirmed:
                    kilitlenme_baslangic = None
                    kilitli_saniye       = 0.0
        else:
            if not lock_confirmed:
                kilitlenme_baslangic = None
                kilitli_saniye       = 0.0

        # Kilit onaylandıktan 2.5 sn sonra sıfırla
        if lock_confirmed and confirmed_at and time.time() - confirmed_at > 2.5:
            lock_confirmed       = False
            confirmed_at         = None
            kilitlenme_baslangic = None
            kilitli_saniye       = 0.0

        # ── 6. BAŞARILI KİLİTLENME banner ────────────────────────────────
        if lock_confirmed or state == "locked":
            msg = ">>> BASARILI KILITLENME <<<"
            (tw, th), _ = cv2.getTextSize(msg, cv2.FONT_HERSHEY_SIMPLEX, 0.8, 2)
            mx = (width - tw) // 2
            # Neon glow
            for gt, gc in [(6,(0,60,0)),(4,(0,120,40)),(2,(0,180,60)),(1,(0,230,80))]:
                cv2.putText(frame, msg, (mx, 50),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.8, gc, gt, cv2.LINE_AA)

        # ── 7. İlerleme çubuğu ────────────────────────────────────────────
        bar_x, bar_y = av_x1, av_y2 + 8
        bar_w = av_x2 - av_x1
        cv2.rectangle(frame, (bar_x, bar_y), (bar_x + bar_w, bar_y + 8), (30, 30, 30), -1)
        fill = int(bar_w * progress)
        if fill > 0:
            bar_col = (0, 230, 80) if state == "locked" else (0, 200, 255)
            cv2.rectangle(frame, (bar_x, bar_y), (bar_x + fill, bar_y + 8), bar_col, -1)
        cv2.rectangle(frame, (bar_x, bar_y), (bar_x + bar_w, bar_y + 8), (60, 60, 60), 1)

        # ── 8. Sağ üst: Sunucu saati ──────────────────────────────────────
        time_str = fmt_time(ts_ms)
        (tw, _), _ = cv2.getTextSize(time_str, cv2.FONT_HERSHEY_SIMPLEX, 0.42, 1)
        cv2.putText(frame, time_str, (width - tw - 8, 18),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.42, (180, 160, 0), 1, cv2.LINE_AA)

        # ── 9. Sol üst: Durum ─────────────────────────────────────────────
        state_col = (0, 230, 80) if state == "locked" else \
                    (0, 200, 255) if state == "tracking" else (100, 100, 100)
        cv2.putText(frame, f"Lock: {state.upper()}  {kilitli_saniye:.1f}s",
                    (8, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.45, state_col, 1, cv2.LINE_AA)
        cv2.putText(frame, f"Mavi: {'ALGILANDI' if iha_merkez else 'YOK'}",
                    (8, 34), cv2.FONT_HERSHEY_SIMPLEX, 0.40, state_col, 1, cv2.LINE_AA)

        # ── Paylaşılan veriyi güncelle ────────────────────────────────────
        with data_lock:
            lock_data.timestamp_ms   = ts_ms
            lock_data.server_time_ms = ts_ms
            lock_data.state          = state
            lock_data.progress       = progress
            lock_data.countdown_sec  = countdown
            lock_data.tracking_sec   = tracking
            lock_data.overlap_ratio  = round(overlap, 3)
            lock_data.obj_size_ratio = round(obj_ratio_val, 3)
            lock_data.frame_w        = width
            lock_data.frame_h        = height
            if iha_rect:
                lock_data.target_x = iha_rect[0]
                lock_data.target_y = iha_rect[1]
                lock_data.target_w = iha_rect[2]
                lock_data.target_h = iha_rect[3]
            else:
                lock_data.target_w = 0
                lock_data.target_h = 0

        cv2.imshow("AYDAKAR — Mavi Takip [q:cikis]", frame)
        if cv2.waitKey(1) & 0xFF in (ord('q'), 27):
            break

    cap.release()
    cv2.destroyAllWindows()

# ─── WebSocket gönderici ──────────────────────────────────────────────────────
async def ws_sender():
    interval = 1.0 / SEND_HZ
    delay    = 1.0
    while True:
        try:
            log.info(f"Backend: {BACKEND_WS_URL}")
            async with websockets.connect(BACKEND_WS_URL, ping_interval=10) as ws:
                log.info("WebSocket bağlandı")
                delay = 1.0
                while True:
                    t0 = time.time()
                    with data_lock:
                        payload = asdict(lock_data)
                    await ws.send(json.dumps(payload))
                    await asyncio.sleep(max(0, interval - (time.time() - t0)))
        except Exception as e:
            log.warning(f"WS: {e} — {delay:.1f}s sonra yeniden")
            await asyncio.sleep(delay)
            delay = min(delay * 1.5, 15.0)

def run_ws():
    asyncio.run(ws_sender())

if __name__ == "__main__":
    log.info("╔══════════════════════════════════════════╗")
    log.info("║  AYDAKAR OpenCV — Mavi Renk Takip        ║")
    log.info("║  TEKNOFEST 2026                          ║")
    log.info("╚══════════════════════════════════════════╝")
    threading.Thread(target=run_ws, daemon=True).start()
    camera_loop()
