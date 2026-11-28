/**
 * Questionnaire en cours d'édition, sous forme de graphe : des cartes (questions, fins) reliées par des flèches.
 * - Une flèche part d'une option (« si ce choix ») ou du bas d'une question (« quelle que soit la réponse »).
 * - Une option sans flèche suit la flèche « quelle que soit la réponse » de sa question.
 * - Carte « orientation pharmacien » : le parcours s'arrête avec un message, sans analyse IA.
 * - Question sans flèche en bas : fin du parcours (récap puis analyse IA) pour les réponses qui n'ont pas leur propre flèche.
 * Diagnoskin enregistre les questions en liste : à l'enregistrement, un tri du graphe donne leur position,
 * de sorte que chaque flèche vise une question placée après.
 */
import type { AnswerFormat, LayoutPoint, QuestionnaireDetail, QuestionnaireInput, QuestionnaireLayout, QuestionnaireSection } from '@/api/diagnoskin';
import type { QuestionnaireSpec } from '@/core';

export type OptionAction = 'continue' | 'jump' | 'end';

export interface DraftOption {
  key: string;
  label: string;
  tagLabel: string;
  tagIcon: string;
  action: OptionAction;
  /** Question visée quand `action` vaut « jump ». */
  jumpTo: string | null;
  /** Carte « orientation pharmacien » visée quand `action` vaut « end ». */
  endKey: string | null;
}

/** Suite d'une question quelle que soit la réponse : une question, la fin du parcours (récap + IA), ou rien encore. */
export type QuestionNext = { kind: 'question'; key: string } | { kind: 'complete' } | null;

export interface DraftQuestion {
  key: string;
  title: string;
  format: AnswerFormat;
  options: DraftOption[];
  next: QuestionNext;
  /**
   * Conditions d'affichage, par groupe : dans un groupe, l'une des options suffit (« OU ») ;
   * tous les groupes doivent être remplis (« ET »). Options de questions posées avant. Vide = toujours posée.
   */
  conditions: string[][];
}

/** Carte « orientation pharmacien » : message affiché au patient, parcours arrêté sans analyse IA. */
export interface DraftEnd {
  key: string;
  message: string;
  icon: string;
}

export interface Draft {
  name: string;
  description: string;
  section: QuestionnaireSection;
  tags: string[];
  isActive: boolean;
  /** Première question posée. */
  first: string | null;
  questions: DraftQuestion[];
  ends: DraftEnd[];
  /** Positions des cartes (clé de question ou de fin, `start`, `complete`) ; absentes = disposition automatique. */
  positions: Record<string, LayoutPoint>;
}

export const START_ID = 'start';
export const COMPLETE_ID = 'complete';

export const formatLabel: Record<AnswerFormat, { label: string; description: string }> = {
  SINGLE: { label: 'Choix unique', description: 'Une seule réponse' },
  MULTIPLE: { label: 'Choix multiple', description: 'Plusieurs réponses possibles' },
  SCALE: { label: 'Échelle 1 à 5', description: 'Niveau d’intensité' },
};

export const DEFAULT_END_MESSAGE = 'Cette question relève d’un avis pharmaceutique personnalisé. Rapprochez-vous de votre pharmacien.';
export const DEFAULT_END_ICON = 'local_pharmacy';

let seq = 0;
export const newKey = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export const emptyOption = (): DraftOption => ({ key: newKey('o'), label: '', tagLabel: '', tagIcon: '', action: 'continue', jumpTo: null, endKey: null });

export const emptyQuestion = (next: QuestionNext = null): DraftQuestion => ({
  key: newKey('q'),
  title: '',
  format: 'SINGLE',
  options: [emptyOption(), emptyOption()],
  next,
  conditions: [],
});

export const emptyEnd = (): DraftEnd => ({ key: newKey('e'), message: DEFAULT_END_MESSAGE, icon: DEFAULT_END_ICON });

export const emptyDraft = (): Draft => {
  const q = emptyQuestion();
  return { name: '', description: '', section: 'ESSENTIELS', tags: [], isActive: true, first: q.key, questions: [q], ends: [], positions: {} };
};

export const questionName = (q: DraftQuestion) => q.title.trim() || 'Question sans intitulé';

/* ------------------------------------------------------------------------------------------------------------ */
/* Conversion depuis Diagnoskin                                                                                  */
/* ------------------------------------------------------------------------------------------------------------ */

const endSignature = (message: string, icon: string) => `${message}\u0000${icon}`;

