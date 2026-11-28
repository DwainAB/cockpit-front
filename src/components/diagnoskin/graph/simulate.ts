/**
 * Simulation locale d'un parcours patient, sans IA ni appel réseau : reproduit la règle du serveur Diagnoskin
 * (`submitAnswer`) sur le brouillon, dans l'ordre où il sera enregistré.
 * 1. une réponse cochée qui oriente vers le pharmacien arrête le parcours ;
 * 2. sinon, la première réponse cochée qui a sa flèche mène à sa question ;
 * 3. sinon, la flèche du bas de la carte ; sans flèche, fin du parcours (récap + analyse IA).
 * La question visée n'est posée que si ses conditions d'affichage sont remplies, sinon on passe aux suivantes.
 */
import { type Draft, type DraftQuestion, hasOtherAnswers, orderedQuestions, START_ID, successors } from '../questionnaireDraft';

export interface Step {
  questionKey: string;
  optionKeys: string[];
  /** Flèche empruntée (id d'arête du graphe), si une flèche a décidé de la suite. */
  edgeId: string | null;
}

export type Outcome = { kind: 'pharmacist'; endKey: string } | { kind: 'complete' } | { kind: 'loop' };

export interface Run {
  steps: Step[];
  /** Question à laquelle répondre ensuite (test manuel en cours) ; null si le parcours est fini. */
  pending: string | null;
  outcome: Outcome | null;
}

/** Mise en valeur sur le graphe : parcours testé (vert) ou chemins issus d'une carte (bleu). */
export interface Emphasis {
  color: 'green' | 'blue';
  nodes: Set<string>;
  edges: Set<string>;
  options: Set<string>;
  /** Carte où l'on se trouve (test). */
  current: string | null;
}

export class Simulator {
  private ordered: DraftQuestion[];
  private index: Map<string, number>;
  private byKey: Map<string, DraftQuestion>;

  constructor(d: Draft) {
    this.ordered = orderedQuestions(d);
    this.index = new Map(this.ordered.map((q, i) => [q.key, i]));
    this.byKey = new Map(this.ordered.map((q) => [q.key, q]));
  }

  question(key: string) {
    return this.byKey.get(key) ?? null;
  }

  private displayable(q: DraftQuestion, selected: Set<string>) {
    return q.conditions.every((g) => g.length === 0 || g.some((k) => selected.has(k)));
  }

  private nextFrom(from: number, selected: Set<string>): string | null {
    for (let i = from; i < this.ordered.length; i++) if (this.displayable(this.ordered[i], selected)) return this.ordered[i].key;
    return null;
  }

  start(): Run {
    const first = this.nextFrom(0, new Set());
    return { steps: [], pending: first, outcome: first ? null : { kind: 'complete' } };
  }

  answer(run: Run, optionKeys: string[]): Run {
    if (!run.pending) return run;
    const q = this.byKey.get(run.pending)!;
    const chosen = q.options.filter((o) => optionKeys.includes(o.key));
    const selected = new Set([...run.steps.flatMap((s) => s.optionKeys), ...chosen.map((o) => o.key)]);
    const keys = chosen.map((o) => o.key);

    const end = chosen.find((o) => o.action === 'end' && o.endKey);
    if (end) return { steps: [...run.steps, { questionKey: q.key, optionKeys: keys, edgeId: `opt:${end.key}` }], pending: null, outcome: { kind: 'pharmacist', endKey: end.endKey! } };

    let edgeId: string | null = null;
    let next: string | null;
    const jump = chosen.find((o) => o.action === 'jump' && o.jumpTo && this.index.has(o.jumpTo));
    if (jump) {
      edgeId = `opt:${jump.key}`;
      next = this.nextFrom(this.index.get(jump.jumpTo!)!, selected);
    } else if (q.next?.kind === 'question' && this.index.has(q.next.key)) {
      edgeId = `next:${q.key}`;
      next = this.nextFrom(this.index.get(q.next.key)!, selected);
    } else next = null;

    const steps = [...run.steps, { questionKey: q.key, optionKeys: keys, edgeId }];
    // Garde-fou : plus d'étapes que de questions = boucle (impossible si le graphe est valide).
    if (steps.length > this.ordered.length) return { steps, pending: null, outcome: { kind: 'loop' } };
    return { steps, pending: next, outcome: next ? null : { kind: 'complete' } };
  }

  /** Choix à essayer sur une question : chaque réponse seule ; en choix multiple, aussi toutes les réponses « normales » ensemble. */
  choices(q: DraftQuestion): string[][] {
    // Question sans réponse : le patient ne peut que passer (évite un parcours bloqué dans les tests).
    if (!q.options.length) return [[]];
    const single = q.options.map((o) => [o.key]);
    if (q.format !== 'MULTIPLE') return single;
    const together = q.options.filter((o) => o.action === 'continue').map((o) => o.key);
    return together.length > 1 ? [...single, together] : single;
  }
}

