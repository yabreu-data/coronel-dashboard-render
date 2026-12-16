import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { trpc } from "@/lib/trpc";
import { supabase } from "@/lib/supabase";
import PasswordInput from "@/components/PasswordInput";
import DatePickerField from "@/components/DatePickerField";
import QuotesWorkspace from "@/components/QuotesWorkspace";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import {
  AlertTriangle,
  ArrowUp,
  ArrowUpRight,
  Cake,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  FileText,
  Flag,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  Pencil,
  Phone,
  RefreshCw,
  Rows3,
  Search,
  Sparkles,
  Trash2,
  UserRoundCheck,
  Users,
  X,
  ShieldCheck,
  Settings2,
  History,
  HelpCircle,
  LogOut,
} from "lucide-react";
import { isBirthdayInNextDays } from "@shared/customerUtils";
import { hasScoredQuality, wilsonInterval } from "@shared/metricsUtils";
import { isWithinDateRange } from "@shared/teamUtils";
import { getPreviousPeriod } from "@shared/periodUtils";
import {
  getBirthdayCampaignMetrics,
  getBirthdayCampaignMonthlyMetrics,
} from "@shared/birthdayCampaignUtils";
import { nextPriorityStatus } from "@shared/priorityUtils";
import {
  buildClientMix,
  buildStoryHeadline,
  classifyCommentThemes,
  titleCaseName,
} from "@shared/analysisStory";

type OverviewFocus = "birthdays" | "bad" | "recover" | null;
type CampaignChannel = "llamada" | "whatsapp" | "correo" | "sms";

type Page =
  | "overview"
  | "birthdays"
  | "priorities"
  | "clients"
  | "voice"
  | "team"
  | "promotions"
  | "quotes"
  | "calls"
  | "responsibles"
  | "targetHistory"
  | "profile"
  | "administracion";
type SearchScope = "all" | "clients" | "comments" | "servers";
type RecordItem = {
  id: string;
  timestamp: string;
  clientName: string;
  phone: string;
  birthday: string;
  dish: string;
  comment: string;
  registeredBy: string;
  quality: string;
};
type CallLog = {
  id: number;
  clientKey: string;
  clientName: string;
  phone: string | null;
  callDate: Date | string;
  outcome: string;
  promotion: string | null;
  promotionRedeemed: number;
  nextCallDate: Date | string | null;
  recoveryResult: string | null;
  notes: string | null;
  createdBy: string | null;
  campaignStage: CampaignStage | null;
  assignedTo: string | null;
  campaignChannel: CampaignChannel | null;
  createdAt?: Date | string;
};
type CampaignStage = "week" | "soon" | "tomorrow" | "today" | "past";
type BirthdayCampaign = {
  id: number;
  clientKey: string;
  clientName: string;
  phone: string | null;
  stage: "week" | "soon" | "tomorrow" | "today" | "past";
  channel: CampaignChannel;
  progressStatus: "pending" | "contacted" | "accepted" | "redeemed" | "rejected" | "noanswer";
  promotion: string | null;
  responsible: string | null;
  nextActionAt: Date | string | null;
  nextActionLabel: string | null;
  familyName: string | null;
  familyBirthday: string | null;
  noRedeemReason: string | null;
  notes: string | null;
  updatedBy: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};
type ClientProfile = {
  key: string;
  name: string;
  phone: string;
  count: number;
  quality: string;
  comment: string;
  dish: string;
  segment: "Nuevo" | "Recurrente" | "Fiel" | "En riesgo";
  source: string;
  birthday: string;
};
type ServerCatalogItem = { id: string; name: string; active: boolean };
type PdfMonthlyChartData = {
  title: string;
  goalValue: number;
  unit: "%" | " enc.";
  points: {
    label: string;
    value: number | null;
    surveys: number;
    meets: boolean;
  }[];
};
type ExportPreviewData = {
  title: string;
  subtitle: string;
  columns: string[];
  rows: unknown[][];
  dates?: (Date | null)[];
  filename?: string;
  groupFirstColumn?: boolean;
  chart?: PdfMonthlyChartData;
  chartSeries?: { key: string; label: string; chart: PdfMonthlyChartData }[];
};

type PriorityPersisted = {
  id: number;
  priorityKey: string;
  status: "pending" | "in_progress" | "done";
  responsible: string | null;
  dueDate: Date | string | null;
  updatedBy: string | null;
};
type SystemUser = {
  id: number;
  openId?: string;
  name: string | null;
  email: string | null;
  role?: "user" | "admin";
  canViewCustomers?: number;
  canManageCalls?: number;
  canManageTargets?: number;
  canManageUsers?: number;
  canViewAudit?: number;
  active?: number;
  avatarPreset?: string | null;
  lastSignedIn?: Date | string | null;
};
type AccessUser = SystemUser & {
  id: number;
  isOnline?: boolean;
  role: "user" | "admin";
  canViewCustomers: number;
  canManageCalls: number;
  canManageTargets: number;
  canManageUsers: number;
  canViewAudit: number;
  active: number;
  avatarPreset: string | null;
};
type SessionEvent = {
  id: number;
  openId: string;
  action: "login" | "logout";
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date | string;
};
type AdminSessionEvent = SessionEvent & {
  userName: string | null;
  userEmail: string | null;
};
function hasOfferedPromotion(promotion?: string | null) {
  return Boolean(
    promotion && promotion.trim() && !/^sin promoci[oó]n$/i.test(promotion.trim())
  );
}
const avatarChoices = [
  "coronel",
  "chef",
  "flame",
  "leaf",
  "star",
  "shield",
] as const;
function avatarSymbol(preset?: string | null) {
  return (
    (
      {
        coronel: "🦁",
        chef: "👨‍🍳",
        flame: "🔥",
        leaf: "🌿",
        star: "⭐",
        shield: "🛡️",
      } as Record<string, string>
    )[preset || "coronel"] || "🦁"
  );
}
type PromotionItem = {
  id: number;
  name: string;
  category: string;
  active: number;
};
type ResponsibleUser = {
  id: number;
  name: string;
  email: string | null;
  active: number;
};
type TargetHistoryItem = {
  id: number;
  surveysPerServer: number;
  surveysPerDelivery?: number;
  positiveQualityPercent: number;
  periodLabel: string;
  changedBy: string | null;
  changedAt: Date | string;
};
type AuditItem = {
  id: number;
  entity: string;
  action: string;
  entityId: string | null;
  details: string | null;
  changedBy: string;
  changedAt: Date | string;
};

const tabs: { id: Page; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Centro de acción", icon: LayoutDashboard },
  { id: "birthdays", label: "Cumpleaños", icon: Cake },
  { id: "priorities", label: "Prioridades", icon: Flag },
  { id: "clients", label: "Clientes", icon: Users },
  { id: "voice", label: "Voz del cliente", icon: MessageSquareText },
  { id: "team", label: "Equipo", icon: UserRoundCheck },
  { id: "promotions", label: "Promociones", icon: Sparkles },
  { id: "quotes", label: "Presupuestos", icon: FileText },
  { id: "calls", label: "Llamadas", icon: Phone },
  { id: "responsibles", label: "Encargados", icon: Users },
  { id: "targetHistory", label: "Historial de metas", icon: Clock3 },
  { id: "profile", label: "Mi cuenta", icon: Users },
  { id: "administracion", label: "Cuentas y accesos", icon: Settings2 },
];
const promotionCatalog = [
  "15% de descuento + bebida",
  "Postre gratis en próxima visita",
  "Bebida gratis con plato principal",
  "Combo familiar especial",
  "Envío gratis en próximo delivery",
  "Premio de cumpleaños",
  "Premio cliente fiel",
  "Ninguna",
];
const scrollAppToTop = (behavior: ScrollBehavior = "smooth") => {
  const scroller = document.querySelector<HTMLElement>(".main-area");
  scroller?.scrollTo({ top: 0, behavior });
  document.documentElement.scrollTo({ top: 0, behavior });
  document.body.scrollTo({ top: 0, behavior });
  window.scrollTo({ top: 0, behavior });
};
const clean = (value: string) => value.trim().toLowerCase();
const normalizeText = (value: string) =>
  clean(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const SCROLL_BY_PAGE_KEY = "coronel.scrollByPage.v1";

const readScrollByPage = (): Record<string, number> => {
  try {
    const parsed = JSON.parse(localStorage.getItem(SCROLL_BY_PAGE_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const getCurrentScrollTop = () =>
  Math.max(
    document.querySelector<HTMLElement>(".main-area")?.scrollTop ?? 0,
    window.scrollY,
    document.documentElement.scrollTop,
    document.body.scrollTop
  );

const setCurrentScrollTop = (top: number) => {
  const main = document.querySelector<HTMLElement>(".main-area");
  if (main) main.scrollTop = top;
  document.documentElement.scrollTop = top;
  document.body.scrollTop = top;
  window.scrollTo({ top, behavior: "auto" });
};

const phoneDigits = (value: string) => value.replace(/\D/g, "");
const clientKeyOf = (record: Pick<RecordItem, "phone" | "clientName">) =>
  phoneDigits(record.phone) || normalizeText(record.clientName) || "sin-nombre";
const displayServer = (value: string) => {
  const v = clean(value);
  if (
    !v ||
    v.includes("formulario") ||
    v.includes("web") ||
    v.includes("delivery") ||
    v.includes("cliente (")
  )
    return "DELIVERY / WEB";
  return value.trim().toUpperCase();
};
const channelOf = (record: RecordItem) =>
  displayServer(record.registeredBy) === "DELIVERY / WEB"
    ? "Delivery / web"
    : "Salón";
const parseDate = (value: string) => {
  const local = value
    .trim()
    .match(
      /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
    );
  if (local) {
    const [, d, m, y, h = "0", min = "0", s = "0"] = local;
    return new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(h),
      Number(min),
      Number(s)
    );
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
/* Para cumpleaños sin año ("05/11") se usa el año actual solo para ubicar
   la próxima fecha; la edad no se calcula con este dato. */
const parseBirthdayDate = (value: string) => {
  const text = String(value || "").trim();
  // Acepta dd/mm, dd/mm/yy y dd/mm/yyyy. El año de 2 dígitos se interpreta
  // como 2000+ si es <= 26; si no, 1900+. Un "dd/mm/yy" NO debe caer en el
  // parser de Date nativo porque lo lee como mes/día (08/11/83 → agosto).
  const match = text.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    let year = match[3] ? Number(match[3]) : new Date().getFullYear();
    if (match[3] && year < 100) year += year <= 26 ? 2000 : 1900;
    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return null;
    }
    return date;
  }
  return parseDate(text);
};
function birthdayRecordsWithin(
  records: RecordItem[],
  fromOffset: number,
  toOffset: number
) {
  const now = new Date();
  const start = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + fromOffset
  );
  const end = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + toOffset
  );
  const rows = records
    .map(record => {
      const birthday = parseBirthdayDate(record.birthday);
      if (!birthday) return null;
      const candidates = [
        now.getFullYear() - 1,
        now.getFullYear(),
        now.getFullYear() + 1,
      ].map(year => new Date(year, birthday.getMonth(), birthday.getDate()));
      const target = candidates.find(date => date >= start && date <= end);
      return target ? { record, target } : null;
    })
    .filter(Boolean) as { record: RecordItem; target: Date }[];
  const seen = new Set<string>();
  return rows
    .sort((a, b) => a.target.getTime() - b.target.getTime())
    .map(item => item.record)
    .filter(record => {
      const key = clientKeyOf(record);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
const formatDate = (value: string | Date | null | undefined) => {
  if (!value) return "—";
  const date = value instanceof Date ? value : parseDate(String(value));
  return date
    ? new Intl.DateTimeFormat("es-PE", {
        day: "2-digit",
        month: "short",
      }).format(date)
    : "—";
};
const formatBirthday = (value: string) => {
  const date = parseBirthdayDate(value);
  return date
    ? new Intl.DateTimeFormat("es-PE", {
        day: "2-digit",
        month: "short",
      }).format(date)
    : "—";
};
const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

const productGroupOf = (name: string) => {
  const n = normalizeText(name);
  if (/(pollo|broaster|brasa|pechuga|alita|cuarto|pierna|muslo|pollo a la)/.test(n)) return "Pollos";
  if (/(parrilla|carne|anticucho|chorizo|costilla|res|cerdo|bife)/.test(n)) return "Parrillas";
  if (/(papa|ensalada|arroz|choclo|guarnici|complemento)/.test(n)) return "Guarniciones";
  if (/(bebida|gaseosa|chicha|jugo|agua|cerveza|limonada|refresco)/.test(n)) return "Bebidas";
  if (/(postre|torta|helado|dulce)/.test(n)) return "Postres";
  return "Otros";
};

const segmentLabelFor = (value?: string) =>
  value === "En riesgo"
    ? "Por recuperar"
    : value === "Fiel"
      ? "Frecuente"
      : value === "Recurrente"
        ? "Repite"
        : value === "Nuevo"
          ? "Primera vez"
          : value || "Sin grupo";
const clientSignal = (profile: Pick<ClientProfile, "quality" | "comment">) => {
  const comment = profile.comment?.trim();
  if (comment) return comment;
  const quality = profile.quality?.trim();
  if (!quality || clean(quality) === "sin calificar") {
    return "Sin calificar · falta completar la encuesta";
  }
  return `Calificó ${quality} · no dejó comentario`;
};
const noCommentLabel = (profile: Pick<ClientProfile, "comment">) =>
  profile.comment?.trim() || "No dejó comentario";
const formatDateTime = (value: string | Date | null | undefined) => {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? formatDate(String(value))
    : new Intl.DateTimeFormat("es-PE", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
};
function formatCountChange(
  current: number,
  previous: number,
  percentage: number | null
) {
  const difference = current - previous;
  if (!previous) return "Sin datos previos";
  const verb = difference >= 0 ? "Aumentó" : "Disminuyó";
  const amount = Math.abs(difference);
  const pct =
    percentage === null ? "" : ` (${percentage >= 0 ? "+" : ""}${percentage}%)`;
  return `${verb} ${amount} encuesta${amount === 1 ? "" : "s"}${pct}`;
}
function printReport(extraFilters = "") {
  const header = document.getElementById("print-report-filters");
  const area = document.querySelector(".topbar h1")?.textContent?.trim();
  const context = [
    area && `Área: ${area}`,
    extraFilters || "Sin filtros de fecha adicionales",
  ]
    .filter(Boolean)
    .join(" · ");
  if (header) header.textContent = context;
  window.print();
}

function Face({
  tone,
  size = "md",
}: {
  tone: "great" | "good" | "neutral" | "bad";
  size?: "sm" | "md" | "lg";
}) {
  const faces = { great: "😄", good: "🙂", neutral: "😐", bad: "😞" };
  return (
    <span className={`face face-${tone} face-${size}`} aria-label={tone}>
      {faces[tone]}
    </span>
  );
}
function QualityFace({ percent, count }: { percent: number; count: number }) {
  const minimum = 30;
  const insufficient = count < minimum;
  const tone = insufficient
    ? "neutral"
    : percent >= 0.85
      ? "great"
      : percent >= 0.7
        ? "good"
        : percent >= 0.5
          ? "neutral"
          : "bad";
  const label = insufficient
    ? "Muestra insuficiente"
    : percent >= 0.85
      ? "Muy positiva"
      : percent >= 0.7
        ? "Positiva"
        : percent >= 0.5
          ? "Mejorable"
          : "Negativa";
  return (
    <div className="quality-face">
      <Face tone={tone} size="lg" />
      <div>
        <p className="eyebrow">SENTIMIENTO DE CALIDAD</p>
        <h2>{label}</h2>
        <p className="muted">
          <b>{Math.round(percent * 100)}% positivo</b> · {count} respuesta
          {count === 1 ? "" : "s"}
        </p>
        {insufficient && (
          <small className="quality-explanation">
            Lectura orientativa: faltan {minimum - count} respuesta
            {minimum - count === 1 ? "" : "s"} para la referencia mínima de{" "}
            {minimum}.
          </small>
        )}
      </div>
    </div>
  );
}
function Stat({
  label,
  value,
  detail,
  accent = "blue",
  icon: Icon,
  onClick,
}: {
  label: string;
  value: string | number;
  detail: string;
  accent?: string;
  icon?: typeof Cake;
  onClick?: () => void;
}) {
  const content = (
    <>
      <div className={`stat-icon ${accent}`}>{Icon && <Icon size={18} />}</div>
      <div>
        <p className="eyebrow">{label}</p>
        <strong>{value}</strong>
        <p className="muted">{detail}</p>
      </div>
      {onClick && <ChevronRight className="stat-arrow" size={16} />}
    </>
  );
  return onClick ? (
    <button
      className={`stat-card stat-card-link accent-${accent}`}
      onClick={onClick}
      aria-label={`${label}: abrir detalle`}
    >
      {content}
    </button>
  ) : (
    <div className={`stat-card accent-${accent}`}>{content}</div>
  );
}
type AdminPinRequest = {
  resolve: (pin: string | null) => void;
  reason: string;
};

const AdminPinContext = createContext<
  ((reason?: string) => Promise<string | null>) | null
>(null);

function useAdminPin() {
  const ask = useContext(AdminPinContext);
  if (!ask) throw new Error("useAdminPin debe usarse dentro de AdminPinProvider");
  return ask;
}

function AdminPinProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<AdminPinRequest | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const close = useCallback((value: string | null) => {
    setRequest(current => {
      current?.resolve(value);
      return null;
    });
    setPin("");
    setError("");
  }, []);
  const dialogRef = useDialogFocus(Boolean(request), () => close(null));
  const ask = useCallback(
    (reason = "Confirma esta acción con la clave de administrador.") =>
      new Promise<string | null>(resolve => {
        setPin("");
        setError("");
        setRequest({ resolve, reason });
      }),
    []
  );
  const confirm = () => {
    if (pin.trim() !== "5956") {
      setError("Clave incorrecta. Intenta de nuevo.");
      return;
    }
    close(pin.trim());
  };
  return (
    <AdminPinContext.Provider value={ask}>
      {children}
      {request && (
        <div className="priority-pin-backdrop" onClick={() => close(null)}>
          <div
            className="priority-pin-modal"
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Clave de administrador"
            onClick={event => event.stopPropagation()}
          >
            <p className="eyebrow">CLAVE DE ADMINISTRADOR</p>
            <h3>Confirma el cambio</h3>
            <p className="muted">{request.reason}</p>
            <small className="priority-pin-help">
              Escribe la clave de 4 dígitos. No la compartas con el equipo.
            </small>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pin}
              onChange={event => {
                setPin(event.target.value);
                setError("");
              }}
              onKeyDown={event => {
                if (event.key === "Enter") confirm();
                if (event.key === "Escape") close(null);
              }}
              placeholder="Clave"
              aria-label="Clave de administrador"
            />
            {error && <small className="priority-pin-error">{error}</small>}
            <div className="priority-pin-actions">
              <button className="btn-borde" onClick={() => close(null)}>
                Cancelar
              </button>
              <button className="btn-rojo" onClick={confirm}>
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminPinContext.Provider>
  );
}

function Pill({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}
function BusinessGuide({
  title,
  steps,
}: {
  title: string;
  steps: string[];
}) {
  return (
    <details className="business-guide">
      <summary>
        <HelpCircle size={15} /> ¿Cómo uso esta página?
      </summary>
      <div className="business-guide-body">
        <b>{title}</b>
        <ol>
          {steps.map((step, index) => (
            <li key={step}>
              <span>{index + 1}</span>
              {step}
            </li>
          ))}
        </ol>
      </div>
    </details>
  );
}

type InsightTone = "positive" | "warning" | "critical" | "neutral";

const emphasizeInsight = (text: string) => {
  const parts = text.split(/(“[^”]+”|Calificó (?:Bueno|Regular|Malo))/g);
  return parts.map((part, index) =>
    /^“|^Calificó /.test(part) ? (
      <strong key={`${part}-${index}`}>{part}</strong>
    ) : (
      part
    )
  );
};

function InsightCard({
  label,
  title,
  evidence,
  action,
  tone,
  icon: Icon,
  meta,
  onClick,
  className,
}: {
  label: string;
  title: string;
  evidence: string;
  action?: string;
  tone: InsightTone;
  icon: typeof Clock3;
  meta?: string;
  onClick?: () => void;
  className?: string;
}) {
  const content = (
    <>
      <span className="insight-card-top">
        <span className="insight-icon">
          <Icon size={17} />
        </span>
        <span className="insight-label">{label}</span>
        {meta && <span className="insight-meta">{meta}</span>}
      </span>
      <h3>{emphasizeInsight(title)}</h3>
      <p>{emphasizeInsight(evidence)}</p>
      {action && (
        <span className="insight-action">
          {action} <ChevronRight size={14} />
        </span>
      )}
    </>
  );
  return onClick ? (
    <button
      type="button"
      className={`insight-card insight-${tone} ${className || ""}`}
      onClick={onClick}
    >
      {content}
    </button>
  ) : (
    <article className={`insight-card insight-${tone} ${className || ""}`}>{content}</article>
  );
}


function PageHint({
  title,
  children,
  compact = true,
}: {
  title: string;
  children?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "page-hint page-hint-compact" : "page-hint"}>
      <HelpCircle size={15} />
      <span>
        <b>{title}</b>
        {children ? <small>{children}</small> : null}
      </span>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <Sparkles size={18} />
      <span>{text}</span>
    </div>
  );
}

export default function Home() {
  const { user, logout, loading: authLoading } = useAuth();
  const [sourceTab, setSourceTab] = useState<"original" | "limpia">("limpia");
  const surveyUtils = trpc.useUtils();
  const { data, isLoading, isFetching, refetch, error } =
    trpc.survey.latest.useQuery(
      { tab: sourceTab },
      { refetchInterval: 300000, staleTime: 120000 }
    );
  /**
   * Un solo clic debe leer la hoja real, no la caché de 60s del servidor.
   * Pedimos la versión forzada y la guardamos en la misma clave que renderiza
   * la pantalla, para que lo mostrado sea siempre lo recién leído.
   */
  const refreshNow = async () => {
    try {
      const fresh = await surveyUtils.survey.latest.fetch({
        tab: sourceTab,
        force: true,
      });
      surveyUtils.survey.latest.setData({ tab: sourceTab }, fresh);
    } catch {
      await refetch();
    }
  };
  const callsQuery = trpc.calls.list.useQuery();
  const birthdayCampaignsQuery = trpc.birthdayCampaigns.list.useQuery(
    undefined,
    { enabled: Boolean(user), staleTime: 0, refetchOnMount: "always" }
  );
  const messageTemplatesQuery = trpc.messageTemplates.list.useQuery(undefined, {
    enabled: Boolean(user),
    staleTime: 0,
    refetchOnMount: "always",
  });
  const prioritiesQuery = trpc.priorities.list.useQuery(undefined, {
    refetchInterval: 300000,
    staleTime: 120000,
  });
  const usersQuery = trpc.systemUsers.list.useQuery();
  const promotionsQuery = trpc.promotions.list.useQuery();
  const promotionsAdminQuery = trpc.promotions.adminList.useQuery(undefined, {
    staleTime: 0,
    refetchOnMount: "always",
  });
  const responsibleUsersQuery = trpc.responsibleUsers.list.useQuery();
  const responsibleAdminQuery = trpc.responsibleUsers.adminList.useQuery(
    undefined,
    { staleTime: 0, refetchOnMount: "always" }
  );
  const targetHistoryQuery = trpc.targets.history.useQuery(undefined, {
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  const auditQuery = trpc.adminAudit.list.useQuery();
  const accessUsersQuery = trpc.accessUsers.list.useQuery(undefined, {
    enabled: user?.role === "admin",
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: 15_000,
  });
  const [page, setPage] = useState<Page>(() => {
    const queryPage = new URLSearchParams(window.location.search).get("page") as Page | null;
    if (queryPage && tabs.some(tab => tab.id === queryPage)) return queryPage;
    const saved = localStorage.getItem("coronel.lastPage") as Page | null;
    return saved && tabs.some(tab => tab.id === saved) ? saved : "overview";
  });
  const pageRef = useRef(page);
  const previousPageRef = useRef(page);
  const scrollByPageRef = useRef<Record<string, number>>(readScrollByPage());
  const restoringScrollRef = useRef(false);
  const [quickCallOpen, setQuickCallOpen] = useState(false);
  const [quickRedeemOpen, setQuickRedeemOpen] = useState(false);
  const [quickCallQuery, setQuickCallQuery] = useState("");
  const [quickCallProfile, setQuickCallProfile] = useState<ClientProfile | null>(
    null
  );
  const [callSavedNotice, setCallSavedNotice] = useState("");
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        document
          .querySelector<HTMLInputElement>(".search-box input")
          ?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const [qualityFilter, setQualityFilter] = useState("Todos");
  const [search, setSearch] = useState("");
  const [searchScope, setSearchScope] = useState<SearchScope>("all");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  // El modo compacto se recuerda por página: puedes tener Inicio resumido
  // y Cumpleaños completo al mismo tiempo.
  const COMPACT_BY_PAGE_KEY = "coronel.compactByPage.v1";
  const [compactByPage, setCompactByPage] = useState<Record<string, boolean>>(
    () => {
      try {
        const raw = localStorage.getItem(COMPACT_BY_PAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            return parsed as Record<string, boolean>;
          }
        }
        // Compatibilidad con la preferencia antigua (era global)
        if (localStorage.getItem("coronel.compact") === "1") {
          return { overview: true } as Record<string, boolean>;
        }
      } catch {
        // almacenamiento bloqueado
      }
      return {} as Record<string, boolean>;
    }
  );
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(
    {}
  );
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  // la vista compacta se retiró: nunca debe ocultar bloques como el calendario
  const compactMode = Boolean(compactByPage[page]) && false;
  const setCompactMode = (value: boolean) => {
    setCompactByPage(current => ({ ...current, [page]: value }));
  };
  useEffect(() => {
    try {
      localStorage.setItem(
        COMPACT_BY_PAGE_KEY,
        JSON.stringify(compactByPage)
      );
    } catch {
      // almacenamiento bloqueado
    }
  }, [compactByPage]);
  const [contactEditOpen, setContactEditOpen] = useState(false);
  const [contactPhone, setContactPhone] = useState("");
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!accountMenuOpen) return;
    const closeOnOutside = (event: MouseEvent) => {
      if (!accountMenuRef.current?.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", closeOnOutside);
    return () => document.removeEventListener("mousedown", closeOnOutside);
  }, [accountMenuOpen]);
  const [overviewFocus, setOverviewFocus] = useState<OverviewFocus>(null);
  const [priorityClientKey, setPriorityClientKey] = useState<string | null>(
    null
  );
  const [clientDetailKey, setClientDetailKey] = useState<string | null>(null);
  useEffect(() => {
    localStorage.setItem("coronel.lastPage", page);
    const url = new URL(window.location.href);
    if (page === "overview") url.searchParams.delete("page");
    else url.searchParams.set("page", page);
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    pageRef.current = page;
  }, [page]);

  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    let raf = 0;
    const saveScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        scrollByPageRef.current[pageRef.current] = getCurrentScrollTop();
        try {
          localStorage.setItem(
            SCROLL_BY_PAGE_KEY,
            JSON.stringify(scrollByPageRef.current)
          );
        } catch {
          // El almacenamiento local puede estar lleno o bloqueado.
        }
      });
    };
    window.addEventListener("scroll", saveScroll, { passive: true });
    // El área principal puede montarse después del primer render: capturamos
    // el scroll en fase de captura para escuchar también ese contenedor.
    document.addEventListener("scroll", saveScroll, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", saveScroll);
      document.removeEventListener("scroll", saveScroll, true);
    };
  }, []);

  useEffect(() => {
    const previous = previousPageRef.current;
    if (previous !== page) {
      scrollByPageRef.current[previous] = getCurrentScrollTop();
      previousPageRef.current = page;
      try {
        localStorage.setItem(
          SCROLL_BY_PAGE_KEY,
          JSON.stringify(scrollByPageRef.current)
        );
      } catch {
        // Ignorar almacenamiento no disponible.
      }
    }
    const target = scrollByPageRef.current[page] ?? 0;
    const timers: number[] = [];
    const restore = (attempt: number) => {
      const timer = window.setTimeout(() => {
        // Si la persona ya movió la página, no le devolvemos el scroll.
        if (attempt > 0 && getCurrentScrollTop() > 4) return;
        setCurrentScrollTop(target);
        const maxScroll = Math.max(
          0,
          document.documentElement.scrollHeight - window.innerHeight
        );
        if (attempt < 5 && target > 0 && maxScroll < target - 2) {
          restore(attempt + 1);
        }
      }, [0, 70, 180, 350, 700, 1200][attempt] ?? 0);
      timers.push(timer);
    };
    restore(0);
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [page]);
  const records = (data?.records ?? []) as RecordItem[];
  const serverCatalog = (data?.serverCatalog ?? []) as ServerCatalogItem[];
  const filtered = useMemo(() => {
    const query = normalizeText(search);
    const effectiveScope: SearchScope = page === "team" ? "servers" : searchScope;
    return records.filter(r => {
      const qualityMatch =
        qualityFilter === "Todos" || clean(r.quality) === clean(qualityFilter);
      if (!qualityMatch) return false;
      if (!query) return true;
      const clientText = normalizeText(`${r.clientName} ${r.phone}`);
      const commentText = normalizeText(`${r.comment} ${r.dish}`);
      const serverKey = normalizeText(r.registeredBy).replace(/[^a-z0-9]/g, "");
      const displayName = displayServer(r.registeredBy);
      const displayKey = normalizeText(displayName).replace(/[^a-z0-9]/g, "");
      const catalogMatch = serverCatalog.find(item => {
        const idKey = normalizeText(item.id).replace(/[^a-z0-9]/g, "");
        const nameKey = normalizeText(item.name).replace(/[^a-z0-9]/g, "");
        return (
          idKey === serverKey ||
          nameKey === serverKey ||
          idKey === displayKey ||
          nameKey === displayKey
        );
      });
      const serverText = normalizeText(
        `${r.registeredBy} ${displayName} ${catalogMatch?.id || ""} ${catalogMatch?.name || ""}`
      );
      return effectiveScope === "clients"
        ? clientText.includes(query)
        : effectiveScope === "comments"
          ? commentText.includes(query)
          : effectiveScope === "servers"
            ? serverText.includes(query)
            : `${clientText} ${commentText} ${serverText}`.includes(query);
    });
  }, [records, qualityFilter, search, searchScope, serverCatalog, page]);
  const answered = filtered.filter(r => hasScoredQuality(r.quality));
  const good = answered.filter(r => clean(r.quality) === "bueno").length;
  const regular = answered.filter(r => clean(r.quality) === "regular").length;
  const bad = answered.filter(r => clean(r.quality) === "malo").length;
  const positive = answered.length ? good / answered.length : 0;
  const comments = filtered.filter(r => r.comment.trim());
  const reviewRecords = useMemo(
    () =>
      filtered.filter(
        r => clean(r.quality) === "regular" || clean(r.quality) === "malo"
      ),
    [filtered]
  );
  const reviewCount = reviewRecords.length;
  const clientCount = new Set(filtered.map(clientKeyOf)).size;
  const birthdays = useMemo(
    () =>
      records
        .filter(r => isBirthdayInNextDays(r.birthday))
        .filter(
          (r, i, a) => a.findIndex(x => clientKeyOf(x) === clientKeyOf(r)) === i
        ),
    [records]
  );
  const servers = useMemo(
    () =>
      Object.entries(
        filtered.reduce<Record<string, number>>((acc, r) => {
          const name = displayServer(r.registeredBy);
          acc[name] = (acc[name] || 0) + 1;
          return acc;
        }, {})
      )
        .filter(([name]) => name !== "DELIVERY / WEB")
        .sort((a, b) => b[1] - a[1]),
    [filtered]
  );
  const profiles = useMemo(() => buildProfiles(filtered), [filtered]);
  const detailProfile = clientDetailKey
    ? profiles.find(profile => profile.key === clientDetailKey) ?? null
    : null;
  const detailRecords = clientDetailKey
    ? records
        .filter(record => clientKeyOf(record) === clientDetailKey)
        .sort(
          (a, b) =>
            (parseDate(b.timestamp)?.getTime() || 0) -
            (parseDate(a.timestamp)?.getTime() || 0)
        )
    : [];
  const detailLogs = clientDetailKey
    ? ((callsQuery.data ?? []) as CallLog[])
        .filter(
          log =>
            clientKeyOf({ phone: log.phone || "", clientName: log.clientName }) ===
            clientDetailKey
        )
        .sort(
          (a, b) =>
            new Date(b.callDate).getTime() - new Date(a.callDate).getTime()
        )
    : [];
  const detailCampaign = clientDetailKey
    ? birthdayCampaignsQuery.data?.find(
        (campaign: BirthdayCampaign) => campaign.clientKey === clientDetailKey
      )
    : undefined;
  const displayDetailPhone = detailCampaign?.phone || detailProfile?.phone || "";
  const saveContact = trpc.birthdayCampaigns.save.useMutation({
    onSuccess: async () => {
      await birthdayCampaignsQuery.refetch();
      setContactEditOpen(false);
    },
  });
  useEffect(() => {
    if (!detailProfile) return;
    setContactEditOpen(false);
    setContactPhone(
      (detailCampaign?.phone || detailProfile.phone || "").toString()
    );
  }, [clientDetailKey]);
  const detailDialogRef = useDialogFocus(Boolean(detailProfile), () =>
    setClientDetailKey(null)
  );
  useEffect(() => {
    if (!detailProfile) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [detailProfile]);
  const riskCount = profiles.filter(
    profile => profile.segment === "En riesgo"
  ).length;
  const topicPhrases = useMemo(() => buildTopicPhrases(comments), [comments]);
  const positiveHighlights = useMemo(
    () => buildPositiveHighlights(comments),
    [comments]
  );
  const negativeHighlights = useMemo(
    () => buildNegativeHighlights(comments),
    [comments]
  );
  const persistedPriorities = (prioritiesQuery.data ??
    []) as PriorityPersisted[];
  const rawOverdueCount = useMemo(
    () =>
      countOverduePriorities(records, birthdays, profiles, persistedPriorities),
    [birthdays, persistedPriorities, profiles, records]
  );
  const priorityCount = rawOverdueCount;
  const overdueCount = rawOverdueCount;
  const pendingTaskCount = persistedPriorities.filter(
    priority => priority.status !== "done"
  ).length;
  const isAdmin = user?.role === "admin";
  const canViewCustomers = isAdmin || Boolean(user?.canViewCustomers);
  const canManageCalls = isAdmin || Boolean(user?.canManageCalls);
  const pendingRedeemLogs = useMemo(
    () =>
      ((callsQuery.data ?? []) as CallLog[]).filter(
        log => hasOfferedPromotion(log.promotion) && !log.promotionRedeemed
      ),
    [callsQuery.data]
  );
  const canManageTargets = isAdmin || Boolean(user?.canManageTargets);
  const canManageUsers = isAdmin || Boolean(user?.canManageUsers);
  const canViewAudit = isAdmin || Boolean(user?.canViewAudit);
  const visibleTabs = tabs.filter(tab => {
    if (tab.id === "administracion") return isAdmin;
    if (tab.id === "clients") return canViewCustomers;
    if (tab.id === "calls") return canManageCalls;
    if (tab.id === "responsibles") return canManageUsers;
    if (tab.id === "targetHistory") return canViewAudit || canManageTargets;
    return true;
  });
  useEffect(() => {
    if (!user) return;
    if (!visibleTabs.some(tab => tab.id === page)) setPage("overview");
  }, [
    user,
    page,
    isAdmin,
    canViewCustomers,
    canManageCalls,
    canManageTargets,
    canManageUsers,
    canViewAudit,
  ]);
  const navGroups: {
    id: string;
    label: string;
    icon: typeof LayoutDashboard;
    ids: Page[];
  }[] = [
    {
      id: "seguimiento",
      label: "Seguimiento",
      icon: Flag,
      ids: ["priorities", "calls", "responsibles"],
    },
    {
      id: "clientes",
      label: "Clientes",
      icon: Users,
      ids: ["clients", "birthdays", "promotions", "quotes"],
    },
    {
      id: "analisis",
      label: "Análisis",
      icon: MessageSquareText,
      ids: ["voice", "team", "targetHistory"],
    },
    {
      id: "sistema",
      label: "Sistema",
      icon: Settings2,
      ids: ["profile", "administracion"],
    },
  ];
  const title = tabs.find(t => t.id === page)?.label;
  const navigate = (
    next: Page,
    filter?: string,
    focus: OverviewFocus = null
  ) => {
    setPage(next);
    setPriorityClientKey(null);
    setOverviewFocus(focus);
    const parentGroup = navGroups.find(group => group.ids.includes(next));
    if (parentGroup) {
      setCollapsedGroups(current =>
        current[parentGroup.label]
          ? { ...current, [parentGroup.label]: false }
          : current
      );
    }
    if (next === "overview" || focus === "birthdays" || focus === "recover") {
      setSearch("");
      setSearchScope("all");
      setQualityFilter("Todos");
    } else if (filter) setQualityFilter(filter);
    setMobileMenuOpen(false);
  };
  const openPriorityClient = (key: string) => {
    setPriorityClientKey(null);
    setClientDetailKey(key);
    setOverviewFocus(null);
    setMobileMenuOpen(false);
  };
  const exportPageCsv = () => {
    if (page === "clients") {
      downloadGenericCsv(
        `clientes-coronel-${new Date().toISOString().slice(0, 10)}.csv`,
        ["Cliente", "Teléfono", "Grupo", "Visitas", "Calidad", "Último comentario"],
        profiles.map(profile => [
          profile.name,
          profile.phone,
          segmentLabelFor(profile.segment),
          profile.count,
          profile.quality,
          profile.comment,
        ])
      );
      return;
    }
    if (page === "voice") {
      downloadGenericCsv(
        `voz-cliente-coronel-${new Date().toISOString().slice(0, 10)}.csv`,
        ["Fecha", "Cliente", "Producto", "Calidad", "Comentario"],
        comments.map(record => [
          formatDateTime(record.timestamp),
          record.clientName,
          record.dish,
          record.quality,
          record.comment,
        ])
      );
      return;
    }
    if (page === "priorities") {
      downloadGenericCsv(
        `prioridades-coronel-${new Date().toISOString().slice(0, 10)}.csv`,
        ["Prioridad", "Estado", "Responsable", "Vence", "Actualizado por"],
        persistedPriorities.map(priority => [
          priority.priorityKey,
          priority.status,
          priority.responsible,
          priority.dueDate,
          priority.updatedBy,
        ])
      );
      return;
    }
    if (page === "team") {
      const grouped = new Map<string, { count: number; good: number }>();
      filtered.forEach(record => {
        const server = displayServer(record.registeredBy);
        const item = grouped.get(server) ?? { count: 0, good: 0 };
        item.count += 1;
        if (clean(record.quality) === "bueno") item.good += 1;
        grouped.set(server, item);
      });
      downloadGenericCsv(
        `equipo-coronel-${new Date().toISOString().slice(0, 10)}.csv`,
        ["Equipo / mesero", "Encuestas", "Bueno", "Calidad positiva"],
        Array.from(grouped.entries()).map(([server, value]) => [
          server,
          value.count,
          value.good,
          value.count ? `${Math.round((value.good / value.count) * 100)}%` : "—",
        ])
      );
      return;
    }
    downloadCsv(filtered);
  };
  const exportPagePdf = () => {
    const dateLabel = new Date().toLocaleDateString("es-PE");
    if (page === "clients") {
      setExportPreview({
        title: "Clientes Coronel",
        subtitle: `${profiles.length} clientes · ${dateLabel}`,
        columns: ["Cliente", "Teléfono", "Grupo", "Visitas", "Calidad", "Último comentario"],
        rows: profiles.map(profile => [
          profile.name,
          profile.phone,
          segmentLabelFor(profile.segment),
          profile.count,
          profile.quality,
          profile.comment,
        ]),
      });
      return;
    }
    if (page === "voice") {
      setExportPreview({
        title: "Voz del cliente",
        subtitle: `${comments.length} comentarios · ${dateLabel}`,
        columns: ["Fecha", "Cliente", "Producto", "Calidad", "Comentario"],
        rows: comments.map(record => [
          formatDateTime(record.timestamp),
          record.clientName,
          record.dish,
          record.quality,
          record.comment,
        ]),
        dates: comments.map(record => parseDate(record.timestamp)),
      });
      return;
    }
    if (page === "priorities") {
      setExportPreview({
        title: "Prioridades",
        subtitle: `${persistedPriorities.length} registros · ${dateLabel}`,
        columns: ["Prioridad", "Estado", "Responsable", "Vence", "Actualizado por"],
        rows: persistedPriorities.map(priority => [
          priority.priorityKey,
          priority.status,
          priority.responsible,
          priority.dueDate,
          priority.updatedBy,
        ]),
        dates: persistedPriorities.map(priority =>
          priority.dueDate ? parseDate(String(priority.dueDate)) : null
        ),
      });
      return;
    }
    if (page === "team") {
      const grouped = new Map<string, { count: number; good: number }>();
      filtered.forEach(record => {
        const server = displayServer(record.registeredBy);
        const item = grouped.get(server) ?? { count: 0, good: 0 };
        item.count += 1;
        if (clean(record.quality) === "bueno") item.good += 1;
        grouped.set(server, item);
      });
      setExportPreview({
        title: "Equipo y operación",
        subtitle: `${filtered.length} encuestas · ${dateLabel}`,
        columns: ["Equipo / mesero", "Encuestas", "Bueno", "Calidad positiva"],
        rows: Array.from(grouped.entries()).map(([server, value]) => [
          server,
          value.count,
          value.good,
          value.count ? `${Math.round((value.good / value.count) * 100)}%` : "—",
        ]),
      });
      return;
    }
    downloadTablePdf(
      "Encuestas Coronel",
      `${filtered.length} registros · ${dateLabel}`,
      ["Fecha", "Cliente", "Teléfono", "Producto", "Calidad", "Comentario"],
      filtered.map(record => [
        formatDateTime(record.timestamp),
        record.clientName,
        record.phone,
        record.dish,
        record.quality,
        record.comment,
      ])
    );
  };
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [exportPreview, setExportPreview] = useState<ExportPreviewData | null>(null);
  const showGlobalFilters = [
    "clients",
    "team",
  ].includes(page);
  if (authLoading)
    return (
      <div className="loading-screen">
        <img
          className="loading-logo"
          src="/manus-storage/logo-coronel.png"
          alt="Coronel"
        />
        <span className="loading-kicker">Pollos y Parrillas</span>
        <h2>Un momento…</h2>
        <p>Estamos verificando tu acceso con cuidado.</p>
        <div className="loading-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </div>
    );
  if (!user)
    return (
      <div className="auth-wall">
        <div className="auth-wall-card">
          <img
            className="loading-logo"
            src="/manus-storage/logo-coronel.png"
            alt="Coronel"
          />
          <Pill tone="blue">ACCESO RESTRINGIDO</Pill>
          <h1>Inicia sesión para continuar</h1>
          <p>
            El reporte contiene información de clientes, llamadas y desempeño
            interno. Necesitas una cuenta autorizada para consultar el
            dashboard.
          </p>
          <button
            className="login-button auth-wall-button"
            onClick={() => startLogin()}
          >
            Iniciar sesión seguro
          </button>
        </div>
      </div>
    );
  if (isLoading)
    return (
      <div className="loading-screen">
        <img
          className="loading-logo"
          src="/manus-storage/logo-coronel.png"
          alt="Coronel"
        />
        <span className="loading-kicker">Pollos y Parrillas</span>
        <h2>Tu día empieza aquí</h2>
        <p>Cada cliente cuenta. En un momento tendrás todo listo.</p>
        <div className="loading-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </div>
    );
  if (error)
    return (
      <div className="loading-screen">
        <div className="brand-mark">!</div>
        <h2>No se pudo leer la hoja</h2>
        <p>{error.message}</p>
        <Button onClick={() => refetch()}>Reintentar</Button>
      </div>
    );
  return (
    <AdminPinProvider>
    <div
      className={`app-shell ${compactMode ? "is-compact" : ""} ${sidebarCollapsed ? "is-sidebar-hidden" : ""}`}
    >
      <aside className={`sidebar ${sidebarCollapsed ? "is-collapsed" : ""}`}>
        <div className="sidebar-head">
          <div className="sidebar-logo-box">
            <img
              className="sidebar-logo"
              src="/manus-storage/logo-coronel.png"
              alt="Coronel · Pollos y Parrillas"
            />
            <span className="sidebar-monogram" aria-hidden="true">C</span>
          </div>
          <button
            type="button"
            className="sidebar-collapse"
            onClick={() => setSidebarCollapsed(true)}
            aria-label="Ocultar menú"
            title="Ocultar menú"
          >
            <ChevronLeft size={16} strokeWidth={2.3} />
          </button>
        </div>
        <span className="brand-tagline">Experiencia y Clientes</span>
        <nav className="grouped-sidebar-nav" aria-label="Menú principal">
          <button
            type="button"
            className={`nav-item nav-item-home ${page === "overview" ? "active" : ""}`}
            onClick={() => navigate("overview")}
          >
            <LayoutDashboard size={17} />
            <span>Centro de acción</span>
            {priorityCount > 0 && (
              <span
                className="nav-badge alert-badge"
                title={`${priorityCount} acciones vencidas`}
                aria-label={`${priorityCount} acciones vencidas`}
              >
                {priorityCount > 99 ? "99+" : priorityCount}
              </span>
            )}
          </button>

          {sidebarCollapsed ? (
            visibleTabs
              .filter(tab => tab.id !== "overview")
              .map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={`nav-item ${page === id ? "active" : ""}`}
                  onClick={() => navigate(id)}
                  title={label}
                >
                  <Icon size={17} />
                  <span>{label}</span>
                </button>
              ))
          ) : (
            navGroups.map(group => {
              const groupTabs = group.ids
                .map(id => visibleTabs.find(tab => tab.id === id))
                .filter(Boolean) as typeof visibleTabs;
              if (!groupTabs.length) return null;
              const GroupIcon = group.icon;
              const hasActiveChild = groupTabs.some(tab => tab.id === page);
              const isCollapsed = Boolean(collapsedGroups[group.label]);
              const groupBadgeCount =
                group.id === "seguimiento"
                  ? pendingTaskCount
                  : group.id === "clientes"
                    ? birthdays.length
                    : 0;
              return (
                <div
                  className={`nav-section ${isCollapsed ? "is-collapsed" : ""} ${hasActiveChild ? "has-active" : ""}`}
                  key={group.id}
                >
                  <button
                    type="button"
                    className={`nav-parent-btn ${hasActiveChild ? "has-active" : ""}`}
                    onClick={() =>
                      setCollapsedGroups(current => ({
                        ...current,
                        [group.label]: !current[group.label],
                      }))
                    }
                    aria-expanded={!isCollapsed}
                  >
                    <GroupIcon size={16} />
                    <span>{group.label}</span>
                    {isCollapsed && groupBadgeCount > 0 && (
                      <span className="nav-badge task-badge">
                        {groupBadgeCount > 99 ? "99+" : groupBadgeCount}
                      </span>
                    )}
                    <ChevronDown
                      size={14}
                      className={
                        isCollapsed ? "group-chevron collapsed" : "group-chevron"
                      }
                    />
                  </button>
                  {!isCollapsed && (
                    <div className="nav-sublist">
                      {groupTabs.map(({ id, label, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          className={`nav-item nav-subitem ${page === id ? "active" : ""}`}
                          onClick={() => navigate(id)}
                        >
                          <Icon size={15} />
                          <span>
                            {id === "clients" ? "Directorio" : label}
                          </span>
                          {id === "birthdays" && birthdays.length > 0 && (
                            <span
                              className="nav-badge birthday-badge"
                              title={`${birthdays.length} cumpleaños en los próximos 7 días`}
                              aria-label={`${birthdays.length} cumpleaños en los próximos 7 días`}
                            >
                              {birthdays.length > 99 ? "99+" : birthdays.length}
                            </span>
                          )}
                          {id === "priorities" && pendingTaskCount > 0 && (
                            <span
                              className="nav-badge task-badge"
                              title={`${pendingTaskCount} prioridades abiertas`}
                              aria-label={`${pendingTaskCount} prioridades abiertas`}
                            >
                              {pendingTaskCount > 99
                                ? "99+"
                                : pendingTaskCount}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </nav>
        <button
          type="button"
          className="sidebar-bottom sidebar-bottom-btn"
          onClick={() => navigate("profile")}
          title={user ? "Abrir Mi cuenta" : "Estado de conexión"}
        >
          <div className="live-dot" />
          <div>
            <b>{user?.name?.split(" ")[0] || "Conectado"}</b>
            <span>{user ? "Mi cuenta · Datos al día" : "Datos al día"}</span>
          </div>
        </button>
      </aside>
      <main className="main-area">
        {sidebarCollapsed && (
          <button
            type="button"
            className="sidebar-reopen-fab"
            onClick={() => setSidebarCollapsed(false)}
            aria-label="Mostrar menú"
            title="Mostrar menú"
          >
            <ChevronRight size={18} strokeWidth={2.4} />
          </button>
        )}
        <header className="topbar">
          <div className="topbar-copy">
            <img
              className="mobile-topbar-logo"
              src="/manus-storage/logo-coronel.png"
              alt="Coronel · Pollos y Parrillas"
            />
            <p className="breadcrumb">
              RESTAURANTE CORONEL
            </p>
            <h1>{title}</h1>
            <p className="muted topbar-data-line">
              {sourceTab === "limpia" ? "Datos reales" : "Datos de prueba"} ·{" "}
              <b>{records.length} encuestas</b> ·{" "}
              <b>{sourceTab === "limpia" ? "Encuestas_Limpias" : "Encuestas"}</b>
            </p>
          </div>
          <div className="top-actions">
            <button
              className="quick-call-button"
              onClick={() => {
                setQuickCallQuery("");
                setQuickCallOpen(true);
              }}
            >
              <Phone size={15} />
              <span>Registrar llamada</span>
            </button>
            {canManageCalls && (
              <button
                type="button"
                className="quick-redeem-button"
                onClick={() => setQuickRedeemOpen(true)}
              >
                <Sparkles size={15} />
                <span>Canjear promo</span>
                {pendingRedeemLogs.length > 0 && (
                  <b className="quick-redeem-badge">
                    {pendingRedeemLogs.length}
                  </b>
                )}
              </button>
            )}
            <label className="source-selector">
              <span>Datos</span>
              <select
                value={sourceTab}
                onChange={e =>
                  setSourceTab(e.target.value as "original" | "limpia")
                }
              >
                <option value="original">Datos de prueba</option>
                <option value="limpia">Datos reales</option>
              </select>
            </label>
            <span className="sync-status">
              <span className="live-dot" />
              {isFetching
                ? "Actualizando…"
                : `Actualizado ${new Date(data?.fetchedAt ?? Date.now()).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })}`}
            </span>
            <Button
              variant="outline"
              className="refresh-button"
              onClick={() => void refreshNow()}
            >
              <RefreshCw size={16} className={isFetching ? "spin" : ""} />{" "}
              Actualizar
            </Button>
            <div
              ref={accountMenuRef}
              className={`account-menu ${user ? "account-signed-in" : "account-signed-out"}`}
            >
              {user ? (
                <>
                  <button
                    className="account-trigger"
                    onClick={() => setAccountMenuOpen(value => !value)}
                    aria-expanded={accountMenuOpen}
                    aria-haspopup="menu"
                  >
                    <span className="account-avatar" aria-hidden="true">
                      {avatarSymbol(user.avatarPreset)}
                    </span>
                    <span className="account-name">
                      <b>{user.name || "Usuario"}</b>
                      <small>Mi cuenta</small>
                    </span>
                    <ChevronDown
                      size={14}
                      className={accountMenuOpen ? "rotate" : ""}
                    />
                  </button>
                  {accountMenuOpen && (
                    <div className="account-dropdown" role="menu">
                      <button
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          navigate("profile");
                        }}
                      >
                        <Users size={15} /> Mi perfil
                      </button>
                      <button
                        role="menuitem"
                        className="account-logout"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          logout();
                        }}
                      >
                        <LogOut size={15} /> Cerrar sesión
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <button className="login-button" onClick={() => startLogin()}>
                  Iniciar sesión
                </button>
              )}
            </div>
          </div>
        </header>
        {sourceTab === "original" && (
          <div className="test-data-warning" role="status" aria-live="polite">
            <div className="test-data-warning-icon">
              <AlertTriangle size={22} />
            </div>
            <div>
              <strong>ESTÁS VIENDO DATOS DE PRUEBA</strong>
              <p>
                La pestaña <b>Encuestas</b> contiene los registros originales de
                prueba. Para usar datos reales, cambia los datos a{" "}
                <b>Datos reales</b>.
              </p>
            </div>
            <button
              className="test-data-warning-action"
              onClick={() => setSourceTab("limpia")}
            >
              Cambiar a datos reales
            </button>
          </div>
        )}
        <div className="mobile-nav-wrap">
          <div className="mobile-nav-label">
            <LayoutDashboard size={14} /> NAVEGACIÓN DEL REPORTE
          </div>
          <button
            className="mobile-nav-toggle"
            onClick={() => setMobileMenuOpen(v => !v)}
            aria-expanded={mobileMenuOpen}
          >
            <span>{tabs.find(t => t.id === page)?.label}</span>
            <ChevronDown size={16} className={mobileMenuOpen ? "rotate" : ""} />
          </button>
          {mobileMenuOpen && (
            <div className="mobile-nav-menu">
              {navGroups.flatMap(group => {
                const groupTabs = group.ids
                  .map(id => visibleTabs.find(tab => tab.id === id))
                  .filter(Boolean) as typeof visibleTabs;
                return groupTabs.length
                  ? [
                      <div
                        className="mobile-nav-section-label"
                        key={`${group.label}-label`}
                      >
                        {group.label}
                      </div>,
                      ...groupTabs.map(({ id, label, icon: Icon }) => (
                        <button
                          key={id}
                          onClick={() => navigate(id)}
                          className={page === id ? "selected" : ""}
                        >
                          <Icon size={16} />
                          {label}
                          {id === "overview" && priorityCount > 0 && (
                            <span className="nav-badge alert-badge">
                              {priorityCount > 99 ? "99+" : priorityCount}
                            </span>
                          )}
                          {id === "birthdays" && birthdays.length > 0 && (
                            <span className="nav-badge birthday-badge">
                              {birthdays.length > 99 ? "99+" : birthdays.length}
                            </span>
                          )}
                          {id === "priorities" && pendingTaskCount > 0 && (
                            <span className="nav-badge task-badge">
                              {pendingTaskCount > 99 ? "99+" : pendingTaskCount}
                            </span>
                          )}
                        </button>
                      )),
                    ]
                  : [];
              })}
            </div>
          )}
        </div>
        <div className="print-report-header">
          <img src="/manus-storage/logo-coronel.png" alt="Coronel" />
          <div>
            <strong>CORONEL · REPORTE ANALÍTICO</strong>
            <span id="print-report-filters">
              Sin filtros de fecha adicionales
            </span>
          </div>
        </div>
        <div className="content" data-page={page}>
          {compactMode && (
            <div className="compact-mode-notice">
              <Rows3 size={16} />
              <span>
                <b>Vista compacta</b>
                <small>Ocultamos las secciones de detalle para acortar la página.</small>
              </span>
              <button
                onClick={() => {
                  setCompactMode(false);
                  scrollAppToTop("smooth");
                }}
              >
                Mostrar todo
              </button>
            </div>
          )}
          {showGlobalFilters && (
            <FilterBar
              search={search}
              setSearch={setSearch}
              searchScope={searchScope}
              setSearchScope={setSearchScope}
              qualityFilter={qualityFilter}
              setQualityFilter={setQualityFilter}
              resultCount={filtered.length}
              teamOnly={page === "team"}
              onReset={() => {
                setSearch("");
                setSearchScope("all");
                setQualityFilter("Todos");
              }}
              onCsv={exportPageCsv}
              onPdf={() => {
                if (page === "overview") setPdfPreviewOpen(true);
                else exportPagePdf();
              }}
            />
          )}
          <>
              {page === "overview" && (
                <Overview
                  records={filtered}
                  positive={positive}
                  good={good}
                  regular={regular}
                  bad={bad}
                  comments={comments.length}
                  clients={clientCount}
                  birthdays={birthdays}
                  profiles={profiles}
                  logs={(callsQuery.data ?? []) as CallLog[]}
                  promotions={(promotionsQuery.data ?? []) as PromotionItem[]}
                  campaigns={
                    (birthdayCampaignsQuery.data ?? []) as BirthdayCampaign[]
                  }
                  riskCount={riskCount}
                  priorityCount={priorityCount}
                  overdueCount={overdueCount}
                  onNavigate={navigate}
                  onOpenClient={openPriorityClient}
                  userName={user?.name || user?.email || ""}
                />
              )}
              {page === "birthdays" && (
                <BirthdayPage
                  records={records}
                  profiles={profiles}
                  logs={(callsQuery.data ?? []) as CallLog[]}
                  promotions={(promotionsQuery.data ?? []) as PromotionItem[]}
                  campaigns={
                    (birthdayCampaignsQuery.data ?? []) as BirthdayCampaign[]
                  }
                  templates={
                    (messageTemplatesQuery.data ?? []) as MessageTemplateItem[]
                  }
                  responsibleUsers={
                    (responsibleUsersQuery.data ?? []) as ResponsibleUser[]
                  }
                  onNavigate={navigate}
                />
              )}
              {page === "priorities" && (
                <Priorities
                  logs={(callsQuery.data ?? []) as CallLog[]}
                  records={filtered}
                  birthdays={birthdays.filter(
                    r =>
                      !search ||
                      normalizeText(
                        `${r.clientName} ${r.phone} ${r.birthday}`
                      ).includes(normalizeText(search))
                  )}
                  profiles={profiles}
                  persisted={persistedPriorities}
                  systemUsers={
                    (responsibleUsersQuery.data ?? []) as ResponsibleUser[]
                  }
                  audit={(auditQuery.data ?? []) as AuditItem[]}
                  onNavigate={navigate}
                  onOpenClient={openPriorityClient}
                  onRegisterCall={(query?: string) => {
                    setQuickCallQuery(query || "");
                    setQuickCallOpen(true);
                  }}
                />
              )}
              {page === "clients" && (
                <Clients
                  onNavigate={navigate}
                  records={filtered}
                  allRecords={records}
                  birthdays={birthdays}
                  profiles={profiles}
                  logs={(callsQuery.data ?? []) as CallLog[]}
                  promotions={(promotionsQuery.data ?? []) as PromotionItem[]}
                  focus={overviewFocus}
                  focusClientKey={priorityClientKey}
                  search={search}
                  setSearch={setSearch}
                  qualityFilter={qualityFilter}
                  setQualityFilter={setQualityFilter}
                  onReset={() => {
                    setSearch("");
                    setSearchScope("all");
                    setQualityFilter("Todos");
                  }}
                  onBackToPriorities={() => {
                    setPriorityClientKey(null);
                    setPage("priorities");
                    scrollAppToTop("smooth");
                  }}
                />
              )}
              {page === "voice" && (
                <Voice
                  comments={comments}
                  records={filtered}
                  positiveHighlights={positiveHighlights}
                  negativeHighlights={negativeHighlights}
                  positive={positive}
                  positiveCount={answered.length}
                  good={good}
                  regular={regular}
                  bad={bad}
                  profiles={profiles}
                  serverCatalog={serverCatalog}
                  onNavigate={navigate}
                  onOpenClient={openPriorityClient}
                />
              )}
              {page === "team" && (
                <Team
                  onNavigate={navigate}
                  records={filtered}
                  catalog={serverCatalog}
                />
              )}
              {page === "promotions" && (
                <PromotionsAdmin
                  promotions={
                    (promotionsAdminQuery.data ?? []) as PromotionItem[]
                  }
                  audit={(auditQuery.data ?? []) as AuditItem[]}
                />
              )}
              {page === "quotes" && <QuotesPage profiles={profiles} />}
              {page === "calls" && (
                <CallsHistory
                  logs={(callsQuery.data ?? []) as CallLog[]}
                  search={search}
                  isAdmin={isAdmin}
                  onNavigate={navigate}
                  onRegisterCall={(query?: string) => {
                    setQuickCallQuery(query || "");
                    setQuickCallOpen(true);
                  }}
                  promotions={
                    (promotionsAdminQuery.data ?? []) as PromotionItem[]
                  }
                />
              )}
              {page === "responsibles" && (
                <ResponsibleAdmin
                  users={
                    (responsibleAdminQuery.data ?? []) as ResponsibleUser[]
                  }
                  audit={(auditQuery.data ?? []) as AuditItem[]}
                />
              )}
              {page === "targetHistory" &&
                (canViewAudit || canManageTargets) && (
                  <TargetHistory
                    history={
                      (targetHistoryQuery.data ?? []) as TargetHistoryItem[]
                    }
                    records={records}
                    catalog={serverCatalog}
                    audit={(auditQuery.data ?? []) as AuditItem[]}
                  />
                )}
              {page === "profile" && <Profile user={user} onLogout={logout} />}
              {page === "administracion" && isAdmin && (
                <AccessAdmin
                  users={(accessUsersQuery.data ?? []) as AccessUser[]}
                  audit={(auditQuery.data ?? []) as AuditItem[]}
                />
              )}
          </>
        </div>
        <footer className="footer">
          <span>
            {records.length} encuestas cargadas desde{" "}
            {sourceTab === "limpia" ? "Encuestas_Limpias" : "Encuestas"}
            {search || qualityFilter !== "Todos"
              ? ` · ${filtered.length} visibles con el filtro`
              : ""}
          </span>
          <span>Datos personales: acceso restringido al equipo autorizado</span>
          <span className="footer-signature">
            <span className="signature-credit">Hecho con amor por Yennifer Abreu <span aria-hidden="true">❤️</span></span>
            <a className="signature-mail" href="mailto:yenniferabreu11@gmail.com">
              yenniferabreu11@gmail.com
            </a>
          </span>
        </footer>
      </main>
      <div className="floating-tools" aria-label="Controles de vista">
        <button
          className={compactMode ? "active" : ""}
          onClick={() => {
            const next = !compactMode;
            setCompactMode(next);
            scrollAppToTop("smooth");
          }}
          title={compactMode ? "Mostrar todas las secciones" : "Ocultar secciones de detalle"}
          aria-label={compactMode ? "Mostrar todas las secciones" : "Ocultar secciones de detalle"}
        >
          <Rows3 size={17} />
          <span>{compactMode ? "Ver todo" : "Compacto"}</span>
        </button>
        <button
          onClick={() => scrollAppToTop("smooth")}
          title="Volver arriba"
          aria-label="Volver arriba"
        >
          <ArrowUp size={18} />
          <span>Arriba</span>
        </button>
      </div>
      <nav className="mobile-bottom-nav" aria-label="Navegación principal">
        {[
          { id: "overview" as Page, label: "Inicio", icon: LayoutDashboard },
          { id: "birthdays" as Page, label: "Cumpleaños", icon: Cake },
          { id: "clients" as Page, label: "Clientes", icon: Users },
          { id: "calls" as Page, label: "Llamadas", icon: Phone },
        ].map(item => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              className={page === item.id ? "active" : ""}
              onClick={() => navigate(item.id)}
              aria-current={page === item.id ? "page" : undefined}
            >
              <Icon size={19} strokeWidth={1.6} />
              <span>{item.label}</span>
              {item.id === "overview" && priorityCount > 0 && (
                <span className="mobile-nav-badge" aria-label={`${priorityCount} acciones vencidas`}>
                  {priorityCount > 99 ? "99+" : priorityCount}
                </span>
              )}
              {item.id === "birthdays" && birthdays.length > 0 && (
                <span className="mobile-nav-badge" aria-label={`${birthdays.length} cumpleaños próximos`}>
                  {birthdays.length > 99 ? "99+" : birthdays.length}
                </span>
              )}
            </button>
          );
        })}
        <button
          className={
            !["overview", "birthdays", "clients", "calls"].includes(page) ||
            mobileMenuOpen
              ? "active"
              : ""
          }
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Más opciones"
        >
          <Menu size={19} strokeWidth={1.6} />
          <span>Más</span>
        </button>
      </nav>
      {mobileMenuOpen && (
        <div
          className="mobile-more-backdrop"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="mobile-more-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Más opciones"
            onClick={event => event.stopPropagation()}
          >
            <div className="mobile-more-head">
              <b>Más opciones</b>
              <button
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>
            <div className="mobile-more-groups">
              <button
                type="button"
                className={`mobile-more-home ${page === "overview" ? "selected" : ""}`}
                onClick={() => navigate("overview")}
              >
                <LayoutDashboard size={17} />
                <span>Centro de acción</span>
              </button>
              {navGroups.map(group => {
                const groupTabs = group.ids
                  .map(id => visibleTabs.find(tab => tab.id === id))
                  .filter(Boolean) as typeof visibleTabs;
                if (!groupTabs.length) return null;
                return (
                  <div className="mobile-more-section" key={group.id}>
                    <small>{group.label}</small>
                    <div className="mobile-more-grid">
                      {groupTabs.map(({ id, label, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          className={page === id ? "selected" : ""}
                          onClick={() => navigate(id)}
                        >
                          <Icon size={16} />
                          <span>{id === "clients" ? "Directorio" : label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {exportPreview && (
        <ExportPreviewModal
          data={exportPreview}
          onClose={() => setExportPreview(null)}
        />
      )}
      <PdfPreviewModal
        open={pdfPreviewOpen}
        onClose={() => setPdfPreviewOpen(false)}
        records={filtered}
        positive={positive}
        good={good}
        regular={regular}
        bad={bad}
        profiles={profiles}
        areaLabel={title || "Centro de acción"}
        filterLabel={`Calidad: ${qualityFilter} · Búsqueda: ${search || "sin búsqueda"}`}
      />
      {quickCallOpen && (
        <QuickCallPicker
          profiles={profiles}
          initialQuery={quickCallQuery}
          onClose={() => setQuickCallOpen(false)}
          onSelect={profile => {
            setQuickCallOpen(false);
            setQuickCallProfile(profile);
          }}
        />
      )}
      {quickRedeemOpen && (
        <QuickRedeemModal
          logs={pendingRedeemLogs}
          onClose={() => setQuickRedeemOpen(false)}
        />
      )}
      {quickCallProfile && (
        <CallLogForm
          profile={quickCallProfile}
          logs={(callsQuery.data ?? []) as CallLog[]}
          onClose={() => setQuickCallProfile(null)}
          onSaved={(profile, meta) => {
            setCallSavedNotice(
              meta?.priorityResolved
                ? `Llamada de ${profile.name} guardada. La prioridad del cliente quedó resuelta.`
                : `Llamada de ${profile.name} guardada. Si programaste una próxima llamada, ya aparece en Prioridades.`
            );
            window.setTimeout(() => setCallSavedNotice(""), 5000);
          }}
        />
      )}
      {callSavedNotice && (
        <div className="app-toast" role="status">
          <CheckCircle2 size={17} /> {callSavedNotice}
        </div>
      )}
      {detailProfile && (
        <div
          className="client-sheet-backdrop"
          onClick={() => setClientDetailKey(null)}
        >
          <aside
            className="client-sheet"
            ref={detailDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`Ficha de ${detailProfile.name}`}
            onClick={event => event.stopPropagation()}
          >
            <div className="client-sheet-head">
              <div>
                <p className="eyebrow">FICHA DEL CLIENTE</p>
                <h3>{detailProfile.name}</h3>
              </div>
              <button
                className="icon-button"
                onClick={() => setClientDetailKey(null)}
                aria-label="Cerrar ficha"
              >
                <X size={17} />
              </button>
            </div>
            <div className="client-sheet-info">
              <div>
                <small>TELÉFONO</small>
                <b>
                  {displayDetailPhone ? (
                    <a
                      className="client-contact-link"
                      href={`tel:${displayDetailPhone.replace(/[^\d+]/g, "")}`}
                    >
                      {displayDetailPhone}
                    </a>
                  ) : (
                    "Sin teléfono"
                  )}
                </b>
              </div>
              <div>
                <small>GRUPO</small>
                <b
                  className={
                    detailProfile.segment === "En riesgo"
                      ? "segment-risk"
                      : ""
                  }
                >
                  {segmentLabelFor(detailProfile.segment)}
                </b>
              </div>
              <div>
                <small>VISITAS</small>
                <b>{detailProfile.count}</b>
              </div>
              <div>
                <small>CUMPLEAÑOS</small>
                <b>{detailProfile.birthday || "Sin fecha"}</b>
              </div>
              <div>
                <small>PROMOCIÓN</small>
                <b>{detailLogs[0]?.promotion || detailCampaign?.promotion || "Sin promoción"}</b>
              </div>
              <div>
                <small>ÚLTIMA LLAMADA</small>
                <b>{detailLogs[0] ? formatDate(detailLogs[0].callDate) : "Sin llamadas"}</b>
              </div>
              <div>
                <small>ÚLTIMA ACTUALIZACIÓN</small>
                <b>
                  {detailCampaign?.updatedAt
                    ? formatDateTime(detailCampaign.updatedAt)
                    : detailRecords[0]
                      ? formatDateTime(detailRecords[0].timestamp)
                      : "Sin actualizar"}
                </b>
              </div>
            </div>
            <div className="client-sheet-head-actions">
              <button
                className="btn-borde client-edit-trigger"
                onClick={() => setContactEditOpen(value => !value)}
              >
                <Settings2 size={14} /> Editar datos
              </button>
            </div>
            {contactEditOpen && (
              <form
                className="client-edit-form"
                onSubmit={event => {
                  event.preventDefault();
                  if (!detailProfile) return;
                  saveContact.mutate({
                    clientKey: detailProfile.key,
                    clientName: detailProfile.name,
                    phone: contactPhone,
                    stage: detailCampaign?.stage ?? "week",
                    channel: detailCampaign?.channel ?? "whatsapp",
                    progressStatus:
                      detailCampaign?.progressStatus ?? "pending",
                    promotion: detailCampaign?.promotion ?? undefined,
                    responsible: detailCampaign?.responsible ?? undefined,
                    nextActionAt: detailCampaign?.nextActionAt
                      ? new Date(detailCampaign.nextActionAt).toISOString()
                      : null,
                    nextActionLabel:
                      detailCampaign?.nextActionLabel ?? undefined,
                    familyName: detailCampaign?.familyName ?? undefined,
                    familyBirthday:
                      detailCampaign?.familyBirthday ?? undefined,
                    noRedeemReason:
                      detailCampaign?.noRedeemReason ?? undefined,
                    notes: detailCampaign?.notes ?? undefined,
                  });
                }}
              >
                <label>
                  Teléfono
                  <input
                    type="tel"
                    value={contactPhone}
                    onChange={event => setContactPhone(event.target.value)}
                    placeholder="Número de contacto"
                  />
                </label>
                <div className="client-edit-form-actions">
                  <button className="btn-rojo" type="submit" disabled={saveContact.isPending}>
                    {saveContact.isPending ? "Guardando…" : "Guardar cambios"}
                  </button>
                  <button
                    type="button"
                    className="btn-borde"
                    onClick={() => setContactEditOpen(false)}
                  >
                    Cancelar
                  </button>
                </div>
                {saveContact.isError && (
                  <p className="form-error">
                    No se pudo guardar: {saveContact.error.message}
                  </p>
                )}
              </form>
            )}
            <div className="client-sheet-actions">
              {displayDetailPhone && (
                <a
                  className="btn-borde"
                  href={`tel:${displayDetailPhone.replace(/[^\d+]/g, "")}`}
                  aria-label={`Llamar a ${detailProfile.name}`}
                >
                  <Phone size={14} /> Llamar
                </a>
              )}
              {displayDetailPhone && (
                <a
                  className="btn-borde whatsapp-action"
                  href={`https://wa.me/${
                    displayDetailPhone.replace(/\D/g, "").length === 9 &&
                    displayDetailPhone.replace(/\D/g, "").startsWith("9")
                      ? `51${displayDetailPhone.replace(/\D/g, "")}`
                      : displayDetailPhone.replace(/\D/g, "")
                  }`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageSquareText size={14} /> WhatsApp
                </a>
              )}
              <button
                className="btn-rojo"
                onClick={() => {
                  setClientDetailKey(null);
                  setQuickCallProfile(detailProfile);
                }}
              >
                <Phone size={14} /> Registrar llamada
              </button>
            </div>
            <div className="client-sheet-signal">
              <span className="eyebrow">CÓMO LLEGÓ</span>
              <p>
                {clientSignal(detailProfile)}
              </p>
              {detailLogs[0] && (
                <small>
                  Último contacto: {formatDateTime(detailLogs[0].callDate)} ·{" "}
                  {detailLogs[0].outcome}
                </small>
              )}
            </div>
            <div className="client-sheet-history">
              <div className="client-sheet-section-head">
                <span className="eyebrow">ÚLTIMAS VISITAS</span>
                <Pill tone="neutral">{detailRecords.length}</Pill>
              </div>
              {detailRecords.length ? (
                detailRecords.slice(0, 6).map(record => (
                  <div
                    className="client-sheet-visit"
                    key={`${record.id}-${record.timestamp}`}
                  >
                    <span className={`visit-quality ${clean(record.quality)}`}>
                      {record.quality || "Sin calificar"}
                    </span>
                    <span>
                      <b>{record.dish || "Sin plato registrado"}</b>
                      <small>
                        {formatDate(record.timestamp)} ·{" "}
                        {record.registeredBy || "Sin mesero"}
                      </small>
                      {record.comment && <em>{record.comment}</em>}
                    </span>
                  </div>
                ))
              ) : (
                <Empty text="Todavía no hay visitas registradas para este cliente." />
              )}
            </div>
            {detailLogs.length > 0 && (
              <div className="client-sheet-history">
                <div className="client-sheet-section-head">
                  <span className="eyebrow">LLAMADAS Y PROMOCIONES</span>
                  <Pill tone="neutral">{detailLogs.length}</Pill>
                </div>
                {detailLogs.slice(0, 5).map(log => (
                  <div className="client-sheet-visit" key={log.id}>
                    <span className="visit-quality">
                      {formatDate(log.callDate)}
                    </span>
                    <span>
                      <b>{log.outcome}</b>
                      <small>
                        {log.promotion || "Sin promoción"} ·{" "}
                        {log.recoveryResult || log.notes || "Sin detalle"}
                      </small>
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="client-sheet-footer">
              <small>La ficha se cierra sin salir de esta pantalla.</small>
              <button
                className="btn-borde"
                onClick={() => setClientDetailKey(null)}
              >
                Cerrar
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
    </AdminPinProvider>
  );
}

function formatFriendlyDevice(ua?: string | null) {
  if (!ua) return "Dispositivo no informado";
  const browser = /Edg/i.test(ua)
    ? "Edge"
    : /Chrome|CriOS/i.test(ua)
      ? "Chrome"
      : /Firefox|FxiOS/i.test(ua)
        ? "Firefox"
        : /Safari/i.test(ua)
          ? "Safari"
          : "Navegador";
  const os = /iPhone|iPad|iOS/i.test(ua)
    ? "iPhone / iPad"
    : /Android/i.test(ua)
      ? "Android"
      : /Windows/i.test(ua)
        ? "Windows"
        : /Mac OS|Macintosh/i.test(ua)
          ? "Mac"
          : "Web";
  return `${browser} · ${os}`;
}

function avatarPresetLabel(choice?: string | null) {
  return choice === "chef"
    ? "Chef"
    : choice === "flame"
      ? "Energía"
      : choice === "leaf"
        ? "Calidad"
        : choice === "star"
          ? "Estrella"
          : choice === "shield"
            ? "Protección"
            : "Coronel";
}

function Profile({
  user,
  onLogout,
}: {
  user: SystemUser | null;
  onLogout: () => Promise<void>;
}) {
  const [tab, setTab] = useState<"account" | "sessions">(() => {
    const saved = localStorage.getItem("coronel.profileTab");
    return saved === "sessions" ? "sessions" : "account";
  });
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(user?.name ?? "");
  const utils = trpc.useUtils();
  const sessionsQuery = trpc.auth.sessions.useQuery(undefined, {
    enabled: Boolean(user),
    staleTime: 0,
    refetchOnMount: "always",
  });
  const updateName = trpc.profile.updateName.useMutation({
    onSuccess: async () => {
      await utils.auth.me.invalidate();
      setEditingName(false);
    },
  });
  const updateAvatar = trpc.profile.updateAvatar.useMutation({
    onSuccess: async () => {
      await utils.auth.me.invalidate();
    },
  });
  const [passwordForm, setPasswordForm] = useState({
    current: "",
    next: "",
    confirm: "",
  });
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const changeOwnPassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);
    if (!user?.email) {
      setPasswordError(
        "Esta cuenta no tiene un correo visible; pide al administrador cambiar la contraseña."
      );
      return;
    }
    if (passwordForm.next.length < 8) {
      setPasswordError("La nueva contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (passwordForm.next !== passwordForm.confirm) {
      setPasswordError("La confirmación no coincide con la nueva contraseña.");
      return;
    }
    if (passwordForm.current === passwordForm.next) {
      setPasswordError("La nueva contraseña debe ser distinta a la actual.");
      return;
    }
    setPasswordSubmitting(true);
    try {
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: passwordForm.current,
      });
      if (verifyError) {
        throw new Error("La contraseña actual no es correcta.");
      }
      const { error: updateError } = await supabase.auth.updateUser({
        password: passwordForm.next,
      });
      if (updateError) throw updateError;
      setPasswordForm({ current: "", next: "", confirm: "" });
      setPasswordSuccess("Contraseña actualizada correctamente.");
    } catch (error) {
      setPasswordError(
        error instanceof Error
          ? error.message
          : "No se pudo cambiar la contraseña."
      );
    } finally {
      setPasswordSubmitting(false);
    }
  };
  useEffect(() => {
    if (user?.name) setNameDraft(user.name);
  }, [user?.name]);
  useEffect(() => {
    localStorage.setItem("coronel.profileTab", tab);
  }, [tab]);
  const sessions = (sessionsQuery.data ?? []) as SessionEvent[];
  const firstName = user?.name?.trim().split(/\s+/)[0] || "equipo";
  const lastLogin = sessions.find(event => event.action === "login");

  return (
    <>
      <section className="eq-hero">
        <img className="eq-hero-fondo" src="/fotos/hero-clientes.jpg" alt="" />
        <div className="eq-hero-caja">
          <h2>
            Hola, <span className="titular-suave">{firstName}</span>.
          </h2>
          <p className="eq-hero-sub">
            Administra tu nombre visible, tu avatar y tu contraseña. Todo lo que
            registres en el sistema quedará guardado con tu nombre.
          </p>
        </div>
        <aside className="eq-pulso-card" aria-label="Estado de tu cuenta">
          <div className="eq-pulso-eyebrow">TU SESIÓN</div>
          <div className="eq-pulso-top">
            <div className="eq-pulso-num" style={{ fontSize: "26px" }}>
              {user?.role === "admin" ? "Administrador" : user ? "Usuario" : "Sin sesión"}
            </div>
            {user ? (
              <button
                type="button"
                className="promo-hero-cta"
                onClick={() => onLogout()}
              >
                Cerrar sesión
              </button>
            ) : (
              <button
                type="button"
                className="promo-hero-cta"
                onClick={() => startLogin()}
              >
                Iniciar sesión
              </button>
            )}
          </div>
          <p className="eq-pulso-sub">
            {user?.email || "Inicia sesión para guardar cambios con tu cuenta."}
          </p>
        </aside>
      </section>

      <section className="overview-datos" aria-label="Resumen de cuenta">
        <span>
          <b className="num">{user ? "Activa" : "Inactiva"}</b> sesión
        </span>
        <span>
          <b className="num">{avatarPresetLabel(user?.avatarPreset)}</b> avatar
        </span>
        <span>
          <b className="num">{sessions.length}</b> registros de acceso
        </span>
        <span>
          <b className="num">
            {lastLogin ? formatDate(lastLogin.createdAt) : "Hoy"}
          </b>{" "}
          última entrada
        </span>
      </section>

      {sessions.length > 0 && (
        <div
          className="eq-periodo-btns"
          role="tablist"
          aria-label="Secciones de mi cuenta"
          style={{ marginBottom: 16 }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "account"}
            className={tab === "account" ? "activo" : ""}
            onClick={() => setTab("account")}
          >
            Mis datos y seguridad
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "sessions"}
            className={tab === "sessions" ? "activo" : ""}
            onClick={() => setTab("sessions")}
          >
            Historial de entradas ({sessions.length})
          </button>
        </div>
      )}

      {tab === "account" || !sessions.length ? (
        <div className="profile-v1-grid">
          <section className="panel eq-panel-aire profile-v1-card">
            <div className="eq-sec-cab" style={{ marginBottom: 14 }}>
              <div>
                <h3>Tus datos e imagen</h3>
                <p className="eq-sec-sub">
                  Así te verá el resto del equipo cuando registres seguimientos.
                </p>
              </div>
              <Pill tone={user?.role === "admin" ? "green" : "blue"}>
                {user?.role === "admin" ? "Administrador" : "Usuario"}
              </Pill>
            </div>

            <div className="profile-v1-identity">
              <button
                type="button"
                className="profile-v1-avatar-btn"
                onClick={() => user && setAvatarPickerOpen(true)}
                title="Cambiar avatar"
                disabled={!user}
              >
                <span className="profile-avatar profile-avatar-symbol">
                  {avatarSymbol(user?.avatarPreset)}
                </span>
                <small>Cambiar</small>
              </button>

              <div className="profile-v1-fields">
                {editingName ? (
                  <div className="profile-name-editor">
                    <input
                      autoFocus
                      value={nameDraft}
                      maxLength={80}
                      onChange={event => setNameDraft(event.target.value)}
                      onKeyDown={event => {
                        if (event.key === "Enter") {
                          const name = nameDraft.trim();
                          if (name.length >= 2) updateName.mutate({ name });
                        }
                        if (event.key === "Escape") {
                          setEditingName(false);
                          setNameDraft(user?.name ?? "");
                        }
                      }}
                      aria-label="Tu nombre"
                    />
                    <button
                      type="button"
                      className="promo-btn-save"
                      disabled={
                        updateName.isPending || nameDraft.trim().length < 2
                      }
                      onClick={() =>
                        updateName.mutate({ name: nameDraft.trim() })
                      }
                    >
                      {updateName.isPending ? "Guardando…" : "Guardar"}
                    </button>
                    <button
                      type="button"
                      className="promo-btn-sec"
                      onClick={() => {
                        setEditingName(false);
                        setNameDraft(user?.name ?? "");
                      }}
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <div className="profile-name-line">
                    <h4>{user?.name || "Usuario no identificado"}</h4>
                    {user && (
                      <button
                        type="button"
                        className="promo-btn-sec"
                        onClick={() => {
                          setNameDraft(user?.name ?? "");
                          setEditingName(true);
                        }}
                      >
                        <Pencil size={13} /> Editar nombre
                      </button>
                    )}
                  </div>
                )}
                <p className="profile-v1-email">
                  {user?.email ||
                    "El proveedor de acceso no entregó correo visible."}
                </p>
                {updateName.error && (
                  <p className="form-error">{updateName.error.message}</p>
                )}
                {updateName.isSuccess && !editingName && (
                  <p className="success-inline">✓ Nombre actualizado.</p>
                )}
                {updateAvatar.isSuccess && (
                  <p className="success-inline">✓ Imagen de perfil actualizada.</p>
                )}
                {updateAvatar.error && (
                  <p className="form-error">
                    No se pudo guardar la imagen: {updateAvatar.error.message}
                  </p>
                )}
              </div>
            </div>
          </section>

          {user && (
            <section className="panel eq-panel-aire profile-v1-card">
              <div className="eq-sec-cab" style={{ marginBottom: 12 }}>
                <div>
                  <h3>Seguridad y contraseña</h3>
                  <p className="eq-sec-sub">
                    Valida tu contraseña actual antes de guardar una nueva.
                  </p>
                </div>
                <button
                  type="button"
                  className="promo-btn-sec"
                  onClick={() => setShowPasswordForm(value => !value)}
                  aria-expanded={showPasswordForm}
                >
                  {showPasswordForm ? "Ocultar" : "Cambiar contraseña"}
                </button>
              </div>

              {showPasswordForm ? (
                <form onSubmit={changeOwnPassword}>
                  <div className="profile-v1-pass-fields">
                    <label>
                      <span>Contraseña actual</span>
                      <PasswordInput
                        autoComplete="current-password"
                        required
                        value={passwordForm.current}
                        onChange={event =>
                          setPasswordForm(current => ({
                            ...current,
                            current: event.target.value,
                          }))
                        }
                        placeholder="Tu contraseña actual"
                      />
                    </label>
                    <label>
                      <span>Nueva contraseña</span>
                      <PasswordInput
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={passwordForm.next}
                        onChange={event =>
                          setPasswordForm(current => ({
                            ...current,
                            next: event.target.value,
                          }))
                        }
                        placeholder="Mínimo 8 caracteres"
                      />
                    </label>
                    <label>
                      <span>Repetir nueva contraseña</span>
                      <PasswordInput
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={passwordForm.confirm}
                        onChange={event =>
                          setPasswordForm(current => ({
                            ...current,
                            confirm: event.target.value,
                          }))
                        }
                        placeholder="Repite la nueva"
                      />
                    </label>
                  </div>
                  {passwordError && <p className="form-error">{passwordError}</p>}
                  {passwordSuccess && (
                    <p className="success-inline">✓ {passwordSuccess}</p>
                  )}
                  <div className="promo-edit-actions">
                    <button
                      type="submit"
                      className="promo-btn-save"
                      disabled={passwordSubmitting}
                    >
                      {passwordSubmitting
                        ? "Validando y guardando…"
                        : "Guardar nueva contraseña"}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="profile-v1-security-tip">
                  <ShieldCheck size={18} />
                  <span>
                    Tu acceso está protegido con correo y contraseña. Cámbiala
                    cuando lo necesites desde aquí.
                  </span>
                </div>
              )}
            </section>
          )}
        </div>
      ) : (
        <section className="panel eq-panel-aire session-history-panel">
          <div className="eq-sec-cab" style={{ marginBottom: 14 }}>
            <div>
              <h3>Cuándo entraste y saliste</h3>
              <p className="eq-sec-sub">
                Registro de fecha, hora y dispositivo de tus accesos recientes.
              </p>
            </div>
            <Pill tone="blue">{sessions.length} eventos</Pill>
          </div>
          {user ? (
            sessions.length ? (
              <div className="session-list">
                {sessions.map(event => (
                  <div className="session-row" key={event.id}>
                    <span className={`session-event-icon ${event.action}`}>
                      <History size={15} />
                    </span>
                    <span title={event.userAgent || ""}>
                      <b>
                        {event.action === "login"
                          ? "Inicio de sesión"
                          : "Cierre de sesión"}
                      </b>
                      <small>
                        {formatDateTime(event.createdAt)} ·{" "}
                        {formatFriendlyDevice(event.userAgent)}
                      </small>
                    </span>
                    <Pill tone={event.action === "login" ? "green" : "neutral"}>
                      {event.action === "login" ? "Entró" : "Salió"}
                    </Pill>
                  </div>
                ))}
              </div>
            ) : (
              <Empty text="Aún no hay eventos de sesión registrados." />
            )
          ) : (
            <div className="session-empty">
              <History size={23} />
              <b>Inicia sesión para consultar tu historial.</b>
            </div>
          )}
        </section>
      )}

      {user &&
        avatarPickerOpen &&
        createPortal(
          <div
            className="modal-backdrop"
            onClick={() => setAvatarPickerOpen(false)}
          >
            <div
              className="avatar-picker-modal"
              onClick={event => event.stopPropagation()}
            >
              <div className="modal-head">
                <div>
                  <p className="eyebrow">TU IMAGEN</p>
                  <h3>Elige un avatar</h3>
                  <p className="muted">
                    Se guardará y la ventana se cerrará.
                  </p>
                </div>
                <button
                  className="icon-button"
                  onClick={() => setAvatarPickerOpen(false)}
                  aria-label="Cerrar selector"
                >
                  ×
                </button>
              </div>
              <div className="avatar-choice-grid">
                {avatarChoices.map(choice => (
                  <button
                    key={choice}
                    className={`avatar-choice ${user.avatarPreset === choice ? "selected" : ""}`}
                    onClick={() => {
                      updateAvatar.mutate({ avatarPreset: choice });
                      setAvatarPickerOpen(false);
                    }}
                    disabled={updateAvatar.isPending}
                  >
                    <span>{avatarSymbol(choice)}</span>
                    <small>{avatarPresetLabel(choice)}</small>
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
function QualityResult({
  tone,
  label,
  count,
  total,
}: {
  tone: "great" | "neutral" | "bad";
  label: string;
  count: number;
  total: number;
}) {
  const pct = total ? Math.round((count / total) * 100) : 0;
  return (
    <div className="quality-result">
      <Face tone={tone} size="lg" />
      <b>{label}</b>
      <strong>{pct}%</strong>
      <span>
        {count} respuesta{count === 1 ? "" : "s"}
      </span>
    </div>
  );
}
function SurveyChart({ records }: { records: RecordItem[] }) {
  const [period, setPeriod] = useState<"day" | "week" | "month">("day");
  const grouped = useMemo(() => {
    const map: Record<
      string,
      { label: string; salon: number; delivery: number; date: Date }
    > = {};
    records.forEach(r => {
      const d = parseDate(r.timestamp);
      if (!d) return;
      const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      let key = "",
        label = "";
      if (period === "day") {
        key = date.toISOString().slice(0, 10);
        label = new Intl.DateTimeFormat("es-PE", {
          day: "2-digit",
          month: "short",
        }).format(date);
      } else if (period === "week") {
        const monday = new Date(date);
        monday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
        key = monday.toISOString().slice(0, 10);
        label = `Sem. ${new Intl.DateTimeFormat("es-PE", { day: "2-digit", month: "short" }).format(monday)}`;
      } else {
        key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
        label = new Intl.DateTimeFormat("es-PE", {
          month: "short",
          year: "2-digit",
        }).format(date);
      }
      map[key] ??= { label, salon: 0, delivery: 0, date };
      if (channelOf(r) === "Salón") map[key].salon += 1;
      else map[key].delivery += 1;
    });
    return Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => ({ ...v, total: v.salon + v.delivery }));
  }, [records, period]);
  const rows = grouped.slice(
    period === "day" ? -14 : period === "week" ? -8 : -6
  );
  const max = Math.max(...rows.map(r => r.total), 1);
  const current = rows.slice(-1)[0]?.total ?? 0;
  const previous = rows.slice(-2, -1)[0]?.total ?? 0;
  const delta =
    period === "day"
      ? null
      : previous
        ? Math.round(((current - previous) / previous) * 100)
        : null;
  return (
    <section className="panel survey-chart-panel">
      <div className="panel-head">
        <div>
          <p className="eyebrow">VOLUMEN DE ENCUESTAS</p>
          <h3>Respuestas por periodo y canal</h3>
          <small className="muted">
            Comparativa vs. periodo anterior:{" "}
            {delta === null
              ? "aún no hay base comparable"
              : `${delta >= 0 ? "+" : ""}${delta}%`}
          </small>
        </div>
        <div className="period-controls">
          {[
            ["day", "Día"],
            ["week", "Semana"],
            ["month", "Mes"],
          ].map(([value, label]) => (
            <button
              key={value}
              className={period === value ? "selected" : ""}
              onClick={() => setPeriod(value as "day" | "week" | "month")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="chart-legend">
        <span>
          <i className="legend-dot salon" />
          Salón
        </span>
        <span>
          <i className="legend-dot delivery" />
          Delivery / web
        </span>
      </div>
      {rows.length ? (
        <div
          className="survey-chart"
          role="img"
          aria-label="Encuestas por periodo y canal"
        >
          {rows.map(r => (
            <div className="chart-column" key={r.label}>
              <div className="chart-bars">
                <span
                  className="bar-salon"
                  style={{
                    height: `${Math.max((r.salon / max) * 100, r.salon ? 6 : 0)}%`,
                  }}
                />
                <span
                  className="bar-delivery"
                  style={{
                    height: `${Math.max((r.delivery / max) * 100, r.delivery ? 6 : 0)}%`,
                  }}
                />
              </div>
              <b>{r.total}</b>
              <small>{r.label}</small>
            </div>
          ))}
        </div>
      ) : (
        <Empty text="No hay fechas válidas para graficar." />
      )}
    </section>
  );
}

function ExportPreviewModal({
  data,
  onClose,
}: {
  data: ExportPreviewData;
  onClose: () => void;
}) {
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [query, setQuery] = useState("");
  const [pageSize, setPageSize] = useState<"a4" | "letter">("a4");
  const [orientation, setOrientation] = useState<
    "auto" | "portrait" | "landscape"
  >("auto");
  const [paperFont, setPaperFont] = useState<"compact" | "normal" | "large">(
    "normal"
  );
  const [includePattern, setIncludePattern] = useState(true);
  const [includeLogo, setIncludeLogo] = useState(true);
  const [includeChart, setIncludeChart] = useState(
    Boolean(data.chart || data.chartSeries?.length)
  );
  const [selectedChartKey, setSelectedChartKey] = useState(
    data.chartSeries?.[0]?.key || ""
  );
  const [visibleColumns, setVisibleColumns] = useState<boolean[]>(
    data.columns.map(() => true)
  );
  useEffect(() => {
    setVisibleColumns(data.columns.map(() => true));
    setIncludeChart(Boolean(data.chart || data.chartSeries?.length));
    setSelectedChartKey(data.chartSeries?.[0]?.key || "");
  }, [data]);
  const activeChart = useMemo(() => {
    if (data.chartSeries?.length) {
      return (
        data.chartSeries.find(item => item.key === selectedChartKey)?.chart ||
        data.chartSeries[0].chart
      );
    }
    return data.chart;
  }, [data, selectedChartKey]);
  const filteredRows = useMemo(() => {
    const search = normalizeText(query.trim());
    return data.rows.filter((row, index) => {
      if (search && !normalizeText(row.join(" ")).includes(search)) return false;
      const date = data.dates?.[index];
      if (fromDate || toDate) {
        if (!date || Number.isNaN(date.getTime())) return false;
        const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
        if (fromDate && day < fromDate) return false;
        if (toDate && day > toDate) return false;
      }
      return true;
    });
  }, [data, fromDate, toDate, query]);
  const selectedIndexes = data.columns
    .map((_, index) => index)
    .filter(index => visibleColumns[index]);
  const selectedColumns = selectedIndexes.map(index => data.columns[index]);
  const showGroupedFirst = Boolean(
    data.groupFirstColumn && selectedIndexes[0] === 0
  );
  let previousGroupLabel = "";
  const rowStartsGroup: boolean[] = [];
  const selectedRows = filteredRows.map((row, rowIndex) => {
    const firstRaw = String(row[0] ?? "");
    const startsGroup =
      showGroupedFirst && (rowIndex === 0 || firstRaw !== previousGroupLabel);
    if (showGroupedFirst) previousGroupLabel = firstRaw;
    rowStartsGroup.push(startsGroup);
    return selectedIndexes.map((index, pos) => {
      if (showGroupedFirst && pos === 0 && !startsGroup) return "";
      return row[index];
    });
  });
  const download = () => {
    downloadTablePdf(
      data.title,
      `${data.subtitle} · ${filteredRows.length} registros · ${pageSize.toUpperCase()} · ${
        orientation === "auto"
          ? selectedColumns.length > 6
            ? "horizontal"
            : "vertical"
          : orientation === "landscape"
            ? "horizontal"
            : "vertical"
      }`,
      selectedColumns,
      selectedRows,
      data.filename,
      {
        pageSize,
        orientation,
        fontSize: paperFont === "compact" ? 6.5 : paperFont === "large" ? 9 : 7.5,
        pattern: includePattern,
        logo: includeLogo,
        chart: includeChart ? activeChart : undefined,
      }
    );
    onClose();
  };
  const formatLabel = `${pageSize.toUpperCase()} · ${
    orientation === "auto"
      ? selectedColumns.length > 6
        ? "HORIZONTAL"
        : "VERTICAL"
      : orientation === "landscape"
        ? "HORIZONTAL"
        : "VERTICAL"
  }`;
  return createPortal(
    <div
      className="modal-backdrop pdf-preview-backdrop export-preview-backdrop"
      onClick={onClose}
    >
      <div
        className="pdf-preview-modal export-preview-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Vista previa PDF: ${data.title}`}
        onClick={event => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">EXPORTACIÓN PDF</p>
            <h3>Vista previa del reporte</h3>
            <p className="muted">
              Selecciona contenido y rango antes de descargarlo.
            </p>
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Cerrar vista previa"
          >
            ×
          </button>
        </div>
        <div className="pdf-preview-layout">
          <aside className="pdf-section-picker">
            <b>Contenido del PDF</b>
            {data.dates && (
              <>
                <label className="pdf-date-field">
                  <span>Desde</span>
                  <DatePickerField value={fromDate} onChange={setFromDate} ariaLabel="Fecha desde" />
                </label>
                <label className="pdf-date-field">
                  <span>Hasta</span>
                  <DatePickerField value={toDate} onChange={setToDate} ariaLabel="Fecha hasta" />
                </label>
              </>
            )}
            <label className="pdf-date-field">
              <span>Buscar</span>
              <input
                value={query}
                onChange={event => setQuery(event.target.value)}
                placeholder="Cualquier dato…"
              />
            </label>
            <label className="pdf-date-field">
              <span>Tamaño</span>
              <select
                value={pageSize}
                onChange={event =>
                  setPageSize(event.target.value as "a4" | "letter")
                }
              >
                <option value="a4">A4</option>
                <option value="letter">Carta</option>
              </select>
            </label>
            <label className="pdf-date-field">
              <span>Orientación</span>
              <select
                value={orientation}
                onChange={event =>
                  setOrientation(event.target.value as typeof orientation)
                }
              >
                <option value="auto">Automática</option>
                <option value="portrait">Vertical</option>
                <option value="landscape">Horizontal</option>
              </select>
            </label>
            <label className="pdf-date-field">
              <span>Letra</span>
              <select
                value={paperFont}
                onChange={event =>
                  setPaperFont(event.target.value as typeof paperFont)
                }
              >
                <option value="compact">Compacta</option>
                <option value="normal">Normal</option>
                <option value="large">Grande</option>
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={includePattern}
                onChange={event => setIncludePattern(event.target.checked)}
              />
              <span>Incluir patrón</span>
            </label>
            <label>
              <input
                type="checkbox"
                checked={includeLogo}
                onChange={event => setIncludeLogo(event.target.checked)}
              />
              <span>Incluir logo</span>
            </label>
            {(data.chart || data.chartSeries?.length) && (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={includeChart}
                    onChange={event => setIncludeChart(event.target.checked)}
                  />
                  <span>Incluir gráfico</span>
                </label>
                {includeChart && data.chartSeries && data.chartSeries.length > 1 && (
                  <label className="pdf-date-field">
                    <span>Gráfico de</span>
                    <select
                      value={selectedChartKey}
                      onChange={event => setSelectedChartKey(event.target.value)}
                    >
                      {data.chartSeries.map(item => (
                        <option key={item.key} value={item.key}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
            <details className="pdf-column-picker">
              <summary>
                Columnas ({selectedColumns.length}/{data.columns.length})
              </summary>
              <div>
                {data.columns.map((column, index) => (
                  <label key={column}>
                    <input
                      type="checkbox"
                      checked={visibleColumns[index] ?? true}
                      onChange={() =>
                        setVisibleColumns(current =>
                          current.map((value, i) =>
                            i === index ? !value : value
                          )
                        )
                      }
                    />
                    {column}
                  </label>
                ))}
              </div>
            </details>
            <small>
              La vista previa y las métricas se actualizan al instante.
            </small>
          </aside>
          <div className="pdf-preview-sheet">
            <div className="pdf-preview-brand">
              <img
                src="/manus-storage/logo-coronel.png"
                alt="Coronel · Pollos y Parrillas"
              />
              <div>
                <b>CORONEL · REPORTE</b>
                <small>
                  {data.subtitle} · {filteredRows.length} registros visibles
                </small>
              </div>
            </div>
            <section className="pdf-preview-summary">
              <strong>Resumen del reporte</strong>
              <span>
                {data.title} · {fromDate || "inicio"} a {toDate || "hoy"} ·{" "}
                {selectedColumns.length} columnas · {formatLabel}.
              </span>
            </section>
            <section className="pdf-preview-section">
              <h4>Resumen ejecutivo</h4>
              <div className="pdf-preview-metrics">
                <span>
                  <b>{filteredRows.length}</b>
                  <small>Registros visibles</small>
                </span>
                <span>
                  <b>{data.rows.length}</b>
                  <small>Registros totales</small>
                </span>
                <span>
                  <b>{selectedColumns.length}</b>
                  <small>Columnas</small>
                </span>
                <span>
                  <b>{pageSize.toUpperCase()}</b>
                  <small>Formato</small>
                </span>
              </div>
            </section>
            {includeChart && activeChart && activeChart.points.length > 0 && (
              <section className="pdf-preview-section">
                <h4>{activeChart.title}</h4>
                {(() => {
                  const chartMax =
                    activeChart.unit === "%"
                      ? 100
                      : Math.max(
                          activeChart.goalValue * 1.25,
                          ...activeChart.points.map(p => p.value ?? 0),
                          10
                        );
                  const goalBottom = Math.min(
                    95,
                    Math.max(5, (activeChart.goalValue / Math.max(chartMax, 1)) * 100)
                  );
                  return (
                    <div className="pdf-chart-card">
                      <div className="pdf-chart-stage">
                        <div
                          className="pdf-chart-goal"
                          style={{ bottom: `${goalBottom}%` }}
                        >
                          <span>
                            Meta: {activeChart.goalValue}
                            {activeChart.unit}
                          </span>
                        </div>
                        <div className="pdf-chart-bars">
                          {activeChart.points.map(point => {
                            const hasVal = point.value !== null;
                            const val = hasVal ? (point.value as number) : 0;
                            const pct = hasVal
                              ? Math.max(
                                  (val / Math.max(chartMax, 1)) * 100,
                                  val > 0 ? 10 : 4
                                )
                              : 6;
                            return (
                              <div className="pdf-chart-col" key={point.label}>
                                <div
                                  className={`pdf-chart-bar ${
                                    !hasVal
                                      ? "neutro"
                                      : point.meets
                                        ? "verde"
                                        : "alerta"
                                  }`}
                                  style={{ height: `${Math.min(100, pct)}%` }}
                                >
                                  <b>
                                    {hasVal
                                      ? `${val}${activeChart.unit === "%" ? "%" : ""}`
                                      : "—"}
                                  </b>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      <div className="pdf-chart-labels">
                        {activeChart.points.map(point => (
                          <div key={point.label}>
                            <b>{point.label}</b>
                            <small
                              className={
                                point.value === null
                                  ? ""
                                  : point.meets
                                    ? "verde"
                                    : "alerta"
                              }
                            >
                              {point.value === null
                                ? "Sin dato"
                                : point.meets
                                  ? "✓ Meta"
                                  : "Faltó"}
                            </small>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </section>
            )}
            <section className="pdf-preview-section">
              <h4>{data.title}</h4>
              <div className="export-preview-table">
                <table>
                  <thead>
                    <tr>
                      {selectedColumns.map(column => (
                        <th key={column}>{column}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {selectedRows.map((row, index) => (
                      <tr
                        key={index}
                        className={
                          rowStartsGroup[index] && index > 0
                            ? "export-group-start"
                            : undefined
                        }
                      >
                        {row.map((value, cellIndex) => (
                          <td
                            key={cellIndex}
                            className={
                              showGroupedFirst && cellIndex === 0 && value
                                ? "export-group-cell"
                                : undefined
                            }
                          >
                            {String(value ?? "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!filteredRows.length && (
                  <Empty text="No hay registros con esos filtros." />
                )}
              </div>
            </section>
          </div>
        </div>
        <div className="modal-actions pdf-preview-actions">
          <button className="secondary-action" onClick={onClose}>
            Cancelar
          </button>
          <button className="secondary-action" onClick={() => window.print()}>
            Imprimir vista
          </button>
          <button
            className="small-action"
            onClick={download}
            disabled={!filteredRows.length || !selectedColumns.length}
          >
            <FileText size={15} /> Descargar detalle PDF
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function PdfPreviewModal({
  open,
  onClose,
  records,
  positive,
  good,
  regular,
  bad,
  profiles,
  areaLabel,
  filterLabel,
}: {
  open: boolean;
  onClose: () => void;
  records: RecordItem[];
  positive: number;
  good: number;
  regular: number;
  bad: number;
  profiles: ClientProfile[];
  areaLabel: string;
  filterLabel: string;
}) {
  const [sections, setSections] = useState({
    metrics: true,
    comparison: true,
    products: true,
    clients: true,
  });
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [pageSize, setPageSize] = useState<"a4" | "letter">("a4");
  const [pageOrientation, setPageOrientation] = useState<"auto" | "portrait" | "landscape">("auto");
  const [includePattern, setIncludePattern] = useState(true);
  const [includeLogo, setIncludeLogo] = useState(true);
  const dialogRef = useDialogFocus(open, onClose);
  const scopedRecords = records.filter(record => {
    const date = parseDate(record.timestamp);
    if (!date) return !fromDate && !toDate;
    const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    return (!fromDate || day >= fromDate) && (!toDate || day <= toDate);
  });
  const scopedAnswered = scopedRecords.filter(record => clean(record.quality));
  const scopedGood = scopedAnswered.filter(
    record => clean(record.quality) === "bueno"
  ).length;
  const scopedRegular = scopedAnswered.filter(
    record => clean(record.quality) === "regular"
  ).length;
  const scopedBad = scopedAnswered.filter(
    record => clean(record.quality) === "malo"
  ).length;
  const scopedPositive = scopedAnswered.length
    ? scopedGood / scopedAnswered.length
    : 0;
  const scopedProfiles = buildProfiles(scopedRecords);
  const productMap: Record<
    string,
    { count: number; good: number; answered: number }
  > = {};
  scopedRecords.forEach(record => {
    const name = record.dish.trim() || "Sin producto";
    productMap[name] ??= { count: 0, good: 0, answered: 0 };
    productMap[name].count += 1;
    if (["bueno", "regular", "malo"].includes(clean(record.quality))) {
      productMap[name].answered += 1;
      if (clean(record.quality) === "bueno") productMap[name].good += 1;
    }
  });
  const products = Object.entries(productMap)
    .sort(([, a], [, b]) => b.count - a.count)
    .slice(0, 5);
  const risky = scopedProfiles
    .filter(profile => profile.segment === "En riesgo")
    .slice(0, 8);
  const trend =
    scopedGood >= scopedBad
      ? "Predomina la percepción positiva frente a las clasificaciones malas."
      : "Las clasificaciones malas superan a las positivas y requieren seguimiento.";
  if (!open) return null;
  const dateLabel = `${fromDate || "inicio"} – ${toDate || "hoy"}`;
  const summary = `En ${dateLabel} se registraron ${scopedRecords.length} encuestas, con ${Math.round(scopedPositive * 100)}% de calidad positiva. ${trend}`;
  const toggle = (key: keyof typeof sections) =>
    setSections(current => ({ ...current, [key]: !current[key] }));
  return (
    <div className="modal-backdrop pdf-preview-backdrop" onClick={onClose}>
      <div
        className="pdf-preview-modal"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Vista previa del reporte"
        onClick={event => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">EXPORTACIÓN PDF</p>
            <h3>Vista previa del reporte</h3>
            <p className="muted">
              Selecciona contenido y rango antes de descargarlo.
            </p>
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Cerrar vista previa"
          >
            ×
          </button>
        </div>
        <div className="pdf-preview-layout">
          <aside className="pdf-section-picker">
            <b>Contenido del PDF</b>
            <label className="pdf-date-field">
              <span>Desde</span>
              <DatePickerField
                value={fromDate}
                onChange={setFromDate}
                ariaLabel="Fecha desde"
              />
            </label>
            <label className="pdf-date-field">
              <span>Hasta</span>
              <DatePickerField
                value={toDate}
                onChange={setToDate}
                ariaLabel="Fecha hasta"
              />
            </label>
            <label className="pdf-date-field">
              <span>Tamaño</span>
              <select value={pageSize} onChange={event => setPageSize(event.target.value as "a4" | "letter")}>
                <option value="a4">A4</option>
                <option value="letter">Carta</option>
              </select>
            </label>
            <label className="pdf-date-field">
              <span>Orientación</span>
              <select value={pageOrientation} onChange={event => setPageOrientation(event.target.value as typeof pageOrientation)}>
                <option value="auto">Automática</option>
                <option value="portrait">Vertical</option>
                <option value="landscape">Horizontal</option>
              </select>
            </label>
            <label>
              <input type="checkbox" checked={includePattern} onChange={event => setIncludePattern(event.target.checked)} />
              <span>Incluir patrón</span>
            </label>
            <label>
              <input type="checkbox" checked={includeLogo} onChange={event => setIncludeLogo(event.target.checked)} />
              <span>Incluir logo</span>
            </label>
            {(
              [
                ["metrics", "Métricas ejecutivas"],
                ["comparison", "Comparación mensual"],
                ["products", "Productos y calidad"],
                ["clients", "Clientes a recuperar"],
              ] as [keyof typeof sections, string][]
            ).map(([key, label]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={sections[key]}
                  onChange={() => toggle(key)}
                />
                <span>{label}</span>
              </label>
            ))}
            <small>
              La vista previa y las métricas se actualizan al instante.
            </small>
          </aside>
          <div className="pdf-preview-sheet">
            <div className="pdf-preview-brand">
              <img src="/manus-storage/logo-coronel.png" alt="Coronel" />
              <div>
                <b>CORONEL · REPORTE DE SATISFACCIÓN</b>
                <small>
                  Área: {areaLabel} · Rango: {dateLabel} · {filterLabel}
                </small>
              </div>
            </div>
            <section className="pdf-preview-summary">
              <strong>Lectura ejecutiva</strong>
              <span>{summary}</span>
            </section>
            {sections.metrics && (
              <section className="pdf-preview-section">
                <h4>Resumen ejecutivo</h4>
                <div className="pdf-preview-metrics">
                  <span>
                    <b>{scopedRecords.length}</b>
                    <small>Encuestas</small>
                  </span>
                  <span>
                    <b>{Math.round(scopedPositive * 100)}%</b>
                    <small>Calidad positiva</small>
                  </span>
                  <span>
                    <b>{scopedBad}</b>
                    <small>Clasificaciones malas</small>
                  </span>
                  <span>
                    <b>
                      {
                        scopedProfiles.filter(
                          profile => profile.segment === "Fiel"
                        ).length
                      }
                    </b>
                    <small>Clientes fieles</small>
                  </span>
                </div>
              </section>
            )}
            {sections.comparison && (
              <section className="pdf-preview-section">
                <h4>Comparación mensual acumulada</h4>
                <p>
                  Encuestas con calidad:{" "}
                  {scopedGood + scopedRegular + scopedBad} · Bueno: {scopedGood}{" "}
                  · Regular: {scopedRegular} · Malo: {scopedBad}
                </p>
              </section>
            )}
            {sections.products && (
              <section className="pdf-preview-section">
                <h4>Productos más consumidos y mejor valorados</h4>
                <table>
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th>Encuestas</th>
                      <th>Bueno</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map(([name, value]) => (
                      <tr key={name}>
                        <td>{name}</td>
                        <td>{value.count}</td>
                        <td>
                          {value.answered
                            ? `${Math.round((value.good / value.answered) * 100)}%`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
            {sections.clients && (
              <section className="pdf-preview-section">
                <h4>Clientes a recuperar</h4>
                {risky.length ? (
                  <table>
                    <thead>
                      <tr>
                        <th>Cliente</th>
                        <th>Calidad</th>
                        <th>Último comentario</th>
                      </tr>
                    </thead>
                    <tbody>
                      {risky.map(profile => (
                        <tr key={profile.key}>
                          <td>{profile.name}</td>
                          <td>{profile.quality || "—"}</td>
                          <td>{noCommentLabel(profile)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p>No hay clientes a recuperar con los filtros actuales.</p>
                )}
              </section>
            )}
          </div>
        </div>
        <div className="modal-actions pdf-preview-actions">
          <button className="secondary-action" onClick={onClose}>
            Cancelar
          </button>
          <button className="secondary-action" onClick={() => window.print()}>
            Imprimir vista
          </button>
          <button
            className="small-action"
            onClick={() => {
              downloadTablePdf(
                `Reporte de encuestas · ${areaLabel}`,
                `Rango: ${dateLabel} · ${filterLabel}`,
                ["Fecha", "Cliente", "Teléfono", "Producto", "Calidad", "Comentario"],
                scopedRecords.map(record => [
                  formatDateTime(record.timestamp),
                  record.clientName,
                  record.phone,
                  record.dish,
                  record.quality,
                  record.comment,
                ]),
                undefined,
                {
                  pageSize,
                  orientation: pageOrientation,
                  pattern: includePattern,
                  logo: includeLogo,
                }
              );
              onClose();
            }}
          >
            <FileText size={15} /> Descargar PDF
          </button>
        </div>
      </div>
    </div>
  );
}
function FilterBar({
  search,
  setSearch,
  searchScope,
  setSearchScope,
  qualityFilter,
  setQualityFilter,
  resultCount,
  teamOnly = false,
  onReset,
  onCsv,
  onPdf,
}: {
  search: string;
  setSearch: (v: string) => void;
  searchScope: SearchScope;
  setSearchScope: (v: SearchScope) => void;
  qualityFilter: string;
  setQualityFilter: (v: string) => void;
  resultCount: number;
  teamOnly?: boolean;
  onReset: () => void;
  onCsv: () => void;
  onPdf: () => void;
}) {
  const scopes: [SearchScope, string][] = [
    ["all", "Todo"],
    ["clients", "Clientes"],
    ["comments", "Comentarios"],
    ["servers", "Meseros"],
  ];
  return (
    <div className="filter-bar global-filter-bar">
      <div className="search-box">
        <Search size={16} />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={
            teamOnly
              ? "Buscar personal o mesero…"
              : "Buscar cliente, teléfono o comentario…"
          }
        />
      </div>
      {search && (
        <div className="search-result-scopes">
          {teamOnly ? (
            <label>
              <span>Personal</span>
              <b>
                {resultCount} resultado{resultCount === 1 ? "" : "s"}
              </b>
            </label>
          ) : (
            <label>
              Buscar en
              <select
                value={searchScope}
                onChange={e => setSearchScope(e.target.value as SearchScope)}
              >
                {scopes.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <b>
                {resultCount} resultado{resultCount === 1 ? "" : "s"}
              </b>
            </label>
          )}
        </div>
      )}
      <label className="filter-select-wrap">
        <span>Calidad</span>
        <select
          value={qualityFilter}
          onChange={e => setQualityFilter(e.target.value)}
        >
          {["Todos", "Bueno", "Regular", "Malo", "Sin calificar"].map(value => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <button className="reset-button" onClick={onReset}>
        Limpiar
      </button>
      <div className="export-group">
        <button title="Descargar CSV" onClick={onCsv}>
          <Download size={14} /> CSV
        </button>
        <button title="Abrir vista previa del PDF" onClick={onPdf}>
          <FileText size={14} /> PDF
        </button>
      </div>
    </div>
  );
}
function countOverduePriorities(
  records: RecordItem[],
  birthdays: RecordItem[],
  profiles: ClientProfile[],
  persisted: PriorityPersisted[]
) {
  const now = Date.now();
  const saved = (key: string) =>
    persisted.find(item => item.priorityKey === key);
  const dueForRisk = (profile: ClientProfile) => {
    const latest = records
      .filter(record => clientKeyOf(record) === profile.key)
      .sort(
        (a, b) =>
          (parseDate(b.timestamp)?.getTime() || 0) -
          (parseDate(a.timestamp)?.getTime() || 0)
      )[0];
    const date = latest ? parseDate(latest.timestamp) : null;
    return date
      ? date.getTime() + (clean(profile.quality) === "malo" ? 2 : 4) * 86400000
      : now;
  };
  const riskOverdue = profiles
    .filter(profile => profile.segment === "En riesgo")
    .filter(profile => {
      const item = saved(`risk-${profile.key}`);
      return (
        item?.status !== "done" &&
        new Date(item?.dueDate ?? dueForRisk(profile)).getTime() < now
      );
    }).length;
  const birthdayOverdue = birthdays.filter(record => {
    const key = `birthday-${clientKeyOf(record)}`;
    const birthday = parseBirthdayDate(record.birthday);
    const defaultDate = birthday
      ? new Date(
          new Date().getFullYear(),
          birthday.getMonth(),
          birthday.getDate()
        )
      : new Date();
    const item = saved(key);
    return (
      item?.status !== "done" &&
      new Date(item?.dueDate ?? defaultDate).getTime() < now
    );
  }).length;
  return riskOverdue + birthdayOverdue;
}

type BirthdayHorizonKey = "mes" | "semana" | "dia" | "seguimiento";
type BirthdayFilter =
  | "hoy"
  | "proximos"
  | "todos"
  | BirthdayHorizonKey
  | "vencidas"
  | "reintentar";
type BirthdayMarketingItem = {
  record: RecordItem;
  target: Date;
  days: number;
  plan: { label: string; text: string; tone: string };
  profile?: ClientProfile;
  promotion: string;
  template: string;
};
type MessageTemplateItem = { key: string; name: string; body: string };

const BIRTHDAY_HORIZONS: {
  key: BirthdayHorizonKey;
  label: string;
  when: string;
  hint: string;
}[] = [
  { key: "dia", label: "0–3 días", when: "Próximos 3 días", hint: "Confirmar y ofrecer la promo" },
  {
    key: "semana",
    label: "4–7 días",
    when: "Próxima semana",
    hint: "Recordar y reservar",
  },
  {
    key: "mes",
    label: "8–30 días",
    when: "Este mes",
    hint: "Revisar datos y planificar",
  },
  {
    key: "seguimiento",
    label: "Pasadas",
    when: "Ya pasó",
    hint: "Agradecer y registrar si vino",
  },
];

const BIRTHDAY_TEMPLATE_KEYS: Record<BirthdayHorizonKey, string> = {
  mes: "mes",
  semana: "semana",
  dia: "dia",
  seguimiento: "seguimiento",
};

const FALLBACK_TEMPLATES: Record<string, string> = {
  mes: "Hola {nombre} 👋 En Coronel estamos preparando algo especial por tu cumpleaños del {fecha}. ¿Te gustaría que te reservemos un detalle? Beneficio: {beneficio}.",
  semana:
    "Hola {nombre}, falta menos de una semana para tu cumpleaños. Tenemos una sorpresa preparada para ti: {beneficio}. ¿Te la reservamos para el salón o para delivery?",
  dia: "¡Feliz cumpleaños, {nombre}! 🎉 Hoy te espera tu {beneficio} en Coronel. ¿Te reservamos mesa para celebrar?",
  seguimiento:
    "Gracias por celebrar con nosotros, {nombre} 🎂 ¿Nos cuentas cómo fue tu experiencia? Nos ayuda a atenderte mejor la próxima vez.",
};

function birthdayHorizonOf(days: number): BirthdayHorizonKey {
  if (days < 0) return "seguimiento";
  if (days <= 3) return "dia";
  if (days <= 7) return "semana";
  return "mes";
}

function daysLabel(days: number) {
  if (days === 0) return "¡Hoy!";
  if (days === 1) return "Mañana";
  if (days > 1) return `Faltan ${days} días`;
  return `Hace ${Math.abs(days)} día${Math.abs(days) === 1 ? "" : "s"}`;
}

function stageForDays(days: number): CampaignStage {
  return days < 0
    ? "past"
    : days === 0
      ? "today"
      : days === 1
        ? "tomorrow"
        : days <= 3
          ? "soon"
          : "week";
}

function toDateInputValue(value: Date | string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function dateInputToIso(value: string) {
  if (!value) return null;
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function offsetDateInput(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toDateInputValue(date);
}

function renderBirthdayTemplate(
  body: string,
  context: {
    name: string;
    date: string;
    promotion: string;
    dish: string;
  }
) {
  return body
    .replaceAll("{nombre}", context.name)
    .replaceAll("{fecha}", context.date)
    .replaceAll("{beneficio}", context.promotion)
    .replaceAll("{plato}", context.dish)
    .replaceAll("{negocio}", "Coronel");
}

function BirthdayWorkspace({
  items,
  records,
  profiles,
  logs,
  promotions,
  campaigns,
  templates,
  responsibleUsers,
  monthName,
  allMonths = false,
  selectedDate,
  onClearDate,
}: {
  items: BirthdayMarketingItem[];
  records: RecordItem[];
  profiles: ClientProfile[];
  logs: CallLog[];
  promotions: PromotionItem[];
  campaigns: BirthdayCampaign[];
  templates: MessageTemplateItem[];
  responsibleUsers: ResponsibleUser[];
  monthName: string;
  allMonths?: boolean;
  selectedDate: string | null;
  onClearDate: () => void;
}) {
  const utils = trpc.useUtils();
  const createCall = trpc.calls.create.useMutation({
    onSuccess: async () => {
      await utils.calls.list.invalidate();
    },
  });
  const saveCampaign = trpc.birthdayCampaigns.save.useMutation({
    onSuccess: async () => {
      await utils.birthdayCampaigns.list.invalidate();
    },
  });
  const saveTemplate = trpc.messageTemplates.save.useMutation({
    onSuccess: async () => {
      await utils.messageTemplates.list.invalidate();
      setTemplateSaved(true);
      window.setTimeout(() => setTemplateSaved(false), 2200);
    },
  });
  const BIRTHDAY_FILTER_KEY = "coronel.birthdayFilter";
  const BIRTHDAY_PAGE_SIZE = 12;
  const [filter, setFilter] = useState<BirthdayFilter>(() => {
    try {
      const saved = window.localStorage.getItem(BIRTHDAY_FILTER_KEY);
      const valid: BirthdayFilter[] = [
        "hoy",
        "proximos",
        "todos",
        "dia",
        "semana",
        "mes",
        "seguimiento",
        "vencidas",
        "reintentar",
      ];
      if (saved && (valid as string[]).includes(saved)) {
        return saved as BirthdayFilter;
      }
    } catch {
      // almacenamiento bloqueado
    }
    // Lo accionable primero: hoy + próximos 7 días.
    return "proximos";
  });
  const [visibleCount, setVisibleCount] = useState(BIRTHDAY_PAGE_SIZE);
  useEffect(() => {
    try {
      window.localStorage.setItem(BIRTHDAY_FILTER_KEY, filter);
    } catch {
      // almacenamiento bloqueado
    }
  }, [filter]);
  useEffect(() => {
    setVisibleCount(BIRTHDAY_PAGE_SIZE);
  }, [filter]);
  const [query, setQuery] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [callKey, setCallKey] = useState<string | null>(null);
  const [historyKey, setHistoryKey] = useState<string | null>(null);
  const [historySection, setHistorySection] = useState<"summary" | "contacts">("summary");
  const [historyEditOpen, setHistoryEditOpen] = useState(false);
  const [historyPhone, setHistoryPhone] = useState("");
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [waRowKey, setWaRowKey] = useState<string | null>(null);
  const [waStage, setWaStage] = useState<
    "dia" | "semana" | "mes" | "seguimiento"
  >("dia");
  const [waDraft, setWaDraft] = useState("");
  const [waCopied, setWaCopied] = useState(false);
  useEffect(() => {
    if (!callKey && !historyKey && !templatesOpen && !waRowKey) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setCallKey(null);
        setHistoryKey(null);
        setTemplatesOpen(false);
        setWaRowKey(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [callKey, historyKey, templatesOpen, waRowKey]);
  const [activeTemplate, setActiveTemplate] = useState("mes");
  const [templateDraft, setTemplateDraft] = useState("");
  const [templateSaved, setTemplateSaved] = useState(false);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [planOpen, setPlanOpen] = useState(false);

  const campaignByKey = useMemo(
    () => new Map(campaigns.map(campaign => [campaign.clientKey, campaign])),
    [campaigns]
  );
  const templateByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const template of templates) map.set(template.key, template.body);
    for (const [key, body] of Object.entries(FALLBACK_TEMPLATES)) {
      if (!map.has(key)) map.set(key, body);
    }
    return map;
  }, [templates]);

  const todayStart = useMemo(() => {
    const date = new Date();
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }, []);

  const rows = useMemo(
    () =>
      items.map(item => {
        const key = clientKeyOf(item.record);
        const campaign = campaignByKey.get(key);
        const clientLogs = logs.filter(log => log.clientKey === key);
        const progress = campaign?.progressStatus ?? "pending";
        const contacted =
          progress === "contacted" || progress === "accepted" || progress === "redeemed";
        const accepted = progress === "accepted" || progress === "redeemed";
        const redeemed = progress === "redeemed";
        const noanswer = progress === "noanswer";
        const attempts = clientLogs.filter(log =>
          normalizeText(log.outcome).includes("no contest")
        ).length;
        const callAttempts = clientLogs.length;
        const lastAttemptAt = clientLogs.reduce<Date | null>((latest, log) => {
          const date = new Date(log.callDate);
          if (Number.isNaN(date.getTime())) return latest;
          return !latest || date > latest ? date : latest;
        }, null);
        return {
          item,
          key,
          campaign,
          progress,
          horizon: birthdayHorizonOf(item.days),
          contacted,
          accepted,
          redeemed,
          noanswer,
          attempts,
          callAttempts,
          lastAttemptAt,
        };
      }),
    [items, logs, campaignByKey]
  );

  const rowsByKey = useMemo(
    () => new Map(rows.map(row => [row.key, row])),
    [rows]
  );
  const [birthdayPdfPreview, setBirthdayPdfPreview] =
    useState<ExportPreviewData | null>(null);
  const birthdayExportColumns = [
    "Cliente",
    "Cumpleaños",
    "Teléfono",
    "Promoción",
    "Estado",
    "Responsable",
    "Próxima acción",
    "Días",
  ];
  const birthdayStatusLabel = (progress: string) =>
    ({
      pending: "Sin contactar",
      contacted: "Ya saludado",
      accepted: "Aceptó promo",
      redeemed: "Usó promo",
      rejected: "No vino",
      noanswer: "No contestó",
    })[progress] || progress;
  const birthdayExportRows = rows.map(row => [
    row.item.record.clientName || "Sin nombre",
    row.item.record.birthday || "",
    row.campaign?.phone || row.item.record.phone || "",
    promoteFor(row),
    birthdayStatusLabel(row.progress),
    row.campaign?.responsible || "Cajera",
    toDateInputValue(row.campaign?.nextActionAt) || "Sin fecha",
    daysLabel(row.item.days),
  ]);
  const exportBirthdays = () =>
    downloadGenericCsv(
      `cumpleanos-coronel-${new Date().toISOString().slice(0, 10)}.csv`,
      birthdayExportColumns,
      birthdayExportRows
    );
  const exportBirthdaysPdf = () =>
    setBirthdayPdfPreview({
      title: "Cumpleaños Coronel",
      subtitle: `${rows.length} clientes · ${monthName}`,
      columns: birthdayExportColumns,
      rows: birthdayExportRows,
      dates: rows.map(row => row.item.target),
      filename: `cumpleanos-coronel-${new Date().toISOString().slice(0, 10)}.pdf`,
    });

  const nextActionDateOf = (campaign?: BirthdayCampaign) =>
    campaign?.nextActionAt ? new Date(campaign.nextActionAt) : null;
  const isOverdueRow = (row: (typeof rows)[number]) => {
    const next = nextActionDateOf(row.campaign);
    return Boolean(next && next < todayStart && !row.redeemed && row.item.days >= 0);
  };
  const isRetryRow = (row: (typeof rows)[number]) =>
    row.attempts > 0 && !row.redeemed;

  const counts = useMemo(
    () => ({
      todos: rows.length,
      hoy: rows.filter(row => row.item.days === 0).length,
      proximos: rows.filter(row => row.item.days >= 0 && row.item.days <= 7)
        .length,
      dia: rows.filter(row => row.horizon === "dia").length,
      semana: rows.filter(row => row.horizon === "semana").length,
      mes: rows.filter(row => row.horizon === "mes").length,
      seguimiento: rows.filter(row => row.horizon === "seguimiento").length,
      vencidas: rows.filter(isOverdueRow).length,
      reintentar: rows.filter(isRetryRow).length,
    }),
    [rows]
  );

  const todayCount = rows.filter(row => row.item.days === 0).length;
  const contactedCount = rows.filter(row => row.contacted).length;
  const redeemedCount = rows.filter(row => row.redeemed).length;
  const pendingCount = rows.filter(row => !row.contacted).length;
  const todayPendingRows = rows.filter(
    row => row.item.days === 0 && !row.contacted
  );
  const weekPendingRows = rows.filter(
    row => row.item.days >= 0 && row.item.days <= 7 && !row.contacted
  );
  const waitingVisitRows = rows.filter(
    row => row.contacted && !row.redeemed && row.progress !== "rejected"
  );
  const scrollToWorkspace = () =>
    document
      .getElementById("bw-workspace")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  const mainFocus =
    todayPendingRows.length > 0
      ? {
          tone: "alerta",
          text: `Felicita hoy a ${todayPendingRows
            .slice(0, 2)
            .map(r => r.item.record.clientName || "un cliente")
            .join(" y ")}${todayPendingRows.length > 2 ? ` (+${todayPendingRows.length - 2})` : ""} por WhatsApp`,
          action: "Ver los de hoy →",
          onAction: () => {
            setFilter("hoy");
            setOnlyPending(true);
            scrollToWorkspace();
          },
        }
      : weekPendingRows.length > 0
        ? {
            tone: "ambar",
            text: `${plural(weekPendingRows.length, "cliente espera", "clientes esperan")} su saludo esta semana`,
            action: "Ver esta semana →",
            onAction: () => {
              setFilter("proximos");
              setOnlyPending(true);
              scrollToWorkspace();
            },
          }
        : waitingVisitRows.length > 0
          ? {
              tone: "verde",
              text: `${plural(waitingVisitRows.length, "cliente saludado", "clientes saludados")} por visitar · marca “Usó su promo” al llegar`,
              action: "Ver saludados →",
              onAction: () => {
                setFilter("todos");
                setOnlyPending(false);
                scrollToWorkspace();
              },
            }
          : {
              tone: "verde",
              text: "Agenda de cumpleaños al día esta semana.",
              action: null,
              onAction: null,
            };

  const weekDays = useMemo(() => {
    const day = todayStart.getDay();
    const mondayOffset = day === 0 ? -6 : 1 - day;
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(todayStart);
      date.setDate(date.getDate() + mondayOffset + index);
      const iso = toDateInputValue(date);
      const count = rows.filter(
        row => toDateInputValue(row.item.target) === iso
      ).length;
      return {
        iso,
        label: date.toLocaleDateString("es-PE", { weekday: "short" }),
        day: date.getDate(),
        isToday: iso === toDateInputValue(todayStart),
        count,
      };
    });
  }, [rows, todayStart]);
  const weekCount = weekDays.reduce((total, day) => total + day.count, 0);

  const overdueCount = counts.vencidas;

  const filteredRows = rows.filter(row => {
    if (filter === "vencidas") {
      if (!isOverdueRow(row)) return false;
    } else if (filter === "reintentar") {
      if (!isRetryRow(row)) return false;
    } else if (filter === "hoy") {
      if (row.item.days !== 0) return false;
    } else if (filter === "proximos") {
      if (row.item.days < 0 || row.item.days > 7) return false;
    } else if (filter !== "todos" && row.horizon !== filter) {
      return false;
    }
    if (onlyPending && row.contacted) return false;
    if (selectedDate) {
      if (toDateInputValue(row.item.target) !== selectedDate) return false;
    }
    const search = normalizeText(query.trim());
    if (search) {
      const haystack = normalizeText(
        `${row.item.record.clientName} ${row.item.record.phone} ${
          row.campaign?.promotion || row.item.promotion
        }`
      );
      if (!haystack.includes(search)) return false;
    }
    return true;
  });

  // Ordenados por urgencia para poder cortar la lista sin perder lo importante.
  const sortedFiltered = useMemo(() => {
    const order = BIRTHDAY_HORIZONS.map(horizon => horizon.key);
    return [...filteredRows].sort((a, b) => {
      const diff = order.indexOf(a.horizon) - order.indexOf(b.horizon);
      return diff !== 0 ? diff : a.item.days - b.item.days;
    });
  }, [filteredRows]);

  const visibleRows = sortedFiltered.slice(0, visibleCount);
  const remainingRows = Math.max(sortedFiltered.length - visibleRows.length, 0);

  const groups = BIRTHDAY_HORIZONS.map(horizon => ({
    ...horizon,
    rows: visibleRows.filter(row => row.horizon === horizon.key),
  })).filter(group => group.rows.length > 0);

  const selectedDateText = selectedDate
    ? new Date(`${selectedDate}T00:00:00`).toLocaleDateString("es-PE", {
        day: "numeric",
        month: "long",
      })
    : "";

  function promoteFor(row: (typeof rows)[number]) {
    return row.campaign?.promotion || row.item.promotion;
  }

  const templateFor = (row: (typeof rows)[number]) =>
    templateByKey.get(BIRTHDAY_TEMPLATE_KEYS[row.horizon]) ??
    FALLBACK_TEMPLATES[row.horizon];

  const fillTemplateForRow = (
    row: (typeof rows)[number],
    stageKey?: "dia" | "semana" | "mes" | "seguimiento"
  ) => {
    const item = row.item;
    const name = (item.record.clientName || "").trim().split(/\s+/)[0] || "amigo";
    const date = item.target.toLocaleDateString("es-PE", {
      day: "numeric",
      month: "long",
    });
    const rawTemplate = stageKey
      ? templateByKey.get(stageKey) || FALLBACK_TEMPLATES[stageKey]
      : templateFor(row);
    return renderBirthdayTemplate(rawTemplate, {
      name,
      date,
      promotion: promoteFor(row),
      dish: item.profile?.dish || "tu plato favorito",
    });
  };

  const messageFor = (row: (typeof rows)[number]) => fillTemplateForRow(row);

  const openWaComposer = (row: (typeof rows)[number]) => {
    const stage = (
      row.horizon === "dia" ||
      row.horizon === "semana" ||
      row.horizon === "mes" ||
      row.horizon === "seguimiento"
        ? row.horizon
        : "dia"
    ) as "dia" | "semana" | "mes" | "seguimiento";
    setWaStage(stage);
    setWaDraft(fillTemplateForRow(row, stage));
    setWaCopied(false);
    setWaRowKey(row.key);
  };

  const persist = (
    row: (typeof rows)[number],
    patch: Partial<{
      promotion: string;
      responsible: string;
      nextActionAt: string | null;
      nextActionLabel: string;
      familyName: string;
      familyBirthday: string;
      noRedeemReason: string;
      notes: string;
      channel: CampaignChannel;
      progressStatus: "pending" | "contacted" | "accepted" | "redeemed" | "rejected" | "noanswer";
    }>
  ) => {
    const campaign = row.campaign;
    saveCampaign.mutate(
      {
        clientKey: row.key,
        clientName:
          row.item.record.clientName ||
          row.item.profile?.name ||
          "Cliente sin nombre",
        phone: row.item.record.phone || row.item.profile?.phone || undefined,
        stage: campaign?.stage ?? stageForDays(row.item.days),
        channel: patch.channel ?? campaign?.channel ?? "whatsapp",
        progressStatus: patch.progressStatus ?? campaign?.progressStatus ?? "pending",
        promotion: patch.promotion ?? campaign?.promotion ?? row.item.promotion,
        responsible: patch.responsible ?? campaign?.responsible ?? "Cajera",
        nextActionAt:
          patch.nextActionAt !== undefined
            ? patch.nextActionAt
            : campaign?.nextActionAt
              ? new Date(campaign.nextActionAt).toISOString()
              : null,
        nextActionLabel:
          patch.nextActionLabel ?? campaign?.nextActionLabel ?? undefined,
        familyName: patch.familyName ?? campaign?.familyName ?? undefined,
        familyBirthday:
          patch.familyBirthday ?? campaign?.familyBirthday ?? undefined,
        noRedeemReason:
          patch.noRedeemReason ?? campaign?.noRedeemReason ?? undefined,
        notes: patch.notes !== undefined ? patch.notes : campaign?.notes ?? undefined,
      },
      {
        onSuccess: () => {
          setSavedKey(row.key);
          window.setTimeout(() => setSavedKey(null), 1800);
        },
      }
    );
  };

  const registerCall = (
    row: (typeof rows)[number],
    status: "contacted" | "accepted" | "redeemed" | "rejected" | "noanswer"
  ) => {
    const item = row.item;
    // Volver a pulsar el estado activo lo desmarca y regresa a "pendiente".
    if (row.progress === status) {
      persist(row, {
        progressStatus: "pending",
        ...(status === "noanswer"
          ? { nextActionAt: null, nextActionLabel: "" }
          : {}),
        ...(status === "rejected" ? { noRedeemReason: "" } : {}),
      });
      return;
    }
    const clearingRetry =
      status !== "noanswer" && row.campaign?.nextActionLabel === "Reintentar llamada";
    const reason =
      status === "rejected"
        ? window.prompt(
            "Motivo (precio, distancia, no vino, otro):",
            "No vino"
          ) || "No especificado"
        : undefined;
    createCall.mutate({
      clientKey: row.key,
      clientName:
        item.record.clientName || item.profile?.name || "Cliente sin nombre",
      phone: item.record.phone || item.profile?.phone || undefined,
      outcome:
        status === "contacted"
          ? "Contactado"
          : status === "accepted"
            ? "Promoción aceptada"
            : status === "redeemed"
              ? "Promoción redimida"
              : status === "rejected"
                ? "No redimido"
                : "No contestó",
      promotion: promoteFor(row),
      promotionRedeemed: status === "redeemed",
      campaignStage: stageForDays(item.days),
      campaignChannel: "whatsapp",
      recoveryResult:
        status === "redeemed"
          ? "Promoción redimida"
          : status === "accepted"
            ? "Promoción aceptada"
            : status === "rejected"
              ? `No redimido: ${reason}`
              : status === "noanswer"
                ? "No contestó"
                : "Por cumpleaños",
      notes:
        status === "noanswer"
          ? "No contestó · reintentar seguimiento"
          : reason
            ? `Motivo: ${reason}`
            : `Mensaje: ${messageFor(row)}`,
    });
    if (status === "rejected" && reason) {
      persist(row, {
        noRedeemReason: reason,
        progressStatus: "rejected",
        ...(clearingRetry
          ? { nextActionAt: null, nextActionLabel: "" }
          : {}),
      });
    } else if (status === "noanswer") {
      persist(row, {
        progressStatus: "noanswer",
        nextActionAt: dateInputToIso(offsetDateInput(1)),
        nextActionLabel: "Reintentar llamada",
      });
    } else {
      persist(row, {
        progressStatus: status,
        ...(clearingRetry
          ? { nextActionAt: null, nextActionLabel: "" }
          : {}),
      });
    }
    setSavedKey(row.key);
    window.setTimeout(() => setSavedKey(null), 1800);
  };

  const setStatus = (
    row: (typeof rows)[number],
    value:
      | "pending"
      | "contacted"
      | "accepted"
      | "redeemed"
      | "rejected"
      | "noanswer"
  ) => {
    if (value === "pending") {
      persist(row, { progressStatus: "pending" });
      return;
    }
    registerCall(row, value);
  };

  const copyMessage = async (row: (typeof rows)[number]) => {
    try {
      await navigator.clipboard.writeText(messageFor(row));
      setCopiedKey(row.key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      window.prompt("Copia el mensaje:", messageFor(row));
    }
  };

  const openTemplates = () => {
    const first = templates.find(item => item.key === "mes");
    setActiveTemplate("mes");
    setTemplateDraft(first?.body ?? FALLBACK_TEMPLATES.mes);
    setTemplatesOpen(true);
  };

  const switchTemplate = (key: string) => {
    setActiveTemplate(key);
    const found = templates.find(item => item.key === key);
    setTemplateDraft(found?.body ?? FALLBACK_TEMPLATES[key] ?? "");
  };

  const callRow = callKey ? rowsByKey.get(callKey) : undefined;
  const historyRow = historyKey ? rowsByKey.get(historyKey) : undefined;

  useEffect(() => {
    if (!historyKey || historySection !== "contacts") return;
    const target = document.getElementById("bw-history-contacts");
    if (target) target.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [historyKey, historySection]);
  const historyRecords = historyRow
    ? records.filter(item => clientKeyOf(item) === historyRow.key)
    : [];
  const historyLogs = historyRow
    ? logs.filter(log => log.clientKey === historyRow.key)
    : [];
  const historyDisplayPhone =
    historyRow?.campaign?.phone || historyRow?.item.record.phone || "";
  const resetHistoryContact = () => {
    if (!historyRow) return;
    const confirmed = window.confirm(
      `¿Marcar a ${historyRow.item.record.clientName || "este cliente"} como “Sin contactar”? El historial de visitas y llamadas se conserva.`
    );
    if (!confirmed) return;
    const campaign = historyRow.campaign;
    saveCampaign.mutate({
      clientKey: historyRow.key,
      clientName: historyRow.item.record.clientName || "Cliente",
      phone: historyDisplayPhone,
      stage: campaign?.stage ?? "week",
      channel: campaign?.channel ?? "whatsapp",
      progressStatus: "pending",
      promotion: campaign?.promotion ?? undefined,
      responsible: campaign?.responsible ?? undefined,
      nextActionAt: null,
      nextActionLabel: campaign?.nextActionLabel ?? undefined,
      familyName: campaign?.familyName ?? undefined,
      familyBirthday: campaign?.familyBirthday ?? undefined,
      noRedeemReason: campaign?.noRedeemReason ?? undefined,
      notes: campaign?.notes ?? undefined,
    });
  };
  useEffect(() => {
    setHistoryEditOpen(false);
    setHistoryPhone(
      (historyRow?.campaign?.phone || historyRow?.item.record.phone || "").toString()
    );
  }, [historyKey]);

  const chipButton = (key: BirthdayFilter, label: string) => (
    <button
      key={key}
      className={`bw-chip ${filter === key ? "active" : ""} bw-chip-${key}`}
      onClick={() => setFilter(key)}
      aria-pressed={filter === key}
    >
      {label} <b>{counts[key]}</b>
    </button>
  );

  return (
    <>
      <section className="overview-datos" aria-label="Resumen de cumpleaños">
        <span>
          <b className={pendingCount > 0 ? "alerta" : ""}>{pendingCount}</b>{" "}
          por saludar
        </span>
        <span>
          <b>{todayCount}</b> hoy
        </span>
        <span>
          <b>{weekCount}</b> esta semana
        </span>
        <span>
          <b>{redeemedCount}</b> usaron promo
        </span>
      </section>

      <section className="bw-sec" id="bw-plan-dia">
        <div className={`bw-plan-compact ${mainFocus.tone}`}>
          <div className="bw-plan-izq">
            <span className="bw-plan-pill">PLAN DEL DÍA</span>
            <b>{mainFocus.text}</b>
          </div>
          <div className="bw-plan-der">
            {mainFocus.action && mainFocus.onAction && (
              <button
                type="button"
                className={`bw-guia-link ${mainFocus.tone}`}
                style={{ marginTop: 0, padding: 0 }}
                onClick={mainFocus.onAction}
              >
                {mainFocus.action}
              </button>
            )}
            <button
              type="button"
              className="bw-plan-toggle"
              aria-expanded={planOpen}
              onClick={() => setPlanOpen(value => !value)}
            >
              {planOpen ? "Ocultar guía" : "Ver los 3 pasos"}
            </button>
          </div>
        </div>

        {planOpen && (
          <div
            className="bw-guia-grid"
            style={{ marginTop: 12 }}
            aria-label="Qué hacer hoy con los cumpleaños"
          >
            <article
              className={`bw-guia-card ${todayPendingRows.length > 0 ? "alerta" : "verde"}`}
            >
              <span className="bw-guia-paso">01 · SALUDA A LOS DE HOY</span>
              <h4>
                {todayPendingRows.length > 0
                  ? `Felicita hoy a ${todayPendingRows
                      .slice(0, 2)
                      .map(r => r.item.record.clientName || "un cliente")
                      .join(" y ")}${todayPendingRows.length > 2 ? ` (+${todayPendingRows.length - 2})` : ""}`
                  : "Sin saludos urgentes hoy"}
              </h4>
              <p>
                {todayPendingRows.length > 0
                  ? "Mándales su saludo por WhatsApp ahora para invitarlos a celebrar en Coronel."
                  : "No hay cumpleaños pendientes para hoy. Puedes adelantar los saludos de esta semana."}
              </p>
              {todayPendingRows.length > 0 && (
                <button
                  type="button"
                  className="bw-guia-link alerta"
                  onClick={() => {
                    setFilter("hoy");
                    setOnlyPending(true);
                    scrollToWorkspace();
                  }}
                >
                  Ver los de hoy →
                </button>
              )}
            </article>

            <article
              className={`bw-guia-card ${weekPendingRows.length > 0 ? "ambar" : "verde"}`}
            >
              <span className="bw-guia-paso">02 · ASEGURA ESTA SEMANA</span>
              <h4>
                {weekPendingRows.length > 0
                  ? `${plural(weekPendingRows.length, "cliente espera", "clientes esperan")} su saludo`
                  : "Semana de cumpleaños al día"}
              </h4>
              <p>
                {weekPendingRows.length > 0
                  ? "Escríbeles con 2 a 5 días de anticipación para que separen mesa con su familia."
                  : "Todos los cumpleaños de los próximos 7 días ya fueron saludados."}
              </p>
              {weekPendingRows.length > 0 && (
                <button
                  type="button"
                  className="bw-guia-link ambar"
                  onClick={() => {
                    setFilter("proximos");
                    setOnlyPending(true);
                    scrollToWorkspace();
                  }}
                >
                  Ver esta semana →
                </button>
              )}
            </article>

            <article className="bw-guia-card verde">
              <span className="bw-guia-paso">03 · CIERRA EL CICLO EN SALÓN</span>
              <h4>
                {waitingVisitRows.length > 0
                  ? `${plural(waitingVisitRows.length, "cliente saludado", "clientes saludados")} por visitar`
                  : redeemedCount > 0
                    ? `${plural(redeemedCount, "cliente ya celebró", "clientes ya celebraron")} aquí`
                    : "Registra cada visita en 1 clic"}
              </h4>
              <p>
                {waitingVisitRows.length > 0
                  ? "Cuando vengan al local a celebrar, toca “Usó su promo” en su tarjeta para registrar la visita."
                  : "Cada vez que un cumpleañero venga por su beneficio, márcalo con “Usó su promo” para medir el retorno."}
              </p>
              {waitingVisitRows.length > 0 && (
                <button
                  type="button"
                  className="bw-guia-link"
                  onClick={() => {
                    setFilter("todos");
                    setOnlyPending(false);
                    scrollToWorkspace();
                  }}
                >
                  Ver saludados →
                </button>
              )}
            </article>
          </div>
        )}
      </section>

      <section className="panel bw-panel" id="bw-workspace">
        <div className="bw-filters bw-filters-chips">
        <div className="bw-chips">
          {chipButton("hoy", "Hoy")}
          {chipButton("proximos", "Próximos 7 días")}
          {chipButton("mes", "Resto del mes")}
          {chipButton("todos", "Todos")}
          {counts.seguimiento > 0 && chipButton("seguimiento", "Pasadas")}
          {counts.vencidas > 0 && chipButton("vencidas", "Vencidas")}
          {counts.reintentar > 0 &&
            chipButton("reintentar", "Reintentar")}
        </div>
      </div>
      <div className="bw-filters bw-filters-tools">
        <label className="bw-search">
          <Search size={14} />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Buscar cliente, teléfono o promoción…"
          />
        </label>
        <button
          className={`bw-pending-toggle ${onlyPending ? "active" : ""}`}
          onClick={() => setOnlyPending(value => !value)}
          aria-pressed={onlyPending}
        >
          Solo los que faltan
        </button>
        {selectedDate && (
          <button className="bw-clear-date" onClick={onClearDate}>
            Filtrando: {selectedDateText} · Ver todo ✕
          </button>
        )}
        <button className="bw-templates-button" onClick={openTemplates}>
          Cambiar mensaje
        </button>
        <div className="export-group birthday-export-group">
          <button onClick={exportBirthdays}>
            <Download size={14} /> CSV
          </button>
          <button onClick={exportBirthdaysPdf}>
            <FileText size={14} /> PDF
          </button>
        </div>
      </div>

      {filter === "hoy" ? (
        <div className="bw-today">
          {filteredRows.length === 0 ? (
            <div className="bw-empty">
              <Cake size={22} />
              <b>Hoy no cumple años nadie</b>
              <small>
                Revisa "Próximos 7 días" para preparar los siguientes.
              </small>
            </div>
          ) : (
            filteredRows.map(row => {
              const item = row.item;
              const rawPhone = (
                item.record.phone ||
                item.profile?.phone ||
                ""
              ).replace(/\D/g, "");
              const waNumber =
                rawPhone.length === 9 && rawPhone.startsWith("9")
                  ? `51${rawPhone}`
                  : rawPhone;
              const href = waNumber
                ? `https://wa.me/${waNumber}?text=${encodeURIComponent(messageFor(row))}`
                : "";
              const attended = row.redeemed || row.progress === "accepted";
              const skipped = row.progress === "rejected";
              return (
                <article className="bw-today-card" key={row.key}>
                  <div className="bw-today-copy">
                    <b>{item.record.clientName || "Cliente sin nombre"}</b>
                    <small>
                      {item.record.phone || "Sin teléfono"} · {promoteFor(row)}
                    </small>
                    <em>
                      {attended
                        ? "Confirmó que viene"
                        : skipped
                          ? "Avisó que no viene"
                          : row.contacted
                            ? "Ya saludado"
                            : "Pendiente de saludar"}
                    </em>
                  </div>
                  <div className="bw-today-actions">
                    {href ? (
                      <a
                        className="bw-today-wa"
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() =>
                          persist(row, { progressStatus: "contacted" })
                        }
                      >
                        <MessageSquareText size={16} /> Saludar
                      </a>
                    ) : (
                      <span className="bw-today-disabled">Sin teléfono</span>
                    )}
                    <button
                      className={`bw-today-btn ${attended ? "is-on" : ""}`}
                      onClick={() =>
                        persist(row, { progressStatus: "redeemed" })
                      }
                    >
                      Vino
                    </button>
                    <button
                      className={`bw-today-btn is-skip ${skipped ? "is-on" : ""}`}
                      onClick={() =>
                        persist(row, { progressStatus: "rejected" })
                      }
                    >
                      No vino
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      ) : groups.length === 0 ? (
        <div className="bw-empty">
          <Cake size={22} />
          <b>No hay cumpleaños para este filtro</b>
          <small>
            Cambia de etapa, limpia la búsqueda o revisa otro mes del
            calendario.
          </small>
        </div>
      ) : (
        groups.map(group => (
          <div className={`bw-group bw-group-${group.key}`} key={group.key}>
            <div className="bw-group-head">
              <span className={`bw-dot bw-dot-${group.key}`} />
              <b>{group.label}</b>
              <small>
                {group.when} · {group.hint}
              </small>
              <span className="bw-group-count">{group.rows.length}</span>
            </div>
            <div className="bw-list" id="bw-list">
              {group.rows.map(row => {
                const item = row.item;
                const campaign = row.campaign;
                const phone = (
                  item.record.phone ||
                  item.profile?.phone ||
                  ""
                ).replace(/\D/g, "");
                const whatsappNumber =
                  phone.length === 9 && phone.startsWith("9")
                    ? `51${phone}`
                    : phone;
                const whatsappHref = whatsappNumber
                  ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(messageFor(row))}`
                  : "";
                const date = item.target.toLocaleDateString("es-PE", {
                  day: "2-digit",
                  month: "short",
                });
                const expanded = expandedKey === row.key;
                const nextActionValue = toDateInputValue(campaign?.nextActionAt);
                const nextActionOverdue =
                  campaign?.nextActionAt &&
                  new Date(campaign.nextActionAt) < todayStart &&
                  row.item.days >= 0;
                const rec = row.redeemed
                  ? {
                      tone: "verde",
                      what: "Agradecer la visita y pedir reseña",
                      how: "Escríbele al día siguiente para agradecerle que celebró con Coronel e invitarlo a dejar su opinión.",
                    }
                  : row.progress === "rejected"
                    ? {
                        tone: "neutro",
                        what: "Mantener el vínculo sin presionar",
                        how: "Agradece su respuesta y déjale abierta la invitación para su próxima visita.",
                      }
                    : row.noanswer
                      ? {
                          tone: "ambar",
                          what: "Reintentar contacto en otro horario",
                          how: "Envía el saludo por WhatsApp o vuelve a llamar en horario tranquilo (3 p. m. a 5 p. m.).",
                        }
                      : row.contacted
                        ? {
                            tone: "verde",
                            what: "Confirmar mesa y registrar su visita",
                            how: "Pregúntale hora y cuántas personas vienen; cuando llegue al local, pulsa “Usó su promo”.",
                          }
                        : item.days === 0
                          ? {
                              tone: "alerta",
                              what: "Felicitar hoy mismo antes del turno",
                              how: `Mándale su saludo por WhatsApp ahora y recuérdale su ${promoteFor(row)} válido hoy.`,
                            }
                          : item.days > 0 && item.days <= 7
                            ? {
                                tone: "ambar",
                                what: "Invitar a celebrar esta semana",
                                how: `Escríbele por WhatsApp para que separe mesa con tiempo y aproveche su ${promoteFor(row)}.`,
                              }
                            : {
                                tone: "neutro",
                                what: "Anticipar su beneficio con calma",
                                how: `Envía un recordatorio amable 4 a 7 días antes de su fecha ofreciendo su ${promoteFor(row)}.`,
                              };
                return (
                  <article
                    className={`bw-card bw-card-${row.horizon} ${item.days === 0 ? "is-birthday-today" : ""} ${expanded ? "is-expanded" : ""}`}
                    key={row.key}
                  >
                    <PartyPal
                      index={palIndexFor(row.key)}
                      bright={item.days === 0}
                    />
                    <span className="bw-party-art" aria-hidden="true">
                      <svg viewBox="0 0 120 90" fill="none">
                        <path
                          d="M6 12 Q32 28 62 12 T116 14"
                          stroke="#d98a1c"
                          strokeWidth="1.6"
                          strokeDasharray="3 4"
                          opacity=".55"
                        />
                        <polygon points="22,20 29,21 25,28" fill="#e02f1b" opacity=".55" />
                        <polygon points="44,21 51,20 48,27" fill="#145c36" opacity=".6" />
                        <polygon points="68,14 75,16 71,22" fill="#d98a1c" opacity=".7" />
                        <ellipse cx="94" cy="36" rx="12" ry="15" fill="#145c36" opacity=".2" />
                        <ellipse cx="78" cy="48" rx="10" ry="12.5" fill="#e02f1b" opacity=".16" />
                        <path d="M94 51 Q91 66 96 80" stroke="#145c36" strokeWidth="1.2" opacity=".35" />
                        <path d="M78 61 Q76 72 80 84" stroke="#e02f1b" strokeWidth="1.2" opacity=".28" />
                        <circle cx="34" cy="48" r="2.2" fill="#d98a1c" opacity=".6" />
                        <circle cx="56" cy="64" r="2" fill="#145c36" opacity=".4" />
                        <circle cx="108" cy="64" r="2.4" fill="#d98a1c" opacity=".55" />
                      </svg>
                    </span>
                    <div className="bw-card-top">
                      <div className="bw-card-head-row">
                        <button
                          type="button"
                          className="bw-date"
                          onClick={() => {
                            setHistoryKey(row.key);
                            setHistorySection("summary");
                          }}
                          title="Abrir ficha del cliente"
                        >
                          <b>{date.split(" ")[0]}</b>
                          <small>{date.split(" ")[1]?.replace(".", "")}</small>
                        </button>
                        <div className="bw-main">
                        <div className="bw-title">
                          <button
                            type="button"
                            className="bw-name-link"
                            onClick={() => {
                              setHistoryKey(row.key);
                              setHistorySection("summary");
                            }}
                            title="Abrir ficha del cliente"
                          >
                            <b>
                              {item.record.clientName || "Cliente sin nombre"}
                            </b>
                          </button>
                          {item.profile &&
                            (item.profile.segment === "Fiel" ||
                              item.profile.segment === "En riesgo") && (
                              <Pill
                                tone={
                                  item.profile.segment === "Fiel"
                                    ? "green"
                                    : "orange"
                                }
                              >
                                {segmentLabelFor(item.profile.segment)}
                              </Pill>
                            )}
                          <span
                            className={`bw-days ${
                              item.days === 0
                                ? "is-today"
                                : item.days > 0 && item.days <= 3
                                  ? "is-soon"
                                  : item.days < 0
                                    ? "is-overdue"
                                    : ""
                            }`}
                          >
                            {daysLabel(item.days)}
                          </span>
                        </div>
                        <div className="bw-meta">
                          {item.record.phone || "Sin teléfono"} ·{" "}
                          {promoteFor(row)}
                          {campaign?.responsible
                            ? ` · ${campaign.responsible}`
                            : ""}
                        </div>
                        <div className={`bw-rec-box ${rec.tone}`}>
                          <div className="bw-rec-head">
                            <span>
                              <b>Qué hacer:</b> {rec.what}
                            </span>
                          </div>
                          <p className="bw-rec-how">
                            <b>Cómo:</b> {rec.how}
                          </p>
                        </div>
                        <div className="bw-card-foot">
                          <select
                            className="bw-status-select"
                            value={row.progress}
                            disabled={createCall.isPending}
                            aria-label={`Estado de ${item.record.clientName || "cliente"}`}
                            onChange={event =>
                              setStatus(
                                row,
                                event.target.value as
                                  | "pending"
                                  | "contacted"
                                  | "accepted"
                                  | "redeemed"
                                  | "rejected"
                                  | "noanswer"
                              )
                            }
                          >
                            <option value="pending">Sin contactar</option>
                            <option value="contacted">Ya saludado</option>
                            <option value="accepted">Aceptó promo</option>
                            <option value="redeemed">Usó promo</option>
                            <option value="rejected">No vino</option>
                            <option value="noanswer">No contestó</option>
                          </select>
                          {campaign?.nextActionAt && (
                            <button
                              className={`bw-next ${nextActionOverdue ? "overdue" : ""}`}
                              onClick={() => setExpandedKey(row.key)}
                              title="Editar próximo paso"
                            >
                              <Cake size={12} />{" "}
                              {new Date(campaign.nextActionAt).toLocaleDateString(
                                "es-PE",
                                { day: "2-digit", month: "short" }
                              )}
                              {nextActionOverdue ? " · vencida" : ""}
                            </button>
                          )}
                          <button
                            className="bw-history-link"
                            onClick={() => {
                              setHistoryKey(row.key);
                              setHistorySection("contacts");
                            }}
                          >
                            Historial
                            {row.callAttempts > 0 ? ` (${row.callAttempts})` : ""}
                          </button>
                        </div>
                        {campaign?.noRedeemReason && (
                          <div className="bw-reason">
                            Motivo: {campaign.noRedeemReason}
                          </div>
                        )}
                        {savedKey === row.key && (
                          <div className="bw-saved">
                            <CheckCircle2 size={13} /> Cambios guardados
                          </div>
                        )}
                        </div>
                      </div>
                      <div className="bw-actions">
                        {whatsappHref ? (
                          <button
                            type="button"
                            className="bw-action bw-action-whatsapp"
                            onClick={() => openWaComposer(row)}
                          >
                            <MessageSquareText size={13} /> WhatsApp
                          </button>
                        ) : (
                          <span className="bw-action is-disabled">
                            Sin teléfono
                          </span>
                        )}
                        {!row.contacted && (
                          <button
                            className="bw-action bw-action-quick"
                            onClick={() =>
                              persist(row, { progressStatus: "contacted" })
                            }
                            title="Marcar como saludado sin abrir nada más"
                          >
                            <CheckCircle2 size={13} /> Ya saludé
                          </button>
                        )}
                        {!row.redeemed && (
                          <button
                            type="button"
                            className="bw-action bw-action-redeem"
                            onClick={() =>
                              persist(row, { progressStatus: "redeemed" })
                            }
                            title="Marcar que el cliente ya usó su promo de cumpleaños"
                          >
                            <Sparkles size={13} /> Usó su promo
                          </button>
                        )}
                        <button
                          type="button"
                          className="bw-action"
                          onClick={() => setCallKey(row.key)}
                        >
                          <Phone size={13} /> Llamar
                        </button>
                        <button
                          type="button"
                          className="bw-action bw-action-edit"
                          onClick={() =>
                            setExpandedKey(expanded ? null : row.key)
                          }
                          aria-expanded={expanded}
                        >
                          {expanded ? "Cerrar" : "Detalles"}
                        </button>
                      </div>
                    </div>
                    {expanded && (
                      <div className="bw-edit">
                        <label>
                          <span>Promoción ofrecida</span>
                          <select
                            value={promoteFor(row)}
                            onChange={event =>
                              persist(row, { promotion: event.target.value })
                            }
                          >
                            {promotions.map(promotion => (
                              <option
                                key={promotion.id}
                                value={promotion.name}
                              >
                                {promotion.name}
                              </option>
                            ))}
                            {!promotions.some(
                              promotion =>
                                promotion.name === promoteFor(row)
                            ) && (
                              <option value={promoteFor(row)}>
                                {promoteFor(row)}
                              </option>
                            )}
                          </select>
                        </label>
                        <label>
                          <span>Responsable</span>
                          {(() => {
                            const currentResp = campaign?.responsible ?? "";
                            const activeResp = responsibleUsers.filter(
                              u => u.active
                            );
                            const hasCurrent = activeResp.some(
                              u => (u.name || u.email) === currentResp
                            );
                            return (
                              <select
                                value={currentResp}
                                onChange={event =>
                                  persist(row, {
                                    responsible: event.target.value,
                                  })
                                }
                              >
                                <option value="">Sin encargado</option>
                                {activeResp.map(user => {
                                  const label =
                                    user.name ||
                                    user.email ||
                                    `Usuario ${user.id}`;
                                  return (
                                    <option key={user.id} value={label}>
                                      {label}
                                    </option>
                                  );
                                })}
                                {!hasCurrent && currentResp && (
                                  <option value={currentResp}>
                                    {currentResp}
                                  </option>
                                )}
                              </select>
                            );
                          })()}
                        </label>
                        <label>
                          <span>Próxima acción</span>
                          <DatePickerField
                            value={nextActionValue}
                            onChange={value =>
                              persist(row, {
                                nextActionAt: dateInputToIso(value),
                              })
                            }
                            ariaLabel="Próxima acción"
                          />
                          <span className="bw-quick-dates">
                            {[1, 3, 7, 14].map(days => (
                              <button
                                key={days}
                                type="button"
                                onClick={() =>
                                  persist(row, {
                                    nextActionAt: dateInputToIso(
                                      offsetDateInput(days)
                                    ),
                                  })
                                }
                              >
                                +{days}d
                              </button>
                            ))}
                          </span>
                        </label>
                        <label>
                          <span>Familiar (nombre)</span>
                          <input
                            defaultValue={campaign?.familyName ?? ""}
                            key={`fam-${row.key}-${campaign?.familyName ?? ""}`}
                            placeholder="Si está en la nota"
                            onBlur={event =>
                              persist(row, {
                                familyName: event.target.value.trim(),
                              })
                            }
                          />
                        </label>
                        <label>
                          <span>Cumpleaños familiar</span>
                          <DatePickerField
                            value={campaign?.familyBirthday ?? ""}
                            onChange={value =>
                              persist(row, { familyBirthday: value })
                            }
                            ariaLabel="Cumpleaños familiar"
                          />
                        </label>
                        <label>
                          <span>Canal</span>
                          <select
                            value={campaign?.channel ?? "whatsapp"}
                            onChange={event =>
                              persist(row, {
                                channel: event.target.value as CampaignChannel,
                              })
                            }
                          >
                            <option value="whatsapp">WhatsApp</option>
                            <option value="llamada">Llamada</option>
                            <option value="correo">Correo</option>
                            <option value="sms">SMS</option>
                          </select>
                        </label>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        ))
      )}

      {callRow && createPortal(
        <div className="bw-modal-backdrop" onClick={() => setCallKey(null)}>
          <div className="bw-modal" role="dialog" aria-modal="true" aria-label="Detalle de cumpleaños" onClick={event => event.stopPropagation()}>
            <div className="bw-modal-head">
              <h3>Llamar a {callRow.item.record.clientName || "cliente"}</h3>
              <button onClick={() => setCallKey(null)}>×</button>
            </div>
            <p className="bw-modal-phone">
              {callRow.item.record.phone || "Sin teléfono registrado"}
            </p>
            {callRow.item.record.phone && (
              <div className="bw-modal-actions">
                <a
                  className="bw-action bw-action-whatsapp"
                  href={`tel:+${callRow.item.record.phone.replace(/\D/g, "").length === 9 ? "51" : ""}${callRow.item.record.phone.replace(/\D/g, "")}`}
                >
                  <Phone size={13} /> Registrar llamada
                </a>
                <button
                  className="bw-action"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        callRow.item.record.phone || ""
                      );
                    } catch {
                      window.prompt("Número:", callRow.item.record.phone || "");
                    }
                  }}
                >
                  Copiar número
                </button>
              </div>
            )}
            <p className="bw-modal-hint">
              En computadora el enlace de llamada puede no abrir nada: copia el
              número y márcalo desde el teléfono del restaurante.
            </p>
            <div className="bw-modal-register">
              <b>Registrar resultado</b>
              <div className="bw-status">
                <button onClick={() => { registerCall(callRow, "contacted"); setCallKey(null); }}>
                  ✓ Contactado
                </button>
                <button onClick={() => { registerCall(callRow, "accepted"); setCallKey(null); }}>
                  ★ Aceptó
                </button>
                <button onClick={() => { registerCall(callRow, "redeemed"); setCallKey(null); }}>
                  ● Redimió
                </button>
                <button onClick={() => { registerCall(callRow, "rejected"); setCallKey(null); }}>
                  ✕ No redimió
                </button>
                <button onClick={() => { registerCall(callRow, "noanswer"); setCallKey(null); }}>
                  ☎ No contestó · reintentar mañana
                </button>
              </div>
            </div>
          </div>
        </div>
        ,
        document.body
      )}

      {historyRow &&
        createPortal(
        <div className="client-sheet-backdrop" onClick={() => setHistoryKey(null)}>
          <aside
            className="client-sheet birthday-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={`Ficha de cumpleaños de ${historyRow.item.record.clientName || "cliente"}`}
            onClick={event => event.stopPropagation()}
          >
            <div className="client-sheet-head">
              <div>
                <p className="eyebrow">FICHA DEL CUMPLEAÑOS</p>
                <h3>{historyRow.item.record.clientName || "Cliente"}</h3>
              </div>
              <button
                className="icon-button"
                onClick={() => setHistoryKey(null)}
                aria-label="Cerrar ficha"
              >
                <X size={17} />
              </button>
            </div>

            <div className="client-sheet-info birthday-sheet-info">
              <div>
                <small>TELÉFONO</small>
                <b>
                  {historyDisplayPhone ? (
                    <a
                      className="client-contact-link"
                      href={`tel:${historyDisplayPhone.replace(/[^\d+]/g, "")}`}
                    >
                      {historyDisplayPhone}
                    </a>
                  ) : (
                    "Sin teléfono"
                  )}
                </b>
              </div>
              <div>
                <small>CUMPLEAÑOS</small>
                <b>{historyRow.item.record.birthday || "Sin fecha"}</b>
              </div>
              <div>
                <small>SEGMENTO</small>
                <b className={historyRow.item.profile?.segment === "En riesgo" ? "segment-risk" : ""}>
                  {historyRow.item.profile?.segment || "Sin grupo"}
                </b>
              </div>
              <div>
                <small>PLATO FAVORITO</small>
                <b>{historyRow.item.profile?.dish || "Sin dato"}</b>
              </div>
              <div>
                <small>PROMOCIÓN</small>
                <b>{promoteFor(historyRow)}</b>
              </div>
              <div>
                <small>RESPONSABLE</small>
                <b>{historyRow.campaign?.responsible || "Cajera"}</b>
              </div>
              <div>
                <small>PRÓXIMA ACCIÓN</small>
                <b>{toDateInputValue(historyRow.campaign?.nextActionAt) || "Sin fecha"}</b>
              </div>
              <div>
                <small>FAMILIARES</small>
                <b>
                  {historyRow.campaign?.familyName
                    ? `${historyRow.campaign.familyName}${historyRow.campaign.familyBirthday ? ` · ${historyRow.campaign.familyBirthday}` : ""}`
                    : "Sin dato"}
                </b>
              </div>
              <div>
                <small>ÚLTIMA ACTUALIZACIÓN</small>
                <b>
                  {historyRow.campaign?.updatedAt
                    ? formatDateTime(historyRow.campaign.updatedAt)
                    : "Sin actualizar"}
                </b>
              </div>
            </div>

            <div className="client-sheet-actions birthday-actions">
              {historyDisplayPhone && (
                <a
                  className="btn-borde"
                  href={`tel:${historyDisplayPhone.replace(/[^\d+]/g, "")}`}
                >
                  <Phone size={14} /> Llamar
                </a>
              )}
              {historyDisplayPhone && (
                <a
                  className="btn-borde whatsapp-action"
                  href={`https://wa.me/${
                    historyDisplayPhone.replace(/\D/g, "").length === 9 &&
                    historyDisplayPhone.replace(/\D/g, "").startsWith("9")
                      ? `51${historyDisplayPhone.replace(/\D/g, "")}`
                      : historyDisplayPhone.replace(/\D/g, "")
                  }`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageSquareText size={14} /> WhatsApp
                </a>
              )}
            </div>
            <div className="client-sheet-head-actions">
              {historyRow.campaign?.progressStatus &&
                historyRow.campaign.progressStatus !== "pending" && (
                  <button
                    className="btn-borde contact-reset-button"
                    onClick={resetHistoryContact}
                  >
                    Marcar sin contactar
                  </button>
                )}
              <button
                className="btn-borde client-edit-trigger"
                onClick={() => setHistoryEditOpen(value => !value)}
              >
                <Settings2 size={14} /> Editar datos
              </button>
            </div>

            {historyEditOpen && (
              <form
                className="client-edit-form"
                onSubmit={event => {
                  event.preventDefault();
                  if (!historyRow) return;
                  const campaign = historyRow.campaign;
                  saveCampaign.mutate({
                    clientKey: historyRow.key,
                    clientName: historyRow.item.record.clientName || "Cliente",
                    phone: historyPhone,
                    stage: campaign?.stage ?? "week",
                    channel: campaign?.channel ?? "whatsapp",
                    progressStatus: campaign?.progressStatus ?? "pending",
                    promotion: campaign?.promotion ?? undefined,
                    responsible: campaign?.responsible ?? undefined,
                    nextActionAt: campaign?.nextActionAt
                      ? new Date(campaign.nextActionAt).toISOString()
                      : null,
                    nextActionLabel: campaign?.nextActionLabel ?? undefined,
                    familyName: campaign?.familyName ?? undefined,
                    familyBirthday: campaign?.familyBirthday ?? undefined,
                    noRedeemReason: campaign?.noRedeemReason ?? undefined,
                    notes: campaign?.notes ?? undefined,
                  });
                  setHistoryEditOpen(false);
                }}
              >
                <label>
                  Teléfono
                  <input
                    type="tel"
                    value={historyPhone}
                    onChange={event => setHistoryPhone(event.target.value)}
                    placeholder="Número de contacto"
                  />
                </label>
                <div className="client-edit-form-actions">
                  <button className="btn-rojo" type="submit" disabled={saveCampaign.isPending}>
                    {saveCampaign.isPending ? "Guardando…" : "Guardar cambios"}
                  </button>
                  <button
                    type="button"
                    className="btn-borde"
                    onClick={() => setHistoryEditOpen(false)}
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}

            <div className="client-sheet-signal">
              <span className="eyebrow">CÓMO LLEGÓ</span>
              <p>{clientSignal({ quality: historyRow.item.record.quality, comment: historyRow.item.record.comment })}</p>
            </div>

            <div className="client-sheet-history">
              <div className="client-sheet-section-head">
                <span className="eyebrow">ÚLTIMAS VISITAS</span>
                <Pill tone="neutral">{historyRecords.length}</Pill>
              </div>
              {historyRecords.length ? (
                historyRecords.slice(0, 6).map(record => (
                  <div className="client-sheet-visit" key={`${record.id}-${record.timestamp}`}>
                    <span className={`visit-quality ${clean(record.quality)}`}>
                      {record.quality || "Sin calificar"}
                    </span>
                    <span>
                      <b>{record.dish || "Sin plato registrado"}</b>
                      <small>{formatDate(record.timestamp)} · {record.registeredBy || "Sin mesero"}</small>
                      {record.comment && <em>{record.comment}</em>}
                    </span>
                  </div>
                ))
              ) : (
                <Empty text="Sin visitas registradas." />
              )}
            </div>

            <div className="client-sheet-history" id="bw-history-contacts">
              <div className="client-sheet-section-head">
                <span className="eyebrow">CONTACTOS</span>
                <Pill tone="neutral">{historyLogs.length}</Pill>
              </div>
              {historyLogs.length ? (
                historyLogs.slice(0, 6).map(log => (
                  <div className="client-sheet-visit" key={log.id}>
                    <span className="visit-quality">
                      {new Date(log.callDate).toLocaleDateString("es-PE")}
                    </span>
                    <span>
                      <b>{log.outcome}</b>
                      <small>{log.recoveryResult || log.notes || "Sin detalle"}</small>
                    </span>
                  </div>
                ))
              ) : (
                <Empty text="Sin contactos registrados." />
              )}
            </div>

            <div className="client-sheet-footer">
              <small>La ficha se cierra sin salir de esta pantalla.</small>
              <button className="btn-borde" onClick={() => setHistoryKey(null)}>
                Cerrar
              </button>
            </div>
          </aside>
        </div>,
        document.body
      )}

      {waRowKey &&
        (() => {
          const waRow = rowsByKey.get(waRowKey);
          if (!waRow) return null;
          const rawPhone = (
            waRow.item.record.phone ||
            waRow.item.profile?.phone ||
            ""
          ).replace(/\D/g, "");
          const waNum =
            rawPhone.length === 9 && rawPhone.startsWith("9")
              ? `51${rawPhone}`
              : rawPhone;
          const waLink = waNum
            ? `https://wa.me/${waNum}?text=${encodeURIComponent(waDraft)}`
            : "";
          return createPortal(
            <div
              className="bw-modal-backdrop"
              onClick={() => setWaRowKey(null)}
            >
              <div
                className="bw-modal bw-modal-wide"
                role="dialog"
                aria-modal="true"
                aria-label={`Enviar WhatsApp a ${waRow.item.record.clientName || "cliente"}`}
                onClick={event => event.stopPropagation()}
              >
                <div className="bw-modal-head">
                  <div>
                    <h3>
                      Mensaje para{" "}
                      {waRow.item.record.clientName || "este cliente"}
                    </h3>
                    <p className="bw-wa-client-meta">
                      {waRow.item.record.phone || "Sin teléfono"} ·{" "}
                      {promoteFor(waRow)} · {daysLabel(waRow.item.days)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setWaRowKey(null)}
                    aria-label="Cerrar"
                  >
                    ×
                  </button>
                </div>
                <p className="bw-modal-hint" style={{ marginTop: 8 }}>
                  Elige el momento del cliente o ajusta el texto antes de abrir
                  WhatsApp.
                </p>
                <div className="bw-playbook-tabs">
                  {([
                    ["dia", "El mismo día (0–3 d)"],
                    ["semana", "Esta semana (4–7 d)"],
                    ["mes", "Con anticipación (8–30 d)"],
                    ["seguimiento", "Después del cumple"],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={waStage === key ? "active" : ""}
                      onClick={() => {
                        setWaStage(key);
                        setWaDraft(fillTemplateForRow(waRow, key));
                        setWaCopied(false);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <textarea
                  className="bw-template-textarea"
                  value={waDraft}
                  onChange={event => setWaDraft(event.target.value)}
                  rows={5}
                />
                <div className="bw-modal-actions">
                  {waLink && (
                    <a
                      className="bw-action bw-action-whatsapp"
                      href={waLink}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => {
                        if (!waRow.contacted) {
                          persist(waRow, { progressStatus: "contacted" });
                        }
                        setWaRowKey(null);
                      }}
                    >
                      <MessageSquareText size={14} /> Enviar por WhatsApp
                    </a>
                  )}
                  <button
                    type="button"
                    className="bw-action"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(waDraft);
                        setWaCopied(true);
                        window.setTimeout(() => setWaCopied(false), 2000);
                      } catch {
                        window.prompt("Copia el mensaje:", waDraft);
                      }
                    }}
                  >
                    {waCopied ? "Copiado" : "Copiar mensaje"}
                  </button>
                  <button
                    type="button"
                    className="bw-action"
                    onClick={() => setWaRowKey(null)}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </div>,
            document.body
          );
        })()}

      {templatesOpen && createPortal(
        <div className="bw-modal-backdrop" onClick={() => setTemplatesOpen(false)}>
          <div className="bw-modal bw-modal-wide" role="dialog" aria-modal="true" aria-label="Mensajes de WhatsApp" onClick={event => event.stopPropagation()}>
            <div className="bw-modal-head">
              <div>
                <h3>Qué mensaje enviar en cada momento</h3>
                <p className="bw-modal-hint" style={{ marginTop: 4 }}>
                  Elige el momento y edita el texto. Al pulsar WhatsApp en cualquier tarjeta, los datos del cliente se llenan solos.
                </p>
              </div>
              <button onClick={() => setTemplatesOpen(false)} aria-label="Cerrar">×</button>
            </div>
            <div className="bw-playbook-tabs">
              {([
                ["dia", "El mismo día (0–3 d)"],
                ["semana", "Esta semana (4–7 d)"],
                ["mes", "Con anticipación (8–30 d)"],
                ["seguimiento", "Después del cumple"],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={activeTemplate === key ? "active" : ""}
                  onClick={() => switchTemplate(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="bw-tpl-context">
              {activeTemplate === "dia"
                ? "Cuándo se usa: cuando el cliente cumple hoy o en los próximos 3 días."
                : activeTemplate === "semana"
                  ? "Cuándo se usa: 4 a 7 días antes, ideal para invitarlo a reservar mesa."
                  : activeTemplate === "mes"
                    ? "Cuándo se usa: con semanas de anticipación para recordarle su beneficio."
                    : "Cuándo se usa: si ya pasó la fecha para agradecer o invitarlo esta semana."}
            </p>
            <div className="bw-tpl-vars" aria-label="Insertar dato automático">
              <span>Insertar dato automático:</span>
              {([
                ["{nombre}", "+ Nombre"],
                ["{fecha}", "+ Fecha"],
                ["{beneficio}", "+ Promo"],
                ["{plato}", "+ Plato favorito"],
              ] as const).map(([token, label]) => (
                <button
                  key={token}
                  type="button"
                  onClick={() =>
                    setTemplateDraft(current =>
                      current.endsWith(" ") || !current
                        ? `${current}${token}`
                        : `${current} ${token}`
                    )
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            <textarea
              className="bw-template-textarea"
              value={templateDraft}
              onChange={event => setTemplateDraft(event.target.value)}
              rows={5}
            />
            <div className="bw-tpl-preview">
              <small>VISTA PREVIA EN WHATSAPP (EJEMPLO REAL)</small>
              <p>
                {templateDraft
                  .replace(/\{nombre\}/gi, "María Ríos")
                  .replace(/\{fecha\}/gi, "17 de diciembre")
                  .replace(/\{beneficio\}/gi, "Premio de cumpleaños")
                  .replace(/\{plato\}/gi, "1/2 Pollo a la brasa") ||
                  "Escribe un mensaje arriba para ver cómo le llega al cliente."}
              </p>
            </div>
            <div className="bw-modal-actions">
              <button
                className="bw-action bw-action-whatsapp"
                onClick={() =>
                  saveTemplate.mutate({
                    key: activeTemplate as "mes" | "semana" | "dia" | "seguimiento",
                    body: templateDraft,
                  })
                }
                disabled={saveTemplate.isPending}
              >
                {saveTemplate.isPending ? "Guardando…" : "Guardar mensaje"}
              </button>
              {templateSaved && <span className="bw-saved">Guardado</span>}
            </div>
          </div>
        </div>
        ,
        document.body
      )}

      {birthdayPdfPreview && (
        <ExportPreviewModal
          data={birthdayPdfPreview}
          onClose={() => setBirthdayPdfPreview(null)}
        />
      )}
      {remainingRows > 0 && (
        <div className="bw-more">
          <button
            className="bw-more-button"
            onClick={() => setVisibleCount(count => count + BIRTHDAY_PAGE_SIZE)}
          >
            Ver más cumpleaños ({remainingRows} restantes)
          </button>
          <button
            className="bw-more-all"
            onClick={() => setVisibleCount(sortedFiltered.length)}
          >
            Ver todos
          </button>
        </div>
      )}
      <div className="bw-footer">
        <small>
          Responsable sugerido: <b>cajera</b> en horario de baja demanda.
          WhatsApp ya lleva el mensaje con nombre, fecha, beneficio y plato
          favorito.
        </small>
      </div>
      </section>
    </>
  );
}

function buildBirthdayMarketing(
  records: RecordItem[],
  profiles: ClientProfile[],
  promotions: PromotionItem[],
  monthCursor?: Date | null
) {
  const now = new Date();
  const includeAllMonths = monthCursor === null;
  const viewedMonth = monthCursor ?? now;
  const monthStart = new Date(
    viewedMonth.getFullYear(),
    viewedMonth.getMonth(),
    1
  );
  const monthEnd = new Date(
    viewedMonth.getFullYear(),
    viewedMonth.getMonth() + 1,
    0
  );
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const seen = new Set<string>();
  return records
    .map(record => {
      const birthday = parseBirthdayDate(record.birthday);
      if (!birthday) return null;
      let target = new Date(
        includeAllMonths ? now.getFullYear() : viewedMonth.getFullYear(),
        birthday.getMonth(),
        birthday.getDate()
      );
      if (includeAllMonths) {
        // En "Todos" mostramos siempre la próxima ocurrencia de cada cliente.
        if (target < todayStart) {
          target = new Date(
            now.getFullYear() + 1,
            birthday.getMonth(),
            birthday.getDate()
          );
        }
      } else if (target < monthStart || target > monthEnd) {
        return null;
      }
      const key = clientKeyOf(record);
      if (seen.has(key)) return null;
      seen.add(key);
      const profile = profiles.find(item => item.key === key);
      const days = Math.round(
        (target.getTime() - todayStart.getTime()) / 86400000
      );
      const history = records.filter(item => clientKeyOf(item) === key);
      const favoriteDish = history.reduce<Record<string, number>>(
        (acc, item) => {
          const dish = item.dish.trim();
          if (dish) acc[dish] = (acc[dish] || 0) + 1;
          return acc;
        },
        {}
      );
      const topDish = Object.entries(favoriteDish).sort(
        (a, b) => b[1] - a[1]
      )[0]?.[0];
      const birthdayPromotion = promotions.find(
        item => item.active && item.category === "cumpleanos"
      )?.name;
      const loyaltyPromotion = promotions.find(
        item => item.active && item.category === "fidelidad"
      )?.name;
      const generalPromotion = promotions.find(
        item => item.active && item.category === "general"
      )?.name;
      const promotion =
        profile?.segment === "Fiel"
          ? loyaltyPromotion ||
            birthdayPromotion ||
            generalPromotion ||
            "Premio cliente fiel"
          : birthdayPromotion || generalPromotion || "Premio de cumpleaños";
      const productHint = topDish
        ? ` Enfocar el beneficio en su preferencia: ${topDish}.`
        : "";
      const firstName =
        (record.clientName || "").trim().split(/\s+/)[0] || "amigo";
      const loyaltyPhrase =
        profile?.segment === "Fiel"
          ? " Como cliente fiel, queremos darte un detalle especial."
          : "";
      const template =
        days < 0
          ? `Hola ${firstName}, esperamos que hayas disfrutado tu cumpleaños. Aún podemos reservarte ${promotion} para tu próxima visita.${productHint}`
          : days === 0
            ? `¡Feliz cumpleaños, ${firstName}! En Restaurante Coronel queremos celebrarte con ${promotion}.${loyaltyPhrase}${productHint}`
            : days === 1
              ? `Hola ${firstName}, mañana es tu cumpleaños. Te hemos reservado ${promotion}. ¿Te gustaría usarlo en el salón o en tu próximo pedido?${productHint}`
              : days <= 3
                ? `Hola ${firstName}, tu cumpleaños se acerca. Queremos prepararte ${promotion}. Confírmanos si prefieres visitarnos o pedir por delivery.${loyaltyPhrase}${productHint}`
                : days <= 7
                  ? `Hola ${firstName}, falta menos de una semana para tu cumpleaños. Tenemos una sorpresa preparada para ti: ${promotion}. ¿Te la reservamos?${productHint}`
                  : `Registrar la oportunidad y programar el primer contacto para ofrecer ${promotion}.`;
      const plan =
        days < 0
          ? {
              label: "Seguimiento",
              text: "Agradecer y extender una segunda oportunidad.",
              tone: "past",
            }
          : days === 0
            ? {
                label: "Hoy",
                text: "Felicitar y activar la promoción con vigencia clara.",
                tone: "today",
              }
            : days <= 3
              ? {
                  label: "Preparar contacto",
                  text: "Enviar recordatorio breve y confirmar canal preferido.",
                  tone: "soon",
                }
              : days <= 7
                ? {
                    label: "Primera activación",
                    text: "Enviar felicitación anticipada sin saturar.",
                    tone: "week",
                  }
                : {
                    label: "Planificar",
                    text: "Reservar beneficio y programar comunicación.",
                    tone: "plan",
                  };
      return { record, target, days, plan, profile, promotion, template };
    })
    .filter(Boolean)
    .sort((a, b) => a!.target.getTime() - b!.target.getTime()) as {
    record: RecordItem;
    target: Date;
    days: number;
    plan: { label: string; text: string; tone: string };
    profile?: ClientProfile;
    promotion: string;
    template: string;
  }[];
}

/**
 * Guía operativa del protocolo de cumpleaños, organizada por horizonte:
 * mes (preparación), semana (expectativa y plan), día (confirmación y
 * activación) y seguimiento (agradecimiento, recuperación y medición).
 */
type BirthdayPlaybookStage = {
  key: string;
  label: string;
  when: string;
  goal: string;
  channel: string;
  steps: string[];
  example: string;
  avoid: string;
};

const BIRTHDAY_PLAYBOOK: BirthdayPlaybookStage[] = [
  {
    key: "mes",
    label: "01 · Semanas antes",
    when: "8 a 30 días antes",
    goal: "Validar teléfonos y tener claro qué beneficio se ofrecerá antes de empezar.",
    channel: "Revisión interna rápida (aún no se escribe al cliente)",
    steps: [
      "Revisa la lista del mes y completa los teléfonos que falten.",
      "Confirma cuál es el beneficio vigente (postre, descuento o cortesía).",
      "Asigna quién se encarga de saludar en horas tranquilas (ej. cajera).",
    ],
    example:
      "Agenda del mes lista: beneficios confirmados y teléfonos completos antes de escribir.",
    avoid: "No improvisar promociones el mismo día sin validar disponibilidad en cocina o barra.",
  },
  {
    key: "semana",
    label: "02 · Esta semana",
    when: "4 a 7 días antes",
    goal: "Despertar ilusión y lograr que el cliente separe mesa o planee su pedido.",
    channel: "WhatsApp (y una llamada corta si no responde en 2 días)",
    steps: [
      "Envía el mensaje amable de WhatsApp directo desde su tarjeta.",
      "Pregunta si prefiere celebrar en salón o pedir por delivery.",
      "Marca 'Ya saludado' para no repetirle el mensaje.",
    ],
    example:
      "Hola {nombre}, en Coronel ya nos estamos preparando para tu cumpleaños del {fecha}. Te espera tu {beneficio} para que celebres con nosotros. ¿Separamos mesa?",
    avoid: "No suenes a anuncio masivo: personaliza con su nombre y plato favorito.",
  },
  {
    key: "dia",
    label: "03 · El mismo día",
    when: "Hoy o en 1–3 días",
    goal: "Felicitar con calidez y asegurar que viva una gran experiencia en el local.",
    channel: "WhatsApp temprano o llamada de confirmación si ya reservó",
    steps: [
      "Envía la felicitación de cumpleaños antes del turno fuerte.",
      "Confirma hora de llegada, número de personas y si habrá torta o plato especial.",
      "Avisa al equipo de salón cuando llegue para recibirlo con detalle.",
    ],
    example:
      "¡Feliz cumpleaños, {nombre}! Hoy te espera tu {beneficio} en Coronel para celebrarlo contigo. ¿A qué hora te esperamos?",
    avoid: "No olvides decir hasta cuándo aplica su cortesía para evitar malentendidos.",
  },
  {
    key: "seguimiento",
    label: "04 · Después del cumple",
    when: "1 a 7 días después",
    goal: "Agradecer a quien vino, rescatar a quien no pudo ir y medir cuántas visitas generó.",
    channel: "WhatsApp y un clic en la tarjeta",
    steps: [
      "Si ya vino a celebrar, marca 'Usó su promo' en su tarjeta para contar la visita.",
      "Si no pudo venir, recuérdale amablemente que aún puede aprovechar la semana.",
      "Pídele su opinión en 1 minuto para fortalecer la relación.",
    ],
    example:
      "Gracias por celebrar con nosotros, {nombre}. Nos encantó atenderte. ¿Nos cuentas cómo estuvo todo?",
    avoid: "No dejes cumpleaños sin marcar su resultado final: sin ese cierre no sabes cuántos regresaron.",
  },
];

function BirthdayPlaybook() {
  const [activeStage, setActiveStage] = useState(BIRTHDAY_PLAYBOOK[0].key);
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const stage =
    BIRTHDAY_PLAYBOOK.find(item => item.key === activeStage) ?? BIRTHDAY_PLAYBOOK[0];
  const copyExample = async () => {
    try {
      await navigator.clipboard.writeText(stage.example);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copia el mensaje:", stage.example);
    }
  };
  return (
    <section className={`panel birthday-playbook ${open ? "is-open" : "is-collapsed"}`}>
      <div className="panel-head birthday-playbook-head">
        <div>
          <p className="eyebrow">PROTOCOLO DEL EQUIPO</p>
          <h3>Qué decir y hacer en cada momento</h3>
          <small className="muted">
            Guía práctica de 4 pasos para que todo el equipo salude, invite y
            registre visitas con el mismo estándar.
          </small>
        </div>
        <button
          className="bw-playbook-toggle"
          onClick={() => setOpen(value => !value)}
          aria-expanded={open}
        >
          {open ? "Ocultar protocolo" : "Ver protocolo del equipo"}
        </button>
      </div>
      {open && (
        <>
          <div className="birthday-playbook-tabs" role="tablist">
            {BIRTHDAY_PLAYBOOK.map(item => (
              <button
                key={item.key}
                role="tab"
                aria-selected={activeStage === item.key}
                className={activeStage === item.key ? "active" : ""}
                onClick={() => setActiveStage(item.key)}
              >
                <b>{item.label}</b>
                <small>{item.when}</small>
              </button>
            ))}
          </div>
          <div className="bw-pb-grid">
            <div className="bw-pb-col">
              <div className="bw-pb-meta">
                <span>
                  <b>Objetivo:</b> {stage.goal}
                </span>
                <span>
                  <b>Canal:</b> {stage.channel}
                </span>
              </div>
              <p className="eyebrow" style={{ marginTop: 14 }}>QUÉ HACER</p>
              <ul className="birthday-playbook-steps">
                {stage.steps.map(step => (
                  <li key={step}>{step}</li>
                ))}
              </ul>
              <p className="bw-pb-avoid">
                <b>Evita:</b> {stage.avoid}
              </p>
            </div>
            <div className="bw-pb-col-msg">
              <div className="bw-tpl-preview" style={{ marginTop: 0 }}>
                <small>MENSAJE LISTO PARA WHATSAPP</small>
                <p>{stage.example}</p>
              </div>
              <button
                type="button"
                className="bw-pb-copy"
                onClick={copyExample}
              >
                {copied ? "Mensaje copiado" : "Copiar mensaje"}
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function BirthdayPage({
  records,
  profiles,
  logs,
  promotions,
  campaigns,
  templates,
  responsibleUsers,
  onNavigate,
}: {
  records: RecordItem[];
  profiles: ClientProfile[];
  logs: CallLog[];
  promotions: PromotionItem[];
  campaigns: BirthdayCampaign[];
  templates: MessageTemplateItem[];
  responsibleUsers: ResponsibleUser[];
  onNavigate: (page: Page, filter?: string, focus?: OverviewFocus) => void;
}) {
  const now = new Date();
  const [calendarMonth, setCalendarMonth] = useState(
    () => new Date(now.getFullYear(), now.getMonth(), 1)
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [showCalendar, setShowCalendar] = useState(false);
  const calendarRef = useRef<HTMLElement | null>(null);

  // al abrir el calendario, se baja solo para que se vea.
  // Brave ignora el desplazamiento suave dentro de contenedores, así que se
  // mueve el scroll de forma directa: funciona igual en todos los navegadores.
  useEffect(() => {
    if (!showCalendar) return;
    const id = window.setTimeout(() => {
      const el = calendarRef.current;
      if (!el) return;
      const scroller = document.querySelector(".main-area");
      const usaContenedor =
        scroller instanceof HTMLElement &&
        scroller.scrollHeight > scroller.clientHeight + 4;
      if (usaContenedor && scroller instanceof HTMLElement) {
        const caja = scroller.getBoundingClientRect();
        const destino =
          scroller.scrollTop + el.getBoundingClientRect().top - caja.top - 10;
        scroller.scrollTop = Math.max(0, destino);
      } else {
        const destino = window.scrollY + el.getBoundingClientRect().top - 10;
        window.scrollTo(0, Math.max(0, destino));
      }
      el.classList.add("calendario-nuevo");
      window.setTimeout(() => el.classList.remove("calendario-nuevo"), 1400);
    }, 160);
    return () => window.clearTimeout(id);
  }, [showCalendar]);
  const [showAllBirthdays, setShowAllBirthdays] = useState(true);
  const items = useMemo(
    () =>
      buildBirthdayMarketing(
        records,
        profiles,
        promotions,
        showAllBirthdays ? null : calendarMonth
      ),
    [records, profiles, promotions, calendarMonth, showAllBirthdays]
  );
  const monthName = new Intl.DateTimeFormat("es-PE", {
    month: "long",
    year: "numeric",
  }).format(calendarMonth);
  const activeMonthName = showAllBirthdays ? "Todos los meses" : monthName;
  const monthLabel = monthName.charAt(0).toUpperCase() + monthName.slice(1);
  const daysInMonth = new Date(
    calendarMonth.getFullYear(),
    calendarMonth.getMonth() + 1,
    0
  ).getDate();
  const firstWeekday = (calendarMonth.getDay() + 6) % 7;
  const dateKey = (day: number) =>
    `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const itemDateKey = (item: BirthdayMarketingItem) =>
    `${item.target.getFullYear()}-${String(item.target.getMonth() + 1).padStart(2, "0")}-${String(item.target.getDate()).padStart(2, "0")}`;
  const itemsByDate = useMemo(
    () =>
      items.reduce<Record<string, BirthdayMarketingItem[]>>((acc, item) => {
        const key = itemDateKey(item);
        (acc[key] ??= []).push(item);
        return acc;
      }, {}),
    [items]
  );
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const selectedItems = selectedDate ? (itemsByDate[selectedDate] ?? []) : [];
  const calendarCells = Array.from(
    { length: firstWeekday + daysInMonth },
    (_, index) => (index < firstWeekday ? null : index - firstWeekday + 1)
  );
  const changeMonth = (offset: number) => {
    setCalendarMonth(
      current => new Date(current.getFullYear(), current.getMonth() + offset, 1)
    );
    setShowAllBirthdays(false);
    setSelectedDate(null);
  };
  const goToday = () => {
    setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedDate(null);
  };
  const campaignByKey = useMemo(() => {
    const map = new Map<string, BirthdayCampaign>();
    for (const c of campaigns) map.set(c.clientKey, c);
    return map;
  }, [campaigns]);
  const isItemContacted = (item: BirthdayMarketingItem) => {
    const status = campaignByKey.get(clientKeyOf(item.record))?.progressStatus;
    return status === "contacted" || status === "accepted" || status === "redeemed";
  };
  const todayPendingItems = items.filter(
    item => item.days === 0 && !isItemContacted(item)
  );
  const weekPendingItems = items.filter(
    item => item.days >= 0 && item.days <= 7 && !isItemContacted(item)
  );
  const todayItemsCount = items.filter(item => item.days === 0).length;
  const weekItemsCount = items.filter(
    item => item.days >= 0 && item.days <= 7
  ).length;
  const contactedTotal = items.filter(item => isItemContacted(item)).length;
  const redeemedTotal = items.filter(
    item => campaignByKey.get(clientKeyOf(item.record))?.progressStatus === "redeemed"
  ).length;
  const pendingTotal = Math.max(0, items.length - contactedTotal);
  const contactedPct = items.length
    ? Math.round((contactedTotal / items.length) * 100)
    : 0;
  const redeemedPct = items.length
    ? Math.round((redeemedTotal / items.length) * 100)
    : 0;
  return (
    <>
      <section className="bw-hero">
        <img className="bw-hero-fondo" src="/fotos/hero-cumpleanos.jpg" alt="" />
        <div className="bw-hero-caja">
          <h2>
            {todayPendingItems.length > 0 ? (
              <>
                Hoy tienes{" "}
                <span className="bw-hero-problema">
                  {plural(todayPendingItems.length, "cumpleaños", "cumpleaños")} por felicitar
                </span>{" "}
                <span className="titular-suave">
                  antes de que pase el día.
                </span>
              </>
            ) : weekPendingItems.length > 0 ? (
              <>
                Hoy estás al día.{" "}
                <span className="titular-suave">
                  Prepara{" "}
                  {weekPendingItems.length === 1
                    ? "el cumpleaños de esta semana"
                    : `los ${weekPendingItems.length} cumpleaños de esta semana`}
                  .
                </span>
              </>
            ) : (
              <>
                Tu agenda de cumpleaños{" "}
                <span className="titular-suave">
                  está al día esta semana.
                </span>
              </>
            )}
          </h2>
          <p>
            {items.length} personas tienen cumpleaños registrados (
            <b>{todayItemsCount} hoy</b> y <b>{weekItemsCount} esta semana</b>).
            Saluda por WhatsApp y marca con un clic cuando vengan a celebrar.
          </p>
          <div className="bw-hero-acciones">
            <button
              type="button"
              className="bw-cta-claro"
              onClick={() =>
                document
                  .getElementById("bw-workspace")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
            >
              Ver agenda del día
            </button>
            <button
              type="button"
              className="bw-cta-suave"
              onClick={() => {
                setShowCalendar(value => !value);
                if (!showCalendar) {
                  setShowAllBirthdays(false);
                }
              }}
            >
              {showCalendar ? "Ocultar calendario" : "Ver calendario"}
            </button>
          </div>
        </div>
        <aside className="bw-pulso-card" aria-label="Avance de cumpleaños">
          <span className="bw-pulso-eyebrow">AVANCE DE CUMPLEAÑOS</span>
          <div className="bw-pulso-top">
            <span className="bw-pulso-num num">{contactedPct}%</span>
            <span className="bw-pulso-tag">{redeemedTotal} usaron promo</span>
          </div>
          <p className="bw-pulso-sub">
            {todayItemsCount} hoy · {weekItemsCount} esta semana · {pendingTotal}{" "}
            por saludar
          </p>
          <div className="bw-pulso-barra" aria-hidden="true">
            <i className="b" style={{ width: `${contactedPct}%` }} />
            <i className="d" style={{ width: `${redeemedPct}%` }} />
          </div>
          <div className="bw-pulso-ley">
            <span>
              <i style={{ background: "#34c471" }} />
              {contactedTotal} saludados
            </span>
            <span>
              <i style={{ background: "#f2b24c" }} />
              {redeemedTotal} usaron promo
            </span>
          </div>
        </aside>
      </section>

      <div className="bw-mes-bar" role="region" aria-label="Selector de mes de cumpleaños">
        <div className="bw-mes-nav">
          <button
            type="button"
            className="bw-mes-arrow"
            onClick={() => changeMonth(-1)}
            aria-label="Mes anterior"
          >
            <ChevronLeft size={16} />
          </button>
          <b className="bw-mes-titulo">
            {showAllBirthdays ? "Todos los cumpleaños" : monthLabel}
          </b>
          <button
            type="button"
            className="bw-mes-arrow"
            onClick={() => changeMonth(1)}
            aria-label="Mes siguiente"
          >
            <ChevronRight size={16} />
          </button>
        </div>
        <div className="bw-mes-acciones">
          <button
            type="button"
            className={showAllBirthdays ? "activo" : ""}
            onClick={() => {
              setShowAllBirthdays(true);
              setSelectedDate(null);
            }}
            aria-pressed={showAllBirthdays}
          >
            Todos
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAllBirthdays(false);
              goToday();
            }}
          >
            Hoy
          </button>
          <button
            type="button"
            className={showCalendar ? "activo" : ""}
            onClick={() => {
              setShowCalendar(value => !value);
              if (!showCalendar) {
                setShowAllBirthdays(false);
              }
            }}
            aria-pressed={showCalendar}
          >
            {showCalendar ? "Ocultar calendario" : "Ver calendario"}
          </button>
        </div>
      </div>

      {showCalendar && (
        <section
          className="panel birthday-calendar-panel birthday-calendar-compact"
          ref={calendarRef}
        >
          <div className="panel-head birthday-calendar-head">
            <div>
              <p className="eyebrow">CALENDARIO DEL MES</p>
              <h3>{monthName}</h3>
              <small className="muted">
                Selecciona un día para filtrar el listado de abajo.
              </small>
            </div>
            <div className="birthday-calendar-legend">
              <span className="legend-today">Hoy</span>
              <span className="legend-birthday">Con cumpleaños</span>
              <span className="legend-selected">Seleccionado</span>
              {selectedDate && (
                <button
                  className="birthday-clear-date"
                  onClick={() => setSelectedDate(null)}
                >
                  Ver todo el mes
                </button>
              )}
            </div>
          </div>
          <div className="birthday-calendar-weekdays">
            {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map(day => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="birthday-calendar-grid">
            {calendarCells.map((day, index) => {
              if (!day)
                return (
                  <span
                    className="birthday-calendar-empty"
                    key={`empty-${index}`}
                  />
                );
              const key = dateKey(day);
              const dayItems = itemsByDate[key] ?? [];
              const isToday = key === todayKey;
              const isSelected = selectedDate === key;
              return (
                <button
                  key={key}
                  className={`birthday-calendar-day ${isToday ? "today" : ""} ${isSelected ? "selected" : ""} ${dayItems.length ? "has-birthdays" : ""}`}
                  onClick={() => setSelectedDate(isSelected ? null : key)}
                  aria-label={`${day} de ${monthName}${dayItems.length ? `, ${dayItems.length} cumpleaños` : ""}`}
                  aria-pressed={isSelected}
                >
                  <strong>{day}</strong>
                  {dayItems.length > 0 && (
                    <span className="birthday-calendar-dot" />
                  )}
                  {dayItems.length > 0 && (
                    <small>
                      {dayItems.length}{" "}
                      {dayItems.length === 1 ? "cumple" : "cumples"}
                    </small>
                  )}
                </button>
              );
            })}
          </div>
          {selectedDate && (
            <div className="birthday-selected-day">
              <Cake size={16} />
              <span>
                <b>
                  {selectedItems.length
                    ? `${selectedItems.length} cumpleaños el ${Number(selectedDate.slice(-2))} de ${monthName}`
                    : `Sin cumpleaños el ${Number(selectedDate.slice(-2))} de ${monthName}`}
                </b>
                <small>
                  {selectedItems.length
                    ? selectedItems
                        .map(
                          item =>
                            item.record.clientName || "Cliente sin nombre"
                        )
                        .join(" · ")
                    : "Selecciona otra fecha para revisar la agenda."}
                </small>
              </span>
            </div>
          )}
        </section>
      )}

      <BirthdayWorkspace
        items={items}
        records={records}
        profiles={profiles}
        logs={logs}
        promotions={promotions}
        campaigns={campaigns}
        templates={templates}
        responsibleUsers={responsibleUsers}
        monthName={activeMonthName}
        allMonths={showAllBirthdays}
        selectedDate={selectedDate}
        onClearDate={() => setSelectedDate(null)}
      />

      <BirthdayPlaybook />
    </>
  );
}

const FOTOS_CLIENTES = [
  "/fotos/hero-pollo.jpg",
  "/fotos/plato-parrilla.jpg",
  "/fotos/plato-criollo.jpg",
  "/fotos/plato-guarniciones.jpg",
];

const dishPhotoFor = (label?: string, fallbackIndex = 0) => {
  const raw = (label || "").trim();
  if (!raw) return FOTOS_CLIENTES[fallbackIndex % FOTOS_CLIENTES.length];
  const group = productGroupOf(raw);
  if (group === "Pollos") return "/fotos/hero-pollo.jpg";
  if (group === "Parrillas") return "/fotos/plato-parrilla.jpg";
  if (group === "Guarniciones") return "/fotos/plato-guarniciones.jpg";
  if (group === "Bebidas") return "/fotos/plato-bebidas.jpg";
  if (group === "Postres") return "/fotos/hero-cumpleanos.jpg";
  const n = normalizeText(raw);
  if (/(lomo|tallarin|fettuccine|pasta|arroz|chaufa|saltado|criollo|menu)/.test(n)) {
    return "/fotos/plato-criollo.jpg";
  }
  return FOTOS_CLIENTES[fallbackIndex % FOTOS_CLIENTES.length];
};

function Overview({
  records,
  positive,
  good,
  regular,
  bad,
  comments,
  clients,
  birthdays,
  profiles,
  logs,
  promotions,
  campaigns,
  riskCount,
  priorityCount,
  overdueCount,
  onNavigate,
  onOpenClient,
  userName,
}: {
  records: RecordItem[];
  positive: number;
  good: number;
  regular: number;
  bad: number;
  comments: number;
  clients: number;
  birthdays: RecordItem[];
  profiles: ClientProfile[];
  logs: CallLog[];
  promotions: PromotionItem[];
  campaigns: BirthdayCampaign[];
  riskCount: number;
  priorityCount: number;
  overdueCount: number;
  onNavigate: (page: Page, filter?: string, focus?: OverviewFocus) => void;
  onOpenClient: (key: string) => void;
  userName?: string;
}) {
  const risks = profiles.filter(p => p.segment === "En riesgo");
  const risksWithContext = risks.filter(profile => profile.comment.trim());
  const [showAllThemes, setShowAllThemes] = useState(false);
  const birthdayMarketing = useMemo(
    () => buildBirthdayMarketing(records, profiles, promotions),
    [records, profiles, promotions]
  );
  const birthdaysToday = birthdayMarketing.filter(item => item.days === 0);
  const answeredCount = good + regular + bad;
  const overallCi = answeredCount ? wilsonInterval(good, answeredCount) : null;
  const missingQuality = Math.max(0, records.length - answeredCount);
  const badClients = profiles.filter(p => clean(p.quality) === "malo").length;
  const todayBirthdayCount = birthdayMarketing.filter(item => item.days === 0).length;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const overdueFollowUps = logs.filter(log => {
    if (!log.nextCallDate) return false;
    const date = new Date(log.nextCallDate);
    return !Number.isNaN(date.getTime()) && date < startOfToday;
  }).length;
  const nextBirthdays = birthdayMarketing
    .filter(item => item.days >= 0 && item.days <= 7)
    .slice(0, 3);
  const topRisk = risks[0];
  const nextBirthday = nextBirthdays[0];
  const firstName = (userName || "equipo")
    .split(" ")[0]
    .split("@")[0];
  const todayLabel = new Intl.DateTimeFormat("es-PE", {
    weekday: "long",
    day: "numeric",
    month: "long",
  })
    .format(new Date())
    .toUpperCase();
  const weeklyVolume = useMemo(() => {
    const today = new Date();
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() - (6 - index)
      );
      const count = records.filter(record => {
        const parsed = parseDate(record.timestamp);
        return parsed?.toDateString() === date.toDateString();
      }).length;
      return {
        label: new Intl.DateTimeFormat("es-PE", { weekday: "narrow" })
          .format(date)
          .toUpperCase(),
        count,
      };
    });
  }, [records]);
  const maxWeeklyVolume = Math.max(...weeklyVolume.map(day => day.count), 1);
  const positivePct = Math.round(positive * 100);
  const storyThemes = useMemo(() => classifyCommentThemes(records), [records]);
  const praiseTotal = storyThemes
    .filter(theme => theme.kind === "praise")
    .reduce((total, theme) => total + theme.count, 0);
  const complainTotal = storyThemes
    .filter(theme => theme.kind === "complain")
    .reduce((total, theme) => total + theme.count, 0);
  const maxTheme = storyThemes.reduce(
    (max, theme) => Math.max(max, theme.count),
    1
  );
  const topComplaintTheme = storyThemes.find(theme => theme.kind === "complain");
  const story = useMemo(
    () =>
      buildStoryHeadline({
        total: records.length,
        good,
        scored: answeredCount,
        positivePct,
        topComplaint: topComplaintTheme?.label ?? null,
      }),
    [records.length, good, answeredCount, positivePct, topComplaintTheme?.label]
  );
  const clientMix = useMemo(() => buildClientMix(profiles), [profiles]);
  const repeatClients = useMemo(
    () =>
      profiles
        .filter(
          profile =>
            profile.segment === "Recurrente" || profile.segment === "Fiel"
        )
        .sort((a, b) => b.count - a.count)
        .slice(0, 4),
    [profiles]
  );
  const greetingHref = (item: (typeof birthdayMarketing)[number]) => {
    const digits = (item.record.phone || item.profile?.phone || "").replace(
      /\D/g,
      ""
    );
    const number =
      digits.length === 9 && digits.startsWith("9") ? `51${digits}` : digits;
    return number
      ? `https://wa.me/${number}?text=${encodeURIComponent(item.template)}`
      : "";
  };
  const todayGreetingHref = birthdaysToday[0]
    ? greetingHref(birthdaysToday[0])
    : "";

  return (
    <>
      <section className="ini-hero">
        <div className="ini-hero-caja">
          <p className="ini-hola">
            Hola, {firstName} <span aria-hidden="true">👋</span>
          </p>
          <h2 className="ini-titular">
            <UnderlinedProblem text={story.headline} problem={story.problem} />
          </h2>
          <p className="ini-bajada">
            De <b>{records.length} {records.length === 1 ? "encuesta" : "encuestas"}</b>{" "}
            este mes, <b>{positivePct}%</b> salieron contentas. El sabor y la cocción aparecen en{" "}
            {complainTotal} comentarios, y hay <b>{riskCount} clientes</b>{" "}
            esperando tu llamada.
          </p>
          <div className="ini-hero-acciones">
            <button
              className="ini-btn crema"
              onClick={() => onNavigate("priorities")}
            >
              Ver el turno de hoy <ArrowUpRight size={15} />
            </button>
            <button
              className="ini-btn fantasma"
              onClick={() => onNavigate("calls")}
            >
              Hablar con un cliente
            </button>
          </div>
        </div>

        <aside className="ini-pulse" aria-label="Cómo se sienten tus clientes">
          <div className="ini-pulse-top">
            <span className="ini-pulse-cara" aria-hidden="true">
              {positive >= 0.85
                ? "😊"
                : positive >= 0.7
                  ? "🙂"
                  : positive >= 0.5
                    ? "😐"
                    : "😟"}
            </span>
            <span className="ini-pulse-num">
              {Math.round(positive * 100)}
              <small>%</small>
            </span>
            {overallCi && (
              <span className="ini-pulse-ic">
                IC95 {Math.round(overallCi[0] * 100)}–
                {Math.round(overallCi[1] * 100)}%
              </span>
            )}
          </div>
          <p className="ini-pulse-lead">
            {Math.round(positive * 10)} de cada 10 clientes salieron contentos.
          </p>
          <p className="ini-pulse-muestra">
            {good} de {answeredCount} respuestas fueron buenas ·{" "}
            {missingQuality} sin calificar
          </p>
          <div className="ini-pulse-barra">
            <span style={{ width: `${positive * 100}%` }} />
            <i
              style={{
                width: `${(regular / Math.max(answeredCount, 1)) * 100}%`,
              }}
            />
          </div>
          <div className="ini-pulse-leyenda">
            <span>
              <i className="b" /> Bueno {good}
            </span>
            <span>
              <i className="r" /> Regular {regular}
            </span>
            <span>
              <i className="m" /> Malo {bad}
            </span>
          </div>
          <button
            className="ini-pulse-link"
            onClick={() => onNavigate("voice")}
          >
            Ver análisis <ChevronRight size={14} />
          </button>
        </aside>
      </section>

      <section className="overview-datos" aria-label="Resumen del período">
        <span>
          <b>{records.length}</b>{" "}
          {records.length === 1 ? "encuesta" : "encuestas"}
        </span>
        <span>
          <b>{positivePct}%</b> positivas
        </span>
        <span>
          <b className="alerta">{riskCount}</b> sin llamar
        </span>
        <span>
          <b>{birthdays.length}</b> cumpleaños
        </span>
      </section>

      <nav className="overview-accesos" aria-label="Accesos rápidos">
        <button onClick={() => onNavigate("birthdays")}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="2.5" y="12" width="19" height="8.5" rx="2.5" fill="#f3b0a2" />
            <rect x="2.5" y="12" width="19" height="3.2" rx="1.6" fill="#e8776a" />
            <rect x="11" y="5.5" width="2" height="6" rx="1" fill="#e3a63a" />
            <ellipse cx="12" cy="4.2" rx="1.7" ry="2.5" fill="#f6c445" />
          </svg>
          Cumpleaños <b>{birthdays.length}</b>
        </button>
        <button onClick={() => onNavigate("clients")}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="8.6" cy="8.4" r="3.4" fill="#2f8f5b" />
            <path d="M2.2 19.4c0-3.1 2.9-5.2 6.4-5.2s6.4 2.1 6.4 5.2z" fill="#2f8f5b" />
            <circle cx="17.2" cy="9.8" r="2.6" fill="#84c9a3" />
            <path d="M13.6 19.4c0-2.4 1.7-4 4.2-4 1.5 0 2.8.6 3.6 1.5v2.5z" fill="#84c9a3" />
          </svg>
          Clientes <b>{clients}</b>
        </button>
        <button onClick={() => onNavigate("calls")}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="10" fill="#d6ecdd" />
            <path d="M9.2 7.6c.3 0 .6.2.7.5l.4 1.3c.1.3 0 .5-.2.7l-.6.6c.5 1.1 1.4 2 2.5 2.5l.6-.6c.2-.2.4-.3.7-.2l1.3.4c.3.1.5.4.5.7v1.4c0 .5-.4.9-.9.9-3.8 0-6.9-3.1-6.9-6.9 0-.5.4-.9.9-.9z" fill="#145c36" />
          </svg>
          Llamadas <b>{logs.length}</b>
        </button>
        <button onClick={() => onNavigate("priorities")}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="5.5" y="3.2" width="1.8" height="17.6" rx=".9" fill="#9aa39c" />
            <path d="M7.6 4.2h9.4c.7 0 1.1.8.7 1.4l-1.8 2.5 1.8 2.5c.4.6 0 1.4-.7 1.4H7.6z" fill="#e02f1b" />
          </svg>
          Prioridades <b>{overdueCount}</b>
        </button>
        <button onClick={() => onNavigate("voice")}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2.8l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.3l6.1-.9z" fill="#e8b93a" />
          </svg>
          Voz del cliente <b>{positivePct}%</b>
        </button>
        <button onClick={() => onNavigate("promotions")}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3.5 11.4V4.6c0-.6.5-1.1 1.1-1.1h6.8c.3 0 .6.1.8.3l8 8c.4.4.4 1.1 0 1.5l-6.8 6.8c-.4.4-1.1.4-1.5 0l-8-8a1 1 0 0 1-.4-.7z" fill="#e0a12f" />
            <circle cx="8.2" cy="8.2" r="1.8" fill="#fff" />
          </svg>
          Promociones <b>{promotions.length}</b>
        </button>
      </nav>

      <section className="ini-seccion">
        <div className="ini-cab">
          <h3>El turno de hoy</h3>
          <span>
            {overdueCount + badClients + birthdays.length + missingQuality} cosas
            abiertas
          </span>
        </div>
        <div className="panel">
          <div className="turno-lista">
            <button
              className="turno-fila alerta"
              onClick={() => onNavigate("priorities")}
            >
              <span className="turno-num">{overdueCount}</span>
              <span className="turno-txt">
                <b>Prioridades atrasadas</b>
                <small>Compromisos que ya pasaron de fecha</small>
              </span>
              <span className="turno-et">Atrasado</span>
              <ChevronRight size={15} />
            </button>
            <button
              className="turno-fila"
              onClick={() => onNavigate("clients", "Malo", "bad")}
            >
              <span className="turno-num">{badClients}</span>
              <span className="turno-txt">
                <b>Clientes por recuperar</b>
                <small>Calificaron Malo o Regular y siguen sin llamada</small>
              </span>
              <span className="turno-et">Hoy</span>
              <ChevronRight size={15} />
            </button>
            <button
              className="turno-fila"
              onClick={() => onNavigate("birthdays")}
            >
              <span className="turno-num">{birthdays.length}</span>
              <span className="turno-txt">
                <b>Cumpleaños que vienen</b>
                <small>Enviar WhatsApp y registrar la respuesta</small>
              </span>
              <span className="turno-et semana">Esta semana</span>
              <ChevronRight size={15} />
            </button>
            <button className="turno-fila" onClick={() => onNavigate("voice")}>
              <span className="turno-num">{missingQuality}</span>
              <span className="turno-txt">
                <b>Encuestas sin calificar</b>
                <small>Completar la calidad para no sesgar los indicadores</small>
              </span>
              <span className="turno-et neutro">Después</span>
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </section>

      <section className="ini-seccion">
        <div className="ini-cab">
          <h3>Por qué vuelven y por qué no</h3>
          <span>
            {praiseTotal} elogios · {complainTotal} quejas
          </span>
        </div>
        <div className="panel">
          <div className="motivos-dos">
            {storyThemes.slice(0, 6).map(theme => (
              <div
                className={`motivo ${
                  theme.kind === "praise"
                    ? "bien"
                    : theme.kind === "complain"
                      ? "mal"
                      : "pide"
                }`}
                key={theme.label}
              >
                <span className="nombre">{theme.label}</span>
                <span className="valor">{theme.count}</span>
                <span className="pista">
                  <i
                    style={{
                      width: `${Math.round((theme.count / maxTheme) * 100)}%`,
                    }}
                  />
                </span>
              </div>
            ))}
          </div>
          <div className="leyenda">
            <span>
              <i style={{ background: "var(--v1-verde-600)" }} /> Lo que elogian
            </span>
            <span>
              <i style={{ background: "var(--v1-rojo)" }} /> Lo que molesta
            </span>
            <span>
              <i style={{ background: "var(--v1-salvia)" }} /> Lo que piden
            </span>
          </div>
        </div>
      </section>

      <section className="ini-seccion">
        <div className="ini-cab">
          <h3>Clientes por recuperar</h3>
          <span>{riskCount} sin llamar</span>
        </div>
        <div className="clientes-dos">
          {risks.slice(0, 4).map((profile, index) => (
            <article className="cliente-ficha" key={profile.key}>
              <img
                src={dishPhotoFor(profile.dish || profile.comment, index)}
                alt=""
                loading="lazy"
              />
              <div className="quien">
                <b>{profile.name || "Cliente sin nombre"}</b>
                <small>
                  {plural(profile.count, "visita", "visitas")} ·{" "}
                  {profile.phone || "sin teléfono"}
                </small>
                {profile.comment ? <p>“{profile.comment}”</p> : null}
              </div>
              <div className="der">
                <span
                  className={`et ${
                    clean(profile.quality) === "malo" ? "rojo" : "neutro"
                  }`}
                >
                  {clean(profile.quality) === "malo" ? "Malo" : "Regular"}
                </span>
                <button
                  className="btn-llamar"
                  onClick={() => onOpenClient(profile.key)}
                >
                  Llamar
                </button>
              </div>
            </article>
          ))}
          {!risks.length && <Empty text="No hay clientes por recuperar." />}
        </div>
      </section>

      <section className="inicio-banda">
        <div>
          <h2>
            {birthdays.length} clientes cumplen años.{" "}
            <em>Un saludo vale más</em> que un descuento.
          </h2>
          <p>
            Escríbeles por WhatsApp con su promo y registra si vinieron. Los que
            no vuelven son la mitad de tu problema.
          </p>
          <button
            className="inicio-banda-cta"
            onClick={() => onNavigate("birthdays")}
          >
            Ver la agenda
          </button>
        </div>
      </section>
    </>
  );
}
/**
 * Bloque del Inicio: en escritorio se ve siempre abierto y en móvil se
 * despliega al tocarlo, para no alargar la página.
 */
/**
 * Subraya dentro de una frase el fragmento que señala algo por corregir.
 */
function UnderlinedProblem({
  text,
  problem,
}: {
  text: string;
  problem?: string | null;
}) {
  if (!problem || !text.includes(problem)) return <>{text}</>;
  const index = text.indexOf(problem);
  return (
    <>
      {text.slice(0, index)}
      <span className="story-todo">{problem}</span>
      {text.slice(index + problem.length)}
    </>
  );
}

/**
 * Decoración festiva del banner de cumpleaños: globos, confeti y serpentina
 * dibujados en SVG para que no dependa de imágenes externas.
 */
/** Elige un muñequito estable por cliente (6 modelos). */
const palIndexFor = (key: string) => {
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash + key.charCodeAt(i)) % 6;
  }
  return hash;
};

/**
 * Muñequitos de fiesta para las tarjetas de cumpleaños. Seis modelos con
 * carita, dibujados en SVG para que no dependan de imágenes.
 */
function PartyPal({
  index,
  bright,
  mini,
}: {
  index: number;
  bright?: boolean;
  mini?: boolean;
}) {
  const variant = ((index % 6) + 6) % 6;
  return (
    <svg
      className={`party-pal pal-${variant} ${bright ? "is-bright" : ""} ${mini ? "is-mini" : ""}`}
      viewBox="0 0 78 88"
      aria-hidden="true"
      focusable="false"
    >
      {variant === 0 && (
        <g>
          {/* globo */}
          <ellipse cx="39" cy="34" rx="23" ry="27" fill="#3fa06a" />
          <ellipse cx="31" cy="25" rx="7" ry="9" fill="#ffffff" opacity=".18" />
          <path d="M39 61l-4.6 7.4h9.2z" fill="#24804f" />
          <path
            d="M39 68q8 10 1 20"
            stroke="#24804f"
            strokeWidth="2.2"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="31.5" cy="33" r="3" fill="#123f27" />
          <circle cx="46.5" cy="33" r="3" fill="#123f27" />
          <path
            d="M32 43q7 6.5 14 0"
            stroke="#123f27"
            strokeWidth="2.4"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="26" cy="40" r="2.4" fill="#f2a2a2" opacity=".85" />
          <circle cx="52" cy="40" r="2.4" fill="#f2a2a2" opacity=".85" />
        </g>
      )}
      {variant === 1 && (
        <g>
          {/* pastel */}
          <rect x="16" y="46" width="46" height="30" rx="7" fill="#f7d9b5" />
          <rect x="16" y="46" width="46" height="9" rx="4.5" fill="#efb27c" />
          <rect x="16" y="63" width="46" height="4.5" fill="#e8a05f" />
          <rect x="36" y="24" width="5.5" height="20" rx="2.7" fill="#e3a63a" />
          <ellipse cx="38.7" cy="20" rx="4" ry="6.6" fill="#f6c445" />
          <circle cx="29" cy="57" r="2.8" fill="#6f4318" />
          <circle cx="49" cy="57" r="2.8" fill="#6f4318" />
          <path
            d="M32 64q6.7 5.6 13.4 0"
            stroke="#6f4318"
            strokeWidth="2.3"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="23" cy="61" r="2.3" fill="#f2a2a2" opacity=".8" />
          <circle cx="55" cy="61" r="2.3" fill="#f2a2a2" opacity=".8" />
        </g>
      )}
      {variant === 2 && (
        <g>
          {/* regalo */}
          <rect x="17" y="44" width="44" height="32" rx="6" fill="#e8776a" />
          <rect x="35" y="44" width="8" height="32" fill="#f6c445" />
          <rect x="14" y="36" width="50" height="11" rx="4" fill="#ef8b7e" />
          <rect x="35" y="36" width="8" height="11" fill="#f6c445" />
          <path d="M39 36c-8-14-18-8-13 0z" fill="#f6c445" opacity=".95" />
          <path d="M39 36c8-14 18-8 13 0z" fill="#f6c445" opacity=".95" />
          <circle cx="30" cy="56" r="2.8" fill="#6b231b" />
          <circle cx="48" cy="56" r="2.8" fill="#6b231b" />
          <path
            d="M33 63q6 5 12 0"
            stroke="#6b231b"
            strokeWidth="2.3"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="24" cy="60" r="2.3" fill="#ffd0c9" opacity=".9" />
          <circle cx="54" cy="60" r="2.3" fill="#ffd0c9" opacity=".9" />
        </g>
      )}
      {variant === 3 && (
        <g>
          {/* osito */}
          <circle cx="20" cy="20" r="9" fill="#b98a5c" />
          <circle cx="58" cy="20" r="9" fill="#b98a5c" />
          <circle cx="20" cy="20" r="4.6" fill="#e6c3a1" />
          <circle cx="58" cy="20" r="4.6" fill="#e6c3a1" />
          <circle cx="39" cy="44" r="23" fill="#c99a6b" />
          <ellipse cx="39" cy="53" rx="12" ry="9.5" fill="#f0d8bd" />
          <circle cx="31" cy="38" r="3.1" fill="#3d2a1a" />
          <circle cx="47" cy="38" r="3.1" fill="#3d2a1a" />
          <ellipse cx="39" cy="48" rx="3.6" ry="2.7" fill="#3d2a1a" />
          <path
            d="M33 54q6 5 12 0"
            stroke="#3d2a1a"
            strokeWidth="2.2"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="24" cy="46" r="2.4" fill="#e79a97" opacity=".8" />
          <circle cx="54" cy="46" r="2.4" fill="#e79a97" opacity=".8" />
          {/* gorro de fiesta */}
          <path d="M39 12l9 15H30z" fill="#4a8fd6" />
          <circle cx="39" cy="11" r="3.4" fill="#f6c445" />
        </g>
      )}
      {variant === 4 && (
        <g>
          {/* piñata de estrella */}
          <path
            d="M39 12l6.6 15.4 16.4 1.5-12.4 11 3.7 16.1L39 47.6 24.7 56l3.7-16.1-12.4-11 16.4-1.5z"
            fill="#e8776a"
          />
          <path
            d="M39 20l4.6 10.8 11.5 1-8.7 7.7 2.6 11.3L39 44.6 28.9 50.8l2.6-11.3-8.7-7.7 11.5-1z"
            fill="#f6c445"
            opacity=".55"
          />
          <circle cx="33" cy="33" r="2.8" fill="#5c241c" />
          <circle cx="45" cy="33" r="2.8" fill="#5c241c" />
          <path
            d="M34 40q5 4.6 10 0"
            stroke="#5c241c"
            strokeWidth="2.2"
            fill="none"
            strokeLinecap="round"
          />
          <path d="M27 58v10M34 60v12M39 62v12M44 60v12M51 58v10" stroke="#39a06b" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M27 60l-4 5M51 60l4 5" stroke="#4a8fd6" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      )}
      {variant === 5 && (
        <g>
          {/* perrito con gorro */}
          <ellipse cx="20" cy="40" rx="8" ry="14" fill="#a9784f" />
          <ellipse cx="58" cy="40" rx="8" ry="14" fill="#a9784f" />
          <circle cx="39" cy="44" r="21" fill="#d9b083" />
          <ellipse cx="39" cy="54" rx="11" ry="8" fill="#f5e3cc" />
          <circle cx="32" cy="40" r="3" fill="#3d2a1a" />
          <circle cx="46" cy="40" r="3" fill="#3d2a1a" />
          <ellipse cx="39" cy="50" rx="3.4" ry="2.6" fill="#3d2a1a" />
          <path
            d="M35 55q4 4 8 0"
            stroke="#3d2a1a"
            strokeWidth="2.1"
            fill="none"
            strokeLinecap="round"
          />
          <path d="M39 55v5" stroke="#3d2a1a" strokeWidth="1.8" strokeLinecap="round" />
          {/* gorro de fiesta */}
          <path d="M39 9l9.5 16H29.5z" fill="#2f8f5c" />
          <circle cx="39" cy="8" r="3.4" fill="#f6c445" />
        </g>
      )}
    </svg>
  );
}

function BirthdayPartyArt() {
  return (
    <svg
      className="birthday-art"
      viewBox="0 0 260 140"
      preserveAspectRatio="xMaxYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      {/* confeti */}
      <circle cx="26" cy="28" r="3" fill="#e0a12f" opacity=".8" />
      <circle cx="58" cy="12" r="2.2" fill="#2f8f5c" opacity=".75" />
      <circle cx="92" cy="120" r="2.6" fill="#e02f1b" opacity=".55" />
      <circle cx="148" cy="16" r="2.4" fill="#87c097" opacity=".85" />
      <rect
        x="34"
        y="86"
        width="7"
        height="3.4"
        rx="1.7"
        fill="#e02f1b"
        opacity=".7"
        transform="rotate(-18 37.5 87.7)"
      />
      <rect
        x="104"
        y="18"
        width="7"
        height="3.4"
        rx="1.7"
        fill="#2f8f5c"
        opacity=".7"
        transform="rotate(24 107.5 19.7)"
      />
      <rect
        x="126"
        y="104"
        width="7"
        height="3.4"
        rx="1.7"
        fill="#e0a12f"
        opacity=".8"
        transform="rotate(-12 129.5 105.7)"
      />

      {/* destellos */}
      <path d="M74 62 l2.4 -6.4 2.4 6.4 -6.4 -2.4 6.4 -2.4z" fill="#e0a12f" opacity=".75" />
      <path d="M120 78 l1.9 -5 1.9 5 -5 -1.9 5 -1.9z" fill="#87c097" opacity=".9" />

      {/* serpentina */}
      <path
        d="M8 122 q16 -9 30 0 q14 9 30 0"
        stroke="#e0a12f"
        strokeWidth="2.4"
        fill="none"
        opacity=".45"
        strokeLinecap="round"
      />

      {/* globo verde */}
      <g className="bd-balloon bd-b1">
        <ellipse cx="202" cy="42" rx="17" ry="21" fill="#2f8f5c" opacity=".92" />
        <ellipse cx="196" cy="34" rx="5" ry="7" fill="#ffffff" opacity=".3" />
        <path d="M202 63 q-3.2 6 0 9 q3.2 -3 0 -9" fill="#1d7a4c" opacity=".9" />
        <path
          d="M202 72 q6.5 13 -2 24"
          stroke="#1d7a4c"
          strokeWidth="1.3"
          fill="none"
          opacity=".5"
        />
      </g>

      {/* globo coral */}
      <g className="bd-balloon bd-b2">
        <ellipse cx="234" cy="76" rx="13" ry="16.5" fill="#e02f1b" opacity=".88" />
        <ellipse cx="230" cy="70" rx="4" ry="5.5" fill="#ffffff" opacity=".32" />
        <path d="M234 92 q-2.6 5 0 7.5 q2.6 -2.5 0 -7.5" fill="#c9331f" opacity=".9" />
        <path
          d="M234 99 q5 11 -1 19"
          stroke="#c9331f"
          strokeWidth="1.2"
          fill="none"
          opacity=".45"
        />
      </g>

      {/* globo ámbar */}
      <g className="bd-balloon bd-b3">
        <ellipse cx="170" cy="82" rx="11" ry="14" fill="#e0a12f" opacity=".85" />
        <ellipse cx="167" cy="77" rx="3.4" ry="4.6" fill="#ffffff" opacity=".3" />
        <path d="M170 96 q-2.2 4.2 0 6.4 q2.2 -2.2 0 -6.4" fill="#c98a2c" opacity=".9" />
        <path
          d="M170 102 q4.2 9 -1 15"
          stroke="#c98a2c"
          strokeWidth="1.1"
          fill="none"
          opacity=".45"
        />
      </g>
    </svg>
  );
}

function StorySection({
  id,
  icon,
  eyebrow,
  title,
  summary,
  action,
  children,
}: {
  id: string;
  icon: ReactNode;
  eyebrow: string;
  title: string;
  summary?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section
      className={`story-section ${open ? "is-open" : ""}`}
      id={`story-${id}`}
    >
      <div className="story-section-head">
        <span className="story-section-icon">{icon}</span>
        <button
          type="button"
          className="story-section-toggle"
          onClick={() => setOpen(value => !value)}
          aria-expanded={open}
        >
          <span className="story-section-copy">
            <span className="eyebrow">{eyebrow}</span>
            <b>{title}</b>
            {summary ? <em>{summary}</em> : null}
          </span>
          <ChevronDown size={16} className="story-section-chevron" />
        </button>
        <div className="story-section-title">
          <span className="eyebrow">{eyebrow}</span>
          <b>{title}</b>
        </div>
        {action ? <div className="story-section-action">{action}</div> : null}
      </div>
      <div className="story-section-body">{children}</div>
    </section>
  );
}

function TodayTask({
  tone,
  icon: Icon,
  title,
  detail,
  count,
  action,
  onClick,
}: {
  tone: "critical" | "warning" | "info" | "success";
  icon: typeof Clock3;
  title: string;
  detail: string;
  count: number;
  action: string;
  onClick: () => void;
}) {
  return (
    <button className={`today-task today-task-${tone}`} onClick={onClick}>
      <span className="today-task-icon">
        <Icon size={17} />
      </span>
      <span className="today-task-copy">
        <b>{title}</b>
        <small>{detail}</small>
      </span>
      <span className="today-task-count">{count}</span>
      <span className="today-task-cta">
        {action} <ChevronRight size={14} />
      </span>
    </button>
  );
}

function ActionRow({
  tone,
  label,
  text,
  action,
  onClick,
}: {
  tone: string;
  label: string;
  text: string;
  action: string;
  onClick: () => void;
}) {
  return (
    <button className="action-row" onClick={onClick}>
      <Pill tone={tone}>{label}</Pill>
      <span>
        <b>{text}</b>
        <small>{action}</small>
      </span>
      <ChevronRight size={15} />
    </button>
  );
}

function PriorityHistory({ priorityKey }: { priorityKey: string }) {
  const [open, setOpen] = useState(false);
  const historyQuery = trpc.priorities.history.useQuery(
    { priorityKey },
    { enabled: open }
  );
  return (
    <div
      className="priority-history"
      onClick={event => event.stopPropagation()}
    >
      <button
        className="history-toggle"
        onClick={() => setOpen(value => !value)}
      >
        {open ? "Ocultar historial" : "Ver historial"}
      </button>
      {open && (
        <div className="history-list">
          {historyQuery.isLoading ? (
            <small>Cargando historial…</small>
          ) : historyQuery.data?.length ? (
            historyQuery.data.map(item => (
              <div className="history-entry" key={item.id}>
                <b>{item.status === "done" ? "Atendido" : "Pendiente"}</b>
                <span>
                  {item.responsible || "Sin responsable"} ·{" "}
                  {formatDate(item.dueDate)} · {item.changedBy || "Dashboard"}
                </span>
                <small>{formatDateTime(item.changedAt)}</small>
              </div>
            ))
          ) : (
            <small>Sin cambios registrados todavía.</small>
          )}
        </div>
      )}
    </div>
  );
}

function Priorities({
  records,
  birthdays,
  profiles,
  persisted,
  systemUsers,
  audit,
  logs,
  onNavigate,
  onOpenClient,
  onRegisterCall,
}: {
  records: RecordItem[];
  birthdays: RecordItem[];
  profiles: ClientProfile[];
  persisted: PriorityPersisted[];
  systemUsers: ResponsibleUser[];
  audit: AuditItem[];
  logs: CallLog[];
  onNavigate: (page: Page, filter?: string, focus?: OverviewFocus) => void;
  onOpenClient: (key: string) => void;
  onRegisterCall: (query?: string) => void;
}) {
  void audit;
  const askAdminPin = useAdminPin();
  const [typeFilter, setTypeFilter] = useState<
    "Todos" | "Calidad" | "Calidad mala" | "Cumpleaños" | "Seguimiento"
  >("Todos");
  const [statusFilter, setStatusFilter] = useState<
    "Todos" | "Pendientes" | "En seguimiento" | "Atendidas" | "Vencidas"
  >("Todos");
  const [drafts, setDrafts] = useState<
    Record<
      string,
      {
        status: "pending" | "in_progress" | "done";
        responsible: string;
        dueDate: string;
      }
    >
  >({});
  const [priorityPage, setPriorityPage] = useState(1);
  const priorityPageSize = 8;
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [priorityQuery, setPriorityQuery] = useState("");
  const [notice, setNotice] = useState("");
  const utils = trpc.useUtils();
  const saveMutation = trpc.priorities.save.useMutation({
    onSuccess: () => {
      utils.priorities.list.invalidate();
      setNotice("Cambio registrado correctamente.");
      window.setTimeout(() => setNotice(""), 3500);
    },
  });
  const toDateInput = (value: Date | string | null | undefined) => {
    if (!value) return "";
    const d = value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime())
      ? String(value).slice(0, 10)
      : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const allItems = useMemo(() => {
    const profileByKey = new Map(
      profiles.map(profile => [profile.key, profile])
    );
    const priorities: {
      key: string;
      score: number;
      type: "Calidad" | "Cumpleaños" | "Seguimiento";
      tone: "bad" | "orange";
      label: string;
      title: string;
      phone: string;
      quote: string;
      detail: string;
      defaultDueDate: string;
      defaultResponsible: string;
      action: string;
      clientKey?: string;
    }[] = [];
    profiles
      .filter(profile => profile.segment === "En riesgo")
      .forEach(profile => {
        const isBad = clean(profile.quality) === "malo";
        const latest = records
          .filter(record => clientKeyOf(record) === profile.key)
          .sort(
            (a, b) =>
              (parseDate(b.timestamp)?.getTime() || 0) -
              (parseDate(a.timestamp)?.getTime() || 0)
          )[0];
        const latestDate = latest ? parseDate(latest.timestamp) : null;
        const deadline = latestDate
          ? new Date(latestDate.getTime() + (isBad ? 2 : 4) * 86400000)
          : new Date();
        const signal = clientSignal(profile);
        priorities.push({
          key: `risk-${profile.key}`,
          score: isBad ? 100 : 70,
          type: "Calidad",
          tone: isBad ? "bad" : "orange",
          label: isBad ? "CALIFICACIÓN MALA" : "CALIFICACIÓN REGULAR",
          title: profile.name,
          phone: profile.phone || "Sin teléfono",
          quote: signal,
          detail: `${profile.phone || "Sin teléfono"} · ${signal}`,
          defaultDueDate: toDateInput(deadline),
          defaultResponsible:
            latest && channelOf(latest) === "Salón"
              ? displayServer(latest.registeredBy)
              : "Equipo de fidelización",
          action: "Ver todas sus encuestas",
          clientKey: profile.key,
        });
      });
    birthdays.forEach(record => {
      const profile = profileByKey.get(clientKeyOf(record));
      const birthday = parseBirthdayDate(record.birthday);
      const deadline = birthday
        ? new Date(
            new Date().getFullYear(),
            birthday.getMonth(),
            birthday.getDate()
          )
        : new Date();
      const phone = record.phone || profile?.phone || "Sin teléfono";
      const bdayText = `Cumpleaños ${formatBirthday(record.birthday)}`;
      priorities.push({
        key: `birthday-${clientKeyOf(record)}`,
        score: 85,
        type: "Cumpleaños",
        tone: "orange",
        label: "CUMPLEAÑOS",
        title: profile?.name || record.clientName || "Cliente sin nombre",
        phone,
        quote: `${bdayText}. Saluda por WhatsApp y ofrece la promoción de cumpleaños.`,
        detail: `${phone} · ${bdayText}`,
        defaultDueDate: toDateInput(deadline),
        defaultResponsible: "Equipo de fidelización",
        action: "Llamar y ofrecer promoción",
        clientKey: profile?.key,
      });
    });
    logs
      .filter(log => log.nextCallDate)
      .forEach(log => {
        const due = toDateInput(log.nextCallDate);
        const phone = log.phone || "Sin teléfono";
        const promoText = log.promotion || "Sin promoción";
        priorities.push({
          key: `followup-${log.id}`,
          score: 92,
          type: "Seguimiento",
          tone: "orange",
          label: "SEGUIMIENTO",
          title: log.clientName || "Cliente sin nombre",
          phone,
          quote: `${promoText} · próxima llamada ${formatDate(due)}.`,
          detail: `${phone} · ${promoText} · próxima llamada ${formatDate(due)}`,
          defaultDueDate: due,
          defaultResponsible:
            log.assignedTo || log.createdBy || "Equipo de fidelización",
          action: "Realizar la próxima llamada programada",
          clientKey: log.clientKey,
        });
      });
    return priorities.sort(
      (a, b) => b.score - a.score || a.title.localeCompare(b.title, "es")
    );
  }, [birthdays, profiles, records, logs]);
  const items = useMemo(
    () =>
      allItems.filter(
        item =>
          typeFilter === "Todos" ||
          (typeFilter === "Calidad mala"
            ? item.type === "Calidad" && item.tone === "bad"
            : typeFilter === "Cumpleaños"
              ? item.type === "Cumpleaños"
              : typeFilter === "Calidad"
                ? item.type === "Calidad"
                : typeFilter === "Seguimiento"
                  ? item.type === "Seguimiento"
                  : item.type === typeFilter)
      ),
    [allItems, typeFilter]
  );
  const stateFor = (item: (typeof allItems)[number]) => {
    const saved = persisted.find(priority => priority.priorityKey === item.key);
    const draft = drafts[item.key];
    return (
      draft ?? {
        status: saved?.status ?? "pending",
        responsible: saved?.responsible ?? item.defaultResponsible,
        dueDate: toDateInput(saved?.dueDate) || item.defaultDueDate,
      }
    );
  };
  const updateDraft = (
    item: (typeof allItems)[number],
    patch: Partial<{
      status: "pending" | "in_progress" | "done";
      responsible: string;
      dueDate: string;
    }>
  ) =>
    setDrafts(current => ({
      ...current,
      [item.key]: { ...stateFor(item), ...patch },
    }));
  const saveItem = async (
    item: (typeof allItems)[number],
    patch: Partial<{
      status: "pending" | "in_progress" | "done";
      responsible: string;
      dueDate: string;
    }>
  ) => {
    const next = { ...stateFor(item), ...patch };
    const statusLabel =
      next.status === "done"
        ? "Resuelta"
        : next.status === "in_progress"
          ? "En proceso"
          : "Sin empezar";
    const pin = await askAdminPin(
      `Se guardará ${item.title} como ${statusLabel}.`
    );
    if (!pin) {
      setDrafts(current => {
        const copy = { ...current };
        delete copy[item.key];
        return copy;
      });
      return;
    }
    setDrafts(current => ({ ...current, [item.key]: next }));
    saveMutation.mutate({
      priorityKey: item.key,
      status: next.status,
      responsible: next.responsible || undefined,
      dueDate: next.dueDate
        ? new Date(`${next.dueDate}T12:00:00`).toISOString()
        : null,
      adminPin: pin,
    });
  };
  const filteredItems = items.filter(item => {
    const state = stateFor(item);
    const done = state.status === "done";
    const inProgress = state.status === "in_progress";
    const due = state.dueDate
      ? new Date(`${state.dueDate}T23:59:59`).getTime()
      : 0;
    const overdue = Boolean(due) && due < Date.now() && !done;
    return (
      statusFilter === "Todos" ||
      (statusFilter === "Pendientes" &&
        state.status === "pending" &&
        !overdue) ||
      (statusFilter === "En seguimiento" && inProgress) ||
      (statusFilter === "Atendidas" && done) ||
      (statusFilter === "Vencidas" && overdue)
    );
  });
  useEffect(() => {
    setPriorityPage(1);
  }, [typeFilter, statusFilter, priorityQuery]);
  const searchedItems = filteredItems.filter(item => {
    const query = normalizeText(priorityQuery.trim());
    if (!query) return true;
    return normalizeText(`${item.title} ${item.detail} ${item.label}`).includes(
      query
    );
  });
  const visiblePriorityItems = searchedItems.slice(
    (priorityPage - 1) * priorityPageSize,
    priorityPage * priorityPageSize
  );
  const priorityPages = Math.max(
    1,
    Math.ceil(searchedItems.length / priorityPageSize)
  );
  const attendedCount = allItems.filter(
    item => stateFor(item).status === "done"
  ).length;
  const pendingOnlyCount = allItems.filter(item => {
    const state = stateFor(item);
    const due = state.dueDate
      ? new Date(`${state.dueDate}T23:59:59`).getTime()
      : 0;
    return state.status === "pending" && !(due && due < Date.now());
  }).length;
  const followupCount = allItems.filter(
    item => stateFor(item).status === "in_progress"
  ).length;
  const overdueCount = allItems.filter(item => {
    const state = stateFor(item);
    return (
      state.status !== "done" &&
      Boolean(state.dueDate) &&
      new Date(`${state.dueDate}T23:59:59`).getTime() < Date.now()
    );
  }).length;
  const badOpenCount = allItems.filter(
    item =>
      stateFor(item).status !== "done" &&
      item.type === "Calidad" &&
      item.tone === "bad"
  ).length;
  const birthdayOpenCount = allItems.filter(
    item => stateFor(item).status !== "done" && item.type === "Cumpleaños"
  ).length;
  const openShiftCount = overdueCount + pendingOnlyCount + followupCount;
  const topUrgentItems = allItems
    .filter(item => stateFor(item).status !== "done")
    .sort((a, b) => {
      const aState = stateFor(a);
      const bState = stateFor(b);
      const aDue = aState.dueDate
        ? new Date(`${aState.dueDate}T23:59:59`).getTime()
        : 0;
      const bDue = bState.dueDate
        ? new Date(`${bState.dueDate}T23:59:59`).getTime()
        : 0;
      const aOverdue = Boolean(aDue) && aDue < Date.now() ? 1 : 0;
      const bOverdue = Boolean(bDue) && bDue < Date.now() ? 1 : 0;
      if (bOverdue !== aOverdue) return bOverdue - aOverdue;
      return b.score - a.score || a.title.localeCompare(b.title, "es");
    })
    .slice(0, 3);
  const nextStepFor = (item: (typeof allItems)[number]) => {
    if (item.type === "Calidad" && item.tone === "bad") {
      return "Llama, pide disculpas por lo ocurrido y ofrece una cortesía para su próxima visita.";
    }
    if (item.type === "Cumpleaños") {
      return "Envía el saludo por WhatsApp antes de las 5 p. m. con la promo de cumpleaños.";
    }
    if (item.type === "Seguimiento") {
      return "Retoma la conversación anterior y confirma cuándo piensa volver al local.";
    }
    return "Contacta al cliente, agradece su visita y pregunta cómo podemos mejorar.";
  };
  const urgentPhotos = [
    "/fotos/hero-pollo.jpg",
    "/fotos/plato-parrilla.jpg",
    "/fotos/plato-criollo.jpg",
  ];
  return (
    <>
      <section className="prio-hero">
        <img className="prio-hero-fondo" src="/fotos/hero-clientes.jpg" alt="" />
        <div className="prio-hero-caja">
          {overdueCount > 0 ? (
            <h2>
              Atiende <span className="prio-problema">lo atrasado</span>{" "}
              <span className="titular-suave">antes de que se enfríe</span>.
            </h2>
          ) : (
            <h2>
              Todo al día{" "}
              <span className="titular-suave">para atender el turno</span>.
            </h2>
          )}
          <p>
            {openShiftCount > 0 ? (
              <>
                Hoy tienes{" "}
                <b>{plural(openShiftCount, "cliente esperando respuesta", "clientes esperando respuesta")}</b>
                {badOpenCount > 0 || birthdayOpenCount > 0
                  ? ` — ${badOpenCount} con calificación mala y ${birthdayOpenCount} de cumpleaños.`
                  : "."}{" "}
                Si atiendes primero los {topUrgentItems.length} casos de abajo,{" "}
                <b>resuelves lo más urgente del turno en menos de 15 minutos</b>.
              </>
            ) : (
              "No hay pendientes abiertos ahora mismo. Revisa los resueltos o vuelve cuando lleguen nuevas encuestas."
            )}
          </p>
          <div className="prio-hero-acciones">
            <button
              type="button"
              className="prio-cta-claro"
              onClick={() => {
                setStatusFilter(overdueCount ? "Vencidas" : "Pendientes");
                document
                  .getElementById("prio-cola")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              <Clock3 size={15} />{" "}
              {overdueCount
                ? `Resolver ${overdueCount} atrasadas`
                : "Ver pendientes"}
            </button>
            <button
              type="button"
              className="prio-cta-suave"
              onClick={() => {
                const el = document.getElementById(
                  "regla-prioridad"
                ) as HTMLDetailsElement | null;
                if (el) {
                  el.open = true;
                  el.scrollIntoView({ behavior: "smooth", block: "center" });
                }
              }}
            >
              Cómo priorizamos
            </button>
          </div>
        </div>
      </section>

      <section className="prio-datos" aria-label="Resumen de prioridades">
        <span>
          <b className="num alerta">{overdueCount}</b> atrasadas
        </span>
        <span>
          <b className="num">{pendingOnlyCount}</b> para hoy
        </span>
        <span>
          <b className="num">{followupCount}</b> en proceso
        </span>
        <span>
          <b className="num">{attendedCount}</b> resueltas
        </span>
      </section>

      {topUrgentItems.length > 0 && (
        <section className="prio-criticos-sec">
          <div className="prio-sec-cab">
            <div>
              <h3>Empieza por aquí</h3>
              <p className="prio-sec-sub">
                Resuelve estos {topUrgentItems.length} primero: son los clientes
                donde una llamada hoy define si vuelven o no.
              </p>
            </div>
            <span className="prio-sec-cuenta">
              Los {topUrgentItems.length} casos más urgentes de hoy
            </span>
          </div>
          <div className="prio-criticos">
            {topUrgentItems.map((item, idx) => {
              const state = stateFor(item);
              const due = state.dueDate
                ? new Date(`${state.dueDate}T23:59:59`).getTime()
                : 0;
              const overdue = Boolean(due) && due < Date.now();
              const isBad = item.type === "Calidad" && item.tone === "bad";
              const isBirthday = item.type === "Cumpleaños";
              const inProgress = state.status === "in_progress";
              return (
                <article
                  key={item.key}
                  className={`prio-critico ${isBad || overdue ? "urgente" : ""} ${isBirthday && !overdue ? "cumple-hoy" : ""}`}
                >
                  <div className="prio-critico-top">
                    <div className="prio-critico-tags">
                      <span
                        className={`prio-et ${isBad ? "rojo" : isBirthday ? "verde" : "neutro"}`}
                      >
                        {item.label}
                      </span>
                      {overdue && <span className="prio-et rojo">Atrasada</span>}
                    </div>
                    <span className="prio-critico-vence">
                      {overdue ? `Venció ${formatDate(state.dueDate)}` : `Para ${formatDate(state.dueDate)}`}
                    </span>
                  </div>
                  <div className="prio-critico-cliente">
                    <img
                      className="prio-critico-retrato"
                      src={
                        dishPhotoFor(item.detail || item.title, idx) ||
                        urgentPhotos[idx % urgentPhotos.length]
                      }
                      alt=""
                    />
                    <div>
                      <b>{item.title}</b>
                      <small>
                        {item.phone} · {state.responsible || "Sin encargado"}
                      </small>
                    </div>
                  </div>
                  <p className="prio-critico-cita">“{item.quote}”</p>
                  <div className="prio-critico-paso">
                    <b>Qué hacer:</b> {nextStepFor(item)}
                  </div>
                  <label className="prio-critico-asignar">
                    <span>Encargado</span>
                    <select
                      value={state.responsible}
                      disabled={saveMutation.isPending}
                      onChange={event =>
                        saveItem(item, { responsible: event.target.value })
                      }
                    >
                      <option value="">Sin encargado</option>
                      {systemUsers.map(user => {
                        const label =
                          user.name || user.email || `Usuario ${user.id}`;
                        return (
                          <option key={user.id} value={label}>
                            {label}
                          </option>
                        );
                      })}
                      {!systemUsers.some(
                        user => (user.name || user.email) === state.responsible
                      ) &&
                        state.responsible && (
                          <option value={state.responsible}>
                            {state.responsible}
                          </option>
                        )}
                    </select>
                  </label>
                  <div className="prio-critico-acciones">
                    {isBirthday ? (
                      <button
                        type="button"
                        className="prio-btn-pri"
                        onClick={() => onNavigate("birthdays")}
                      >
                        Saludar
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="prio-btn-pri"
                        disabled={saveMutation.isPending}
                        onClick={() =>
                          saveItem(item, {
                            status: nextPriorityStatus(state.status),
                          })
                        }
                      >
                        {inProgress ? "Resolver" : "Empezar"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="prio-btn-sec"
                      onClick={() =>
                        item.clientKey
                          ? onOpenClient(item.clientKey)
                          : onNavigate("birthdays")
                      }
                    >
                      Ver ficha
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section className="prio-cola-sec" id="prio-cola">
        <div className="prio-sec-cab">
          <div>
            <h3>Toda la cola</h3>
            <p className="prio-sec-sub">
              Si ya atendiste los casos de arriba, sigue por orden desde el
              número 01.
            </p>
          </div>
          <span className="prio-sec-cuenta">
            Ordenada automáticamente por urgencia
          </span>
        </div>

        <div className="prio-guia-flujo" aria-label="Cómo trabajar esta lista">
          <div className="prio-guia-paso">
            <span className="prio-paso-num">1</span>
            <div>
              <b>Empieza por lo rojo</b>
              <p>
                Primero las calificaciones malas y atrasadas: una llamada a
                tiempo recupera al cliente.
              </p>
            </div>
          </div>
          <div className="prio-guia-paso">
            <span className="prio-paso-num">2</span>
            <div>
              <b>Pulsa “Empezar” al tomar un caso</b>
              <p>
                Así queda marcado en proceso y nadie más del equipo llama al
                mismo cliente dos veces.
              </p>
            </div>
          </div>
          <div className="prio-guia-paso">
            <span className="prio-paso-num">3</span>
            <div>
              <b>Registra la llamada para cerrar</b>
              <p>
                Al guardar el resultado, el pendiente pasa a resuelto y se
                guarda en su historial.
              </p>
            </div>
          </div>
        </div>

        <details className="prio-regla-details" id="regla-prioridad">
          <summary>
            <span>Ver orden automático · 4 criterios</span>
            <ChevronDown size={14} className="prio-chev" />
          </summary>
          <div className="prio-regla-pasos">
            <div className="prio-regla-paso">
              <span>1</span>
              <div>
                <b>Calificación mala</b>Llama y pregunta qué pasó.
              </div>
            </div>
            <div className="prio-regla-paso">
              <span>2</span>
              <div>
                <b>Cumpleaños</b>Saluda y ofrece la promo.
              </div>
            </div>
            <div className="prio-regla-paso">
              <span>3</span>
              <div>
                <b>Llamada pendiente</b>Cumple el seguimiento.
              </div>
            </div>
            <div className="prio-regla-paso">
              <span>4</span>
              <div>
                <b>Cliente regular</b>Busca mejorar su visita.
              </div>
            </div>
          </div>
        </details>

        <nav
          className="prio-estados"
          role="tablist"
          aria-label="Estado de prioridades"
        >
          {[
            { key: "Vencidas" as const, label: "Atrasadas", count: overdueCount },
            {
              key: "Pendientes" as const,
              label: "Sin vencer",
              count: pendingOnlyCount,
            },
            {
              key: "En seguimiento" as const,
              label: "En proceso",
              count: followupCount,
            },
            {
              key: "Atendidas" as const,
              label: "Resueltas",
              count: attendedCount,
            },
            { key: "Todos" as const, label: "Todas", count: allItems.length },
          ].map(tab => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.key}
              className={statusFilter === tab.key ? "activo" : ""}
              onClick={() => setStatusFilter(tab.key)}
            >
              {tab.label} <b>{tab.count}</b>
            </button>
          ))}
        </nav>

        <div className="panel prio-cola-panel">
          <div className="prio-cola-barra">
            <div
              className="prio-cola-chips"
              role="group"
              aria-label="Filtrar por tipo"
            >
              {(
                [
                  "Todos",
                  "Calidad mala",
                  "Cumpleaños",
                  "Seguimiento",
                  "Calidad",
                ] as const
              ).map(filter => (
                <button
                  key={filter}
                  type="button"
                  className={typeFilter === filter ? "activo" : ""}
                  onClick={() => setTypeFilter(filter)}
                >
                  {filter === "Calidad"
                    ? "Con opinión"
                    : filter === "Calidad mala"
                      ? "Calificación mala"
                      : filter === "Seguimiento"
                        ? "Con llamada"
                        : filter}
                </button>
              ))}
            </div>
            <label className="prio-cola-buscar">
              <Search size={14} />
              <input
                type="search"
                value={priorityQuery}
                onChange={event => setPriorityQuery(event.target.value)}
                placeholder="Buscar cliente, encargado o detalle…"
                aria-label="Buscar en prioridades"
              />
            </label>
            <span className="prio-cola-cuenta">
              {searchedItems.length} resultado
              {searchedItems.length === 1 ? "" : "s"}
            </span>
          </div>

          {searchedItems.length ? (
            <div className="prio-cola-lista">
              {visiblePriorityItems.map((item, index) => {
                const globalIndex = (priorityPage - 1) * priorityPageSize + index;
                const state = stateFor(item);
                const done = state.status === "done";
                const inProgress = state.status === "in_progress";
                const isFollowup = item.type === "Seguimiento";
                const isBirthday = item.type === "Cumpleaños";
                const due = state.dueDate
                  ? new Date(`${state.dueDate}T23:59:59`).getTime()
                  : 0;
                const overdue = Boolean(due) && due < Date.now() && !done;
                const dueSoon =
                  !done &&
                  Boolean(due) &&
                  due >= Date.now() &&
                  due - Date.now() <= 86400000;
                const expanded = expandedKey === item.key;
                return (
                  <article
                    className={`prio-cola-item ${done ? "is-done" : ""}`}
                    key={item.key}
                  >
                    <div className="prio-cola-fila">
                      <span
                        className={`prio-cola-num num ${item.tone === "bad" || overdue ? "alerta" : ""}`}
                      >
                        {String(globalIndex + 1).padStart(2, "0")}
                      </span>
                      <button
                        type="button"
                        className="prio-cola-info"
                        onClick={() =>
                          item.clientKey
                            ? onOpenClient(item.clientKey)
                            : onNavigate("birthdays")
                        }
                      >
                        <div className="prio-cola-tit">
                          <span
                            className={`prio-et ${item.tone === "bad" ? "rojo" : isBirthday ? "verde" : "neutro"}`}
                          >
                            {item.label}
                          </span>
                          <b>{item.title}</b>
                          {overdue && <span className="prio-et rojo">Atrasada</span>}
                          {dueSoon && !overdue && (
                            <span className="prio-et verde">Próxima</span>
                          )}
                          {done && <span className="prio-et verde">Resuelta</span>}
                        </div>
                        <p className="prio-cola-det">{item.detail}</p>
                        <div className="prio-cola-meta">
                          Para: {formatDate(state.dueDate)} · Encargado:{" "}
                          {state.responsible || "Sin encargado"}
                          {isFollowup ? " · Llamada pendiente" : ""}
                        </div>
                      </button>
                      <div className="prio-cola-acciones">
                        <span
                          className={`prio-et ${done || inProgress ? "verde" : "neutro"}`}
                        >
                          {done
                            ? "Resuelta"
                            : inProgress
                              ? "En proceso"
                              : "Sin empezar"}
                        </span>
                        <button
                          type="button"
                          className={`prio-btn-cola-pri ${done ? "es-reabrir" : ""}`}
                          disabled={saveMutation.isPending}
                          onClick={() =>
                            saveItem(item, {
                              status: nextPriorityStatus(state.status),
                            })
                          }
                          title="Avanzar el estado de este pendiente"
                        >
                          {done ? "Reabrir" : inProgress ? "Resolver" : "Empezar"}
                        </button>
                        <button
                          type="button"
                          className="prio-btn-cola-sec"
                          onClick={() =>
                            setExpandedKey(expanded ? null : item.key)
                          }
                          aria-expanded={expanded}
                        >
                          {expanded ? "Cerrar" : "Editar"}
                        </button>
                        <button
                          type="button"
                          className="prio-btn-ir"
                          onClick={() =>
                            item.clientKey
                              ? onOpenClient(item.clientKey)
                              : onNavigate("birthdays")
                          }
                          aria-label={`Abrir ficha de ${item.title}`}
                        >
                          <ArrowUpRight size={16} />
                        </button>
                      </div>
                    </div>
                    {expanded && (
                      <div className="priority-expanded">
                        <div className="priority-edit-row">
                          <label>
                            Encargado
                            <select
                              value={state.responsible}
                              onChange={event =>
                                updateDraft(item, {
                                  responsible: event.target.value,
                                })
                              }
                            >
                              <option value="">Sin encargado</option>
                              {systemUsers.map(user => (
                                <option
                                  key={user.id}
                                  value={
                                    user.name ||
                                    user.email ||
                                    `Usuario ${user.id}`
                                  }
                                >
                                  {user.name ||
                                    user.email ||
                                    `Usuario ${user.id}`}
                                </option>
                              ))}
                              {!systemUsers.some(
                                user =>
                                  (user.name || user.email) === state.responsible
                              ) &&
                                state.responsible && (
                                  <option value={state.responsible}>
                                    {state.responsible}
                                  </option>
                                )}
                            </select>
                          </label>
                          <label>
                            Para cuándo
                            <DatePickerField
                              value={state.dueDate}
                              onChange={value =>
                                updateDraft(item, { dueDate: value })
                              }
                              ariaLabel="Para cuándo"
                            />
                          </label>
                          <button
                            type="button"
                            className="priority-save"
                            disabled={saveMutation.isPending}
                            onClick={() => saveItem(item, {})}
                          >
                            {saveMutation.isPending ? "Guardando…" : "Guardar"}
                          </button>
                        </div>
                        <PriorityHistory priorityKey={item.key} />
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <Empty text="No hay prioridades con este filtro." />
          )}

          {notice && (
            <div className="success-notice" role="status">
              ✓ {notice}
            </div>
          )}
          {searchedItems.length > priorityPageSize && (
            <div className="priority-pagination">
              <button
                type="button"
                disabled={priorityPage === 1}
                onClick={() => setPriorityPage(value => Math.max(1, value - 1))}
              >
                Anterior
              </button>
              <span>
                Página {priorityPage} de {priorityPages} ·{" "}
                {searchedItems.length} prioridades
              </span>
              <button
                type="button"
                disabled={priorityPage === priorityPages}
                onClick={() =>
                  setPriorityPage(value => Math.min(priorityPages, value + 1))
                }
              >
                Siguiente
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="prio-banda">
        <img className="prio-banda-fondo" src="/fotos/hero-atencion.jpg" alt="" />
        <div className="prio-banda-caja">
          <h3>
            Una llamada hoy vale más{" "}
            <span className="titular-suave">
              que un descuento la próxima semana
            </span>
            .
          </h3>
          <p>
            Cuando llamas dentro de las primeras 24 horas tras una mala
            experiencia, la mayoría de los clientes vuelve a darte una
            oportunidad. Al registrar la llamada, su prioridad se cierra sola.
          </p>
          <button
            type="button"
            className="prio-cta-claro"
            onClick={() => onRegisterCall()}
          >
            Registrar una llamada
          </button>
        </div>
      </section>
    </>
  );
}

function Clients({
  onNavigate,
  records,
  allRecords,
  birthdays,
  profiles,
  logs,
  promotions,
  focus,
  focusClientKey,
  search,
  setSearch,
  qualityFilter,
  setQualityFilter,
  onReset,
  onBackToPriorities,
}: {
  records: RecordItem[];
  allRecords: RecordItem[];
  birthdays: RecordItem[];
  profiles: ClientProfile[];
  onNavigate: (page: Page, filter?: string, focus?: OverviewFocus) => void;
  logs: CallLog[];
  promotions: PromotionItem[];
  focus: OverviewFocus;
  focusClientKey: string | null;
  search: string;
  setSearch: (v: string) => void;
  qualityFilter: string;
  setQualityFilter: (v: string) => void;
  onReset: () => void;
  onBackToPriorities: () => void;
}) {
  const [segment, setSegment] = useState(() => {
    const saved = localStorage.getItem("coronel.clientsSegment");
    return ["Todos", "En riesgo", "Fiel", "Recurrente", "Nuevo"].includes(
      saved || ""
    )
      ? (saved as string)
      : "Todos";
  });
  useEffect(() => {
    localStorage.setItem("coronel.clientsSegment", segment);
  }, [segment]);
  const segmentLabel = (value: string) =>
    value === "En riesgo"
      ? "Por recuperar"
      : value === "Fiel"
        ? "Frecuentes"
        : value === "Recurrente"
          ? "Repiten"
          : value === "Nuevo"
            ? "Primera vez"
            : value;
  const [birthdayView, setBirthdayView] = useState<"week" | "month">("week");
  const [showAllClients, setShowAllClients] = useState(false);
  const [selected, setSelected] = useState<ClientProfile | null>(null);
  const [fraseActiva, setFraseActiva] = useState<string | null>(null);
  const repeated = profiles.filter(p => p.count > 1).length;
  const newClients = profiles.filter(p => p.segment === "Nuevo");
  const risk = profiles.filter(p => p.segment === "En riesgo");
  const visible = profiles
    .filter(p => segment === "Todos" || p.segment === segment)
    .filter(
      p => !fraseActiva || (p.comment || "").toLowerCase().includes(fraseActiva)
    )
    .sort((a, b) => {
      const segmentRank = (value: string) =>
        value === "En riesgo" ? 0 : value === "Fiel" ? 1 : value === "Recurrente" ? 2 : 3;
      const bySegment = segmentRank(a.segment) - segmentRank(b.segment);
      if (bySegment !== 0) return bySegment;
      return b.count - a.count;
    });
  const focusedProfile = focusClientKey
    ? profiles.find(profile => profile.key === focusClientKey)
    : null;
  const focusedHistory = focusClientKey
    ? allRecords
        .filter(record => clientKeyOf(record) === focusClientKey)
        .sort(
          (a, b) =>
            (parseDate(b.timestamp)?.getTime() || 0) -
            (parseDate(a.timestamp)?.getTime() || 0)
        )
    : [];
  const displayBirthdays =
    birthdayView === "month"
      ? birthdayRecordsWithin(allRecords, 0, 30)
      : birthdayRecordsWithin(allRecords, 0, 7);
  const wasCalled = (record: RecordItem) =>
    logs.some(
      log =>
        clientKeyOf({ phone: log.phone || "", clientName: log.clientName }) ===
        clientKeyOf(record)
    );
  const lastCallFor = (profile: ClientProfile) =>
    logs
      .filter(
        log =>
          clientKeyOf({ phone: log.phone || "", clientName: log.clientName }) ===
          profile.key
      )
      .sort((a, b) => {
        const left = new Date(b.callDate).getTime();
        const right = new Date(a.callDate).getTime();
        return (Number.isNaN(left) ? 0 : left) - (Number.isNaN(right) ? 0 : right);
      })[0];
  if (focusedProfile)
    return (
      <>
        <div className="page-intro priority-detail-intro">
          <div>
            <Pill tone="red">DETALLE DE PRIORIDAD</Pill>
            <h2>{focusedProfile.name}</h2>
            <p>
              {focusedProfile.phone || "Sin teléfono"} ·{" "}
              {segmentLabelFor(focusedProfile.segment)} · {focusedProfile.count} encuesta(s).
              Aquí puedes revisar todo lo que el cliente comentó antes de
              llamar.
            </p>
          </div>
          <button className="back-priority-button" onClick={onBackToPriorities}>
            ← Volver a Prioridades
          </button>
        </div>
        <div className="client-sheet-info priority-detail-info">
          <div>
            <small>TELÉFONO</small>
            <b>
              {focusedProfile.phone ? (
                <a className="client-contact-link" href={`tel:${focusedProfile.phone.replace(/[^\d+]/g, "")}`}>
                  {focusedProfile.phone}
                </a>
              ) : (
                "Sin teléfono"
              )}
            </b>
          </div>
          <div>
            <small>GRUPO</small>
            <b className={focusedProfile.segment === "En riesgo" ? "segment-risk" : ""}>
              {segmentLabelFor(focusedProfile.segment)}
            </b>
          </div>
          <div>
            <small>ENCUESTAS</small>
            <b>{focusedProfile.count}</b>
          </div>
          <div>
            <small>ÚLTIMA ACTUALIZACIÓN</small>
            <b>
              {focusedHistory[0]
                ? formatDateTime(focusedHistory[0].timestamp)
                : "Sin visitas"}
            </b>
          </div>
        </div>
        <section className="panel priority-detail-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">HISTORIAL COMPLETO DEL CONTACTO</p>
              <h3>Qué dijo en cada encuesta</h3>
            </div>
            <Pill
              tone={focusedProfile.segment === "En riesgo" ? "red" : "blue"}
            >
              {focusedHistory.length} registros
            </Pill>
          </div>
          {focusedHistory.length ? (
            <div className="contact-history">
              {focusedHistory.map(record => (
                <article className="contact-history-item" key={record.id}>
                  <div className="contact-history-head">
                    <b>{formatDateTime(record.timestamp)}</b>
                    <Pill
                      tone={
                        clean(record.quality) === "malo"
                          ? "red"
                          : clean(record.quality) === "regular"
                            ? "orange"
                            : "green"
                      }
                    >
                      {record.quality || "Sin calidad"}
                    </Pill>
                  </div>
                  <p>
              {record.comment ||
                (record.quality
                  ? `No dejó comentario. Calificó ${record.quality}.`
                  : "No dejó comentario.")}
            </p>
                  <small>
                    Producto o categoría: {record.dish || "No indicado"} ·
                    Registrado por: {displayServer(record.registeredBy)}
                  </small>
                </article>
              ))}
            </div>
          ) : (
            <Empty text="No hay otras encuestas asociadas a este contacto." />
          )}
        </section>
        <section className="panel priority-detail-next">
          <div>
            <p className="eyebrow">SIGUIENTE PASO</p>
            <h3>Registrar la llamada con contexto</h3>
            <p className="muted">
              Usa el historial anterior para explicar qué ocurrió y ofrecer una
              recuperación concreta.
            </p>
          </div>
          <button
            className="small-action"
            onClick={() => setSelected(focusedProfile)}
          >
            <Phone size={14} /> Registrar llamada
          </button>
        </section>
        {selected && (
          <ClientSheet
            profile={selected}
            logs={logs}
            onClose={() => setSelected(null)}
          />
        )}
      </>
    );
  if (focus === "birthdays")
    return (
      <>
        <div className="page-intro">
          <div>
            <Pill tone="orange">ACCIÓN: CUMPLEAÑOS</Pill>
            <h2>Próximos cumpleaños</h2>
            <p>
              Esta vista muestra únicamente los clientes que cumplen años hoy o
              dentro de los próximos siete días.
            </p>
          </div>
        </div>
        <section className="panel focused-action-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">LLAMAR ESTA SEMANA</p>
              <h3>Lista exacta de cumpleaños</h3>
            </div>
            <Cake size={23} color="#ef8354" />
          </div>
          {displayBirthdays.length ? (
            displayBirthdays.map(r => (
              <div className="birthday-row" key={r.id}>
                <span className="birthday-date">{formatBirthday(r.birthday)}</span>
                <span>
                  <b>{r.clientName || "Cliente sin nombre"}</b>
                  <small>{r.phone || "Sin teléfono"}</small>
                </span>
                {wasCalled(r) && <Pill tone="green">Llamado</Pill>}
                <button
                  className="small-action"
                  onClick={() =>
                    setSelected(
                      profiles.find(p => p.key === clientKeyOf(r)) ?? null
                    )
                  }
                >
                  <Phone size={12} /> Registrar llamada
                </button>
              </div>
            ))
          ) : (
            <Empty text="No hay cumpleaños próximos." />
          )}
        </section>
        {selected && (
          <ClientSheet
            profile={selected}
            logs={logs}
            onClose={() => setSelected(null)}
          />
        )}
      </>
    );
  if (focus === "recover")
    return (
      <>
        <div className="page-intro">
          <div>
            <Pill tone="orange">ACCIÓN: MEJORAR</Pill>
            <h2>Clientes a recuperar</h2>
            <p>
              Lista exacta de clientes con calidad Mala o Regular, con su
              comentario y opción de llamada.
            </p>
          </div>
        </div>
        <section className="panel focused-action-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">REVISAR Y RECUPERAR</p>
              <h3>Clientes que requieren seguimiento</h3>
            </div>
            <AlertTriangle size={23} color="#ef8354" />
          </div>
          {risk.length ? (
            risk.map(p => (
              <div className="risk-row" key={p.key}>
                <Face
                  tone={clean(p.quality) === "malo" ? "bad" : "neutral"}
                  size="sm"
                />
                <span>
                  <b>{p.name}</b>
                  <small>
                    {p.phone || "Sin teléfono"} · {p.quality} ·{" "}
                    {noCommentLabel(p)}
                  </small>
                </span>
                <button className="small-action" onClick={() => setSelected(p)}>
                  <Phone size={12} /> Llamar
                </button>
              </div>
            ))
          ) : (
            <Empty text="No hay clientes a recuperar." />
          )}
        </section>
        {selected && (
          <ClientSheet
            profile={selected}
            logs={logs}
            onClose={() => setSelected(null)}
          />
        )}
      </>
    );
  if (focus === "bad")
    return (
      <>
        <div className="page-intro">
          <div>
            <Pill tone="red">ACCIÓN: CALIDAD MALA</Pill>
            <h2>Clasificaciones Mala</h2>
            <p>
              Esta vista muestra las respuestas con calidad Mala. Llama y pide
              contexto aunque el cliente no haya dejado comentario.
            </p>
          </div>
        </div>
        <section className="panel focused-action-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">REVISAR Y RECUPERAR</p>
              <h3>Lista exacta de clasificación Mala</h3>
            </div>
            <Face tone="bad" size="md" />
          </div>
          {visible.length ? (
            visible.map(p => (
              <div className="risk-row" key={p.key}>
                <Face tone="bad" size="sm" />
                <span>
                  <b>{p.name}</b>
                  <small>
                    {p.phone || "Sin teléfono"} ·{" "}
                    {clientSignal(p)}
                  </small>
                </span>
                <button className="small-action" onClick={() => setSelected(p)}>
                  <Phone size={12} /> Llamar
                </button>
              </div>
            ))
          ) : (
            <Empty text="No hay clasificaciones Mala." />
          )}
        </section>
        {selected && (
          <ClientSheet
            profile={selected}
            logs={logs}
            onClose={() => setSelected(null)}
          />
        )}
      </>
    );
  return (
    <>
      <section className="clients-command">
        <div className="clients-command-copy">
          <p className="eyebrow">TUS CLIENTES</p>
          <h2>¿A quién puedes llamar hoy?</h2>
          <p>
            Primero aparecen los que conviene llamar. Toca un nombre para ver su
            ficha y registrar la llamada.
          </p>
        </div>
      </section>

      <section className="clientes-datos" aria-label="Resumen de clientes">
        <span>
          <b>{profiles.length}</b> clientes
        </span>
        <span>
          <b className="alerta">
            {profiles.filter(p => p.segment === "En riesgo").length}
          </b>{" "}
          por recuperar
        </span>
        <span>
          <b>{profiles.filter(p => p.segment === "Recurrente").length}</b>{" "}
          repiten
        </span>
        <span>
          <b>{profiles.filter(p => p.segment === "Nuevo").length}</b> primera vez
        </span>
      </section>

      <BusinessGuide
        title="Cómo usar tus clientes"
        steps={[
          "Elige un grupo: todos, por recuperar, frecuentes, repiten o primera vez.",
          "Busca al cliente o revisa la lista de prioridad.",
          "Pulsa Registrar para anotar la llamada y el resultado.",
        ]}
      />

      <div className="segment-tabs clients-segments">
        {["Todos", "En riesgo", "Fiel", "Recurrente", "Nuevo"]
          .filter(s => {
            if (s === "Todos" || s === segment) return true;
            return profiles.filter(p => p.segment === s).length > 0;
          })
          .map(s => (
          <button
            key={s}
            className={segment === s ? "selected" : ""}
            onClick={() => {
              setSegment(s);
              setShowAllClients(false);
            }}
          >
            {segmentLabel(s)}
            <span>
              {s === "Todos"
                ? profiles.length
                : profiles.filter(p => p.segment === s).length}
            </span>
          </button>
        ))}
      </div>

      <div className="clients-workspace">
        <section className="panel clients-list-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">CLIENTES · {segmentLabel(segment).toUpperCase()}</p>
              <h3>{visible.length} clientes</h3>
            </div>
            <span className="clients-list-note">
              {fraseActiva ? (
                <button
                  type="button"
                  className="clients-frase-filtro"
                  onClick={() => setFraseActiva(null)}
                  title="Quitar el filtro"
                >
                  Dijeron «{fraseActiva}» · quitar
                  <X size={13} />
                </button>
              ) : search.trim() ? (
                <button
                  type="button"
                  className="clients-frase-filtro"
                  onClick={() => setSearch("")}
                  title="Limpiar búsqueda"
                >
                  Filtro: «{search.trim()}» · quitar
                  <X size={13} />
                </button>
              ) : (
                `${repeated} han venido más de una vez`
              )}
            </span>
          </div>
          {visible.length ? (
            <>
              <div className="clients-list">
                {visible
                  .slice(0, showAllClients ? visible.length : 15)
                  .map(profile => {
                    const lastCall = lastCallFor(profile);
                    return (
                      <button
                        className={`clients-row ${profile.segment === "En riesgo" ? "is-risk" : ""}`}
                        key={profile.key}
                        onClick={() => setSelected(profile)}
                      >
                        <span className="clients-avatar">
                          {profile.name
                            .split(" ")
                            .slice(0, 2)
                            .map(part => part.charAt(0))
                            .join("")
                            .toUpperCase() || "?"}
                        </span>
                        <span className="clients-row-main">
                          <span className="clients-row-title">
                            <b>{profile.name}</b>
                            <Pill
                              tone={
                                clean(profile.quality) === "malo"
                                  ? "red"
                                  : clean(profile.quality) === "regular"
                                    ? "orange"
                                    : clean(profile.quality) === "bueno"
                                      ? "green"
                                      : "blue"
                              }
                            >
                              {clean(profile.quality) === "malo"
                                ? "MALO"
                                : clean(profile.quality) === "regular"
                                  ? "REGULAR"
                                  : clean(profile.quality) === "bueno"
                                    ? "BUENO"
                                    : "SIN DATO"}
                            </Pill>
                          </span>
                          <small>
                            {profile.phone || "Sin teléfono"} ·{" "}
                            {noCommentLabel(profile)}
                          </small>
                          <span className="clients-row-meta">
                            <span>{profile.count} visita{profile.count === 1 ? "" : "s"}</span>
                            <span>Última opinión: {profile.quality || "Sin dato"}</span>
                            {lastCall && (
                              <span>
                                Última llamada {formatDate(lastCall.callDate)}
                              </span>
                            )}
                          </span>
                          {profile.comment?.trim() ? (
                            <small className="clients-last-comment">
                              “{profile.comment}”
                            </small>
                          ) : null}
                        </span>
                        <span className="clients-row-action">
                          <Phone size={14} />
                          <span className="clients-row-action-label">Llamar</span>
                        </span>
                      </button>
                    );
                  })}
              </div>
              {visible.length > 15 && !showAllClients && (
                <button
                  className="clients-load-more"
                  onClick={() => setShowAllClients(true)}
                >
                  Ver los {visible.length - 15} restantes <ChevronDown size={15} />
                </button>
              )}
            </>
          ) : (
            <div style={{ display: "grid", gap: "10px", justifyItems: "center", paddingBottom: "8px" }}>
              <Empty text="No hay clientes en este segmento con la búsqueda actual." />
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "center" }}>
                {segment !== "Todos" && profiles.length > 0 && (
                  <button
                    type="button"
                    className="clients-frase-filtro"
                    onClick={() => {
                      setSegment("Todos");
                      setShowAllClients(false);
                    }}
                  >
                    Ver los {profiles.length} en Todos
                  </button>
                )}
                {(search.trim() || qualityFilter !== "Todos" || fraseActiva) && (
                  <button
                    type="button"
                    className="clients-frase-filtro"
                    onClick={() => {
                      setFraseActiva(null);
                      onReset();
                    }}
                  >
                    Limpiar filtros
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
        <aside className="clients-side">
          <section className="panel clients-birthday-panel">
            <div className="panel-head">
              <div>
                <p className="eyebrow">AGENDA</p>
                <h3>Cumpleaños</h3>
              </div>
              <div className="birthday-range-controls">
                <button
                  className={birthdayView === "week" ? "selected" : ""}
                  onClick={() => setBirthdayView("week")}
                >
                  Semana
                </button>
                <button
                  className={birthdayView === "month" ? "selected" : ""}
                  onClick={() => setBirthdayView("month")}
                >
                  Mes
                </button>
              </div>
            </div>
            {displayBirthdays.length ? (
              displayBirthdays.slice(0, 4).map(r => (
                <div className="birthday-row" key={r.id}>
                  <PartyPal index={palIndexFor(clientKeyOf(r))} mini />
                  <span className="birthday-date">{formatBirthday(r.birthday)}</span>
                  <span>
                    <b>{r.clientName || "Cliente sin nombre"}</b>
                    <small>{r.phone || "Sin teléfono"}</small>
                  </span>
                  {wasCalled(r) && <Pill tone="green">Llamado</Pill>}
                  <button
                    className="clients-mini-call"
                    onClick={() =>
                      setSelected(
                        profiles.find(p => p.key === clientKeyOf(r)) ?? null
                      )
                    }
                    aria-label={`Registrar llamada de ${r.clientName || "cliente"}`}
                  >
                    <Phone size={13} />
                  </button>
                </div>
              ))
            ) : (
              <Empty text="No hay cumpleaños próximos." />
            )}
            <button className="panel-link" onClick={() => onNavigate("birthdays")}>
              Abrir agenda de cumpleaños <ChevronRight size={15} />
            </button>
          </section>
          {logs.length > 0 && (
            <section className="panel clients-calls-panel">
            <div className="panel-head">
              <div>
                <p className="eyebrow">SEGUIMIENTO</p>
                <h3>Últimas llamadas</h3>
              </div>
              <Pill tone="blue">{logs.length}</Pill>
            </div>
            {logs.slice(0, 3).map(log => (
              <div className="call-history-row" key={log.id}>
                <Phone size={14} />
                <span>
                  <b>{log.clientName}</b>
                  <small>
                    {formatDateTime(log.callDate)} · {log.outcome}
                    {log.nextCallDate
                      ? ` · Próxima: ${formatDateTime(log.nextCallDate)}`
                      : ""}
                  </small>
                </span>
              </div>
            ))}
          </section>
          )}
        
          <section className="panel clientes-frases">
            <div className="panel-head">
              <div>
                <h3>Frases que se repiten</h3>
              </div>
            </div>
            <div className="clientes-frases-lista">
              {(() => {
                const frases: { texto: string; tipo: "bien" | "mal" }[] = [
                  { texto: "buena atención", tipo: "bien" },
                  { texto: "buen servicio", tipo: "bien" },
                  { texto: "muy rico", tipo: "bien" },
                  { texto: "estoy contenta", tipo: "bien" },
                  { texto: "mucha higiene", tipo: "bien" },
                  { texto: "sabor", tipo: "bien" },
                  { texto: "mala atención", tipo: "mal" },
                  { texto: "demora", tipo: "mal" },
                ];
                const cuenta = new Map<string, { n: number; tipo: "bien" | "mal" }>();
                profiles.forEach(profile => {
                  const texto = (profile.comment || "").toLowerCase();
                  if (!texto) return;
                  frases.forEach(({ texto: frase, tipo }) => {
                    if (!texto.includes(frase)) return;
                    const actual = cuenta.get(frase);
                    cuenta.set(frase, { n: (actual?.n ?? 0) + 1, tipo });
                  });
                });
                const top = Array.from(cuenta.entries())
                  .filter(([, valor]) => valor.n >= 2)
                  .sort((a, b) => b[1].n - a[1].n)
                  .slice(0, 5);
                if (!top.length) {
                  return (
                    <small className="muted">
                      Aún no hay comentarios que se repitan.
                    </small>
                  );
                }
                return top.map(([frase, valor]) => {
                  const esActiva = fraseActiva === frase;
                  return (
                    <button
                      type="button"
                      className={`clientes-frase ${valor.tipo} ${esActiva ? "activa" : ""}`}
                      key={frase}
                      onClick={() =>
                        setFraseActiva(fraseActiva === frase ? null : frase)
                      }
                      title={
                        esActiva
                          ? "Quitar el filtro"
                          : `Ver quiénes dijeron "${frase}"`
                      }
                      aria-pressed={esActiva}
                    >
                      <span className="frase-texto">
                        {frase.charAt(0).toUpperCase() + frase.slice(1)}
                      </span>
                      <b>{valor.n}</b>
                    </button>
                  );
                });
              })()}
            </div>
            <small className="clientes-frases-nota">
              Contado sobre los comentarios de tus clientes. Pulsa una frase para
              ver quiénes la dijeron.
            </small>
          </section>
</aside>
      </div>
      {selected && (
        <ClientSheet
            profile={selected}
            logs={logs}
            onClose={() => setSelected(null)}
          />
      )}
    </>
  );
}

function ClientFilterBar({
  search,
  setSearch,
  qualityFilter,
  setQualityFilter,
  onReset,
}: {
  search: string;
  setSearch: (v: string) => void;
  qualityFilter: string;
  setQualityFilter: (v: string) => void;
  onReset: () => void;
}) {
  return (
    <div className="client-filter-wrap">
      <div className="client-filter-title">
        <Users size={16} />
        <b>Filtrar base de clientes</b>
      </div>
      <div className="search-box">
        <Search size={16} />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Buscar solo en la base de clientes…"
        />
      </div>
      <div className="filter-group">
        <span>Calidad</span>
        {["Todos", "Bueno", "Regular", "Malo", "Sin calificar"].map(value => (
          <button
            key={value}
            className={qualityFilter === value ? "selected" : ""}
            onClick={() => setQualityFilter(value)}
          >
            {value}
          </button>
        ))}
      </div>
      <button className="reset-button" onClick={onReset}>
        Limpiar
      </button>
    </div>
  );
}

function QuickCallPicker({
  profiles,
  onClose,
  onSelect,
  initialQuery = "",
}: {
  profiles: ClientProfile[];
  onClose: () => void;
  onSelect: (profile: ClientProfile) => void;
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const dialogRef = useDialogFocus(true, onClose);
  const search = normalizeText(query.trim());
  const results = profiles
    .filter(profile => {
      if (!search) return true;
      return normalizeText(
        `${profile.name} ${profile.phone || ""} ${profile.segment}`
      ).includes(search);
    })
    .sort((a, b) => {
      const rank = (value: string) => (value === "En riesgo" ? 0 : 1);
      return rank(a.segment) - rank(b.segment) || b.count - a.count;
    })
    .slice(0, 10);

  return createPortal(
    <div className="quick-call-backdrop" onClick={onClose}>
      <div
        className="quick-call-modal"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Elegir cliente para registrar llamada"
        onClick={event => event.stopPropagation()}
      >
        <div className="quick-call-head">
          <div>
            <p className="eyebrow">REGISTRAR LLAMADA</p>
            <h3>¿A quién llamaste?</h3>
            <p className="muted">
              Busca por nombre o teléfono. Primero aparecen los clientes por
              recuperar.
            </p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>
        <label className="quick-call-search">
          <Search size={15} />
          <input
            autoFocus
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Nombre o teléfono del cliente…"
          />
        </label>
        <div className="quick-call-results">
          {results.map(profile => (
            <button
              className="quick-call-result"
              key={profile.key}
              onClick={() => onSelect(profile)}
            >
              <span className="clients-avatar">
                {profile.name
                  .split(" ")
                  .slice(0, 2)
                  .map(part => part.charAt(0))
                  .join("")
                  .toUpperCase() || "?"}
              </span>
              <span>
                <b>{profile.name}</b>
                <small>
                  {profile.phone || "Sin teléfono"} ·{" "}
                  {segmentLabelFor(profile.segment)}
                </small>
              </span>
              <span className="quick-call-pick">Elegir</span>
            </button>
          ))}
          {!results.length && (
            <Empty text="No encontré un cliente con ese nombre o teléfono." />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

function QuickRedeemModal({
  logs,
  onClose,
}: {
  logs: CallLog[];
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [redeemedNotice, setRedeemedNotice] = useState("");
  const dialogRef = useDialogFocus(true, onClose);
  const utils = trpc.useUtils();
  const markRedeemed = trpc.calls.markRedeemed.useMutation({
    onSuccess: async updated => {
      await Promise.all([
        utils.calls.list.invalidate(),
        utils.birthdayCampaigns.list.invalidate(),
        utils.priorities.list.invalidate(),
      ]);
      setRedeemedNotice(
        `✓ Promoción de ${updated.clientName} marcada como redimida.`
      );
      window.setTimeout(() => setRedeemedNotice(""), 4000);
    },
  });
  const search = normalizeText(query.trim());
  const matches = logs
    .filter(log => {
      if (!search) return true;
      return normalizeText(
        `${log.clientName} ${log.phone || ""} ${log.promotion || ""}`
      ).includes(search);
    })
    .slice(0, 12);

  return createPortal(
    <div className="quick-call-backdrop" onClick={onClose}>
      <div
        className="quick-call-modal quick-redeem-modal"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Canjear promoción ofrecida"
        onClick={event => event.stopPropagation()}
      >
        <div className="quick-call-head">
          <div>
            <p className="eyebrow">CANJE EN LOCAL</p>
            <h3>Canjear promoción ofrecida</h3>
            <p className="muted">
              Busca al cliente por nombre o teléfono y marca su promoción como
              redimida en un clic.
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>
        <label className="quick-call-search">
          <Search size={15} />
          <input
            autoFocus
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Nombre, teléfono o promoción…"
          />
        </label>
        {redeemedNotice && (
          <div className="success-notice" role="status">
            {redeemedNotice}
          </div>
        )}
        {markRedeemed.error && (
          <p className="form-error">{markRedeemed.error.message}</p>
        )}
        <div className="qr-list">
          {matches.map(log => (
            <div className="qr-row" key={log.id}>
              <div className="qr-info">
                <b>{log.clientName}</b>
                <small>
                  {log.phone || "Sin teléfono"} · {log.promotion}
                </small>
                <span className="qr-date">
                  Ofrecida el {formatDate(log.callDate)}
                </span>
              </div>
              <button
                type="button"
                className="qr-btn"
                disabled={markRedeemed.isPending}
                onClick={() => markRedeemed.mutate({ id: log.id })}
              >
                Canjear
              </button>
            </div>
          ))}
          {!matches.length && (
            <Empty
              text={
                logs.length
                  ? "No hay promociones pendientes que coincidan con esa búsqueda."
                  : "No quedan promociones pendientes por redimir."
              }
            />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

/**
 * Ficha del cliente: primero quién es y qué dijo, después el historial y al
 * final la acción. Antes se abría el formulario directamente y el equipo tenía
 * que anotar una llamada sin saber qué había pasado antes.
 */
function ClientSheet({
  profile,
  logs,
  onClose,
}: {
  profile: ClientProfile;
  logs: CallLog[];
  onClose: () => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const dialogRef = useDialogFocus(true, onClose);
  const utils = trpc.useUtils();
  const markRedeemed = trpc.calls.markRedeemed.useMutation({
    onSuccess: () =>
      Promise.all([
        utils.calls.list.invalidate(),
        utils.birthdayCampaigns.list.invalidate(),
        utils.priorities.list.invalidate(),
      ]),
  });

  const historial = logs
    .filter(log => log.clientKey === profile.key)
    .slice()
    .sort(
      (a, b) =>
        new Date(b.callDate).getTime() - new Date(a.callDate).getTime()
    )
    .slice(0, 6);
  const pendingPromoLog = historial.find(
    log => hasOfferedPromotion(log.promotion) && !log.promotionRedeemed
  );

  const fecha = (valor: Date | string) =>
    new Intl.DateTimeFormat("es-PE", {
      day: "2-digit",
      month: "short",
    })
      .format(new Date(valor))
      .replace(".", "");

  const iniciales =
    profile.name
      .split(" ")
      .slice(0, 2)
      .map(parte => parte.charAt(0))
      .join("")
      .toUpperCase() || "?";

  const calidad = clean(profile.quality);
  const etiquetaCalidad =
    calidad === "malo"
      ? "Malo"
      : calidad === "regular"
        ? "Regular"
        : calidad === "bueno"
          ? "Bueno"
          : "Sin dato";

  const telefono = (profile.phone || "").replace(/[^0-9]/g, "");
  const waHref = telefono ? `https://wa.me/51${telefono}` : null;

  if (showForm) {
    return (
      <CallLogForm
        profile={profile}
        logs={logs}
        onClose={onClose}
        onSaved={() => setShowForm(false)}
      />
    );
  }

  return (
    <div
      className="client-sheet"
      role="dialog"
      aria-modal="true"
      aria-label={`Ficha de ${profile.name || "cliente"}`}
      ref={dialogRef}
    >
      <div className="client-sheet-top">
        <span className={`client-sheet-avatar ${calidad}`}>{iniciales}</span>
        <div className="client-sheet-id">
          <b>{profile.name || "Cliente sin nombre"}</b>
          <small>
            {profile.phone || "Sin teléfono"} · {profile.count}{" "}
            {profile.count === 1 ? "visita" : "visitas"}
          </small>
        </div>
        <button
          type="button"
          className="client-sheet-close"
          onClick={onClose}
          aria-label="Cerrar la ficha"
        >
          <X size={16} />
        </button>
      </div>

      <div className="client-sheet-tags">
        <span className={`client-sheet-tag ${calidad}`}>{etiquetaCalidad}</span>
        <span className="client-sheet-tag neutro">{profile.segment}</span>
        {profile.birthday ? (
          <span className="client-sheet-tag neutro">
            Cumpleaños {profile.birthday}
          </span>
        ) : null}
        {profile.dish ? (
          <span className="client-sheet-tag neutro">{profile.dish}</span>
        ) : null}
      </div>

      <div className="client-sheet-block">
        <h4>Lo que dijo</h4>
        {profile.comment?.trim() ? (
          <p className="client-sheet-quote">“{profile.comment}”</p>
        ) : (
          <p className="client-sheet-quote vacio">
            No dejó comentario. Vale preguntarle cómo le fue.
          </p>
        )}
      </div>

      {pendingPromoLog && (
        <div className="cs-promo-pending">
          <div className="cs-promo-copy">
            <span className="cs-promo-eyebrow">PROMOCIÓN POR CANJEAR</span>
            <b>{pendingPromoLog.promotion}</b>
            <small>Ofrecida el {fecha(pendingPromoLog.callDate)}</small>
          </div>
          <button
            type="button"
            className="cs-promo-btn"
            disabled={markRedeemed.isPending}
            onClick={() => markRedeemed.mutate({ id: pendingPromoLog.id })}
          >
            {markRedeemed.isPending ? "Guardando…" : "✓ Marcar como redimida"}
          </button>
        </div>
      )}

      <div className="client-sheet-block">
        <h4>Llamadas anteriores</h4>
        {historial.length ? (
          <ul className="client-sheet-historial">
            {historial.map(log => (
              <li key={log.id}>
                <span className="cs-fecha">{fecha(log.callDate)}</span>
                <span className="cs-detalle">
                  <b>{log.outcome}</b>
                  {log.promotion ? ` · ${log.promotion}` : ""}
                  {log.promotionRedeemed ? " · sí usó la promo" : ""}
                  {log.recoveryResult ? ` · ${log.recoveryResult}` : ""}
                  {log.notes ? (
                    <small>“{log.notes}”</small>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="client-sheet-vacio">
            Todavía no lo has llamado. Esta sería la primera.
          </p>
        )}
      </div>

      <div className="client-sheet-acciones">
        {waHref ? (
          <a
            className="client-sheet-btn fantasma"
            href={waHref}
            target="_blank"
            rel="noreferrer"
          >
            <MessageSquareText size={15} /> WhatsApp
          </a>
        ) : null}
        <button
          type="button"
          className="client-sheet-btn principal"
          onClick={() => setShowForm(true)}
        >
          <Phone size={15} /> Registrar llamada
        </button>
      </div>
    </div>
  );
}

function CallLogForm({
  profile,
  onClose,
  initialPromotion,
  campaignStage,
  campaignChannel,
  logs = [],
  onSaved,
}: {
  profile: ClientProfile;
  onClose: () => void;
  initialPromotion?: string;
  campaignStage?: CampaignStage;
  campaignChannel?: CampaignChannel;
  logs?: CallLog[];
  onSaved?: (
    profile: ClientProfile,
    meta?: { priorityResolved: boolean }
  ) => void;
}) {
  const utils = trpc.useUtils();
  const promotionsQuery = trpc.promotions.list.useQuery();
  const responsibleQuery = trpc.responsibleUsers.list.useQuery();
  const priorityKey =
    profile.segment === "En riesgo" ? `risk-${profile.key}` : undefined;
  const create = trpc.calls.create.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.calls.list.invalidate(),
        utils.birthdayCampaigns.list.invalidate(),
        utils.priorities.list.invalidate(),
      ]);
      onSaved?.(profile, {
        priorityResolved: Boolean(priorityKey) && resolvesPriority,
      });
      onClose();
    },
  });
  const options =
    (promotionsQuery.data as PromotionItem[] | undefined)?.map(
      item => item.name
    ) ?? promotionCatalog;
  const [outcome, setOutcome] = useState("Contactado");
  const [promotion, setPromotion] = useState(initialPromotion || options[0]);
  useEffect(() => {
    if (initialPromotion) setPromotion(initialPromotion);
    else if (!promotion && options[0]) setPromotion(options[0]);
  }, [initialPromotion, options]);
  const [promotionRedeemed, setPromotionRedeemed] = useState(false);
  const [recoveryResult, setRecoveryResult] = useState("Pendiente");
  const [nextCallDate, setNextCallDate] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [notes, setNotes] = useState("");
  const [callDate, setCallDate] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const resolvesPriority =
    Boolean(priorityKey) && !/no contest|inválid|invald/i.test(outcome);
  const dialogRef = useDialogFocus(true, onClose);
  const clientLogs = logs
    .filter(log => log.clientKey === profile.key)
    .sort(
      (a, b) => new Date(b.callDate).getTime() - new Date(a.callDate).getTime()
    );
  const initials =
    profile.name
      .split(" ")
      .slice(0, 2)
      .map(part => part.charAt(0))
      .join("")
      .toUpperCase() || "?";
  const isRisk = profile.segment === "En riesgo";
  const outcomes = [
    "Contactado",
    "Promoción aceptada",
    "Pidió devolución de llamada",
    "No contestó",
    "Número inválido",
  ] as const;

  return createPortal(
    <div
      className="modal-backdrop call-modal-backdrop"
      onClick={event => {
        event.stopPropagation();
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="call-modal call-modal-v2"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Registrar llamada"
        onClick={event => event.stopPropagation()}
      >
        <div className="cm-head">
          <div className="cm-head-left">
            <span className={`cm-avatar ${isRisk ? "riesgo" : ""}`}>
              {initials}
            </span>
            <div className="cm-head-meta">
              <p className="cm-eyebrow">SEGUIMIENTO DE CONTACTO</p>
              <h3>{profile.name}</h3>
              <div className="cm-sub">
                {profile.phone ? (
                  <a
                    className="cm-phone"
                    href={`tel:${profile.phone.replace(/[^\d+]/g, "")}`}
                  >
                    <Phone size={13} /> {profile.phone}
                  </a>
                ) : (
                  <span>Sin teléfono</span>
                )}
                <span className={`cm-seg ${isRisk ? "riesgo" : ""}`}>
                  {segmentLabelFor(profile.segment)}
                </span>
                <span className="cm-encuestas">
                  {plural(profile.count, "encuesta", "encuestas")}
                </span>
              </div>
              {campaignStage && (
                <small className="cm-campaign">
                  Campaña: {campaignStage} · Canal: {campaignChannel || "llamada"}
                </small>
              )}
            </div>
          </div>
          <button
            type="button"
            className="cm-close"
            onClick={onClose}
            aria-label="Cerrar"
          >
            <X size={16} />
          </button>
        </div>

        {clientLogs.length > 0 && (
          <details className="cm-history">
            <summary>
              <span>
                Historial anterior ·{" "}
                {plural(clientLogs.length, "llamada", "llamadas")}
              </span>
              <ChevronDown size={14} className="cm-chev" />
            </summary>
            <div className="cm-history-list">
              {clientLogs.slice(0, 5).map(log => (
                <article className="cm-history-item" key={log.id}>
                  <div className="cm-history-top">
                    <strong>{formatDateTime(log.callDate)}</strong>
                    <span className="cm-history-outcome">{log.outcome}</span>
                  </div>
                  <p>
                    {log.promotion || "Sin promoción"} ·{" "}
                    {log.recoveryResult || "Sin resultado"}
                  </p>
                  <small>
                    {log.nextCallDate
                      ? `Próxima: ${formatDateTime(log.nextCallDate)}`
                      : "Sin próxima llamada"}{" "}
                    · Responsable: {log.assignedTo || "Sin asignar"}
                  </small>
                </article>
              ))}
            </div>
          </details>
        )}

        <div className="cm-body">
          <div className="cm-outcomes-block">
            <span className="cm-label">¿Qué pasó en la llamada?</span>
            <div
              className="cm-outcomes"
              role="group"
              aria-label="Resultado de la llamada"
            >
              {outcomes.map(item => {
                const isNegative = /no contest|inválid/i.test(item);
                const active = outcome === item;
                return (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={active}
                    className={`cm-pill ${active ? "activo" : ""} ${active && isNegative ? "negativo" : ""}`}
                    onClick={() => setOutcome(item)}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="cm-grid">
            <label className="cm-field">
              <span>Fecha y hora</span>
              <input
                type="datetime-local"
                value={callDate}
                onChange={e => setCallDate(e.target.value)}
              />
            </label>
            <label className="cm-field">
              <span>Motivo / resultado del seguimiento</span>
              <select
                value={recoveryResult}
                onChange={e => setRecoveryResult(e.target.value)}
              >
                <option>Pendiente</option>
                <option>Cliente recuperado</option>
                <option>Cliente no recuperado</option>
                <option>Promoción aceptada</option>
                <option>Por cumpleaños</option>
                <option>Premio por cliente fiel</option>
                <option>No aplica</option>
              </select>
            </label>
          </div>

          <div className="cm-promo-row">
            <label className="cm-field">
              <span>Promoción ofrecida</span>
              <select
                value={promotion}
                onChange={e => setPromotion(e.target.value)}
              >
                {options.map(item => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label className={`cm-check ${promotionRedeemed ? "activo" : ""}`}>
              <input
                type="checkbox"
                checked={promotionRedeemed}
                onChange={e => setPromotionRedeemed(e.target.checked)}
              />
              <span>Promoción redimida</span>
            </label>
          </div>

          <div className="cm-followup">
            <span className="cm-followup-title">Próxima llamada (opcional)</span>
            <div className="cm-grid">
              <label className="cm-field">
                <span>Fecha de próxima llamada</span>
                <input
                  type="datetime-local"
                  value={nextCallDate}
                  onChange={e => setNextCallDate(e.target.value)}
                />
              </label>
              <label className="cm-field">
                <span>Responsable</span>
                <select
                  value={assignedTo}
                  onChange={e => setAssignedTo(e.target.value)}
                >
                  <option value="">Sin encargado</option>
                  {(responsibleQuery.data ?? [])
                    .filter(user => user.active)
                    .map(user => (
                      <option key={user.id} value={user.name}>
                        {user.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <small className="cm-hint">
              Al elegir una fecha se crea una tarea de seguimiento
              automáticamente.
            </small>
          </div>

          <label className="cm-field">
            <span>Notas</span>
            <textarea
              rows={3}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Qué comentó el cliente y próximo paso…"
            />
          </label>

          {resolvesPriority && (
            <p className="cm-priority-ok">
              ✓ Al guardar, la prioridad de este cliente se marcará como
              resuelta.
            </p>
          )}

          {create.error && (
            <p className="form-error">{create.error.message}</p>
          )}

          <div className="cm-actions">
            <button type="button" className="cm-btn-sec" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="button"
              className="cm-btn-pri"
              disabled={create.isPending}
              onClick={() =>
                create.mutate({
                  clientKey: profile.key,
                  clientName: profile.name,
                  phone: profile.phone,
                  callDate,
                  outcome,
                  promotion,
                  promotionRedeemed,
                  campaignStage,
                  campaignChannel,
                  nextCallDate: nextCallDate || undefined,
                  recoveryResult,
                  assignedTo: assignedTo || undefined,
                  notes,
                  resolvePriorityKey: resolvesPriority ? priorityKey : undefined,
                })
              }
            >
              {create.isPending ? "Guardando…" : "Guardar seguimiento"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

const PROMO_AUDIENCE_PRESETS = [
  { key: "recuperacion", label: "Para recuperar clientes", short: "Recuperación" },
  { key: "cumpleanos", label: "Para cumpleaños", short: "Cumpleaños" },
  { key: "fidelidad", label: "Para clientes fieles", short: "Fieles" },
  { key: "general", label: "Para cualquier cliente", short: "Cualquiera" },
] as const;

function categoryLabel(category: string) {
  const match = PROMO_AUDIENCE_PRESETS.find(item => item.key === category);
  if (match) return match.label;
  return category.trim() || "Para cualquier cliente";
}

function normalizePromotionCategory(value: string) {
  const trimmed = value.trim();
  const norm = normalizeText(trimmed);
  if (!norm) return "general";
  const preset = PROMO_AUDIENCE_PRESETS.find(
    item =>
      normalizeText(item.key) === norm || normalizeText(item.label) === norm
  );
  return preset ? preset.key : trimmed;
}

function QuotesPage({ profiles }: { profiles: ClientProfile[] }) {
  const askPin = useAdminPin();
  return (
    <QuotesWorkspace
      clients={profiles.map(p => ({ name: p.name, phone: p.phone }))}
      askPin={askPin}
    />
  );
}

function PromotionsAdmin({
  promotions,
  audit,
}: {
  promotions: PromotionItem[];
  audit: AuditItem[];
}) {
  const utils = trpc.useUtils();
  const askPin = useAdminPin();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<
    "todas" | PromotionItem["category"]
  >("todas");
  const [promoSearch, setPromoSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const invalidateAll = async () => {
    await Promise.all([
      utils.promotions.list.invalidate(),
      utils.promotions.adminList.invalidate(),
      utils.adminAudit.list.invalidate(),
    ]);
  };
  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 4000);
  };
  const update = trpc.promotions.update.useMutation({
    onSuccess: async () => {
      await invalidateAll();
      showNotice("✓ Promoción actualizada.");
    },
  });
  const save = trpc.promotions.save.useMutation({
    onSuccess: async () => {
      await invalidateAll();
      setName("");
      setCreateActive(1);
      setShowCreateForm(false);
      showNotice("✓ Promoción creada. Ya está disponible para ofrecer.");
    },
  });
  const remove = trpc.promotions.delete.useMutation({
    onSuccess: async () => {
      await invalidateAll();
      setConfirmDeleteId(null);
      setEditing(null);
      showNotice("✓ Promoción eliminada.");
    },
  });
  const [editing, setEditing] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<
    Record<
      number,
      { name: string; category: PromotionItem["category"]; active: number }
    >
  >({});
  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>("Para cualquier cliente");
  const [createActive, setCreateActive] = useState<number>(1);
  const startEdit = (item: PromotionItem) => {
    setConfirmDeleteId(null);
    setDrafts(current => ({
      ...current,
      [item.id]: {
        name: item.name,
        category: categoryLabel(item.category),
        active: item.active ? 1 : 0,
      },
    }));
  };
  const saveEdit = async (item: PromotionItem) => {
    const draft = drafts[item.id];
    const cleanAudience = normalizePromotionCategory(draft?.category || "");
    if (!draft?.name.trim() || draft.name.trim().length < 2) return;
    if (cleanAudience.length < 2) return;
    const pin = await askPin("Guardar los cambios de esta promoción.");
    if (!pin) return;
    update.mutate(
      {
        id: item.id,
        name: draft.name.trim(),
        category: cleanAudience,
        active: draft.active,
        adminPin: pin,
      },
      { onSuccess: () => setEditing(null) }
    );
  };
  const toggle = async (item: PromotionItem) => {
    const pin = await askPin(
      item.active
        ? "Desactivar esta promoción: dejará de aparecer al registrar llamadas."
        : "Activar esta promoción para poder ofrecerla."
    );
    if (!pin) return;
    update.mutate({
      id: item.id,
      name: item.name,
      category: item.category,
      active: item.active ? 0 : 1,
      adminPin: pin,
    });
  };
  const handleDelete = async (item: PromotionItem) => {
    const pin = await askPin(
      `Eliminar permanentemente la promoción "${item.name}".`
    );
    if (!pin) return;
    remove.mutate({ id: item.id, adminPin: pin });
  };
  const activeCount = promotions.filter(item => item.active).length;
  const pausedCount = promotions.length - activeCount;
  const presetKeys = new Set<string>(PROMO_AUDIENCE_PRESETS.map(p => p.key));
  const customCount = promotions.filter(p => !presetKeys.has(p.category)).length;
  const visiblePromotions = promotions.filter(item => {
    if (categoryFilter === "personalizadas") {
      if (presetKeys.has(item.category)) return false;
    } else if (categoryFilter !== "todas" && item.category !== categoryFilter) {
      return false;
    }
    const query = normalizeText(promoSearch.trim());
    if (!query) return true;
    return normalizeText(`${item.name} ${categoryLabel(item.category)}`).includes(
      query
    );
  });
  const actionError =
    save.error?.message || update.error?.message || remove.error?.message;
  return (
    <>
      <section className="eq-hero promo-hero">
        <img className="eq-hero-fondo" src="/fotos/hero-promociones.jpg" alt="" />
        <div className="eq-hero-caja">
          <h2>
            Promociones listas{" "}
            <span className="titular-suave">para ofrecer</span>.
          </h2>
          <p className="eq-hero-sub">
            Crea, edita cualquier detalle o elimina los beneficios que tu equipo
            ofrece en llamadas y cumpleaños. Al guardar te pediremos tu clave de
            administrador.
          </p>
        </div>
        <aside className="eq-pulso-card" aria-label="Resumen de promociones">
          <div className="eq-pulso-eyebrow">PROMOCIONES ACTIVAS</div>
          <div className="eq-pulso-top">
            <div className="eq-pulso-num">
              {activeCount}
              <span
                style={{
                  fontSize: "14px",
                  fontWeight: 600,
                  marginLeft: "8px",
                  color: "rgba(255, 255, 255, 0.78)",
                  letterSpacing: 0,
                }}
              >
                de {promotions.length} totales
              </span>
            </div>
            <button
              type="button"
              className="promo-hero-cta"
              onClick={() => setShowCreateForm(value => !value)}
              aria-expanded={showCreateForm}
            >
              {showCreateForm ? "Cerrar" : "+ Nueva"}
            </button>
          </div>
          <p className="eq-pulso-sub">
            {pausedCount > 0
              ? `${pausedCount} pausada${pausedCount === 1 ? "" : "s"} · visibles solo aquí hasta reactivarlas.`
              : "Todas tus promociones están activas para el equipo."}
          </p>
          {promotions.length > 0 && (
            <div className="eq-pulso-barra" aria-hidden="true">
              <i
                className="b"
                style={{
                  width: `${Math.round((activeCount / promotions.length) * 100)}%`,
                }}
              />
            </div>
          )}
        </aside>
      </section>

      <section className="overview-datos" aria-label="Conteo de promociones">
        <span>
          <b className="num">{activeCount}</b> activas
        </span>
        <span>
          <b className="num">{pausedCount}</b> pausadas
        </span>
        <span>
          <b className="num">
            {promotions.filter(p => p.category === "recuperacion").length}
          </b>{" "}
          recuperación
        </span>
        <span>
          <b className="num">
            {promotions.filter(p => p.category === "cumpleanos").length}
          </b>{" "}
          cumpleaños
        </span>
      </section>

      {showCreateForm && (
        <section className="panel eq-panel-aire promo-create-panel" id="promotion-create">
          <div className="panel-head">
            <div>
              <p className="eyebrow">NUEVA PROMOCIÓN</p>
              <h3>Crear una promoción</h3>
            </div>
            <button
              type="button"
              className="secondary-action"
              onClick={() => setShowCreateForm(false)}
            >
              Cancelar
            </button>
          </div>
          <div className="promo-edit-grid">
            <label>
              <span>¿Qué ofreces?</span>
              <input
                value={name}
                onChange={event => setName(event.target.value)}
                placeholder="Ej. 20% en la próxima visita"
              />
            </label>
            <label>
              <span>¿Para quién es?</span>
              <input
                value={category}
                onChange={event => setCategory(event.target.value)}
                placeholder="Ej. Para clientes de delivery o familias"
              />
              <div className="promo-audience-presets">
                {PROMO_AUDIENCE_PRESETS.map(preset => (
                  <button
                    key={preset.key}
                    type="button"
                    className={
                      normalizePromotionCategory(category) === preset.key
                        ? "activo"
                        : ""
                    }
                    onClick={() => setCategory(preset.label)}
                  >
                    {preset.short}
                  </button>
                ))}
              </div>
            </label>
            <label>
              <span>Estado inicial</span>
              <select
                value={createActive}
                onChange={event => setCreateActive(Number(event.target.value))}
              >
                <option value={1}>Activa (visible para el equipo)</option>
                <option value={0}>Pausada (solo borrador)</option>
              </select>
            </label>
          </div>
          <div className="promo-edit-actions">
            <Button
              disabled={
                name.trim().length < 2 ||
                category.trim().length < 2 ||
                save.isPending
              }
              onClick={async () => {
                const pin = await askPin("Crear esta promoción.");
                if (pin)
                  save.mutate({
                    name: name.trim(),
                    category: normalizePromotionCategory(category),
                    active: createActive,
                    adminPin: pin,
                  });
              }}
            >
              {save.isPending ? "Guardando…" : "Crear promoción"}
            </Button>
          </div>
        </section>
      )}

      <section className="panel eq-panel-aire">
        <div className="eq-sec-cab" style={{ marginBottom: 12 }}>
          <div>
            <h3>Lo que puedes ofrecer</h3>
            <p className="eq-sec-sub">
              Pulsa <b>Editar</b> para cambiar nombre, categoría o estado, o{" "}
              <b>Eliminar</b> para quitarla definitivamente.
            </p>
          </div>
          <button
            type="button"
            className="small-action"
            onClick={() => setShowCreateForm(value => !value)}
          >
            {showCreateForm ? "Cerrar creación" : "+ Nueva promoción"}
          </button>
        </div>

        <div className="promo-toolbar">
          <div className="eq-periodo-btns" role="group" aria-label="Filtrar por categoría">
            {(
              [
                ["todas", `Todas (${promotions.length})`],
                ["recuperacion", "Recuperación"],
                ["cumpleanos", "Cumpleaños"],
                ["fidelidad", "Fidelidad"],
                ["general", "General"],
                ...(customCount > 0
                  ? ([["personalizadas", `Personalizadas (${customCount})`]] as const)
                  : []),
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={categoryFilter === key ? "activo" : ""}
                onClick={() => setCategoryFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="prio-cola-buscar">
            <Search size={14} />
            <input
              type="search"
              value={promoSearch}
              onChange={event => setPromoSearch(event.target.value)}
              placeholder="Buscar promoción…"
              aria-label="Buscar promoción"
            />
          </label>
        </div>

        {notice && <div className="success-notice">{notice}</div>}
        {actionError && <p className="form-error">{actionError}</p>}

        {visiblePromotions.length ? (
          <div className="promo-cards-list">
            {visiblePromotions.map(item => {
              const draft = drafts[item.id] ?? {
                name: item.name,
                category: item.category,
                active: item.active ? 1 : 0,
              };
              const isEditing = editing === item.id;
              const isConfirmingDelete = confirmDeleteId === item.id;
              return (
                <article
                  className={`promo-card ${item.active ? "" : "is-paused"} ${isEditing ? "is-editing" : ""}`}
                  key={item.id}
                >
                  {isEditing ? (
                    <div className="promo-edit-box">
                      <div className="promo-edit-grid">
                        <label>
                          <span>Nombre / beneficio</span>
                          <input
                            value={draft.name}
                            onChange={event =>
                              setDrafts(current => ({
                                ...current,
                                [item.id]: {
                                  ...draft,
                                  name: event.target.value,
                                },
                              }))
                            }
                            placeholder="Ej. Postre gratis por cumpleaños"
                          />
                        </label>
                        <label>
                          <span>¿Para quién es?</span>
                          <input
                            value={draft.category}
                            onChange={event =>
                              setDrafts(current => ({
                                ...current,
                                [item.id]: {
                                  ...draft,
                                  category: event.target.value,
                                },
                              }))
                            }
                            placeholder="Ej. Para delivery, familias, cumpleaños..."
                          />
                          <div className="promo-audience-presets">
                            {PROMO_AUDIENCE_PRESETS.map(preset => (
                              <button
                                key={preset.key}
                                type="button"
                                className={
                                  normalizePromotionCategory(draft.category) ===
                                  preset.key
                                    ? "activo"
                                    : ""
                                }
                                onClick={() =>
                                  setDrafts(current => ({
                                    ...current,
                                    [item.id]: {
                                      ...draft,
                                      category: preset.label,
                                    },
                                  }))
                                }
                              >
                                {preset.short}
                              </button>
                            ))}
                          </div>
                        </label>
                        <label>
                          <span>Estado</span>
                          <select
                            value={draft.active}
                            onChange={event =>
                              setDrafts(current => ({
                                ...current,
                                [item.id]: {
                                  ...draft,
                                  active: Number(event.target.value),
                                },
                              }))
                            }
                          >
                            <option value={1}>Activa</option>
                            <option value={0}>Pausada</option>
                          </select>
                        </label>
                      </div>
                      <div className="promo-edit-actions">
                        <button
                          type="button"
                          className="promo-btn-save"
                          disabled={
                            draft.name.trim().length < 2 || update.isPending
                          }
                          onClick={() => saveEdit(item)}
                        >
                          {update.isPending ? "Guardando…" : "Guardar cambios"}
                        </button>
                        <button
                          type="button"
                          className="promo-btn-sec"
                          onClick={() => {
                            setEditing(null);
                            setConfirmDeleteId(null);
                          }}
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          className="promo-btn-danger"
                          onClick={() => setConfirmDeleteId(item.id)}
                        >
                          <Trash2 size={13} /> Eliminar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="promo-card-row">
                      <div className="promo-card-info">
                        <div className="promo-card-title">
                          <b>{item.name}</b>
                          <Pill tone={item.active ? "green" : "neutral"}>
                            {item.active ? "Activa" : "Pausada"}
                          </Pill>
                        </div>
                        <small>{categoryLabel(item.category)}</small>
                      </div>
                      <div className="promo-card-actions">
                        <button
                          type="button"
                          className="promo-btn-sec"
                          onClick={() => {
                            startEdit(item);
                            setEditing(item.id);
                          }}
                        >
                          <Pencil size={13} /> Editar
                        </button>
                        <button
                          type="button"
                          className="promo-btn-sec"
                          disabled={update.isPending}
                          onClick={() => toggle(item)}
                        >
                          {item.active ? "Desactivar" : "Activar"}
                        </button>
                        <button
                          type="button"
                          className="promo-btn-danger"
                          disabled={remove.isPending}
                          onClick={() => setConfirmDeleteId(item.id)}
                          title="Eliminar promoción"
                        >
                          <Trash2 size={13} /> Eliminar
                        </button>
                      </div>
                    </div>
                  )}

                  {isConfirmingDelete && (
                    <div className="promo-delete-confirm">
                      <span>
                        ¿Eliminar <b>“{item.name}”</b> definitivamente?
                      </span>
                      <div>
                        <button
                          type="button"
                          className="promo-btn-danger-solid"
                          disabled={remove.isPending}
                          onClick={() => handleDelete(item)}
                        >
                          {remove.isPending ? "Eliminando…" : "Sí, eliminar"}
                        </button>
                        <button
                          type="button"
                          className="promo-btn-sec"
                          onClick={() => setConfirmDeleteId(null)}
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
          <Empty text="No hay promociones que coincidan con este filtro." />
        )}
      </section>

      {audit.filter(item => item.entity === "promoción").length > 0 && (
        <AuditPanel audit={audit.filter(item => item.entity === "promoción")} />
      )}
    </>
  );
}
function CallsHistory({
  logs,
  search,
  promotions,
  isAdmin,
  onNavigate,
  onRegisterCall,
}: {
  logs: CallLog[];
  search: string;
  promotions: PromotionItem[];
  isAdmin: boolean;
  onNavigate: (page: Page) => void;
  onRegisterCall: (query?: string) => void;
}) {
  const [outcome, setOutcome] = useState("Todos");
  const [redeemed, setRedeemed] = useState("Todos");
  const [vistaRapida, setVistaRapida] = useState("Todas");
  const [callSearch, setCallSearch] = useState("");
  const [redeemNotice, setRedeemNotice] = useState("");
  const [promotion, setPromotion] = useState("Todas");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const utils = trpc.useUtils();
  const markRedeemed = trpc.calls.markRedeemed.useMutation({
    onSuccess: async updated => {
      await Promise.all([
        utils.calls.list.invalidate(),
        utils.birthdayCampaigns.list.invalidate(),
        utils.priorities.list.invalidate(),
      ]);
      setRedeemNotice(
        `✓ Promoción de ${updated.clientName} marcada como redimida.`
      );
      window.setTimeout(() => setRedeemNotice(""), 4000);
    },
  });
  const [editLog, setEditLog] = useState<CallLog | null>(null);
  const [pinAction, setPinAction] = useState<
    { type: "edit"; log: CallLog } | { type: "delete"; log: CallLog } | null
  >(null);
  const [pinDraft, setPinDraft] = useState("");
  const [pinError, setPinError] = useState("");
  const pinDialogRef = useDialogFocus(Boolean(pinAction), () => {
    setPinAction(null);
    setPinDraft("");
    setPinError("");
  });
  const [draft, setDraft] = useState({
    outcome: "",
    promotion: "",
    promotionRedeemed: false,
    recoveryResult: "",
    notes: "",
    callDate: "",
    nextCallDate: "",
    assignedTo: "",
  });
  const updateCall = trpc.calls.update.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.calls.list.invalidate(),
        utils.adminAudit.list.invalidate(),
        utils.birthdayCampaigns.list.invalidate(),
      ]);
      setEditLog(null);
    },
  });
  const removeCall = trpc.calls.remove.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.calls.list.invalidate(),
        utils.adminAudit.list.invalidate(),
        utils.birthdayCampaigns.list.invalidate(),
      ]);
    },
  });
  const startEdit = (log: CallLog) => {
    setEditLog(log);
    setDraft({
      outcome: log.outcome,
      promotion: log.promotion ?? "",
      promotionRedeemed: Boolean(log.promotionRedeemed),
      recoveryResult: log.recoveryResult ?? "",
      notes: log.notes ?? "",
      callDate: toDateInputValue(log.callDate),
      nextCallDate: toDateInputValue(log.nextCallDate),
      assignedTo: log.assignedTo ?? "",
    });
  };
  const requestEditSave = () => {
    if (!editLog) return;
    setPinAction({ type: "edit", log: editLog });
    setPinDraft("");
    setPinError("");
  };
  const requestDelete = (log: CallLog) => {
    setPinAction({ type: "delete", log });
    setPinDraft("");
    setPinError("");
  };
  const confirmCallPin = () => {
    if (!pinAction) return;
    if (pinDraft.trim() !== "5956") {
      setPinError("Clave incorrecta. Intenta de nuevo.");
      return;
    }
    if (pinAction.type === "delete") {
      removeCall.mutate({ id: pinAction.log.id, adminPin: pinDraft.trim() });
    } else if (editLog) {
      updateCall.mutate({
        id: editLog.id,
        outcome: draft.outcome.trim(),
        promotion: draft.promotion || undefined,
        promotionRedeemed: draft.promotionRedeemed ? 1 : 0,
        recoveryResult: draft.recoveryResult || undefined,
        notes: draft.notes || undefined,
        callDate: draft.callDate
          ? new Date(`${draft.callDate}T12:00:00`).toISOString()
          : undefined,
        nextCallDate: draft.nextCallDate
          ? new Date(`${draft.nextCallDate}T12:00:00`).toISOString()
          : null,
        assignedTo: draft.assignedTo || undefined,
        adminPin: pinDraft.trim(),
      });
    }
    setPinAction(null);
    setPinDraft("");
    setPinError("");
  };
  const query = normalizeText(callSearch.trim() || search);
  const dateMatch = (value: Date | string, from: string, to: string) => {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return false;
    const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    return (!from || day >= from) && (!to || day <= to);
  };
  const isoDe = (valor: Date | string) => {
    const fecha = valor instanceof Date ? valor : new Date(valor);
    if (Number.isNaN(fecha.getTime())) return "";
    return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}-${String(fecha.getDate()).padStart(2, "0")}`;
  };
  const hoyIso = isoDe(new Date());
  const lunes = new Date();
  lunes.setDate(lunes.getDate() - ((lunes.getDay() + 6) % 7));
  const lunesIso = isoDe(lunes);

  const logsVista = logs.filter(log => {
    if (vistaRapida === "Todas") return true;
    const iso = isoDe(log.callDate);
    if (vistaRapida === "Hoy") return iso === hoyIso;
    if (vistaRapida === "Semana") return iso >= lunesIso && iso <= hoyIso;
    if (vistaRapida === "Contesto") return /^contactado$/i.test(log.outcome);
    if (vistaRapida === "SinRespuesta") return /no contest/i.test(log.outcome);
    if (vistaRapida === "PorRedimir") {
      return hasOfferedPromotion(log.promotion) && !log.promotionRedeemed;
    }
    return true;
  });

  const visible = logsVista.filter(
    log =>
      (!query ||
        normalizeText(
          `${log.clientName} ${log.phone || ""} ${log.promotion || ""} ${log.notes || ""}`
        ).includes(query)) &&
      (outcome === "Todos" || log.outcome === outcome) &&
      (redeemed === "Todos" ||
        (redeemed === "Sí"
          ? Boolean(log.promotionRedeemed)
          : !log.promotionRedeemed)) &&
      (promotion === "Todas" ||
        (log.promotion || "Sin promoción") === promotion) &&
      dateMatch(log.callDate, fromDate, toDate)
  );
  const contacted = visible.filter(log => log.outcome === "Contactado").length;
  const recovered = visible.filter(
    log =>
      normalizeText(log.recoveryResult || "").includes("recuperado") &&
      !normalizeText(log.recoveryResult || "").includes("no recuperado")
  ).length;
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const scheduledCalls = logs
    .flatMap(log => {
      if (!log.nextCallDate) return [];
      const date = new Date(log.nextCallDate);
      if (Number.isNaN(date.getTime())) return [];
      return [{ log, date }];
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  const upcomingCalls = scheduledCalls.filter(item => item.date >= todayStart);
  const overdueCalls = scheduledCalls.filter(item => item.date < todayStart);
  const callExportColumns = [
    "Fecha",
    "Cliente",
    "Teléfono",
    "Resultado",
    "Promoción",
    "Redimida",
    "Seguimiento",
    "Próxima llamada",
    "Notas",
    "Usuario",
    "Asignado a",
    "Etapa campaña",
    "Canal campaña",
  ];
  const [callsPdfPreview, setCallsPdfPreview] = useState<ExportPreviewData | null>(null);
  const callExportRows = visible.map(log => [
    formatDateTime(log.callDate),
    log.clientName,
    log.phone,
    log.outcome,
    log.promotion,
    log.promotionRedeemed ? "Sí" : "No",
    log.recoveryResult,
    log.nextCallDate ? formatDate(log.nextCallDate) : "",
    log.notes,
    log.createdBy,
    log.assignedTo,
    log.campaignStage,
    log.campaignChannel,
  ]);
  const exportCalls = () =>
    downloadGenericCsv(
      `historial-llamadas-coronel-${new Date().toISOString().slice(0, 10)}.csv`,
      callExportColumns,
      callExportRows
    );
  const exportCallsPdf = () =>
    setCallsPdfPreview({
      title: "Historial de llamadas",
      subtitle: `${visible.length} llamadas · ${fromDate || "inicio"} a ${toDate || "hoy"}`,
      columns: callExportColumns,
      rows: callExportRows,
      dates: visible.map(log => parseDate(String(log.callDate))),
      filename: `historial-llamadas-coronel-${new Date().toISOString().slice(0, 10)}.pdf`,
    });
  const hoyISO = new Date().toDateString();
  const llamadasHoy = logs.filter(
    log => new Date(log.callDate).toDateString() === hoyISO
  ).length;
  const sinRespuesta = logs.filter(log => /no contest/i.test(log.outcome)).length;
  const porRedimir = logs.filter(
    log => hasOfferedPromotion(log.promotion) && !log.promotionRedeemed
  ).length;

  return (
    <>
      <div className="page-intro admin-page-intro">
        <div>
          <h2>
            Registra la llamada{" "}
            <span className="titular-suave">antes de que se enfríe</span>.
          </h2>
          <p>
            Llevas <b>{logs.length} llamadas</b> registradas. Hoy hiciste{" "}
            <b>{llamadasHoy}</b> y quedan <b>{sinRespuesta}</b> clientes que no
            contestaron.
          </p>
        </div>
        {logs.length > 0 && (
          <div className="calls-page-note">
            <small>
              {plural(visible.length, "registro visible", "registros visibles")}{" "}
              de {logs.length} guardados
            </small>
          </div>
        )}
      </div>

      <section className="llamadas-datos" aria-label="Resumen de llamadas">
        <span>
          <b>{logs.length}</b> registradas
        </span>
        <span>
          <b>{llamadasHoy}</b> hoy
        </span>
        <span>
          <b>{logs.filter(log => isoDe(log.callDate) >= lunesIso).length}</b>{" "}
          esta semana
        </span>
        <span>
          <b className="alerta">{sinRespuesta}</b> sin respuesta
        </span>
      </section>

      <div className="llamadas-filtros-wrap">
        <nav className="llamadas-filtros" aria-label="Filtros de llamadas">
          {[
            ["Todas", "Todas", logs.length],
            ["Hoy", "Hoy", llamadasHoy],
            [
              "Semana",
              "Esta semana",
              logs.filter(log => isoDe(log.callDate) >= lunesIso).length,
            ],
            [
              "Contesto",
              "Contestó",
              logs.filter(log => /^contactado$/i.test(log.outcome)).length,
            ],
            ["SinRespuesta", "Sin respuesta", sinRespuesta],
            ["PorRedimir", "Por redimir", porRedimir],
          ].map(([clave, etiqueta, cuenta]) => (
            <button
              key={String(clave)}
              type="button"
              className={vistaRapida === clave ? "activo" : ""}
              onClick={() => setVistaRapida(String(clave))}
              aria-pressed={vistaRapida === clave}
            >
              {etiqueta} <b>{cuenta}</b>
            </button>
          ))}
        </nav>
        <label className="calls-inline-search">
          <Search size={14} />
          <input
            type="search"
            value={callSearch}
            onChange={event => setCallSearch(event.target.value)}
            placeholder="Buscar cliente, teléfono o promo…"
            aria-label="Buscar en llamadas"
          />
        </label>
      </div>

      {redeemNotice && (
        <div className="success-notice" role="status">
          {redeemNotice}
        </div>
      )}
      <section className="panel calls-history-panel" id="calls-history-panel">
        {visible.length ? (
          <div className="table-wrap calls-table-wrap">
            <table className="calls-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Cliente</th>
                  <th>Resultado</th>
                  <th>Promoción</th>
                  <th>Seguimiento</th>
                  <th>Notas</th>
                  <th>Registró / Responsable</th>
                  {isAdmin && <th>Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {visible.map(log => (
                  <tr key={log.id}>
                    <td data-label="Fecha">{formatDateTime(log.callDate)}</td>
                    <td data-label="Cliente">
                      <b>{log.clientName}</b>
                      <small className="table-sub">
                        {log.phone || "Sin teléfono"}
                      </small>
                    </td>
                    <td data-label="Resultado">
                      <span className={`pill pill-${/no contest/i.test(log.outcome) ? "red" : /contactado|aceptad|redimid/i.test(log.outcome) ? "green" : "neutral"}`}>{log.outcome}</span>
                    </td>
                    <td data-label="Promoción">
                      {log.promotion || "—"}
                      {hasOfferedPromotion(log.promotion) && (
                        <div className="promo-cell-status">
                          {log.promotionRedeemed ? (
                            <span className="promo-redeemed-badge">
                              ✓ Redimida
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="promo-redeem-btn"
                              disabled={markRedeemed.isPending}
                              onClick={() => markRedeemed.mutate({ id: log.id })}
                            >
                              Marcar redimida
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td data-label="Seguimiento">
                      {log.recoveryResult || "Pendiente"}
                      <small className="table-sub">
                        {log.nextCallDate
                          ? `Próxima: ${formatDateTime(log.nextCallDate)}`
                          : "Sin próxima fecha"}
                      </small>
                    </td>
                    <td data-label="Notas">{log.notes || "—"}</td>
                    <td data-label="Registró / Responsable">
                      {log.createdBy || "Dashboard"}
                      <small className="table-sub">
                        Responsable: {log.assignedTo || "Sin asignar"}
                      </small>
                      <small className="table-sub">
                        {log.campaignStage
                          ? `Campaña: ${log.campaignStage} · ${log.campaignChannel || "llamada"}`
                          : ""}
                      </small>
                    </td>
                    {isAdmin && (
                      <td className="calls-actions">
                        <button
                          className="small-action"
                          onClick={() => startEdit(log)}
                        >
                          Editar
                        </button>
                        <button
                          className="small-action danger"
                          onClick={() => requestDelete(log)}
                        >
                          Eliminar
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : logs.length === 0 ? (
          <div className="calls-empty-first">
            <div className="calls-empty-art" aria-hidden="true">
              <svg viewBox="0 0 96 96" focusable="false">
                <circle cx="48" cy="48" r="38" fill="#eef8f2" />
                <path
                  d="M34 30c-3 0-5 2-5 5 0 16 16 32 32 32 3 0 5-2 5-5v-7l-11-4-5 5c-6-3-10-7-13-13l5-5-4-11z"
                  fill="#1d7a4c"
                  opacity=".85"
                />
                <circle cx="70" cy="30" r="4" fill="#e0a12f" />
                <circle cx="80" cy="44" r="2.6" fill="#e02f1b" opacity=".8" />
                <circle cx="62" cy="20" r="2.2" fill="#2f8f5c" opacity=".8" />
              </svg>
            </div>
            <b>Todavía no hay llamadas registradas</b>
            <small>
              Registra la primera y aquí verás el historial, los seguimientos
              y qué clientes volvieron gracias a la llamada.
            </small>
            <button className="btn-rojo" onClick={() => onRegisterCall()}>
              <Phone size={15} /> Registrar la primera llamada
            </button>
          </div>
        ) : (
          <Empty text="No hay llamadas con estos filtros. Prueba con otras fechas." />
        )}
      </section>
      {editLog && createPortal(
        <div className="bw-modal-backdrop" onClick={() => setEditLog(null)}>
          <div
            className="bw-modal bw-modal-wide"
            onClick={event => event.stopPropagation()}
          >
            <div className="bw-modal-head">
              <h3>Editar registro de llamada</h3>
              <button onClick={() => setEditLog(null)}>×</button>
            </div>
            <p className="bw-modal-hint">
              El cambio queda guardado. Te pediremos la clave de administrador.
            </p>
            <div className="calls-edit-grid">
              <label>
                Fecha
                <DatePickerField
                  value={draft.callDate}
                  onChange={value =>
                    setDraft(current => ({ ...current, callDate: value }))
                  }
                  ariaLabel="Fecha de la llamada"
                />
              </label>
              <label>
                Resultado
                <input
                  value={draft.outcome}
                  onChange={event =>
                    setDraft(current => ({ ...current, outcome: event.target.value }))
                  }
                />
              </label>
              <label>
                Promoción
                <select
                  value={draft.promotion}
                  onChange={event =>
                    setDraft(current => ({ ...current, promotion: event.target.value }))
                  }
                >
                  <option value="">Sin promoción</option>
                  {promotions.map(item => (
                    <option key={item.id} value={item.name}>
                      {item.name}
                    </option>
                  ))}
                  {draft.promotion &&
                    !promotions.some(item => item.name === draft.promotion) && (
                      <option value={draft.promotion}>{draft.promotion}</option>
                    )}
                </select>
              </label>
              <label>
                ¿Redimida?
                <select
                  value={draft.promotionRedeemed ? "si" : "no"}
                  onChange={event =>
                    setDraft(current => ({
                      ...current,
                      promotionRedeemed: event.target.value === "si",
                    }))
                  }
                >
                  <option value="no">No</option>
                  <option value="si">Sí</option>
                </select>
              </label>
              <label>
                Próxima llamada
                <DatePickerField
                  value={draft.nextCallDate}
                  onChange={value =>
                    setDraft(current => ({ ...current, nextCallDate: value }))
                  }
                  ariaLabel="Próxima llamada"
                />
              </label>
              <label>
                Responsable
                <input
                  value={draft.assignedTo}
                  onChange={event =>
                    setDraft(current => ({
                      ...current,
                      assignedTo: event.target.value,
                    }))
                  }
                />
              </label>
            </div>
            <label className="calls-edit-full">
              Seguimiento
              <input
                value={draft.recoveryResult}
                onChange={event =>
                  setDraft(current => ({
                    ...current,
                    recoveryResult: event.target.value,
                  }))
                }
              />
            </label>
            <label className="calls-edit-full">
              Notas
              <textarea
                rows={3}
                value={draft.notes}
                onChange={event =>
                  setDraft(current => ({ ...current, notes: event.target.value }))
                }
              />
            </label>
            <div className="bw-modal-actions">
              <button
                className="bw-action bw-action-whatsapp"
                onClick={requestEditSave}
                disabled={updateCall.isPending}
              >
                {updateCall.isPending ? "Guardando…" : "Guardar cambios"}
              </button>
              <button className="bw-action" onClick={() => setEditLog(null)}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
        ,
        document.body
      )}
      {pinAction && (
        <div
          className="priority-pin-backdrop"
          onClick={() => {
            setPinAction(null);
            setPinDraft("");
            setPinError("");
          }}
        >
          <div
            className="priority-pin-modal"
            ref={pinDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Confirmar cambio de llamada"
            onClick={event => event.stopPropagation()}
          >
            <p className="eyebrow">CONFIRMAR</p>
            <h3>
              {pinAction.type === "delete"
                ? "Eliminar llamada"
                : "Guardar cambios de la llamada"}
            </h3>
            <p className="muted">
              {pinAction.type === "delete"
                ? `Se eliminará el registro de ${pinAction.log.clientName || "este cliente"} del ${formatDateTime(pinAction.log.callDate)}.`
                : `Se actualizará el registro de ${pinAction.log.clientName || "este cliente"}.`}
            </p>
            <small className="priority-pin-help">
              Escribe la clave de 4 dígitos del administrador.
            </small>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinDraft}
              onChange={event => {
                setPinDraft(event.target.value);
                setPinError("");
              }}
              onKeyDown={event => {
                if (event.key === "Enter") confirmCallPin();
                if (event.key === "Escape") {
                  setPinAction(null);
                  setPinDraft("");
                  setPinError("");
                }
              }}
              placeholder="Clave"
              aria-label="Clave del administrador"
            />
            {pinError && <small className="priority-pin-error">{pinError}</small>}
            <div className="priority-pin-actions">
              <button
                className="btn-borde"
                onClick={() => {
                  setPinAction(null);
                  setPinDraft("");
                  setPinError("");
                }}
              >
                Cancelar
              </button>
              <button
                className="btn-rojo"
                disabled={updateCall.isPending || removeCall.isPending}
                onClick={confirmCallPin}
              >
                {updateCall.isPending || removeCall.isPending
                  ? "Guardando…"
                  : pinAction.type === "delete"
                    ? "Eliminar"
                    : "Confirmar"}
              </button>
            </div>
          </div>
        </div>
      )}
      <section className="calls-pending-banner" aria-label="Pendientes de llamada">
        <img src="/fotos/hero-atencion.jpg" alt="" aria-hidden="true" />
        <div className="calls-pending-copy">
          <h3>
            {sinRespuesta === 1 ? "Hay 1 sin respuesta." : `Hay ${sinRespuesta} sin respuesta.`}{" "}
            <span>{"La hora importa m\u00e1s que el mensaje."}</span>
          </h3>
          <p>{"Vuelve a llamar mientras el cliente a\u00fan recuerda la propuesta."}</p>
        </div>
        <button type="button" onClick={() => setVistaRapida("SinRespuesta")}>
          Ver los pendientes
        </button>
      </section>
    </>
  );
}
function ResponsibleAdmin({
  users,
  audit,
}: {
  users: ResponsibleUser[];
  audit: AuditItem[];
}) {
  const utils = trpc.useUtils();
  const askPin = useAdminPin();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [createActive, setCreateActive] = useState<number>(1);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState({ name: "", email: "", active: 1 });
  const [showAddForm, setShowAddForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState<
    "todos" | "activos" | "inactivos"
  >("todos");
  const [searchText, setSearchText] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const invalidateAll = async () => {
    await Promise.all([
      utils.responsibleUsers.list.invalidate(),
      utils.responsibleUsers.adminList.invalidate(),
      utils.adminAudit.list.invalidate(),
    ]);
  };
  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 4000);
  };
  const save = trpc.responsibleUsers.save.useMutation({
    onSuccess: async () => {
      await invalidateAll();
      setName("");
      setEmail("");
      setCreateActive(1);
      setShowAddForm(false);
      showNotice("✓ Encargado guardado. Ya está disponible para asignar.");
    },
  });
  const update = trpc.responsibleUsers.update.useMutation({
    onSuccess: async () => {
      await invalidateAll();
      setEditing(null);
      showNotice("✓ Encargado actualizado.");
    },
  });
  const remove = trpc.responsibleUsers.delete.useMutation({
    onSuccess: async () => {
      await invalidateAll();
      setConfirmDeleteId(null);
      setEditing(null);
      showNotice("✓ Encargado eliminado.");
    },
  });

  const submit = async () => {
    if (name.trim().length < 2) return;
    const pin = await askPin("Agregar este encargado a los seguimientos.");
    if (!pin) return;
    save.mutate({
      name: name.trim(),
      email: email.trim() || undefined,
      active: createActive,
      adminPin: pin,
    });
  };
  const saveEdit = async (user: ResponsibleUser) => {
    if (draft.name.trim().length < 2) return;
    const pin = await askPin("Guardar los datos de este encargado.");
    if (!pin) return;
    update.mutate({
      id: user.id,
      name: draft.name.trim(),
      email: draft.email.trim() || null,
      active: draft.active,
      adminPin: pin,
    });
  };
  const toggle = async (user: ResponsibleUser) => {
    const pin = await askPin(
      user.active
        ? "Marcar a esta persona como no disponible para nuevos seguimientos."
        : "Volver a marcar a esta persona como disponible."
    );
    if (!pin) return;
    update.mutate({
      id: user.id,
      name: user.name,
      email: user.email,
      active: user.active ? 0 : 1,
      adminPin: pin,
    });
  };
  const handleDelete = async (user: ResponsibleUser) => {
    const pin = await askPin(
      `Eliminar permanentemente a "${user.name}" de los encargados.`
    );
    if (!pin) return;
    remove.mutate({ id: user.id, adminPin: pin });
  };

  const activeCount = users.filter(user => user.active).length;
  const pausedCount = users.length - activeCount;
  const withEmailCount = users.filter(user => Boolean(user.email?.trim())).length;
  const visibleUsers = users.filter(user => {
    if (statusFilter === "activos" && !user.active) return false;
    if (statusFilter === "inactivos" && user.active) return false;
    const query = normalizeText(searchText.trim());
    if (!query) return true;
    return normalizeText(`${user.name} ${user.email || ""}`).includes(query);
  });
  const actionError =
    save.error?.message || update.error?.message || remove.error?.message;

  return (
    <>
      <section className="eq-hero">
        <img className="eq-hero-fondo" src="/fotos/hero-equipo.jpg" alt="" />
        <div className="eq-hero-caja">
          <h2>
            Encargados{" "}
            <span className="titular-suave">de seguimiento</span>.
          </h2>
          <p className="eq-hero-sub">
            Define quién puede recibir llamadas y tareas pendientes. Puedes editar
            nombre, correo o disponibilidad, o eliminar a quien ya no esté en el
            equipo.
          </p>
        </div>
        <aside className="eq-pulso-card" aria-label="Resumen de encargados">
          <div className="eq-pulso-eyebrow">DISPONIBLES AHORA</div>
          <div className="eq-pulso-top">
            <div className="eq-pulso-num">
              {activeCount}
              <span
                style={{
                  fontSize: "14px",
                  fontWeight: 600,
                  marginLeft: "8px",
                  color: "rgba(255, 255, 255, 0.78)",
                  letterSpacing: 0,
                }}
              >
                de {users.length} totales
              </span>
            </div>
            <button
              type="button"
              className="promo-hero-cta"
              onClick={() => setShowAddForm(value => !value)}
              aria-expanded={showAddForm}
            >
              {showAddForm ? "Cerrar" : "+ Nuevo"}
            </button>
          </div>
          <p className="eq-pulso-sub">
            {pausedCount > 0
              ? `${pausedCount} no disponible${pausedCount === 1 ? "" : "s"} · visibles solo aquí hasta reactivarse.`
              : "Todos los encargados están disponibles para asignar."}
          </p>
          {users.length > 0 && (
            <div className="eq-pulso-barra" aria-hidden="true">
              <i
                className="b"
                style={{
                  width: `${Math.round((activeCount / users.length) * 100)}%`,
                }}
              />
            </div>
          )}
        </aside>
      </section>

      <section className="overview-datos" aria-label="Conteo de encargados">
        <span>
          <b className="num">{activeCount}</b> disponibles
        </span>
        <span>
          <b className="num">{pausedCount}</b> no disponibles
        </span>
        <span>
          <b className="num">{withEmailCount}</b> con correo
        </span>
        <span>
          <b className="num">{users.length}</b> registrados
        </span>
      </section>

      {showAddForm && (
        <section className="panel eq-panel-aire promo-create-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">NUEVO ENCARGADO</p>
              <h3>Agregar encargado</h3>
            </div>
            <button
              type="button"
              className="secondary-action"
              onClick={() => setShowAddForm(false)}
            >
              Cancelar
            </button>
          </div>
          <div className="promo-edit-grid">
            <label>
              <span>Nombre y apellido</span>
              <input
                value={name}
                onChange={event => setName(event.target.value)}
                placeholder="Ej. María López"
              />
            </label>
            <label>
              <span>Correo (opcional)</span>
              <input
                value={email}
                onChange={event => setEmail(event.target.value)}
                placeholder="usuario@coronel.pe"
                type="email"
              />
            </label>
            <label>
              <span>Estado inicial</span>
              <select
                value={createActive}
                onChange={event => setCreateActive(Number(event.target.value))}
              >
                <option value={1}>Disponible para asignar</option>
                <option value={0}>No disponible</option>
              </select>
            </label>
          </div>
          <div className="promo-edit-actions">
            <Button
              disabled={name.trim().length < 2 || save.isPending}
              onClick={submit}
            >
              {save.isPending ? "Guardando…" : "Agregar encargado"}
            </Button>
          </div>
        </section>
      )}

      <section className="panel eq-panel-aire">
        <div className="eq-sec-cab" style={{ marginBottom: 12 }}>
          <div>
            <h3>Quiénes pueden recibir seguimientos</h3>
            <p className="eq-sec-sub">
              Pulsa <b>Editar</b> para cambiar nombre, correo o disponibilidad, o{" "}
              <b>Eliminar</b> para quitarlo definitivamente.
            </p>
          </div>
          <button
            type="button"
            className="small-action"
            onClick={() => setShowAddForm(value => !value)}
          >
            {showAddForm ? "Cerrar creación" : "+ Nuevo encargado"}
          </button>
        </div>

        <div className="promo-toolbar">
          <div className="eq-periodo-btns" role="group" aria-label="Filtrar encargados">
            {(
              [
                ["todos", `Todos (${users.length})`],
                ["activos", `Disponibles (${activeCount})`],
                ["inactivos", `No disponibles (${pausedCount})`],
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
              placeholder="Buscar encargado o correo…"
              aria-label="Buscar encargado"
            />
          </label>
        </div>

        {notice && <div className="success-notice">{notice}</div>}
        {actionError && <p className="form-error">{actionError}</p>}

        {visibleUsers.length ? (
          <div className="promo-cards-list">
            {visibleUsers.map(user => {
              const isEditing = editing === user.id;
              const isConfirmingDelete = confirmDeleteId === user.id;
              return (
                <article
                  className={`promo-card ${user.active ? "" : "is-paused"} ${isEditing ? "is-editing" : ""}`}
                  key={user.id}
                >
                  {isEditing ? (
                    <div className="promo-edit-box">
                      <div className="promo-edit-grid">
                        <label>
                          <span>Nombre y apellido</span>
                          <input
                            value={draft.name}
                            onChange={event =>
                              setDraft({ ...draft, name: event.target.value })
                            }
                            placeholder="Nombre y apellido"
                          />
                        </label>
                        <label>
                          <span>Correo (opcional)</span>
                          <input
                            value={draft.email}
                            onChange={event =>
                              setDraft({ ...draft, email: event.target.value })
                            }
                            placeholder="usuario@coronel.pe"
                            type="email"
                          />
                        </label>
                        <label>
                          <span>Disponibilidad</span>
                          <select
                            value={draft.active}
                            onChange={event =>
                              setDraft({
                                ...draft,
                                active: Number(event.target.value),
                              })
                            }
                          >
                            <option value={1}>Disponible</option>
                            <option value={0}>No disponible</option>
                          </select>
                        </label>
                      </div>
                      <div className="promo-edit-actions">
                        <button
                          type="button"
                          className="promo-btn-save"
                          disabled={
                            draft.name.trim().length < 2 || update.isPending
                          }
                          onClick={() => saveEdit(user)}
                        >
                          {update.isPending ? "Guardando…" : "Guardar cambios"}
                        </button>
                        <button
                          type="button"
                          className="promo-btn-sec"
                          onClick={() => {
                            setEditing(null);
                            setConfirmDeleteId(null);
                          }}
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          className="promo-btn-danger"
                          onClick={() => setConfirmDeleteId(user.id)}
                        >
                          <Trash2 size={13} /> Eliminar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="promo-card-row">
                      <div className="promo-card-info">
                        <div className="promo-card-title">
                          <b>{user.name}</b>
                          <Pill tone={user.active ? "green" : "neutral"}>
                            {user.active ? "Disponible" : "No disponible"}
                          </Pill>
                        </div>
                        <small>{user.email || "Sin correo registrado"}</small>
                      </div>
                      <div className="promo-card-actions">
                        <button
                          type="button"
                          className="promo-btn-sec"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            setEditing(user.id);
                            setDraft({
                              name: user.name,
                              email: user.email || "",
                              active: user.active ? 1 : 0,
                            });
                          }}
                        >
                          <Pencil size={13} /> Editar
                        </button>
                        <button
                          type="button"
                          className="promo-btn-sec"
                          disabled={update.isPending}
                          onClick={() => toggle(user)}
                        >
                          {user.active ? "No disponible" : "Disponible"}
                        </button>
                        <button
                          type="button"
                          className="promo-btn-danger"
                          disabled={remove.isPending}
                          onClick={() => setConfirmDeleteId(user.id)}
                          title="Eliminar encargado"
                        >
                          <Trash2 size={13} /> Eliminar
                        </button>
                      </div>
                    </div>
                  )}

                  {isConfirmingDelete && (
                    <div className="promo-delete-confirm">
                      <span>
                        ¿Eliminar a <b>“{user.name}”</b> definitivamente?
                      </span>
                      <div>
                        <button
                          type="button"
                          className="promo-btn-danger-solid"
                          disabled={remove.isPending}
                          onClick={() => handleDelete(user)}
                        >
                          {remove.isPending ? "Eliminando…" : "Sí, eliminar"}
                        </button>
                        <button
                          type="button"
                          className="promo-btn-sec"
                          onClick={() => setConfirmDeleteId(null)}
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
          <Empty
            text={
              users.length
                ? "No hay encargados que coincidan con este filtro."
                : "Aún no hay encargados. Agrega el primero arriba."
            }
          />
        )}
      </section>

      {audit.filter(item => item.entity === "responsable").length > 0 && (
        <AuditPanel audit={audit.filter(item => item.entity === "responsable")} />
      )}
    </>
  );
}
function TargetHistory({
  history,
  records,
  catalog,
  audit,
}: {
  history: TargetHistoryItem[];
  records: RecordItem[];
  catalog: ServerCatalogItem[];
  audit: AuditItem[];
}) {
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [activeRange, setActiveRange] = useState<
    "month" | "previous" | "30d" | "clear" | "custom"
  >("clear");
  const catalogKey = (value: string) =>
    normalizeText(value).replace(/[^a-z0-9]/g, "");
  const catalogMap = useMemo(
    () =>
      new Map(
        catalog.flatMap(item => [
          [catalogKey(item.id), item.name],
          [catalogKey(item.name), item.name],
        ])
      ),
    [catalog]
  );
  const displayName = (value: string) =>
    catalogMap.get(catalogKey(value)) || displayServer(value);
  const rows = useMemo(() => {
    const map: Record<
      string,
      {
        month: string;
        monthKey: string;
        shortMonth: string;
        server: string;
        surveys: number;
        answered: number;
        good: number;
      }
    > = {};
    records.forEach(record => {
      const date = parseDate(record.timestamp);
      if (!date) return;
      const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      if ((fromDate && day < fromDate) || (toDate && day > toDate)) return;
      const server = displayName(record.registeredBy);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      const key = `${monthKey}\u0000${server}`;
      map[key] ??= {
        month: new Intl.DateTimeFormat("es-PE", {
          month: "long",
          year: "numeric",
        }).format(date),
        monthKey,
        shortMonth: new Intl.DateTimeFormat("es-PE", {
          month: "short",
          year: "2-digit",
        }).format(date),
        server,
        surveys: 0,
        answered: 0,
        good: 0,
      };
      map[key].surveys += 1;
      const quality = clean(record.quality);
      if (["bueno", "regular", "malo"].includes(quality)) {
        map[key].answered += 1;
        if (quality === "bueno") map[key].good += 1;
      }
    });
    return Object.values(map)
      .sort(
        (a, b) =>
          a.monthKey.localeCompare(b.monthKey) ||
          b.surveys - a.surveys ||
          a.server.localeCompare(b.server, "es")
      )
      .map(row => ({
        ...row,
        positive: row.answered
          ? Math.round((row.good / row.answered) * 100)
          : null,
      }));
  }, [records, catalogMap, fromDate, toDate]);
  const setHistoryRange = (range: "month" | "previous" | "30d" | "clear") => {
    setActiveRange(range);
    const now = new Date();
    const input = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (range === "clear") {
      setFromDate("");
      setToDate("");
      return;
    }
    if (range === "month") {
      setFromDate(input(new Date(now.getFullYear(), now.getMonth(), 1)));
      setToDate(input(now));
      return;
    }
    if (range === "previous") {
      setFromDate(input(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
      setToDate(input(new Date(now.getFullYear(), now.getMonth(), 0)));
      return;
    }
    setFromDate(
      input(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29))
    );
    setToDate(input(now));
  };
  const monthStats = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; surveys: number; answered: number; good: number }
    >();
    records.forEach(record => {
      const date = parseDate(record.timestamp);
      if (!date) return;
      const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      if ((fromDate && day < fromDate) || (toDate && day > toDate)) return;
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      const current = map.get(key) ?? {
        key,
        label: new Intl.DateTimeFormat("es-PE", {
          month: "long",
          year: "numeric",
        }).format(date),
        surveys: 0,
        answered: 0,
        good: 0,
      };
      current.surveys += 1;
      const quality = clean(record.quality);
      if (["bueno", "regular", "malo"].includes(quality)) {
        current.answered += 1;
        if (quality === "bueno") current.good += 1;
      }
      map.set(key, current);
    });
    return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [records, fromDate, toDate]);
  const latestMonth = monthStats[monthStats.length - 1];
  const previousMonth = monthStats[monthStats.length - 2];
  const latestPct =
    latestMonth && latestMonth.answered
      ? Math.round((latestMonth.good / latestMonth.answered) * 100)
      : null;
  const previousPct =
    previousMonth && previousMonth.answered
      ? Math.round((previousMonth.good / previousMonth.answered) * 100)
      : null;
  const qualityDelta =
    latestPct !== null && previousPct !== null ? latestPct - previousPct : null;
  const latestTarget = [...history].sort(
    (a, b) => new Date(b.changedAt).getTime() - new Date(a.changedAt).getTime()
  )[0];
  const targetPct = latestTarget?.positiveQualityPercent ?? null;
  const serverTotals = rows.reduce<Record<string, { surveys: number; answered: number; good: number }>>(
    (acc, row) => {
      acc[row.server] ??= { surveys: 0, answered: 0, good: 0 };
      acc[row.server].surveys += row.surveys;
      acc[row.server].answered += row.answered;
      acc[row.server].good += row.good;
      return acc;
    },
    {}
  );
  const topServer = Object.entries(serverTotals).sort(
    (a, b) => b[1].surveys - a[1].surveys
  )[0];
  const historyExportColumns = [
    "Mes",
    "Equipo/Mesero",
    "Encuestas",
    "Calidad respondida",
    "Calidad positiva",
  ];
  const [historyPdfPreview, setHistoryPdfPreview] = useState<ExportPreviewData | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    "todos" | "cumple" | "reforzar" | "pocas"
  >("todos");
  const goalQuality = targetPct ?? 80;
  const goalSurveys = latestTarget?.surveysPerServer ?? 10;
  const analyzedRows = useMemo(
    () =>
      rows.map(row => {
        const isDelivery = row.server === "DELIVERY / WEB";
        const rowGoalSurveys = isDelivery
          ? (latestTarget?.surveysPerDelivery ?? 10)
          : goalSurveys;
        const lowSample = row.answered < 20;
        const lowQuality = row.positive !== null && row.positive < goalQuality;
        const lowVolume = row.surveys < rowGoalSurveys;
        if (lowSample) {
          return {
            ...row,
            rowGoalSurveys,
            status: "pocas" as const,
            tone: "neutro" as const,
            actionTone: "neutro" as const,
            label: "Pocas encuestas",
            action: `Aún son pocas opiniones (${row.answered} de 20) para evaluar; pedir más encuestas QR.`,
          };
        }
        if (lowQuality) {
          return {
            ...row,
            rowGoalSurveys,
            status: "reforzar" as const,
            tone: "rojo" as const,
            actionTone: "alerta" as const,
            label: "Reforzar atención",
            action: `Está debajo de tu meta (${goalQuality}%); revisa sus comentarios en Voz del cliente.`,
          };
        }
        if (lowVolume) {
          return {
            ...row,
            rowGoalSurveys,
            status: "reforzar" as const,
            tone: "ambar" as const,
            actionTone: "ambar" as const,
            label: "Falta volumen",
            action: `Buena calidad (${row.positive ?? 0}%); recuérdale pedir más encuestas QR.`,
          };
        }
        return {
          ...row,
          rowGoalSurveys,
          status: "cumple" as const,
          tone: "verde" as const,
          actionTone: "verde" as const,
          label: "Cumple meta",
          action: "Buen desempeño ese mes; reconocer y mantener el estándar.",
        };
      }),
    [rows, goalQuality, goalSurveys, latestTarget]
  );
  const filteredHistoryRows = useMemo(
    () =>
      statusFilter === "todos"
        ? analyzedRows
        : analyzedRows.filter(row => row.status === statusFilter),
    [analyzedRows, statusFilter]
  );
  const groupedHistoryMonths = useMemo(() => {
    const groups: {
      month: string;
      surveys: number;
      answered: number;
      good: number;
      items: typeof filteredHistoryRows;
    }[] = [];
    const byMonth = new Map<string, (typeof groups)[number]>();
    filteredHistoryRows.forEach(row => {
      let group = byMonth.get(row.month);
      if (!group) {
        group = {
          month: row.month,
          surveys: 0,
          answered: 0,
          good: 0,
          items: [],
        };
        byMonth.set(row.month, group);
        groups.push(group);
      }
      group.surveys += row.surveys;
      group.answered += row.answered;
      group.good += row.good;
      group.items.push(row);
    });
    return groups;
  }, [filteredHistoryRows]);
  const historyInitials = (name: string) => {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase() || "EQ";
  };
  const historyExportRows = rows.map(row => [
    row.month,
    row.server,
    row.surveys,
    row.answered,
    row.positive === null ? "" : `${row.positive}%`,
  ]);
  const exportHistory = () =>
    downloadGenericCsv(
      `historial-metas-coronel-${new Date().toISOString().slice(0, 10)}.csv`,
      historyExportColumns,
      historyExportRows
    );
  const buildPdfChartSeries = () => {
    const monthOrder = Array.from(
      new Map(
        rows.map(row => [
          row.monthKey,
          { monthKey: row.monthKey, label: row.shortMonth || row.month },
        ])
      ).values()
    ).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
    const teamPoints = monthOrder.map(m => {
      const mRows = rows.filter(r => r.monthKey === m.monthKey);
      const surveys = mRows.reduce((sum, r) => sum + r.surveys, 0);
      const answered = mRows.reduce((sum, r) => sum + r.answered, 0);
      const good = mRows.reduce((sum, r) => sum + r.good, 0);
      const value = answered ? Math.round((good / answered) * 100) : null;
      return {
        label: m.label,
        value,
        surveys,
        meets: value !== null && value >= goalQuality,
      };
    });
    const servers = Array.from(
      rows.reduce((map, r) => {
        map.set(r.server, (map.get(r.server) || 0) + r.surveys);
        return map;
      }, new Map<string, number>())
    )
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"))
      .map(([server]) => server);
    return [
      {
        key: "TODOS",
        label: "Todo el equipo",
        chart: {
          title: "Progreso del equipo mes a mes (% Bueno)",
          goalValue: goalQuality,
          unit: "%" as const,
          points: teamPoints,
        },
      },
      ...servers.map(server => ({
        key: server,
        label: server,
        chart: {
          title: `Progreso de ${server} mes a mes (% Bueno)`,
          goalValue: goalQuality,
          unit: "%" as const,
          points: monthOrder.map(m => {
            const match = rows.find(
              r => r.monthKey === m.monthKey && r.server === server
            );
            const value = match ? match.positive : null;
            return {
              label: m.label,
              value,
              surveys: match?.surveys ?? 0,
              meets: value !== null && value >= goalQuality,
            };
          }),
        },
      })),
    ];
  };
  const exportHistoryPdf = () => {
    const chartSeries = buildPdfChartSeries();
    setHistoryPdfPreview({
      title: "Historial de metas",
      subtitle: `${rows.length} registros · ${fromDate || "inicio"} a ${toDate || "hoy"}`,
      columns: historyExportColumns,
      rows: historyExportRows,
      filename: `historial-metas-coronel-${new Date().toISOString().slice(0, 10)}.pdf`,
      groupFirstColumn: true,
      chart: chartSeries[0]?.chart,
      chartSeries,
    });
  };
  return (
    <>
      <section className="eq-hero">
        <img className="eq-hero-fondo" src="/fotos/hero-equipo.jpg" alt="" />
        <div className="eq-hero-caja">
          <h2>
            {latestPct !== null && targetPct !== null ? (
              latestPct >= targetPct ? (
                <>
                  Tu equipo{" "}
                  <span className="titular-suave">supera la meta</span> (
                  {latestPct}% vs {targetPct}%).
                </>
              ) : (
                <>
                  La calidad está en{" "}
                  <span className="eq-problema">{latestPct}%</span>,{" "}
                  <span className="titular-suave">
                    debajo de tu meta ({targetPct}%)
                  </span>
                  .
                </>
              )
            ) : (
              <>
                Evolución mensual del equipo{" "}
                <span className="titular-suave">y sus metas</span>.
              </>
            )}
          </h2>
          <p>
            Revisa cómo cambió el desempeño mes a mes por persona y qué metas se
            ajustaron en el camino.
          </p>
          <div className="eq-hero-acciones">
            <button
              type="button"
              className="eq-cta-claro"
              onClick={() =>
                document
                  .getElementById("history-results")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
            >
              Ver resultados por mes
            </button>
            <button
              type="button"
              className="eq-cta-suave"
              onClick={exportHistoryPdf}
            >
              Exportar PDF
            </button>
          </div>
        </div>
        <aside className="eq-pulso-card" aria-label="Meta vigente">
          <span className="eq-pulso-eyebrow">META VIGENTE</span>
          <div className="eq-pulso-top">
            <span className="eq-pulso-num num">
              {latestPct !== null ? `${latestPct}%` : "—"}
            </span>
            <span className="eq-pulso-tag">
              {qualityDelta !== null
                ? `${qualityDelta >= 0 ? "+" : ""}${qualityDelta} pts vs mes anterior`
                : targetPct !== null
                  ? `Meta ${targetPct}%`
                  : "Sin meta"}
            </span>
          </div>
          <p className="eq-pulso-sub">
            {latestTarget
              ? `Salón: ${latestTarget.surveysPerServer} · Delivery: ${latestTarget.surveysPerDelivery ?? 10} · Calidad: ${latestTarget.positiveQualityPercent}%`
              : "Aún sin metas guardadas"}
          </p>
          <div className="eq-pulso-barra" aria-hidden="true">
            <i className="b" style={{ width: `${latestPct ?? 0}%` }} />
          </div>
          <div className="eq-pulso-ley">
            <span>
              <i style={{ background: "#34c471" }} />
              {latestMonth
                ? `${latestMonth.label} (${latestMonth.answered} respuestas)`
                : "Sin período activo"}
            </span>
          </div>
        </aside>
      </section>

      <section className="overview-datos" aria-label="Resumen del historial">
        <span>
          <b
            className={
              latestPct !== null && targetPct !== null && latestPct < targetPct
                ? "alerta"
                : ""
            }
          >
            {latestPct !== null ? `${latestPct}%` : "—"}
          </b>{" "}
          calidad actual
        </span>
        <span>
          <b>{targetPct !== null ? `${targetPct}%` : "—"}</b> meta vigente
        </span>
        <span>
          <b>{monthStats.length}</b> meses con datos
        </span>
        <span>
          <b>{history.length}</b> cambios de meta
        </span>
      </section>

      <div
        className="eq-periodo-bar"
        role="region"
        aria-label="Filtro de período del historial"
      >
        <div className="eq-periodo-izq">
          <span className="eq-periodo-lbl">PERÍODO</span>
          <div className="eq-periodo-btns">
            <button
              type="button"
              className={activeRange === "month" ? "activo" : ""}
              onClick={() => setHistoryRange("month")}
            >
              Este mes
            </button>
            <button
              type="button"
              className={activeRange === "previous" ? "activo" : ""}
              onClick={() => setHistoryRange("previous")}
            >
              Mes anterior
            </button>
            <button
              type="button"
              className={activeRange === "30d" ? "activo" : ""}
              onClick={() => setHistoryRange("30d")}
            >
              Últimos 30 días
            </button>
            <button
              type="button"
              className={activeRange === "clear" ? "activo" : ""}
              onClick={() => setHistoryRange("clear")}
            >
              Todo
            </button>
          </div>
          <div className="eq-fechas">
            <label>
              <span>Desde</span>
              <DatePickerField
                value={fromDate}
                onChange={value => {
                  setFromDate(value);
                  setActiveRange("custom");
                }}
                ariaLabel="Fecha desde"
              />
            </label>
            <label>
              <span>Hasta</span>
              <DatePickerField
                value={toDate}
                onChange={value => {
                  setToDate(value);
                  setActiveRange("custom");
                }}
                ariaLabel="Fecha hasta"
              />
            </label>
          </div>
        </div>
        <span className="eq-periodo-meta">
          {plural(rows.length, "registro visible", "registros visibles")}
        </span>
      </div>

      <section className="eq-sec">
        <div className="eq-sec-cab">
          <div>
            <h3>Qué nos dice el historial</h3>
            <p className="eq-sec-sub">
              Lectura rápida de cumplimiento, tendencia mensual y carga de
              atención.
            </p>
          </div>
          <span className="eq-sec-cuenta">Resumen ejecutivo</span>
        </div>

        <div className="eq-guia-grid">
          <article
            className={`eq-guia-card ${
              latestPct !== null && targetPct !== null && latestPct < targetPct
                ? "ambar"
                : "verde"
            }`}
          >
            <span className="eq-guia-paso">01 · CALIDAD VS META</span>
            <h4>
              {latestPct === null
                ? "Sin calidad en el período"
                : `${latestPct}% de clientes satisfechos`}
            </h4>
            <p>
              {latestMonth
                ? `${latestMonth.label} · ${
                    targetPct === null
                      ? "sin meta registrada"
                      : `meta ${targetPct}%`
                  } · ${latestMonth.answered} respuestas calificadas.`
                : "No hay respuestas calificadas en el rango seleccionado."}
            </p>
            <button
              type="button"
              className="eq-guia-link"
              onClick={() =>
                document
                  .getElementById("history-results")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
            >
              Ver resultados →
            </button>
          </article>

          <article
            className={`eq-guia-card ${
              qualityDelta === null
                ? "ambar"
                : qualityDelta >= 0
                  ? "verde"
                  : "alerta"
            }`}
          >
            <span className="eq-guia-paso">02 · TENDENCIA MENSUAL</span>
            <h4>
              {qualityDelta === null
                ? "Sin mes anterior comparable"
                : `${qualityDelta >= 0 ? "+" : ""}${qualityDelta} puntos vs. mes anterior`}
            </h4>
            <p>
              {latestPct !== null && previousPct !== null
                ? `Pasó de ${previousPct}% a ${latestPct}% entre ${previousMonth?.label} y ${latestMonth?.label}.`
                : "Se necesitan al menos dos meses con respuestas para medir tendencia."}
            </p>
          </article>

          <article className="eq-guia-card verde">
            <span className="eq-guia-paso">03 · QUIÉN ATIENDE MÁS</span>
            <h4>{topServer?.[0] || "Sin volumen por mesero"}</h4>
            <p>
              {topServer
                ? `${topServer[1].surveys} encuestas · ${
                    topServer[1].answered
                      ? Math.round(
                          (topServer[1].good / topServer[1].answered) * 100
                        )
                      : 0
                  }% positivo.`
                : "No hay encuestas asociadas a meseros en el período."}
            </p>
            <button
              type="button"
              className="eq-guia-link"
              onClick={() =>
                document
                  .getElementById("history-results")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
            >
              Ver tabla →
            </button>
          </article>
        </div>
      </section>

      <TargetPerformanceChart
        rows={rows}
        goalSurveys={goalSurveys}
        goalQuality={goalQuality}
      />
      <section className="panel eq-panel-aire" id="history-results" style={{ marginTop: 20 }}>
        <div className="eq-sec-cab" style={{ marginBottom: 12 }}>
          <div>
            <h3>Resultados observados por mes y persona</h3>
            <p className="eq-sec-sub">
              Compara cada mes contra tu meta (<b>{goalSurveys} encuestas</b> y{" "}
              <b>{goalQuality}% Bueno</b>) para saber qué pasó y qué hacer.
            </p>
          </div>
          <div className="export-group">
            <button onClick={exportHistory}>
              <Download size={14} /> CSV
            </button>
            <button onClick={exportHistoryPdf}>
              <FileText size={14} /> PDF
            </button>
          </div>
        </div>

        <div className="eq-periodo-btns" style={{ marginBottom: 14 }}>
          {([
            ["todos", `Todos (${analyzedRows.length})`],
            [
              "cumple",
              `Cumple meta (${analyzedRows.filter(r => r.status === "cumple").length})`,
            ],
            [
              "reforzar",
              `Por reforzar (${analyzedRows.filter(r => r.status === "reforzar").length})`,
            ],
            [
              "pocas",
              `Pocas encuestas (${analyzedRows.filter(r => r.status === "pocas").length})`,
            ],
          ] as const).map(([key, label]) => (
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

        {groupedHistoryMonths.length ? (
          <div className="th-meses-lista">
            {groupedHistoryMonths.map(group => {
              const monthPct = group.answered
                ? Math.round((group.good / group.answered) * 100)
                : null;
              return (
                <div className="th-mes-grupo" key={group.month}>
                  <div className="th-mes-cab">
                    <h4>
                      {group.month.charAt(0).toUpperCase() +
                        group.month.slice(1)}
                    </h4>
                    <div className="th-mes-resumen">
                      <span>{group.items.length} personas</span>
                      <span>{group.surveys} encuestas</span>
                      <b
                        className={
                          monthPct !== null && monthPct < goalQuality
                            ? "alerta"
                            : ""
                        }
                      >
                        {monthPct === null ? "Sin dato" : `${monthPct}% Bueno`}
                      </b>
                    </div>
                  </div>
                  <div className="eq-lista">
                    {group.items.map((row, index) => {
                      const volPct = Math.round(
                        (row.surveys / Math.max(row.rowGoalSurveys, 1)) * 100
                      );
                      const qualPct = row.positive ?? 0;
                      return (
                        <article
                          className={`eq-fila ${row.status === "cumple" ? "cumple" : ""}`}
                          key={`${group.month}-${row.server}-${index}`}
                        >
                          <span className="eq-rank">#{index + 1}</span>
                          <span className="eq-avatar" aria-hidden="true">
                            {historyInitials(row.server)}
                          </span>
                          <div className="eq-nombre">
                            <b>{row.server}</b>
                            <small>
                              {row.surveys} encuestas · {row.answered} con
                              calificación
                            </small>
                            <span className={`eq-accion-linea ${row.actionTone}`}>
                              {row.action}
                            </span>
                          </div>
                          <div className="eq-metric">
                            <div className="eq-metric-top">
                              <span>Encuestas logradas</span>
                              <b>
                                {row.surveys} / {row.rowGoalSurveys} ({volPct}%)
                              </b>
                            </div>
                            <div className="eq-bar">
                              <i
                                className={
                                  row.surveys < row.rowGoalSurveys ? "ambar" : ""
                                }
                                style={{ width: `${Math.min(100, volPct)}%` }}
                              />
                            </div>
                          </div>
                          <div className="eq-metric">
                            <div className="eq-metric-top">
                              <span>Opiniones buenas</span>
                              <b
                                className={
                                  row.positive !== null &&
                                  row.positive < goalQuality
                                    ? "alerta"
                                    : ""
                                }
                              >
                                {row.positive === null
                                  ? "Sin dato"
                                  : `${qualPct}% Bueno`}
                              </b>
                            </div>
                            <div className="eq-bar">
                              <i
                                className={
                                  row.positive !== null &&
                                  row.positive < goalQuality
                                    ? "alerta"
                                    : ""
                                }
                                style={{
                                  width: `${row.positive === null ? 0 : qualPct}%`,
                                }}
                              />
                            </div>
                          </div>
                          <span className={`eq-et ${row.tone}`}>{row.label}</span>
                        </article>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Empty text="No hay resultados en este filtro o período." />
        )}
      </section>
      <section className="panel admin-table-panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">CAMBIOS DE CONFIGURACIÓN</p>
            <h3>Metas guardadas</h3>
          </div>
          <Pill tone="blue">{history.length} cambios</Pill>
        </div>
        {history.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Período</th>
                  <th>Encuestas por mesero</th>
                  <th>Encuestas delivery/web</th>
                  <th>Calidad positiva</th>
                  <th>Guardó</th>
                </tr>
              </thead>
              <tbody>
                {history.map(item => (
                  <tr key={item.id}>
                    <td>{formatDateTime(item.changedAt)}</td>
                    <td>{item.periodLabel}</td>
                    <td>{item.surveysPerServer}</td>
                    <td>{item.surveysPerDelivery ?? 10}</td>
                    <td>{item.positiveQualityPercent}%</td>
                    <td>{item.changedBy || "Dashboard"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty text="Todavía no hay cambios de metas registrados." />
        )}
      </section>
      <AuditPanel audit={audit.filter(item => item.entity === "metas")} />
      {historyPdfPreview && (
        <ExportPreviewModal
          data={historyPdfPreview}
          onClose={() => setHistoryPdfPreview(null)}
        />
      )}
    </>
  );
}
function AuditPanel({ audit }: { audit: AuditItem[] }) {
  return (
    <section className="panel audit-panel">
      <div className="panel-head">
        <div>
          <p className="eyebrow">CAMBIOS RECIENTES</p>
          <h3>Qué se cambió y quién lo hizo</h3>
        </div>
        <Pill tone="neutral">{plural(audit.length, "cambio", "cambios")}</Pill>
      </div>
      {audit.length ? (
        <div className="audit-list">
          {audit.slice(0, 12).map(item => (
            <div className="audit-row" key={item.id}>
              <span>
                <b>{item.action}</b>
                <small>{item.details || "Sin detalle"}</small>
              </span>
              <span>
                <b>{item.changedBy}</b>
                <small>{formatDateTime(item.changedAt)}</small>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <Empty text="Todavía no hay cambios registrados en este módulo." />
      )}
    </section>
  );
}
function buildProfiles(records: RecordItem[]): ClientProfile[] {
  const groups: Record<string, RecordItem[]> = {};
  records
    .filter(r => phoneDigits(r.phone) || normalizeText(r.clientName))
    .forEach(r => {
      const key = clientKeyOf(r);
      groups[key] ??= [];
      groups[key].push(r);
    });
  return Object.entries(groups).map(([key, rows]) => {
    const sorted = [...rows].reverse();
    const last = sorted[0] ?? rows[rows.length - 1];
    const quality = last.quality || "";
    const segment =
      clean(quality) === "malo" || clean(quality) === "regular"
        ? "En riesgo"
        : rows.length >= 3
          ? "Fiel"
          : rows.length === 2
            ? "Recurrente"
            : "Nuevo";
    return {
      key,
      name: last.clientName || "Cliente sin nombre",
      phone: last.phone || "",
      count: rows.length,
      quality,
      comment: last.comment || "",
      dish: last.dish || "",
      segment,
      source: displayServer(last.registeredBy),
      birthday: last.birthday || "",
    };
  });
}

function TargetPerformanceChart({
  rows,
  goalSurveys = 10,
  goalQuality = 80,
}: {
  rows: {
    month: string;
    monthKey?: string;
    shortMonth?: string;
    server: string;
    surveys: number;
    answered: number;
    good: number;
    positive: number | null;
  }[];
  goalSurveys?: number;
  goalQuality?: number;
}) {
  const months = useMemo(() => {
    const map = new Map<
      string,
      { month: string; monthKey: string; shortMonth: string }
    >();
    rows.forEach(row => {
      const monthKey = row.monthKey || row.month;
      if (!map.has(monthKey)) {
        map.set(monthKey, {
          month: row.month,
          monthKey,
          shortMonth: row.shortMonth || row.month,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      a.monthKey.localeCompare(b.monthKey)
    );
  }, [rows]);
  const staffList = useMemo(() => {
    const totals = new Map<string, number>();
    rows.forEach(row => {
      totals.set(row.server, (totals.get(row.server) || 0) + row.surveys);
    });
    return Array.from(totals.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"))
      .map(([server, surveys]) => ({ server, surveys }));
  }, [rows]);
  const [viewMode, setViewMode] = useState<"trend" | "month">("trend");
  const [selectedServer, setSelectedServer] = useState<string>("TODOS");
  const [metric, setMetric] = useState<"positive" | "surveys">("positive");
  const [selectedMonth, setSelectedMonth] = useState(
    months[months.length - 1]?.month || ""
  );
  useEffect(() => {
    if (!months.length) {
      setSelectedMonth("");
      return;
    }
    if (!months.some(item => item.month === selectedMonth)) {
      setSelectedMonth(months[months.length - 1].month);
    }
  }, [months, selectedMonth]);
  useEffect(() => {
    if (
      selectedServer !== "TODOS" &&
      !staffList.some(item => item.server === selectedServer)
    ) {
      setSelectedServer("TODOS");
    }
  }, [staffList, selectedServer]);

  const seriesPoints = useMemo(() => {
    return months.map(m => {
      const monthRows = rows.filter(
        r => (r.monthKey || r.month) === m.monthKey
      );
      const teamSurveysTotal = monthRows.reduce((sum, r) => sum + r.surveys, 0);
      const teamAnswered = monthRows.reduce((sum, r) => sum + r.answered, 0);
      const teamGood = monthRows.reduce((sum, r) => sum + r.good, 0);
      const teamPositive = teamAnswered
        ? Math.round((teamGood / teamAnswered) * 100)
        : null;
      const teamAvgSurveys = monthRows.length
        ? Math.round((teamSurveysTotal / monthRows.length) * 10) / 10
        : 0;
      if (selectedServer === "TODOS") {
        return {
          ...m,
          value: metric === "positive" ? teamPositive : teamAvgSurveys,
          teamRef: metric === "positive" ? teamPositive : teamAvgSurveys,
          surveys: teamSurveysTotal,
          answered: teamAnswered,
          activePeople: monthRows.length,
        };
      }
      const personRow = monthRows.find(r => r.server === selectedServer);
      return {
        ...m,
        value: personRow
          ? metric === "positive"
            ? personRow.positive
            : personRow.surveys
          : metric === "surveys"
            ? 0
            : null,
        teamRef: metric === "positive" ? teamPositive : teamAvgSurveys,
        surveys: personRow?.surveys ?? 0,
        answered: personRow?.answered ?? 0,
        activePeople: 1,
      };
    });
  }, [months, rows, selectedServer, metric]);

  const validPoints = seriesPoints.filter(p => p.value !== null);
  const firstPoint = validPoints[0];
  const lastPoint = validPoints[validPoints.length - 1];
  const deltaValue =
    firstPoint && lastPoint && firstPoint.monthKey !== lastPoint.monthKey
      ? Math.round(((lastPoint.value as number) - (firstPoint.value as number)) * 10) / 10
      : null;
  const targetGoal = metric === "positive" ? goalQuality : goalSurveys;
  const meetsLatest =
    lastPoint && lastPoint.value !== null
      ? (lastPoint.value as number) >= targetGoal
      : false;
  const actorName =
    selectedServer === "TODOS" ? "Todo el equipo" : selectedServer;
  const unitText = metric === "positive" ? "% Bueno" : " encuestas";
  const unitShort = metric === "positive" ? "%" : "";
  const storyBadge = !validPoints.length
    ? "Sin datos"
    : deltaValue === null
      ? meetsLatest
        ? "✓ Cumple la meta"
        : "Debajo de la meta"
      : deltaValue > 0
        ? meetsLatest
          ? "↑ Mejorando y en meta"
          : "↑ Subió, falta para meta"
        : deltaValue < 0
          ? meetsLatest
            ? "↓ Bajó un poco, aún en meta"
            : "↓ Bajó — revisar"
          : meetsLatest
            ? "✓ Estable en la meta"
            : "= Estable debajo de meta";
  const storyTone = !validPoints.length
    ? "neutro"
    : meetsLatest && (deltaValue === null || deltaValue >= 0)
      ? "verde"
      : !meetsLatest
        ? "alerta"
        : "ambar";
  const storySummary = !validPoints.length
    ? `No hay encuestas registradas para ${actorName} en este período.`
    : deltaValue === null
      ? `En ${lastPoint.shortMonth}, ${actorName} logró ${lastPoint.value}${unitText} (tu meta es ${targetGoal}${unitShort}). Cuando haya otro mes verás si sube o baja.`
      : `En ${lastPoint.shortMonth}, ${actorName} logró ${lastPoint.value}${unitText} (tu meta es ${targetGoal}${unitShort}). ${
          deltaValue > 0
            ? `Subió +${deltaValue}${metric === "positive" ? " puntos" : " encuestas"} desde ${firstPoint.shortMonth}.`
            : deltaValue < 0
              ? `Bajó ${Math.abs(deltaValue)}${metric === "positive" ? " puntos" : " encuestas"} desde ${firstPoint.shortMonth}.`
              : `Se mantuvo igual desde ${firstPoint.shortMonth}.`
        }`;

  const maxBarValue =
    metric === "positive"
      ? 100
      : Math.max(
          goalSurveys * 1.25,
          ...seriesPoints.map(p => p.value ?? 0),
          10
        );
  const metaBottomPct = Math.min(
    96,
    Math.max(4, (targetGoal / Math.max(maxBarValue, 1)) * 100)
  );

  const visible = rows.filter(row => row.month === selectedMonth);
  const max = Math.max(...visible.map(row => row.surveys), 1);
  return (
    <section className="panel target-chart-panel">
      <div className="panel-head th-chart-head">
        <div>
          <p className="eyebrow">EVOLUCIÓN Y COMPARATIVA</p>
          <h3>
            {viewMode === "trend"
              ? "Progreso del equipo mes a mes"
              : "Encuestas por mesero y mes"}
          </h3>
          <small className="muted">
            {viewMode === "trend"
              ? "Elige a una persona y mira las columnas verdes (cumple) o rojas (faltó)."
              : "Elige un mes para ver cuántas encuestas hizo cada persona."}
          </small>
        </div>
        <div className="th-chart-controls">
          <div className="eq-periodo-btns" role="tablist" aria-label="Vista del gráfico">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "trend"}
              className={viewMode === "trend" ? "activo" : ""}
              onClick={() => setViewMode("trend")}
            >
              Progreso en el tiempo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "month"}
              className={viewMode === "month" ? "activo" : ""}
              onClick={() => setViewMode("month")}
            >
              Comparativa por mes
            </button>
          </div>
          {viewMode === "trend" ? (
            <div className="eq-periodo-btns" role="group" aria-label="Métrica del gráfico">
              <button
                type="button"
                className={metric === "positive" ? "activo" : ""}
                onClick={() => setMetric("positive")}
              >
                Calidad (%)
              </button>
              <button
                type="button"
                className={metric === "surveys" ? "activo" : ""}
                onClick={() => setMetric("surveys")}
              >
                Encuestas
              </button>
            </div>
          ) : (
            <select
              className="chart-month-select"
              value={selectedMonth}
              onChange={event => setSelectedMonth(event.target.value)}
            >
              {months.map(m => (
                <option key={m.monthKey} value={m.month}>
                  {m.month}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {viewMode === "trend" ? (
        rows.length ? (
          <>
            <div
              className="th-chart-staff"
              role="group"
              aria-label="Filtrar gráfico por personal"
            >
              <button
                type="button"
                className={selectedServer === "TODOS" ? "activo" : ""}
                onClick={() => setSelectedServer("TODOS")}
              >
                Todo el equipo
              </button>
              {staffList.map(item => (
                <button
                  type="button"
                  key={item.server}
                  className={selectedServer === item.server ? "activo" : ""}
                  onClick={() => setSelectedServer(item.server)}
                >
                  {item.server} <span>{item.surveys}</span>
                </button>
              ))}
            </div>

            <div className={`th-chart-story ${storyTone}`}>
              <strong className="th-story-badge">{storyBadge}</strong>
              <span>{storySummary}</span>
            </div>

            <div
              className="th-cols-chart"
              role="img"
              aria-label={`Columnas mensuales de ${actorName}`}
            >
              <div className="th-cols-inner">
                <div className="th-cols-stage">
                  <div className="th-cols-meta-area">
                    <div
                      className="th-col-meta-line"
                      style={{ bottom: `${metaBottomPct}%` }}
                    >
                      <span>
                        Meta: {targetGoal}
                        {metric === "positive" ? "%" : " enc."}
                      </span>
                    </div>
                    <div className="th-cols-bars">
                      {seriesPoints.map(p => {
                        const hasValue = p.value !== null;
                        const val = hasValue ? (p.value as number) : 0;
                        const meets = hasValue && val >= targetGoal;
                        const heightPct = hasValue
                          ? Math.max(
                              (val / Math.max(maxBarValue, 1)) * 100,
                              val > 0 ? 8 : 3
                            )
                          : 5;
                        return (
                          <div
                            className="th-col-bar-slot"
                            key={p.monthKey}
                            title={`${actorName} · ${p.month}: ${
                              hasValue
                                ? `${val}${unitShort} (${p.surveys} encuestas)`
                                : "Sin encuestas calificadas"
                            }`}
                          >
                            <div
                              className={`th-col-bar ${
                                !hasValue
                                  ? "sin-dato"
                                  : meets
                                    ? "verde"
                                    : "alerta"
                              }`}
                              style={{ height: `${Math.min(100, heightPct)}%` }}
                            >
                              <span
                                className={`th-col-val ${
                                  !hasValue
                                    ? "sin-dato"
                                    : meets
                                      ? "verde"
                                      : "alerta"
                                }`}
                              >
                                {hasValue ? `${val}${unitShort}` : "—"}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <div className="th-cols-labels">
                  {seriesPoints.map((p, idx) => {
                    const prevValid = seriesPoints
                      .slice(0, idx)
                      .reverse()
                      .find(item => item.value !== null);
                    const hasValue = p.value !== null;
                    const val = hasValue ? (p.value as number) : 0;
                    const meets = hasValue && val >= targetGoal;
                    const stepDelta =
                      hasValue && prevValid && prevValid.value !== null
                        ? Math.round((val - (prevValid.value as number)) * 10) /
                          10
                        : null;
                    return (
                      <div className="th-col-foot" key={p.monthKey}>
                        <b>{p.shortMonth}</b>
                        <span
                          className={`th-col-estado ${
                            !hasValue ? "neutro" : meets ? "verde" : "alerta"
                          }`}
                        >
                          {!hasValue ? "Sin dato" : meets ? "✓ Meta" : "Faltó"}
                        </span>
                        <small
                          className={`th-col-delta ${
                            stepDelta === null
                              ? "neutro"
                              : stepDelta > 0
                                ? "sube"
                                : stepDelta < 0
                                  ? "baja"
                                  : "igual"
                          }`}
                        >
                          {stepDelta === null
                            ? "Inicio"
                            : stepDelta > 0
                              ? `↑ +${stepDelta}${unitShort}`
                              : stepDelta < 0
                                ? `↓ -${Math.abs(stepDelta)}${unitShort}`
                                : "= Igual"}
                        </small>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="th-chart-legend">
              <span>
                <i className="dot verde" />
                Verde: Cumple la meta
              </span>
              <span>
                <i className="dot alerta" />
                Rojo: Debajo de la meta
              </span>
              <span>
                <i className="dot meta" />
                Línea naranja: Tu meta ({targetGoal}
                {metric === "positive" ? "% Bueno" : " encuestas"})
              </span>
            </div>
          </>
        ) : (
          <Empty text="No hay datos de meseros para graficar." />
        )
      ) : visible.length ? (
        <div className="target-bar-chart">
          {visible
            .sort((a, b) => b.surveys - a.surveys)
            .map(row => {
              const good =
                row.positive === null
                  ? 0
                  : Math.round((row.positive / 100) * row.surveys);
              const ci =
                row.positive === null ? null : wilsonInterval(good, row.surveys);
              return (
                <button
                  className="target-bar-row"
                  key={row.server}
                  title={`${row.server}: ${row.surveys} encuestas · ${row.positive === null ? "sin calidad" : `${row.positive}% positivo · IC95 ${ci ? `${Math.round(ci[0] * 100)}–${Math.round(ci[1] * 100)}%` : "—"}`}`}
                  onClick={() => {
                    const target =
                      document.getElementById("history-results") ||
                      document.getElementById("team-scorecard");
                    target?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                >
                  <span className="target-bar-name">{row.server}</span>
                  <span className="target-bar-track">
                    <i
                      style={{
                        width: `${Math.max((row.surveys / max) * 100, 5)}%`,
                      }}
                    />
                  </span>
                  <b>{row.surveys}</b>
                  <small>
                    {row.positive === null ? "—" : `${row.positive}%`}
                  </small>
                </button>
              );
            })}
        </div>
      ) : (
        <Empty text="No hay datos de meseros para graficar." />
      )}
    </section>
  );
}

function Voice({
  comments,
  records,
  positiveHighlights,
  negativeHighlights,
  positive,
  positiveCount,
  good,
  regular,
  bad,
  profiles,
  serverCatalog,
  onNavigate,
  onOpenClient,
}: {
  comments: RecordItem[];
  records: RecordItem[];
  positiveHighlights: SentimentHighlight[];
  negativeHighlights: SentimentHighlight[];
  positive: number;
  positiveCount: number;
  good: number;
  regular: number;
  bad: number;
  profiles: ClientProfile[];
  serverCatalog: ServerCatalogItem[];
  onNavigate: (page: Page) => void;
  onOpenClient: (key: string) => void;
}) {
  const productGroups = useMemo(() => {
    const map: Record<
      string,
      { count: number; good: number; answered: number }
    > = {};
    records.forEach(record => {
      const group = productGroupOf(record.dish.trim() || "Sin producto");
      map[group] ??= { count: 0, good: 0, answered: 0 };
      map[group].count += 1;
      if (hasScoredQuality(record.quality)) {
        map[group].answered += 1;
        if (clean(record.quality) === "bueno") map[group].good += 1;
      }
    });
    return Object.entries(map)
      .map(([name, value]) => ({
        name,
        ...value,
        score: value.answered ? value.good / value.answered : 0,
      }))
      .sort((a, b) => b.count - a.count);
  }, [records]);

  const starClients = useMemo(() => {
    const staffNames = new Set<string>();
    serverCatalog.forEach(item => {
      if (item.id) staffNames.add(normalizeText(item.id));
      if (item.name) staffNames.add(normalizeText(item.name));
    });
    records.forEach(record => {
      if (record.registeredBy) {
        staffNames.add(normalizeText(record.registeredBy));
        staffNames.add(normalizeText(displayServer(record.registeredBy)));
      }
    });
    return profiles
      .filter(p => {
        const name = normalizeText(p.name);
        if (!name || p.count < 2 || clean(p.quality) !== "bueno") return false;
        if (staffNames.has(name)) return false;
        if (/^(cliente|anonimo|prueba|sin nombre|delivery|salon|web)$/i.test(name)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
  }, [profiles, serverCatalog, records]);

  const [selected, setSelected] = useState<SentimentHighlight | null>(null);
  const [explorerTab, setExplorerTab] = useState<
    "todos" | "pedidos" | "alertas" | "elogios"
  >("todos");
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [voiceQuery, setVoiceQuery] = useState("");
  const [showAllComments, setShowAllComments] = useState(false);

  const praiseComments = useMemo(
    () => comments.filter(record => clean(record.quality) === "bueno"),
    [comments]
  );
  const alertComments = useMemo(
    () =>
      comments.filter(record => {
        const q = clean(record.quality);
        return q === "malo" || q === "regular";
      }),
    [comments]
  );
  const requestComments = useMemo(() => buildRequestComments(comments), [comments]);
  const requestTags = useMemo(() => {
    const counts: Record<string, number> = {};
    requestComments.forEach(record => {
      const tag = requestTag(record.comment);
      counts[tag] = (counts[tag] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [requestComments]);

  const newestFirst = useCallback(
    (list: RecordItem[]) =>
      list
        .slice()
        .sort(
          (a, b) =>
            (parseDate(b.timestamp)?.getTime() || 0) -
            (parseDate(a.timestamp)?.getTime() || 0)
        ),
    []
  );

  const explorerPool = useMemo(() => {
    const base =
      explorerTab === "pedidos"
        ? requestComments
        : explorerTab === "alertas"
          ? alertComments
          : explorerTab === "elogios"
            ? praiseComments
            : comments;
    const topicFiltered = selectedTopic
      ? base.filter(record => requestTag(record.comment) === selectedTopic)
      : base;
    const query = normalizeText(voiceQuery.trim());
    const searched = query
      ? topicFiltered.filter(record =>
          normalizeText(
            `${record.comment} ${record.dish || ""} ${record.clientName || ""} ${requestTag(record.comment)}`
          ).includes(query)
        )
      : topicFiltered;
    return newestFirst(searched);
  }, [
    explorerTab,
    requestComments,
    alertComments,
    praiseComments,
    comments,
    selectedTopic,
    voiceQuery,
    newestFirst,
  ]);

  const visibleComments = explorerPool.slice(
    0,
    showAllComments ? explorerPool.length : 6
  );

  const totalScored = Math.max(1, good + regular + bad);
  const goodPct = Math.round((good / totalScored) * 100);
  const regularPct = Math.round((regular / totalScored) * 100);
  const badPct = Math.max(0, 100 - goodPct - regularPct);
  const positivePct = Math.round(positive <= 1 ? positive * 100 : positive);

  const profileKeys = useMemo(
    () => new Set(profiles.map(p => p.key)),
    [profiles]
  );

  const focusPhrase = useMemo(() => {
    const articleFor = (rawTag: string) => {
      const t = rawTag.trim().toLowerCase();
      if (t === "ambiente") return "el ambiente";
      if (t === "promos" || t === "promociones") return "las promos";
      if (t === "tiempo" || t === "espera") return "la espera";
      if (t === "sabor") return "el sabor";
      if (t === "papas") return "las papas";
      if (t === "variedad") return "la variedad";
      if (t === "sugerencia" || t === "sugerencias") return "las sugerencias";
      if (t === "servicio" || t === "atencion" || t === "atención") return "el servicio";
      if (t === "porcion" || t === "porción" || t === "porciones") return "las porciones";
      return t;
    };
    const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
    const topTwo = requestTags.slice(0, 2).map(([tag]) => articleFor(tag));
    if (topTwo.length === 2) return `${cap(topTwo[0])} y ${topTwo[1]}`;
    if (topTwo.length === 1) return cap(topTwo[0]);
    return "Los detalles del servicio";
  }, [requestTags]);

  const featuredPraise =
    newestFirst(praiseComments)[0]?.comment ||
    "Muy rico el pollo y buena atención del equipo.";
  const featuredAlert =
    newestFirst(alertComments)[0]?.comment ||
    "Hay comentarios regulares o malos esperando revisión.";

  const dishPhotos = [
    "/fotos/hero-pollo.jpg",
    "/fotos/plato-parrilla.jpg",
    "/fotos/plato-guarniciones.jpg",
    "/fotos/plato-criollo.jpg",
  ];

  return (
    <>
      <section className="voz-hero">
        <img className="voz-hero-fondo" src="/fotos/hero-clientes.jpg" alt="" />
        <div className="voz-hero-caja">
          <h2>
            Tus clientes aman el sabor.{" "}
            <span className="voz-problema">{focusPhrase}</span>{" "}
            <span className="titular-suave">son lo único que te resta</span>.
          </h2>
          <p>
            De <b>{plural(positiveCount, "encuesta", "encuestas")}</b>,{" "}
            <b>{praiseComments.length} son elogios</b>,{" "}
            <b>{requestComments.length} traen pedidos concretos</b> y{" "}
            <b>{alertComments.length} requieren atención</b>.
          </p>
          <div className="voz-hero-acciones">
            <button
              type="button"
              className="voz-cta-claro"
              onClick={() => {
                setExplorerTab("pedidos");
                setSelectedTopic(null);
                document
                  .getElementById("voz-explorador")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              Explorar {requestComments.length} pedidos
            </button>
            <button
              type="button"
              className="voz-cta-suave"
              onClick={() =>
                document
                  .getElementById("voz-duelo-bloque")
                  ?.scrollIntoView({ behavior: "smooth", block: "center" })
              }
            >
              Ver qué corregir hoy
            </button>
          </div>
        </div>
        <aside className="voz-pulso-card" aria-label="Sentimiento de calidad">
          <span className="voz-pulso-eyebrow">SENTIMIENTO DE CALIDAD</span>
          <div className="voz-pulso-top">
            <span className="voz-pulso-num num">{positivePct}%</span>
            <span className="voz-pulso-tag">
              {positivePct >= 85
                ? "Muy positiva"
                : positivePct >= 70
                  ? "Positiva"
                  : "Atención"}
            </span>
          </div>
          <p className="voz-pulso-sub">
            {positiveCount} encuestas respondidas · {comments.length} con comentario
          </p>
          <div className="voz-pulso-barra" aria-hidden="true">
            <i className="b" style={{ width: `${goodPct}%` }} />
            <i className="r" style={{ width: `${regularPct}%` }} />
            <i className="m" style={{ width: `${badPct}%` }} />
          </div>
          <div className="voz-pulso-ley">
            <span>
              <i style={{ background: "#34c471" }} />
              {goodPct}% Bueno
            </span>
            <span>
              <i style={{ background: "#8aa79a" }} />
              {regularPct}% Regular
            </span>
            <span>
              <i style={{ background: "#ff7b66" }} />
              {badPct}% Malo
            </span>
          </div>
        </aside>
      </section>

      <section className="voz-sec" id="voz-duelo-bloque">
        <div className="voz-sec-cab">
          <div>
            <h3>Qué funciona y qué toca corregir hoy</h3>
            <p className="voz-sec-sub">
              Empieza aquí: refuerza lo que enamora al equipo y ataca hoy los
              focos que te quitan puntos.
            </p>
          </div>
          <span className="voz-sec-cuenta">
            {comments.length} comentarios analizados
          </span>
        </div>

        <div className="voz-duelo">
          <article className="voz-card-ama">
            <div className="voz-duelo-top">
              <div className="voz-duelo-titulo">
                <span className="voz-duelo-ico" aria-hidden="true">
                  <Sparkles size={15} />
                </span>
                <h4>SIGUE HACIENDO ESTO</h4>
              </div>
              <span className="voz-duelo-badge-dark">
                {praiseComments.length} elogios
              </span>
            </div>
            <blockquote className="voz-duelo-cita-box">
              <p className="voz-duelo-cita">“{featuredPraise}”</p>
            </blockquote>
            <span className="voz-chips-lbl">
              Lo que más repiten (toca una señal para ver citas):
            </span>
            <div className="voz-chips">
              {positiveHighlights.length ? (
                positiveHighlights.map(item => (
                  <button
                    type="button"
                    key={item.word}
                    className="voz-chip ama-dark"
                    onClick={() => setSelected(item)}
                  >
                    {item.word} <b>×{item.count}</b>
                  </button>
                ))
              ) : (
                <span className="voz-duelo-sub">
                  Sin palabras positivas repetidas todavía.
                </span>
              )}
            </div>
            <div className="voz-duelo-foot">
              <span>Comparte esto con el equipo antes del turno</span>
              <button
                type="button"
                className="voz-duelo-link claro"
                onClick={() => {
                  setExplorerTab("elogios");
                  setSelectedTopic(null);
                  document
                    .getElementById("voz-explorador")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              >
                Ver {praiseComments.length} elogios →
              </button>
            </div>
          </article>

          <article className="voz-card-duele">
            <div className="voz-duelo-top">
              <div className="voz-duelo-titulo alerta">
                <span className="voz-duelo-ico alerta" aria-hidden="true">
                  <AlertTriangle size={15} />
                </span>
                <h4>CORRIGE ESTO HOY</h4>
              </div>
              <span className="voz-et rojo">{alertComments.length} alertas</span>
            </div>
            <blockquote className="voz-duelo-cita-box oscuro">
              <p className="voz-duelo-cita oscuro">“{featuredAlert}”</p>
            </blockquote>
            <span className="voz-chips-lbl oscuro">
              Focos que más restan hoy (toca para leer):
            </span>
            <div className="voz-chips">
              {negativeHighlights.length ? (
                negativeHighlights.map(item => (
                  <button
                    type="button"
                    key={item.word}
                    className="voz-chip mal"
                    onClick={() => setSelected(item)}
                  >
                    {item.word} <b>×{item.count}</b>
                  </button>
                ))
              ) : (
                <span className="voz-duelo-sub oscuro">
                  No hay señales negativas repetidas.
                </span>
              )}
            </div>
            <div className="voz-duelo-foot oscuro">
              <span>Cada queja abierta ya está en tu cola</span>
              <button
                type="button"
                className="voz-duelo-link"
                onClick={() => onNavigate("priorities")}
              >
                Ir a Prioridades →
              </button>
            </div>
          </article>
        </div>
      </section>

      <section className="voz-sec" id="voz-explorador">
        <div className="voz-sec-cab">
          <div>
            <h3>Explora los comentarios</h3>
            <p className="voz-sec-sub">
              Filtra por tipo, tema o palabra clave para leer exactamente qué
              dijo cada cliente.
            </p>
          </div>
          <span className="voz-sec-cuenta">
            {explorerPool.length} comentario{explorerPool.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="panel voz-explorador">
          <div className="voz-exp-barra">
            <div
              className="voz-exp-tabs"
              role="tablist"
              aria-label="Filtrar comentarios"
            >
              {(
                [
                  ["todos", "Todos", comments.length],
                  ["pedidos", "Pedidos", requestComments.length],
                  ["alertas", "Alertas", alertComments.length],
                  ["elogios", "Elogios", praiseComments.length],
                ] as const
              ).map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={explorerTab === key}
                  className={explorerTab === key ? "activo" : ""}
                  onClick={() => {
                    setExplorerTab(key);
                    setShowAllComments(false);
                  }}
                >
                  {label} <b>{count}</b>
                </button>
              ))}
            </div>
            <label className="voz-exp-buscar">
              <Search size={14} />
              <input
                type="search"
                value={voiceQuery}
                onChange={event => {
                  setVoiceQuery(event.target.value);
                  setShowAllComments(false);
                }}
                placeholder="Buscar por plato, tema o palabra…"
                aria-label="Buscar comentarios"
              />
            </label>
          </div>

          {requestTags.length > 0 && (
            <div
              className="voz-exp-temas"
              role="group"
              aria-label="Temas que se repiten"
            >
              <span className="voz-exp-temas-lbl">Temas frecuentes:</span>
              <button
                type="button"
                className={selectedTopic === null ? "activo" : ""}
                onClick={() => setSelectedTopic(null)}
              >
                Todos
              </button>
              {requestTags.slice(0, 6).map(([tag, count]) => (
                <button
                  key={tag}
                  type="button"
                  className={selectedTopic === tag ? "activo" : ""}
                  onClick={() =>
                    setSelectedTopic(current => (current === tag ? null : tag))
                  }
                >
                  {tag} <b>{count}</b>
                </button>
              ))}
            </div>
          )}

          {visibleComments.length ? (
            <div className="voz-exp-lista">
              {visibleComments.map(record => {
                const q = clean(record.quality);
                const topic = requestTag(record.comment);
                const cKey = clientKeyOf(record);
                const hasProfile = Boolean(cKey && profileKeys.has(cKey));
                return (
                  <article
                    className={`voz-exp-fila ${q === "malo" ? "malo" : q === "regular" ? "regular" : ""}`}
                    key={`${record.id}-${record.timestamp}`}
                  >
                    <div>
                      <div className="voz-exp-meta">
                        <span
                          className={`voz-et ${q === "malo" ? "rojo" : q === "bueno" ? "verde" : "neutro"}`}
                        >
                          {record.quality || "Sin calidad"}
                        </span>
                        {topic && (
                          <span className="voz-et neutro">{topic}</span>
                        )}
                        <span>
                          {formatDate(record.timestamp)} ·{" "}
                          {record.dish || "Producto no indicado"} ·{" "}
                          {channelOf(record)}
                        </span>
                      </div>
                      <p>“{record.comment}”</p>
                    </div>
                    {hasProfile ? (
                      <button
                        type="button"
                        className="voz-exp-ir"
                        onClick={() => onOpenClient(cKey)}
                      >
                        Ver ficha →
                      </button>
                    ) : (
                      <span className="voz-et neutro">Sin ficha</span>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <Empty text="No hay comentarios que coincidan con este filtro." />
          )}

          {explorerPool.length > 0 && (
            <div className="voz-exp-pie">
              <span>
                Mostrando {visibleComments.length} de {explorerPool.length}{" "}
                comentarios
              </span>
              {explorerPool.length > 6 && (
                <button
                  type="button"
                  className="voz-ver-mas"
                  onClick={() => setShowAllComments(value => !value)}
                >
                  {showAllComments
                    ? "Ver menos"
                    : `Ver los ${explorerPool.length} comentarios`}
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="voz-sec">
        <div className="voz-sec-cab">
          <div>
            <h3>Platos y clientes fieles</h3>
            <p className="voz-sec-sub">
              Qué categorías sostienen tu nota y qué clientes frecuentes merecen
              un detalle o reseña.
            </p>
          </div>
          <span className="voz-sec-cuenta">Por producto y cliente</span>
        </div>

        <div className="voz-grid-2">
          <div className="panel voz-panel-aire">
            <div className="voz-bloque-tit">
              <h4>Qué platos gustan más (y cuál revisar)</h4>
              <span className="voz-et verde">
                {productGroups.length} grupos
              </span>
            </div>
            <div className="voz-productos">
              {productGroups.map((group, index) => {
                const pct = group.answered ? Math.round(group.score * 100) : 0;
                const isLow = Boolean(group.answered) && pct < 88;
                return (
                  <div className="voz-prod" key={group.name}>
                    <img
                      className="voz-prod-foto"
                      src={
                        dishPhotoFor(group.name, index) ||
                        dishPhotos[index % dishPhotos.length]
                      }
                      alt=""
                    />
                    <div className="voz-prod-info">
                      <b>{group.name}</b>
                      <small>
                        {plural(group.count, "encuesta", "encuestas")} ·{" "}
                        {records.length
                          ? `${Math.round((group.count / records.length) * 100)}% del total`
                          : "Sin total"}
                      </small>
                    </div>
                    <span
                      className={`voz-prod-pct num ${isLow ? "alerta" : ""}`}
                    >
                      {group.answered ? `${pct}% Bueno` : "Sin dato"}
                    </span>
                    <div className="voz-prod-barra">
                      <i
                        className={isLow ? "alerta" : ""}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="panel voz-panel-aire">
            <div className="voz-bloque-tit">
              <h4>Clientes fieles para premiar</h4>
              <span className="voz-et verde">
                {starClients.length} destacados
              </span>
            </div>
            <p className="voz-nota" style={{ marginTop: 0 }}>
              Vuelven seguido y califican bien (sin incluir personal del local).
              Ideales para agradecer o pedir reseña.
            </p>
            {starClients.length ? (
              <div className="voz-estrellas">
                {starClients.map((client, idx) => (
                  <button
                    type="button"
                    className={`voz-estrella ${idx === 0 ? "top" : ""}`}
                    key={client.key}
                    onClick={() => onOpenClient(client.key)}
                  >
                    <span className="voz-estrella-ico" aria-hidden="true">
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21 7 14.2 2 9.3l6.9-1z" />
                      </svg>
                    </span>
                    <div>
                      <b>
                        {client.name}
                        {idx === 0 ? " · Cliente #1" : ""}
                      </b>
                      <small>
                        {client.count} visitas · {client.quality} ·{" "}
                        {client.phone || "Sin teléfono"}
                      </small>
                    </div>
                    <span className="voz-et verde">Fiel</span>
                  </button>
                ))}
              </div>
            ) : (
              <Empty text="Aún no hay clientes fieles con 2+ visitas buenas." />
            )}
          </div>
        </div>
      </section>

      <div className="dashboard-grid overview-bottom-charts">
        <SurveyChart records={records} />
        <MonthlyComparison records={records} />
      </div>

      <section className="voz-banda">
        <img className="voz-banda-fondo" src="/fotos/hero-atencion.jpg" alt="" />
        <div className="voz-banda-caja">
          <h3>
            Escuchar sin actuar{" "}
            <span className="titular-suave">no cambia el próximo turno</span>.
          </h3>
          <p>
            Cada comentario negativo que se repite ya aparece en tu cola de
            Prioridades. Revisa los casos abiertos y convierte una queja en una
            segunda visita.
          </p>
          <button
            type="button"
            className="voz-cta-claro"
            onClick={() => onNavigate("priorities")}
          >
            Ir a Prioridades
          </button>
        </div>
      </section>

      {selected &&
        createPortal(
          <div
            className="modal-backdrop voz-modal-backdrop"
            onClick={() => setSelected(null)}
          >
            <div
              className="comment-modal"
              onClick={event => event.stopPropagation()}
            >
              <div className="modal-head">
                <div>
                  <p className="eyebrow">CONTEXTO DE LA SEÑAL</p>
                  <h3>
                    Comentarios con <strong>“{selected.word}”</strong>
                  </h3>
                  <p className="muted comment-modal-count">
                    {selected.count} mención(es) encontrada(s).
                  </p>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setSelected(null)}
                >
                  <X size={17} />
                </button>
              </div>
              <div className="highlight-comments">
                {selected.comments.map(comment => (
                  <article key={comment.id}>
                    <div>
                      <b>{formatDateTime(comment.timestamp)}</b>
                      <Pill
                        tone={
                          clean(comment.quality) === "malo"
                            ? "red"
                            : clean(comment.quality) === "regular"
                              ? "orange"
                              : "green"
                        }
                      >
                        {comment.quality || "Sin calidad"}
                      </Pill>
                    </div>
                    <p>“{comment.comment}”</p>
                    <small>
                      {comment.clientName || "Cliente sin nombre"} ·{" "}
                      {comment.dish || "Producto no indicado"}
                    </small>
                  </article>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
function MonthlyComparison({ records }: { records: RecordItem[] }) {
  const comparison = useMemo(() => {
    const dated = records
      .map(r => ({ r, d: parseDate(r.timestamp) }))
      .filter((x): x is { r: RecordItem; d: Date } => Boolean(x.d));
    if (!dated.length) return null;
    const latest = new Date(Math.max(...dated.map(x => x.d.getTime())));
    const year = latest.getFullYear();
    const month = latest.getMonth();
    const currentRows = dated.filter(
      x => x.d.getFullYear() === year && x.d.getMonth() === month
    );
    const prevDate = new Date(year, month - 1, 1);
    const prevRowsAll = dated.filter(
      x =>
        x.d.getFullYear() === prevDate.getFullYear() &&
        x.d.getMonth() === prevDate.getMonth()
    );
    const cutoff = latest.getDate();
    const prevRows = prevRowsAll.filter(x => x.d.getDate() <= cutoff);
    const positive = (rows: typeof currentRows) => {
      const answered = rows.filter(x => hasScoredQuality(x.r.quality));
      return answered.length
        ? Math.round(
            (answered.filter(x => clean(x.r.quality) === "bueno").length /
              answered.length) *
              100
          )
        : 0;
    };
    const delta = (a: number, b: number) =>
      b ? Math.round(((a - b) / b) * 100) : null;
    return {
      current: currentRows.length,
      previous: prevRows.length,
      currentPositive: positive(currentRows),
      previousPositive: positive(prevRows),
      surveyDelta: delta(currentRows.length, prevRows.length),
      qualityDelta: delta(positive(currentRows), positive(prevRows)),
      label: new Intl.DateTimeFormat("es-PE", {
        month: "long",
        year: "numeric",
      }).format(latest),
      prevLabel: new Intl.DateTimeFormat("es-PE", {
        month: "long",
        year: "numeric",
      }).format(prevDate),
      cutoff,
    };
  }, [records]);
  if (!comparison) return null;
  return (
    <section className="panel monthly-comparison">
      <div className="panel-head">
        <div>
          <p className="eyebrow">COMPARACIÓN MENSUAL ACUMULADA</p>
          <h3>
            {comparison.label} vs. {comparison.prevLabel}
          </h3>
          <small className="muted">
            Acumulado hasta el día {comparison.cutoff} del mes, para comparar el
            mismo tramo.
          </small>
        </div>
        <Pill
          tone={
            comparison.surveyDelta !== null && comparison.surveyDelta >= 0
              ? "green"
              : "red"
          }
        >
          {comparison.surveyDelta === null
            ? "Sin base"
            : `${comparison.surveyDelta >= 0 ? "+" : ""}${comparison.surveyDelta}% encuestas`}
        </Pill>
      </div>
      <div className="monthly-grid">
        <div>
          <span>Encuestas actuales</span>
          <strong>{comparison.current}</strong>
          <small>
            {comparison.previous
              ? `Anterior: ${comparison.previous}`
              : "Sin datos previos"}
          </small>
        </div>
        <div>
          <span>Calidad positiva actual</span>
          <strong>{comparison.currentPositive}%</strong>
          <small>
            {comparison.previous
              ? `Anterior: ${comparison.previousPositive}%`
              : "Sin datos previos"}
            {comparison.qualityDelta === null
              ? ""
              : ` · ${comparison.qualityDelta >= 0 ? "+" : ""}${comparison.qualityDelta} pp`}
          </small>
        </div>
        <div>
          <span>Lectura</span>
          <strong>
            {comparison.surveyDelta === null
              ? "Primera base"
              : comparison.surveyDelta >= 0
                ? "Más participación"
                : "Menor participación"}
          </strong>
          <small>Se compara el mismo número de días</small>
        </div>
      </div>
    </section>
  );
}

function ComparisonBar({
  label,
  current,
  previous,
  suffix = "",
}: {
  label: string;
  current: number;
  previous: number;
  suffix?: string;
}) {
  const max = Math.max(current, previous, 1);
  return (
    <div className="comparison-bar-group">
      <div className="comparison-bar-label">
        <b>{label}</b>
        <span>
          Actual {current}
          {suffix} · Anterior {previous}
          {suffix}
        </span>
      </div>
      <div className="comparison-bar-line">
        <i
          className="comparison-bar-current"
          style={{
            width: `${Math.max((current / max) * 100, current ? 4 : 0)}%`,
          }}
        />
        <em
          style={{
            width: `${Math.max((previous / max) * 100, previous ? 4 : 0)}%`,
          }}
        />
      </div>
      <div className="comparison-bar-legend">
        <span>
          <i className="legend-current" />
          Actual
        </span>
        <span>
          <i className="legend-previous" />
          Anterior
        </span>
      </div>
    </div>
  );
}

function PeriodComparison({
  records,
  fromDate,
  toDate,
}: {
  records: RecordItem[];
  fromDate: string;
  toDate: string;
}) {
  const comparison = useMemo(() => {
    if (!fromDate || !toDate || fromDate > toDate) return null;
    const from = new Date(`${fromDate}T00:00:00`);
    const to = new Date(`${toDate}T23:59:59`);
    const previousPeriod = getPreviousPeriod(fromDate, toDate);
    if (!previousPeriod) return null;
    const previousFrom = previousPeriod.from;
    const previousTo = previousPeriod.to;
    const inRange = (value: string, start: Date, end: Date) => {
      const date = parseDate(value);
      return Boolean(date && date >= start && date <= end);
    };
    const current = records.filter(r => inRange(r.timestamp, from, to));
    const previous = records.filter(r =>
      inRange(r.timestamp, previousFrom, previousTo)
    );
    const metrics = (rows: RecordItem[]) => {
      const answered = rows.filter(r => hasScoredQuality(r.quality));
      const good = answered.filter(r => clean(r.quality) === "bueno").length;
      const salon = rows.filter(
        r => displayServer(r.registeredBy) !== "DELIVERY / WEB"
      ).length;
      return {
        surveys: rows.length,
        salon,
        positive: answered.length
          ? Math.round((good / answered.length) * 100)
          : null,
      };
    };
    const currentMetrics = metrics(current);
    const previousMetrics = metrics(previous);
    const delta = (now: number, old: number) =>
      old ? Math.round(((now - old) / old) * 100) : null;
    const dateLabel = (date: Date) =>
      new Intl.DateTimeFormat("es-PE", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(date);
    return {
      current: currentMetrics,
      previous: previousMetrics,
      surveyDelta: delta(currentMetrics.surveys, previousMetrics.surveys),
      salonDelta: delta(currentMetrics.salon, previousMetrics.salon),
      qualityPoints:
        currentMetrics.positive !== null && previousMetrics.positive !== null
          ? currentMetrics.positive - previousMetrics.positive
          : null,
      currentLabel: `${dateLabel(from)} – ${dateLabel(to)}`,
      previousLabel: `${dateLabel(previousFrom)} – ${dateLabel(previousTo)}`,
    };
  }, [records, fromDate, toDate]);
  if (!comparison)
    return (
      <section className="panel period-comparison">
        <div>
          <p className="eyebrow">COMPARAR</p>
          <h3>Elige fechas para comparar</h3>
          <small className="muted">
            Elige Desde y Hasta. Compararemos con el tramo anterior de la misma
            duración.
          </small>
        </div>
      </section>
    );
  return (
    <section className="panel period-comparison">
      <div className="panel-head">
        <div>
          <p className="eyebrow">COMPARAR</p>
          <h3>Contra el período anterior</h3>
          <small className="muted">
            {comparison.currentLabel} vs. {comparison.previousLabel} · misma
            duración
          </small>
        </div>
        <Pill
          tone={
            comparison.surveyDelta === null || comparison.surveyDelta >= 0
              ? "green"
              : "red"
          }
        >
          {comparison.surveyDelta === null
            ? "Sin base anterior"
            : `${comparison.surveyDelta >= 0 ? "+" : ""}${comparison.surveyDelta}% encuestas`}
        </Pill>
      </div>
      <div className="monthly-grid">
        <div>
          <span>Encuestas actuales</span>
          <strong>{comparison.current.surveys}</strong>
          <small>
            {comparison.previous.surveys
              ? formatCountChange(
                  comparison.current.surveys,
                  comparison.previous.surveys,
                  comparison.surveyDelta
                )
              : "Sin datos previos"}
          </small>
        </div>
        <div>
          <span>Encuestas de salón</span>
          <strong>{comparison.current.salon}</strong>
          <small>
            {comparison.previous.salon
              ? formatCountChange(
                  comparison.current.salon,
                  comparison.previous.salon,
                  comparison.salonDelta
                )
              : "Sin datos previos"}
          </small>
        </div>
        <div>
          <span>Calidad positiva</span>
          <strong>
            {comparison.current.positive === null
              ? "—"
              : `${comparison.current.positive}%`}
          </strong>
          <small>
            {comparison.previous.positive === null
              ? "Sin datos previos"
              : `Anterior: ${comparison.previous.positive}% · diferencia ${comparison.qualityPoints === null ? "—" : `${comparison.qualityPoints >= 0 ? "+" : ""}${comparison.qualityPoints} puntos`}`}
          </small>
        </div>
      </div>
      <div className="comparison-visual">
        <ComparisonBar
          label="Encuestas"
          current={comparison.current.surveys}
          previous={comparison.previous.surveys}
        />
        <ComparisonBar
          label="Salón"
          current={comparison.current.salon}
          previous={comparison.previous.salon}
        />
        <ComparisonBar
          label="Calidad positiva"
          current={comparison.current.positive ?? 0}
          previous={comparison.previous.positive ?? 0}
          suffix="%"
        />
      </div>
      <p className="comparison-explanation">
        <b>Cómo leerlo:</b> la variación porcentual compara el tamaño actual
        contra el anterior. Los <b>puntos</b> de calidad son una resta directa:
        79% − 100% = −21 puntos; no son −21%.
      </p>
    </section>
  );
}

function ServerAvatar({ name }: { name: string }) {
  const hue =
    Math.abs(name.split("").reduce((n, char) => n + char.charCodeAt(0), 0)) %
    360;
  return (
    <svg
      className="server-avatar-image"
      viewBox="0 0 48 48"
      role="img"
      aria-label={`Avatar de ${name}`}
    >
      <circle cx="24" cy="24" r="23" fill={`hsl(${hue} 55% 92%)`} />
      <circle cx="24" cy="18" r="8" fill={`hsl(${hue} 45% 42%)`} />
      <path
        d="M10 42c1.5-9 7-13 14-13s12.5 4 14 13"
        fill={`hsl(${hue} 45% 42%)`}
      />
      <path d="M16 17c1-7 15-10 17 1-4-3-10-3-17-1Z" fill="#17324d" />
    </svg>
  );
}

function Team({
  onNavigate,
  records,
  catalog,
}: {
  onNavigate: (page: Page, filter?: string, focus?: OverviewFocus) => void;
  records: RecordItem[];
  catalog: ServerCatalogItem[];
}) {
  const targetsQuery = trpc.targets.get.useQuery();
  const saveTargetsMutation = trpc.targets.save.useMutation();
  const askPin = useAdminPin();
  const [targetSurveys, setTargetSurveys] = useState(
    () => localStorage.getItem("coronel.targetSurveys") || "10"
  );
  const [targetDelivery, setTargetDelivery] = useState(
    () => localStorage.getItem("coronel.targetDelivery") || "10"
  );
  const [targetQuality, setTargetQuality] = useState(
    () => localStorage.getItem("coronel.targetQuality") || "80"
  );
  const [saved, setSaved] = useState(false);
  const [targetsOpen, setTargetsOpen] = useState(false);
  const [activeQuickPeriod, setActiveQuickPeriod] = useState<
    "7d" | "month" | "clear" | "custom"
  >("clear");
  const utils = trpc.useUtils();
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const surveyGoal = Math.max(1, Number(targetSurveys) || 1);
  const qualityGoal = Math.min(100, Math.max(1, Number(targetQuality) || 1));
  const deliveryGoal = Math.max(1, Number(targetDelivery) || 1);
  const catalogMap = useMemo(() => {
    const key = (value: string) =>
      normalizeText(value).replace(/[^a-z0-9]/g, "");
    return new Map(
      catalog.flatMap(item => [
        [key(item.id), item.name],
        [key(item.name), item.name],
      ])
    );
  }, [catalog]);
  const displayTeamName = (value: string) => {
    const key = normalizeText(value).replace(/[^a-z0-9]/g, "");
    return (
      catalogMap.get(key) ||
      value
        .trim()
        .toUpperCase()
        .replace(/[.\s]+/g, " ")
    );
  };
  useEffect(() => {
    if (targetsQuery.data) {
      setTargetSurveys(String(targetsQuery.data.surveysPerServer));
      setTargetDelivery(String(targetsQuery.data.surveysPerDelivery ?? 10));
      setTargetQuality(String(targetsQuery.data.positiveQualityPercent));
      localStorage.setItem(
        "coronel.targetSurveys",
        String(targetsQuery.data.surveysPerServer)
      );
      localStorage.setItem(
        "coronel.targetDelivery",
        String(targetsQuery.data.surveysPerDelivery ?? 10)
      );
      localStorage.setItem(
        "coronel.targetQuality",
        String(targetsQuery.data.positiveQualityPercent)
      );
    }
  }, [targetsQuery.data]);
  const periodRecords = useMemo(
    () => records.filter(r => isWithinDateRange(r.timestamp, fromDate, toDate)),
    [records, fromDate, toDate]
  );
  const servers = useMemo(
    () =>
      Object.entries(
        periodRecords.reduce<Record<string, number>>((acc, r) => {
          const name = displayServer(r.registeredBy);
          if (name !== "DELIVERY / WEB") {
            const canonical = displayTeamName(name);
            acc[canonical] = (acc[canonical] || 0) + 1;
          }
          return acc;
        }, {})
      ).sort((a, b) => b[1] - a[1]),
    [periodRecords, catalogMap]
  );
  const qualityByServer = useMemo(
    () =>
      servers.map(([name, count]) => {
        const rows = periodRecords.filter(
          r =>
            displayServer(r.registeredBy) !== "DELIVERY / WEB" &&
            displayTeamName(displayServer(r.registeredBy)) === name
        );
        const answered = rows.filter(r => hasScoredQuality(r.quality));
        const good = answered.filter(r => clean(r.quality) === "bueno").length;
        return {
          name,
          count,
          good,
          answered: answered.length,
          pct: answered.length ? (good / answered.length) * 100 : 0,
          ci: wilsonInterval(good, answered.length),
        };
      }),
    [servers, periodRecords, catalogMap]
  );
  const lowSampleServers = qualityByServer.filter(server => server.answered < 20);
  const reliableServers = qualityByServer.filter(server => server.answered >= 20);
  const needQualityServers = reliableServers.filter(
    server => server.pct < qualityGoal
  );
  const rankedRows = useMemo(
    () =>
      [...qualityByServer].sort((a, b) => {
        const aRel = a.answered >= 20 ? 1 : 0;
        const bRel = b.answered >= 20 ? 1 : 0;
        if (aRel !== bRel) return bRel - aRel;
        if (aRel && bRel && Math.round(b.pct) !== Math.round(a.pct)) {
          return b.pct - a.pct;
        }
        return b.count - a.count;
      }),
    [qualityByServer]
  );
  const salonRecords = periodRecords.filter(
    r => displayServer(r.registeredBy) !== "DELIVERY / WEB"
  );
  const salonCount = salonRecords.length;
  const deliveryRecords = periodRecords.filter(
    r => displayServer(r.registeredBy) === "DELIVERY / WEB"
  );
  const deliveryCount = deliveryRecords.length;
  const deliveryGap = deliveryCount - deliveryGoal;
  const deliveryAnswered = deliveryRecords.filter(r =>
    hasScoredQuality(r.quality)
  );
  const deliveryGood = deliveryAnswered.filter(
    r => clean(r.quality) === "bueno"
  ).length;
  const deliveryPositivePct = deliveryAnswered.length
    ? Math.round((deliveryGood / deliveryAnswered.length) * 100)
    : null;
  const periodAnswered = periodRecords.filter(r => hasScoredQuality(r.quality));
  const periodGood = periodAnswered.filter(
    r => clean(r.quality) === "bueno"
  ).length;
  const teamPositivePct = periodAnswered.length
    ? Math.round((periodGood / periodAnswered.length) * 100)
    : 0;
  const starServer =
    rankedRows.find(s => s.answered >= 20 && s.pct >= qualityGoal) ??
    rankedRows.find(s => s.answered > 0) ??
    null;
  const coachServer =
    needQualityServers.slice().sort((a, b) => a.pct - b.pct)[0] ?? null;
  const volumeFocusServers = qualityByServer.filter(
    s => s.count < surveyGoal || s.answered < 20
  );
  const salonSharePct = periodRecords.length
    ? Math.round((salonCount / periodRecords.length) * 100)
    : 0;
  const deliverySharePct = periodRecords.length
    ? Math.max(0, 100 - salonSharePct)
    : 0;
  const serverInitials = (name: string) => {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase() || "EQ";
  };
  const setQuickPeriod = (period: "7d" | "month" | "clear") => {
    setActiveQuickPeriod(period);
    const now = new Date();
    if (period === "clear") {
      setFromDate("");
      setToDate("");
      return;
    }
    const start =
      period === "7d"
        ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
        : new Date(now.getFullYear(), now.getMonth(), 1);
    const toInput = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    setFromDate(toInput(start));
    setToDate(toInput(now));
  };
  const saveTargets = async () => {
    const surveys = Math.max(1, Number(targetSurveys) || 1);
    const delivery = Math.max(1, Number(targetDelivery) || 1);
    const quality = Math.min(100, Math.max(1, Number(targetQuality) || 1));
    const pin = await askPin(
      "Guardar las metas del equipo. El cambio quedará en el historial."
    );
    if (!pin) return;
    saveTargetsMutation.mutate(
      {
        surveysPerServer: surveys,
        surveysPerDelivery: delivery,
        positiveQualityPercent: quality,
        periodLabel,
        adminPin: pin,
      },
      {
        onSuccess: async () => {
          setTargetSurveys(String(surveys));
          setTargetDelivery(String(delivery));
          setTargetQuality(String(quality));
          localStorage.setItem("coronel.targetSurveys", String(surveys));
          localStorage.setItem("coronel.targetDelivery", String(delivery));
          localStorage.setItem("coronel.targetQuality", String(quality));
          setSaved(true);
          setTargetsOpen(false);
          await Promise.all([
            utils.targets.history.refetch(),
            utils.targets.get.refetch(),
          ]);
        },
      }
    );
  };
  const periodLabel =
    fromDate || toDate
      ? `${fromDate || "inicio"} → ${toDate || "hoy"}`
      : "Todos los datos";

  return (
    <>
      <section className="eq-hero">
        <img className="eq-hero-fondo" src="/fotos/hero-equipo.jpg" alt="" />
        <div className="eq-hero-caja">
          <h2>
            {needQualityServers.length > 0 ? (
              <>
                Tu equipo sostiene{" "}
                <span className="titular-suave">
                  {teamPositivePct}% de calidad
                </span>
                , pero{" "}
                <span className="eq-problema">
                  {plural(needQualityServers.length, "mesero necesita", "meseros necesitan")} refuerzo
                </span>
                .
              </>
            ) : lowSampleServers.length > 0 ? (
              <>
                Tu equipo sostiene{" "}
                <span className="titular-suave">
                  {teamPositivePct}% de calidad
                </span>
                , pero{" "}
                <span className="eq-problema">
                  {plural(lowSampleServers.length, "mesero aún tiene", "meseros aún tienen")} muestra baja
                </span>
                .
              </>
            ) : (
              <>
                Tu equipo sostiene{" "}
                <span className="titular-suave">
                  {teamPositivePct}% de calidad
                </span>{" "}
                con muestra confiable en el período.
              </>
            )}
          </h2>
          <p>
            En {periodLabel === "Todos los datos" ? "este período" : periodLabel} van{" "}
            <b>{plural(periodRecords.length, "encuesta", "encuestas")}</b> (
            <b>{salonCount} en salón</b> y{" "}
            <b>{deliveryCount} por delivery/web</b>) con{" "}
            <b>{plural(servers.length, "mesero activo", "meseros activos")}</b>.
          </p>
          <div className="eq-hero-acciones">
            <button
              type="button"
              className="eq-cta-claro"
              onClick={() =>
                document
                  .getElementById("eq-ranking-bloque")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
            >
              Ver ranking del turno
            </button>
            <button
              type="button"
              className="eq-cta-suave"
              onClick={() => {
                setTargetsOpen(true);
                window.setTimeout(() => {
                  document
                    .getElementById("eq-metas-bloque")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" });
                }, 40);
              }}
            >
              Ajustar metas
            </button>
          </div>
        </div>
        <aside className="eq-pulso-card" aria-label="Cumplimiento del equipo">
          <span className="eq-pulso-eyebrow">CUMPLIMIENTO DEL EQUIPO</span>
          <div className="eq-pulso-top">
            <span className="eq-pulso-num num">{teamPositivePct}%</span>
            <span className="eq-pulso-tag">
              {teamPositivePct >= qualityGoal
                ? `Sobre meta (${qualityGoal}%)`
                : `Bajo meta (${qualityGoal}%)`}
            </span>
          </div>
          <p className="eq-pulso-sub">
            {salonCount} encuestas en salón · {deliveryCount} en delivery / web
          </p>
          <div className="eq-pulso-barra" aria-hidden="true">
            <i className="b" style={{ width: `${salonSharePct}%` }} />
            <i className="d" style={{ width: `${deliverySharePct}%` }} />
          </div>
          <div className="eq-pulso-ley">
            <span>
              <i style={{ background: "#34c471" }} />
              {salonSharePct}% Salón ({salonCount})
            </span>
            <span>
              <i style={{ background: "#f2b24c" }} />
              {deliverySharePct}% Delivery / web ({deliveryCount})
            </span>
          </div>
        </aside>
      </section>

      <div
        className="eq-periodo-bar"
        role="region"
        aria-label="Filtro de período del equipo"
      >
        <div className="eq-periodo-izq">
          <span className="eq-periodo-lbl">PERÍODO</span>
          <div className="eq-periodo-btns">
            <button
              type="button"
              className={activeQuickPeriod === "7d" ? "activo" : ""}
              onClick={() => setQuickPeriod("7d")}
            >
              Últimos 7 días
            </button>
            <button
              type="button"
              className={activeQuickPeriod === "month" ? "activo" : ""}
              onClick={() => setQuickPeriod("month")}
            >
              Este mes
            </button>
            <button
              type="button"
              className={activeQuickPeriod === "clear" ? "activo" : ""}
              onClick={() => setQuickPeriod("clear")}
            >
              Todo
            </button>
          </div>
          <div className="eq-fechas">
            <label>
              <span>Desde</span>
              <DatePickerField
                value={fromDate}
                onChange={value => {
                  setFromDate(value);
                  setActiveQuickPeriod("custom");
                }}
                ariaLabel="Fecha desde"
              />
            </label>
            <label>
              <span>Hasta</span>
              <DatePickerField
                value={toDate}
                onChange={value => {
                  setToDate(value);
                  setActiveQuickPeriod("custom");
                }}
                ariaLabel="Fecha hasta"
              />
            </label>
          </div>
          {fromDate && toDate && fromDate > toDate && (
            <span className="form-error" style={{ marginTop: 0 }}>
              La fecha inicial debe ser anterior a la final.
            </span>
          )}
        </div>
        <span className="eq-periodo-meta">
          {periodRecords.length} encuestas · {reliableServers.length} de{" "}
          {qualityByServer.length} meseros ya tienen base para evaluar
        </span>
      </div>

      {fromDate && toDate && fromDate <= toDate ? (
        <PeriodComparison
          records={records}
          fromDate={fromDate}
          toDate={toDate}
        />
      ) : null}

      <section className="eq-sec eq-guia-sec">
        <div className="eq-sec-cab">
          <div>
            <h3>Qué hacer hoy con estos números</h3>
            <p className="eq-sec-sub">
              Tres pasos rápidos para tu charla de 5 minutos antes de abrir el
              turno.
            </p>
          </div>
          <span className="eq-sec-cuenta">Guía del turno</span>
        </div>

        <div className="eq-guia-grid">
          <article className="eq-guia-card verde">
            <span className="eq-guia-paso">1 · FELICITA Y REFUERZA</span>
            <h4>
              {starServer
                ? `${starServer.name} lidera el turno`
                : "Aún sin líder definido"}
            </h4>
            <p>
              {starServer
                ? `Logró ${Math.round(starServer.pct)}% de opiniones buenas en ${plural(starServer.answered, "encuesta", "encuestas")}. Destácalo frente al equipo para contagiar el estándar.`
                : "Cuando el equipo registre encuestas calificadas en este período, aquí verás a quién felicitar primero."}
            </p>
          </article>

          <article
            className={`eq-guia-card ${coachServer ? "alerta" : "verde"}`}
          >
            <span className="eq-guia-paso">2 · ACOMPAÑA EN PRIVADO</span>
            <h4>
              {coachServer
                ? `Conversa con ${coachServer.name}`
                : "Sin alertas de calidad"}
            </h4>
            <p>
              {coachServer
                ? `Está en ${Math.round(coachServer.pct)}% Bueno (debajo de la meta de ${qualityGoal}%). Revisa sus comentarios en Voz del cliente y acuerda una mejora puntual.`
                : `Ningún mesero con suficientes encuestas está por debajo del ${qualityGoal}%. Solo mantén el ritmo actual.`}
            </p>
            {coachServer && (
              <button
                type="button"
                className="eq-guia-link"
                onClick={() => onNavigate("voice")}
              >
                Ver comentarios →
              </button>
            )}
          </article>

          <article
            className={`eq-guia-card ${
              volumeFocusServers.length > 0 || deliveryGap < 0
                ? "ambar"
                : "verde"
            }`}
          >
            <span className="eq-guia-paso">3 · IMPULSA MÁS ENCUESTAS</span>
            <h4>
              {volumeFocusServers.length > 0
                ? `Pide más QR a ${volumeFocusServers
                    .slice(0, 2)
                    .map(s => s.name)
                    .join(" y ")}`
                : deliveryGap < 0
                  ? "Refuerza las encuestas en Delivery"
                  : "Volumen en buena racha"}
            </h4>
            <p>
              {volumeFocusServers.length > 0
                ? "Aún les faltan respuestas para evaluar con justicia. Recuérdales ofrecer el QR al llevar la cuenta."
                : deliveryGap < 0
                  ? `Faltan ${plural(Math.abs(deliveryGap), "encuesta", "encuestas")} para llegar a la meta (${deliveryGoal}). Verifica que cada bolsa salga con su tarjeta QR.`
                  : "Tanto salón como delivery van bien encaminados en encuestas. Sigue sosteniendo el hábito del QR."}
            </p>
          </article>
        </div>
      </section>

      <section className="eq-sec" id="eq-ranking-bloque">
        <div className="eq-sec-cab">
          <div>
            <h3>Quién destaca y quién necesita apoyo</h3>
            <p className="eq-sec-sub">
              Ordenado por opiniones buenas y encuestas logradas frente a la
              meta de <b>{surveyGoal} encuestas</b> y <b>{qualityGoal}% Bueno</b>.
            </p>
          </div>
          <span className="eq-sec-cuenta">
            {servers.length} mesero{servers.length === 1 ? "" : "s"} con registro
          </span>
        </div>

        <div className="panel eq-panel-aire">
          {lowSampleServers.length > 0 && (
            <div className="eq-aviso" role="status">
              <AlertTriangle size={17} />
              <div>
                <strong>
                  Todavía faltan encuestas para evaluar con justicia:
                </strong>{" "}
                {lowSampleServers
                  .map(server => `${server.name} (${server.answered})`)
                  .join(", ")}{" "}
                tienen menos de 20 respuestas. Tómalo como pista inicial, no como
                nota definitiva.
              </div>
            </div>
          )}

          {rankedRows.length ? (
            <div className="eq-lista" id="team-scorecard">
              {rankedRows.map((s, idx) => {
                const meets = s.count >= surveyGoal && s.pct >= qualityGoal;
                const lowSample = s.answered < 20;
                const volPct = Math.round(
                  (s.count / Math.max(surveyGoal, 1)) * 100
                );
                const qualPct = Math.round(s.pct);
                const badge = lowSample
                  ? {
                      tone: "neutro",
                      label: "Muestra baja",
                      actionTone: "neutro",
                      action: "→ Pedir más encuestas antes de evaluar",
                    }
                  : meets
                    ? {
                        tone: "verde",
                        label: "Cumple meta",
                        actionTone: "verde",
                        action: "✓ Felicitar en la charla de turno",
                      }
                    : s.pct < qualityGoal
                      ? {
                          tone: "rojo",
                          label: "Reforzar atención",
                          actionTone: "alerta",
                          action: "→ Conversar en privado y revisar sus mesas",
                        }
                      : {
                          tone: "ambar",
                          label: "Falta volumen",
                          actionTone: "ambar",
                          action: "→ Buena nota; recordarle pedir más encuestas QR",
                        };

                return (
                  <article
                    className={`eq-fila ${!lowSample && meets ? "cumple" : ""}`}
                    key={s.name}
                  >
                    <span className="eq-rank">#{idx + 1}</span>
                    <span className="eq-avatar" aria-hidden="true">
                      {serverInitials(s.name)}
                    </span>
                    <div className="eq-nombre">
                      <b>{s.name}</b>
                      <small
                        title={
                          s.ci
                            ? `IC95 ${Math.round(s.ci[0] * 100)}–${Math.round(s.ci[1] * 100)}%`
                            : undefined
                        }
                      >
                        {lowSample
                          ? `${s.answered} opinión(es) · faltan ${Math.max(1, 20 - s.answered)} para evaluar con justicia`
                          : `${s.answered} clientes opinaron · resultado sólido`}
                      </small>
                      <span className={`eq-accion-linea ${badge.actionTone}`}>
                        {badge.action}
                      </span>
                    </div>
                    <div className="eq-metric">
                      <div className="eq-metric-top">
                        <span>Encuestas logradas</span>
                        <b>
                          {s.count} / {surveyGoal} ({volPct}%)
                        </b>
                      </div>
                      <div className="eq-bar">
                        <i
                          className={s.count < surveyGoal ? "ambar" : ""}
                          style={{ width: `${Math.min(100, volPct)}%` }}
                        />
                      </div>
                    </div>
                    <div className="eq-metric">
                      <div className="eq-metric-top">
                        <span>Opiniones buenas</span>
                        <b
                          className={
                            s.answered > 0 && qualPct < qualityGoal
                              ? "alerta"
                              : ""
                          }
                        >
                          {s.answered ? `${qualPct}% Bueno` : "Sin dato"}
                        </b>
                      </div>
                      <div className="eq-bar">
                        <i
                          className={
                            s.answered > 0 && qualPct < qualityGoal
                              ? "alerta"
                              : ""
                          }
                          style={{ width: `${s.answered ? qualPct : 0}%` }}
                        />
                      </div>
                    </div>
                    <span className={`eq-et ${badge.tone}`}>{badge.label}</span>
                  </article>
                );
              })}
            </div>
          ) : (
            <Empty text="No hay meseros identificados en este período." />
          )}
        </div>
      </section>

      <section className="eq-sec" id="eq-metas-bloque">
        <div className="eq-sec-cab">
          <div>
            <h3>Canal digital y metas compartidas</h3>
            <p className="eq-sec-sub">
              Sigue el avance de Delivery/Web y ajusta los objetivos del período
              con PIN de administrador.
            </p>
          </div>
          <span className="eq-sec-cuenta">Sincronizado con el equipo</span>
        </div>

        <div className="eq-grid-2">
          <div className="panel eq-panel-aire" id="delivery-scorecard">
            <div className="eq-bloque-tit">
              <h4>Encuestas Delivery / Web</h4>
              <span className={`eq-et ${deliveryGap >= 0 ? "ambar" : "neutro"}`}>
                Meta: {deliveryGoal} ·{" "}
                {deliveryGap >= 0
                  ? `+${deliveryGap} arriba`
                  : `faltan ${Math.abs(deliveryGap)}`}
              </span>
            </div>
            <div className="eq-delivery-hero">
              <span className="eq-delivery-num num">{deliveryCount}</span>
              <span className="eq-delivery-sub">
                encuestas recibidas ·{" "}
                {Math.round((deliveryCount / Math.max(deliveryGoal, 1)) * 100)}%
                del objetivo
                {deliveryPositivePct !== null
                  ? ` · ${deliveryPositivePct}% Bueno`
                  : ""}
              </span>
            </div>
            <div className="eq-bar eq-bar-lg">
              <i
                className="delivery"
                style={{
                  width: `${Math.min(100, (deliveryCount / Math.max(deliveryGoal, 1)) * 100)}%`,
                }}
              />
            </div>
            <div className="eq-tip">
              {deliveryGap >= 0
                ? `Buen ritmo: ya superaste la meta en +${deliveryGap} encuestas. Mantén la tarjeta QR en cada bolsa para sostenerlo.`
                : `Faltan ${plural(Math.abs(deliveryGap), "encuesta", "encuestas")} para tu meta. Verifica hoy que cada pedido salga con su tarjeta QR.`}
            </div>
          </div>

          <div className="panel eq-panel-aire" id="team-targets">
            <div className="eq-bloque-tit">
              <h4>Metas vigentes del equipo</h4>
              <button
                type="button"
                className="eq-ver-mas"
                aria-expanded={targetsOpen}
                onClick={() => setTargetsOpen(value => !value)}
              >
                {targetsOpen ? "Ocultar edición" : "Editar metas"}
              </button>
            </div>
            <div className="eq-metas-grid">
              <div className="eq-meta-box">
                <small>SALÓN</small>
                <b className="num">{surveyGoal}</b>
                <span>encuestas / mesero</span>
              </div>
              <div className="eq-meta-box">
                <small>DELIVERY</small>
                <b className="num">{deliveryGoal}</b>
                <span>encuestas / período</span>
              </div>
              <div className="eq-meta-box">
                <small>CALIDAD</small>
                <b className="num">{qualityGoal}%</b>
                <span>mínimo Bueno</span>
              </div>
            </div>

            {saved && !targetsOpen && (
              <p className="eq-metas-ok">
                ✓ Metas actualizadas ({surveyGoal} salón · {deliveryGoal} delivery ·{" "}
                {qualityGoal}% calidad).
              </p>
            )}

            {targetsOpen && (
              <form
                className="eq-metas-form"
                onSubmit={event => {
                  event.preventDefault();
                  void saveTargets();
                }}
              >
                <label>
                  Encuestas / mesero
                  <input
                    type="number"
                    min="1"
                    value={targetSurveys}
                    onChange={e => {
                      setSaved(false);
                      setTargetSurveys(e.target.value);
                    }}
                  />
                </label>
                <label>
                  Encuestas delivery / web
                  <input
                    type="number"
                    min="1"
                    value={targetDelivery}
                    onChange={e => {
                      setSaved(false);
                      setTargetDelivery(e.target.value);
                    }}
                  />
                </label>
                <label>
                  Calidad mínima (%)
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={targetQuality}
                    onChange={e => {
                      setSaved(false);
                      setTargetQuality(e.target.value);
                    }}
                  />
                </label>
                {saveTargetsMutation.error && (
                  <p className="form-error eq-metas-error">
                    No se pudieron guardar las metas:{" "}
                    {saveTargetsMutation.error.message}
                  </p>
                )}
                <div className="eq-metas-acciones">
                  <span className="eq-metas-pin">
                    Requiere PIN administrador al guardar
                  </span>
                  <button
                    type="submit"
                    className="eq-metas-btn"
                    disabled={saveTargetsMutation.isPending}
                  >
                    {saveTargetsMutation.isPending
                      ? "Guardando…"
                      : "Guardar metas"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>

      <section className="eq-banda">
        <img className="eq-banda-fondo" src="/fotos/hero-equipo.jpg" alt="" />
        <div className="eq-banda-caja">
          <h3>
            Reconoce en público lo que suma y{" "}
            <span className="titular-suave">corrige antes del turno</span>.
          </h3>
          <p>
            Cruza este ranking con los comentarios reales de Voz del cliente
            para dar feedback concreto a cada mesero.
          </p>
          <button
            type="button"
            className="eq-cta-claro"
            onClick={() => onNavigate("voice")}
          >
            Ir a Voz del cliente
          </button>
        </div>
      </section>
    </>
  );
}

function buildTopicPhrases(comments: RecordItem[]): [string, number][] {
  const stop = new Set(
    "todo bien muy para con una este esta como del los las que por pero nada gracias estuvo fue son tener más mucho comida el la de y un una en al se no me mi nos sus hoy cliente clientes favor poco algo".split(
      " "
    )
  );
  const counts: Record<string, number> = {};
  comments.forEach(comment => {
    const tokens = normalizeText(comment.comment)
      .replace(/[^a-z0-9ñ ]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
    const content = tokens.filter(t => t.length > 2 && !stop.has(t));
    for (let i = 0; i < content.length - 1; i += 1) {
      const phrase = `${content[i]} ${content[i + 1]}`;
      counts[phrase] = (counts[phrase] || 0) + 1;
      if (i < content.length - 2) {
        const triple = `${content[i]} ${content[i + 1]} ${content[i + 2]}`;
        counts[triple] = (counts[triple] || 0) + 1;
      }
    }
  });
  return Object.entries(counts)
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12);
}
type SentimentHighlight = {
  word: string;
  count: number;
  comments: RecordItem[];
};
function buildSentimentHighlights(
  comments: RecordItem[],
  words: string[],
  minCount = 2
): SentimentHighlight[] {
  const wanted = new Set(words.map(normalizeText));
  const grouped: Record<string, RecordItem[]> = {};
  comments.forEach(comment => {
    const tokens = new Set(
      normalizeText(comment.comment)
        .replace(/[^a-z0-9ñ ]/g, " ")
        .split(/\s+/)
        .filter(Boolean)
    );
    wanted.forEach(word => {
      if (tokens.has(word)) (grouped[word] ??= []).push(comment);
    });
  });
  return Object.entries(grouped)
    .filter(([, rows]) => rows.length >= minCount)
    .map(([word, rows]) => ({ word, count: rows.length, comments: rows }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);
}
function buildPositiveHighlights(comments: RecordItem[]) {
  return buildSentimentHighlights(
    comments,
    "excelente rico rica delicioso deliciosa buen bueno buena genial amable rapido rápido recomendado recomendable sabroso sabrosa encantado encantada feliz perfecto perfecta agradable".split(
      " "
    )
  );
}
function buildNegativeHighlights(comments: RecordItem[]) {
  return buildSentimentHighlights(
    comments,
    "malo mala mal falta falto faltó demora demora frio fría frio salado salada feo fea lento lenta desagradable problema problemas insuficiente".split(
      " "
    )
  );
}

/* Agrupa comentarios equivalentes (sin mayúsculas/tildes) para mostrar
   los más repetidos. */
function buildRepeatedComments(comments: RecordItem[]) {
  const groups = new Map<string, { text: string; count: number }>();
  comments.forEach(record => {
    const text = String(record.comment || "").trim();
    if (!text || normalizeText(text).includes("error de lectura")) return;
    const key = normalizeText(text)
      .replace(/[^a-z0-9ñ ]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!key) return;
    const current = groups.get(key);
    if (current) current.count += 1;
    else groups.set(key, { text, count: 1 });
  });
  return Array.from(groups.values())
    .filter(item => item.count >= 2)
    .sort((a, b) => b.count - a.count);
}

const REQUEST_PATTERN =
  /(quisiera|quiero|deberian|deberia|falta|faltan|falto|mejorar|mejoren|agregar|incluir|poner|sugiero|sugerencia|recomiendo|recomendaria|seria bueno|estaria bueno|podrian|tener mas|consideracion|papit?as?|mas (sabor|variedad|platos|papas|papitas|ofertas|promociones|bebidas|postres|crocantes|rapidez)|promo|promocion|oferta|descuento|bebida|postre|ventilador|musica|aire|rapidez|tiempo de entrega|demoren|demora|tarda|salsa|huancaina|chimichurri|no tiene (gusto|sabor))/;

function requestTag(comment: string) {
  const text = normalizeText(comment);
  if (/tiempo|demora|demoren|rapidez|puntual|entrega/.test(text)) return "Tiempo";
  if (/papit?as?/.test(text)) return "Papas";
  if (/salsa|huancaina|chimichurri|sabor|no tiene gusto/.test(text)) return "Sabor";
  if (/variacion|platos|chifa|criollos|opciones/.test(text)) return "Variedad";
  if (/promo|promocion|oferta|descuento|bebida|alcohol|degustacion/.test(text)) return "Promos";
  if (/musica|ambiente|ventilador|aire/.test(text)) return "Ambiente";
  if (/sugiero|sugerencia|recomiendo|consideracion/.test(text)) return "Sugerencia";
  if (/atencion|amable/.test(text)) return "Atención";
  return "Sugerencia";
}

function buildRequestComments(comments: RecordItem[]) {
  return comments.filter(record =>
    REQUEST_PATTERN.test(normalizeText(record.comment))
  );
}


let pdfAssetsPromise: Promise<{ logo: string | null; pattern: string | null }> | null = null;
function loadPdfAssets() {
  if (pdfAssetsPromise) return pdfAssetsPromise;
  const toDataUrl = async (src: string) => {
    try {
      const response = await fetch(src);
      if (!response.ok) return null;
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
  pdfAssetsPromise = Promise.all([
    toDataUrl("/manus-storage/logo-coronel.png"),
    toDataUrl("/manus-storage/patron-pdf.png"),
  ]).then(([logo, pattern]) => ({ logo, pattern }));
  return pdfAssetsPromise;
}

type PdfDownloadOptions = {
  pageSize?: "a4" | "letter";
  orientation?: "portrait" | "landscape" | "auto";
  fontSize?: number;
  pattern?: boolean;
  logo?: boolean;
  margin?: number;
  chart?: PdfMonthlyChartData;
};

function downloadTablePdf(
  title: string,
  subtitle: string,
  columns: string[],
  rows: unknown[][],
  filename?: string,
  options: PdfDownloadOptions = {}
) {
  void (async () => {
    const { logo, pattern } = await loadPdfAssets();
    const pageOrientation =
      options.orientation && options.orientation !== "auto"
        ? options.orientation
        : columns.length > 6
          ? "landscape"
          : "portrait";
    const doc = new jsPDF({
      orientation: pageOrientation,
      unit: "pt",
      format: options.pageSize ?? "a4",
    });
    doc.setProperties({
      title,
      subject: subtitle,
      author: "Restaurante Coronel",
      creator: "Coronel Dashboard",
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = options.margin ?? 42;
    const forest = [20, 92, 54] as const;
    const sage = [158, 212, 174] as const;
    const coral = [224, 47, 27] as const;
    const ink = [12, 16, 13] as const;
    const muted = [95, 111, 101] as const;
    const line = [238, 242, 240] as const;
    const soft = [244, 247, 245] as const;

    const daysColumn = columns.findIndex(column => {
      const normalized = normalizeText(column);
      return normalized === "dias" || normalized.startsWith("dias ");
    });

    // Patrón de marca muy sutil, solo en el cuerpo.
    const paintPattern = () => {
      if (!pattern || options.pattern === false) return;
      // El asset patron-pdf.png ya está preatenuado: se incrusta sin GState.
      for (let x = 0; x < pageWidth; x += 250) {
        for (let y = 104; y < pageHeight - 34; y += 250) {
          doc.addImage(pattern, "PNG", x, y, 250, 250, undefined, "FAST");
        }
      }
    };
    paintPattern();

    // Cabecera editorial: blanca, logo verde a la izquierda y título a la derecha.
    if (logo && options.logo !== false) {
      doc.addImage(logo, "PNG", margin, 28, 78, 44, undefined, "FAST");
    }
    doc.setTextColor(...muted);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.text("REPORTE CORONEL", pageWidth - margin, 30, { align: "right" });
    doc.setTextColor(...forest);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    doc.text(title, pageWidth - margin, 52, { align: "right" });
    doc.setTextColor(...muted);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(subtitle, pageWidth - margin, 68, { align: "right" });
    doc.setDrawColor(...line);
    doc.setLineWidth(1);
    doc.line(margin, 88, pageWidth - margin, 88);

    // Tarjetas de resumen independientes.
    const cards = [
      ["REGISTROS", String(rows.length)],
      ["GENERADO", new Date().toLocaleDateString("es-PE")],
      [
        "FORMATO",
        `${(options.pageSize ?? "a4").toUpperCase()} · ${
          pageOrientation === "landscape" ? "HORIZONTAL" : "VERTICAL"
        }`,
      ],
    ] as const;
    const cardGap = 10;
    const contentWidth = pageWidth - margin * 2;
    const cardWidth = (contentWidth - cardGap * 2) / 3;
    cards.forEach(([label, value], index) => {
      const x = margin + index * (cardWidth + cardGap);
      const y = 102;
      doc.setFillColor(...soft);
      doc.setDrawColor(...line);
      doc.setLineWidth(0.7);
      doc.roundedRect(x, y, cardWidth, 48, 12, 12, "FD");
      doc.setTextColor(...muted);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.text(label, x + 13, y + 16);
      doc.setTextColor(...forest);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(index === 2 ? 8 : 14);
      doc.text(value, x + 13, y + 35);
    });

    let tableStartY = 166;
    if (options.chart && options.chart.points.length > 0) {
      const chart = options.chart;
      const chartX = margin;
      const chartY = 164;
      const chartH = 148;
      doc.setFillColor(253, 251, 245);
      doc.setDrawColor(...line);
      doc.setLineWidth(0.8);
      doc.roundedRect(chartX, chartY, contentWidth, chartH, 12, 12, "FD");
      doc.setTextColor(...forest);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.text(chart.title, chartX + 14, chartY + 18);

      const plotX = chartX + 16;
      const plotW = contentWidth - 32;
      const plotTop = chartY + 34;
      const plotH = 74;
      const plotBottom = plotTop + plotH;
      const maxVal =
        chart.unit === "%"
          ? 100
          : Math.max(
              chart.goalValue * 1.25,
              ...chart.points.map(p => p.value ?? 0),
              10
            );
      const goalY =
        plotBottom -
        Math.min(0.95, Math.max(0.05, chart.goalValue / Math.max(maxVal, 1))) *
          plotH;

      // Línea base y línea punteada de meta
      doc.setDrawColor(214, 224, 217);
      doc.setLineWidth(0.8);
      doc.line(plotX, plotBottom, plotX + plotW, plotBottom);

      doc.setDrawColor(217, 138, 28);
      doc.setLineWidth(1);
      for (let dx = plotX; dx < plotX + plotW; dx += 8) {
        doc.line(dx, goalY, Math.min(dx + 4, plotX + plotW), goalY);
      }
      doc.setTextColor(154, 93, 7);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.text(
        `Meta: ${chart.goalValue}${chart.unit}`,
        plotX + plotW,
        goalY - 3,
        { align: "right" }
      );

      const slotW = plotW / chart.points.length;
      const barW = Math.min(44, slotW * 0.56);
      chart.points.forEach((pt, idx) => {
        const cx = plotX + slotW * idx + slotW / 2;
        const barX = cx - barW / 2;
        const hasVal = pt.value !== null;
        const val = hasVal ? (pt.value as number) : 0;
        const ratio = hasVal
          ? Math.max(val / Math.max(maxVal, 1), val > 0 ? 0.1 : 0.04)
          : 0.06;
        const barH = Math.min(plotH, ratio * plotH);
        const barY = plotBottom - barH;
        const barColor: readonly [number, number, number] = !hasVal
          ? [225, 232, 227]
          : pt.meets
            ? forest
            : coral;
        doc.setFillColor(barColor[0], barColor[1], barColor[2]);
        doc.roundedRect(barX, barY, barW, barH, 4, 4, "F");

        const valueColor = hasVal ? barColor : muted;
        doc.setTextColor(valueColor[0], valueColor[1], valueColor[2]);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.text(
          hasVal ? `${val}${chart.unit === "%" ? "%" : ""}` : "—",
          cx,
          barY - 4,
          { align: "center" }
        );

        doc.setTextColor(ink[0], ink[1], ink[2]);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.5);
        doc.text(pt.label, cx, plotBottom + 11, { align: "center" });

        const statusColor = !hasVal ? muted : pt.meets ? forest : coral;
        doc.setTextColor(statusColor[0], statusColor[1], statusColor[2]);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.5);
        doc.text(!hasVal ? "Sin dato" : pt.meets ? "Meta OK" : "Falto", cx, plotBottom + 21, {
          align: "center",
        });
      });

      tableStartY = chartY + chartH + 16;
    }

    autoTable(doc, {
      head: [columns],
      body: rows.map(row =>
        row.map((value, columnIndex) => {
          if (columnIndex !== daysColumn) return String(value ?? "");
          const normalized = normalizeText(String(value ?? ""));
          if (normalized.includes("hoy") || /faltan\s+[1-3]\s+d/.test(normalized)) {
            return {
              content: String(value ?? ""),
              styles: { textColor: [...coral], fontStyle: "bold" as const },
            };
          }
          if (normalized.startsWith("hace")) {
            return { content: String(value ?? ""), styles: { textColor: [...muted] } };
          }
          return String(value ?? "");
        })
      ),
      startY: tableStartY,
      margin: { left: margin, right: margin, bottom: 42 },
      theme: "plain",
      styles: {
        font: "helvetica",
        fontSize: options.fontSize ?? 7.6,
        cellPadding: { top: 8, right: 8, bottom: 8, left: 8 },
        overflow: "linebreak",
        textColor: [...ink],
        fillColor: [255, 255, 255],
        lineWidth: 0,
      },
      headStyles: {
        fillColor: [...sage],
        textColor: [...forest],
        fontStyle: "bold",
        fontSize: 7.2,
        cellPadding: { top: 9, right: 8, bottom: 9, left: 8 },
      },
      alternateRowStyles: { fillColor: [248, 251, 249] },
      columnStyles:
        columns.length > 0
          ? { 0: { textColor: [...forest], fontStyle: "bold" } }
          : {},
      didParseCell: data => {
        const isDaysColumn =
          daysColumn >= 0 && data.column.index === daysColumn;
        if (isDaysColumn && data.section === "body") {
          const value = normalizeText(String(data.cell.raw ?? ""));
          if (value.includes("hoy") || /faltan\s+[1-3]\s+d/.test(value)) {
            data.cell.styles.textColor = [...coral];
            data.cell.styles.fontStyle = "bold";
          } else if (value.startsWith("hace")) {
            data.cell.styles.textColor = [...muted];
          }
        }
        if (data.section === "body" && data.column.index === daysColumn) {
          data.cell.styles.fillColor = [255, 255, 255];
        }
      },
      didDrawCell: data => {
        if (data.section === "body" || data.section === "head") {
          doc.setDrawColor(...line);
          doc.setLineWidth(0.45);
          doc.line(
            data.cell.x,
            data.cell.y + data.cell.height,
            data.cell.x + data.cell.width,
            data.cell.y + data.cell.height
          );
        }
      },
    });

    const pageCount = doc.getNumberOfPages();
    for (let index = 1; index <= pageCount; index += 1) {
      doc.setPage(index);
      if (index > 1) paintPattern();
      doc.setDrawColor(...line);
      doc.setLineWidth(0.7);
      doc.line(margin, pageHeight - 32, pageWidth - margin, pageHeight - 32);
      doc.setFillColor(...forest);
      doc.circle(margin + 3, pageHeight - 20, 2, "F");
      doc.setFontSize(6.8);
      doc.setTextColor(...muted);
      doc.text("CORONEL · POLLOS Y PARRILLAS", margin + 11, pageHeight - 17);
      doc.text(
        `Generado ${new Date().toLocaleString("es-PE")} · Página ${index}/${pageCount}`,
        pageWidth - margin,
        pageHeight - 17,
        { align: "right" }
      );
    }
    doc.save(
      filename ||
        `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`
    );
  })();
}


function downloadGenericCsv(
  filename: string,
  headers: string[],
  rows: unknown[][]
) {
  const csv = [headers, ...rows]
    .map(row =>
      row.map(value => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")
    )
    .join("\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
function downloadCsv(records: RecordItem[]) {
  const headers = [
    "ID",
    "Fecha",
    "Cliente",
    "Teléfono",
    "Cumpleaños",
    "Producto",
    "Comentario",
    "Registrado por",
    "Calidad",
  ];
  const rows = records.map(r => [
    r.id,
    r.timestamp,
    r.clientName,
    r.phone,
    r.birthday,
    r.dish,
    r.comment,
    r.registeredBy,
    r.quality,
  ]);
  const csv = [headers, ...rows]
    .map(row =>
      row.map(value => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")
    )
    .join("\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `reporte-coronel-filtrado-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function AccessAdmin({
  users,
  audit,
}: {
  users: AccessUser[];
  audit: AuditItem[];
}) {
  const utils = trpc.useUtils();
  const askPin = useAdminPin();
  const [editing, setEditing] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<number, AccessUser>>({});
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const normalizeSessionDate = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return "";
    // El input date nativo entrega YYYY-MM-DD. Si llega un formato regional,
    // lo convertimos para no enviar "dd/mm/aaaa" a la API.
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const regional = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (regional) {
      return `${regional[3]}-${regional[2].padStart(2, "0")}-${regional[1].padStart(2, "0")}`;
    }
    return "";
  };
  const [showSessions, setShowSessions] = useState(false);
  const [sessionFrom, setSessionFrom] = useState("");
  const [sessionTo, setSessionTo] = useState("");
  const [sessionUserQuery, setSessionUserQuery] = useState("");
  const [sessionPage, setSessionPage] = useState(1);
  const sessionRangeInvalid = Boolean(
    sessionFrom && sessionTo && sessionFrom > sessionTo
  );
  const pageSize = 20;
  const sessionInput = useMemo(
    () => ({
      from: sessionFrom || undefined,
      to: sessionTo || undefined,
      userQuery: sessionUserQuery || undefined,
      page: sessionPage,
      pageSize,
    }),
    [sessionFrom, sessionTo, sessionUserQuery, sessionPage]
  );
  const sessionsQuery = trpc.auth.adminSessions.useQuery(sessionInput, {
    staleTime: 0,
    refetchOnMount: "always",
  });
  const [search, setSearch] = useState("");
  const [accountFilter, setAccountFilter] = useState<
    "todos" | "activos" | "inactivos" | "admins" | "online"
  >("todos");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const remove = trpc.accessUsers.remove.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.accessUsers.list.invalidate(),
        utils.auth.adminSessions.invalidate(),
        utils.adminAudit.list.invalidate(),
      ]);
      setConfirmDeleteId(null);
      setNotice({ tone: "success", text: "Cuenta eliminada." });
    },
    onError: error =>
      setNotice({ tone: "error", text: error.message || "No se pudo eliminar." }),
  });
  const update = trpc.accessUsers.update.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.accessUsers.list.invalidate(),
        utils.auth.adminSessions.invalidate(),
        utils.adminAudit.list.invalidate(),
      ]);
      setEditing(null);
      setNotice({
        tone: "success",
        text: "Permisos guardados. El cambio quedó registrado.",
      });
    },
    onError: error => setNotice({ tone: "error", text: error.message }),
  });
  const [tempCredential, setTempCredential] = useState<{
    name: string | null;
    email: string | null;
    password: string;
  } | null>(null);
  const requestsQuery = trpc.accessRequests.list.useQuery(undefined, {
    staleTime: 0,
    refetchOnMount: "always",
  });
  type AccessRequestRow = NonNullable<typeof requestsQuery.data>[number];
  const accessRequests = (requestsQuery.data ?? []) as AccessRequestRow[];
  const pendingRequests = accessRequests.filter(
    item => item.status === "pending"
  );
  const approveRequest = trpc.accessRequests.approve.useMutation({
    onSuccess: async data => {
      setTempCredential({
        name: data.name,
        email: data.email,
        password: data.tempPassword,
      });
      setNotice({
        tone: "success",
        text: `Acceso aprobado para ${data.email}. Comparte la clave temporal por un canal privado.`,
      });
      await Promise.all([
        utils.accessRequests.list.invalidate(),
        utils.accessUsers.list.invalidate(),
        utils.adminAudit.list.invalidate(),
      ]);
    },
    onError: error => setNotice({ tone: "error", text: error.message }),
  });
  const rejectRequest = trpc.accessRequests.reject.useMutation({
    onSuccess: async () => {
      setNotice({ tone: "success", text: "Solicitud rechazada." });
      await Promise.all([
        utils.accessRequests.list.invalidate(),
        utils.adminAudit.list.invalidate(),
      ]);
    },
    onError: error => setNotice({ tone: "error", text: error.message }),
  });
  const resetPassword = trpc.adminAuth.resetPassword.useMutation({
    onSuccess: async data => {
      setTempCredential({
        name: data.name,
        email: data.email,
        password: data.tempPassword,
      });
      setNotice({
        tone: "success",
        text: `Contraseña restablecida para ${data.name || data.email || "la cuenta"}.`,
      });
      await utils.adminAudit.list.invalidate();
    },
    onError: error => setNotice({ tone: "error", text: error.message }),
  });
  const approveAccessRequest = async (request: AccessRequestRow) => {
    const pin = await askPin(
      `Aprobar el acceso de ${request.name} (${request.email}) y crear su cuenta.`
    );
    if (!pin) return;
    approveRequest.mutate({ id: request.id, adminPin: pin });
  };
  const rejectAccessRequest = async (request: AccessRequestRow) => {
    const pin = await askPin(
      `Rechazar la solicitud de ${request.name} (${request.email}).`
    );
    if (!pin) return;
    rejectRequest.mutate({ id: request.id, adminPin: pin });
  };
  const resetAccountPassword = async (account: AccessUser) => {
    if (!account.openId) {
      setNotice({
        tone: "error",
        text: "Esta cuenta no está vinculada a Supabase Auth; no se puede restablecer la clave desde aquí.",
      });
      return;
    }
    const pin = await askPin(
      `Crear una clave temporal para ${account.name || account.email || "esta cuenta"}.`
    );
    if (!pin) return;
    resetPassword.mutate({ openId: account.openId, adminPin: pin });
  };
  const copyTempCredential = async () => {
    if (!tempCredential) return;
    const text = [
      "Acceso Coronel Dashboard",
      `Correo: ${tempCredential.email ?? ""}`,
      `Clave temporal: ${tempCredential.password}`,
      `Ingresa en: ${window.location.origin}/login`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setNotice({
        tone: "success",
        text: "Acceso copiado. Compártelo por un canal privado.",
      });
    } catch {
      setNotice({
        tone: "error",
        text: "No se pudo copiar automáticamente. Selecciona la clave y cópiala manualmente.",
      });
    }
  };
  const startEdit = (account: AccessUser) => {
    setNotice(null);
    setEditing(account.id);
    setDrafts(current => ({ ...current, [account.id]: { ...account } }));
  };
  const setPermission = (
    id: number,
    field: keyof Pick<
      AccessUser,
      | "canViewCustomers"
      | "canManageCalls"
      | "canManageTargets"
      | "canManageUsers"
      | "canViewAudit"
    >,
    checked: boolean
  ) =>
    setDrafts(current => ({
      ...current,
      [id]: { ...current[id], [field]: checked ? 1 : 0 },
    }));
  const save = async (account: AccessUser) => {
    const draft = drafts[account.id];
    if (!draft) return;
    const pin = await askPin(
      `Guardar los permisos de ${account.name || account.email || "esta persona"}.`
    );
    if (!pin) return;
    update.mutate({
      id: account.id,
      role: draft.role,
      canViewCustomers: draft.canViewCustomers,
      canManageCalls: draft.canManageCalls,
      canManageTargets: draft.canManageTargets,
      canManageUsers: draft.canManageUsers,
      canViewAudit: draft.canViewAudit,
      active: draft.active,
      adminPin: pin,
    });
  };
  const removeAccount = async (account: AccessUser) => {
    const etiqueta =
      account.name || account.email || account.openId || "esta cuenta";
    const pin = await askPin(`Eliminar permanentemente la cuenta de ${etiqueta}.`);
    if (pin) remove.mutate({ id: account.id, adminPin: pin });
  };
  const toggleAccount = async (account: AccessUser) => {
    const pin = await askPin(
      account.active
        ? `Quitar el acceso de ${account.name || account.email || "esta persona"}. No podrá entrar al sistema.`
        : `Devolver el acceso a ${account.name || account.email || "esta persona"}.`
    );
    if (!pin) return;
    update.mutate({
      id: account.id,
      role: account.role,
      canViewCustomers: account.canViewCustomers,
      canManageCalls: account.canManageCalls,
      canManageTargets: account.canManageTargets,
      canManageUsers: account.canManageUsers,
      canViewAudit: account.canViewAudit,
      active: account.active ? 0 : 1,
      adminPin: pin,
    });
  };
  const permissionFields: [
    keyof Pick<
      AccessUser,
      | "canViewCustomers"
      | "canManageCalls"
      | "canManageTargets"
      | "canManageUsers"
      | "canViewAudit"
    >,
    string,
  ][] = [
    ["canViewCustomers", "Ver clientes"],
    ["canManageCalls", "Llamar y registrar"],
    ["canManageTargets", "Editar metas"],
    ["canManageUsers", "Administrar accesos"],
    ["canViewAudit", "Ver historial de cambios"],
  ];
  const sessionRows = (sessionsQuery.data?.rows ?? []) as AdminSessionEvent[];
  const sessionTotal = sessionsQuery.data?.total ?? 0;
  const sessionPages = Math.max(1, Math.ceil(sessionTotal / pageSize));
  const clearSessionFilters = () => {
    setSessionFrom("");
    setSessionTo("");
    setSessionUserQuery("");
    setSessionPage(1);
    void utils.auth.adminSessions.invalidate();
  };
  const sessionIso = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const applySessionPreset = (
    preset: "today" | "yesterday" | "week" | "month" | "previous" | "all"
  ) => {
    const today = new Date();
    const from = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const to = new Date(from);
    if (preset === "all") {
      clearSessionFilters();
      return;
    }
    if (preset === "yesterday") {
      from.setDate(from.getDate() - 1);
      to.setDate(to.getDate() - 1);
    } else if (preset === "week") {
      from.setDate(from.getDate() - 6);
    } else if (preset === "month") {
      from.setDate(1);
    } else if (preset === "previous") {
      from.setMonth(from.getMonth() - 1, 1);
      to.setDate(0);
    }
    setSessionFrom(sessionIso(from));
    setSessionTo(sessionIso(to));
    setSessionPage(1);
    void utils.auth.adminSessions.invalidate();
  };
  const activeCount = users.filter(item => item.active).length;
  const pausedCount = users.length - activeCount;
  const adminCount = users.filter(item => item.role === "admin").length;
  const onlineUsers = users.filter(account => account.isOnline && account.active);
  const filteredAccounts = [...users]
    .filter(account => {
      if (accountFilter === "activos" && !account.active) return false;
      if (accountFilter === "inactivos" && account.active) return false;
      if (accountFilter === "admins" && account.role !== "admin") return false;
      if (accountFilter === "online" && !(account.isOnline && account.active))
        return false;
      const q = normalizeText(search.trim());
      if (!q) return true;
      return normalizeText(
        `${account.name || ""} ${account.email || ""} ${account.openId || ""}`
      ).includes(q);
    })
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) ||
        (a.name || "").localeCompare(b.name || "")
    );
  return (
    <>
      <section className="eq-hero">
        <img className="eq-hero-fondo" src="/fotos/hero-equipo.jpg" alt="" />
        <div className="eq-hero-caja">
          <h2>
            Quién puede{" "}
            <span className="titular-suave">entrar y operar</span>.
          </h2>
          <p className="eq-hero-sub">
            Aprueba nuevas solicitudes, asigna roles o permisos por pantalla y
            revisa quién está conectado. Al guardar cambios te pediremos tu
            clave de administrador.
          </p>
        </div>
        <aside className="eq-pulso-card" aria-label="Resumen de cuentas">
          <div className="eq-pulso-eyebrow">CUENTAS CON ACCESO</div>
          <div className="eq-pulso-top">
            <div className="eq-pulso-num">
              {activeCount}
              <span
                style={{
                  fontSize: "14px",
                  fontWeight: 600,
                  marginLeft: "8px",
                  color: "rgba(255, 255, 255, 0.78)",
                  letterSpacing: 0,
                }}
              >
                de {users.length} totales
              </span>
            </div>
            <span className="eq-pulso-tag">
              {onlineUsers.length} en línea
            </span>
          </div>
          <p className="eq-pulso-sub">
            {pendingRequests.length > 0
              ? `${plural(pendingRequests.length, "solicitud pendiente", "solicitudes pendientes")} · ${adminCount} admin.`
              : `Sin solicitudes pendientes · ${adminCount} admin.`}
          </p>
          {users.length > 0 && (
            <div className="eq-pulso-barra" aria-hidden="true">
              <i
                className="b"
                style={{
                  width: `${Math.round((activeCount / users.length) * 100)}%`,
                }}
              />
            </div>
          )}
        </aside>
      </section>

      <section className="overview-datos" aria-label="Resumen de accesos">
        <span>
          <b className="num">{activeCount}</b> con acceso
        </span>
        <span>
          <b className="num">{pausedCount}</b> sin acceso
        </span>
        <span>
          <b className="num">{adminCount}</b> administradores
        </span>
        <span>
          <b className={`num ${pendingRequests.length > 0 ? "alerta" : ""}`}>
            {pendingRequests.length}
          </b>{" "}
          solicitudes
        </span>
      </section>

      {notice && (
        <div className={`admin-feedback ${notice.tone}`} role="status">
          <ShieldCheck size={16} />
          <b>{notice.text}</b>
          <button onClick={() => setNotice(null)} aria-label="Cerrar aviso">
            ×
          </button>
        </div>
      )}
      {tempCredential && (
        <div className="temp-credential" role="status">
          <div className="temp-credential-info">
            <b>Clave temporal generada</b>
            <small>
              {tempCredential.name ? `${tempCredential.name} · ` : ""}
              {tempCredential.email}
            </small>
            <code>{tempCredential.password}</code>
            <small className="muted">
              Compártela por un canal privado. El usuario puede cambiarla con
              “¿Olvidaste tu contraseña?”.
            </small>
          </div>
          <div className="temp-credential-actions">
            <button className="secondary-action" onClick={copyTempCredential}>
              Copiar acceso
            </button>
            <button
              className="text-button"
              onClick={() => setTempCredential(null)}
            >
              Ocultar
            </button>
          </div>
        </div>
      )}

      <section className="panel eq-panel-aire online-users-panel">
        <div className="eq-sec-cab" style={{ marginBottom: 12 }}>
          <div>
            <h3>Usuarios en línea</h3>
            <p className="eq-sec-sub">
              Se actualiza automáticamente cada 15 segundos.
            </p>
          </div>
          <Pill tone={onlineUsers.length ? "green" : "neutral"}>
            {onlineUsers.length} en línea
          </Pill>
        </div>
        {onlineUsers.length ? (
          <div className="online-users-list">
            {onlineUsers.map(account => (
              <div className="online-user-card" key={account.id}>
                <span className="online-user-avatar">
                  {avatarSymbol(account.avatarPreset)}
                </span>
                <span>
                  <b>{account.name || account.email || "Usuario"}</b>
                  <small>
                    {account.role === "admin" ? "Administrador" : "Equipo"}
                  </small>
                </span>
                <span className="online-dot" aria-label="En línea" />
              </div>
            ))}
          </div>
        ) : (
          <Empty text="Nadie tiene una sesión activa en este momento." />
        )}
      </section>

      <section className="panel eq-panel-aire access-requests-panel">
        <div className="eq-sec-cab" style={{ marginBottom: 12 }}>
          <div>
            <h3>Personas que piden entrar</h3>
            <p className="eq-sec-sub">
              Si apruebas una solicitud, se crea su cuenta y se genera una clave
              temporal para compartirle.
            </p>
          </div>
          <Pill tone={pendingRequests.length ? "orange" : "green"}>
            {plural(pendingRequests.length, "pendiente", "pendientes")}
          </Pill>
        </div>
        {pendingRequests.length ? (
          <div className="access-request-list">
            {pendingRequests.map(request => (
              <div className="access-request-row" key={request.id}>
                <div className="access-request-info">
                  <b>{request.name}</b>
                  <small>
                    {request.email} · {formatDateTime(request.requestedAt)}
                  </small>
                  {request.message && (
                    <em className="access-request-message">
                      {request.message}
                    </em>
                  )}
                </div>
                <div className="access-request-actions">
                  <button
                    className="promo-btn-save"
                    disabled={approveRequest.isPending}
                    onClick={() => approveAccessRequest(request)}
                  >
                    {approveRequest.isPending ? "Aprobando…" : "Aprobar y crear cuenta"}
                  </button>
                  <button
                    className="promo-btn-danger"
                    disabled={rejectRequest.isPending}
                    onClick={() => rejectAccessRequest(request)}
                  >
                    Rechazar
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty text="No hay solicitudes pendientes de aprobación." />
        )}
      </section>

      <section className="panel eq-panel-aire access-users-panel">
        <div className="eq-sec-cab" style={{ marginBottom: 12 }}>
          <div>
            <h3>Qué puede hacer cada persona</h3>
            <p className="eq-sec-sub">
              Quitar acceso bloquea la entrada y se puede devolver. Eliminar
              borra la cuenta definitivamente.
            </p>
          </div>
          <Pill tone="purple">Clave al guardar</Pill>
        </div>
        <div className="promo-toolbar">
          <div className="eq-periodo-btns" role="group" aria-label="Filtrar cuentas">
            {(
              [
                ["todos", `Todas (${users.length})`],
                ["activos", `Con acceso (${activeCount})`],
                ["inactivos", `Sin acceso (${pausedCount})`],
                ["admins", `Admins (${adminCount})`],
                ["online", `En línea (${onlineUsers.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={accountFilter === key ? "activo" : ""}
                onClick={() => setAccountFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="prio-cola-buscar">
            <Search size={14} />
            <input
              type="search"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Buscar persona o correo…"
              aria-label="Buscar persona o correo"
            />
          </label>
        </div>
        {filteredAccounts.length ? (
          <div className="access-user-list">
            {filteredAccounts.map(account => {
              const draft = drafts[account.id] ?? account;
              const isEditing = editing === account.id;
              const isConfirmingDelete = confirmDeleteId === account.id;
              return (
                <div
                  className={`access-user-card ${isEditing ? "editing" : ""} ${!account.active ? "account-disabled" : ""}`}
                  key={account.id}
                >
                  <div className="access-user-heading">
                    <div className="profile-avatar small-avatar profile-avatar-symbol">
                      {avatarSymbol(account.avatarPreset)}
                    </div>
                    <div>
                      <b>{account.name || "Usuario sin nombre"}</b>
                      <small>
                        {account.email ||
                          account.openId ||
                          "Sin correo visible"}
                      </small>
                      <small>
                        Último acceso:{" "}
                        {account.lastSignedIn
                          ? formatDateTime(account.lastSignedIn)
                          : "Sin registro"}
                      </small>
                    </div>
                    {isEditing ? (
                      <select
                        className="access-v1-role-select"
                        value={draft.role}
                        onChange={event =>
                          setDrafts(current => ({
                            ...current,
                            [account.id]: {
                              ...draft,
                              role: event.target.value as "user" | "admin",
                            },
                          }))
                        }
                      >
                        <option value="user">Rol: Equipo</option>
                        <option value="admin">Rol: Administrador</option>
                      </select>
                    ) : (
                      <div className="account-status-tags">
                        <Pill
                          tone={account.role === "admin" ? "green" : "blue"}
                        >
                          {account.role === "admin"
                            ? "Administrador"
                            : "Equipo"}
                        </Pill>
                        <Pill tone={account.isOnline ? "green" : "neutral"}>
                          {account.isOnline ? "En línea" : "Desconectado"}
                        </Pill>
                        <Pill tone={account.active ? "green" : "red"}>
                          {account.active ? "Con acceso" : "Sin acceso"}
                        </Pill>
                      </div>
                    )}
                  </div>
                  {isEditing ? (
                    <>
                      {draft.role === "admin" && (
                        <p className="access-v1-admin-note">
                          Los administradores tienen acceso completo a todo el
                          sistema, sin importar las casillas individuales.
                        </p>
                      )}
                      <div className="permission-grid">
                        {permissionFields.map(([field, label]) => (
                          <label className="permission-toggle" key={field}>
                            <input
                              type="checkbox"
                              checked={Boolean(draft[field])}
                              onChange={event =>
                                setPermission(
                                  account.id,
                                  field,
                                  event.target.checked
                                )
                              }
                            />
                            <span>
                              <b>{label}</b>
                              <small>
                                {field === "canViewCustomers"
                                  ? "Nombres, teléfonos y cumpleaños"
                                  : field === "canManageCalls"
                                    ? "Registrar llamadas y seguimientos"
                                    : field === "canManageTargets"
                                      ? "Cambiar las metas del equipo"
                                      : field === "canManageUsers"
                                        ? "Crear y quitar accesos"
                                        : "Ver quién cambió qué"}
                              </small>
                            </span>
                          </label>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="permission-chips">
                      {permissionFields.map(([field, label]) => (
                        <span
                          className={account[field] ? "enabled" : "disabled"}
                          key={field}
                        >
                          {account[field] ? "✓" : "—"} {label}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="access-user-actions">
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          className="promo-btn-save"
                          disabled={update.isPending}
                          onClick={() => save(account)}
                        >
                          {update.isPending ? "Guardando…" : "Guardar cambios"}
                        </button>
                        <button
                          type="button"
                          className="promo-btn-sec"
                          onClick={() => setEditing(null)}
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="promo-btn-sec"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            startEdit(account);
                          }}
                        >
                          <Settings2 size={14} /> Cambiar permisos
                        </button>
                        <button
                          type="button"
                          className="promo-btn-sec"
                          onClick={() => toggleAccount(account)}
                        >
                          {account.active
                            ? "Quitar acceso"
                            : "Devolver acceso"}
                        </button>
                        <button
                          type="button"
                          className="promo-btn-sec"
                          onClick={() => resetAccountPassword(account)}
                        >
                          Nueva clave temporal
                        </button>
                        <button
                          type="button"
                          className="promo-btn-danger"
                          onClick={() => setConfirmDeleteId(account.id)}
                          disabled={remove.isPending}
                          title="Elimina la cuenta de forma permanente"
                        >
                          <Trash2 size={13} /> Eliminar
                        </button>
                      </>
                    )}
                  </div>
                  {isConfirmingDelete && (
                    <div className="promo-delete-confirm">
                      <span>
                        ¿Eliminar la cuenta de{" "}
                        <b>
                          “{account.name || account.email || "esta persona"}”
                        </b>{" "}
                        definitivamente? Sus accesos anteriores quedarán en el
                        historial.
                      </span>
                      <div>
                        <button
                          type="button"
                          className="promo-btn-danger-solid"
                          disabled={remove.isPending}
                          onClick={() => removeAccount(account)}
                        >
                          {remove.isPending ? "Eliminando…" : "Sí, eliminar"}
                        </button>
                        <button
                          type="button"
                          className="promo-btn-sec"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <Empty
            text={
              users.length
                ? "No hay cuentas que coincidan con este filtro."
                : "Todavía no hay personas con cuenta."
            }
          />
        )}
      </section>

      <section className="panel eq-panel-aire admin-session-panel">
        <div className="eq-sec-cab" style={{ marginBottom: 12 }}>
          <div>
            <h3>Últimos inicios y cierres de sesión</h3>
            <p className="eq-sec-sub">
              {sessionTotal} evento(s) encontrados. Filtra por fecha o usuario
              para revisar una jornada específica.
            </p>
          </div>
          <div className="promotion-head-actions">
            <button
              type="button"
              className="promo-btn-sec"
              onClick={() => setShowSessions(value => !value)}
              aria-expanded={showSessions}
            >
              {showSessions ? "Cerrar" : `Ver ${sessionTotal} eventos`}
            </button>
            {showSessions && (
              <Pill tone="blue">
                Página {sessionPage} de {sessionPages}
              </Pill>
            )}
          </div>
        </div>
        {showSessions && (
        <>
        <div className="session-admin-filters">
          <label>
            Usuario
            <input
              value={sessionUserQuery}
              onChange={event => {
                setSessionUserQuery(event.target.value);
                setSessionPage(1);
              }}
              placeholder="Nombre o correo…"
            />
          </label>
          <label className="session-date-field">
            Desde
            <DatePickerField
              value={sessionFrom}
              onChange={value => {
                setSessionFrom(normalizeSessionDate(value));
                setSessionPage(1);
              }}
              ariaLabel="Fecha desde"
            />
          </label>
          <label className="session-date-field">
            Hasta
            <DatePickerField
              value={sessionTo}
              onChange={value => {
                setSessionTo(normalizeSessionDate(value));
                setSessionPage(1);
              }}
              ariaLabel="Fecha hasta"
            />
          </label>
          <button className="secondary-action" onClick={clearSessionFilters}>
            Limpiar fechas
          </button>
        </div>
        <div className="session-quick-ranges" aria-label="Rangos rápidos">
          <span>Rango rápido:</span>
          <button type="button" onClick={() => applySessionPreset("today")}>Hoy</button>
          <button type="button" onClick={() => applySessionPreset("yesterday")}>Ayer</button>
          <button type="button" onClick={() => applySessionPreset("week")}>Últimos 7 días</button>
          <button type="button" onClick={() => applySessionPreset("month")}>Este mes</button>
          <button type="button" onClick={() => applySessionPreset("previous")}>Mes anterior</button>
          <button type="button" onClick={() => applySessionPreset("all")}>Todo</button>
        </div>
        {sessionRangeInvalid && (
          <div className="admin-feedback error" role="alert">
            La fecha <b>Desde</b> no puede ser mayor que <b>Hasta</b>.
          </div>
        )}
        {sessionsQuery.error && (
          <div className="admin-feedback error" role="alert">
            No se pudo cargar el historial: {sessionsQuery.error.message}
            <button
              className="text-button"
              onClick={() => void sessionsQuery.refetch()}
            >
              Reintentar
            </button>
          </div>
        )}
        {sessionRows.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Usuario</th>
                  <th>Acción</th>
                  <th>Dirección</th>
                  <th>Navegador</th>
                </tr>
              </thead>
              <tbody>
                {sessionRows.map(event => (
                  <tr key={event.id}>
                    <td>{formatDateTime(event.createdAt)}</td>
                    <td>
                      <b>{event.userName || "Usuario no identificado"}</b>
                      <small className="table-sub">
                        {event.userEmail || event.openId}
                      </small>
                    </td>
                    <td>
                      <Pill
                        tone={event.action === "login" ? "green" : "neutral"}
                      >
                        {event.action === "login" ? "Inicio" : "Cierre"}
                      </Pill>
                    </td>
                    <td>{event.ipAddress || "No disponible"}</td>
                    <td title={event.userAgent || ""}>
                      {formatFriendlyDevice(event.userAgent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty text="No hay sesiones en el rango seleccionado." />
        )}
        <div className="priority-pagination">
          <button
            disabled={sessionPage <= 1}
            onClick={() => setSessionPage(page => Math.max(1, page - 1))}
          >
            Anterior
          </button>
          <span>
            Página {sessionPage} de {sessionPages}
          </span>
          <button
            disabled={sessionPage >= sessionPages}
            onClick={() =>
              setSessionPage(page => Math.min(sessionPages, page + 1))
            }
          >
            Siguiente
          </button>
        </div>
        </>
        )}
      </section>
      {audit.filter(item => item.entity === "acceso").length > 0 && (
        <AuditPanel
          audit={audit.filter(item => item.entity === "acceso").slice(0, 4)}
        />
      )}
    </>
  );
}