/**
 * Les ids de l'API servent de clés. Un questionnaire enregistré avant l'éditeur en graphe n'a pas de suite
 * explicite : la borne passe alors à la question suivante dans la liste, ce que reproduit la flèche par défaut.
 * Les options de fin qui partagent message et icône sont regroupées sur une même carte.
 */
export const fromDetail = (d: QuestionnaireDetail): Draft => {
  const sorted = [...d.questions].sort((a, b) => a.position - b.position);
  const layout = d.layout ?? null;
  const ends: DraftEnd[] = [];
  const endBySignature = new Map<string, DraftEnd>();
  const positions: Record<string, LayoutPoint> = {};

  const endFor = (message: string, icon: string) => {
    const sig = endSignature(message, icon);
    let end = endBySignature.get(sig);
    if (!end) {
      end = { key: newKey('e'), message, icon };
      endBySignature.set(sig, end);
      ends.push(end);
      const saved = layout?.ends.find((e) => endSignature(e.message, e.icon) === sig);
      if (saved) positions[end.key] = { x: saved.x, y: saved.y };
    }
    return end.key;
  };

  const questions: DraftQuestion[] = sorted.map((q, i) => {
    const following = sorted[i + 1];
    const next: QuestionNext = q.nextQuestionId
      ? { kind: 'question', key: q.nextQuestionId }
      : q.endsAfter || !following
        ? null
        : { kind: 'question', key: following.id };
    const saved = layout?.questions[i];
    if (saved) positions[q.id] = { x: saved.x, y: saved.y };
    return {
      key: q.id,
      title: q.title,
      format: q.format,
      next,
      // Avant les groupes, l'API ne renvoyait que la liste à plat : un seul groupe en « OU ».
      conditions: (q.requiredOptionGroups ?? (q.requiredOptionIds.length ? [q.requiredOptionIds] : [])).filter((g) => g.length),
      options: [...q.options]
        .sort((a, b) => a.position - b.position)
        .map((o) => ({
          key: o.id,
          label: o.label,
          tagLabel: o.tagLabel ?? '',
          tagIcon: o.tagIcon ?? '',
          action: o.endsQuestionnaire ? 'end' : o.jumpToQuestionId ? 'jump' : 'continue',
          jumpTo: o.jumpToQuestionId,
          endKey: o.endsQuestionnaire ? endFor(o.endsQuestionnaireMessage ?? DEFAULT_END_MESSAGE, o.endsQuestionnaireIcon ?? DEFAULT_END_ICON) : null,
        })),
    };
  });

  if (layout?.start) positions[START_ID] = layout.start;
  if (layout?.complete) positions[COMPLETE_ID] = layout.complete;

  return {
    name: d.name,
    description: d.description ?? '',
    section: d.section,
    tags: d.tags,
    isActive: d.isActive,
    first: questions[0]?.key ?? null,
    questions,
    ends,
    positions,
  };
};

/** Proposition de l'agent (discussion) → brouillon ; même règle de suite par défaut que les anciens questionnaires. */
export const fromSpec = (spec: QuestionnaireSpec): Draft => {
  const ends: DraftEnd[] = [];
  const endFor = (message: string) => {
    let end = ends.find((e) => e.message === message);
    if (!end) ends.push((end = { key: newKey('e'), message, icon: DEFAULT_END_ICON }));
    return end.key;
  };
  const questions: DraftQuestion[] = spec.questions.map((q, i) => ({
    key: q.id,
    title: q.title,
    format: q.format,
    next: spec.questions[i + 1] ? { kind: 'question', key: spec.questions[i + 1].id } : null,
    conditions: (q.showIf ?? []).filter((g) => g.length),
    options: q.options.map((o) => ({
      ...emptyOption(),
      key: o.id,
      label: o.label,
      tagLabel: o.tag ?? '',
      action: o.end ? 'end' : o.goto ? 'jump' : 'continue',
      jumpTo: o.goto ?? null,
      endKey: o.end ? endFor(o.end) : null,
    })),
  }));
  return {
    name: spec.name,
    description: spec.description ?? '',
    section: spec.section,
    tags: spec.tags,
    isActive: false,
    first: questions[0]?.key ?? null,
    questions,
    ends,
    positions: {},
  };
};

/* ------------------------------------------------------------------------------------------------------------ */
/* Lecture du graphe                                                                                             */
/* ------------------------------------------------------------------------------------------------------------ */

/**
 * Reste-t-il des réponses sans flèche propre ? Sinon, la suite « autres réponses » (flèche et + du bas de la carte)
 * n'a pas lieu d'être : chaque réponse mène déjà quelque part.
 */
