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
  const patch = (partial: Partial<CalibrationProfile>) => onChangeCalibration({ ...calibration, ...partial });

  const runNoiseFloorCalibration = async () => {
    await ampEngine.ensureInitialized();
    setCalibrating(true);
    setCalStatus('Mantén las cuerdas apagadas con la mano durante 3 segundos...');
    const samples: number[] = [];
    const started = performance.now();

    const collect = () => {
      const tel = ampEngine.readTelemetry();
      if (tel.inputDb > -99) samples.push(tel.inputDb);
      if (performance.now() - started < 2800) {
        requestAnimationFrame(collect);
      } else {
        setCalibrating(false);
        if (samples.length === 0) {
          setCalStatus('Sin señal de entrada. Conecta primero tu interfaz Behringer.');
          return;
        }
        samples.sort((a, b) => a - b);
        const p90 = samples[Math.floor(samples.length * 0.9)];
        const recommendedFloor = Math.max(-68, Math.min(-34, Math.round(p90 + 7)));
        patch({ noiseFloorDb: recommendedFloor });
        onSyncNoiseGateDb(recommendedFloor);
        setCalStatus(`Calibrado: ruido base ${p90.toFixed(1)} dB → umbral y Noise Gate fijados en ${recommendedFloor} dB.`);
      }
    };
    requestAnimationFrame(collect);
  };

  return (
    <div className="view-grid-audit">
      {/* Row 1: Compact KPIs + 3s Noise Calibrator + 1-Click Auto Recommendations */}
      <section className="panel" aria-label="Resumen de auditoría anti-falsos-errores">
        <div className="panel-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h2 className="panel-title">
              <ShieldCheck size={15} /> Revisión Continua Anti-Falsos-Errores
            </h2>
            {calStatus && <span className="mono-strong">{calStatus}</span>}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              id="btn-calibrate-noise"
              type="button"
              className="btn btn-xs btn-inv"
              disabled={calibrating}
              onClick={() => void runNoiseFloorCalibration()}
            >
              <Gauge size={12} /> {calibrating ? 'Midiendo (3s)...' : 'Calibrar ruido (3s)'}
            </button>
            <div className="segmented" role="group" aria-label="Perfil de exigencia">
              {(['principiante', 'estandar', 'estricto'] as ToleranceProfileId[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={calibration.profileMode === m ? 'active' : ''}
                  onClick={() => onChangeCalibration({ ...CALIBRATION_PRESETS[m] })}
                >
                  {m === 'principiante' ? 'Inicial' : m === 'estandar' ? 'Estándar' : 'Estricto'}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              onClick={() => onChangeCalibration({ ...CALIBRATION_PRESETS.principiante })}
              title="Restaurar perfil inicial"
            >
              <RotateCcw size={11} />
            </button>
          </div>
        </div>

        <div className="kpi-strip">
          <div className="kpi-tile">
            <div className="section-kicker">Precisión Honesta</div>
            <div className="kpi-val">{summary.accuracyPercent}%</div>
          </div>
          <div className="kpi-tile">
            <div className="section-kicker">✓+~ / ? / ✕</div>
            <div className="kpi-val">
              {summary.correctCount + summary.closeCount} / {summary.uncertainCount}? / {summary.wrongCount}✕
            </div>
          </div>
          <div className="kpi-tile">
            <div className="section-kicker">Falsos Errores Reportados</div>
            <div className="kpi-val">{summary.flaggedFalseErrors}</div>
          </div>
          <div className="kpi-tile">
            <div className="section-kicker">Sesgo Tiempo · Afinación</div>
            <div className="kpi-val" style={{ fontSize: 16, paddingTop: 3 }}>
              {summary.avgTimingOffsetMs !== null ? `${summary.avgTimingOffsetMs}ms` : '—'} ·{' '}
              {summary.avgCentsBias !== null ? `${summary.avgCentsBias > 0 ? '+' : ''}${summary.avgCentsBias}¢` : '—'}
            </div>
          </div>
        </div>

        <div style={{ marginTop: 8 }}>
          {summary.recommendations.length === 0 ? (
            <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={13} /> Sin desajustes pendientes. Reporta cualquier falso error en Ejercicios o abajo
              para generar un ajuste automático aquí.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {summary.recommendations.slice(0, 2).map((rec) => (
                <div
                  key={rec.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '6px 10px',
                    borderRadius: 'var(--r-md)',
                    border: '1.5px solid var(--border-solid)',
                    background: 'var(--bg-inset)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <Wand2 size={13} />
                    <strong style={{ fontSize: 12 }}>{rec.title}</strong>
                    <span className="verdict-pill close">{rec.impactTag}</span>
                    <span className="mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {rec.explanation}
                    </span>
                  </div>
                  <button type="button" className="btn btn-xs btn-inv" onClick={() => patch(rec.patch)}>
                    Aplicar ajuste
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Row 2: Compact 6-Control Calibration Strip */}
      <section className="panel" aria-label="Calibración fina del detector">
        <div className="cal-grid">
          <label className="kpi-tile" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <strong style={{ fontSize: 11.5 }}>Tolerancia afinación</strong>
              <span className="mono-strong">±{calibration.pitchToleranceCents}¢</span>
            </div>
            <input
              type="range"
              className="bw-slider"
              min={15}
              max={60}
              value={calibration.pitchToleranceCents}
              onChange={(e) => patch({ pitchToleranceCents: Number(e.target.value) })}
            />
          </label>

          <label className="kpi-tile" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <strong style={{ fontSize: 11.5 }}>Claridad mínima error</strong>
              <span className="mono-strong">{Math.round(calibration.minClarity * 100)}%</span>
            </div>
            <input
              type="range"
              className="bw-slider"
              min={58}
              max={90}
              value={Math.round(calibration.minClarity * 100)}
              onChange={(e) => patch({ minClarity: Number(e.target.value) / 100 })}
            />
          </label>

          <label className="kpi-tile" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <strong style={{ fontSize: 11.5 }}>Compensación latencia</strong>
              <span className="mono-strong">{calibration.latencyOffsetMs} ms</span>
            </div>
            <input
              type="range"
              className="bw-slider"
              min={0}
              max={150}
              value={calibration.latencyOffsetMs}
              onChange={(e) => patch({ latencyOffsetMs: Number(e.target.value) })}
            />
          </label>

          <label className="kpi-tile" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <strong style={{ fontSize: 11.5 }}>Piso de ruido</strong>
              <span className="mono-strong">{calibration.noiseFloorDb} dB</span>
            </div>
            <input
              type="range"
              className="bw-slider"
              min={-72}
              max={-32}
              value={calibration.noiseFloorDb}
              onChange={(e) => patch({ noiseFloorDb: Number(e.target.value) })}
            />
          </label>

          <label className="kpi-tile" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <strong style={{ fontSize: 11.5 }}>Estabilidad anti-transiente</strong>
              <span className="mono-strong">{calibration.minStableFrames} frames</span>
            </div>
            <input
              type="range"
              className="bw-slider"
              min={2}
              max={6}
              value={calibration.minStableFrames}
              onChange={(e) => patch({ minStableFrames: Number(e.target.value) })}
            />
          </label>

          <label
            className="kpi-tile"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, cursor: 'pointer' }}
          >
            <div>
              <strong style={{ fontSize: 11.5, display: 'block' }}>Escudo 2º armónico</strong>
              <span className="mono">Protege Drop C / D / Mi</span>
            </div>
            <input
              type="checkbox"
              checked={calibration.octaveHarmonicShield}
              onChange={(e) => patch({ octaveHarmonicShield: e.target.checked })}
              style={{ accentColor: 'var(--fg-primary)', width: 15, height: 15 }}
            />
          </label>
        </div>
      </section>

      {/* Row 3: Internally Scrollable Auditable Event Table */}
      <section className="panel panel-flex" aria-label="Historial auditable">
        <div className="panel-head">
          <h2 className="panel-title">Historial Auditable ({events.length})</h2>
          {events.length > 0 && (
            <button type="button" className="btn btn-xs btn-ghost" onClick={onClearEvents}>
              <Trash2 size={11} /> Limpiar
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
                <th>Motivo</th>
                <th>Revisión</th>
              </tr>
            </thead>
            <tbody>
              {events.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 18, color: 'var(--fg-muted)' }}>
                    Aún no hay detecciones registradas. Practica en <strong>Púa &amp; Ejercicios</strong> para ver la
                    auditoría en vivo.
                  </td>
                </tr>
              ) : (
                events.slice(0, 60).map((ev) => (
                  <tr key={ev.id}>
                    <td style={{ fontWeight: 700 }}>{ev.expectedLabel}</td>
                    <td className="mono">
                      {ev.detectedLabel} {ev.detectedFreqHz > 0 ? `(${ev.detectedFreqHz}Hz)` : ''}
                    </td>
                    <td className="mono">{Math.round(ev.clarity * 100)}%</td>
                    <td className="mono">
                      {ev.centsOff > 0 ? '+' : ''}
                      {ev.centsOff}¢
                    </td>
                    <td>
                      <span className={`verdict-pill ${ev.verdict}`}>
                        {ev.verdict === 'correct'
                          ? '✓ OK'
                          : ev.verdict === 'close'
                            ? '~ CASI'
                            : ev.verdict === 'uncertain'
                              ? '? DUDOSO'
                              : '✕ ERROR'}
                      </span>
                    </td>
                    <td className="wrap-cell">{ev.reasonEs}</td>
                    <td>
                      <button
                        type="button"
                        className={`btn btn-xs ${ev.flaggedFalseError ? 'btn-inv' : 'btn-ghost'}`}
                        onClick={() => onToggleFlagFalseError(ev.id)}
                      >
                        <Flag size={10} /> {ev.flaggedFalseError ? 'Falso error' : 'Reportar'}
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
