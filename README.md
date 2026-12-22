# FretLab Studio

Estudio web de guitarra enfocado en principiantes: **amplificador y pedalera en tiempo real**, **afinador Pre-FX**, **ejercicios guiados con revisión continua anti-falsos-errores** y **reproductor interactivo de tablaturas** (Guitar Pro, MusicXML y texto ASCII).

Diseñado para correr **100% estático sobre Cloudflare** (Workers Static Assets / Pages) con procesamiento local de baja latencia en el navegador — sin servidores, sin cuentas ni envío de audio a la nube.

---

## Características principales

### 1. Amplificador & Pedalera en tiempo real (optimizado para Behringer en macOS)
* **Selector de interfaz USB y enrutamiento de canal (`Mezcla`, `Ch 1`, `Ch 2 · Inst`)**: pensado para interfaces como Behringer UM2 / UMC22 / UMC202HD donde la entrada de instrumento suele ir en el Canal 2, centrando la señal en ambos auriculares con cable.
* **Desactivación automática de procesamiento de voz** (`echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`) para conservar el sustain real de la guitarra.
* **Cadena de señal completa**:
  * **Noise Gate** con histéresis corriendo en un `AudioWorklet` fuera del hilo principal.
  * **Compresor paralelo** + **Saturación valvular asimétrica** (`WaveShaperNode` con oversampling `4x`).
  * **Ecualizador de 3 bandas** (Graves, Medios, Agudos).
  * **Simulador de Gabinete IR** (`ConvolverNode` con respuestas de impulso `1x12 Tweed`, `2x12 British`, `4x12 Modern`, `Cuerpo Acústico` o `Bypass`).
  * **Chorus estéreo, Delay y Reverb convolucional** (`Room`, `Spring`, `Hall`) + **Limitador de seguridad** (-1.5 dBFS) para proteger tus auriculares.
  * **6 presets iniciales** + guardado de presets personalizados en `localStorage`.
  * **Grabador de tomas WAV 16-bit estéreo** (`AudioWorklet`) con escucha inmediata y descarga.
  * **Diapasón interactivo de prueba** (síntesis Karplus-Strong) para probar tonos, afinador y ejercicios incluso sin conectar la guitarra.

### 2. Afinador Cromático Pre-FX
* Toma la señal limpia **antes** de distorsión, delay y reverb, manteniendo precisión incluso cuando tocas con presets de Rock o High-Gain.
* Soporta afinación **Estándar (E A D G B E)**, **Drop D** y **Eb**, con referencia audible por cuerda.

### 3. Ejercicios Iniciales + Revisión Continua Anti-Falsos-Errores
* **5 rutinas progresivas**: Cuerdas al aire, Araña `1–2–3–4`, Primer Riff de Rock en 6ª cuerda, Pentatónica Menor de La (Pos. 1) y Cambios de Acordes Abiertos (`Em → G → D → C`).
* **Modo Espera (*Wait Mode*)** y **Modo Ritmo (*Play-Along*)** con metrónomo y batería sintetizada (*Rock*, *Blues Shuffle*, *Pop Acústico*) + **Speed Trainer (+5 BPM por vuelta limpia)**.
* **Sistema de veredicto honesto en 4 estados (`✓ Correcto`, `~ Casi`, `? Dudoso — sin penalizar`, `✕ Error confirmado`)**:
  * **Escudo de 2º armónico** para evitar falsos errores de octava en cuerdas graves (`E/A/D`).
  * **Filtro anti-transiente de púa (30 ms)** y estabilización multi-frame.
  * **Calibrador de ruido base de 3 segundos** que sincroniza el piso de ruido y el Noise Gate.
  * **Auditoría continua**: puedes marcar cualquier detección como *"Fue un falso error"* y el motor calcula ajustes concretos en 1 clic (compensación de latencia, umbral de claridad, tolerancia de presión en trastes o piso de ruido).

### 4. Subida y Práctica de Tablaturas (`alphaTab` + IndexedDB)
* Sube tus propias tabs **Guitar Pro (`.gp`, `.gp3`–`.gp7`, `.gpx`)**, **MusicXML (`.xml`, `.musicxml`, `.mxl`)** o **pega tablaturas ASCII de 6 cuerdas (`e| B| G| D| A| E|`)**.
* Incluye 4 canciones iniciales listas para practicar.
* Control de velocidad (`25%–125%` sin alterar afinación), bucle A–B, metrónomo, cuenta previa de 4 pulsos y silenciado de pista de guitarra para tocar encima.
* Carga diferida (*lazy-load*) de `alphaTab`, fuentes Bravura y SoundFont desde `/alphatab/` con caché inmutable en Cloudflare Edge.

---

## Desarrollo local

```bash
npm install
npm run dev
```

Ejecutar pruebas unitarias (motor anti-falsos-errores y conversor ASCII → alphaTex):

```bash
npm test
```

Construir bundle de producción para Cloudflare:

```bash
npm run build
```

## Despliegue en Cloudflare

El repositorio incluye [`wrangler.jsonc`](wrangler.jsonc) (Cloudflare Workers Static Assets) y [`public/_headers`](public/_headers) con políticas de caché inmutable para `/assets/*` y `/alphatab/*` y permiso de micrófono (`Permissions-Policy: microphone=(self)`).

```bash
npm run build
npx wrangler deploy
```

También puede conectarse directamente en **Cloudflare Workers Builds** o **Cloudflare Pages** apuntando al comando `npm run build` y directorio de salida `dist`.

---

## Licencia

Este proyecto se distribuye bajo la licencia **MIT + NO CLAUDE (`MITNC-1.0` / `LicenseRef-MITNC-1.0`)**. Consulta el archivo [`LICENSE`](LICENSE) para el texto completo.

Las dependencias externas conservan sus respectivas licencias (entre ellas `@coderline/alphatab` bajo MPL-2.0, `pitchy` bajo 0BSD y `lucide-react` bajo ISC).
