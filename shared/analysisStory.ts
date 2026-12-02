/**
 * Lógica de la narrativa del Inicio: convierte los datos de la encuesta en
 * frases y agrupaciones listas para mostrar. Se mantiene puro (sin React) para
 * poder probarlo de forma aislada.
 */

export type StoryRecord = { comment: string; quality: string };

export type CommentThemeKind = "praise" | "complain" | "ask";

export type CommentTheme = {
  label: string;
  count: number;
  kind: CommentThemeKind;
};

type Rule = {
  label: string;
  pattern: RegExp;
  kind: CommentThemeKind;
};

const RULES: Rule[] = [
  {
    label: "Atención",
    pattern: /atenci|amabl|atent|servicio|repartidor|trato|calide/i,
    kind: "praise",
  },
  {
    label: "Sabor y sazón",
    pattern: /muy rico|todo rico|exquisit|saz[oó]n|comida de primera|10 de 10|todo a1/i,
    kind: "praise",
  },
  { label: "Rapidez", pattern: /r[aá]pid|puntual|agiliz/i, kind: "praise" },
  { label: "Higiene", pattern: /higiene|limpio|limpieza/i, kind: "praise" },
  {
    label: "Sabor y cocción",
    pattern:
      /crudo|salad|sin sabor|falta sabor|sin gusto|no tiene gusto|mas sabor|no est[aá]n tan ricos/i,
    kind: "complain",
  },
  {
    label: "Demoras",
    pattern: /demor|tarden|traer todos los platos|espera/i,
    kind: "complain",
  },
  { label: "Papas y guarnición", pattern: /papa/i, kind: "complain" },
  {
    label: "Promociones y ofertas",
    pattern: /promo|oferta|descuento|gratis|trago/i,
    kind: "ask",
  },
  { label: "Música y ambiente", pattern: /m[uú]sica|ambiente/i, kind: "ask" },
  {
    label: "Variedad de platos",
    pattern: /variaci|variedad|m[aá]s platos|agregar|chifa|teque/i,
    kind: "ask",
  },
  { label: "Papas crocantes", pattern: /crocante/i, kind: "ask" },
];

const ORDER: Record<CommentThemeKind, number> = {
  praise: 0,
  complain: 1,
  ask: 2,
};

function isUnreadable(comment: string) {
  return /error de lectura/i.test(comment);
}

/**
 * Agrupa los comentarios en tres bloques: elogios, quejas y pedidos.
 * Cada comentario puede sumar a más de un motivo.
 */
export function classifyCommentThemes(records: StoryRecord[]): CommentTheme[] {
  const themes: CommentTheme[] = [];

  for (const rule of RULES) {
    let hits = records.filter(
      record =>
        record.comment &&
        rule.pattern.test(record.comment) &&
        !isUnreadable(record.comment)
    );
    // "Papas crocantes" es un pedido; no debe contarse también como queja.
    if (rule.label === "Papas y guarnición") {
      hits = hits.filter(record => !/crocante/i.test(record.comment));
    }
    if (hits.length) {
      themes.push({ label: rule.label, count: hits.length, kind: rule.kind });
    }
  }

  return themes.sort(
    (a, b) => ORDER[a.kind] - ORDER[b.kind] || b.count - a.count
  );
}

/** Etiqueta técnica -> cómo lo diría el dueño en una frase. */
const SUBJECTS: Record<string, string> = {
  "Sabor y cocción": "la cocina",
  Demoras: "la espera",
  "Papas y guarnición": "la guarnición",
  Atención: "la atención",
  "Variedad de platos": "la variedad del menú",
  "Promociones y ofertas": "las promociones",
  "Música y ambiente": "el ambiente",
};

export function subjectForTheme(label: string): string {
  return SUBJECTS[label] ?? label.toLowerCase();
}

export type HeadlineInput = {
  total: number;
  good: number;
  scored: number;
  positivePct: number;
  topComplaint?: string | null;
};

export type HeadlineResult = {
  headline: string;
  support: string;
  /**
   * Fragmento exacto del titular que señala el problema a corregir.
   * La interfaz lo subraya para que se vea de un vistazo.
   */
  problem?: string;
};

/**
 * Titular del Inicio: se elige por reglas según la calidad positiva real, para
 * que la frase siempre describa los datos y no quede fija.
 */
