import { ActionIcon, Alert, Badge, Button, Card, CloseButton, Group, SegmentedControl, SimpleGrid, Stack, Text, Textarea, TextInput, Tooltip } from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconCopy, IconInfoCircle, IconPlus, IconStethoscope, IconTrash } from '@tabler/icons-react';
import type { AnswerFormat } from '@/api/diagnoskin';
import { ConditionsEditor } from './ConditionsEditor';
import { emptyOption, formatLabel, questionName, type Draft, type DraftEnd, type DraftOption, type DraftQuestion } from './questionnaireDraft';

interface QuestionProps {
  draft: Draft;
  question: DraftQuestion;
  /** Questions posées avant celle-ci sur au moins un parcours, dans l'ordre : les seules utilisables en condition. */
  earlier: DraftQuestion[];
  onChange: (q: DraftQuestion) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
}

/** Où mène une réponse, en clair (la flèche se règle sur le graphe). */
const destination = (draft: Draft, q: DraftQuestion, o: DraftOption) => {
  if (o.action === 'end') return { label: 'Orientation pharmacien', color: 'red' };
  if (o.action === 'jump') {
    const target = draft.questions.find((x) => x.key === o.jumpTo);
    return { label: `→ ${target ? questionName(target) : 'question supprimée'}`, color: 'night' };
  }
  if (!q.next || q.next.kind === 'complete') return { label: 'Fin du parcours', color: 'teal' };
  const next = q.next;
  const target = draft.questions.find((x) => x.key === next.key);
  return { label: `→ ${target ? questionName(target) : 'question supprimée'}`, color: 'gray' };
};

/** Panneau de la carte sélectionnée : intitulé, format, réponses et tags, conditions d'affichage. */
export function QuestionEditor({ draft, question: q, earlier, onChange, onDuplicate, onDelete, onClose }: QuestionProps) {
  const setOption = (key: string, patch: Partial<DraftOption>) => onChange({ ...q, options: q.options.map((o) => (o.key === key ? { ...o, ...patch } : o)) });
  const moveOption = (i: number, by: -1 | 1) => {
    const options = [...q.options];
    [options[i], options[i + by]] = [options[i + by], options[i]];
    onChange({ ...q, options });
  };
  /** Passer en choix multiple retire les flèches propres à une réponse vers une question (règle du choix multiple). */
  const setFormat = (format: AnswerFormat) =>
    onChange({
      ...q,
      format,
      options: format === 'MULTIPLE' ? q.options.map((o) => (o.action === 'jump' ? { ...o, action: 'continue' as const, jumpTo: null } : o)) : q.options,
    });

  return (
    <Card padding="md" withBorder h="100%" style={{ overflowY: 'auto' }}>
      <Group justify="space-between" mb="sm" wrap="nowrap">
        <Text fw={700}>Question</Text>
        <Group gap={4} wrap="nowrap">
          <Tooltip label="Dupliquer">
            <ActionIcon variant="subtle" color="gray" onClick={onDuplicate} aria-label="Dupliquer">
              <IconCopy size={16} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Supprimer la question">
            <ActionIcon variant="subtle" color="red" onClick={onDelete} aria-label="Supprimer">
              <IconTrash size={16} />
            </ActionIcon>
          </Tooltip>
          <CloseButton onClick={onClose} aria-label="Fermer" />
        </Group>
      </Group>

      <Stack gap="md">
        <Textarea
          label="Intitulé posé au patient"
          description="Court et empathique."
          placeholder="Comment décririez-vous votre peau ?"
          autosize
          minRows={2}
          value={q.title}
          onChange={(e) => onChange({ ...q, title: e.currentTarget.value })}
        />

        <div>
          <Text size="sm" fw={500} mb={4}>
            Format de réponse
          </Text>
          <SegmentedControl
            fullWidth
            size="xs"
            value={q.format}
            onChange={(v) => setFormat(v as AnswerFormat)}
            data={(Object.keys(formatLabel) as AnswerFormat[]).map((f) => ({ value: f, label: formatLabel[f].label }))}
          />
          <Text size="xs" c="dimmed" mt={4}>
            {formatLabel[q.format].description}
            {q.format === 'SCALE' && ' · les réponses sont les niveaux, du plus faible au plus fort.'}
            {q.format === 'MULTIPLE' && ' · une réponse peut orienter vers le pharmacien ; la suite passe par « quelle que soit la réponse ».'}
          </Text>
        </div>

        <div>
          <Text size="sm" fw={500} mb={4}>
            Réponses ({q.options.length})
          </Text>
          <Text size="xs" c="dimmed" mb="xs">
            Pour choisir où mène une réponse, tirez une flèche depuis sa poignée sur le graphe.
          </Text>
          <Stack gap="xs">
            {q.options.map((o, i) => {
              const dest = destination(draft, q, o);
              return (
                <Card key={o.key} withBorder padding="xs" bg="var(--app-surface-2)">
                  <Group gap={4} wrap="nowrap" align="flex-start">
                    <Stack gap={0}>
                      <ActionIcon size="xs" variant="subtle" color="gray" disabled={i === 0} onClick={() => moveOption(i, -1)} aria-label="Monter">
                        <IconArrowUp size={12} />
                      </ActionIcon>
                      <ActionIcon size="xs" variant="subtle" color="gray" disabled={i === q.options.length - 1} onClick={() => moveOption(i, 1)} aria-label="Descendre">
                        <IconArrowDown size={12} />
                      </ActionIcon>
                    </Stack>
                    <Stack gap={6} style={{ flex: 1, minWidth: 0 }}>
                      <TextInput size="xs" placeholder={`Réponse ${i + 1}`} value={o.label} onChange={(e) => setOption(o.key, { label: e.currentTarget.value })} />
                      <SimpleGrid cols={2} spacing={6}>
                        <TextInput size="xs" placeholder="Tag d’orientation" value={o.tagLabel} onChange={(e) => setOption(o.key, { tagLabel: e.currentTarget.value })} />
                        <TextInput size="xs" placeholder="Icône (water_drop)" value={o.tagIcon} onChange={(e) => setOption(o.key, { tagIcon: e.currentTarget.value })} />
                      </SimpleGrid>
                      <Badge size="xs" variant="light" color={dest.color} tt="none" maw="100%">
                        {dest.label}
                      </Badge>
                    </Stack>
                    <ActionIcon
                      size="sm"
                      variant="subtle"
                      color="red"
                      disabled={q.options.length <= 1}
                      onClick={() => onChange({ ...q, options: q.options.filter((x) => x.key !== o.key) })}
                      aria-label="Supprimer la réponse"
                    >
                      <IconTrash size={14} />
                    </ActionIcon>
                  </Group>
                </Card>
              );
            })}
            <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => onChange({ ...q, options: [...q.options, emptyOption()] })}>
              Ajouter une réponse
            </Button>
          </Stack>
        </div>

        <div>
          <ConditionsEditor questions={[...earlier, q]} index={earlier.length} conditions={q.conditions} onChange={(conditions) => onChange({ ...q, conditions })} />
          <Alert color="gray" variant="light" icon={<IconInfoCircle size={16} />} p="xs" mt="xs">
            <Text size="xs">
              Les flèches suffisent en général. La condition sert quand une question est commune à plusieurs branches mais ne concerne que certaines réponses données plus tôt.
            </Text>
          </Alert>
        </div>
      </Stack>
    </Card>
  );
}

