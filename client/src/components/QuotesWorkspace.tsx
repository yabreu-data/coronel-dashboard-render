import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  CheckCircle2,
  Copy,
  FileText,
  MessageSquareText,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import DatePickerField from "@/components/DatePickerField";

export type QuoteLineItem = {
  name: string;
  units: number;
  unitPriceCents: number;
};

type QuoteCatalogItem = {
  id: number;
  name: string;
  category: string;
  unitPriceCents: number;
  specialPriceCents: number | null;
  minVolumeForSpecial: number;
  active: number;
};

type EventQuoteRow = {
  id: number;
  clientName: string;
  phone: string;
  eventConcept?: string;
  eventDate: string;
  eventTime: string;
  modality: string;
  zone: string;
  address: string;
  chairCount: number;
  stayDuration: string;
  itemsJson: string;
  localRentalCents: number;
  courtesyText: string;
  advanceCents: number;
  totalCents: number;
  considerationsText: string;
  status: "borrador" | "enviado" | "reservado" | "cancelado";
  createdBy: string;
  createdAt: Date | string;
  updatedAt: Date | string;
};

const DEFAULT_COURTESY =
  "1 Ronda de Sangría o Pisco Sour (Brindis) o 2 Tequeños rellenos de Pollo a la Brasa por plato.";

const DEFAULT_CONSIDERATIONS = [
  "Tu reserva queda confirmada con el adelanto a cuenta.",
  "El monto restante se cancela el día del servicio.",
  "Si necesitas cambiar la fecha, la hora o la cantidad de platos, avísanos con tiempo y lo coordinamos con gusto.",
].join("\n");

const STATUS_LABELS: Record<EventQuoteRow["status"], string> = {
  borrador: "Borrador",
  enviado: "Enviado",
  reservado: "Reservado",
  cancelado: "Cancelado",
};

const formatSoles = (cents: number) => `S/ ${(cents / 100).toFixed(2)}`;
const solesToCents = (value: string) => {
  const num = Number(value.replace(",", "."));
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
};
const centsToInput = (cents: number) => (cents / 100).toFixed(2);

const normalizeText = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const parseItems = (json: string): QuoteLineItem[] => {
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(item => ({
      name: String(item?.name ?? ""),
      units: Math.max(0, Number(item?.units ?? 0)),
      unitPriceCents: Math.max(0, Number(item?.unitPriceCents ?? 0)),
    }));
  } catch {
    return [];
  }
};

let quoteAssetsPromise: Promise<{
  logo: string | null;
  logoWhite: string | null;
  signature: string | null;
  pattern: string | null;
  patternRatio: number;
}> | null = null;

function loadQuotePdfAssets() {
  if (quoteAssetsPromise) return quoteAssetsPromise;
  const toDataUrl = async (src: string) => {
    try {
      const response = await fetch(src);
      if (!response.ok) return null;
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.startsWith("image/")) return null;
      const blob = await response.blob();
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  };
  const preparePattern = async (dataUrl: string | null) => {
    if (!dataUrl || typeof document === "undefined") {
      return { pattern: dataUrl, ratio: 0.52 };
    }
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = dataUrl;
      });
      const w = img.naturalWidth || 1200;
      const h = img.naturalHeight || 620;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return { pattern: dataUrl, ratio: h / w };
      ctx.globalAlpha = 0.15;
      ctx.drawImage(img, 0, 0, w, h);
      return { pattern: canvas.toDataURL("image/png"), ratio: h / w };
    } catch {
      return { pattern: dataUrl, ratio: 0.52 };
    }
  };
  const fontsReady =
    typeof document !== "undefined" && document.fonts
      ? Promise.all([
          document.fonts.load('800 32px "Plus Jakarta Sans"').catch(() => []),
          document.fonts.load('700 20px "Plus Jakarta Sans"').catch(() => []),
          document.fonts.load('500 14px "Plus Jakarta Sans"').catch(() => []),
          document.fonts.ready.catch(() => undefined),
        ])
      : Promise.resolve();
  quoteAssetsPromise = Promise.all([
    toDataUrl("/manus-storage/logo-coronel.png"),
    toDataUrl("/manus-storage/logo-blanco.png"),
    toDataUrl("/manus-storage/firma-jorge.png"),
    toDataUrl("/manus-storage/patron-coronel.png").then(preparePattern),
    fontsReady,
  ]).then(([logo, logoWhite, signature, pat]) => ({
    logo,
    logoWhite: logoWhite || logo,
    signature,
    pattern: pat.pattern,
    patternRatio: pat.ratio,
  }));
  return quoteAssetsPromise;
}

function paintPdfPattern(
  doc: jsPDF,
  pattern: string | null,
  patternRatio: number,
  pageW: number,
  pageH: number,
  startY = 20
) {
  if (!pattern) return;
  try {
    const tileW = 360;
    const tileH = Math.max(160, Math.round(tileW * (patternRatio || 0.52)));
    for (let x = -10; x < pageW; x += tileW) {
      for (let y = startY; y < pageH - 36; y += tileH) {
        doc.addImage(pattern, "PNG", x, y, tileW, tileH, undefined, "FAST");
      }
    }
  } catch {
    // ignora patrón si falla decodificación
  }
}

type PdfTextSegment = {
  text: string;
  color: readonly [number, number, number];
};

