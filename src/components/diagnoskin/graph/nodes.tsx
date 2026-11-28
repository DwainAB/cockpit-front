import { ActionIcon, Badge, Box, Group, List, Menu, Text, Tooltip } from '@mantine/core';
import { IconAlertTriangle, IconChevronDown, IconChevronUp, IconFilter, IconPlayerPlay, IconPlus, IconStethoscope } from '@tabler/icons-react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { createContext, useContext } from 'react';
import { formatLabel, hasOtherAnswers, type DraftEnd, type DraftQuestion } from '../questionnaireDraft';

/** Actions déclenchées depuis une carte, fournies par le graphe. */
export interface GraphActions {
  /** Nouvelle question reliée à la suite de `questionKey` : depuis une option, ou « quelle que soit la réponse ». */
  addQuestionAfter: (questionKey: string, optionKey: string | null) => void;
  /** Nouvelle carte « orientation pharmacien » reliée à une option. */
  addEndAfter: (questionKey: string, optionKey: string) => void;
  /** Replie ou déplie ce qui suit une question. */
  toggleCollapse: (questionKey: string) => void;
  /** Montre les chemins issus d'une réponse précise. */
  focusOption: (questionKey: string, optionKey: string) => void;
}

export const GraphActionsContext = createContext<GraphActions | null>(null);
const useActions = () => useContext(GraphActionsContext)!;

export const QUESTION_WIDTH = 300;
export const questionHeight = (q: DraftQuestion) => 84 + q.options.length * 34;

/** État d'affichage d'une carte : mise en valeur (test en vert, chemins en bleu), erreurs, repli. */
export interface NodeView {
  /** `current` : carte où l'on est dans le test ; `on` : sur le chemin ; `dim` : hors du chemin. */
  emphasis?: 'current' | 'on' | 'dim';
  color?: 'green' | 'blue';
  /** Réponses mises en valeur (choisies dans le test, ou réponse sélectionnée). */
  chosen?: string[];
  issues?: string[];
  collapsed?: boolean;
  hiddenCount?: number;
  /** Pendant un test : pas de boutons d'édition. */
  readOnly?: boolean;
}

export type QuestionNodeData = { question: DraftQuestion; number: number | null; view: NodeView };
export type EndNodeData = { end: DraftEnd; view: NodeView };
export type StartNodeData = { view: NodeView };
export type QuestionNodeType = Node<QuestionNodeData, 'question'>;
export type EndNodeType = Node<EndNodeData, 'pharmacist'>;
export type StartNodeType = Node<StartNodeData, 'start'>;

const handleStyle = { width: 10, height: 10, background: 'var(--mantine-color-night-6)', border: '2px solid white' };

const accent = (view: NodeView) => (view.color === 'blue' ? 'blue' : 'green');
/** Bordure et halo selon l'état : courant (épais), sur le chemin, ou sélection. */
const frame = (view: NodeView, selected: boolean, base: string) => {
  const c = accent(view);
  if (view.emphasis === 'current') return { border: `3px solid var(--mantine-color-${c}-6)`, boxShadow: `0 0 0 5px var(--mantine-color-${c}-2)` };
  if (view.emphasis === 'on') return { border: `2px solid var(--mantine-color-${c}-5)`, boxShadow: `0 0 0 3px var(--mantine-color-${c}-1)` };
  if (selected) return { border: '2px solid var(--mantine-color-night-6)', boxShadow: '0 0 0 3px var(--mantine-color-night-1)' };
  if (view.issues?.length) return { border: '2px solid var(--mantine-color-orange-5)', boxShadow: '0 1px 3px rgba(0,0,0,0.08)' };
  return { border: `2px solid ${base}`, boxShadow: '0 1px 3px rgba(0,0,0,0.08)' };
};
const fade = (view: NodeView) => ({ opacity: view.emphasis === 'dim' ? 0.35 : 1, transition: 'opacity 150ms, box-shadow 150ms' });

export function StartNode({ data }: NodeProps<StartNodeType>) {
  return (
    <Box px="md" py={8} style={{ borderRadius: 999, background: 'var(--mantine-color-night-7)', color: 'white', ...fade(data.view) }}>
      <Group gap={6} wrap="nowrap">
        <IconPlayerPlay size={14} />
        <Text size="sm" fw={600}>
          Début
        </Text>
      </Group>
      <Handle type="source" position={Position.Bottom} id="out" style={handleStyle} />
    </Box>
  );
}