interface EndProps {
  end: DraftEnd;
  /** Nombre de réponses qui mènent à cette carte. */
  uses: number;
  onChange: (e: DraftEnd) => void;
  onDelete: () => void;
  onClose: () => void;
}

/** Panneau d'une carte « orientation pharmacien ». */
export function EndEditor({ end, uses, onChange, onDelete, onClose }: EndProps) {
  return (
    <Card padding="md" withBorder h="100%">
      <Group justify="space-between" mb="sm" wrap="nowrap">
        <Group gap={6}>
          <IconStethoscope size={18} color="var(--mantine-color-red-7)" />
          <Text fw={700}>Orientation pharmacien</Text>
        </Group>
        <Group gap={4} wrap="nowrap">
          <Tooltip label="Supprimer la carte">
            <ActionIcon variant="subtle" color="red" onClick={onDelete} aria-label="Supprimer">
              <IconTrash size={16} />
            </ActionIcon>
          </Tooltip>
          <CloseButton onClick={onClose} aria-label="Fermer" />
        </Group>
      </Group>
      <Stack gap="md">
        <Text size="sm" c="dimmed">
          Le parcours s’arrête ici : la borne affiche ce message, sans récap ni analyse IA. {uses} réponse{uses > 1 ? 's mènent' : ' mène'} à cette carte.
        </Text>
        <Textarea label="Message affiché au patient" autosize minRows={3} value={end.message} onChange={(e) => onChange({ ...end, message: e.currentTarget.value })} />
        <TextInput label="Icône" description="Nom Material Symbols" value={end.icon} onChange={(e) => onChange({ ...end, icon: e.currentTarget.value })} />
      </Stack>
    </Card>
  );
}