function drawPdfAppTitle(
  doc: jsPDF,
  segments: PdfTextSegment[],
  opts: {
    x: number;
    y: number;
    fontSize: number;
    align?: "left" | "right" | "center";
    weight?: 600 | 700 | 800;
    letterSpacingEm?: number;
  }
) {
  const {
    x,
    y,
    fontSize,
    align = "left",
    weight = 800,
    letterSpacingEm = -0.04,
  } = opts;
  const fullText = segments.map(s => s.text).join("");
  if (typeof document !== "undefined") {
    try {
      const scale = 4;
      const pxSize = fontSize * scale;
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d") as
        | (CanvasRenderingContext2D & { letterSpacing?: string })
        | null;
      if (ctx) {
        const fontSpec = `${weight} ${pxSize}px "Plus Jakarta Sans", "Inter", system-ui, sans-serif`;
        ctx.font = fontSpec;
        if ("letterSpacing" in ctx) {
          ctx.letterSpacing = `${letterSpacingEm}em`;
        }
        const totalW = segments.reduce(
          (sum, seg) => sum + ctx.measureText(seg.text).width,
          0
        );
        const padX = 4 * scale;
        const padY = 4 * scale;
        canvas.width = Math.max(1, Math.ceil(totalW + padX * 2));
        canvas.height = Math.max(1, Math.ceil(pxSize * 1.28 + padY * 2));
        ctx.font = fontSpec;
        if ("letterSpacing" in ctx) {
          ctx.letterSpacing = `${letterSpacingEm}em`;
        }
        ctx.textBaseline = "alphabetic";
        let cursorX = padX;
        const baseLineY = pxSize + padY * 0.45;
        for (const seg of segments) {
          ctx.fillStyle = `rgb(${seg.color[0]}, ${seg.color[1]}, ${seg.color[2]})`;
          ctx.fillText(seg.text, cursorX, baseLineY);
          cursorX += ctx.measureText(seg.text).width;
        }
        const wPt = canvas.width / scale;
        const hPt = canvas.height / scale;
        const drawX =
          align === "right"
            ? x - wPt + padX / scale
            : align === "center"
              ? x - wPt / 2
              : x - padX / scale;
        const drawY = y - fontSize - (padY * 0.45) / scale;
        doc.addImage(
          canvas.toDataURL("image/png"),
          "PNG",
          drawX,
          drawY,
          wPt,
          hPt,
          undefined,
          "FAST"
        );
        return;
      }
    } catch {
      // fallback a helvetica
    }
  }
  const firstColor = segments[0]?.color ?? [20, 92, 54];
  doc.setTextColor(firstColor[0], firstColor[1], firstColor[2]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(fontSize);
  doc.text(fullText, x, y, { align });
}

function drawJorgeSignature(
  doc: jsPDF,
  centerX: number,
  topY: number,
  signature: string | null
) {
  if (signature) {
    try {
      doc.addImage(
        signature,
        "PNG",
        centerX - 60,
        topY + 2,
        120,
        36,
        undefined,
        "FAST"
      );
    } catch {
      // fallback abajo si falla imagen
    }
  } else if (typeof document !== "undefined") {
    try {
      const scale = 3;
      const w = 170;
      const h = 42;
      const canvas = document.createElement("canvas");
      canvas.width = w * scale;
      canvas.height = h * scale;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.fillStyle = "rgb(20, 72, 44)";
        ctx.font = 'italic 600 22px "Georgia", "Times New Roman", cursive, serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Jorge Cárdenas", w / 2, 18);
        doc.addImage(
          canvas.toDataURL("image/png"),
          "PNG",
          centerX - w / 2,
          topY,
          w,
          h,
          undefined,
          "FAST"
        );
      }
    } catch {
      // ignora firma si falla canvas
    }
  }
  doc.setDrawColor(175, 192, 181);
  doc.setLineWidth(0.8);
  doc.line(centerX - 78, topY + 40, centerX + 78, topY + 40);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(26, 36, 30);
  doc.text("Jorge Cárdenas", centerX, topY + 52, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(96, 110, 102);
  doc.text("Gerente General · Restaurante Coronel", centerX, topY + 63, {
    align: "center",
  });
}

function drawPdfHeroBanner(
  doc: jsPDF,
  opts: {
    logo: string | null;
    margin: number;
    pageW: number;
    kicker: string;
    titleSegments: PdfTextSegment[];
    subtitle: string;
  }
) {
  const { logo, margin, pageW, kicker, titleSegments, subtitle } = opts;

  // Línea sutil superior de marca
  doc.setFillColor(20, 92, 54);
  doc.rect(0, 0, pageW, 3, "F");

  if (logo) {
    try {
      doc.addImage(logo, "PNG", margin, 26, 88, 50, undefined, "FAST");
    } catch {
      // ignora logo
    }
  }

  doc.setTextColor(138, 150, 142);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text(kicker, pageW - margin, 32, { align: "right" });

  drawPdfAppTitle(doc, titleSegments, {
    x: pageW - margin,
    y: 55,
    fontSize: 20,
    align: "right",
    weight: 800,
    letterSpacingEm: -0.04,
  });

  doc.setTextColor(88, 102, 94);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.text(subtitle, pageW - margin, 72, { align: "right" });

  doc.setDrawColor(218, 228, 221);
  doc.setLineWidth(0.8);
  doc.line(margin, 90, pageW - margin, 90);
}

async function generateBudgetPdf(quote: {
  clientName: string;
  phone: string;
  eventConcept?: string;
  eventDate: string;
  eventTime?: string;
  modality?: string;
  zone?: string;
  stayDuration: string;
  chairCount: number;
  items: QuoteLineItem[];
  localRentalCents: number;
  courtesyText: string;
  advanceCents: number;
  totalCents: number;
  considerationsText?: string;
}) {
  const { logo, signature, pattern, patternRatio } = await loadQuotePdfAssets();
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentW = pageW - margin * 2;
  const forest = [20, 92, 54] as const;
  const sage = [46, 134, 82] as const;
  const gold = [194, 134, 38] as const;
  const ink = [26, 36, 30] as const;
  const muted = [96, 110, 102] as const;
  const border = [220, 230, 223] as const;

  paintPdfPattern(doc, pattern, patternRatio, pageW, pageH, 20);

  drawPdfHeroBanner(doc, {
    logo,
    margin,
    pageW,
    kicker: "RESTAURANTE CORONEL · COMAS, LIMA",
    titleSegments: [
      { text: "Presupuesto ", color: forest },
      { text: "para evento.", color: sage },
    ],
    subtitle: `Preparado para ${quote.clientName || "ti"} · Estancia: ${quote.stayDuration || "3 a 3.5 horas"}`,
  });

  // Datos del evento sobre papel limpio (sin cajas pesadas)
  const col2X = margin + contentW / 2 + 12;
  const drawMeta = (x: number, y: number, label: string, val: string) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...muted);
    doc.text(`${label}:`, x, y);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...ink);
    doc.text(val || "Por confirmar", x + 66, y);
  };
  drawMeta(margin, 114, "Cliente", quote.clientName || "Por definir");
  drawMeta(col2X, 114, "Teléfono", quote.phone || "—");
  drawMeta(
    margin,
    133,
    "Fecha / Hora",
    `${quote.eventDate || "Por confirmar"}${quote.eventTime ? ` · ${quote.eventTime}` : ""}`
  );
  drawMeta(
    col2X,
    133,
    "Personas",
    `${quote.chairCount} invitados`
  );
  drawMeta(
    margin,
    152,
    "Modalidad",
    `${quote.modality || "En local"}${quote.zone ? ` · ${quote.zone}` : ""}`
  );
  const totalPlates = quote.items.reduce((sum, i) => sum + i.units, 0);
  drawMeta(col2X, 152, "Platos", `${totalPlates} platos reservados`);
  let budgetTableStartY = 184;
  if (quote.eventConcept?.trim()) {
    drawMeta(margin, 171, "Motivo", quote.eventConcept.trim());
    doc.setDrawColor(...border);
    doc.setLineWidth(0.7);
    doc.line(margin, 187, pageW - margin, 187);
    budgetTableStartY = 202;
  } else {
    doc.setDrawColor(...border);
    doc.setLineWidth(0.7);
    doc.line(margin, 168, pageW - margin, 168);
  }

  const tableRows: string[][] = quote.items.map(item => [
    item.name,
    String(item.units),
    formatSoles(item.unitPriceCents),
    formatSoles(item.units * item.unitPriceCents),
  ]);
  if (quote.localRentalCents > 0) {
    tableRows.push([
      "Alquiler de local / espacio",
      "1",
      formatSoles(quote.localRentalCents),
      formatSoles(quote.localRentalCents),
    ]);
  }

  autoTable(doc, {
    head: [["Concepto", "Cant.", "Precio Unit.", "Subtotal"]],
    body: tableRows,
    startY: budgetTableStartY,
    margin: { left: margin, right: margin, bottom: 92 },
    theme: "plain",
    styles: {
      font: "helvetica",
      fontSize: 9.2,
      cellPadding: { top: 8, right: 8, bottom: 8, left: 8 },
      textColor: [...ink],
      lineColor: [230, 236, 232],
      lineWidth: { bottom: 0.4 },
    },
    headStyles: {
      fillColor: [238, 245, 240],
      textColor: [20, 92, 54],
      fontStyle: "bold",
      fontSize: 8.8,
      lineWidth: { bottom: 0.8 },
      lineColor: [206, 224, 212],
    },
    columnStyles: {
      1: { halign: "center", cellWidth: 64 },
      2: { halign: "right", cellWidth: 78 },
      3: { halign: "right", cellWidth: 82, fontStyle: "bold" },
    },
  });

  let finalY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? 320) + 16;

  if (quote.courtesyText.trim()) {
    const wrappedC = doc.splitTextToSize(
      quote.courtesyText.trim(),
      contentW - 24
    );
    const cHeight = wrappedC.length * 12 + 22;
    if (finalY + cHeight > pageH - 160) {
      doc.addPage();
      paintPdfPattern(doc, pattern, patternRatio, pageW, pageH, 20);
      finalY = 48;
    }
    doc.setFillColor(252, 248, 238);
    doc.setDrawColor(232, 218, 186);
    doc.roundedRect(margin, finalY, contentW, cHeight, 6, 6, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...gold);
    doc.text("Cortesía de la casa:", margin + 12, finalY + 14);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...ink);
    doc.text(wrappedC, margin + 12, finalY + 28);
    finalY += cHeight + 16;
  }

  if (finalY > pageH - 185) {
    doc.addPage();
    paintPdfPattern(doc, pattern, patternRatio, pageW, pageH, 20);
    finalY = 48;
  }

  const remaining = Math.max(0, quote.totalCents - quote.advanceCents);
  const perPerson =
    quote.chairCount > 0 ? Math.round(quote.totalCents / quote.chairCount) : 0;

  // Bloque limpio de resumen de inversión
  doc.setDrawColor(...border);
  doc.setLineWidth(0.8);
  doc.line(margin, finalY, pageW - margin, finalY);
  const sumY = finalY + 22;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...muted);
  doc.text("Adelanto para reservar:", margin, sumY);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...ink);
  doc.text(formatSoles(quote.advanceCents), margin + 118, sumY);

  doc.setFont("helvetica", "normal");
  doc.setTextColor(...muted);
  doc.text("Saldo el día del evento:", margin, sumY + 17);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...ink);
  doc.text(formatSoles(remaining), margin + 118, sumY + 17);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...muted);
  doc.text("TOTAL", pageW - margin, sumY - 2, { align: "right" });
  drawPdfAppTitle(doc, [{ text: formatSoles(quote.totalCents), color: forest }], {
    x: pageW - margin,
    y: sumY + 17,
    fontSize: 17,
    align: "right",
    weight: 800,
    letterSpacingEm: -0.03,
  });
  if (perPerson > 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...sage);
    doc.text(
      `Aprox. ${formatSoles(perPerson)} por persona`,
      pageW - margin,
      sumY + 31,
      { align: "right" }
    );
  }

  const consText = (quote.considerationsText || DEFAULT_CONSIDERATIONS)
    .split("\n")
    .map(l => l.trim())
    .filter(Boolean);
  let sigBaseY = sumY + 56;
  if (consText.length) {
    let cy = sumY + 54;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(...forest);
    doc.text("Ten en cuenta:", margin, cy);
    cy += 14;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.6);
    doc.setTextColor(...muted);
    consText.slice(0, 4).forEach(line => {
      const wrapped = doc.splitTextToSize(`• ${line}`, contentW);
      doc.text(wrapped, margin, cy);
      cy += wrapped.length * 12 + 3;
    });
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8.6);
    doc.setTextColor(...sage);
    doc.text(
      "Cualquier ajuste en platos, horarios o cortesías lo coordinamos contigo con gusto.",
      margin,
      cy + 4
    );
    sigBaseY = cy + 24;
  }

  if (sigBaseY > pageH - 115) {
    doc.addPage();
    paintPdfPattern(doc, pattern, patternRatio, pageW, pageH, 20);
    sigBaseY = 48;
  }
  drawJorgeSignature(doc, pageW / 2, Math.max(sigBaseY, pageH - 122), signature);

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(...border);
    doc.line(margin, pageH - 40, pageW - margin, pageH - 40);
    doc.setTextColor(...muted);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(
      "Jorge Cárdenas · Gerente General · Coronel  |  +51 902 670 076  |  Comas, Lima, Perú",
      pageW / 2,
      pageH - 24,
      { align: "center" }
    );
  }

  const slug = (quote.clientName || "cliente")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
  return { doc, filename: `presupuesto-coronel-${slug}.pdf` };
}