export interface AutoReport {
  /** Parcours représentatifs : ensemble, ils essaient chaque réponse de chaque question atteignable. */
  scenarios: Run[];
  /** Nombre total de parcours différents possibles (compté, pas énuméré). */
  possible: number;
  /** Réponses essayées / réponses proposables (sur les questions atteignables). */
  covered: number;
  coverable: number;
  /** Questions qu'aucun parcours possible ne pose (calcul exact). */
  unreachedQuestions: string[];
  /** Cartes « orientation pharmacien » qu'aucun parcours possible n'atteint. */
  unreachedEnds: string[];
  /** Parcours qui tournent en boucle (impossible si le graphe est valide). */
  loops: number;
}

export const MAX_SCENARIOS = 300;

/**
 * Test automatique, sans IA.
 * 1. Exploration exacte de toutes les situations possibles (question à poser + réponses utiles aux conditions) :
 *    nombre de parcours possibles, questions et fins réellement atteignables.
 * 2. Parcours représentatifs : on enchaîne des parcours en choisissant à chaque question la réponse la moins
 *    essayée, puis des parcours ciblés vers les questions encore non couvertes, jusqu'à ce que chaque réponse
 *    de chaque question atteignable ait été essayée au moins une fois.
 */
export const runAutomatic = (d: Draft): AutoReport => {
  const sim = new Simulator(d);
  const byKey = new Map(d.questions.map((q) => [q.key, q]));
  // Seules les réponses citées dans une condition changent la suite du parcours.
  const relevant = new Set(d.questions.flatMap((q) => q.conditions.flat()));
  const signature = (run: Run) =>
    `${run.pending}|${run.steps
      .flatMap((s) => s.optionKeys)
      .filter((k) => relevant.has(k))
      .sort()
      .join(',')}`;
  const choiceId = (questionKey: string, choice: string[]) => `${questionKey}|${choice.join(',')}`;

  // 1. Exploration exacte, avec mémoire par situation.
  // Pour chaque situation : nombre de parcours qui en partent, et questions encore atteignables.
  const memo = new Map<string, { count: number; reach: Set<string> }>();
  const reachableEnds = new Set<string>();
  let loops = 0;
  const NONE = new Set<string>();
  const explore = (run: Run): { count: number; reach: Set<string> } => {
    if (!run.pending) {
      if (run.outcome?.kind === 'pharmacist') reachableEnds.add(run.outcome.endKey);
      if (run.outcome?.kind === 'loop') loops++;
      return { count: 1, reach: NONE };
    }
    const sig = signature(run);
    const cached = memo.get(sig);
    if (cached) return cached;
    const reach = new Set<string>([run.pending]);
    let total = 0;
    for (const c of sim.choices(sim.question(run.pending)!)) {
      const child = explore(sim.answer(run, c));
      total += child.count;
      child.reach.forEach((k) => reach.add(k));
    }
    const result = { count: total, reach };
    memo.set(sig, result);
    return result;
  };
  const root = explore(sim.start());
  const possible = root.count;
  const reachable = root.reach;
  /** Peut-on encore poser `target` après ce parcours (ou est-ce la question à poser maintenant) ? */
  const leadsTo = (run: Run, target: string) => (run.pending ? (memo.get(signature(run))?.reach.has(target) ?? false) : false);

  // 2. Parcours représentatifs.
  const usage = new Map<string, number>();
  const used = (q: string, c: string[]) => usage.get(choiceId(q, c)) ?? 0;
  const targets = new Set([...reachable].flatMap((k) => sim.choices(byKey.get(k)!).map((c) => choiceId(k, c))));
  /** Un parcours : à chaque question, la réponse la moins essayée ; vers une cible, seulement les réponses qui y mènent encore. */
  const walk = (target: string | null): Run => {
    let run = sim.start();
    while (run.pending) {
      const q = sim.question(run.pending)!;
      let choices = sim.choices(q);
      if (target && q.key !== target) {
        const toward = choices.filter((c) => leadsTo(sim.answer(run, c), target));
        if (toward.length) choices = toward;
      }
      const best = choices.reduce((a, c) => (used(q.key, c) < used(q.key, a) ? c : a), choices[0]);
      run = sim.answer(run, best);
    }
    return run;
  };
  const scenarios: Run[] = [];
  const seenPaths = new Set<string>();
  const keep = (run: Run) => {
    const fresh = run.steps.filter((s) => used(s.questionKey, s.optionKeys) === 0).length;
    const path = run.steps.map((s) => choiceId(s.questionKey, s.optionKeys)).join('>');
    if (!fresh || seenPaths.has(path)) return false;
    seenPaths.add(path);
    run.steps.forEach((s) => usage.set(choiceId(s.questionKey, s.optionKeys), used(s.questionKey, s.optionKeys) + 1));
    scenarios.push(run);
    return true;
  };
  const coveredCount = () => [...targets].filter((t) => (usage.get(t) ?? 0) > 0).length;

  for (let stale = 0; stale < 2 && scenarios.length < MAX_SCENARIOS; ) stale = keep(walk(null)) ? 0 : stale + 1;
  for (const k of reachable) {
    for (let tries = 0; tries < sim.choices(byKey.get(k)!).length + 2 && scenarios.length < MAX_SCENARIOS; tries++) {
      if (sim.choices(byKey.get(k)!).every((c) => used(k, c) > 0)) break;
      keep(walk(k));
    }
  }

  const usedEnds = new Set(d.questions.flatMap((q) => q.options.flatMap((o) => (o.action === 'end' && o.endKey ? [o.endKey] : []))));
  return {
    scenarios,
    possible,
    covered: coveredCount(),
    coverable: targets.size,
    unreachedQuestions: d.questions.filter((q) => !reachable.has(q.key)).map((q) => q.key),
    unreachedEnds: d.ends.filter((e) => usedEnds.has(e.key) && !reachableEnds.has(e.key)).map((e) => e.key),
    loops,
  };
};

