import { Anchor, Badge, Button, Card, Group, SimpleGrid, Stack, Switch, Text, Title } from '@mantine/core';
import { IconFlame, IconPlus, IconSparkles } from '@tabler/icons-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { diagnoskinApi, type QuestionnaireSection, type QuestionnaireSummary } from '@/api/diagnoskin';
import { DesignWithAiModal } from '@/components/diagnoskin/DesignWithAiModal';
import { DiagnoskinState, sectionLabel } from '@/components/diagnoskin/shared';
import { EmptyState, PageHeader } from '@/components/ui';
import { paths } from '@/core';
import { useRemote } from '@/hooks/useRemote';
import { notifySuccess } from '@/lib/notify';

const duration = (seconds: number) => (seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`);

/** Questionnaires (protocoles) proposés sur les bornes, par section. */
export default function QuestionnairesPage() {
  const { data, loading, error, reload } = useRemote(() => diagnoskinApi.questionnaires(), []);
  const [toggling, setToggling] = useState<string | null>(null);
  const [designing, setDesigning] = useState(false);

  const toggle = async (q: QuestionnaireSummary) => {
    setToggling(q.id);
    try {
      await diagnoskinApi.setQuestionnaireActive(q.id, !q.isActive);
      notifySuccess(q.isActive ? 'Questionnaire désactivé' : 'Questionnaire activé');
      reload();
    } catch {
      // Erreur déjà signalée par une notification.
    } finally {
      setToggling(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Questionnaires"
        description="Parcours posés aux patients sur la borne : questions, choix de réponse, sauts et conditions."
        actions={
          <>
            <Button variant="default" leftSection={<IconPlus size={16} />} component={Link} to={paths.newQuestionnaire()}>
              Nouveau questionnaire
            </Button>
            <Button leftSection={<IconSparkles size={16} />} onClick={() => setDesigning(true)}>
              Concevoir avec l’IA
            </Button>
          </>
        }
      />

      {!data ? (
        <DiagnoskinState loading={loading} error={error} onRetry={reload} />
      ) : data.length === 0 ? (
        <EmptyState title="Aucun questionnaire" description="Créez le premier parcours proposé sur les bornes." />
      ) : (
        <Stack gap="xl">
          {(Object.keys(sectionLabel) as QuestionnaireSection[]).map((section) => {
            const list = data.filter((q) => q.section === section);
            if (!list.length) return null;
            return (
              <div key={section}>
                <Title order={4} mb="sm">
                  {sectionLabel[section]} · {list.length}
                </Title>
                <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
                  {list.map((q) => (
                    <Card key={q.id} padding="md" style={q.isActive ? undefined : { opacity: 0.65 }}>
                      <Group justify="space-between" align="flex-start" wrap="nowrap" mb={6}>
                        <Anchor component={Link} to={paths.questionnaire(q.id)} fw={700} c="var(--mantine-color-text)" lineClamp={2}>
                          {q.name}
                        </Anchor>
                        <Switch size="sm" checked={q.isActive} disabled={toggling === q.id} onChange={() => toggle(q)} aria-label={q.isActive ? 'Désactiver' : 'Activer'} />
                      </Group>
                      <Group gap={6} mb="xs">
                        <Badge size="sm" variant="light" color={q.isGlobal ? 'night' : 'gray'} tt="none">
                          {q.isGlobal ? 'Global' : 'Propre à une pharmacie'}
                        </Badge>
                        {q.isPopular && (
                          <Badge size="sm" variant="light" color="orange" tt="none" leftSection={<IconFlame size={12} />}>
                            Le plus réalisé
                          </Badge>
                        )}
                      </Group>
                      {q.description && (
                        <Text size="sm" c="dimmed" lineClamp={2} mb="xs">
                          {q.description}
                        </Text>
                      )}
                      {q.tags.length > 0 && (
                        <Group gap={4} mb="xs">
                          {q.tags.map((t) => (
                            <Badge key={t} size="xs" variant="outline" color="gray" tt="none">
                              {t}
                            </Badge>
                          ))}
                        </Group>
                      )}
                      <Text size="xs" c="dimmed" mt="auto">
                        {q.questionsCount} question{q.questionsCount > 1 ? 's' : ''} · ~{duration(q.estimatedDurationSeconds)} · {q.completionsCount} réalisé
                        {q.completionsCount > 1 ? 's' : ''}
                      </Text>
                    </Card>
                  ))}
                </SimpleGrid>
              </div>
            );
          })}
        </Stack>
      )}
      <DesignWithAiModal opened={designing} onClose={() => setDesigning(false)} />
    </>
  );
}