async function generateReservationPdf(quote: {
  clientName: string;
  phone: string;
  eventConcept?: string;
  eventDate: string;
  eventTime: string;
  modality: string;
  zone: string;
  address: string;
  chairCount: number;
  stayDuration: string;
  items: QuoteLineItem[];
  localRentalCents: number;
  courtesyText: string;
  advanceCents: number;
  totalCents: number;
  considerationsText: string;
  status?: EventQuoteRow["status"];
}) {
  const { logo, signature, pattern, patternRatio } = await loadQuotePdfAssets();
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 48;
  const contentW = pageW - margin * 2;
  const forest = [20, 92, 54] as const;
  const sage = [46, 134, 82] as const;
  const gold = [194, 134, 38] as const;
  const coral = [210, 44, 28] as const;
  const ink = [26, 36, 30] as const;
  const muted = [96, 110, 102] as const;
  const border = [220, 230, 223] as const;

  paintPdfPattern(doc, pattern, patternRatio, pageW, pageH, 20);

  const clientTrim = quote.clientName.trim();
  const statusLabel =
    quote.status === "reservado"
      ? "Confirmado / Reservado"
      : quote.status === "cancelado"
        ? "Cancelado"
        : quote.status === "enviado"
          ? "Enviado · Por confirmar"
          : "Por confirmar";
  drawPdfHeroBanner(doc, {
    logo,
    margin,
    pageW,
    kicker: "RESTAURANTE CORONEL · COMAS, LIMA",
    titleSegments: [
      { text: "Ficha de ", color: forest },
      { text: "reserva.", color: sage },
    ],
    subtitle:
      quote.status === "reservado"
        ? `Reserva confirmada${clientTrim ? ` para ${clientTrim}` : ""} · Estancia: ${quote.stayDuration || "3 a 3.5 horas"}`
        : clientTrim
          ? `Reservado para ${clientTrim} · Estancia: ${quote.stayDuration || "3 a 3.5 horas"}`
          : `Confirmación de reserva · Estancia: ${quote.stayDuration || "3 a 3.5 horas"}`,
  });

  let y = 116;
  const ensureSpace = (needed: number) => {
    if (y + needed <= pageH - 88) return;
    doc.addPage();
    paintPdfPattern(doc, pattern, patternRatio, pageW, pageH, 20);
    y = 48;
  };

  const col2X = margin + contentW / 2 + 12;
  const drawMeta = (x: number, my: number, label: string, val: string, maxW = contentW / 2 - 84) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.8);
    doc.setTextColor(...muted);
    doc.text(`${label}:`, x, my);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...ink);
    const lines = doc.splitTextToSize(val || "Por definir", maxW);
    doc.text(lines[0] || "—", x + 70, my);
  };

  // Datos principales de la reserva (abiertos sobre papel, sin exceso de líneas)
  drawMeta(margin, y, "Cliente", clientTrim || "Por definir");
  drawMeta(col2X, y, "Teléfono", quote.phone || "—");
  y += 20;
  drawMeta(
    margin,
    y,
    "Fecha / Hora",
    `${quote.eventDate || "Por definir"}${quote.eventTime ? ` · ${quote.eventTime}` : ""}`
  );
  drawMeta(col2X, y, "Invitados", `${quote.chairCount} sillas`);
  y += 20;
  drawMeta(
    margin,
    y,
    "Modalidad",
    `${quote.modality || "En local"}${quote.zone ? ` · ${quote.zone}` : ""}`
  );
  const totalPlates = quote.items.reduce((sum, item) => sum + item.units, 0);
  drawMeta(col2X, y, "Platos", `${totalPlates} platos reservados`);
  y += 20;
  drawMeta(margin, y, "Estado", statusLabel);
  if (quote.eventConcept?.trim()) {
    drawMeta(col2X, y, "Motivo", quote.eventConcept.trim());
  }
  if (quote.modality === "Delivery" || Boolean(quote.address.trim())) {
    y += 20;
    drawMeta(
      margin,
      y,
      "Dirección",
      quote.address || "Por definir",
      contentW - 80
    );
  }
  y += 20;

  doc.setDrawColor(...border);
  doc.setLineWidth(0.7);
  doc.line(margin, y - 2, pageW - margin, y - 2);
  y += 20;

  // Platos y servicios
  drawPdfAppTitle(doc, [{ text: "Lo que vas a disfrutar", color: forest }], {
    x: margin,
    y,
    fontSize: 12,
    weight: 800,
    letterSpacingEm: -0.03,
  });
  y += 14;

  const enjoyRows: string[][] = quote.items.map(item => [
    item.name,
    String(item.units),
    formatSoles(item.units * item.unitPriceCents),
  ]);
  if (quote.localRentalCents > 0) {
    enjoyRows.push([
      "Alquiler de local / espacio",
      "1",
      formatSoles(quote.localRentalCents),
    ]);
  }
  if (enjoyRows.length) {
    autoTable(doc, {
      head: [["Plato / Concepto", "Cant.", "Subtotal"]],
      body: enjoyRows,
      startY: y,
      margin: { left: margin, right: margin, bottom: 96 },
      theme: "plain",
      styles: {
        font: "helvetica",
        fontSize: 9.2,
        cellPadding: { top: 9, right: 8, bottom: 9, left: 8 },
        textColor: [...ink],
        lineColor: [230, 236, 232],
        lineWidth: { bottom: 0.4 },
      },
      headStyles: {
        fillColor: [238, 245, 240],
        textColor: [...forest],
        fontStyle: "bold",
        fontSize: 8.8,
        lineWidth: { bottom: 0.8 },
        lineColor: [206, 224, 212],
      },
      columnStyles: {
        1: { halign: "center", cellWidth: 56 },
        2: { halign: "right", cellWidth: 84, fontStyle: "bold" },
      },
    });
    y =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
        ?.finalY ?? y + 60) + 20;
  }

  if (quote.courtesyText.trim()) {
    const wrappedC = doc.splitTextToSize(
      quote.courtesyText.trim(),
      contentW - 24
    );
    const cHeight = wrappedC.length * 13 + 24;
    ensureSpace(cHeight + 20);
    doc.setFillColor(252, 248, 238);
    doc.setDrawColor(232, 218, 186);
    doc.roundedRect(margin, y, contentW, cHeight, 6, 6, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...gold);
    doc.text("Cortesía de la casa:", margin + 12, y + 15);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...ink);
    doc.text(wrappedC, margin + 12, y + 30);
    y += cHeight + 22;
  }

  // Resumen de pagos limpio y equilibrado
  ensureSpace(64);
  doc.setDrawColor(...border);
  doc.setLineWidth(0.7);
  doc.line(margin, y, pageW - margin, y);
  y += 24;

  const remaining = Math.max(0, quote.totalCents - quote.advanceCents);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...muted);
  doc.text("Adelanto a cuenta:", margin, y);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...ink);
  doc.text(formatSoles(quote.advanceCents), margin + 112, y);

  doc.setFont("helvetica", "normal");
  doc.setTextColor(...muted);
  doc.text("Saldo el día del evento:", margin, y + 18);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...coral);
  doc.text(formatSoles(remaining), margin + 112, y + 18);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...muted);
  doc.text("TOTAL RESERVA", pageW - margin, y - 2, { align: "right" });
  drawPdfAppTitle(doc, [{ text: formatSoles(quote.totalCents), color: forest }], {
    x: pageW - margin,
    y: y + 18,
    fontSize: 17,
    align: "right",
    weight: 800,
    letterSpacingEm: -0.03,
  });
  y += 46;

  // Condiciones
  const bullets = (quote.considerationsText || DEFAULT_CONSIDERATIONS)
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean);
  if (bullets.length) {
    ensureSpace(40);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.2);
    doc.setTextColor(...forest);
    doc.text("Ten en cuenta:", margin, y);
    y += 15;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.8);
    doc.setTextColor(...muted);
    bullets.forEach(line => {
      const wrapped = doc.splitTextToSize(`• ${line}`, contentW);
      ensureSpace(wrapped.length * 13 + 8);
      doc.text(wrapped, margin, y);
      y += wrapped.length * 13 + 5;
    });
  }

  ensureSpace(124);
  const footY = Math.max(y + 42, pageH - 134);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(8.8);
  doc.setTextColor(...sage);
  doc.text(
    "¡Gracias por tu confianza! Tu reserva queda respaldada por Restaurante Coronel.",
    pageW / 2,
    footY,
    { align: "center" }
  );
  drawJorgeSignature(doc, pageW / 2, footY + 10, signature);

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(...border);
    doc.line(margin, pageH - 40, pageW - margin, pageH - 40);
    doc.setTextColor(...muted);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(
      "jorgecardenas5576@gmail.com  ·  +51 902 670 076  ·  Comas, Lima, Perú",
      pageW / 2,
      pageH - 24,
      { align: "center" }
    );
  }

  const slug = (quote.clientName || "cliente")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
  return { doc, filename: `ficha-reserva-coronel-${slug}.pdf` };
}

async function generateQuotesSummaryPdf(
  rows: EventQuoteRow[],
  filterLabel: string
) {
  const { logo, pattern, patternRatio } = await loadQuotePdfAssets();
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 42;
  const contentW = pageW - margin * 2;
  const forest = [20, 92, 54] as const;
  const sage = [46, 134, 82] as const;
  const ink = [26, 36, 30] as const;
  const muted = [96, 110, 102] as const;
  const border = [220, 230, 223] as const;

  paintPdfPattern(doc, pattern, patternRatio, pageW, pageH, 20);

  const todayStr = new Date().toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  drawPdfHeroBanner(doc, {
    logo,
    margin,
    pageW,
    kicker: "RESTAURANTE CORONEL · REPORTE DE RESERVAS",
    titleSegments: [
      { text: "Resumen de ", color: forest },
      { text: "reservas.", color: sage },
    ],
    subtitle: `Filtro: ${filterLabel} · ${rows.length} registro(s) · Generado el ${todayStr}`,
  });

  const totalGuests = rows.reduce((s, r) => s + (r.chairCount || 0), 0);
  const totalAmountCents = rows.reduce((s, r) => s + (r.totalCents || 0), 0);
  const totalAdvanceCents = rows.reduce((s, r) => s + (r.advanceCents || 0), 0);
  const totalRemainingCents = Math.max(0, totalAmountCents - totalAdvanceCents);

  // Franja de totales ejecutivos
  const statW = contentW / 4;
  const stats = [
    { label: "Registros", value: `${rows.length}` },
    { label: "Invitados totales", value: `${totalGuests} sillas` },
    { label: "Monto total", value: formatSoles(totalAmountCents) },
    {
      label: "Abonado / Por cobrar",
      value: `${formatSoles(totalAdvanceCents)} / ${formatSoles(totalRemainingCents)}`,
    },
  ];
  stats.forEach((st, idx) => {
    const sx = margin + idx * statW;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(...muted);
    doc.text(st.label, sx, 114);
    drawPdfAppTitle(doc, [{ text: st.value, color: forest }], {
      x: sx,
      y: 132,
      fontSize: 12.5,
      weight: 800,
      letterSpacingEm: -0.03,
    });
  });

  doc.setDrawColor(...border);
  doc.setLineWidth(0.7);
  doc.line(margin, 144, pageW - margin, 144);

  const bodyRows = rows.map(row => {
    const rowItems = parseItems(row.itemsJson);
    const rowPlates = rowItems.reduce((s, i) => s + i.units, 0);
    const remaining = Math.max(0, row.totalCents - row.advanceCents);
    const statusText =
      row.status === "reservado"
        ? "Confirmado"
        : row.status === "enviado"
          ? "Enviado"
          : row.status === "cancelado"
            ? "Cancelado"
            : "Borrador";
    return [
      row.clientName,
      row.eventConcept?.trim() || "—",
      `${row.eventDate || "Por definir"}${row.eventTime ? ` · ${row.eventTime}` : ""}`,
      `${row.modality}${row.zone ? ` · ${row.zone}` : ""}`,
      `${row.chairCount} / ${rowPlates}`,
      statusText,
      formatSoles(row.totalCents),
      formatSoles(row.advanceCents),
      formatSoles(remaining),
    ];
  });

  autoTable(doc, {
    head: [
      [
        "Cliente",
        "Motivo",
        "Fecha / Hora",
        "Modalidad · Zona",
        "Sillas / Platos",
        "Estado",
        "Total",
        "Abono",
        "Saldo",
      ],
    ],
    body: bodyRows,
    startY: 158,
    margin: { left: margin, right: margin, bottom: 56 },
    theme: "plain",
    styles: {
      font: "helvetica",
      fontSize: 8.4,
      cellPadding: { top: 7, right: 6, bottom: 7, left: 6 },
      textColor: [...ink],
      lineColor: [230, 236, 232],
      lineWidth: { bottom: 0.4 },
    },
    headStyles: {
      fillColor: [238, 245, 240],
      textColor: [...forest],
      fontStyle: "bold",
      fontSize: 8.2,
      lineWidth: { bottom: 0.8 },
      lineColor: [206, 224, 212],
    },
    columnStyles: {
      0: { fontStyle: "bold" },
      4: { halign: "center", cellWidth: 68 },
      5: { halign: "center", cellWidth: 68, fontStyle: "bold" },
      6: { halign: "right", cellWidth: 68, fontStyle: "bold" },
      7: { halign: "right", cellWidth: 66 },
      8: { halign: "right", cellWidth: 66, fontStyle: "bold" },
    },
    didParseCell: data => {
      if (data.section === "body" && data.column.index === 5) {
        const val = String(data.cell.raw ?? "");
        if (val === "Confirmado") data.cell.styles.textColor = [20, 92, 54];
        else if (val === "Cancelado") data.cell.styles.textColor = [180, 40, 40];
        else if (val === "Enviado") data.cell.styles.textColor = [29, 87, 138];
      }
    },
    didDrawPage: () => {
      doc.setDrawColor(...border);
      doc.line(margin, pageH - 36, pageW - margin, pageH - 36);
      doc.setTextColor(...muted);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.text(
        "Restaurante Coronel · Resumen operativo de reservas y presupuestos · Comas, Lima",
        pageW / 2,
        pageH - 20,
        { align: "center" }
      );
    },
  });

  const slug = filterLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return { doc, filename: `resumen-reservas-coronel-${slug}.pdf` };
}