export const hasOtherAnswers = (q: DraftQuestion) => q.options.length === 0 || q.options.some((o) => o.action === 'continue');

/** Questions directement atteignables depuis une question (flèches des options et flèche par défaut). */
export const successors = (q: DraftQuestion): string[] => {
  const out = new Set<string>();
  for (const o of q.options) if (o.action === 'jump' && o.jumpTo) out.add(o.jumpTo);
  if (q.next?.kind === 'question' && hasOtherAnswers(q)) out.add(q.next.key);
  return [...out];
};

/** Questions qui peuvent avoir été posées avant `key` sur au moins un parcours (ses ancêtres dans le graphe). */
export const ancestorsOf = (d: Draft, key: string): Set<string> => {
  const parents = new Map<string, string[]>();
  for (const q of d.questions) for (const s of successors(q)) parents.set(s, [...(parents.get(s) ?? []), q.key]);
  const seen = new Set<string>();
  const stack = [...(parents.get(key) ?? [])];
  while (stack.length) {
    const k = stack.pop()!;
    if (seen.has(k) || k === key) continue;
    seen.add(k);
    stack.push(...(parents.get(k) ?? []));
  }
  return seen;
};

/** Questions accessibles depuis la première question. */
const reachable = (d: Draft): Set<string> => {
  const byKey = new Map(d.questions.map((q) => [q.key, q]));
  const seen = new Set<string>();
  const stack = d.first ? [d.first] : [];
  while (stack.length) {
    const k = stack.pop()!;
    if (seen.has(k) || !byKey.has(k)) continue;
    seen.add(k);
    stack.push(...successors(byKey.get(k)!));
  }
  return seen;
};

/** Une boucle (une question qui mène à elle-même) : le patient tournerait en rond. Renvoie une question de la boucle. */
const findCycle = (d: Draft): string | null => {
  const byKey = new Map(d.questions.map((q) => [q.key, q]));
  const state = new Map<string, 1 | 2>();
  const visit = (k: string): string | null => {
    if (state.get(k) === 1) return k;
    if (state.get(k) === 2 || !byKey.has(k)) return null;
    state.set(k, 1);
    for (const s of successors(byKey.get(k)!)) {
      const found = visit(s);
      if (found) return found;
    }
    state.set(k, 2);
    return null;
  };
  for (const q of d.questions) {
    const found = visit(q.key);
    if (found) return found;
  }
  return null;
};

/**
 * Ordre d'enregistrement : la première question, puis un tri topologique (chaque flèche vise une question placée
 * après), en suivant la disposition de haut en bas pour départager. Suppose un graphe sans boucle.
 */
export const orderedQuestions = (d: Draft): DraftQuestion[] => {
  const indegree = new Map(d.questions.map((q) => [q.key, 0]));
  for (const q of d.questions) for (const s of successors(q)) if (indegree.has(s)) indegree.set(s, indegree.get(s)! + 1);
  const rank = (q: DraftQuestion) => (q.key === d.first ? -Infinity : (d.positions[q.key]?.y ?? 0) * 10000 + (d.positions[q.key]?.x ?? 0));
  const byKey = new Map(d.questions.map((q) => [q.key, q]));
  const ready = d.questions.filter((q) => indegree.get(q.key) === 0);
  const out: DraftQuestion[] = [];
  while (ready.length) {
    ready.sort((a, b) => rank(a) - rank(b));
    const q = ready.shift()!;
    out.push(q);
    for (const s of successors(q)) {
      if (!indegree.has(s)) continue;
      indegree.set(s, indegree.get(s)! - 1);
      if (indegree.get(s) === 0) ready.push(byKey.get(s)!);
    }
  }
  return out.length === d.questions.length ? out : d.questions;
};