export function PharmacistEndNode({ data, selected }: NodeProps<EndNodeType>) {
  const v = data.view;
  const lit = v.emphasis === 'current' || v.emphasis === 'on';
  return (
    <Box
      p="sm"
      style={{
        width: 240,
        borderRadius: 12,
        background: 'var(--mantine-color-red-0)',
        ...(lit ? frame(v, false, '') : { border: `2px solid var(--mantine-color-red-${selected ? 7 : 4})`, boxShadow: selected ? '0 0 0 3px var(--mantine-color-red-2)' : undefined }),
        ...fade(v),
      }}
    >
      <Handle type="target" position={Position.Left} id="in-left" style={{ ...handleStyle, background: 'var(--mantine-color-red-6)' }} />
      <Handle type="target" position={Position.Right} id="in-right" style={{ ...handleStyle, background: 'var(--mantine-color-red-6)' }} />
      <Group gap={6} wrap="nowrap" mb={4}>
        <IconStethoscope size={16} color="var(--mantine-color-red-7)" />
        <Text size="sm" fw={700} c="red.8">
          Orientation pharmacien
        </Text>
      </Group>
      <Text size="xs" c="red.9" lineClamp={3}>
        {data.end.message}
      </Text>
      <Text size="xs" c="red.7" mt={4} fs="italic">
        Parcours arrêté, sans analyse IA
      </Text>
    </Box>
  );
}

function AddMenu({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    // Le clic ne doit pas sélectionner la carte : on l'arrête autour du menu, pas sur le bouton (Mantine y pose son propre onClick).
    <Box className="nodrag" onClick={(e) => e.stopPropagation()} style={{ display: 'flex' }}>
      <Menu position="right-start" withinPortal shadow="md">
        <Menu.Target>
          <ActionIcon size="xs" radius="xl" variant="filled" aria-label={label} title={label}>
            <IconPlus size={12} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>{children}</Menu.Dropdown>
      </Menu>
    </Box>
  );
}

