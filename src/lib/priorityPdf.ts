// PDF finale del percorso (Step 5): riepilogo del caso d'uso con valutazione di
// priorità, tecnologia suggerita e consigli. Si compone con le primitive di
// jsPDF (testo, rettangoli, linee, cerchi) e non fotografando il DOM: il testo
// resta selezionabile e il documento va su più pagine.
//
// Il layout è posizionato a mano, quindi valgono due regole: `y` è sempre il
// bordo superiore del prossimo blocco libero, e ogni blocco chiede spazio con
// `ensure()` prima di disegnare, così nessun blocco finisce a cavallo del piede.

import type { jsPDF as JsPDF } from "jspdf";
import { BLOCK2_SECTIONS, Block2Field, block2ValueLabel, isBlock2ValueFilled } from "@/config/block2Form";
import { PRIORITY_DIMENSIONS, PRIORITY_LEVELS, PRIORITY_QUADRANTS } from "@/config/priorityFramework";
import {
  ASSESSMENT_DIMENSIONS,
  FeasibilityAnswerMap,
  TechnologyFamilyKey,
  TechnologyRecommendation,
  answerLabel,
} from "@/config/techSelector";
import { evaluatePriority } from "./priorityScoring";
import {
  Block2Submission,
  PriorityAdvice,
  PriorityDimension,
  PriorityEvaluation,
  PriorityReflection,
} from "./types";

type RGB = [number, number, number];
type FontStyle = "normal" | "bold" | "italic";

const DIMENSIONS: PriorityDimension[] = ["impact", "effort", "risk", "reuse"];

// --- Palette ----------------------------------------------------------------
const HEADER: RGB = [12, 35, 82];
const GOLD: RGB = [214, 186, 84];
const TITLE: RGB = [30, 41, 59];
const TEXT: RGB = [38, 38, 38];
const MUTED: RGB = [115, 115, 115];
const LABEL: RGB = [100, 100, 100];
const RULE: RGB = [226, 228, 232];
const CARD: RGB = [244, 246, 249];
const ACCENT: RGB = [29, 141, 220];
const SOFT_BLUE: RGB = [234, 243, 252];
const BLUE: RGB = [37, 99, 235];
const GREEN: RGB = [5, 150, 105];
const ORANGE: RGB = [217, 119, 6];
const BROWN: RGB = [180, 83, 9];
const RED: RGB = [220, 38, 38];
const PURPLE: RGB = [124, 58, 237];
const TRACK: RGB = [229, 231, 235];

const PAGE = { left: 48, right: 48, top: 48, bottom: 60 };
const LEADING = 1.42;

const CONFIDENCE_LABEL: Record<string, string> = { alta: "Alta", media: "Media", bassa: "Bassa" };
const CONFIDENCE_COLOR: Record<string, RGB> = { alta: GREEN, media: ORANGE, bassa: RED };

/** Quadrante della mappa delle tecnologie: riga 0 = agisce in autonomia, colonna 0 = regole e dati. */
const TECH_QUADRANT: Record<TechnologyFamilyKey, { row: 0 | 1; col: 0 | 1 }> = {
  rpa: { row: 0, col: 0 },
  aiAgent: { row: 0, col: 1 },
  mlClassification: { row: 1, col: 0 },
  mlRegression: { row: 1, col: 0 },
  mlClustering: { row: 1, col: 0 },
  mlRecommendation: { row: 1, col: 0 },
  decisionSupport: { row: 1, col: 0 },
  genAI: { row: 1, col: 1 },
};

const TECH_AREAS = [
  { row: 0, col: 0, title: "Automatizzare regole", sub: "RPA", color: ORANGE, fill: [253, 246, 236] as RGB },
  { row: 0, col: 1, title: "Orchestrare in autonomia", sub: "AI Agent", color: RED, fill: [253, 241, 241] as RGB },
  { row: 1, col: 0, title: "Analizzare e prevedere", sub: "Machine Learning · Decision Support", color: BLUE, fill: [238, 243, 253] as RGB },
  { row: 1, col: 1, title: "Generare e interpretare", sub: "Generative AI", color: PURPLE, fill: [244, 240, 253] as RGB },
] as const;