/** Problèmes bloquants avant l'enregistrement. */
export const draftErrors = (d: Draft) => {
  const errors: string[] = [];
  const keys = new Set(d.questions.map((q) => q.key));
  const endKeys = new Set(d.ends.map((e) => e.key));
  if (!d.name.trim()) errors.push('Le questionnaire n’a pas de nom.');
  if (d.questions.length === 0) errors.push('Le questionnaire n’a aucune question.');
  if (!d.first || !keys.has(d.first)) errors.push('Reliez la carte « Début » à la première question.');

  for (const q of d.questions) {
    const n = `« ${questionName(q)} »`;
    if (!q.title.trim()) errors.push('Une question n’a pas d’intitulé.');
    if (q.options.length === 0) errors.push(`${n} : aucune option de réponse.`);
    if (q.options.some((o) => !o.label.trim())) errors.push(`${n} : une option n’a pas de libellé.`);
    if (q.next?.kind === 'question' && !keys.has(q.next.key)) errors.push(`${n} : la question suivante n’existe plus.`);
    if (q.options.some((o) => o.action === 'jump' && (!o.jumpTo || !keys.has(o.jumpTo)))) errors.push(`${n} : une flèche vise une question supprimée.`);
    if (q.options.some((o) => o.action === 'end' && (!o.endKey || !endKeys.has(o.endKey)))) errors.push(`${n} : une flèche vise une carte de fin supprimée.`);
    if (q.format === 'MULTIPLE' && q.options.some((o) => o.action === 'jump'))
      errors.push(`${n} : en choix multiple, une réponse ne peut mener qu’à une orientation pharmacien ; utilisez « quelle que soit la réponse » pour la suite.`);
  }

  const cycle = findCycle(d);
  if (cycle) errors.push(`Le parcours tourne en boucle autour de « ${questionName(d.questions.find((q) => q.key === cycle)!)} » : une flèche ne peut pas revenir en arrière.`);
  else {
    const seen = reachable(d);
    for (const q of d.questions) if (!seen.has(q.key)) errors.push(`« ${questionName(q)} » n’est jamais posée : aucune flèche n’y mène depuis le début.`);
    for (const q of d.questions) {
      const before = ancestorsOf(d, q.key);
      const allowed = new Set(d.questions.filter((x) => before.has(x.key)).flatMap((x) => x.options.map((o) => o.key)));
      if (q.conditions.some((g) => g.some((k) => !allowed.has(k)))) errors.push(`« ${questionName(q)} » : une condition porte sur une question qui n’est pas posée avant elle.`);
    }
  }
  return [...new Set(errors)];
};

/** Conversion vers l'API (le brouillon a passé `draftErrors`) ; les groupes de conditions vides sont ignorés. */
export const toInput = (d: Draft): QuestionnaireInput => {
  const ordered = orderedQuestions(d);
  const index = new Map(ordered.map((q, i) => [q.key, i]));
  const optionRef = new Map(ordered.flatMap((q, qi) => q.options.map((o, oi) => [o.key, { questionIndex: qi, optionIndex: oi }] as const)));
  const endByKey = new Map(d.ends.map((e) => [e.key, e]));
  const usedEnds = d.ends.filter((e) => d.questions.some((q) => q.options.some((o) => o.action === 'end' && o.endKey === e.key)));

  const layout: QuestionnaireLayout = {
    start: d.positions[START_ID],
    complete: d.positions[COMPLETE_ID],
    questions: ordered.map((q) => d.positions[q.key] ?? null),
    ends: usedEnds.flatMap((e) => (d.positions[e.key] ? [{ ...d.positions[e.key], message: e.message.trim() || DEFAULT_END_MESSAGE, icon: e.icon.trim() || DEFAULT_END_ICON }] : [])),
  };

  return {
    name: d.name.trim(),
    description: d.description.trim() || undefined,
    section: d.section,
    isActive: d.isActive,
    tags: d.tags,
    layout,
    questions: ordered.map((q) => ({
      title: q.title.trim(),
      format: q.format,
      nextQuestionIndex: q.next?.kind === 'question' && hasOtherAnswers(q) ? (index.get(q.next.key) ?? null) : null,
      // Pas de flèche sous la carte = fin du parcours (récap + analyse IA).
      endsAfter: q.next?.kind !== 'question',
      options: q.options.map((o) => {
        const end = o.action === 'end' && o.endKey ? endByKey.get(o.endKey) : undefined;
        return {
          label: o.label.trim(),
          tagLabel: o.tagLabel.trim() || undefined,
          tagIcon: o.tagIcon.trim() || undefined,
          jumpToQuestionIndex: o.action === 'jump' && o.jumpTo ? (index.get(o.jumpTo) ?? null) : null,
          endsQuestionnaire: Boolean(end),
          endsQuestionnaireMessage: end ? end.message.trim() || DEFAULT_END_MESSAGE : null,
          endsQuestionnaireIcon: end ? end.icon.trim() || DEFAULT_END_ICON : null,
        };
      }),
      requiredOptions: q.conditions
        .filter((g) => g.length)
        .flatMap((g, group) => g.flatMap((k) => (optionRef.has(k) ? [{ ...optionRef.get(k)!, group }] : []))),
    })),
  };
};

