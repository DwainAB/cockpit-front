import { ActionIcon, Badge, Button, Card, Checkbox, Divider, Group, Select, Stack, Text, Tooltip } from '@mantine/core';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { Fragment } from 'react';
import type { DraftQuestion } from './questionnaireDraft';

interface Props {
  questions: DraftQuestion[];
  index: number;
  conditions: string[][];
  onChange: (conditions: string[][]) => void;
}

const questionName = (q: DraftQuestion, i: number) => `${i + 1}. ${q.title.trim() || 'Sans intitulé'}`;

/**
 * Conditions d'affichage en groupes : dans un groupe, l'une des options cochées suffit (« OU ») ;
 * tous les groupes doivent être remplis (« ET »). Seules les questions précédentes sont proposées.
 */
export function ConditionsEditor({ questions, index, conditions, onChange }: Props) {
  const earlier = questions.slice(0, index);
  const setGroup = (g: number, keys: string[]) => onChange(conditions.map((x, i) => (i === g ? keys : x)).filter((x, i) => x.length || i !== g));
  const toggle = (g: number, key: string) => setGroup(g, conditions[g].includes(key) ? conditions[g].filter((k) => k !== key) : [...conditions[g], key]);
  /** Échelle : coche les niveaux à partir de celui choisi, sans toucher aux autres questions du groupe. */
  const fromLevel = (g: number, q: DraftQuestion, level: number) => {
    const own = new Set(q.options.map((o) => o.key));
    setGroup(g, [...conditions[g].filter((k) => !own.has(k)), ...q.options.slice(level).map((o) => o.key)]);
  };

  return (
    <div>
      <Group gap="xs" mb={4}>
        <Text size="sm" fw={500}>
          Condition d’affichage
        </Text>
        <Badge size="sm" variant="light" color={conditions.length ? 'night' : 'gray'} tt="none">
          {conditions.length ? `${conditions.length} groupe${conditions.length > 1 ? 's' : ''}` : 'Toujours posée'}
        </Badge>
      </Group>
      <Text size="xs" c="dimmed" mb="xs">
        Dans un groupe, l’une des réponses cochées suffit (OU). Avec plusieurs groupes, chacun doit être rempli (ET).
      </Text>

      {earlier.length === 0 ? (
        <Text size="sm" c="dimmed" fs="italic">
          Première question : toujours posée.
        </Text>
      ) : (
        <Stack gap="xs">
          {conditions.map((group, g) => (
            <Fragment key={g}>
              {g > 0 && (
                <Divider
                  label={
                    <Text size="xs" fw={700} c="night">
                      ET
                    </Text>
                  }
                />
              )}
              <Card withBorder padding="sm">
                <Group justify="space-between" mb="xs">
                  <Text size="xs" fw={700} tt="uppercase" c="dimmed">
                    Groupe {g + 1} · l’une de ces réponses
                  </Text>
                  <Tooltip label="Retirer le groupe">
                    <ActionIcon size="sm" variant="subtle" color="red" onClick={() => onChange(conditions.filter((_, i) => i !== g))} aria-label="Retirer le groupe">
                      <IconTrash size={14} />
                    </ActionIcon>
                  </Tooltip>
                </Group>
                <Stack gap="xs">
                  {earlier.map((q, qi) => (
                    <div key={q.key}>
                      <Group gap="xs" mb={4} wrap="nowrap">
                        <Text size="xs" fw={600} c="dimmed" lineClamp={1} style={{ flex: 1 }}>
                          {questionName(q, qi)}
                        </Text>
                        {q.format === 'SCALE' && q.options.length > 1 && (
                          <Select
                            size="xs"
                            w={150}
                            placeholder="À partir de…"
                            value={null}
                            onChange={(v) => v !== null && fromLevel(g, q, Number(v))}
                            data={q.options.map((o, oi) => ({ value: String(oi), label: `≥ ${o.label || `niveau ${oi + 1}`}` }))}
                            aria-label="Cocher les niveaux à partir de"
                          />
                        )}
                      </Group>
                      <Group gap="md">
                        {q.options.length === 0 ? (
                          <Text size="xs" c="dimmed" fs="italic">
                            Aucune option
                          </Text>
                        ) : (
                          q.options.map((o, oi) => (
                            <Checkbox key={o.key} size="xs" label={o.label || `Réponse ${oi + 1}`} checked={group.includes(o.key)} onChange={() => toggle(g, o.key)} />
                          ))
                        )}
                      </Group>
                    </div>
                  ))}
                </Stack>
              </Card>
            </Fragment>
          ))}
          <Button variant="subtle" size="xs" leftSection={<IconPlus size={14} />} onClick={() => onChange([...conditions, []])} style={{ alignSelf: 'flex-start' }}>
            {conditions.length ? 'Ajouter une condition (ET)' : 'Ajouter une condition'}
          </Button>
        </Stack>
      )}
    </div>
  );
}
