import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  Copy,
  FileText,
  MessageSquareText,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  Sparkles,
  Trash2,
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

let quoteAssetsPromise: Promise<{ logo: string | null; pattern: string | null }> | null =
  null;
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
  quoteAssetsPromise = Promise.all([
    toDataUrl("/manus-storage/logo-coronel.png"),
    toDataUrl("/manus-storage/patron-pdf.png"),
  ]).then(([logo, pattern]) => ({ logo, pattern }));
  return quoteAssetsPromise;
}

async function generateBudgetPdf(quote: {
  clientName: string;
  phone: string;
  eventDate: string;
  stayDuration: string;
  chairCount: number;
  items: QuoteLineItem[];
  localRentalCents: number;
  courtesyText: string;
  advanceCents: number;
  totalCents: number;
}) {
  const { logo, pattern } = await loadQuotePdfAssets();
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 42;
  const forest = [20, 92, 54] as const;
  const ink = [20, 28, 22] as const;
  const muted = [95, 111, 101] as const;

  if (pattern) {
    try {
      for (let x = 0; x < pageW; x += 250) {
        for (let y = 96; y < pageH - 40; y += 250) {
          doc.addImage(pattern, "PNG", x, y, 250, 250, undefined, "FAST");
        }
      }
    } catch {
      // ignora patrón si el navegador bloquea la imagen
    }
  }
  if (logo) {
    try {
      doc.addImage(logo, "PNG", margin, 26, 82, 46, undefined, "FAST");
    } catch {
      // ignora logo si falla decodificación
    }
  }

  doc.setTextColor(...forest);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("Presupuesto de Evento", pageW - margin, 44, { align: "right" });
  doc.setTextColor(...muted);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(
    `Estancia estimada: ${quote.stayDuration || "3 a 3.5 horas"}`,
    pageW - margin,
    60,
    { align: "right" }
  );
  doc.setDrawColor(220, 232, 224);
  doc.line(margin, 82, pageW - margin, 82);

  doc.setTextColor(...ink);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(`Cliente: ${quote.clientName || "Por definir"}`, margin, 104);
  doc.setFont("helvetica", "normal");
  doc.text(
    `Fecha: ${quote.eventDate || "Por confirmar"}   ·   Teléfono: ${quote.phone || "—"}   ·   Personas/Sillas: ${quote.chairCount}`,
    margin,
    120
  );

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
  if (quote.courtesyText.trim()) {
    tableRows.push([
      quote.courtesyText.trim(),
      "Cortesía de la casa",
      "S/ 0.00",
      "Cortesía",
    ]);
  }

  autoTable(doc, {
    head: [["Concepto", "Unidades", "Precio", "Total"]],
    body: tableRows,
    startY: 138,
    margin: { left: margin, right: margin, bottom: 80 },
    theme: "plain",
    styles: {
      font: "helvetica",
      fontSize: 9,
      cellPadding: { top: 8, right: 8, bottom: 8, left: 8 },
      textColor: [...ink],
    },
    headStyles: {
      fillColor: [234, 244, 237],
      textColor: [...forest],
      fontStyle: "bold",
    },
    columnStyles: {
      1: { halign: "center", cellWidth: 85 },
      2: { halign: "right", cellWidth: 72 },
      3: { halign: "right", cellWidth: 78, fontStyle: "bold" },
    },
  });

  const finalY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? 300) + 18;
  const remaining = Math.max(0, quote.totalCents - quote.advanceCents);

  doc.setFillColor(244, 248, 245);
  doc.setDrawColor(207, 227, 214);
  doc.roundedRect(margin, finalY, pageW - margin * 2, 54, 10, 10, "FD");
  doc.setTextColor(...forest);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(`Total: ${formatSoles(quote.totalCents)}`, margin + 14, finalY + 23);
  doc.setFontSize(9.5);
  doc.setTextColor(...ink);
  doc.text(
    `Adelanto: ${formatSoles(quote.advanceCents)}   ·   Saldo restante: ${formatSoles(remaining)}`,
    margin + 14,
    finalY + 41
  );

  doc.setTextColor(...muted);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(
    "Jorge Cárdenas · Gerente General · Coronel  |  +51 902 670 076  |  Comas, Lima, Perú",
    pageW / 2,
    pageH - 28,
    { align: "center" }
  );

  const slug = (quote.clientName || "cliente")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
  doc.save(`presupuesto-coronel-${slug}.pdf`);
}

