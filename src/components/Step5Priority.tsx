"use client";

import { FormEvent, useRef, useState } from "react";
import { AlertTriangle, Bot, CheckCircle2, FileCheck2, FileDown, Lock, LoaderCircle, Pencil, RefreshCw, Save, ShieldAlert, Sparkles } from "lucide-react";
import { PRIORITY_DIMENSIONS, PRIORITY_LEVELS } from "@/config/priorityFramework";
import { submitPriorityEvaluation, submitPriorityReflection } from "@/lib/clientApi";
import TechSelectorChat from "./TechSelectorChat";
import { downloadPriorityPdf } from "@/lib/priorityPdf";
import { arePriorityScores, evaluatePriority, getPriorityScorePresentation } from "@/lib/priorityScoring";
import {
  Block2Submission,
  PriorityAdvice,
  PriorityDimension,
  PriorityEvaluation,
  PriorityReflection,
  PriorityScores,
  Submission,
} from "@/lib/types";
import { nowMs } from "@/lib/time";
import type { FeasibilityAnswerMap, TechnologyRecommendation } from "@/config/techSelector";

const DIMENSIONS: PriorityDimension[] = ["impact", "effort", "risk", "reuse"];

function PrioritySelfAssessment({
  code,
  participantId,
  block2,
  current,
  onSaved,
  onCancel,
}: {
  code: string;
  participantId: string;
  block2?: Block2Submission;
  current?: PriorityEvaluation;
  onSaved: (submission: Submission) => void;
  onCancel?: () => void;
}) {
  const [scores, setScores] = useState<Partial<PriorityScores>>(current?.scores ?? {});
  const [rationale, setRationale] = useState<Partial<Record<PriorityDimension, string>>>(current?.rationale ?? {});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const completeScores = arePriorityScores(scores) ? scores : null;
  const preview = completeScores ? evaluatePriority(completeScores, block2) : null;

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!completeScores) {
      setMessage("Assegna un punteggio a tutte e quattro le dimensioni.");
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const response = await submitPriorityEvaluation(code, participantId, {
        scores: completeScores,
        rationale,
      });
      onSaved(response.submission);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Salvataggio non riuscito");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-4">
      <section className="rounded-xl border border-ifab-blue/30 bg-blue-50/50 p-5">
        <h2 className="text-lg font-semibold text-ifab-navy">5 · La tua valutazione e priorità</h2>
        <p className="mt-1 text-sm text-ifab-text-muted">
          Valuta personalmente il caso importato. Per Impact e Reuse un valore alto è positivo; per Effort e Risk indica maggiore complessità o rischio.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {DIMENSIONS.map((dimension) => {
          const config = PRIORITY_DIMENSIONS[dimension];
          const selected = scores[dimension];
          return (
            <fieldset key={dimension} className="rounded-xl border border-ifab-border bg-white p-4">
              <legend className="px-1 text-base font-semibold text-ifab-navy">{config.label}</legend>
              {/* Descrizione permanente della dimensione: sempre visibile, non un tooltip. */}
              <p className="mt-1 text-sm text-ifab-text">{config.description}</p>
              <p className="mt-1 text-xs font-medium text-ifab-blue">{config.polarityNote}</p>

              <div role="group" aria-label={`Punteggio ${config.label}`} className="mt-3 flex flex-col gap-2">
                {config.criteria.map((item) => {
                  const isSelected = selected === item.score;
                  const presentation = getPriorityScorePresentation(dimension, item.score);
                  return (
                    <button
                      key={item.score}
                      type="button"
                      onClick={() => setScores((previous) => ({ ...previous, [dimension]: item.score }))}
                      aria-pressed={isSelected}
                      className={`flex w-full items-start gap-3 rounded-xl border-2 p-3 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-ifab-blue focus-visible:ring-offset-2 ${
                        isSelected
                          ? "border-ifab-blue bg-ifab-blue/5"
                          : "border-ifab-border bg-white hover:border-ifab-blue/50 hover:bg-ifab-bg-soft"
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                          isSelected ? "bg-ifab-blue text-white" : "bg-ifab-bg-soft text-ifab-navy"
                        }`}
                      >
                        {item.score}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-ifab-navy">
                          {item.label}
                          {isSelected && (
                            <span role="img" aria-label={presentation.accessibleLabel}>
                              {presentation.emoji}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-ifab-text-muted">{item.description}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {(config.helperFactors || config.helperByTech) && (
                <div className="mt-3 rounded-lg bg-ifab-bg-soft p-3 text-xs text-ifab-text-muted">
                  <p className="font-medium text-ifab-text">{config.helperTitle}</p>
                  {config.helperFactors && (
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {config.helperFactors.map((factor) => (
                        <li key={factor}>{factor}</li>
                      ))}
                    </ul>
                  )}
                  {config.helperByTech?.map((group) => (
                    <div key={group.label} className="mt-2">
                      <p className="font-medium text-ifab-text">{group.label}</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4">
                        {group.factors.map((factor) => (
                          <li key={factor}>{factor}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}

              <label htmlFor={`self-rationale-${dimension}`} className="mt-3 block text-xs font-medium text-ifab-text">
                Perché hai scelto questo punteggio? <span className="font-normal text-ifab-text-muted">(facoltativo)</span>
              </label>
              <textarea
                id={`self-rationale-${dimension}`}
                value={rationale[dimension] ?? ""}
                onChange={(event) => setRationale((previous) => ({ ...previous, [dimension]: event.target.value.slice(0, 1000) }))}
                rows={2}
                maxLength={1000}
                className="mt-1 w-full rounded-lg border border-ifab-border px-3 py-2 text-xs outline-none focus:border-ifab-blue focus:ring-2 focus:ring-ifab-blue/20"
              />
            </fieldset>
          );
        })}
      </div>

      {preview && (
        <section className="grid gap-3 rounded-xl border border-ifab-border bg-white p-5 sm:grid-cols-3">
          <div><p className="text-xs text-ifab-text-muted">Priority Score</p><p className="text-2xl font-bold text-ifab-navy">{preview.score}/20</p></div>
          <div><p className="text-xs text-ifab-text-muted">Priorità</p><p className="text-xl font-bold" style={{ color: PRIORITY_LEVELS[preview.level].color }}>{preview.levelLabel}</p></div>
          <div><p className="text-xs text-ifab-text-muted">Quadrante</p><p className="text-xl font-bold text-ifab-navy">{preview.quadrantLabel}</p></div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving || !completeScores}
          className="flex items-center gap-2 rounded-lg bg-ifab-navy px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-ifab-blue disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? <LoaderCircle className="animate-spin" size={16} /> : <Save size={16} />}
          {saving ? "Salvataggio..." : current ? "Aggiorna la mia valutazione" : "Conferma la mia valutazione"}
        </button>
        {current && onCancel && (
          <button type="button" onClick={onCancel} disabled={saving} className="rounded-lg px-4 py-2.5 text-sm font-semibold text-ifab-text-muted hover:text-ifab-navy disabled:opacity-50">
            Annulla
          </button>
        )}
        {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
      </div>
    </form>
  );
}

function ImportedPdfSummary({ block2 }: { block2?: Block2Submission }) {
  if (!block2?.sourcePdf) return null;
  const problem = block2.values?.problema;
  const solution = block2.values?.soluzione;
  return (
    <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
      <div className="flex items-start gap-3">
        <FileCheck2 className="mt-0.5 shrink-0 text-emerald-700" size={19} />
        <div className="min-w-0">
          <h2 className="font-semibold text-emerald-900">Use Case importato dal workshop precedente</h2>
          <p className="mt-0.5 truncate text-xs text-emerald-800">
            {block2.sourcePdf.fileName} · {block2.sourcePdf.extractedFieldCount} campi acquisiti
          </p>
          {typeof problem === "string" && problem && (
            <p className="mt-3 text-sm text-emerald-950"><strong>Problema:</strong> {problem}</p>
          )}
          {typeof solution === "string" && solution && (
            <p className="mt-2 text-sm text-emerald-950"><strong>Soluzione:</strong> {solution}</p>
          )}
        </div>
      </div>
    </section>
  );
}

export default function Step5Priority({
  participantName,
  code,
  evaluation,
  block2,
  reflection,
  advice,
  participantId,
  onSubmissionSaved,
}: {
  participantName: string;
  code: string;
  evaluation?: PriorityEvaluation;
  block2?: Block2Submission;
  reflection?: PriorityReflection;
  advice?: PriorityAdvice;
  participantId: string;
  onSubmissionSaved: (submission: Submission) => void;
}) {
  const [exporting, setExporting] = useState(false);
  const [requestingAdvice, setRequestingAdvice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingEvaluation, setEditingEvaluation] = useState(false);
  // L'assistente tecnologia è un passaggio obbligatorio prima dei consigli IA:
  // chi li ha già ricevuti (anche in una visita precedente) lo trova completato.
  const [techReady, setTechReady] = useState(Boolean(reflection));
  // I consigli si generano da soli una volta sola per visita, al termine dell'assistente.
  const adviceRequested = useRef(false);
  // Esito dell'assistente tecnologia, per la sezione "Tecnologia suggerita" del PDF.
  const [technology, setTechnology] = useState<
    { recommendation: TechnologyRecommendation; answers: FeasibilityAnswerMap } | undefined
  >(undefined);

  if (!block2?.values || Object.keys(block2.values).length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <ImportedPdfSummary block2={block2} />
        <div className="rounded-xl border border-dashed border-ifab-border bg-white p-8 text-center text-sm text-ifab-text-muted">
          Non è disponibile un caso d&apos;uso da valutare. Esci e carica il PDF prodotto nella sessione precedente.
        </div>
      </div>
    );
  }

  if (!evaluation || editingEvaluation) {
    return (
      <div className="flex flex-col gap-4">
        <ImportedPdfSummary block2={block2} />
        <PrioritySelfAssessment
          code={code}
          participantId={participantId}
          block2={block2}
          current={evaluation}
          onSaved={onSubmissionSaved}
          onCancel={() => setEditingEvaluation(false)}
        />
      </div>
    );
  }

  const result = evaluatePriority(evaluation.scores, block2);
  const useCaseSummary = [block2.values?.problema, block2.values?.soluzione]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" ");


  async function exportPdf() {
    setExporting(true);
    try {
      await downloadPriorityPdf({
        participantName,
        code,
        evaluation: evaluation as PriorityEvaluation,
        block2,
        reflection,
        advice,
        technology,
        now: nowMs(),
      });
    } finally {
      setExporting(false);
    }
  }

  /**
   * I consigli IA partono dall'esito dell'assistente tecnologia, senza chiedere
   * al partecipante una considerazione scritta. Il testo passa dalla stessa API
   * di prima (priority-reflection), così facilitatore e PDF restano invariati.
   */
  async function generateAdvice(recommendation: TechnologyRecommendation | null) {
    setRequestingAdvice(true);
    setError(null);
    const text = recommendation
      ? [
          `Esito del Technology Feasibility Assessment: tecnologia consigliata ${recommendation.primary.label} (fattibilità ${recommendation.primary.confidence}).`,
          recommendation.primary.reasons.length ? `Motivi: ${recommendation.primary.reasons.join(" ")}` : "",
          recommendation.primary.prerequisitesToVerify.length
            ? `Prerequisiti da verificare: ${recommendation.primary.prerequisitesToVerify.join("; ")}.`
            : "",
          recommendation.alternative ? `Alternativa da considerare: ${recommendation.alternative.label}.` : "",
        ]
          .filter(Boolean)
          .join(" ")
          .slice(0, 3000)
      : "Technology Feasibility Assessment completato senza una tecnologia chiara: molte risposte sono rimaste da verificare.";
    try {
      const response = await submitPriorityReflection(code, participantId, text);
      onSubmissionSaved(response.submission);
      if (!response.adviceGenerated) {
        setError(response.warning ?? "I consigli IA non sono ancora disponibili. Riprova tra poco.");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Non è stato possibile generare i consigli IA");
    } finally {
      setRequestingAdvice(false);
    }
  }

  function handleTechReady(recommendation: TechnologyRecommendation | null, answers: FeasibilityAnswerMap) {
    setTechReady(true);
    if (recommendation) setTechnology({ recommendation, answers });
    if (!adviceRequested.current) {
      adviceRequested.current = true;
      void generateAdvice(recommendation);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ImportedPdfSummary block2={block2} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ifab-navy">5 · Valutazione e priorità</h2>
          <p className="text-sm text-ifab-text-muted">Risultato calcolato a partire dalla tua autovalutazione.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setEditingEvaluation(true)}
            className="flex items-center gap-2 rounded-lg border border-ifab-border px-4 py-2 text-sm font-semibold text-ifab-navy transition hover:border-ifab-navy"
          >
            <Pencil size={16} /> Modifica valutazione
          </button>
          <button
            type="button"
            onClick={() => void exportPdf()}
            disabled={exporting}
            className="flex items-center gap-2 rounded-lg border border-ifab-navy px-4 py-2 text-sm font-semibold text-ifab-navy transition hover:bg-ifab-navy hover:text-white disabled:opacity-50"
          >
            <FileDown size={16} /> {exporting ? "Preparo il PDF..." : "Scarica PDF"}
          </button>
        </div>
      </div>

      <section className="grid gap-3 rounded-xl border border-ifab-border bg-white p-5 sm:grid-cols-3">
        <div><p className="text-xs text-ifab-text-muted">Priority Score</p><p className="text-3xl font-bold text-ifab-navy">{result.score}/20</p></div>
        <div><p className="text-xs text-ifab-text-muted">Priorità</p><p className="text-2xl font-bold" style={{ color: PRIORITY_LEVELS[result.level].color }}>{result.levelLabel}</p></div>
        <div><p className="text-xs text-ifab-text-muted">Quadrante</p><p className="text-2xl font-bold text-ifab-navy">{result.quadrantLabel}</p></div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        {DIMENSIONS.map((dimension) => {
          const score = evaluation.scores[dimension];
          const config = PRIORITY_DIMENSIONS[dimension];
          const criterion = config.criteria.find((item) => item.score === score);
          const presentation = getPriorityScorePresentation(dimension, score);
          return (
            <div key={dimension} className="rounded-xl border border-ifab-border bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-ifab-navy">{config.label}</h3>
                <div className="flex items-center gap-2">
                  <span
                    className="text-2xl"
                    role="img"
                    aria-label={`${presentation.accessibleLabel} per ${config.label}`}
                    title={presentation.accessibleLabel}
                  >
                    {presentation.emoji}
                  </span>
                  <span className="rounded-full bg-ifab-navy px-2.5 py-1 text-sm font-bold text-white">{score}/5</span>
                </div>
              </div>
              <p className="mt-2 text-sm font-medium text-ifab-text">{criterion?.label}</p>
              <p className="mt-1 text-xs text-ifab-text-muted">{criterion?.description}</p>
              {evaluation.rationale?.[dimension] && (
                <p className="mt-3 border-t border-ifab-border pt-3 text-xs text-ifab-text">
                  <strong>La tua motivazione:</strong> {evaluation.rationale[dimension]}
                </p>
              )}
            </div>
          );
        })}
      </section>

      {result.riskVeto && (
        <div className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          <ShieldAlert className="shrink-0" size={18} />
          <span><strong>Veto rischio.</strong> Prima dell&apos;approvazione è necessaria una valutazione dedicata con Legal/Compliance.</span>
        </div>
      )}
      {result.ethicalReviewRequired && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="shrink-0" size={18} />
          <span>Il caso impatta persone specifiche: il framework richiede una valutazione etica esplicita.</span>
        </div>
      )}

      {evaluation.boardNotes && (
        <section className="rounded-xl border border-ifab-border bg-white p-5">
          <h3 className="text-sm font-semibold text-ifab-navy">Note della valutazione</h3>
          <p className="mt-2 text-sm text-ifab-text">{evaluation.boardNotes}</p>
        </section>
      )}

      <section className="rounded-xl border border-violet-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-semibold text-ifab-navy">
            <Bot size={18} className="text-violet-700" /> Passaggio obbligatorio: Technology Feasibility Assessment
          </span>
          {techReady ? (
            <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-700">
              <CheckCircle2 size={13} /> Completato
            </span>
          ) : (
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">Da completare</span>
          )}
        </div>
        <p className="mt-1 text-sm text-ifab-text-muted">
          Prima di ricevere i consigli dell&apos;IA devi parlare — a voce o scrivendo — con questo assistente: parte dal problema (non dalla tecnologia), ti fa poche domande mirate su dati, processo e autonomia richiesta, e stabilisce quale tecnologia è davvero adatta e quanto lo use case è fattibile.
        </p>
        <div className="mt-4">
          <TechSelectorChat
            useCaseSummary={useCaseSummary || undefined}
            onReady={handleTechReady}
            onRecommendation={(recommendation, answers) => setTechnology({ recommendation, answers })}
          />
        </div>
      </section>

      <section className="rounded-xl border border-ifab-border bg-white p-5">
        <h3 className="text-sm font-semibold text-ifab-navy">Indicazione del framework</h3>
        <p className="mt-2 text-sm text-ifab-text">{result.action}</p>
        <p className="mt-2 text-sm text-ifab-text-muted">{result.quadrantStrategy}</p>
      </section>

      {requestingAdvice ? (
        <div className="flex items-center gap-3 rounded-xl border border-violet-200 bg-violet-50 p-5 text-sm text-violet-900">
          <LoaderCircle className="animate-spin" size={18} /> Sto preparando i consigli dell&apos;IA...
        </div>
      ) : advice && reflection ? (
        <section className="rounded-xl border border-violet-200 bg-violet-50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-violet-900">
              <Sparkles size={18} />
              <h3 className="font-semibold">Consigli dell&apos;IA</h3>
            </span>
            {techReady && (
              <button
                type="button"
                onClick={() => void generateAdvice(technology?.recommendation ?? null)}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-violet-800 transition hover:bg-violet-100"
              >
                <RefreshCw size={13} /> Rigenera
              </button>
            )}
          </div>
          <p className="mt-3 text-sm text-violet-950">{advice.summary}</p>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {([
              ["Punti di forza", advice.strengths],
              ["Attenzioni", advice.cautions],
              ["Prossimi passi", advice.nextSteps],
            ] as const).map(([title, items]) => (
              <div key={title}>
                <h4 className="text-sm font-semibold text-violet-900">{title}</h4>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-violet-950">
                  {items.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ) : techReady ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-violet-300 bg-white p-5 text-sm text-ifab-text-muted">
          <span role={error ? "alert" : undefined} className={error ? "text-red-700" : undefined}>
            {error ?? "I consigli dell'IA non sono ancora stati generati."}
          </span>
          <button
            type="button"
            onClick={() => void generateAdvice(technology?.recommendation ?? null)}
            className="flex items-center gap-2 rounded-lg bg-ifab-navy px-4 py-2 text-sm font-semibold text-white transition hover:bg-ifab-blue"
          >
            <Sparkles size={16} /> Genera i consigli IA
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-ifab-border bg-white p-5 text-sm text-ifab-text-muted">
          <Lock size={18} className="shrink-0" />
          <span>I consigli dell&apos;IA compaiono qui appena completi la conversazione con l&apos;assistente qui sopra.</span>
        </div>
      )}
    </div>
  );
}
