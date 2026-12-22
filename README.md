# FretLab Studio

Estudio web monocromático (Blanco y Negro puro · Modo Oscuro y Modo Claro) diseñado en **una sola pantalla sin scroll (`100dvh`)** para MacBook (`1280×800` / `1440×900`) y desplegado 100% estático sobre **Cloudflare**.

Enfocado en **técnica de púa**, **Blues**, **Nu Metal (Drop D / Drop C# / Drop C)**, **revisión continua anti-falsos-errores**, **Jam Looper** interno y **reproductor interactivo de tablaturas**.

---

## Características

### 1. Amplificador, Altavoces IR Estéreo & Afinador Global `[T]` (Optimizado para Behringer)
* **Enrutamiento Behringer (`Mezcla` · `Ch 1` · `Ch 2 · Inst`)**: centra la señal de guitarra en ambos auriculares con cable, desactivando procesamiento de voz del navegador (`echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`).
* **Simulación de Gabinetes/Altavoces Estéreo + Etapa de Potencia**: IRs estéreo de microfoneo dual + reflexiones tempranas de sala (`Tweed 1x12`, `Blues 2x10`, `British 2x12`, `Recto 4x12`, `Modern 4x12`) con filtro realista de cono para eliminar aspereza digital, compresión cálida *power-amp sag* y síntesis de guitarra con afinación fraccional exacta.
* **Afinador Global de Precisión (`[T]` desde cualquier vista)**: modo **Guiado 6ª→1ª** con confirmación automática (`✓`) al sostener `±6¢`, modo **Cromático Libre**, barra **Strobe** monocromática, calibración `A4` (`432–445 Hz`), 5 afinaciones (Estándar, Drop D, Drop C#, Drop C, Eb Blues) y botón **Silenciar al afinar**.
* **Banco Blues (`1`–`5`)**: *Texas Clean*, *Delta Tweed*, *Tube Blues*, *Chicago Lead* y *Slow Blues Hall*.
* **Banco Nu Metal (`6`–`0`)**: *Drop D Chug*, *2000s Scooped*, *Drop C Tight*, *Intro Chorus* y *Octave Heavy* (pre-filtro **TIGHT CUT** 145 Hz y Noise Gate en `AudioWorklet`).
* **Grabador estéreo WAV 16-bit** en `AudioWorklet` sin pérdida + descarga directa.

### 2. Zona de Práctica Intuitiva (24 Ejercicios · Cambios 1 Min · Rasgueos · Guía `[G]`)
* **Diapasón real de 22 trastes (`Guitarra Cerca` / `Guitarra Completa (22)`)**: proporción física real (`1 - 2^(-n/12)`), ensanchamiento progresivo con ribete blanco, pastilla del mástil tras el T22, puntos exactos (`3, 5, 7, 9`, doble exterior en `12`, `15, 17, 19, 21`), vista **"Tu mástil (6ª↑)"** o *Tablatura (1ª↑)*, **mapa visual de dedos (`1 Índice`–`4 Meñique`)** y colocación en la **zona dulce** detrás de la varilla metálica.
* **Preview animado paso a paso (`Ver Preview`)**: recorre visual y sonoramente (por gabinete estéreo) cada traste, dedo, vibración de cuerda y golpe de púa antes de tocar, con salto en 1 clic a **`¡Practicar ahora!`**.
* **Entrenador de Cambios de Acordes en 1 Minuto (`Cambios 1m`)**: 8 pares guiados (Abiertos, Blues `E7↔A7↔B7`, Drop D/C) + par personalizable, reloj de 60s, conteo automático con Behringer o `[Espacio]` y récord persistente por par.
* **Patrones Visuales de Rasgueo (`Rasgueos`)**: 6 grooves en 8 corcheas (`1 & 2 & 3 & 4 &`) con péndulo animado de mano derecha, mano fantasma `(↓)/(↑)`, acentos `↓>`, Palm Mute `PM↓`, cortes secos `×`, guía de guitarra por gabinete y sincronización con las 7 baterías.
* **Aviso inteligente de afinación**, **Guía Rápida de Acordes/Escalas (`[G]`)**, **Temporizador diario (meta 15m)**, **7 grooves de batería + Tap Tempo** y **Motor Anti-Falsos-Errores** con avisos de trasteo y presión.

### 3. Jam Looper + Pedal Looper de Guitarra Real (Estilo Ditto)
* **5 bases de Jam sintetizadas** en Web Audio (batería + bajo) con **mapa de escala de improvisación en vivo** sobre el diapasón.
* **Pedal Looper Real (post-ampli)**: graba tu propia guitarra en longitud **Libre, 2c, 4c u 8c**, crea capas infinitas con **Overdub**, **Undo**, forma de onda + playhead a 60fps en B&N y exportación a **WAV estéreo**.

### 4. Subida y Práctica de Tablaturas (`alphaTab` + IndexedDB)
* Soporta archivos **Guitar Pro (`.gp`, `.gp3`–`.gp7`, `.gpx`)**, **MusicXML** y **tablaturas ASCII de 6 cuerdas**, con 5 canciones iniciales, velocidad `25%–125%`, bucle A–B, metrónomo y silenciado de pista.

### 5. Atajos de Teclado (sin soltar la guitarra)
* `1`–`5`: Presets Blues · `6`–`0`: Presets Nu Metal · `T`: Afinador global · `G`: Guía de Acordes/Escalas · `Espacio`: Play/Stop · `M`: Click rápido · `R`: Grabar WAV · `D`: Modo Oscuro/Claro · `?`: Ayuda.

---

## Desarrollo y Despliegue en Cloudflare

```bash
npm install
npm test        # Pruebas unitarias y de integración (DSP, púa, palm mute, Drop C, Looper, Tap Tempo, alphaTab)
npm run build   # Genera dist/ listo para Cloudflare Static Assets
npx wrangler deploy
```

## Licencia

Distribuido bajo la licencia **MIT + NO CLAUDE (`MITNC-1.0` / `LicenseRef-MITNC-1.0`)**. Ver [`LICENSE`](LICENSE).
