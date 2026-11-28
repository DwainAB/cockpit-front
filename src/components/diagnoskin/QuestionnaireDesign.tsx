import { Alert, Anchor, Badge, Button, Card, Group, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconArrowForward, IconCheck, IconClipboardList, IconEye, IconPencil, IconPlayerStop, IconSparkles } from '@tabler/icons-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '@/api';
import { isMock } from '@/api/connection';
import { type Conversation, paths, type QuestionnaireSpec } from '@/core';
import { notifySuccess } from '@/lib/notify';
import { formatLabel } from './questionnaireDraft';
import { sectionLabel } from './shared';

/** Aperçu de la dernière version proposée par l'agent, à côté de la discussion. */
export function QuestionnaireDesignPanel({ conv }: { conv: Conversation }) {
  const design = conv.questionnaire!;
  if (!design.spec)
    return (
      <Text size="sm" c="dimmed">
        Le questionnaire apparaîtra ici dès que l’agent proposera une version complète. Décrivez-lui le sujet, le public et ce que la borne doit recommander.
      </Text>
    );
  return <SpecPreview spec={design.spec} version={design.version} />;
}

function SpecPreview({ spec, version }: { spec: QuestionnaireSpec; version: number }) {
  const number = new Map(spec.questions.map((q, i) => [q.id, i + 1]));
  const optionName = new Map(spec.questions.flatMap((q, i) => q.options.map((o) => [o.id, `Q${i + 1} · ${o.label}`] as const)));
  return (
    <Stack gap="sm">
      <div>
        <Group gap={6} mb={4}>
          <Badge size="sm" variant="light" color="night" tt="none">
            Version {version}
          </Badge>
          <Badge size="sm" variant="light" color="gray" tt="none">
            {sectionLabel[spec.section]}
          </Badge>
        </Group>
        <Text fw={700}>{spec.name}</Text>
        {spec.description && (
          <Text size="xs" c="dimmed">
            {spec.description}
          </Text>
        )}
        <Group gap={4} mt={4}>
          {spec.tags.map((t) => (
            <Badge key={t} size="xs" variant="outline" color="gray" tt="none">
              {t}
            </Badge>
          ))}
        </Group>
        <Text size="xs" c="dimmed" mt={4}>
          {spec.questions.length} questions · ~{Math.max(1, Math.round((spec.questions.length * 5) / 60))} min
        </Text>
      </div>
      {spec.questions.map((q, i) => (
        <Card key={q.id} padding="sm" withBorder>
          <Group gap="xs" wrap="nowrap" align="flex-start" mb={6}>
            <ThemeIcon variant="light" color="night" radius="xl" size={20}>
              <Text fz={10} fw={700}>
                {i + 1}
              </Text>
            </ThemeIcon>
            <Text size="sm" fw={600} style={{ flex: 1 }}>
              {q.title}
            </Text>
          </Group>
          <Text size="xs" c="dimmed" mb={4}>
            {formatLabel[q.format].label}
          </Text>
          {q.showIf?.length ? (
            <Group gap={4} mb={4} wrap="nowrap" align="flex-start">
              <IconEye size={12} style={{ flexShrink: 0, marginTop: 2 }} />
              <Text fz={11} c="dimmed">
                Si {q.showIf.map((g) => g.map((id) => optionName.get(id) ?? id).join(' ou ')).map((g) => (q.showIf!.length > 1 ? `(${g})` : g)).join(' et ')}
              </Text>
            </Group>
          ) : null}
          <Stack gap={2}>
            {q.options.map((o) => (
              <Group key={o.id} gap={4} wrap="nowrap">
                <Text size="xs" style={{ flex: 1 }}>
                  · {o.label}
                </Text>
                {o.tag && (
                  <Badge size="xs" variant="light" color="sage" tt="none">
                    {o.tag}
                  </Badge>
                )}
                {o.goto && (
                  <Badge size="xs" variant="light" color="blue" tt="none" leftSection={<IconArrowForward size={10} />}>
                    Q{number.get(o.goto)}
                  </Badge>
                )}
                {o.end && (
                  <Badge size="xs" variant="light" color="orange" tt="none" leftSection={<IconPlayerStop size={10} />} title={o.end}>
                    Fin
                  </Badge>
                )}
              </Group>
            ))}
          </Stack>
        </Card>
      ))}
    </Stack>
  );
}

/** Sous la discussion : créer le questionnaire dans Diagnoskin, ou l'ouvrir dans l'éditeur pour le retoucher. */
export function QuestionnaireDesignBar({ conv }: { conv: Conversation }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const design = conv.questionnaire;
  if (!design) return null;

  if (design.created)
    return (
      <Alert color="sage" variant="light" icon={<IconCheck size={16} />} mx="md" mb="xs" p="xs">
        <Text size="xs">
          Questionnaire créé dans Diagnoskin (inactif) :{' '}
          <Anchor component={Link} to={paths.questionnaire(design.created.id)} size="xs">
            {design.created.name}
          </Anchor>
          . Relisez-le puis activez-le depuis la liste.
        </Text>
      </Alert>
    );

  if (!design.spec)
    return (
      <Group gap="xs" mx="md" mb="xs">
        <IconSparkles size={14} color="var(--mantine-color-dimmed)" />
        <Text size="xs" c="dimmed">
          Conception d’un questionnaire Diagnoskin : la version complète apparaîtra à droite.
        </Text>
      </Group>
    );

  const create = async () => {
    setBusy(true);
    try {
      const created = await api.conversations.createQuestionnaire(conv.id);
      notifySuccess('Questionnaire créé', `« ${created.name} » est inactif : relisez-le puis activez-le.`);
      navigate(paths.questionnaire(created.id));
    } catch {
      // Erreur déjà signalée par une notification.
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card withBorder padding="xs" mx="md" mb="xs" bg="var(--app-surface-2)">
      <Group justify="space-between" gap="xs" wrap="wrap">
        <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
          <IconClipboardList size={16} />
          <Text size="xs" truncate>
            <b>{design.spec.name}</b> · version {design.version} · {design.spec.questions.length} questions
          </Text>
        </Group>
        <Group gap="xs">
          <Button size="compact-xs" variant="default" leftSection={<IconPencil size={12} />} component={Link} to={`${paths.newQuestionnaire()}?discussion=${conv.id}`}>
            Retoucher dans l’éditeur
          </Button>
          <Button size="compact-xs" leftSection={<IconCheck size={12} />} loading={busy} disabled={isMock()} onClick={create}>
            Créer dans Diagnoskin
          </Button>
        </Group>
      </Group>
    </Card>
  );
}
