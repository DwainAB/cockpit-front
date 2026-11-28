import dagre from '@dagrejs/dagre';
import { ActionIcon, Button, Group, Menu, Paper, Tooltip } from '@mantine/core';
import { IconHelp, IconLayoutDistributeHorizontal, IconPlus } from '@tabler/icons-react';
import {
  applyNodeChanges,
  Background,
  Controls,
  type Connection,
  type Edge,
  type FinalConnectionState,
  MarkerType,
  MiniMap,
  type Node,
  type NodeChange,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LayoutPoint } from '@/api/diagnoskin';
import { notifyError } from '@/lib/notify';
import {
  type Draft,
  type DraftQuestion,
  emptyEnd,
  emptyQuestion,
  hasOtherAnswers,
  orderedQuestions,
  removeEnd,
  removeQuestion,
  START_ID,
} from '../questionnaireDraft';
import { GraphActionsContext, nodeTypes, type NodeView, QUESTION_WIDTH, questionHeight, type GraphActions } from './nodes';
import { type Emphasis, hiddenByCollapse } from './simulate';

const END_SIZE = { width: 240, height: 110 };

/** Taille approximative d'une carte, pour la disposition automatique. Toujours un nouvel objet : dagre y écrit la position. */
const sizeOf = (d: Draft, id: string) => {
  if (id === START_ID) return { width: 100, height: 36 };
  const q = d.questions.find((x) => x.key === id);
  return q ? { width: QUESTION_WIDTH, height: questionHeight(q) } : { ...END_SIZE };
};

/** Disposition automatique de haut en bas (dagre) ; `onlyMissing` garde les cartes déjà placées. */
export const autoLayout = (d: Draft, onlyMissing: boolean): Draft => {
  const ids = [START_ID, ...d.questions.map((q) => q.key), ...d.ends.map((e) => e.key)];
  if (onlyMissing && ids.every((id) => d.positions[id])) return d;
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: 'TB', nodesep: 60, ranksep: 70 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const id of ids) g.setNode(id, sizeOf(d, id));
  if (d.first) g.setEdge(START_ID, d.first);
  for (const q of d.questions) {
    for (const o of q.options) {
      if (o.action === 'jump' && o.jumpTo) g.setEdge(q.key, o.jumpTo);
      if (o.action === 'end' && o.endKey) g.setEdge(q.key, o.endKey);
    }
    if (q.next?.kind === 'question' && hasOtherAnswers(q)) g.setEdge(q.key, q.next.key);
  }
  dagre.layout(g);
  const positions: Record<string, LayoutPoint> = {
    ...(onlyMissing ? d.positions : {}),
  };
  for (const id of ids) {
    if (onlyMissing && d.positions[id]) continue;
    const n = g.node(id);
    if (n)
      positions[id] = {
        x: Math.round(n.x - n.width / 2),
        y: Math.round(n.y - n.height / 2),
      };
  }
  return { ...d, positions };
};

const optionEdgeColor = 'var(--mantine-color-night-5)';

/** Centre horizontal d'une carte, d'après sa position affichée (suit les déplacements en direct). */
type CenterOf = (id: string) => number | null;