/* ------------------------------------------------------------------------------------------------------------ */
/* Modifications                                                                                                 */
/* ------------------------------------------------------------------------------------------------------------ */

/** Retire des options (supprimées) de toutes les conditions ; un groupe vidé disparaît. */
export const withoutOptions = (q: DraftQuestion, keys: Set<string>): DraftQuestion =>
  keys.size ? { ...q, conditions: q.conditions.map((g) => g.filter((k) => !keys.has(k))).filter((g) => g.length) } : q;

/** Supprime une question et tout ce qui la vise : flèches vers elle, conditions sur ses options. */
export const removeQuestion = (d: Draft, key: string): Draft => {
  const removed = d.questions.find((q) => q.key === key);
  if (!removed) return d;
  const optionKeys = new Set(removed.options.map((o) => o.key));
  const { [key]: _, ...positions } = d.positions;
  return {
    ...d,
    first: d.first === key ? null : d.first,
    positions,
    questions: d.questions
      .filter((q) => q.key !== key)
      .map((q) => ({
        ...withoutOptions(q, optionKeys),
        next: q.next?.kind === 'question' && q.next.key === key ? null : q.next,
        options: q.options.map((o) => (o.action === 'jump' && o.jumpTo === key ? { ...o, action: 'continue' as const, jumpTo: null } : o)),
      })),
  };
};

/** Supprime une carte de fin : les options qui y menaient suivent de nouveau la flèche par défaut. */
export const removeEnd = (d: Draft, key: string): Draft => {
  const { [key]: _, ...positions } = d.positions;
  return {
    ...d,
    positions,
    ends: d.ends.filter((e) => e.key !== key),
    questions: d.questions.map((q) => ({ ...q, options: q.options.map((o) => (o.action === 'end' && o.endKey === key ? { ...o, action: 'continue' as const, endKey: null } : o)) })),
  };
};

/** Met à jour une question ; une option supprimée ne peut plus conditionner l'affichage d'une autre question. */
export const replaceQuestion = (d: Draft, updated: DraftQuestion): Draft => {
  const previous = d.questions.find((q) => q.key === updated.key);
  const kept = new Set(updated.options.map((o) => o.key));
  const removed = new Set((previous?.options ?? []).filter((o) => !kept.has(o.key)).map((o) => o.key));
  return { ...d, questions: d.questions.map((q) => (q.key === updated.key ? updated : withoutOptions(q, removed))) };
};

/** Problèmes rattachés à chaque carte (affichés sur la carte elle-même) ; les erreurs globales restent dans `draftErrors`. */
export const questionIssues = (d: Draft): Map<string, string[]> => {
  const issues = new Map<string, string[]>();
  const add = (key: string, msg: string) => issues.set(key, [...(issues.get(key) ?? []), msg]);
  const keys = new Set(d.questions.map((q) => q.key));
  const endKeys = new Set(d.ends.map((e) => e.key));
  for (const q of d.questions) {
    if (!q.title.trim()) add(q.key, 'Intitulé manquant.');
    if (q.options.length === 0) add(q.key, 'Aucune réponse.');
    if (q.options.some((o) => !o.label.trim())) add(q.key, 'Une réponse n’a pas de libellé.');
    if (q.options.some((o) => o.action === 'jump' && (!o.jumpTo || !keys.has(o.jumpTo)))) add(q.key, 'Une flèche vise une question supprimée.');
    if (q.options.some((o) => o.action === 'end' && (!o.endKey || !endKeys.has(o.endKey)))) add(q.key, 'Une flèche vise une carte de fin supprimée.');
    if (q.format === 'MULTIPLE' && q.options.some((o) => o.action === 'jump')) add(q.key, 'Choix multiple : une réponse ne peut mener qu’à une orientation pharmacien.');
  }
  const cycle = findCycle(d);
  if (cycle) add(cycle, 'Boucle : une flèche revient en arrière.');
  else {
    const seen = reachable(d);
    for (const q of d.questions) {
      if (!seen.has(q.key)) add(q.key, 'Jamais posée : aucune flèche n’y mène depuis le début.');
      const before = ancestorsOf(d, q.key);
      const allowed = new Set(d.questions.filter((x) => before.has(x.key)).flatMap((x) => x.options.map((o) => o.key)));
      if (q.conditions.some((g) => g.some((k) => !allowed.has(k)))) add(q.key, 'Une condition porte sur une question qui n’est pas posée avant.');
    }
  }
  return issues;
};
