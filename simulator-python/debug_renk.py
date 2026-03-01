"""
Renk debug scripti - kameradan canlı HSV değerlerini gösterir
Fareyi objenin üzerine getir, HSV değerlerini gör
"""
import cv2
import numpy as np

cap = cv2.VideoCapture(0)
cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)

mouse_x, mouse_y = 320, 240

def on_mouse(event, x, y, flags, param):
    global mouse_x, mouse_y
    mouse_x, mouse_y = x, y

cv2.namedWindow("DEBUG - Fareyi mavi objeye getir")
cv2.setMouseCallback("DEBUG - Fareyi mavi objeye getir", on_mouse)

# Trackbar ile HSV aralığını ayarla
cv2.namedWindow("HSV Ayar")
cv2.createTrackbar("H Min", "HSV Ayar", 85,  180, lambda x: None)
cv2.createTrackbar("H Max", "HSV Ayar", 135, 180, lambda x: None)
cv2.createTrackbar("S Min", "HSV Ayar", 50,  255, lambda x: None)
cv2.createTrackbar("S Max", "HSV Ayar", 255, 255, lambda x: None)
cv2.createTrackbar("V Min", "HSV Ayar", 50,  255, lambda x: None)
cv2.createTrackbar("V Max", "HSV Ayar", 255, 255, lambda x: None)

print("Fareyi mavi objenin üzerine getir — HSV değerlerini göreceksin")
print("Tespit edilince terminalde H/S/V değerleri çıkacak")
print("q ile çık")

while True:
    ret, frame = cap.read()
    if not ret:
        break
    frame = cv2.flip(frame, 1)
    hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)

    # Trackbar değerleri
    h_min = cv2.getTrackbarPos("H Min", "HSV Ayar")
    h_max = cv2.getTrackbarPos("H Max", "HSV Ayar")
    s_min = cv2.getTrackbarPos("S Min", "HSV Ayar")
    s_max = cv2.getTrackbarPos("S Max", "HSV Ayar")
    v_min = cv2.getTrackbarPos("V Min", "HSV Ayar")
    v_max = cv2.getTrackbarPos("V Max", "HSV Ayar")

    lower = np.array([h_min, s_min, v_min])
    upper = np.array([h_max, s_max, v_max])
    mask  = cv2.inRange(hsv, lower, upper)

    # Kontur bul
    contours, _ = cv2.findContours(mask, cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)
    detected = False
    for c in contours:
        area = cv2.contourArea(c)
        if area > 500:
            x, y, w, h = cv2.boundingRect(c)
            cv2.rectangle(frame, (x, y), (x+w, y+h), (0, 255, 0), 2)
            cv2.putText(frame, f"Alan:{area:.0f}", (x, y-5),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0,255,0), 1)
            detected = True

    # Fare konumundaki piksel değerleri
    hy, hx = min(mouse_y, frame.shape[0]-1), min(mouse_x, frame.shape[1]-1)
    px_bgr = frame[hy, hx]
    px_hsv = hsv[hy, hx]
    h_val, s_val, v_val = int(px_hsv[0]), int(px_hsv[1]), int(px_hsv[2])

    # Bilgi kutusu
    info = frame.copy()
    cv2.rectangle(info, (0, 0), (300, 110), (0,0,0), -1)
    cv2.addWeighted(info, 0.6, frame, 0.4, 0, frame)

    cv2.putText(frame, f"Fare HSV: H={h_val} S={s_val} V={v_val}",
                (8, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0,255,255), 1)
    cv2.putText(frame, f"Fare BGR: B={px_bgr[0]} G={px_bgr[1]} R={px_bgr[2]}",
                (8, 38), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (200,200,200), 1)
    cv2.putText(frame, f"Aralik: H[{h_min}-{h_max}] S[{s_min}-{s_max}] V[{v_min}-{v_max}]",
                (8, 56), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (200,200,0), 1)
    status_col = (0,255,0) if detected else (0,0,255)
    cv2.putText(frame, f"TESPIT: {'EVET ✓' if detected else 'HAYIR ✗'}",
                (8, 74), cv2.FONT_HERSHEY_SIMPLEX, 0.55, status_col, 2)
    cv2.putText(frame, "Fareyi mavi objeye getir",
                (8, 92), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (150,150,150), 1)

    # Fare imleci
    cv2.circle(frame, (mouse_x, mouse_y), 6, (0,255,255), 1)
    cv2.drawMarker(frame, (mouse_x, mouse_y), (0,255,255),
                   cv2.MARKER_CROSS, 14, 1)

    # Maske görüntüsü (küçük)
    mask_small = cv2.resize(mask, (160, 120))
    mask_bgr   = cv2.cvtColor(mask_small, cv2.COLOR_GRAY2BGR)
    frame[360:480, 0:160] = mask_bgr
    cv2.putText(frame, "MASKE", (4, 356),
                cv2.FONT_HERSHEY_SIMPLEX, 0.35, (100,100,100), 1)

    cv2.imshow("DEBUG - Fareyi mavi objeye getir", frame)

    # Terminale de yaz
    if detected:
        print(f"TESPIT! Fare HSV: H={h_val} S={s_val} V={v_val} | "
              f"Aralik: H[{h_min}-{h_max}] S[{s_min}-{s_max}] V[{v_min}-{v_max}]")

    if cv2.waitKey(1) & 0xFF == ord('q'):
        print(f"\nSon aralik: H[{h_min}-{h_max}] S[{s_min}-{s_max}] V[{v_min}-{v_max}]")
        break

cap.release()
cv2.destroyAllWindows()
