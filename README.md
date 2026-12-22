# FretLab Studio

Estudio web monocromático (Blanco y Negro puro · Modo Oscuro y Modo Claro) diseñado en **una sola pantalla sin scroll (`100dvh`)** para MacBook (`1280×800` / `1440×900`) y desplegado 100% estático sobre **Cloudflare**.

Enfocado en **técnica de púa**, **Blues**, **Nu Metal (Drop D / Drop C# / Drop C)**, **revisión continua anti-falsos-errores**, **Jam Looper** interno y **reproductor interactivo de tablaturas**.

---

## Características

### 1. Amplificador & Pedalera (Bancos Blues + Nu Metal · Optimizado para Behringer)
* **Enrutamiento Behringer (`Mezcla` · `Ch 1` · `Ch 2 · Inst`)**: centra la señal de guitarra en ambos auriculares con cable, desactivando procesamiento de voz del navegador (`echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`).
* **Banco Blues (`1`–`5`)**: *Texas Clean*, *Delta Tweed*, *Tube Blues*, *Chicago Lead* y *Slow Blues Hall* (dinámica sensible a la púa, Spring/Hall Reverb, gabinetes `Blues 2x10` y `Tweed 1x12`).
* **Banco Nu Metal (`6`–`0`)**: *Drop D Chug*, *2000s Scooped*, *Drop C Tight*, *Intro Chorus* y *Octave Heavy* (pre-filtro **TIGHT CUT** 145 Hz para palm mutes limpios, saturación dual-stage `Nu Metal`, recorte de medios en V, Noise Gate rápido en `AudioWorklet` y gabinete `Recto 4x12`).
* **5 afinaciones listas**: Estándar (`E`), Drop D (`D`), Drop C# (`C#`), Drop C (`C`) y Eb Blues (`Eb`), con afinador Pre-FX preciso hasta `58 Hz`.
* **Grabador estéreo WAV 16-bit** en `AudioWorklet` sin pérdida + descarga directa.

### 2. 24 Ejercicios Guiados (8 Púa · 8 Blues · 8 Nu Metal) + Animaciones y Revisión Anti-Falsos-Errores
* **8 ejercicios de Púa (mano derecha)**: Púa alterna (`↓ ↑`), Cruce de 6 cuerdas, Doble golpe por cuerda, Salto de cuerdas, **Dinámica Suave vs Acento (dB)**, **Palm Mute vs Abierto**, Galope de púa (`↓ ↑ ↓`) y Púa cruzada en arpegio.
* **8 ejercicios de Blues**: Araña `1–2–3–4`, Pentatónica abierta de Mi, Shuffle 12 compases, Acordes `E7 → A7 → B7`, Pentatónica de La Pos. 1, B.B. Box en cuerdas agudas, Lick con Nota Blue y Turnaround clásico.
* **8 ejercicios de Nu Metal**: Power Chords 1 dedo en Drop D, Intro limpia con Chorus, Chug Palm Mute Drop D, Riff Frigio oscuro (`0–1–0–3–5`), **Groove pesado en Drop C**, Síncopa Stop-Chug, Octavas 2000s y Pedal Tone agresivo.
* **Animaciones musicales en vivo**: vista previa punteada de la siguiente nota (`SIG`), vibración de cuerda y onda expansiva al acertar, indicador animado de mano derecha (`↓ / ↑ / PM / Acento`), cuenta regresiva `1·2·3·4` y celebración al completar vueltas limpias.
* **Rutina diaria guiada (3 pasos)** e historial persistente de **BPM récord, vueltas limpias y racha diaria**.
* **Motor Anti-Falsos-Errores**: veredicto honesto en 4 estados (`✓`, `~`, `?` sin penalizar, `✕`), escudo de 2º armónico hasta Drop C, guarda anti-cola-de-sustain, calibrador de ruido base de 3 segundos y tabla auditable con botón **"Fue un falso error"** que genera ajustes en 1 clic.

### 3. Jam Looper (Blues + Nu Metal)
* 5 bases sintetizadas en Web Audio (batería + bajo, sin descargas pesadas): *Slow Blues 12 compases Mi*, *Chicago Shuffle La*, *Nu Metal Drop D Chug*, *Breakdown Drop C* e *Intro Limpia Dm*, con **mapa de escala de improvisación en vivo** sobre el diapasón.

### 4. Subida y Práctica de Tablaturas (`alphaTab` + IndexedDB)
* Soporta archivos **Guitar Pro (`.gp`, `.gp3`–`.gp7`, `.gpx`)**, **MusicXML** y **pegado de tablaturas ASCII de 6 cuerdas**, con 5 canciones iniciales (Blues, Nu Metal Drop D y Púa), velocidad `25%–125%`, bucle A–B, metrónomo y silenciado de pista.

### 5. Atajos de Teclado (sin soltar la guitarra)
* `1`–`5`: Presets Blues · `6`–`0`: Presets Nu Metal · `Espacio`: Play/Stop · `M`: Metrónomo · `R`: Grabar WAV · `T`: Ampli & Afinador · `D`: Modo Oscuro/Claro · `?`: Ayuda.

---

## Desarrollo y Despliegue en Cloudflare

```bash
npm install
npm test        # 15 pruebas unitarias y de integración (DSP, púa, palm mute, Drop C, alphaTab)
npm run build   # Genera dist/ listo para Cloudflare Static Assets
npx wrangler deploy
```

## Licencia

Distribuido bajo la licencia **MIT + NO CLAUDE (`MITNC-1.0` / `LicenseRef-MITNC-1.0`)**. Ver [`LICENSE`](LICENSE).