const buildEdges = (d: Draft, centerOf: CenterOf): Edge[] => {
  const edges: Edge[] = [];
  /** Une réponse dont la cible est à gauche de sa carte part par la gauche, sinon par la droite. */
  const toLeft = (from: string, to: string) => {
    const a = centerOf(from);
    const b = centerOf(to);
    return a !== null && b !== null && b < a;
  };
  const arrow = (color: string) => ({
    type: MarkerType.ArrowClosed,
    color,
    width: 18,
    height: 18,
  });
  if (d.first)
    edges.push({
      id: 'start',
      source: START_ID,
      sourceHandle: 'out',
      target: d.first,
      targetHandle: 'in',
      markerEnd: arrow('#3B4A9E'),
    });
  for (const q of d.questions) {
    for (const o of q.options) {
      const label = o.label.trim() || 'Réponse';
      if (o.action === 'jump' && o.jumpTo)
        edges.push({
          id: `opt:${o.key}`,
          source: q.key,
          sourceHandle: `${toLeft(q.key, o.jumpTo) ? 'optL' : 'opt'}:${o.key}`,
          target: o.jumpTo,
          targetHandle: 'in',
          label,
          style: { stroke: optionEdgeColor, strokeWidth: 2 },
          markerEnd: arrow('#5262C2'),
        });
      if (o.action === 'end' && o.endKey)
        edges.push({
          id: `opt:${o.key}`,
          source: q.key,
          sourceHandle: `${toLeft(q.key, o.endKey) ? 'optL' : 'opt'}:${o.key}`,
          target: o.endKey,
          targetHandle: toLeft(q.key, o.endKey) ? 'in-right' : 'in-left',
          label,
          style: { stroke: 'var(--mantine-color-red-6)', strokeWidth: 2 },
          markerEnd: arrow('#fa5252'),
        });
    }
    // Pas de flèche « autres réponses » quand chaque réponse a déjà sa propre flèche.
    if (q.next?.kind === 'question' && hasOtherAnswers(q)) {
      const branching = q.options.some((o) => o.action !== 'continue');
      edges.push({
        id: `next:${q.key}`,
        source: q.key,
        sourceHandle: 'next',
        target: q.next.key,
        targetHandle: 'in',
        label: branching ? 'autres réponses' : undefined,
        style: {
          stroke: 'var(--mantine-color-gray-6)',
          strokeWidth: 2,
          strokeDasharray: branching ? '6 4' : undefined,
        },
        markerEnd: arrow('#868e96'),
      });
    }
  }
  return edges.map((e) => ({
    ...e,
    type: 'smoothstep',
    labelBgPadding: [6, 3],
    labelBgBorderRadius: 4,
    labelStyle: { fontSize: 11 },
  }));
};

interface Props {
  /** Contenu affiché en haut à gauche du canevas (carte d'informations du questionnaire). */
  overlay?: ReactNode;
  /** Boutons ajoutés à la barre d'outils, en haut à droite (annuler, rétablir, tester). */
  toolbar?: ReactNode;
  draft: Draft;
  onChange: (d: Draft) => void;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Parcours testé (vert) ou chemins issus de la sélection (bleu) ; le reste est estompé. */
  emphasis?: Emphasis | null;
  /** Pendant un test : rien ne se modifie. */
  readOnly?: boolean;
  /** Questions dont la suite est repliée. */
  collapsed: Set<string>;
  onToggleCollapse: (key: string) => void;
  onFocusOption: (questionKey: string, optionKey: string) => void;
  /** Problèmes à afficher sur chaque carte. */
  issues: Map<string, string[]>;
}

type GraphProps = Omit<Props, 'overlay' | 'toolbar'>;

