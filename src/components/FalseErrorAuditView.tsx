import React, { useMemo, useState } from 'react';
import { CheckCircle2, Flag, Gauge, RotateCcw, ShieldCheck, Trash2, Wand2 } from 'lucide-react';
import { ampEngine } from '../audio/ampEngine';
import {
  analyzeFalseErrorAudit,
  CALIBRATION_PRESETS,
  type AuditEvent,
  type CalibrationProfile,
  type ToleranceProfileId,
} from '../practice/evaluationEngine';

interface FalseErrorAuditViewProps {
  calibration: CalibrationProfile;
  events: AuditEvent[];
  onChangeCalibration: (next: CalibrationProfile) => void;
  onSyncNoiseGateDb: (db: number) => void;
  onToggleFlagFalseError: (eventId: string) => void;
  onClearEvents: () => void;
}

export const FalseErrorAuditView: React.FC<FalseErrorAuditViewProps> = ({
  calibration,
  events,
  onChangeCalibration,
  onSyncNoiseGateDb,
  onToggleFlagFalseError,
  onClearEvents,
}) => {
  const [calibrating, setCalibrating] = useState(false);
  const [calStatus, setCalStatus] = useState<string | null>(null);

  const summary = useMemo(() => analyzeFalseErrorAudit(events, calibration), [events, calibration]);

  const patch = (partial: Partial<CalibrationProfile>) => {
    onChangeCalibration({ ...calibration, ...partial });
  };

  /**
   * 3-second quiet noise floor calibrator for the user's real Behringer + guitar setup.
   * Samples Pre-FX input dB while strings are muted, then sets noise floor +6 dB above hum.
   */
  const runNoiseFloorCalibration = async () => {
    await ampEngine.ensureInitialized();
    setCalibrating(true);
    setCalStatus('Mantén las cuerdas apagadas con la mano durante 3 segundos...');

    const samples: number[] = [];
    const started = performance.now();

    const collect = () => {
      const tel = ampEngine.readTelemetry();
      if (tel.inputDb > -99) {
        samples.push(tel.inputDb);
      }
      if (performance.now() - started < 2800) {
        requestAnimationFrame(collect);
      } else {
        setCalibrating(false);
        if (samples.length === 0) {
          setCalStatus('No se detectó señal de entrada. Conecta primero tu interfaz Behringer.');
          return;
        }
        samples.sort((a, b) => a - b);
        const p90 = samples[Math.floor(samples.length * 0.9)];
        const recommendedFloor = Math.max(-68, Math.min(-34, Math.round(p90 + 7)));
        patch({ noiseFloorDb: recommendedFloor });
        onSyncNoiseGateDb(recommendedFloor);
        setCalStatus(
          `Calibración lista: ruido base medido en ${p90.toFixed(1)} dB → umbral ajustado a ${recommendedFloor} dB (también sincronizado en el Noise Gate del ampli).`,
        );
      }
    };

    requestAnimationFrame(collect);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Top KPI Summary */}
      <section className="chassis-panel" aria-label="Resumen de auditoría anti-falsos-errores">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <ShieldCheck size={17} color="var(--emerald)" /> Revisión Continua Anti-Falsos-Errores
            </h2>
            <p className="panel-subtitle">
              Cada nota evaluada queda auditada. Marca cualquier falso error y el sistema ajusta latencia, claridad y
              protección de armónicos a tu guitarra real.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              id="btn-calibrate-noise"
              type="button"
              className="btn btn-sm btn-primary"
              disabled={calibrating}
              onClick={() => void runNoiseFloorCalibration()}
            >
              <Gauge size={14} />
              <span>{calibrating ? 'Midiendo silencio (3s)...' : 'Calibrar ruido base (3s)'}</span>
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => onChangeCalibration({ ...CALIBRATION_PRESETS.principiante })}
            >
              <RotateCcw size={13} /> Restaurar Principiante
            </button>
          </div>
        </div>

        {calStatus && (
          <div
            style={{
              padding: '10px 12px',
              marginBottom: 14,
              borderRadius: 'var(--radius-sm)',
              background: 'var(--emerald-dim)',
              border: '1px solid rgba(47, 208, 138, 0.35)',
              color: 'var(--text-primary)',
              fontSize: 12.5,
            }}
          >
            {calStatus}
          </div>
        )}

        <div className="stats-row">
          <div className="stat-tile">
            <div className="section-label" style={{ margin: 0 }}>
              Precisión Honesta
            </div>
            <div className="stat-value" style={{ color: 'var(--emerald)' }}>
              {summary.accuracyPercent}%
            </div>
            <div className="mono-stat">Excluye eventos "?" dudosos</div>
          </div>

          <div className="stat-tile">
            <div className="section-label" style={{ margin: 0 }}>
              Evaluadas (✓ / ~ / ? / ✕)
            </div>
            <div className="stat-value">
              {summary.correctCount + summary.closeCount}
              <span style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 500 }}>
                {' '}
                / {summary.uncertainCount}? / {summary.wrongCount}✕
              </span>
            </div>
            <div className="mono-stat">{summary.totalEvaluated} notas registradas</div>
          </div>

          <div className="stat-tile">
            <div className="section-label" style={{ margin: 0 }}>
              Falsos errores reportados
            </div>
            <div
              className="stat-value"
              style={{ color: summary.flaggedFalseErrors > 0 ? 'var(--amber-bright)' : 'var(--text-primary)' }}
            >
              {summary.flaggedFalseErrors}
            </div>
            <div className="mono-stat">Alimentan auto-calibración</div>
          </div>

          <div className="stat-tile">
            <div className="section-label" style={{ margin: 0 }}>
              Sesgo de tiempo / afinación
            </div>
            <div className="stat-value" style={{ fontSize: 19, paddingTop: 4 }}>
              {summary.avgTimingOffsetMs !== null
                ? `${summary.avgTimingOffsetMs > 0 ? '+' : ''}${summary.avgTimingOffsetMs} ms`
                : '— ms'}{' '}
              ·{' '}
              {summary.avgCentsBias !== null
                ? `${summary.avgCentsBias > 0 ? '+' : ''}${summary.avgCentsBias}¢`
                : '—¢'}
            </div>
            <div className="mono-stat">Promedio de sesión</div>
          </div>
        </div>

        {/* Auto-Calibration Recommendations */}
        <div className="section-label">Diagnóstico automático y ajustes en 1 clic</div>
        {summary.recommendations.length === 0 ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '12px 14px',
              background: 'var(--bg-inset)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
              fontSize: 13,
            }}
          >
            <CheckCircle2 size={16} color="var(--emerald)" />
            <span>
              Sin desajustes detectados por ahora. Practica en la pestaña <strong>Ejercicios</strong> y si alguna vez
              ves una marca injusta, pulsa <strong>"Fue un falso error"</strong> para que el auditor calcule el ajuste
              exacto aquí.
            </span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {summary.recommendations.map((rec) => (
              <div key={rec.id} className="rec-card">
                <div style={{ flex: '1 1 320px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Wand2 size={14} color="var(--amber)" />
                    <strong>{rec.title}</strong>
                    <span className="verdict-pill close">{rec.impactTag}</span>
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    {rec.explanation}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => patch(rec.patch)}
                >
                  Aplicar ajuste
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Calibration Controls */}
      <section className="chassis-panel" aria-label="Parámetros de calibración">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Calibración del Detector Pre-FX</h2>
            <p className="panel-subtitle">
              Perfil actual: <strong>{calibration.profileMode}</strong> · Los cambios se guardan automáticamente
            </p>
          </div>
          <div className="segmented" role="group" aria-label="Perfil de exigencia">
            {(['principiante', 'estandar', 'estricto'] as ToleranceProfileId[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={calibration.profileMode === mode ? 'active' : ''}
                onClick={() => onChangeCalibration({ ...CALIBRATION_PRESETS[mode] })}
              >
                {mode === 'principiante' ? 'Principiante' : mode === 'estandar' ? 'Estándar' : 'Estricto'}
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 14,
          }}
        >
          <label className="stat-tile" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
              <span style={{ fontWeight: 600 }}>Tolerancia de afinación</span>
              <span className="mono-stat">±{calibration.pitchToleranceCents} cents</span>
            </div>
            <input
              type="range"
              className="studio-slider"
              min={15}
              max={60}
              value={calibration.pitchToleranceCents}
              onChange={(e) => patch({ pitchToleranceCents: Number(e.target.value) })}
            />
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Evita falsos errores cuando presionas un poco fuerte en trastes 1–3.
            </span>
          </label>

          <label className="stat-tile" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 600 }}>Claridad mínima para penalizar</span>
              <span className="mono-stat">{Math.round(calibration.minClarity * 100)}%</span>
            </div>
            <input
              type="range"
              className="studio-slider"
              min={60}
              max={90}
              value={Math.round(calibration.minClarity * 100)}
              onChange={(e) => patch({ minClarity: Number(e.target.value) / 100 })}
            />
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Por debajo de este valor, el sistema marca "?" en vez de error.
            </span>
          </label>

          <label className="stat-tile" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 600 }}>Compensación de latencia</span>
              <span className="mono-stat">{calibration.latencyOffsetMs} ms</span>
            </div>
            <input
              type="range"
              className="studio-slider"
              min={0}
              max={150}
              value={calibration.latencyOffsetMs}
              onChange={(e) => patch({ latencyOffsetMs: Number(e.target.value) })}
            />
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Compensa el retardo de la interfaz USB Behringer y el buffer del navegador.
            </span>
          </label>

          <label className="stat-tile" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 600 }}>Umbral de piso de ruido</span>
              <span className="mono-stat">{calibration.noiseFloorDb} dB</span>
            </div>
            <input
              type="range"
              className="studio-slider"
              min={-72}
              max={-32}
              value={calibration.noiseFloorDb}
              onChange={(e) => patch({ noiseFloorDb: Number(e.target.value) })}
            />
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Ignora zumbido eléctrico de pastillas single-coil cuando no estás tocando.
            </span>
          </label>

          <label
            className="stat-tile"
            style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 8, cursor: 'pointer' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 600 }}>Escudo de 2º armónico</span>
              <input
                type="checkbox"
                checked={calibration.octaveHarmonicShield}
                onChange={(e) => patch({ octaveHarmonicShield: e.target.checked })}
                style={{ accentColor: 'var(--amber)', width: 16, height: 16 }}
              />
            </div>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Protege cuerdas graves (6ª/5ª/4ª) donde el 2º armónico (+12 semitonos) engaña a afinadores básicos.
            </span>
          </label>

          <label className="stat-tile" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 600 }}>Estabilidad anti-transiente</span>
              <span className="mono-stat">{calibration.minStableFrames} frames</span>
            </div>
            <input
              type="range"
              className="studio-slider"
              min={2}
              max={6}
              value={calibration.minStableFrames}
              onChange={(e) => patch({ minStableFrames: Number(e.target.value) })}
            />
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Frames consecutivos estables tras el ataque de púa (30 ms) antes de juzgar.
            </span>
          </label>
        </div>
      </section>

      {/* Full Auditable Event Log */}
      <section className="chassis-panel" aria-label="Registro auditable de notas evaluadas">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Historial Auditable de Detecciones</h2>
            <p className="panel-subtitle">
              Revisa cualquier nota y márcala como falso error si sonó bien en tu guitarra
            </p>
          </div>
          {events.length > 0 && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={onClearEvents}>
              <Trash2 size={13} /> Limpiar historial
            </button>
          )}
        </div>

        <div className="audit-table-wrap">
          <table className="audit-table">
            <thead>
              <tr>
                <th>Esperada</th>
                <th>Detectada</th>
                <th>Claridad</th>
                <th>Desvío</th>
                <th>Veredicto</th>
                <th>Motivo técnico</th>
                <th>Revisión</th>
              </tr>
            </thead>
            <tbody>
              {events.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>
                    Aún no hay notas evaluadas en esta sesión. Ve a la pestaña <strong>Ejercicios</strong> y toca un
                    par de pasos (o usa los botones de simulación) para ver la auditoría en tiempo real.
                  </td>
                </tr>
              ) : (
                events.slice(0, 60).map((ev) => (
                  <tr key={ev.id}>
                    <td style={{ fontWeight: 600 }}>{ev.expectedLabel}</td>
                    <td className="mono-stat">
                      {ev.detectedLabel} {ev.detectedFreqHz > 0 ? `(${ev.detectedFreqHz} Hz)` : ''}
                    </td>
                    <td className="mono-stat">{Math.round(ev.clarity * 100)}%</td>
                    <td className="mono-stat">
                      {ev.centsOff > 0 ? '+' : ''}
                      {ev.centsOff}¢
                    </td>
                    <td>
                      <span className={`verdict-pill ${ev.verdict}`}>
                        {ev.verdict === 'correct'
                          ? '✓ Correcto'
                          : ev.verdict === 'close'
                            ? '~ Casi'
                            : ev.verdict === 'uncertain'
                              ? '? Dudoso'
                              : '✕ Error'}
                      </span>
                    </td>
                    <td className="wrap-cell" style={{ color: 'var(--text-secondary)' }}>
                      {ev.reasonEs}
                    </td>
                    <td>
                      <button
                        type="button"
                        className={`btn btn-sm ${ev.flaggedFalseError ? 'btn-danger' : 'btn-ghost'}`}
                        onClick={() => onToggleFlagFalseError(ev.id)}
                      >
                        <Flag size={11} />
                        <span>{ev.flaggedFalseError ? 'Falso error' : 'Reportar'}</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