export function buildStoryHeadline(input: HeadlineInput): HeadlineResult {
  const { good, scored, positivePct } = input;
  const complaint = input.topComplaint
    ? subjectForTheme(input.topComplaint)
    : null;
  const complaintTitle = complaint
    ? complaint.charAt(0).toUpperCase() + complaint.slice(1)
    : null;

  if (!scored) {
    return {
      headline: "Todavía no hay respuestas calificadas",
      support:
        "Cuando tus clientes respondan verás aquí la historia del negocio.",
    };
  }

  if (positivePct >= 90) {
    if (complaint && complaintTitle) {
      return {
        headline: `Tus clientes salen felices. ${complaintTitle} es lo único que te resta.`,
        support: `${good} de ${scored} calificaciones son buenas. La queja dominante se concentra en ${complaint}.`,
        problem: complaintTitle,
      };
    }
    return {
      headline: `Tus clientes salen felices: ${positivePct}% de calidad positiva.`,
      support: `${good} de ${scored} calificaciones son buenas y no hay una queja dominante.`,
    };
  }

  if (positivePct >= 75) {
    const subject = complaint ?? "algunos detalles";
    return {
      headline: `Vas bien, pero ${subject} ya te está costando clientes.`,
      support: `${positivePct}% de calidad positiva. Hay margen claro de mejora.`,
      problem: complaint ?? undefined,
    };
  }

  if (positivePct >= 60) {
    const subject = complaint ?? "varios motivos";
    return {
      headline: `La experiencia se está resintiendo: ${subject} aparece en las quejas.`,
      support: `Solo ${positivePct}% de las calificaciones son buenas.`,
      problem: complaint ?? undefined,
    };
  }

  return {
    headline: `Hay un problema serio: solo ${positivePct}% califica bien.`,
    support: `${
      complaintTitle ?? "Varios motivos"
    } explica la mayor parte de las quejas.`,
  };
}

export type ClientMixInput = { segment: string };

export type ClientMix = {
  unique: number;
  fresh: number;
  repeat: number;
  freshPct: number;
  repeatPct: number;
};

/**
 * Clientes nuevos vs. los que vuelven, a partir del segmento del perfil.
 * "Fiel" y "Recurrente" cuentan como clientes que repiten.
 */
export function buildClientMix(profiles: ClientMixInput[]): ClientMix {
  const unique = profiles.length;
  if (!unique) {
    return { unique: 0, fresh: 0, repeat: 0, freshPct: 0, repeatPct: 0 };
  }
  const repeat = profiles.filter(
    profile => profile.segment === "Recurrente" || profile.segment === "Fiel"
  ).length;
  const fresh = unique - repeat;
  const freshPct = Math.round((fresh / unique) * 100);
  return {
    unique,
    fresh,
    repeat,
    freshPct,
    repeatPct: 100 - freshPct,
  };
}

export type PlanInput = {
  topComplaint?: string | null;
  birthdaysToday: number;
  birthdaysWeek: number;
  atRisk: number;
};

export type PlanAction = {
  priority: 1 | 2 | 3;
  tag: string;
  title: string;
  body: string;
  when: string;
};

const COMPLAINT_HINTS: Record<string, { title: string; body: string }> = {
  "Sabor y cocción": {
    title: "Controlar sal y cocción",
    body: "Las quejas de sabor se concentran en pollo y criollos. Una prueba de sabor por turno evita la mitad de los comentarios negativos.",
  },
  Demoras: {
    title: "Reducir la espera",
    body: "Varios clientes piden que no demoren y que los platos salgan juntos. Ajustar el orden de salida en cocina mejora la percepción sin costo.",
  },
  "Papas y guarnición": {
    title: "Revisar la guarnición",
    body: "Las papas aparecen en varias quejas. Un control de fritura y punto de sal resuelve el detalle más repetido.",
  },
};

/** Tres acciones ordenadas por impacto sobre la calificación. */
export function buildActionPlan(input: PlanInput): PlanAction[] {
  const hint =
    (input.topComplaint && COMPLAINT_HINTS[input.topComplaint]) || {
      title: "Revisar los motivos de queja",
      body: "Identifica qué se repite en los comentarios y atácalo primero: es lo que más mueve la calificación.",
    };

  return [
    {
      priority: 1,
      tag: "Prioridad 1",
      title: hint.title,
      body: hint.body,
      when: "Empezar hoy",
    },
    {
      priority: 2,
      tag: "Prioridad 2",
      title: `Saludar a ${input.birthdaysWeek} cumpleaños`,
      body: `${input.birthdaysToday} cumple hoy y ${input.birthdaysWeek} en los próximos 7 días. Un mensaje con su promoción trae la visita sin gastar en publicidad.`,
      when: "Esta semana",
    },
    {
      priority: 3,
      tag: "Prioridad 3",
      title: `Llamar a los ${input.atRisk} insatisfechos`,
      body: "Tienen teléfono y comentario registrado. Una disculpa con invitación a volver convierte una reseña mala en una segunda visita.",
      when: "Antes del viernes",
    },
  ];
}

const PARTICLES = new Set([
  "de", "del", "la", "las", "los", "y", "e", "da", "das", "do", "dos",
  "van", "von", "di", "du", "le", "les", "des",
]);

/** "marcela chuquihuara" -> "Marcela Chuquihuara". */
export function titleCaseName(value: string): string {
  const words = String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .split(" ");
  if (!words[0]) return "";
  return words
    .map((word, index) => {
      if (index > 0 && PARTICLES.has(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

/** Agrupa las encuestas por mes (clave `YYYY-MM`). */
export function countByMonth(
  records: { timestamp: string }[]
): { key: string; count: number }[] {
  const map = new Map<string, number>();
  for (const record of records) {
    const match = String(record.timestamp || "").match(
      /(\d{1,2})\/(\d{1,2})\/(\d{4})/
    );
    if (!match) continue;
    const key = `${match[3]}-${match[2].padStart(2, "0")}`;
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => a.key.localeCompare(b.key));
}