export default function QuotesWorkspace({
  clients,
  askPin,
}: {
  clients: { name: string; phone: string }[];
  askPin: (reason: string) => Promise<string | null>;
}) {
  const utils = trpc.useUtils();
  const catalogQuery = trpc.quotes.catalogList.useQuery();
  const quotesQuery = trpc.quotes.list.useQuery();

  const catalog = (catalogQuery.data ?? []) as QuoteCatalogItem[];
  const quotes = (quotesQuery.data ?? []) as EventQuoteRow[];

  const [subTab, setSubTab] = useState<"quotes" | "catalog">("quotes");
  const [statusFilter, setStatusFilter] = useState<string>("todos");
  const [searchText, setSearchText] = useState("");
  const [notice, setNotice] = useState("");
  const [errorNotice, setErrorNotice] = useState("");
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingQuoteId, setEditingQuoteId] = useState<number | null>(null);
  const [confirmDeleteQuoteId, setConfirmDeleteQuoteId] = useState<number | null>(
    null
  );
  const [whatsappModalQuote, setWhatsappModalQuote] = useState<{
    clientName: string;
    phone: string;
    message: string;
  } | null>(null);
  const [paymentModalQuote, setPaymentModalQuote] = useState<{
    row: EventQuoteRow;
    addAmountSoles: string;
    markReserved: boolean;
  } | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{
    title: string;
    filename: string;
    blobUrl: string;
    doc: jsPDF;
  } | null>(null);

  // Builder state
  const [clientName, setClientName] = useState("");
  const [phone, setPhone] = useState("");
  const [lastAutoPhone, setLastAutoPhone] = useState("");
  const [eventConcept, setEventConcept] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [eventTime, setEventTime] = useState("08:00 PM");
  const [modality, setModality] = useState<"En local" | "Delivery">("En local");
  const [zone, setZone] = useState("Zona VIP");
  const [address, setAddress] = useState("");
  const [chairCount, setChairCount] = useState(30);
  const [stayDuration, setStayDuration] = useState("3 a 3.5 horas");
  const [items, setItems] = useState<QuoteLineItem[]>([]);
  const [includeRental, setIncludeRental] = useState(false);
  const [rentalSoles, setRentalSoles] = useState("0.00");
  const [courtesyText, setCourtesyText] = useState(DEFAULT_COURTESY);
  const [advanceSoles, setAdvanceSoles] = useState("0.00");
  const [considerationsText, setConsiderationsText] = useState(
    DEFAULT_CONSIDERATIONS
  );
  const [status, setStatus] = useState<EventQuoteRow["status"]>("borrador");

  // Catalog form state
  const [showNewCatalog, setShowNewCatalog] = useState(false);
  const [catName, setCatName] = useState("");
  const [catCategory, setCatCategory] = useState("combo");
  const [catPrice, setCatPrice] = useState("16.00");
  const [catSpecialPrice, setCatSpecialPrice] = useState("16.00");
  const [catMinVol, setCatMinVol] = useState("30");
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [catDraft, setCatDraft] = useState({
    name: "",
    category: "combo",
    unitPrice: "0.00",
    specialPrice: "0.00",
    minVolume: "30",
    active: 1,
  });

  const showTempNotice = (msg: string) => {
    setErrorNotice("");
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 4000);
  };

  const closePdfPreview = () => {
    if (pdfPreview?.blobUrl) URL.revokeObjectURL(pdfPreview.blobUrl);
    setPdfPreview(null);
  };

  const runSafePdf = async (
    title: string,
    fn: () => Promise<{ doc: jsPDF; filename: string }>
  ) => {
    try {
      setErrorNotice("");
      const { doc, filename } = await fn();
      const blob = doc.output("blob");
      const blobUrl = URL.createObjectURL(blob);
      if (pdfPreview?.blobUrl) URL.revokeObjectURL(pdfPreview.blobUrl);
      setPdfPreview({ title, filename, blobUrl, doc });
    } catch (err) {
      setErrorNotice(
        err instanceof Error
          ? `No se pudo generar el PDF: ${err.message}`
          : "No se pudo generar el PDF."
      );
    }
  };

  const saveQuoteMut = trpc.quotes.save.useMutation({
    onSuccess: async () => {
      await utils.quotes.list.invalidate();
      setShowBuilder(false);
      setEditingQuoteId(null);
      showTempNotice("✓ Presupuesto guardado.");
    },
  });
  const updateQuoteMut = trpc.quotes.update.useMutation({
    onSuccess: async () => {
      await utils.quotes.list.invalidate();
      setShowBuilder(false);
      setEditingQuoteId(null);
      showTempNotice("✓ Presupuesto actualizado.");
    },
    onError: err => {
      setErrorNotice(
        err instanceof Error
          ? `No se pudo actualizar: ${err.message}`
          : "No se pudo actualizar el presupuesto."
      );
    },
  });
  const deleteQuoteMut = trpc.quotes.delete.useMutation({
    onSuccess: async () => {
      await utils.quotes.list.invalidate();
      setConfirmDeleteQuoteId(null);
      showTempNotice("✓ Presupuesto eliminado.");
    },
  });
  const saveCatMut = trpc.quotes.saveCatalogItem.useMutation({
    onSuccess: async () => {
      await utils.quotes.catalogList.invalidate();
      setCatName("");
      setShowNewCatalog(false);
      showTempNotice("✓ Ítem agregado al tarifario.");
    },
  });
  const updateCatMut = trpc.quotes.updateCatalogItem.useMutation({
    onSuccess: async () => {
      await utils.quotes.catalogList.invalidate();
      setEditingCatId(null);
      showTempNotice("✓ Tarifario actualizado.");
    },
  });
  const deleteCatMut = trpc.quotes.deleteCatalogItem.useMutation({
    onSuccess: async () => {
      await utils.quotes.catalogList.invalidate();
      showTempNotice("✓ Ítem eliminado del tarifario.");
    },
  });

  const totalPlates = items.reduce((sum, item) => sum + item.units, 0);
  const localRentalCents = includeRental ? solesToCents(rentalSoles) : 0;
  const itemsTotalCents = items.reduce(
    (sum, item) => sum + item.units * item.unitPriceCents,
    0
  );
  const totalCents = itemsTotalCents + localRentalCents;
  const advanceCents = solesToCents(advanceSoles);
  const remainingCents = Math.max(0, totalCents - advanceCents);
  const perPersonCents =
    chairCount > 0 ? Math.round(totalCents / chairCount) : 0;

  const allKnownClients = useMemo(() => {
    const map = new Map<string, { name: string; phone: string }>();
    quotes.forEach(q => {
      const key = normalizeText(q.clientName.trim());
      if (key && !map.has(key)) {
        map.set(key, { name: q.clientName.trim(), phone: q.phone.trim() });
      }
    });
    clients.forEach(c => {
      const key = normalizeText(c.name.trim());
      if (key && !map.has(key)) {
        map.set(key, { name: c.name.trim(), phone: c.phone.trim() });
      }
    });
    return Array.from(map.values());
  }, [clients, quotes]);

  const resetBuilder = () => {
    setEditingQuoteId(null);
    setClientName("");
    setPhone("");
    setLastAutoPhone("");
    setEventConcept("");
    setEventDate("");
    setEventTime("08:00 PM");
    setModality("En local");
    setZone("Zona VIP");
    setAddress("");
    setChairCount(30);
    setStayDuration("3 a 3.5 horas");
    const firstCombo = catalog.find(c => c.active && c.category === "combo");
    setItems(
      firstCombo
        ? [
            {
              name: firstCombo.name,
              units: 30,
              unitPriceCents:
                firstCombo.specialPriceCents ?? firstCombo.unitPriceCents,
            },
          ]
        : []
    );
    setIncludeRental(false);
    setRentalSoles("0.00");
    setCourtesyText(DEFAULT_COURTESY);
    setAdvanceSoles("0.00");
    setConsiderationsText(DEFAULT_CONSIDERATIONS);
    setStatus("borrador");
    setSubTab("quotes");
    setShowBuilder(true);
  };

  const loadQuoteIntoBuilder = (row: EventQuoteRow, asDuplicate = false) => {
    setEditingQuoteId(asDuplicate ? null : row.id);
    setClientName(asDuplicate ? `${row.clientName} (Copia)` : row.clientName);
    setPhone(row.phone);
    setLastAutoPhone("");
    setEventConcept(row.eventConcept || "");
    setEventDate(row.eventDate);
    setEventTime(row.eventTime || "08:00 PM");
    setModality(row.modality === "Delivery" ? "Delivery" : "En local");
    setZone(row.zone || "Zona VIP");
    setAddress(row.address || "");
    setChairCount(row.chairCount || 30);
    setStayDuration(row.stayDuration || "3 a 3.5 horas");
    setItems(parseItems(row.itemsJson));
    setIncludeRental(row.localRentalCents > 0);
    setRentalSoles(centsToInput(row.localRentalCents));
    setCourtesyText(row.courtesyText);
    setAdvanceSoles(asDuplicate ? "0.00" : centsToInput(row.advanceCents));
    setConsiderationsText(row.considerationsText || DEFAULT_CONSIDERATIONS);
    setStatus(asDuplicate ? "borrador" : row.status);
    setSubTab("quotes");
    setShowBuilder(true);
  };

  const syncItemsWithVolume = (
    nextItems: QuoteLineItem[],
    nextChairs: number
  ): QuoteLineItem[] => {
    const nextTotalPlates = nextItems.reduce((sum, item) => sum + item.units, 0);
    const effectiveVolume = Math.max(nextChairs, nextTotalPlates);
    return nextItems.map(line => {
      const match = catalog.find(
        c => normalizeText(c.name) === normalizeText(line.name)
      );
      if (!match || match.specialPriceCents === null) return line;
      const isCatalogPrice =
        line.unitPriceCents === match.unitPriceCents ||
        line.unitPriceCents === match.specialPriceCents;
      if (!isCatalogPrice) return line;
      const useSpecial = effectiveVolume >= match.minVolumeForSpecial;
      return {
        ...line,
        unitPriceCents: useSpecial
          ? match.specialPriceCents
          : match.unitPriceCents,
      };
    });
  };

  const addCatalogItemToBuilder = (cat: QuoteCatalogItem) => {
    if (cat.category === "local") {
      setIncludeRental(true);
      setRentalSoles(centsToInput(cat.unitPriceCents));
      return;
    }
    const defaultUnits = Math.max(1, chairCount);
    const nextRaw = [
      ...items,
      { name: cat.name, units: defaultUnits, unitPriceCents: cat.unitPriceCents },
    ];
    setItems(syncItemsWithVolume(nextRaw, chairCount));
  };

  const applyVolumePricesToExisting = () => {
    setItems(current => {
      const nextTotalPlates = current.reduce((sum, item) => sum + item.units, 0);
      const effectiveVolume = Math.max(chairCount, nextTotalPlates);
      return current.map(line => {
        const match = catalog.find(
          c => normalizeText(c.name) === normalizeText(line.name)
        );
        if (!match || match.specialPriceCents === null) return line;
        const useSpecial = effectiveVolume >= match.minVolumeForSpecial;
        return {
          ...line,
          unitPriceCents: useSpecial
            ? match.specialPriceCents
            : match.unitPriceCents,
        };
      });
    });
    showTempNotice("✓ Precios actualizados según el tarifario.");
  };

  const handleSaveQuote = () => {
    if (clientName.trim().length < 2) return;
    const payload = {
      clientName: clientName.trim(),
      phone: phone.trim(),
      eventConcept: eventConcept.trim(),
      eventDate: eventDate.trim(),
      eventTime: eventTime.trim(),
      modality,
      zone: zone.trim(),
      address: address.trim(),
      chairCount: Math.max(1, Number(chairCount) || 1),
      stayDuration: stayDuration.trim(),
      itemsJson: JSON.stringify(items),
      localRentalCents,
      courtesyText: courtesyText.trim(),
      advanceCents,
      totalCents,
      considerationsText: considerationsText.trim(),
      status,
    };
    if (editingQuoteId) {
      updateQuoteMut.mutate({ id: editingQuoteId, ...payload });
    } else {
      saveQuoteMut.mutate(payload);
    }
  };

  const buildWhatsappSummary = (q: {
    clientName: string;
    eventConcept?: string;
    eventDate: string;
    eventTime: string;
    chairCount: number;
    items: QuoteLineItem[];
    localRentalCents: number;
    courtesyText: string;
    totalCents: number;
    advanceCents: number;
  }) => {
    const greetingName = q.clientName.trim();
    const conceptTrim = q.eventConcept?.trim();
    const intro = [
      greetingName
        ? `¡Hola, *${greetingName}*! Qué gusto saludarte desde *Restaurante Coronel*.`
        : `¡Hola! Qué gusto saludarte desde *Restaurante Coronel*.`,
      conceptTrim
        ? `Te compartimos la propuesta que preparamos para tu *${conceptTrim}*:`
        : `Te compartimos la propuesta que preparamos para tu evento:`,
    ].join("\n");

    const details = [
      q.eventDate
        ? `📅 *Fecha:* ${q.eventDate}${q.eventTime ? ` · ${q.eventTime}` : ""}`
        : q.eventTime
          ? `🕒 *Hora estimada:* ${q.eventTime}`
          : "",
      `👥 *Invitados:* ${q.chairCount} personas`,
    ]
      .filter(Boolean)
      .join("\n");

    const itemLines = [
      ...q.items.map(
        i =>
          `• ${i.units} × ${i.name} — *${formatSoles(i.units * i.unitPriceCents)}*`
      ),
      q.localRentalCents > 0
        ? `• Alquiler de espacio — *${formatSoles(q.localRentalCents)}*`
        : "",
    ].filter(Boolean);

    const proposalBlock = itemLines.length
      ? `*Tu propuesta incluye:*\n${itemLines.join("\n")}`
      : "";

    const courtesyBlock = q.courtesyText.trim()
      ? `🎁 *Cortesía de nuestra casa:* ${q.courtesyText.trim()}`
      : "";

    const remaining = Math.max(0, q.totalCents - q.advanceCents);
    const totalBlock = [
      `💳 *Total:* *${formatSoles(q.totalCents)}*`,
      q.advanceCents > 0
        ? `Adelanto para reservar: ${formatSoles(q.advanceCents)} · Saldo el día del evento: ${formatSoles(remaining)}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const closing =
      "Si te gustaría ajustar algún plato, horario o detalle, cuéntanos con toda confianza y lo coordinamos juntos. ¡Será un gusto atenderte!";

    return [intro, details, proposalBlock, courtesyBlock, totalBlock, closing]
      .filter(Boolean)
      .join("\n\n");
  };

  const visibleQuotes = useMemo(
    () =>
      quotes.filter(q => {
        if (statusFilter !== "todos" && q.status !== statusFilter) return false;
        const query = normalizeText(searchText.trim());
        if (!query) return true;
        return normalizeText(
          `${q.clientName} ${q.phone} ${q.zone} ${q.eventConcept || ""}`
        ).includes(query);
      }),
    [quotes, statusFilter, searchText]
  );

  const reservedCount = quotes.filter(q => q.status === "reservado").length;
  const sentCount = quotes.filter(q => q.status === "enviado").length;
  const draftCount = quotes.filter(q => q.status === "borrador").length;
  const reservedTotalCents = quotes
    .filter(q => q.status === "reservado")
    .reduce((sum, q) => sum + q.totalCents, 0);

  return (
    <>
      <section className="eq-hero">
        <img className="eq-hero-fondo" src="/fotos/hero-eventos.jpg" alt="" />
        <div className="eq-hero-caja">
          <h2>
            Presupuestos y{" "}
            <span className="titular-suave">fichas de reserva</span>.
          </h2>
          <p className="eq-hero-sub">
            Arma propuestas en segundos: elige o escribe el cliente, agrega tus
            combos, ajusta el alquiler o cortesías y envía el PDF o WhatsApp.
          </p>
        </div>
        <aside className="eq-pulso-card" aria-label="Resumen de reservas">
          <div className="eq-pulso-eyebrow">RESERVAS CONFIRMADAS</div>
          <div className="eq-pulso-top">
            <div className="eq-pulso-num">
              {reservedCount}
              <span
                style={{
                  fontSize: "14px",
                  fontWeight: 600,
                  marginLeft: "8px",
                  color: "rgba(255, 255, 255, 0.78)",
                  letterSpacing: 0,
                }}
              >
                de {quotes.length} totales
              </span>
            </div>
            <button
              type="button"
              className="promo-hero-cta"
              onClick={resetBuilder}
            >
              + Nuevo
            </button>
          </div>
          <p className="eq-pulso-sub">
            {reservedTotalCents > 0
              ? `${formatSoles(reservedTotalCents)} confirmados en reservas.`
              : "Crea una propuesta nueva o ajusta tu tarifario base."}
          </p>
        </aside>
      </section>

      <section className="overview-datos" aria-label="Conteo de presupuestos">
        <span>
          <b className="num">{reservedCount}</b> reservados
        </span>
        <span>
          <b className="num">{sentCount}</b> enviados
        </span>
        <span>
          <b className="num">{draftCount}</b> borradores
        </span>
        <span>
          <b className="num">{catalog.filter(c => c.active).length}</b> ítems en tarifario
        </span>
      </section>

      <div
        className="eq-periodo-btns"
        role="tablist"
        aria-label="Vistas de presupuestos"
        style={{ marginBottom: 16 }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "quotes"}
          className={subTab === "quotes" ? "activo" : ""}
          onClick={() => setSubTab("quotes")}
        >
          Presupuestos y fichas ({quotes.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "catalog"}
          className={subTab === "catalog" ? "activo" : ""}
          onClick={() => setSubTab("catalog")}
        >
          Tarifario base ({catalog.length})
        </button>
      </div>

      {notice && <div className="success-notice">{notice}</div>}
      {errorNotice && <p className="form-error">{errorNotice}</p>}

      {subTab === "quotes" ? (
        <>
          {showBuilder && (
            <section className="panel eq-panel-aire quotes-builder-panel">
              <div className="eq-sec-cab" style={{ marginBottom: 14 }}>
                <div>
                  <h3>
                    {editingQuoteId
                      ? "Editar presupuesto / reserva"
                      : "Nuevo presupuesto y ficha de reserva"}
                  </h3>
                  <p className="eq-sec-sub">
                    Edita a la izquierda y revisa el resumen y botones de envío
                    a la derecha.
                  </p>
                </div>
                <button
                  type="button"
                  className="promo-btn-sec"
                  onClick={() => setShowBuilder(false)}
                >
                  <X size={14} /> Cerrar
                </button>
              </div>

              <div className="quotes-builder-layout">
                <div className="quotes-builder-form">
                  <div className="quotes-section-block">
                    <h4>
                      <span className="quotes-step-badge">1</span>
                      Tus datos y reserva
                    </h4>
                    <div className="promo-edit-grid">
                      <label>
                        <span>Cliente (elige o escribe nuevo)</span>
                        <input
                          list="quote-clients-datalist"
                          value={clientName}
                          onChange={event => {
                            const val = event.target.value;
                            setClientName(val);
                            const match = allKnownClients.find(
                              c =>
                                normalizeText(c.name) ===
                                normalizeText(val.trim())
                            );
                            if (match) {
                              if (!phone || phone === lastAutoPhone) {
                                setPhone(match.phone);
                                setLastAutoPhone(match.phone);
                              }
                            } else if (lastAutoPhone && phone === lastAutoPhone) {
                              setPhone("");
                              setLastAutoPhone("");
                            }
                          }}
                          placeholder="Nombre del cliente"
                        />
                        <datalist id="quote-clients-datalist">
                          {allKnownClients.slice(0, 150).map((c, idx) => (
                            <option key={`${c.name}-${idx}`} value={c.name} />
                          ))}
                        </datalist>
                      </label>
                      <label>
                        <span>Teléfono</span>
                        <input
                          value={phone}
                          onChange={event => setPhone(event.target.value)}
                          placeholder="999 999 999"
                        />
                      </label>
                      <label>
                        <span>Motivo / Concepto</span>
                        <input
                          value={eventConcept}
                          onChange={event => setEventConcept(event.target.value)}
                          placeholder="Ej. Cumpleaños, Bautizo, Aniversario"
                        />
                        <div className="quotes-quick-chips">
                          {[
                            "Cumpleaños",
                            "Bautizo",
                            "Aniversario",
                            "Reunión familiar",
                            "Corporativo",
                          ].map(preset => (
                            <button
                              key={preset}
                              type="button"
                              className={eventConcept === preset ? "activo" : ""}
                              onClick={() => setEventConcept(preset)}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </label>
                      <label>
                        <span>Fecha del evento</span>
                        <DatePickerField
                          value={eventDate}
                          onChange={setEventDate}
                          ariaLabel="Fecha del evento"
                        />
                      </label>
                      <label>
                        <span>Hora</span>
                        <input
                          value={eventTime}
                          onChange={event => setEventTime(event.target.value)}
                          placeholder="Ej. 08:00 PM"
                        />
                      </label>
                      <label>
                        <span>Modalidad</span>
                        <select
                          value={modality}
                          onChange={event =>
                            setModality(
                              event.target.value as "En local" | "Delivery"
                            )
                          }
                        >
                          <option value="En local">En local</option>
                          <option value="Delivery">Delivery</option>
                        </select>
                      </label>
                      <label>
                        <span>Zona</span>
                        <input
                          value={zone}
                          onChange={event => setZone(event.target.value)}
                          placeholder="Ej. Zona VIP / Salón"
                        />
                      </label>
                      <label>
                        <span>Personas / sillas</span>
                        <input
                          type="number"
                          min={1}
                          value={chairCount}
                          onChange={event => {
                            const nextChairs = Math.max(
                              1,
                              Number(event.target.value) || 1
                            );
                            setChairCount(nextChairs);
                            setItems(current =>
                              syncItemsWithVolume(current, nextChairs)
                            );
                          }}
                        />
                        <div className="quotes-quick-chips">
                          {[15, 20, 30, 50, 80].map(preset => (
                            <button
                              key={preset}
                              type="button"
                              className={chairCount === preset ? "activo" : ""}
                              onClick={() => {
                                setChairCount(preset);
                                setItems(current =>
                                  syncItemsWithVolume(current, preset)
                                );
                              }}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </label>
                      <label>
                        <span>Estancia estimada</span>
                        <input
                          value={stayDuration}
                          onChange={event => setStayDuration(event.target.value)}
                          placeholder="Ej. 3 a 3.5 horas"
                        />
                      </label>
                      {modality === "Delivery" && (
                        <label>
                          <span>Dirección de entrega</span>
                          <input
                            value={address}
                            onChange={event => setAddress(event.target.value)}
                            placeholder="Dirección completa"
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  <div className="quotes-section-block">
                    <div className="quotes-block-head">
                      <h4>
                        <span className="quotes-step-badge">2</span>
                        Platos, alquiler y cortesías
                      </h4>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <span className="quotes-plates-pill">
                          {totalPlates} platos ·{" "}
                          {Math.max(chairCount, totalPlates) >= 30
                            ? "Tarifa 30+ disponible"
                            : "Tarifa estándar"}
                        </span>
                        {items.length > 0 && (
                          <button
                            type="button"
                            className="promo-btn-sec"
                            onClick={applyVolumePricesToExisting}
                          >
                            Aplicar tarifa por volumen
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="quotes-catalog-quick">
                      {catalog
                        .filter(c => c.active)
                        .map(cat => {
                          const appliesVol =
                            cat.category !== "local" &&
                            cat.specialPriceCents !== null &&
                            Math.max(chairCount, totalPlates) >=
                              cat.minVolumeForSpecial;
                          const shownPrice = appliesVol
                            ? (cat.specialPriceCents as number)
                            : cat.unitPriceCents;
                          return (
                            <button
                              type="button"
                              key={cat.id}
                              className="quotes-quick-card"
                              onClick={() => addCatalogItemToBuilder(cat)}
                            >
                              <span className="quotes-quick-plus">
                                <Plus size={14} />
                              </span>
                              <span className="quotes-quick-name">{cat.name}</span>
                              <span className="quotes-quick-meta">
                                <b>{formatSoles(shownPrice)}</b>
                                {appliesVol && <small>30+</small>}
                              </span>
                            </button>
                          );
                        })}
                    </div>

                    {items.length > 0 && (
                      <div className="quotes-lines-head">
                        <span>Concepto / Combo</span>
                        <span>Unid.</span>
                        <span>Precio (S/)</span>
                        <span>Subtotal</span>
                        <span />
                      </div>
                    )}

                    <div className="quotes-lines-list">
                      {items.map((item, idx) => (
                        <div className="quotes-line-row" key={idx}>
                          <input
                            value={item.name}
                            onChange={event =>
                              setItems(current =>
                                current.map((row, i) =>
                                  i === idx
                                    ? { ...row, name: event.target.value }
                                    : row
                                )
                              )
                            }
                            placeholder="Plato o concepto"
                          />
                          <input
                            type="number"
                            min={1}
                            value={item.units}
                            onChange={event => {
                              const nextUnits = Math.max(
                                0,
                                Number(event.target.value) || 0
                              );
                              setItems(current =>
                                syncItemsWithVolume(
                                  current.map((row, i) =>
                                    i === idx
                                      ? { ...row, units: nextUnits }
                                      : row
                                  ),
                                  chairCount
                                )
                              );
                            }}
                            aria-label="Unidades"
                          />
                          <input
                            type="number"
                            step="0.50"
                            min={0}
                            value={(item.unitPriceCents / 100).toFixed(2)}
                            onChange={event =>
                              setItems(current =>
                                current.map((row, i) =>
                                  i === idx
                                    ? {
                                        ...row,
                                        unitPriceCents: solesToCents(
                                          event.target.value
                                        ),
                                      }
                                    : row
                                )
                              )
                            }
                            aria-label="Precio unitario"
                          />
                          <b>{formatSoles(item.units * item.unitPriceCents)}</b>
                          <button
                            type="button"
                            className="promo-btn-danger"
                            onClick={() =>
                              setItems(current =>
                                current.filter((_, i) => i !== idx)
                              )
                            }
                            title="Quitar línea"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="promo-edit-actions" style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        className="promo-btn-sec"
                        onClick={() =>
                          setItems(current => [
                            ...current,
                            {
                              name: "",
                              units: Math.max(1, chairCount),
                              unitPriceCents: 0,
                            },
                          ])
                        }
                      >
                        <Plus size={13} /> Agregar línea manual
                      </button>
                    </div>

                    <div className="promo-edit-grid" style={{ marginTop: 14 }}>
                      <label>
                        <span>Alquiler de local / espacio</span>
                        <div className="quotes-rental-box">
                          <input
                            type="checkbox"
                            checked={includeRental}
                            onChange={event =>
                              setIncludeRental(event.target.checked)
                            }
                          />
                          <span>Incluir alquiler</span>
                          {includeRental && (
                            <input
                              type="number"
                              step="1"
                              min={0}
                              value={rentalSoles}
                              onChange={event =>
                                setRentalSoles(event.target.value)
                              }
                              placeholder="0.00"
                            />
                          )}
                        </div>
                      </label>
                      <label style={{ gridColumn: "span 2" }}>
                        <span>Cortesía de la casa</span>
                        <textarea
                          rows={2}
                          className="quotes-courtesy-textarea"
                          value={courtesyText}
                          onChange={event => setCourtesyText(event.target.value)}
                          placeholder="Ej. 1 Ronda de Sangría o 2 Tequeños por plato"
                        />
                        <div className="promo-audience-presets">
                          <button
                            type="button"
                            className={
                              courtesyText === DEFAULT_COURTESY ? "activo" : ""
                            }
                            onClick={() => setCourtesyText(DEFAULT_COURTESY)}
                          >
                            Brindis o Tequeños (casa)
                          </button>
                          <button
                            type="button"
                            className={!courtesyText.trim() ? "activo" : ""}
                            onClick={() => setCourtesyText("")}
                          >
                            Sin cortesía
                          </button>
                        </div>
                      </label>
                    </div>
                  </div>

                  <div className="quotes-section-block">
                    <h4>
                      <span className="quotes-step-badge">3</span>
                      Pagos, estado y consideraciones
                    </h4>
                    <div className="promo-edit-grid">
                      <label>
                        <span>Adelanto a cuenta (S/)</span>
                        <input
                          type="number"
                          step="1"
                          min={0}
                          value={advanceSoles}
                          onChange={event => setAdvanceSoles(event.target.value)}
                        />
                        {totalCents > 0 && (
                          <div className="quotes-quick-chips">
                            {[
                              { label: "0%", cents: 0 },
                              { label: "30%", cents: Math.round(totalCents * 0.3) },
                              { label: "50%", cents: Math.round(totalCents * 0.5) },
                              { label: "100%", cents: totalCents },
                            ].map(preset => (
                              <button
                                key={preset.label}
                                type="button"
                                className={
                                  advanceCents === preset.cents ? "activo" : ""
                                }
                                onClick={() =>
                                  setAdvanceSoles(centsToInput(preset.cents))
                                }
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </label>
                      <label>
                        <span>Estado</span>
                        <select
                          value={status}
                          onChange={event =>
                            setStatus(
                              event.target.value as EventQuoteRow["status"]
                            )
                          }
                        >
                          <option value="borrador">Borrador</option>
                          <option value="enviado">Enviado al cliente</option>
                          <option value="reservado">Reservado / Confirmado</option>
                          <option value="cancelado">Cancelado</option>
                        </select>
                      </label>
                    </div>
                    <label className="quotes-considerations-field">
                      <span>Consideraciones (una por línea)</span>
                      <textarea
                        rows={3}
                        value={considerationsText}
                        onChange={event =>
                          setConsiderationsText(event.target.value)
                        }
                      />
                    </label>
                  </div>
                </div>

                <aside className="quotes-review-card">
                  <div className="quotes-review-head">
                    <span className="eyebrow">VISTA RÁPIDA</span>
                    <h4>{clientName.trim() || "Cliente por definir"}</h4>
                    <small>
                      {eventDate || "Fecha pendiente"} · {eventTime} · {modality}
                    </small>
                  </div>

                  <div className="quotes-review-rows">
                    <div>
                      <span>Platos ({totalPlates})</span>
                      <b>{formatSoles(itemsTotalCents)}</b>
                    </div>
                    {localRentalCents > 0 && (
                      <div>
                        <span>Alquiler de espacio</span>
                        <b>{formatSoles(localRentalCents)}</b>
                      </div>
                    )}
                    {courtesyText.trim() && (
                      <div>
                        <span>Cortesía</span>
                        <b className="verde">Incluida</b>
                      </div>
                    )}
                    <div className="total-line">
                      <span>Total</span>
                      <b>{formatSoles(totalCents)}</b>
                    </div>
                    <div>
                      <span>Adelanto</span>
                      <b>{formatSoles(advanceCents)}</b>
                    </div>
                    <div>
                      <span>Saldo restante</span>
                      <b className={remainingCents > 0 ? "alerta" : "verde"}>
                        {formatSoles(remainingCents)}
                      </b>
                    </div>
                    {perPersonCents > 0 && (
                      <div>
                        <span>Promedio por persona</span>
                        <b>{formatSoles(perPersonCents)}</b>
                      </div>
                    )}
                  </div>

                  <div className="quotes-review-actions">
                    <button
                      type="button"
                      className="promo-btn-save"
                      disabled={
                        clientName.trim().length < 2 ||
                        saveQuoteMut.isPending ||
                        updateQuoteMut.isPending
                      }
                      onClick={handleSaveQuote}
                    >
                      <CheckCircle2 size={14} />{" "}
                      {saveQuoteMut.isPending || updateQuoteMut.isPending
                        ? "Guardando…"
                        : editingQuoteId
                          ? "Guardar cambios"
                          : "Guardar presupuesto"}
                    </button>
                    <button
                      type="button"
                      className="promo-btn-sec"
                      onClick={() =>
                        void runSafePdf("Vista previa · Presupuesto", () =>
                          generateBudgetPdf({
                            clientName,
                            phone,
                            eventConcept,
                            eventDate,
                            eventTime,
                            modality,
                            zone,
                            stayDuration,
                            chairCount,
                            items,
                            localRentalCents,
                            courtesyText,
                            advanceCents,
                            totalCents,
                            considerationsText,
                          })
                        )
                      }
                    >
                      <FileText size={14} /> PDF Presupuesto
                    </button>
                    <button
                      type="button"
                      className="promo-btn-sec"
                      onClick={() =>
                        void runSafePdf("Vista previa · Ficha de reserva", () =>
                          generateReservationPdf({
                            clientName,
                            phone,
                            eventConcept,
                            eventDate,
                            eventTime,
                            modality,
                            zone,
                            address,
                            chairCount,
                            stayDuration,
                            items,
                            localRentalCents,
                            courtesyText,
                            advanceCents,
                            totalCents,
                            considerationsText,
                            status,
                          })
                        )
                      }
                    >
                      <ReceiptText size={14} /> PDF Ficha de reserva
                    </button>
                    <button
                      type="button"
                      className="promo-btn-sec"
                      onClick={() =>
                        setWhatsappModalQuote({
                          clientName,
                          phone,
                          message: buildWhatsappSummary({
                            clientName,
                            eventConcept,
                            eventDate,
                            eventTime,
                            chairCount,
                            items,
                            localRentalCents,
                            courtesyText,
                            totalCents,
                            advanceCents,
                          }),
                        })
                      }
                    >
                      <MessageSquareText size={14} /> Enviar por WhatsApp
                    </button>
                  </div>
                </aside>
              </div>
            </section>
          )}

          <section className="panel eq-panel-aire">
            <div className="eq-sec-cab" style={{ marginBottom: 12 }}>
              <div>
                <h3>Historial de presupuestos y reservas</h3>
                <p className="eq-sec-sub">
                  Edita, duplica, descarga cualquiera de los dos PDFs o envía
                  por WhatsApp en 1 clic.
                </p>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="promo-btn-sec"
                  disabled={visibleQuotes.length === 0}
                  onClick={() => {
                    const filterNames: Record<string, string> = {
                      todos: "Todos",
                      borrador: "Borradores",
                      enviado: "Enviados",
                      reservado: "Reservados",
                      cancelado: "Cancelados",
                    };
                    const label = filterNames[statusFilter] || "Todos";
                    void runSafePdf("Vista previa · Resumen de reservas", () =>
                      generateQuotesSummaryPdf(visibleQuotes, label)
                    );
                  }}
                >
                  <FileText size={14} /> Resumen PDF
                </button>
                <button
                  type="button"
                  className="small-action"
                  onClick={resetBuilder}
                >
                  + Nuevo presupuesto
                </button>
              </div>
            </div>

            <div className="promo-toolbar">
              <div className="eq-periodo-btns" role="group" aria-label="Filtrar presupuestos">
                {(
                  [
                    ["todos", `Todos (${quotes.length})`],
                    ["borrador", "Borradores"],
                    ["enviado", "Enviados"],
                    ["reservado", "Reservados"],
                    ["cancelado", "Cancelados"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={statusFilter === key ? "activo" : ""}
                    onClick={() => setStatusFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className="prio-cola-buscar">
                <Search size={14} />
                <input
                  type="search"
                  value={searchText}
                  onChange={event => setSearchText(event.target.value)}
                  placeholder="Buscar cliente o teléfono…"
                />
              </label>
            </div>

            {visibleQuotes.length ? (
              <div className="quotes-saved-grid">
                {visibleQuotes.map(row => {
                  const rowItems = parseItems(row.itemsJson);
                  const rowPlates = rowItems.reduce((s, i) => s + i.units, 0);
                  const remaining = Math.max(0, row.totalCents - row.advanceCents);
                  return (
                    <article
                      className={`quotes-saved-card status-${row.status}`}
                      key={row.id}
                    >
                      <div className="quotes-saved-top">
                        <div className="quotes-saved-identity">
                          <div className="quotes-saved-name-row">
                            <b>{row.clientName}</b>
                            {row.eventConcept?.trim() && (
                              <span className="quotes-concept-pill">
                                {row.eventConcept.trim()}
                              </span>
                            )}
                          </div>
                          <div className="quotes-saved-badges">
                            <select
                              aria-label={`Estado de ${row.clientName}`}
                              disabled={updateQuoteMut.isPending}
                              value={row.status}
                              className={`quotes-status-select ${
                                row.status === "reservado"
                                  ? "verde"
                                  : row.status === "cancelado"
                                    ? "rojo"
                                    : row.status === "enviado"
                                      ? "azul"
                                      : "neutro"
                              }`}
                              onChange={event => {
                                const nextStatus = event.target
                                  .value as EventQuoteRow["status"];
                                if (nextStatus === row.status) return;
                                updateQuoteMut.mutate({
                                  id: row.id,
                                  clientName: row.clientName,
                                  phone: row.phone,
                                  eventConcept: row.eventConcept || "",
                                  eventDate: row.eventDate,
                                  eventTime: row.eventTime,
                                  modality: row.modality,
                                  zone: row.zone,
                                  address: row.address,
                                  chairCount: row.chairCount,
                                  stayDuration: row.stayDuration,
                                  itemsJson: row.itemsJson,
                                  localRentalCents: row.localRentalCents,
                                  courtesyText: row.courtesyText,
                                  advanceCents: row.advanceCents,
                                  totalCents: row.totalCents,
                                  considerationsText: row.considerationsText,
                                  status: nextStatus,
                                });
                              }}
                            >
                              <option value="borrador">Borrador</option>
                              <option value="enviado">Enviado</option>
                              <option value="reservado">Confirmado / Reservado</option>
                              <option value="cancelado">Cancelado</option>
                            </select>
                            <span
                              className={`quotes-balance-pill ${
                                remaining === 0 ? "pagado" : "pendiente"
                              }`}
                            >
                              {remaining === 0
                                ? "Pagado"
                                : `Saldo: ${formatSoles(remaining)}`}
                            </span>
                          </div>
                        </div>
                        <div className="quotes-saved-amount">
                          <b>{formatSoles(row.totalCents)}</b>
                          {row.advanceCents > 0 && (
                            <small>Abono: {formatSoles(row.advanceCents)}</small>
                          )}
                        </div>
                      </div>

                      <div className="quotes-saved-meta">
                        <span>
                          📅 {row.eventDate || "Fecha por definir"}
                          {row.eventTime ? ` · ${row.eventTime}` : ""}
                        </span>
                        <span>
                          📍 {row.modality}
                          {row.zone ? ` · ${row.zone}` : ""}
                        </span>
                        <span>
                          👥 {row.chairCount} sillas · {rowPlates} platos
                        </span>
                        {row.phone && <span>📞 {row.phone}</span>}
                      </div>

                      <div className="quotes-saved-actions">
                        <div className="quotes-saved-actions-main">
                          <button
                            type="button"
                            className={`promo-btn-sec ${
                              remaining > 0 ? "quotes-btn-abono" : ""
                            }`}
                            onClick={() => {
                              const rem = Math.max(
                                0,
                                row.totalCents - row.advanceCents
                              );
                              setPaymentModalQuote({
                                row,
                                addAmountSoles:
                                  row.advanceCents === 0 && rem > 0
                                    ? centsToInput(Math.round(rem * 0.5))
                                    : centsToInput(rem),
                                markReserved: true,
                              });
                            }}
                            title="Registrar pago o abono"
                          >
                            <Wallet size={13} /> Abono
                          </button>
                          <button
                            type="button"
                            className="promo-btn-sec"
                            onClick={() =>
                              void runSafePdf("Vista previa · Presupuesto", () =>
                                generateBudgetPdf({
                                  clientName: row.clientName,
                                  phone: row.phone,
                                  eventConcept: row.eventConcept,
                                  eventDate: row.eventDate,
                                  eventTime: row.eventTime,
                                  modality: row.modality,
                                  zone: row.zone,
                                  stayDuration: row.stayDuration,
                                  chairCount: row.chairCount,
                                  items: rowItems,
                                  localRentalCents: row.localRentalCents,
                                  courtesyText: row.courtesyText,
                                  advanceCents: row.advanceCents,
                                  totalCents: row.totalCents,
                                  considerationsText: row.considerationsText,
                                })
                              )
                            }
                          >
                            <FileText size={13} /> Presupuesto
                          </button>
                          <button
                            type="button"
                            className="promo-btn-sec"
                            onClick={() =>
                              void runSafePdf("Vista previa · Ficha de reserva", () =>
                                generateReservationPdf({
                                  clientName: row.clientName,
                                  phone: row.phone,
                                  eventConcept: row.eventConcept,
                                  eventDate: row.eventDate,
                                  eventTime: row.eventTime,
                                  modality: row.modality,
                                  zone: row.zone,
                                  address: row.address,
                                  chairCount: row.chairCount,
                                  stayDuration: row.stayDuration,
                                  items: rowItems,
                                  localRentalCents: row.localRentalCents,
                                  courtesyText: row.courtesyText,
                                  advanceCents: row.advanceCents,
                                  totalCents: row.totalCents,
                                  considerationsText: row.considerationsText,
                                  status: row.status,
                                })
                              )
                            }
                          >
                            <ReceiptText size={13} /> Ficha
                          </button>
                          <button
                            type="button"
                            className="promo-btn-sec quotes-btn-wa"
                            onClick={() =>
                              setWhatsappModalQuote({
                                clientName: row.clientName,
                                phone: row.phone,
                                message: buildWhatsappSummary({
                                  clientName: row.clientName,
                                  eventConcept: row.eventConcept,
                                  eventDate: row.eventDate,
                                  eventTime: row.eventTime,
                                  chairCount: row.chairCount,
                                  items: rowItems,
                                  localRentalCents: row.localRentalCents,
                                  courtesyText: row.courtesyText,
                                  totalCents: row.totalCents,
                                  advanceCents: row.advanceCents,
                                }),
                              })
                            }
                          >
                            <MessageSquareText size={13} /> WhatsApp
                          </button>
                        </div>
                        <div className="quotes-saved-actions-util">
                          <button
                            type="button"
                            className="promo-btn-sec"
                            onClick={() => loadQuoteIntoBuilder(row)}
                            title="Editar presupuesto"
                          >
                            <Pencil size={13} /> Editar
                          </button>
                          <button
                            type="button"
                            className="promo-btn-sec"
                            onClick={() => loadQuoteIntoBuilder(row, true)}
                            title="Duplicar presupuesto"
                          >
                            <Copy size={13} />
                          </button>
                          <button
                            type="button"
                            className="promo-btn-danger"
                            onClick={() => setConfirmDeleteQuoteId(row.id)}
                            title="Eliminar presupuesto"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      {confirmDeleteQuoteId === row.id && (
                        <div className="promo-delete-confirm">
                          <span>
                            ¿Eliminar el presupuesto de <b>“{row.clientName}”</b>?
                          </span>
                          <div>
                            <button
                              type="button"
                              className="promo-btn-danger-solid"
                              onClick={() => deleteQuoteMut.mutate({ id: row.id })}
                            >
                              Sí, eliminar
                            </button>
                            <button
                              type="button"
                              className="promo-btn-sec"
                              onClick={() => setConfirmDeleteQuoteId(null)}
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="quotes-empty-box">
                <Sparkles size={20} />
                <p>
                  Aún no hay presupuestos con ese filtro. Pulsa{" "}
                  <b>+ Nuevo presupuesto</b> para armar el primero.
                </p>
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="panel eq-panel-aire">
          <div className="eq-sec-cab" style={{ marginBottom: 12 }}>
            <div>
              <h3>Tarifario base de combos y alquiler</h3>
              <p className="eq-sec-sub">
                Edita precios normales, tarifa especial por volumen y el costo
                del alquiler de local (requiere PIN de administrador).
              </p>
            </div>
            <button
              type="button"
              className="small-action"
              onClick={() => setShowNewCatalog(value => !value)}
            >
              {showNewCatalog ? "Cerrar" : "+ Agregar al tarifario"}
            </button>
          </div>

          {showNewCatalog && (
            <div className="promo-edit-box" style={{ marginBottom: 16 }}>
              <div className="promo-edit-grid">
                <label>
                  <span>Descripción del combo o servicio</span>
                  <input
                    value={catName}
                    onChange={event => setCatName(event.target.value)}
                    placeholder="Ej. ½ pollo + papas + ensalada"
                  />
                </label>
                <label>
                  <span>Tipo</span>
                  <select
                    value={catCategory}
                    onChange={event => setCatCategory(event.target.value)}
                  >
                    <option value="combo">Combo / Plato</option>
                    <option value="local">Alquiler de local</option>
                    <option value="extra">Extra / Adicional</option>
                  </select>
                </label>
                <label>
                  <span>Precio base (S/)</span>
                  <input
                    type="number"
                    step="0.50"
                    value={catPrice}
                    onChange={event => setCatPrice(event.target.value)}
                  />
                </label>
                <label>
                  <span>Precio por volumen (S/)</span>
                  <input
                    type="number"
                    step="0.50"
                    value={catSpecialPrice}
                    onChange={event => setCatSpecialPrice(event.target.value)}
                  />
                </label>
                <label>
                  <span>Aplica desde (platos)</span>
                  <input
                    type="number"
                    min={1}
                    value={catMinVol}
                    onChange={event => setCatMinVol(event.target.value)}
                  />
                </label>
              </div>
              <div className="promo-edit-actions">
                <button
                  type="button"
                  className="promo-btn-save"
                  disabled={catName.trim().length < 2 || saveCatMut.isPending}
                  onClick={async () => {
                    const pin = await askPin("Agregar ítem al tarifario.");
                    if (!pin) return;
                    saveCatMut.mutate({
                      name: catName.trim(),
                      category: catCategory,
                      unitPriceCents: solesToCents(catPrice),
                      specialPriceCents: solesToCents(catSpecialPrice),
                      minVolumeForSpecial: Math.max(1, Number(catMinVol) || 30),
                      active: 1,
                      adminPin: pin,
                    });
                  }}
                >
                  Guardar en tarifario
                </button>
              </div>
            </div>
          )}

          <div className="promo-cards-list">
            {catalog.map(cat => {
              const isEd = editingCatId === cat.id;
              return (
                <article
                  className={`promo-card ${cat.active ? "" : "is-paused"}`}
                  key={cat.id}
                >
                  {isEd ? (
                    <div className="promo-edit-box">
                      <div className="promo-edit-grid">
                        <label>
                          <span>Descripción</span>
                          <input
                            value={catDraft.name}
                            onChange={event =>
                              setCatDraft({ ...catDraft, name: event.target.value })
                            }
                          />
                        </label>
                        <label>
                          <span>Precio base (S/)</span>
                          <input
                            type="number"
                            step="0.50"
                            value={catDraft.unitPrice}
                            onChange={event =>
                              setCatDraft({
                                ...catDraft,
                                unitPrice: event.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          <span>Precio especial volumen (S/)</span>
                          <input
                            type="number"
                            step="0.50"
                            value={catDraft.specialPrice}
                            onChange={event =>
                              setCatDraft({
                                ...catDraft,
                                specialPrice: event.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          <span>Desde platos</span>
                          <input
                            type="number"
                            min={1}
                            value={catDraft.minVolume}
                            onChange={event =>
                              setCatDraft({
                                ...catDraft,
                                minVolume: event.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          <span>Estado</span>
                          <select
                            value={catDraft.active}
                            onChange={event =>
                              setCatDraft({
                                ...catDraft,
                                active: Number(event.target.value),
                              })
                            }
                          >
                            <option value={1}>Activo</option>
                            <option value={0}>Pausado</option>
                          </select>
                        </label>
                      </div>
                      <div className="promo-edit-actions">
                        <button
                          type="button"
                          className="promo-btn-save"
                          onClick={async () => {
                            const pin = await askPin("Actualizar tarifa.");
                            if (!pin) return;
                            updateCatMut.mutate({
                              id: cat.id,
                              name: catDraft.name.trim(),
                              category: catDraft.category,
                              unitPriceCents: solesToCents(catDraft.unitPrice),
                              specialPriceCents: solesToCents(
                                catDraft.specialPrice
                              ),
                              minVolumeForSpecial: Math.max(
                                1,
                                Number(catDraft.minVolume) || 30
                              ),
                              active: catDraft.active,
                              adminPin: pin,
                            });
                          }}
                        >
                          Guardar
                        </button>
                        <button
                          type="button"
                          className="promo-btn-sec"
                          onClick={() => setEditingCatId(null)}
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="promo-card-row">
                      <div className="promo-card-info">
                        <div className="promo-card-title">
                          <b>{cat.name}</b>
                          <span className="quotes-price-badge">
                            {formatSoles(cat.unitPriceCents)}
                          </span>
                        </div>
                        <small>
                          Tipo: {cat.category} · Tarifa especial desde{" "}
                          {cat.minVolumeForSpecial} platos:{" "}
                          {formatSoles(
                            cat.specialPriceCents ?? cat.unitPriceCents
                          )}
                        </small>
                      </div>
                      <div className="promo-card-actions">
                        <button
                          type="button"
                          className="promo-btn-sec"
                          onClick={() => {
                            setEditingCatId(cat.id);
                            setCatDraft({
                              name: cat.name,
                              category: cat.category,
                              unitPrice: centsToInput(cat.unitPriceCents),
                              specialPrice: centsToInput(
                                cat.specialPriceCents ?? cat.unitPriceCents
                              ),
                              minVolume: String(cat.minVolumeForSpecial),
                              active: cat.active ? 1 : 0,
                            });
                          }}
                        >
                          <Pencil size={13} /> Editar
                        </button>
                        <button
                          type="button"
                          className="promo-btn-danger"
                          onClick={async () => {
                            const pin = await askPin(
                              `Eliminar "${cat.name}" del tarifario.`
                            );
                            if (pin)
                              deleteCatMut.mutate({ id: cat.id, adminPin: pin });
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {pdfPreview &&
        createPortal(
          <div className="bw-modal-backdrop" onClick={closePdfPreview}>
            <div
              className="bw-modal quotes-pdf-preview-modal"
              onClick={event => event.stopPropagation()}
            >
              <div className="bw-modal-head">
                <div>
                  <p className="eyebrow">VISTA PREVIA DEL DOCUMENTO</p>
                  <h3>{pdfPreview.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={closePdfPreview}
                  aria-label="Cerrar vista previa"
                >
                  ×
                </button>
              </div>
              <iframe
                className="quotes-pdf-frame"
                src={pdfPreview.blobUrl}
                title={pdfPreview.title}
              />
              <div className="promo-edit-actions" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="promo-btn-save"
                  onClick={() => {
                    pdfPreview.doc.save(pdfPreview.filename);
                    showTempNotice("✓ PDF descargado.");
                  }}
                >
                  <FileText size={14} /> Descargar PDF
                </button>
                <a
                  className="promo-btn-sec"
                  href={pdfPreview.blobUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir en pestaña nueva
                </a>
                <button
                  type="button"
                  className="promo-btn-sec"
                  onClick={closePdfPreview}
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {whatsappModalQuote &&
        createPortal(
          <div
            className="bw-modal-backdrop"
            onClick={() => setWhatsappModalQuote(null)}
          >
            <div
              className="bw-modal quotes-wa-modal"
              onClick={event => event.stopPropagation()}
            >
              <div className="bw-modal-head">
                <div>
                  <p className="eyebrow">ENVIAR PRESUPUESTO</p>
                  <h3>{whatsappModalQuote.clientName || "Cliente"}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setWhatsappModalQuote(null)}
                  aria-label="Cerrar"
                >
                  ×
                </button>
              </div>
              <textarea
                rows={10}
                value={whatsappModalQuote.message}
                onChange={event =>
                  setWhatsappModalQuote({
                    ...whatsappModalQuote,
                    message: event.target.value,
                  })
                }
              />
              <div className="promo-edit-actions" style={{ marginTop: 12 }}>
                <a
                  className="promo-btn-save"
                  href={`https://wa.me/${whatsappModalQuote.phone.replace(/\D/g, "")}?text=${encodeURIComponent(whatsappModalQuote.message)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir WhatsApp
                </a>
                <button
                  type="button"
                  className="promo-btn-sec"
                  onClick={() => {
                    void navigator.clipboard.writeText(
                      whatsappModalQuote.message
                    );
                    showTempNotice("✓ Mensaje copiado.");
                  }}
                >
                  Copiar texto
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {paymentModalQuote &&
        createPortal(
          <div
            className="bw-modal-backdrop"
            onClick={() => setPaymentModalQuote(null)}
          >
            <div
              className="bw-modal quotes-wa-modal"
              onClick={event => event.stopPropagation()}
            >
              {(() => {
                const { row, addAmountSoles, markReserved } = paymentModalQuote;
                const addCents = solesToCents(addAmountSoles);
                const currentRemaining = Math.max(
                  0,
                  row.totalCents - row.advanceCents
                );
                const newAdvanceCents = Math.min(
                  row.totalCents,
                  row.advanceCents + addCents
                );
                const newRemaining = Math.max(
                  0,
                  row.totalCents - newAdvanceCents
                );
                const savePayment = async (openFichaAfter: boolean) => {
                  const nextStatus: EventQuoteRow["status"] =
                    markReserved && row.status !== "cancelado"
                      ? "reservado"
                      : row.status;
                  await updateQuoteMut.mutateAsync({
                    id: row.id,
                    clientName: row.clientName,
                    phone: row.phone,
                    eventConcept: row.eventConcept || "",
                    eventDate: row.eventDate,
                    eventTime: row.eventTime,
                    modality: row.modality,
                    zone: row.zone,
                    address: row.address,
                    chairCount: row.chairCount,
                    stayDuration: row.stayDuration,
                    itemsJson: row.itemsJson,
                    localRentalCents: row.localRentalCents,
                    courtesyText: row.courtesyText,
                    advanceCents: newAdvanceCents,
                    totalCents: row.totalCents,
                    considerationsText: row.considerationsText,
                    status: nextStatus,
                  });
                  setPaymentModalQuote(null);
                  showTempNotice("✓ Pago / abono registrado.");
                  if (openFichaAfter) {
                    const rowItems = parseItems(row.itemsJson);
                    void runSafePdf("Vista previa · Ficha de reserva", () =>
                      generateReservationPdf({
                        clientName: row.clientName,
                        phone: row.phone,
                        eventConcept: row.eventConcept,
                        eventDate: row.eventDate,
                        eventTime: row.eventTime,
                        modality: row.modality,
                        zone: row.zone,
                        address: row.address,
                        chairCount: row.chairCount,
                        stayDuration: row.stayDuration,
                        items: rowItems,
                        localRentalCents: row.localRentalCents,
                        courtesyText: row.courtesyText,
                        advanceCents: newAdvanceCents,
                        totalCents: row.totalCents,
                        considerationsText: row.considerationsText,
                        status: nextStatus,
                      })
                    );
                  }
                };
                return (
                  <>
                    <div className="bw-modal-head">
                      <div>
                        <p className="eyebrow">REGISTRAR PAGO O ABONO</p>
                        <h3>{row.clientName || "Cliente"}</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPaymentModalQuote(null)}
                        aria-label="Cerrar"
                      >
                        ×
                      </button>
                    </div>
                    <div
                      className="quotes-review-rows"
                      style={{ marginBottom: 12 }}
                    >
                      <div>
                        <span>Total presupuesto</span>
                        <b>{formatSoles(row.totalCents)}</b>
                      </div>
                      <div>
                        <span>Abonado actual</span>
                        <b>{formatSoles(row.advanceCents)}</b>
                      </div>
                      <div>
                        <span>Saldo pendiente</span>
                        <b>{formatSoles(currentRemaining)}</b>
                      </div>
                    </div>
                    <label
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                        fontSize: 12.5,
                        fontWeight: 700,
                      }}
                    >
                      <span>Monto del abono a agregar (S/)</span>
                      <input
                        type="number"
                        step="1"
                        min={0}
                        value={addAmountSoles}
                        onChange={event =>
                          setPaymentModalQuote({
                            ...paymentModalQuote,
                            addAmountSoles: event.target.value,
                          })
                        }
                        style={{
                          height: 38,
                          padding: "0 10px",
                          borderRadius: 10,
                          border: "1px solid var(--v1-linea)",
                        }}
                      />
                    </label>
                    {currentRemaining > 0 && (
                      <div className="quotes-quick-chips" style={{ marginTop: 8 }}>
                        {[
                          {
                            label: "30% total",
                            cents: Math.round(row.totalCents * 0.3),
                          },
                          {
                            label: "50% saldo",
                            cents: Math.round(currentRemaining * 0.5),
                          },
                          {
                            label: "Saldo completo",
                            cents: currentRemaining,
                          },
                        ].map(preset => (
                          <button
                            key={preset.label}
                            type="button"
                            className={
                              addCents === preset.cents ? "activo" : ""
                            }
                            onClick={() =>
                              setPaymentModalQuote({
                                ...paymentModalQuote,
                                addAmountSoles: centsToInput(preset.cents),
                              })
                            }
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    )}
                    <div
                      className="quotes-total-summary"
                      style={{ marginTop: 12 }}
                    >
                      <b>Nuevo abonado: {formatSoles(newAdvanceCents)}</b>
                      <small>
                        Nuevo saldo restante: {formatSoles(newRemaining)}
                      </small>
                    </div>
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        marginTop: 12,
                        fontSize: 12.5,
                        fontWeight: 600,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={markReserved}
                        onChange={event =>
                          setPaymentModalQuote({
                            ...paymentModalQuote,
                            markReserved: event.target.checked,
                          })
                        }
                      />
                      <span>Cambiar estado a “Reservado”</span>
                    </label>
                    <div
                      className="promo-edit-actions"
                      style={{ marginTop: 14 }}
                    >
                      <button
                        type="button"
                        className="promo-btn-save"
                        disabled={updateQuoteMut.isPending}
                        onClick={() => void savePayment(true)}
                      >
                        <ReceiptText size={14} /> Guardar y ver Ficha
                      </button>
                      <button
                        type="button"
                        className="promo-btn-sec"
                        disabled={updateQuoteMut.isPending}
                        onClick={() => void savePayment(false)}
                      >
                        Solo guardar abono
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