async function generateReservationPdf(quote: {
  clientName: string;
  phone: string;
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
}) {
  const { logo, pattern } = await loadQuotePdfAssets();
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 46;
  const forest = [20, 92, 54] as const;
  const coral = [210, 44, 28] as const;
  const ink = [20, 28, 22] as const;
  const muted = [90, 105, 95] as const;

  if (pattern) {
    try {
      for (let x = 0; x < pageW; x += 250) {
        for (let y = 0; y < pageH; y += 250) {
          doc.addImage(pattern, "PNG", x, y, 250, 250, undefined, "FAST");
        }
      }
    } catch {
      // ignora patrón si falla decodificación
    }
  }
  if (logo) {
    try {
      doc.addImage(logo, "PNG", margin, 28, 86, 48, undefined, "FAST");
    } catch {
      // ignora logo si falla decodificación
    }
  }

  doc.setTextColor(...forest);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.text("Ficha de reserva", pageW - margin, 48, { align: "right" });
  doc.setTextColor(...ink);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text("¡Gracias por elegirnos! Será un gusto atenderte.", pageW - margin, 65, {
    align: "right",
  });
  doc.setTextColor(...muted);
  doc.setFontSize(8.5);
  doc.text(
    `Estancia estimada: ${quote.stayDuration || "3 a 3.5 horas"}`,
    pageW - margin,
    79,
    { align: "right" }
  );

  let y = 114;
  const sectionTitle = (title: string) => {
    doc.setTextColor(...forest);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(title, margin, y);
    doc.setDrawColor(210, 225, 215);
    doc.line(margin, y + 6, pageW - margin, y + 6);
    y += 24;
  };
  const fieldPair = (
    label1: string,
    val1: string,
    label2?: string,
    val2?: string
  ) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...ink);
    doc.text(`${label1}: `, margin, y);
    const w1 = doc.getTextWidth(`${label1}: `);
    doc.setFont("helvetica", "normal");
    doc.text(val1 || "—", margin + w1, y);
    if (label2) {
      const col2 = pageW / 2 + 10;
      doc.setFont("helvetica", "bold");
      doc.text(`${label2}: `, col2, y);
      const w2 = doc.getTextWidth(`${label2}: `);
      doc.setFont("helvetica", "normal");
      doc.text(val2 || "—", col2 + w2, y);
    }
    y += 20;
  };

  sectionTitle("Tus datos");
  fieldPair("Nombre", quote.clientName);
  fieldPair("Teléfono", quote.phone, "Fecha reservada", quote.eventDate);
  y += 10;

  sectionTitle("Tu reserva");
  fieldPair("Hora", quote.eventTime || "Por confirmar", "Modalidad", quote.modality);
  fieldPair(
    "Zona",
    quote.zone || "Salón principal",
    "Cantidad de sillas",
    `${quote.chairCount} sillas`
  );
  if (quote.modality === "Delivery" || quote.address.trim()) {
    fieldPair("Dirección", quote.address || "Por confirmar");
  }
  y += 10;

  sectionTitle("Lo que vas a disfrutar");
  const totalPlates = quote.items.reduce((sum, item) => sum + item.units, 0);
  fieldPair("Cantidad de platos reservados", `${totalPlates} platos`);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("Platos y conceptos reservados:", margin, y);
  y += 16;
  doc.setFont("helvetica", "normal");
  quote.items.forEach(item => {
    const line = `• ${item.units} × ${item.name} (${formatSoles(item.units * item.unitPriceCents)})`;
    const wrapped = doc.splitTextToSize(line, pageW - margin * 2 - 8);
    doc.text(wrapped, margin + 6, y);
    y += wrapped.length * 13 + 3;
  });
  if (quote.localRentalCents > 0) {
    doc.text(
      `• Alquiler de local / espacio: ${formatSoles(quote.localRentalCents)}`,
      margin + 6,
      y
    );
    y += 16;
  }
  if (quote.courtesyText.trim()) {
    y += 4;
    doc.setFont("helvetica", "bold");
    doc.text("Cortesías:", margin, y);
    y += 15;
    doc.setFont("helvetica", "normal");
    const wrappedC = doc.splitTextToSize(
      quote.courtesyText.trim(),
      pageW - margin * 2
    );
    doc.text(wrappedC, margin, y);
    y += wrappedC.length * 13 + 8;
  }
  y += 8;

  sectionTitle("Pagos");
  const remaining = Math.max(0, quote.totalCents - quote.advanceCents);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...ink);
  doc.text("Adelanto a cuenta: ", margin, y);
  doc.setTextColor(...forest);
  doc.text(formatSoles(quote.advanceCents), margin + 102, y);

  const col2 = pageW / 2 + 10;
  doc.setTextColor(...ink);
  doc.text("Monto restante: ", col2, y);
  doc.setTextColor(...coral);
  doc.text(formatSoles(remaining), col2 + 88, y);
  y += 26;

  sectionTitle("Consideraciones");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.2);
  doc.setTextColor(...ink);
  const bullets = (quote.considerationsText || DEFAULT_CONSIDERATIONS)
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean);
  bullets.forEach(line => {
    const wrapped = doc.splitTextToSize(`• ${line}`, pageW - margin * 2);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 13 + 4;
  });

  const footY = Math.max(y + 24, pageH - 96);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(9.5);
  doc.setTextColor(...muted);
  doc.text(
    "Al firmar, ambas partes quedamos conformes con lo acordado. ¡Nos vemos pronto!",
    pageW / 2,
    footY,
    { align: "center" }
  );
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...ink);
  doc.text("Jorge Cárdenas", pageW / 2, footY + 26, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...muted);
  doc.text("Gerente General · Coronel", pageW / 2, footY + 39, {
    align: "center",
  });
  doc.text(
    "jorgecardenas5576@gmail.com  ·  +51 902 670 076  ·  Comas, Lima, Perú.",
    pageW / 2,
    pageH - 26,
    { align: "center" }
  );

  const slug = (quote.clientName || "cliente")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
  doc.save(`ficha-reserva-coronel-${slug}.pdf`);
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

  // Builder state
  const [clientName, setClientName] = useState("");
  const [phone, setPhone] = useState("");
  const [lastAutoPhone, setLastAutoPhone] = useState("");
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
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 4000);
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
    setShowBuilder(true);
  };

  const loadQuoteIntoBuilder = (row: EventQuoteRow, asDuplicate = false) => {
    setEditingQuoteId(asDuplicate ? null : row.id);
    setClientName(asDuplicate ? `${row.clientName} (Copia)` : row.clientName);
    setPhone(row.phone);
    setLastAutoPhone("");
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
    setShowBuilder(true);
  };

  const addCatalogItemToBuilder = (cat: QuoteCatalogItem) => {
    if (cat.category === "local") {
      setIncludeRental(true);
      setRentalSoles(centsToInput(cat.unitPriceCents));
      return;
    }
    const useSpecial =
      cat.specialPriceCents !== null &&
      Math.max(chairCount, totalPlates) >= cat.minVolumeForSpecial;
    const price = useSpecial
      ? (cat.specialPriceCents as number)
      : cat.unitPriceCents;
    setItems(current => [...current, { name: cat.name, units: 10, unitPriceCents: price }]);
  };

  const handleSaveQuote = () => {
    if (clientName.trim().length < 2) return;
    const payload = {
      clientName: clientName.trim(),
      phone: phone.trim(),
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
    eventDate: string;
    eventTime: string;
    chairCount: number;
    items: QuoteLineItem[];
    localRentalCents: number;
    courtesyText: string;
    totalCents: number;
    advanceCents: number;
  }) => {
    const lines = [
      `Hola ${q.clientName || ""}, te compartimos tu presupuesto de Restaurante Coronel:`,
      q.eventDate ? `Fecha: ${q.eventDate} (${q.eventTime || "hora por confirmar"})` : "",
      `Personas / sillas: ${q.chairCount}`,
      "",
      ...q.items.map(
        i => `• ${i.units} × ${i.name} — ${formatSoles(i.units * i.unitPriceCents)}`
      ),
      q.localRentalCents > 0
        ? `• Alquiler de espacio — ${formatSoles(q.localRentalCents)}`
        : "",
      q.courtesyText.trim() ? `Cortesía: ${q.courtesyText.trim()}` : "",
      "",
      `Total: ${formatSoles(q.totalCents)}`,
      q.advanceCents > 0
        ? `Adelanto: ${formatSoles(q.advanceCents)} · Saldo: ${formatSoles(Math.max(0, q.totalCents - q.advanceCents))}`
        : "",
      "Quedamos atentos para confirmar tu reserva.",
    ];
    return lines.filter(Boolean).join("\n");
  };

  const visibleQuotes = useMemo(
    () =>
      quotes.filter(q => {
        if (statusFilter !== "todos" && q.status !== statusFilter) return false;
        const query = normalizeText(searchText.trim());
        if (!query) return true;
        return normalizeText(`${q.clientName} ${q.phone} ${q.zone}`).includes(
          query
        );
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
        <img className="eq-hero-fondo" src="/fotos/banda.jpg" alt="" />
        <div className="eq-hero-caja">
          <h2>
            Presupuestos y{" "}
            <span className="titular-suave">fichas de reserva</span>.
          </h2>
          <p className="eq-hero-sub">
            Arma propuestas para eventos con combos, tarifas por volumen,
            alquiler opcional y cortesías. Descarga el presupuesto o la ficha de
            reserva con el logo de Coronel en 1 clic.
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
                    Completa los datos y exporta el PDF de presupuesto o la ficha
                    de reserva.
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

              <div className="quotes-section-block">
                <h4>1 · Tus datos y detalle de reserva</h4>
                <div className="promo-edit-grid">
                  <label>
                    <span>Cliente</span>
                    <input
                      list="quote-clients-datalist"
                      value={clientName}
                      onChange={event => {
                        const val = event.target.value;
                        setClientName(val);
                        const match = allKnownClients.find(
                          c => normalizeText(c.name) === normalizeText(val.trim())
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
                        setModality(event.target.value as "En local" | "Delivery")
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
                    <span>Cantidad de sillas / personas</span>
                    <input
                      type="number"
                      min={1}
                      value={chairCount}
                      onChange={event =>
                        setChairCount(Math.max(1, Number(event.target.value) || 1))
                      }
                    />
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
                  <h4>2 · Platos, alquiler y cortesías</h4>
                  <span className="quotes-plates-pill">
                    {totalPlates} platos ·{" "}
                    {totalPlates >= 30
                      ? "Aplica tarifa especial (30+)"
                      : "Menos de 30 platos"}
                  </span>
                </div>
                <div className="quotes-catalog-quick">
                  {catalog
                    .filter(c => c.active)
                    .map(cat => (
                      <button
                        type="button"
                        key={cat.id}
                        className="promo-btn-sec"
                        onClick={() => addCatalogItemToBuilder(cat)}
                      >
                        <Plus size={13} /> {cat.name} (
                        {formatSoles(cat.unitPriceCents)})
                      </button>
                    ))}
                </div>

                <div className="quotes-lines-list">
                  {items.map((item, idx) => (
                    <div className="quotes-line-row" key={idx}>
                      <input
                        value={item.name}
                        onChange={event =>
                          setItems(current =>
                            current.map((row, i) =>
                              i === idx ? { ...row, name: event.target.value } : row
                            )
                          )
                        }
                        placeholder="Plato o concepto"
                      />
                      <input
                        type="number"
                        min={1}
                        value={item.units}
                        onChange={event =>
                          setItems(current =>
                            current.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    units: Math.max(0, Number(event.target.value) || 0),
                                  }
                                : row
                            )
                          )
                        }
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
                                    unitPriceCents: solesToCents(event.target.value),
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
                          setItems(current => current.filter((_, i) => i !== idx))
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
                        { name: "", units: 1, unitPriceCents: 0 },
                      ])
                    }
                  >
                    <Plus size={13} /> Agregar línea manual
                  </button>
                </div>

                <div className="promo-edit-grid" style={{ marginTop: 14 }}>
                  <label>
                    <span>Alquiler de local / espacio (opcional)</span>
                    <div className="quotes-rental-box">
                      <input
                        type="checkbox"
                        checked={includeRental}
                        onChange={event => setIncludeRental(event.target.checked)}
                      />
                      <span>Incluir alquiler</span>
                      {includeRental && (
                        <input
                          type="number"
                          step="1"
                          min={0}
                          value={rentalSoles}
                          onChange={event => setRentalSoles(event.target.value)}
                          placeholder="0.00"
                        />
                      )}
                    </div>
                  </label>
                  <label style={{ gridColumn: "span 2" }}>
                    <span>Cortesía de la casa (opcional)</span>
                    <input
                      value={courtesyText}
                      onChange={event => setCourtesyText(event.target.value)}
                      placeholder="Ej. 1 Ronda de Sangría o 2 Tequeños por plato"
                    />
                  </label>
                </div>
              </div>

              <div className="quotes-section-block">
                <h4>3 · Pagos, estado y consideraciones</h4>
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
                  </label>
                  <label>
                    <span>Estado</span>
                    <select
                      value={status}
                      onChange={event =>
                        setStatus(event.target.value as EventQuoteRow["status"])
                      }
                    >
                      <option value="borrador">Borrador</option>
                      <option value="enviado">Enviado al cliente</option>
                      <option value="reservado">Reservado / Confirmado</option>
                      <option value="cancelado">Cancelado</option>
                    </select>
                  </label>
                  <div className="quotes-total-summary">
                    <span>Total: <b>{formatSoles(totalCents)}</b></span>
                    <small>Saldo restante: {formatSoles(remainingCents)}</small>
                  </div>
                </div>
                <label className="quotes-considerations-field">
                  <span>Consideraciones (una por línea)</span>
                  <textarea
                    rows={3}
                    value={considerationsText}
                    onChange={event => setConsiderationsText(event.target.value)}
                  />
                </label>
              </div>

              <div className="promo-edit-actions">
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
                    void generateBudgetPdf({
                      clientName,
                      phone,
                      eventDate,
                      stayDuration,
                      chairCount,
                      items,
                      localRentalCents,
                      courtesyText,
                      advanceCents,
                      totalCents,
                    })
                  }
                >
                  <FileText size={14} /> PDF Presupuesto
                </button>
                <button
                  type="button"
                  className="promo-btn-sec"
                  onClick={() =>
                    void generateReservationPdf({
                      clientName,
                      phone,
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
                    })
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
                  <MessageSquareText size={14} /> WhatsApp
                </button>
              </div>
            </section>
          )}

          <section className="panel eq-panel-aire">
            <div className="eq-sec-cab" style={{ marginBottom: 12 }}>
              <div>
                <h3>Historial de presupuestos y reservas</h3>
                <p className="eq-sec-sub">
                  Descarga el presupuesto, la ficha de reserva o duplica una
                  propuesta anterior en 1 clic.
                </p>
              </div>
              <button
                type="button"
                className="small-action"
                onClick={resetBuilder}
              >
                + Nuevo presupuesto
              </button>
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
              <div className="promo-cards-list">
                {visibleQuotes.map(row => {
                  const rowItems = parseItems(row.itemsJson);
                  const rowPlates = rowItems.reduce((s, i) => s + i.units, 0);
                  const remaining = Math.max(0, row.totalCents - row.advanceCents);
                  return (
                    <article className="promo-card" key={row.id}>
                      <div className="promo-card-row">
                        <div className="promo-card-info">
                          <div className="promo-card-title">
                            <b>{row.clientName}</b>
                            <span
                              className={`eq-et ${
                                row.status === "reservado"
                                  ? "verde"
                                  : row.status === "cancelado"
                                    ? "rojo"
                                    : "neutro"
                              }`}
                            >
                              {row.status}
                            </span>
                            <span className="quotes-price-badge">
                              {formatSoles(row.totalCents)}
                            </span>
                          </div>
                          <small>
                            {row.eventDate || "Fecha por definir"} ·{" "}
                            {row.modality} · {row.chairCount} sillas · {rowPlates}{" "}
                            platos · Saldo: {formatSoles(remaining)}
                          </small>
                        </div>
                        <div className="promo-card-actions">
                          <button
                            type="button"
                            className="promo-btn-sec"
                            onClick={() => loadQuoteIntoBuilder(row)}
                          >
                            <Pencil size={13} /> Editar
                          </button>
                          <button
                            type="button"
                            className="promo-btn-sec"
                            onClick={() => loadQuoteIntoBuilder(row, true)}
                          >
                            <Copy size={13} /> Duplicar
                          </button>
                          <button
                            type="button"
                            className="promo-btn-sec"
                            onClick={() =>
                              void generateBudgetPdf({
                                clientName: row.clientName,
                                phone: row.phone,
                                eventDate: row.eventDate,
                                stayDuration: row.stayDuration,
                                chairCount: row.chairCount,
                                items: rowItems,
                                localRentalCents: row.localRentalCents,
                                courtesyText: row.courtesyText,
                                advanceCents: row.advanceCents,
                                totalCents: row.totalCents,
                              })
                            }
                          >
                            <FileText size={13} /> PDF
                          </button>
                          <button
                            type="button"
                            className="promo-btn-sec"
                            onClick={() =>
                              void generateReservationPdf({
                                clientName: row.clientName,
                                phone: row.phone,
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
                              })
                            }
                          >
                            <ReceiptText size={13} /> Ficha
                          </button>
                          <button
                            type="button"
                            className="promo-btn-sec"
                            onClick={() =>
                              setWhatsappModalQuote({
                                clientName: row.clientName,
                                phone: row.phone,
                                message: buildWhatsappSummary({
                                  clientName: row.clientName,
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
                          <button
                            type="button"
                            className="promo-btn-danger"
                            onClick={() => setConfirmDeleteQuoteId(row.id)}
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
    </>
  );
}
