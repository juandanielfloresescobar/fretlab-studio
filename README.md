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

### 2. Zona de Práctica Intuitiva (24 Ejercicios · Diapasón Realista · Preview Animado · Guía de Acordes `[G]`)
* **Diapasón grande con proporciones reales y Mapa de Dedos**: trastes con escala real (más anchos en T1–T5), números grandes arriba, vista **"Tu mástil (6ª↑)"** por defecto (con cambio a *Tablatura 1ª↑*), carril claro `AL AIRE` fuera de la cejuela y **mapa visual de los 4 dedos (`1 Índice`, `2 Medio`, `3 Anular`, `4 Meñique`)**.
* **Preview animado paso a paso (`Ver Preview`)**: recorre visual y sonoramente (por gabinete estéreo) cada traste, dedo, vibración de cuerda y golpe de púa antes de tocar, con salto en 1 clic a **`¡Practicar ahora!`**.
* **Aviso inteligente de afinación**: al elegir un ejercicio en Drop D o Drop C estando en Estándar, ofrece abrir el afinador guiado en 1 clic listo en esa afinación.
* **Guía Rápida de Acordes y Escalas (`Acordes [G]`)**: consulta y escucha al instante acordes de Blues (`E7`, `A7`, `B7`, `Am`, `Dm`), abiertos y Power Chords en Drop D/C (rasgueo y arpegio nota por nota) + 5 escalas interactivas.
* **Temporizador de sesión diaria (meta de 15 min)** discreto en la barra superior, sincronizado con tu rutina diaria (3 pasos) y racha.
* **Batería independiente de 7 grooves** (*Metrónomo*, *Blues Shuffle*, *Slow Blues 6/8*, *Rock 4/4*, *Nu Metal Doble Bombo*, *Nu Metal Breakdown*, *Pop Groove*), utilizable incluso en **Modo Espera**, con volumen propio y **Tap Tempo**.
* **Motor Anti-Falsos-Errores**: veredicto honesto en 4 estados (`✓`, `~`, `?` sin penalizar, `✕`), escudo de 2º armónico hasta Drop C, guarda anti-cola-de-sustain, calibrador de ruido base de 3 segundos y auditoría en 1 clic.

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