export type PriorityPdfInput = {
  participantName: string;
  code: string;
  evaluation: PriorityEvaluation;
  block2?: Block2Submission;
  reflection?: PriorityReflection;
  advice?: PriorityAdvice;
  /** Esito del Technology Feasibility Assessment, se completato in questa visita. */
  technology?: { recommendation: TechnologyRecommendation; answers: FeasibilityAnswerMap };
  now: number;
};

/**
 * I font standard di jsPDF sono WinAnsi: lineette lunghe, apici tipografici e
 * frecce uscirebbero come buchi o caratteri sbagliati.
 */
function clean(text: string): string {
  return text
    .replace(/[—–]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/[←→↔⟷]/g, "-")
    .replace(/ /g, " ")
    .replace(/•/g, "-");
}

function firstSentence(text: string, max: number): string {
  const t = clean(text).replace(/\s+/g, " ").trim();
  const match = t.match(/^(.+?[.!?])(\s|$)/);
  const sentence = match ? match[1] : t;
  if (sentence.length <= max) return sentence;
  const cut = sentence.slice(0, max - 3);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : cut.length).replace(/[,;:]$/, "")}...`;
}

function formatDate(now: number): string {
  return new Date(now).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
}

export async function downloadPriorityPdf(input: PriorityPdfInput) {
  const { default: jsPDF } = await import("jspdf");
  const pdf: JsPDF = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const left = PAGE.left;
  const right = pageWidth - PAGE.right;
  const contentWidth = right - left;
  const values = input.block2?.values ?? {};
  const result = evaluatePriority(input.evaluation.scores, input.block2);
  const levelColor = hexToRgb(PRIORITY_LEVELS[result.level].color);
  const quadrantColor = hexToRgb(PRIORITY_QUADRANTS[result.quadrant].color);
  const tech = input.technology;
  let y = 0;

  // --- Primitive -----------------------------------------------------------

  function font(size: number, style: FontStyle = "normal", color: RGB = TEXT) {
    pdf.setFont("helvetica", style);
    pdf.setFontSize(size);
    pdf.setTextColor(color[0], color[1], color[2]);
  }

  function wrap(text: string, size: number, style: FontStyle, width: number): string[] {
    pdf.setFont("helvetica", style);
    pdf.setFontSize(size);
    return clean(text)
      .split(/\r?\n/)
      .flatMap((p) => (p.trim() ? (pdf.splitTextToSize(p.trim(), width) as string[]) : []));
  }

  const lineH = (size: number) => size * LEADING;

  function ensure(needed: number) {
    if (y + needed <= pageHeight - PAGE.bottom) return;
    pdf.addPage();
    y = PAGE.top;
  }

  /** Righe di testo a partire dal bordo superiore `top`; restituisce il nuovo bordo. */
  function drawLines(lines: string[], x: number, top: number, size: number, style: FontStyle, color: RGB): number {
    font(size, style, color);
    lines.forEach((line, i) => pdf.text(line, x, top + size * 0.9 + i * lineH(size)));
    return top + lines.length * lineH(size);
  }

  /** Paragrafo che scorre sulle pagine, riga per riga. */
  function paragraph(text: string, size: number, opts: { style?: FontStyle; color?: RGB; x?: number; width?: number } = {}) {
    const x = opts.x ?? left;
    const lines = wrap(text, size, opts.style ?? "normal", opts.width ?? right - x);
    for (const line of lines) {
      ensure(lineH(size));
      y = drawLines([line], x, y, size, opts.style ?? "normal", opts.color ?? TEXT);
    }
  }

  function label(text: string, x: number, top: number, color: RGB = LABEL, size = 7): number {
    font(size, "bold", color);
    pdf.text(clean(text).toUpperCase(), x, top + size * 0.9);
    return top + lineH(size) + 1;
  }

  /** Testo verticale (dal basso verso l'alto) centrato su `centerY`; i glifi stanno a sinistra di `x`. */
  function verticalText(text: string, x: number, centerY: number) {
    const w = pdf.getTextWidth(text);
    pdf.text(text, x, centerY + w / 2, { angle: 90 });
  }

  function fill(color: RGB) {
    pdf.setFillColor(color[0], color[1], color[2]);
  }
  function stroke(color: RGB, width = 0.6) {
    pdf.setDrawColor(color[0], color[1], color[2]);
    pdf.setLineWidth(width);
  }

  /** Titolo di sezione con la barretta azzurra a sinistra. */
  function sectionTitle(text: string, keepWith = 60) {
    y += 14;
    ensure(28 + keepWith);
    fill(ACCENT);
    pdf.rect(left, y + 1, 3.5, 17, "F");
    font(14, "bold", TITLE);
    pdf.text(clean(text), left + 12, y + 14);
    y += 30;
  }

  /** Elenco puntato in una colonna, a partire da `top`. Restituisce il nuovo bordo. */
  function bulletList(items: string[], x: number, top: number, width: number, bullet: RGB, size = 9.5, dry = false): number {
    let cursor = top;
    for (const item of items) {
      const lines = wrap(item, size, "normal", width - 11);
      if (!dry) {
        fill(bullet);
        pdf.circle(x + 2.5, cursor + size * 0.6, 1.6, "F");
        drawLines(lines, x + 11, cursor, size, "normal", TEXT);
      }
      cursor += lines.length * lineH(size) + 3;
    }
    return cursor;
  }

  // --- Intestazione ----------------------------------------------------------

  const headerH = 128;
  fill(HEADER);
  pdf.rect(0, 0, pageWidth, headerH, "F");
  fill(GOLD);
  pdf.rect(0, headerH, pageWidth, 3, "F");
  font(8, "bold", [190, 205, 230]);
  pdf.text("IFAB FOUNDATION  ·  WORKSHOP AI ADOPTION  ·  PARTE II", left, 38);
  font(23, "bold", [255, 255, 255]);
  pdf.text("Riepilogo del caso d'uso", left, 70);
  font(10, "normal", [215, 224, 240]);
  pdf.text(clean(`${input.participantName}  ·  Sessione ${input.code}  ·  ${formatDate(input.now)}`), left, 96);
  y = headerH + 3 + 26;

  // --- Caso d'uso e indicatori ----------------------------------------------

  y = label("Il caso d'uso", left, y, LABEL, 7.5);
  const soluzione = typeof values.soluzione === "string" ? values.soluzione : "";
  const problema = typeof values.problema === "string" ? values.problema : "";
  const titolo = soluzione || problema ? firstSentence(soluzione || problema, 120) : `Caso d'uso di ${input.participantName}`;
  y = drawLines(wrap(titolo, 15, "bold", contentWidth), left, y + 2, 15, "bold", TITLE) + 14;

  type Card = { label: string; value: string; note: string; color: RGB; valueSize?: number };
  const riskCriterion = PRIORITY_DIMENSIONS.risk.criteria.find((c) => c.score === input.evaluation.scores.risk);
  const cards: Card[] = [
    { label: "Priority score", value: `${result.score}/20`, note: `Priorità ${result.levelLabel.toLowerCase()}`, color: levelColor },
    { label: "Quadrante", value: result.quadrantLabel, note: "Impact × Effort", color: quadrantColor },
  ];
  if (tech) {
    cards.push({
      label: "Tecnologia",
      value: tech.recommendation.primary.label.replace(/^Machine Learning\s*-\s*/, "ML "),
      note: `Fattibilità ${CONFIDENCE_LABEL[tech.recommendation.primary.confidence].toLowerCase()}`,
      color: BLUE,
      valueSize: 12,
    });
  }
  cards.push({
    label: "Rischio",
    value: `${input.evaluation.scores.risk}/5`,
    note: result.riskVeto ? "Veto: serve Legal/Compliance" : riskCriterion?.label ?? "",
    color: result.riskVeto ? RED : TITLE,
  });

  const gap = 10;
  const cardW = (contentWidth - gap * (cards.length - 1)) / cards.length;
  const cardH = 70;
  ensure(cardH);
  cards.forEach((card, i) => {
    const x = left + i * (cardW + gap);
    fill(CARD);
    pdf.roundedRect(x, y, cardW, cardH, 5, 5, "F");
    fill(card.color);
    pdf.rect(x, y, 3, cardH, "F");
    label(card.label, x + 12, y + 11, LABEL, 6.5);
    const size = card.valueSize ?? 15;
    const valueLines = wrap(card.value, size, "bold", cardW - 20).slice(0, 2);
    drawLines(valueLines, x + 12, y + 25, size, "bold", card.color);
    font(7, "normal", MUTED);
    pdf.text(wrap(card.note, 7, "normal", cardW - 20)[0] ?? "", x + 12, y + cardH - 9);
  });
  y += cardH + 18;

  // --- Sintesi -----------------------------------------------------------------

  if (problema) {
    const sintesi = wrap(problema, 10, "normal", contentWidth - 32);
    const shown = sintesi.length > 9 ? [...sintesi.slice(0, 8), `${sintesi[8].replace(/\s*\S*$/, "")}...`] : sintesi;
    const boxH = 30 + shown.length * lineH(10) + 12;
    ensure(boxH);
    fill(SOFT_BLUE);
    pdf.roundedRect(left, y, contentWidth, boxH, 6, 6, "F");
    label("Il problema in sintesi", left + 16, y + 14, ACCENT, 7);
    drawLines(shown, left + 16, y + 28, 10, "normal", TEXT);
    y += boxH + 6;
  }

  // --- Informazioni raccolte -----------------------------------------------

  const isShort = (field: Block2Field, text: string) => field.type !== "textarea" && text.length <= 70 && !text.includes("\n");

  const sections = BLOCK2_SECTIONS.map((section) => ({
    section,
    fields: section.fields.filter((f) => isBlock2ValueFilled(values[f.id])),
  })).filter((s) => s.fields.length > 0);

  if (sections.length > 0) {
    sectionTitle("Le informazioni raccolte");
    sections.forEach(({ section, fields }, index) => {
      ensure(60);
      font(10, "bold", TITLE);
      pdf.text(clean(`${index + 1}. ${section.title}`), left, y + 9);
      y += 18;

      // Campi brevi a coppie su due colonne, campi descrittivi a tutta larghezza.
      let pending: { field: Block2Field; text: string }[] = [];
      const colW = (contentWidth - 20) / 2;
      const flushShort = () => {
        for (let i = 0; i < pending.length; i += 2) {
          const pair = pending.slice(i, i + 2);
          const heights = pair.map(({ text }) =>
            lineH(7) + 1 + wrap(text, 9.5, "normal", colW).length * lineH(9.5)
          );
          ensure(Math.max(...heights) + 8);
          pair.forEach(({ field, text }, col) => {
            const x = left + col * (colW + 20);
            const top = label(field.label, x, y);
            drawLines(wrap(text, 9.5, "normal", colW), x, top, 9.5, "normal", TEXT);
          });
          y += Math.max(...heights) + 8;
        }
        pending = [];
      };

      for (const field of fields) {
        const text = block2ValueLabel(field, values[field.id]);
        if (isShort(field, text)) {
          pending.push({ field, text });
          continue;
        }
        flushShort();
        ensure(lineH(7) + 2 * lineH(9.5) + 8);
        y = label(field.label, left, y);
        paragraph(text, 9.5);
        y += 8;
      }
      flushShort();
      y += 4;
    });
  }

  // --- Valutazione di priorità ---------------------------------------------

  {
    const colW = 215;
    const chartX = left + colW + 36;
    const chartW = right - chartX;

    // Altezza della colonna sinistra, per tenerla intera sulla pagina.
    const dimBlocks = DIMENSIONS.map((dimension) => {
      const config = PRIORITY_DIMENSIONS[dimension];
      const score = input.evaluation.scores[dimension];
      const criterion = config.criteria.find((c) => c.score === score);
      const desc = wrap(`${criterion?.label ?? ""}: ${criterion?.description ?? ""}`, 8, "normal", colW);
      const why = input.evaluation.rationale?.[dimension]
        ? wrap(`La tua motivazione: ${input.evaluation.rationale[dimension]}`, 8, "italic", colW)
        : [];
      return { dimension, config, score, desc, why, height: 30 + desc.length * lineH(8) + why.length * lineH(8) + 10 };
    });
    const leftH = dimBlocks.reduce((sum, b) => sum + b.height, 0) + 30;
    const chartH = 190;
    sectionTitle("Valutazione di priorità", Math.min(Math.max(leftH, chartH + 90), 560));

    const top = y;
    let ly = top;
    for (const block of dimBlocks) {
      const positive = block.dimension === "impact" || block.dimension === "reuse";
      const barColor = positive ? ACCENT : BROWN;
      font(10, "bold", TITLE);
      pdf.text(block.config.label, left, ly + 9);
      pdf.text(`${block.score}/5`, left + colW, ly + 9, { align: "right" });
      const segW = (colW - 4 * 4) / 5;
      for (let i = 0; i < 5; i++) {
        fill(i < block.score ? barColor : TRACK);
        pdf.roundedRect(left + i * (segW + 4), ly + 15, segW, 5, 2.5, 2.5, "F");
      }
      let cursor = drawLines(block.desc, left, ly + 26, 8, "normal", MUTED);
      if (block.why.length) cursor = drawLines(block.why, left, cursor, 8, "italic", TEXT);
      ly = cursor + 10;
    }
    ly = drawLines(
      wrap("Impact e Reuse: alto è meglio. Effort e Risk: alto è più costoso o rischioso.", 8, "normal", colW),
      left,
      ly,
      8,
      "normal",
      MUTED
    );

    // Matrice Impact × Effort (Effort basso in alto, come nell'app).
    const px = chartX + 22;
    const pw = chartW - 22;
    const py = top + 4;
    const ph = chartH - 30;
    const cx = (impact: number) => px + ((impact - 1) / 4) * pw;
    const cy = (effort: number) => py + ((effort - 1) / 4) * ph;
    stroke(RULE);
    pdf.rect(px, py, pw, ph, "S");
    fill([232, 246, 240]);
    pdf.rect(cx(3.5), py, cx(5) - cx(3.5), cy(2.5) - py, "F");
    stroke([203, 213, 225], 0.6);
    pdf.setLineDashPattern([3, 3], 0);
    pdf.line(cx(3.5), py, cx(3.5), py + ph);
    pdf.line(px, cy(2.5), px + pw, cy(2.5));
    pdf.setLineDashPattern([], 0);
    stroke(RULE);
    pdf.rect(px, py, pw, ph, "S");
    font(8, "bold", [100, 116, 139]);
    pdf.text("Fill-in", px + pw * 0.27, py + 13, { align: "center" });
    pdf.text("Quick Win", px + pw * 0.78, py + 13, { align: "center" });
    pdf.text("Money Pit", px + pw * 0.27, py + ph - 7, { align: "center" });
    pdf.text("Strategic Bet", px + pw * 0.78, py + ph - 7, { align: "center" });
    font(7, "normal", MUTED);
    for (let v = 1; v <= 5; v++) {
      pdf.text(String(v), cx(v), py + ph + 10, { align: "center" });
      pdf.text(String(v), px - 6, cy(v) + 2.5, { align: "right" });
    }
    font(8, "normal", TEXT);
    pdf.text("Impact", px + pw / 2, py + ph + 22, { align: "center" });
    verticalText("Effort (basso in alto)", px - 14, py + ph / 2);
    const dotX = cx(input.evaluation.scores.impact);
    const dotY = cy(input.evaluation.scores.effort);
    fill(result.riskVeto ? RED : quadrantColor);
    stroke([255, 255, 255], 1.5);
    pdf.circle(dotX, dotY, 6, "FD");
    font(8, "bold", TITLE);
    if (input.evaluation.scores.effort >= 4) {
      // In basso c'è l'etichetta del quadrante: il nome va sopra il punto.
      pdf.text(clean(input.participantName), dotX, dotY - 10, { align: "center" });
    } else {
      const toLeft = input.evaluation.scores.impact >= 4;
      pdf.text(clean(input.participantName), toLeft ? dotX - 10 : dotX + 10, dotY + 3, { align: toLeft ? "right" : "left" });
    }

    // Esito sotto la matrice.
    let ry = py + ph + 34;
    font(16, "bold", levelColor);
    pdf.text(clean(`${result.score}/20 · Priorità ${result.levelLabel}`), chartX, ry + 14);
    ry += 24;
    ry = drawLines(wrap(`${result.quadrantLabel}: ${result.quadrantStrategy}`, 9, "normal", chartW), chartX, ry, 9, "normal", TEXT);
    ry = drawLines(wrap(result.action, 8.5, "normal", chartW), chartX, ry + 2, 8.5, "normal", MUTED);
    if (result.riskVeto) {
      ry = drawLines(
        wrap("Veto rischio: prima dell'approvazione serve una valutazione con Legal/Compliance.", 8.5, "bold", chartW),
        chartX, ry + 4, 8.5, "bold", RED
      );
    }
    if (result.ethicalReviewRequired) {
      ry = drawLines(
        wrap("Il caso impatta persone specifiche: serve una valutazione etica esplicita.", 8.5, "normal", chartW),
        chartX, ry + 4, 8.5, "normal", BROWN
      );
    }
    y = Math.max(ly, ry) + 8;

    if (input.evaluation.boardNotes) {
      ensure(40);
      y = label("Note della valutazione", left, y);
      paragraph(input.evaluation.boardNotes, 9.5);
    }
  }

  // --- Tecnologia suggerita ------------------------------------------------

  if (tech) {
    const rec = tech.recommendation.primary;
    const place = TECH_QUADRANT[rec.key];
    const area = TECH_AREAS.find((a) => a.row === place.row && a.col === place.col)!;
    const colW = 230;
    const chartX = left + colW + 34;
    const chartW = right - chartX;

    const leftDry = (() => {
      let h = lineH(20) + 26;
      h += lineH(7) + 1 + bulletList(rec.reasons, 0, 0, colW, ACCENT, 9.5, true);
      if (rec.prerequisitesPresent.length) h += lineH(7) + 1 + bulletList(rec.prerequisitesPresent, 0, 0, colW, GREEN, 9.5, true);
      if (rec.prerequisitesToVerify.length) h += lineH(7) + 1 + bulletList(rec.prerequisitesToVerify, 0, 0, colW, ORANGE, 9.5, true);
      return h;
    })();
    sectionTitle("Tecnologia suggerita", Math.max(leftDry, 200));

    const top = y;
    let ly = drawLines(wrap(rec.label, 20, "bold", contentWidth), left, top, 20, "bold", TITLE) + 6;

    // Etichette a pillola: fattibilità e area.
    let pillX = left;
    const pill = (text: string, color: RGB) => {
      font(7, "bold", [255, 255, 255]);
      const w = pdf.getTextWidth(text) + 14;
      fill(color);
      pdf.roundedRect(pillX, ly, w, 14, 7, 7, "F");
      pdf.text(text, pillX + 7, ly + 9.5);
      pillX += w + 6;
    };
    pill(`FATTIBILITÀ ${CONFIDENCE_LABEL[rec.confidence].toUpperCase()}`, CONFIDENCE_COLOR[rec.confidence]);
    pill(area.title.toUpperCase(), area.color);
    ly += 24;

    const chartTop = ly;
    ly = label("Perché", left, ly);
    ly = bulletList(rec.reasons, left, ly, colW, ACCENT);
    if (rec.prerequisitesPresent.length) {
      ly = label("Prerequisiti già presenti", left, ly + 2);
      ly = bulletList(rec.prerequisitesPresent, left, ly, colW, GREEN);
    }
    if (rec.prerequisitesToVerify.length) {
      ly = label("Da verificare", left, ly + 2);
      ly = bulletList(rec.prerequisitesToVerify, left, ly, colW, ORANGE);
    }

    // Mappa delle tecnologie: autonomia in verticale, tipo di contenuto in orizzontale.
    const mx = chartX + 16;
    const mw = chartW - 16;
    const mh = 180;
    const cellW = mw / 2;
    const cellH = mh / 2;
    for (const a of TECH_AREAS) {
      const ax = mx + a.col * cellW;
      const ay = chartTop + a.row * cellH;
      fill(a.fill);
      pdf.rect(ax, ay, cellW, cellH, "F");
      font(8, "bold", a.color);
      pdf.text(a.title, ax + cellW / 2, ay + 13, { align: "center" });
      font(6.5, "normal", MUTED);
      pdf.text(clean(a.sub), ax + cellW / 2, ay + 22, { align: "center" });
    }
    stroke([255, 255, 255], 1.5);
    pdf.line(mx + cellW, chartTop, mx + cellW, chartTop + mh);
    pdf.line(mx, chartTop + cellH, mx + mw, chartTop + cellH);
    const dotX = mx + place.col * cellW + cellW * 0.32;
    const dotY = chartTop + place.row * cellH + cellH * 0.62;
    fill(area.color);
    pdf.circle(dotX, dotY, 4, "F");
    font(7.5, "bold", TITLE);
    const dotLabel = wrap(input.participantName, 7.5, "bold", cellW * 0.62)[0] ?? "";
    pdf.text(dotLabel, dotX + 8, dotY + 2.5);
    font(7, "normal", TEXT);
    verticalText("Supporta la persona  -  Agisce in autonomia", mx - 5, chartTop + mh / 2);
    pdf.text("Regole e dati strutturati  -  Interpretazione e contenuti", mx + mw / 2, chartTop + mh + 12, { align: "center" });

    y = Math.max(ly, chartTop + mh + 20) + 8;

    // Rischio e MVP su due colonne.
    const halfW = (contentWidth - 24) / 2;
    const riskLines = wrap(rec.mainRisk, 9.5, "normal", halfW);
    const mvpLines = wrap(rec.mvpApproach, 9.5, "normal", halfW);
    const rowH = lineH(7) + 1 + Math.max(riskLines.length, mvpLines.length) * lineH(9.5);
    ensure(rowH + 8);
    drawLines(riskLines, left, label("Rischio principale", left, y), 9.5, "normal", TEXT);
    drawLines(mvpLines, left + halfW + 24, label("Come partire (MVP)", left + halfW + 24, y), 9.5, "normal", TEXT);
    y += rowH + 10;

    if (tech.recommendation.alternative) {
      ensure(40);
      y = label("Alternativa da considerare", left, y);
      paragraph(`${tech.recommendation.alternative.label}. ${tech.recommendation.alternative.whatWouldDecide}`, 9.5);
      y += 8;
    }

    const answers = ASSESSMENT_DIMENSIONS.filter((d) => tech.answers[d.key]).map(
      (d) => `${d.title}: ${answerLabel(tech.answers[d.key]!)}`
    );
    if (answers.length) {
      ensure(40);
      y = label("Le risposte su cui si basa", left, y);
      paragraph(answers.join("  ·  "), 8.5, { color: MUTED });
    }
  }

  // --- Considerazioni del partecipante -------------------------------------

  if (input.reflection?.text.trim()) {
    sectionTitle("Le tue considerazioni", 50);
    const lines = wrap(input.reflection.text, 10, "italic", contentWidth - 18);
    // Il filetto verticale accompagna il testo pagina per pagina.
    for (const line of lines) {
      ensure(lineH(10));
      fill(RULE);
      pdf.rect(left, y, 2.5, lineH(10), "F");
      y = drawLines([line], left + 14, y, 10, "italic", TEXT);
    }
  }

  // --- Consigli e prossimi passi -------------------------------------------

  if (input.advice && input.reflection) {
    sectionTitle("Consigli e prossimi passi", 80);
    paragraph(input.advice.summary, 10.5);
    y += 14;

    const columns = [
      { title: "Punti di forza", items: input.advice.strengths, color: GREEN },
      { title: "Attenzioni", items: input.advice.cautions, color: BROWN },
      { title: "Prossimi passi", items: input.advice.nextSteps, color: ACCENT },
    ].filter((c) => c.items.length > 0);

    if (columns.length) {
      const colGap = 20;
      const colW = (contentWidth - colGap * (columns.length - 1)) / columns.length;
      const heights = columns.map((c) => 22 + bulletList(c.items, 0, 0, colW, c.color, 9, true));
      ensure(Math.max(...heights));
      columns.forEach((c, i) => {
        const x = left + i * (colW + colGap);
        fill(c.color);
        pdf.rect(x, y, colW, 2.5, "F");
        label(c.title, x, y + 12, c.color, 7.5);
        bulletList(c.items, x, y + 26, colW, c.color, 9);
      });
      y += Math.max(...heights) + 6;
    }
  }

  // --- Piede su ogni pagina (il totale si sa solo alla fine) ---------------

  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    const footerY = pageHeight - 30;
    stroke(RULE, 0.5);
    pdf.line(left, footerY - 12, right, footerY - 12);
    font(7.5, "normal", MUTED);
    pdf.text(clean(`Workshop AI Adoption · IFAB Foundation · ${input.participantName}`), left, footerY);
    pdf.text(`${i} / ${pages}`, right, footerY, { align: "right" });
  }

  const slug = input.participantName.trim().replace(/\s+/g, "_").replace(/[^\w-]/g, "") || "partecipante";
  pdf.save(`riepilogo-ai-adoption-${slug}.pdf`);
}

function hexToRgb(hex: string): RGB {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