function Graph({ draft, onChange, selected, onSelect, emphasis, readOnly, collapsed, onToggleCollapse, onFocusOption, issues }: GraphProps) {
  // Le brouillon le plus récent, pour les rappels de React Flow (évite les fermetures périmées).
  const ref = useRef(draft);
  ref.current = draft;
  const change = useCallback((fn: (d: Draft) => Draft) => onChange(fn(ref.current)), [onChange]);

  const numbers = useMemo(() => new Map(orderedQuestions(draft).map((q, i) => [q.key, i + 1])), [draft]);

  const hidden = useMemo(() => hiddenByCollapse(draft, collapsed), [draft, collapsed]);
  /** Nombre de cartes masquées sous chaque question repliée. */
  const hiddenCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const k of collapsed) counts.set(k, hiddenByCollapse(draft, new Set([k])).size);
    return counts;
  }, [draft, collapsed]);

  const [nodes, setNodes] = useState<Node[]>([]);
  useEffect(() => {
    const viewOf = (id: string): NodeView => ({
      emphasis: emphasis ? (emphasis.current === id ? 'current' : emphasis.nodes.has(id) ? 'on' : 'dim') : undefined,
      color: emphasis?.color,
      chosen: emphasis ? [...emphasis.options] : undefined,
      issues: issues.get(id),
      collapsed: collapsed.has(id),
      hiddenCount: hiddenCount.get(id),
      readOnly,
    });
    setNodes((prev) => {
      const previous = new Map(prev.map((n) => [n.id, n]));
      const at = (id: string) => draft.positions[id] ?? previous.get(id)?.position ?? { x: 0, y: 0 };
      const keep = (n: Node): Node => ({
        ...previous.get(n.id),
        ...n,
        selected: n.id === selected,
        hidden: hidden.has(n.id),
      });
      return [
        keep({
          id: START_ID,
          type: 'start',
          position: at(START_ID),
          data: { view: viewOf(START_ID) },
          deletable: false,
        }),
        ...draft.questions.map((q) =>
          keep({
            id: q.key,
            type: 'question',
            position: at(q.key),
            data: {
              question: q,
              number: numbers.get(q.key) ?? null,
              view: viewOf(q.key),
            },
          }),
        ),
        ...draft.ends.map((e) =>
          keep({
            id: e.key,
            type: 'pharmacist',
            position: at(e.key),
            data: { end: e, view: viewOf(e.key) },
          }),
        ),
      ];
    });
  }, [draft, selected, numbers, emphasis, issues, collapsed, hidden, hiddenCount, readOnly]);

  const edges = useMemo(() => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const centerOf: CenterOf = (id) => {
      const n = byId.get(id);
      if (!n) return null;
      const width = n.measured?.width ?? (n.type === 'question' ? QUESTION_WIDTH : 240);
      return n.position.x + width / 2;
    };
    const all = buildEdges(draft, centerOf).map((e) => ({
      ...e,
      hidden: hidden.has(e.source) || hidden.has(e.target) || collapsed.has(e.source),
    }));
    if (!emphasis) return all;
    // Mise en valeur : les flèches du chemin prennent la couleur du mode (vert test, bleu chemins), les autres s'estompent.
    const color = emphasis.color === 'green' ? '#2f9e44' : '#1c7ed6';
    return all.map((e) =>
      emphasis.edges.has(e.id)
        ? {
            ...e,
            animated: emphasis.color === 'green',
            style: {
              ...e.style,
              stroke: color,
              strokeWidth: 3,
              strokeDasharray: undefined,
            },
            markerEnd: {
              type: MarkerType.ArrowClosed,
              color,
              width: 18,
              height: 18,
            },
            zIndex: 10,
          }
        : {
            ...e,
            style: { ...e.style, opacity: 0.25 },
            labelStyle: { ...e.labelStyle, opacity: 0.4 },
          },
    );
  }, [draft, nodes, hidden, collapsed, emphasis]);

  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      const next = applyNodeChanges(changes, nodesRef.current);
      nodesRef.current = next;
      setNodes(next);
      // Fin d'un glisser : la position est enregistrée dans le brouillon (et donc avec le questionnaire).
      const dropped = changes.flatMap((c) => (c.type === 'position' && c.dragging === false ? [c.id] : []));
      if (dropped.length) {
        const positions = { ...ref.current.positions };
        for (const id of dropped) {
          const n = next.find((x) => x.id === id);
          if (n)
            positions[id] = {
              x: Math.round(n.position.x),
              y: Math.round(n.position.y),
            };
        }
        onChange({ ...ref.current, positions });
      }
    },
    [onChange],
  );

  /** Applique une flèche tracée (ou rebranchée) depuis une poignée vers une carte. */
  const link = useCallback((d: Draft, c: Connection): Draft | null => {
    const { source, sourceHandle, target } = c;
    if (!source || !target || source === target) return null;
    const isQuestion = (id: string) => d.questions.some((q) => q.key === id);
    const isEnd = (id: string) => d.ends.some((e) => e.key === id);
    if (source === START_ID) {
      if (!isQuestion(target)) return null;
      return { ...d, first: target };
    }
    const q = d.questions.find((x) => x.key === source);
    if (!q) return null;
    const patch = (updated: DraftQuestion) => ({
      ...d,
      questions: d.questions.map((x) => (x.key === q.key ? updated : x)),
    });

    if (sourceHandle === 'next') {
      if (isQuestion(target)) return patch({ ...q, next: { kind: 'question', key: target } });
      notifyError('Flèche impossible', 'Pour orienter vers le pharmacien, tirez la flèche depuis une réponse précise.');
      return null;
    }
    const optionKey = sourceHandle?.startsWith('opt:') ? sourceHandle.slice(4) : sourceHandle?.startsWith('optL:') ? sourceHandle.slice(5) : null;
    if (!optionKey) return null;
    const options = (action: 'jump' | 'end', key: string) =>
      q.options.map((o) =>
        o.key === optionKey
          ? {
              ...o,
              action,
              jumpTo: action === 'jump' ? key : null,
              endKey: action === 'end' ? key : null,
            }
          : o,
      );
    if (isEnd(target)) return patch({ ...q, options: options('end', target) });
    if (isQuestion(target)) {
      if (q.format === 'MULTIPLE') {
        notifyError(
          'Flèche impossible',
          'En choix multiple, une réponse ne peut mener qu’à une orientation pharmacien. Utilisez « quelle que soit la réponse » pour la suite.',
        );
        return null;
      }
      return patch({ ...q, options: options('jump', target) });
    }
    return null;
  }, []);

  /** Retire une flèche : la réponse suit de nouveau « quelle que soit la réponse ». */
  const unlink = (d: Draft, edgeId: string): Draft => {
    if (edgeId === 'start') return { ...d, first: null };
    if (edgeId.startsWith('next:')) {
      const key = edgeId.slice(5);
      return {
        ...d,
        questions: d.questions.map((q) => (q.key === key ? { ...q, next: null } : q)),
      };
    }
    const optionKey = edgeId.slice(4);
    return {
      ...d,
      questions: d.questions.map((q) => ({
        ...q,
        options: q.options.map((o) => (o.key === optionKey ? { ...o, action: 'continue' as const, jumpTo: null, endKey: null } : o)),
      })),
    };
  };

  const onConnect = useCallback((c: Connection) => change((d) => link(d, c) ?? d), [change, link]);
  /** Flèche lâchée n'importe où sur une carte (pas seulement sur son point d'arrivée) : on la relie à cette carte. */
  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      if (state.isValid || !state.fromNode || !state.fromHandle) return;
      const point = 'changedTouches' in event ? event.changedTouches[0] : event;
      const target = document.elementFromPoint(point.clientX, point.clientY)?.closest('.react-flow__node')?.getAttribute('data-id');
      if (!target || target === state.fromNode.id) return;
      onConnect({ source: state.fromNode.id, sourceHandle: state.fromHandle.id ?? null, target, targetHandle: null });
    },
    [onConnect],
  );
  const onReconnect = useCallback(
    (old: Edge, c: Connection) =>
      change((d) => {
        const linked = link(unlink(d, old.id), {
          ...c,
          source: old.source,
          sourceHandle: old.sourceHandle ?? null,
        });
        return linked ?? d;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [change, link],
  );
  const onEdgesDelete = useCallback((deleted: Edge[]) => change((d) => deleted.reduce((acc, e) => unlink(acc, e.id), d)), [change]);
  const onNodesDelete = useCallback(
    (deleted: Node[]) => {
      change((d) => deleted.reduce((acc, n) => (n.type === 'question' ? removeQuestion(acc, n.id) : n.type === 'pharmacist' ? removeEnd(acc, n.id) : acc), d));
      onSelect(null);
    },
    [change, onSelect],
  );

  const actions = useMemo<GraphActions>(() => {
    const below = (d: Draft, key: string, dx = 0) => {
      const p = d.positions[key] ?? { x: 0, y: 0 };
      const q = d.questions.find((x) => x.key === key);
      return { x: p.x + dx, y: p.y + (q ? questionHeight(q) : 100) + 80 };
    };
    return {
      addQuestionAfter: (questionKey, optionKey) => {
        const d = ref.current;
        const parent = d.questions.find((q) => q.key === questionKey);
        if (!parent) return;
        // Depuis une réponse, la nouvelle question rejoint ensuite la suite de sa mère : le parcours reste relié.
        // Nouvelle question sans suite : la flèche du bas ne s'ajoute qu'avec son propre +.
        const created = emptyQuestion(optionKey ? null : parent.next?.kind === 'question' ? parent.next : null);
        const optionIndex = optionKey ? parent.options.findIndex((o) => o.key === optionKey) : 0;
        const position = optionKey ? below(d, questionKey, (optionIndex - (parent.options.length - 1) / 2) * (QUESTION_WIDTH + 40)) : below(d, questionKey);
        const updated: DraftQuestion = optionKey
          ? {
              ...parent,
              options: parent.options.map((o) => (o.key === optionKey ? { ...o, action: 'jump', jumpTo: created.key, endKey: null } : o)),
            }
          : { ...parent, next: { kind: 'question', key: created.key } };
        // La carte « Fin du parcours » descend si la nouvelle question arrive à sa hauteur.
        // Les cartes placées dessous descendent pour laisser la place à la nouvelle question.
        const shift = questionHeight(created) + 80;
        const positions = Object.fromEntries(
          Object.entries(d.positions).map(([id, p]) => [id, id !== questionKey && id !== START_ID && p.y >= position.y - 40 ? { ...p, y: p.y + shift } : p]),
        );
        onChange({
          ...d,
          questions: [...d.questions.map((q) => (q.key === questionKey ? updated : q)), created],
          positions: { ...positions, [created.key]: position },
        });
        onSelect(created.key);
      },
      toggleCollapse: onToggleCollapse,
      focusOption: onFocusOption,
      addEndAfter: (questionKey, optionKey) => {
        const d = ref.current;
        const end = emptyEnd();
        const p = d.positions[questionKey] ?? { x: 0, y: 0 };
        onChange({
          ...d,
          ends: [...d.ends, end],
          positions: {
            ...d.positions,
            [end.key]: { x: p.x + QUESTION_WIDTH + 80, y: p.y },
          },
          questions: d.questions.map((q) =>
            q.key === questionKey
              ? {
                  ...q,
                  options: q.options.map((o) => (o.key === optionKey ? { ...o, action: 'end', jumpTo: null, endKey: end.key } : o)),
                }
              : q,
          ),
        });
        onSelect(end.key);
      },
    };
  }, [change, onChange, onSelect, onToggleCollapse, onFocusOption]);

  return (
    <GraphActionsContext.Provider value={actions}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onConnect={readOnly ? undefined : onConnect}
        onConnectEnd={readOnly ? undefined : onConnectEnd}
        onReconnect={readOnly ? undefined : onReconnect}
        onEdgesDelete={onEdgesDelete}
        onNodesDelete={onNodesDelete}
        nodesConnectable={!readOnly}
        edgesReconnectable={!readOnly}
        elementsSelectable={!readOnly}
        onNodeClick={readOnly ? undefined : (_, n) => onSelect(n.type === 'question' || n.type === 'pharmacist' ? n.id : null)}
        onPaneClick={readOnly ? undefined : () => onSelect(null)}
        deleteKeyCode={readOnly ? null : ['Backspace', 'Delete']}
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
        minZoom={0.2}
      >
        <Background gap={20} />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable style={{ width: 140, height: 100 }} />
      </ReactFlow>
    </GraphActionsContext.Provider>
  );
}

/**
 * Ajout d'une carte libre, au centre de la vue : on la relie ensuite à la main (par exemple une question commune
 * vers laquelle plusieurs branches convergent).
 */
function AddCardMenu({
  draft,
  onChange,
  onSelect,
  disabled,
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
  onSelect: (id: string | null) => void;
  disabled?: boolean;
}) {
  const flow = useReactFlow();
  /** Sous la carte la plus basse, centrée sur la vue : jamais par-dessus une carte existante. */
  const place = (w: number, h: number) => {
    const pane = document.querySelector('.react-flow')?.getBoundingClientRect();
    const centre = pane ? flow.screenToFlowPosition({ x: pane.left + pane.width / 2, y: pane.top + pane.height / 2 }) : { x: 0, y: 0 };
    const bottom = Math.max(
      0,
      ...draft.questions.map((q) => (draft.positions[q.key]?.y ?? 0) + questionHeight(q)),
      ...draft.ends.map((e) => (draft.positions[e.key]?.y ?? 0) + END_SIZE.height),
    );
    const at = { x: Math.round(centre.x - w / 2), y: Math.round(bottom + 100) };
    // La vue suit la nouvelle carte.
    setTimeout(() => flow.setCenter(at.x + w / 2, at.y + h / 2, { zoom: flow.getZoom(), duration: 400 }), 50);
    return at;
  };
  const addQuestion = () => {
    const q = emptyQuestion();
    onChange({
      ...draft,
      questions: [...draft.questions, q],
      positions: {
        ...draft.positions,
        [q.key]: place(QUESTION_WIDTH, questionHeight(q)),
      },
    });
    onSelect(q.key);
  };
  const addEnd = () => {
    const e = emptyEnd();
    onChange({
      ...draft,
      ends: [...draft.ends, e],
      positions: {
        ...draft.positions,
        [e.key]: place(END_SIZE.width, END_SIZE.height),
      },
    });
    onSelect(e.key);
  };
  return (
    <Menu position="bottom-end" shadow="md" withinPortal>
      <Menu.Target>
        <Button size="xs" variant="default" leftSection={<IconPlus size={14} />} disabled={disabled}>
          Ajouter une carte
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>Carte libre, à relier ensuite</Menu.Label>
        <Menu.Item onClick={addQuestion}>Question</Menu.Item>
        <Menu.Item color="red" onClick={addEnd}>
          Orientation pharmacien
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

/** Éditeur visuel du parcours : cartes déplaçables, flèches à tracer ou rebrancher depuis les poignées. */
export function QuestionnaireGraph({ overlay, toolbar, ...props }: Props) {
  return (
    <Paper
      withBorder
      radius="md"
      style={{
        height: 'calc(100vh - 190px)',
        minHeight: 560,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <ReactFlowProvider>
        <Graph {...props} />
        {overlay && (
          <div
            style={{
              position: 'absolute',
              top: 10,
              left: 10,
              zIndex: 5,
              maxWidth: 'calc(100% - 340px)',
            }}
          >
            {overlay}
          </div>
        )}
        <Group gap="xs" style={{ position: 'absolute', top: 10, right: 10, zIndex: 5 }} wrap="nowrap">
          <AddCardMenu draft={props.draft} onChange={props.onChange} onSelect={props.onSelect} disabled={props.readOnly} />
          {toolbar}
          <Tooltip
            multiline
            w={260}
            label="Tirez une flèche depuis une réponse ou le bas d’une carte. Suppr efface la flèche ou la carte sélectionnée. Glissez les cartes pour les ranger. Cliquez une carte ou une réponse pour voir en bleu tous les chemins qui en partent. Ctrl+Z / Ctrl+Maj+Z : annuler / rétablir."
          >
            <ActionIcon variant="default" aria-label="Aide">
              <IconHelp size={16} />
            </ActionIcon>
          </Tooltip>
          <Button
            size="xs"
            variant="default"
            disabled={props.readOnly}
            leftSection={<IconLayoutDistributeHorizontal size={14} />}
            onClick={() => props.onChange(autoLayout(props.draft, false))}
          >
            Réorganiser
          </Button>
        </Group>
      </ReactFlowProvider>
    </Paper>
  );
}