/** Mise en valeur d'un parcours jusqu'à l'étape `upTo` (incluse) ; `upTo` = steps.length montre aussi la fin. */
export const runEmphasis = (run: Run, upTo: number): Emphasis => {
  const steps = run.steps.slice(0, upTo);
  const nodes = new Set<string>([START_ID]);
  const edges = new Set<string>(['start']);
  const options = new Set<string>();
  for (const s of steps) {
    nodes.add(s.questionKey);
    s.optionKeys.forEach((k) => options.add(k));
    if (s.edgeId) edges.add(s.edgeId);
  }
  let current: string | null;
  if (upTo < run.steps.length) current = run.steps[upTo].questionKey;
  else if (run.pending) current = run.pending;
  else if (run.outcome?.kind === 'pharmacist') current = run.outcome.endKey;
  else current = null;
  if (current) nodes.add(current);
  return { color: 'green', nodes, edges, options, current };
};

/** Tout ce qui découle d'une carte (ou d'une seule réponse) : chemins possibles en bleu. */
export const downstreamEmphasis = (d: Draft, questionKey: string, optionKey: string | null): Emphasis => {
  const byKey = new Map(d.questions.map((q) => [q.key, q]));
  const nodes = new Set<string>([questionKey]);
  const edges = new Set<string>();
  const options = new Set<string>(optionKey ? [optionKey] : []);
  const stack: string[] = [];
  const q0 = byKey.get(questionKey);
  if (!q0) return { color: 'blue', nodes, edges, options, current: null };

  const follow = (q: DraftQuestion, only: string | null) => {
    const opts = only ? q.options.filter((o) => o.key === only) : q.options;
    for (const o of opts) {
      if (o.action === 'jump' && o.jumpTo) {
        edges.add(`opt:${o.key}`);
        stack.push(o.jumpTo);
      } else if (o.action === 'end' && o.endKey) {
        edges.add(`opt:${o.key}`);
        nodes.add(o.endKey);
      } else if (q.next?.kind === 'question') {
        edges.add(`next:${q.key}`);
        stack.push(q.next.key);
      }
    }
    if (!only && q.next?.kind === 'question' && hasOtherAnswers(q)) {
      edges.add(`next:${q.key}`);
      stack.push(q.next.key);
    }
  };
  follow(q0, optionKey);
  while (stack.length) {
    const k = stack.pop()!;
    if (nodes.has(k) && k !== questionKey) continue;
    nodes.add(k);
    const q = byKey.get(k);
    if (q) follow(q, null);
  }
  return { color: 'blue', nodes, edges, options, current: null };
};

/** Cartes masquées par les branches repliées : celles qu'on n'atteint plus depuis le début sans passer par une carte repliée. */
export const hiddenByCollapse = (d: Draft, collapsed: Set<string>): Set<string> => {
  if (!collapsed.size) return new Set();
  const byKey = new Map(d.questions.map((q) => [q.key, q]));
  const outOf = (q: DraftQuestion) => [...successors(q), ...q.options.flatMap((o) => (o.action === 'end' && o.endKey ? [o.endKey] : []))];
  const visible = new Set<string>();
  const stack = d.first ? [d.first] : [];
  while (stack.length) {
    const k = stack.pop()!;
    if (visible.has(k)) continue;
    visible.add(k);
    const q = byKey.get(k);
    if (q && !collapsed.has(k)) stack.push(...outOf(q));
  }
  const hidden = new Set<string>();
  const below = [...collapsed].flatMap((k) => (byKey.get(k) ? outOf(byKey.get(k)!) : []));
  while (below.length) {
    const k = below.pop()!;
    if (visible.has(k) || hidden.has(k)) continue;
    hidden.add(k);
    const q = byKey.get(k);
    if (q) below.push(...outOf(q));
  }
  return hidden;
};