export function QuestionNode({ data, selected }: NodeProps<QuestionNodeType>) {
  const actions = useActions();
  const q = data.question;
  const v = data.view;
  const chosen = new Set(v.chosen ?? []);
  const c = accent(v);
  const others = hasOtherAnswers(q);
  const hasNext = others && q.next?.kind === 'question';

  return (
    <Box style={{ position: 'relative', width: QUESTION_WIDTH, borderRadius: 12, background: 'var(--mantine-color-body)', ...frame(v, selected, 'var(--app-border)'), ...fade(v) }}>
      <Handle type="target" position={Position.Top} id="in" style={handleStyle} />
      <Box p="sm" pb={6}>
        <Group gap={6} mb={4} wrap="nowrap">
          {data.number !== null && (
            <Badge size="xs" variant="filled" circle>
              {data.number}
            </Badge>
          )}
          <Badge size="xs" variant="light" color="gray" tt="none">
            {formatLabel[q.format].label}
          </Badge>
          {q.conditions.length > 0 && (
            <Tooltip label="Posée seulement si certaines réponses ont été données avant (conditions d’affichage)">
              <Badge size="xs" variant="light" color="orange" tt="none" leftSection={<IconFilter size={10} />}>
                Condition
              </Badge>
            </Tooltip>
          )}
          <Box style={{ flex: 1 }} />
          {v.issues?.length ? (
            <Tooltip
              multiline
              w={260}
              label={
                <List size="xs" spacing={2}>
                  {v.issues.map((i) => (
                    <List.Item key={i}>{i}</List.Item>
                  ))}
                </List>
              }
            >
              <Badge size="xs" variant="filled" color="orange" tt="none" leftSection={<IconAlertTriangle size={10} />}>
                {v.issues.length}
              </Badge>
            </Tooltip>
          ) : null}
          {hasNext && !v.readOnly && (
            <Tooltip label={v.collapsed ? `Déplier la suite (${v.hiddenCount ?? 0} carte${(v.hiddenCount ?? 0) > 1 ? 's' : ''} masquée${(v.hiddenCount ?? 0) > 1 ? 's' : ''})` : 'Replier la suite'}>
              <ActionIcon
                size="xs"
                variant={v.collapsed ? 'filled' : 'subtle'}
                color="gray"
                className="nodrag"
                aria-label={v.collapsed ? 'Déplier la suite' : 'Replier la suite'}
                onClick={(e) => {
                  e.stopPropagation();
                  actions.toggleCollapse(q.key);
                }}
              >
                {v.collapsed ? <IconChevronDown size={12} /> : <IconChevronUp size={12} />}
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
        <Text size="sm" fw={600} lineClamp={2} c={q.title.trim() ? undefined : 'dimmed'}>
          {q.title.trim() || 'Nouvelle question — cliquez pour la rédiger'}
        </Text>
      </Box>

      <Box>
        {q.options.map((o) => {
          const on = chosen.has(o.key);
          return (
            <Box
              key={o.key}
              px="sm"
              onClick={(e) => {
                if (v.readOnly) return;
                e.stopPropagation();
                actions.focusOption(q.key, o.key);
              }}
              style={{
                position: 'relative',
                height: 34,
                borderTop: '1px solid var(--app-border)',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                cursor: v.readOnly ? 'default' : 'pointer',
                background: on ? `var(--mantine-color-${c}-0)` : undefined,
                outline: on ? `2px solid var(--mantine-color-${c}-5)` : undefined,
                outlineOffset: -2,
                borderRadius: on ? 6 : 0,
              }}
            >
              <Text size="xs" style={{ flex: 1, minWidth: 0 }} truncate c={o.label.trim() ? (on ? `${c}.9` : undefined) : 'dimmed'} fw={on ? 700 : undefined}>
                {o.label.trim() || 'Réponse sans libellé'}
              </Text>
              {o.tagLabel.trim() && (
                <Badge size="xs" variant="light" color="sage" tt="none" maw={100}>
                  {o.tagLabel}
                </Badge>
              )}
              {o.action === 'continue' && !v.readOnly && (
                <AddMenu label="Ajouter une suite à cette réponse">
                  {q.format !== 'MULTIPLE' && <Menu.Item onClick={() => actions.addQuestionAfter(q.key, o.key)}>Nouvelle question pour cette réponse</Menu.Item>}
                  <Menu.Item color="red" onClick={() => actions.addEndAfter(q.key, o.key)}>
                    Orientation pharmacien (arrêt du parcours)
                  </Menu.Item>
                </AddMenu>
              )}
              <Handle type="source" position={Position.Left} id={`optL:${o.key}`} style={{ ...handleStyle, left: -6 }} />
              <Handle type="source" position={Position.Right} id={`opt:${o.key}`} style={{ ...handleStyle, right: -6 }} />
            </Box>
          );
        })}
      </Box>

      {/* Bas de la carte : la flèche « quelle que soit la réponse » part du milieu. */}
      <Box h={12} style={{ borderTop: '1px solid var(--app-border)', background: 'var(--app-surface-2)', borderRadius: '0 0 10px 10px', position: 'relative' }}>
        {others && <Handle type="source" position={Position.Bottom} id="next" style={handleStyle} />}
      </Box>

      {v.collapsed && (
        <Badge size="sm" variant="filled" color="gray" tt="none" style={{ position: 'absolute', left: '50%', bottom: -30, transform: 'translateX(-50%)' }}>
          {v.hiddenCount ?? 0} carte{(v.hiddenCount ?? 0) > 1 ? 's' : ''} repliée{(v.hiddenCount ?? 0) > 1 ? 's' : ''}
        </Badge>
      )}

      {/* Rond + toujours présent sous la carte : question suivante pour toutes les réponses,
          insérée avant la suite existante s'il y en a une. */}
      {others && !v.readOnly && !v.collapsed && (
        <Tooltip label={hasNext ? 'Insérer une question à la suite' : 'Question suivante (toutes les réponses)'} openDelay={300}>
          <ActionIcon
            className="nodrag"
            radius="xl"
            size={26}
            variant="filled"
            aria-label="Question suivante"
            onClick={(e) => {
              e.stopPropagation();
              actions.addQuestionAfter(q.key, null);
            }}
            style={{ position: 'absolute', left: '50%', bottom: -40, transform: 'translateX(-50%)', border: '2px solid white', zIndex: 1001 }}
          >
            <IconPlus size={14} />
          </ActionIcon>
        </Tooltip>
      )}
    </Box>
  );
}

export const nodeTypes = { start: StartNode, question: QuestionNode, pharmacist: PharmacistEndNode };
