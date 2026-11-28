import { Anchor, Button, Grid, Group, SimpleGrid, Stack, Table, Text } from '@mantine/core';
import { IconBrain, IconClipboardList, IconPill, IconSparkles, IconSpeakerphone, IconStethoscope, IconTrophy } from '@tabler/icons-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { diagnoskinApi, type ActivityPeriod } from '@/api/diagnoskin';
import { DeltaHint, DiagnoskinState, PeriodControl, periodLabel } from '@/components/diagnoskin/shared';
import { MemoryList } from '@/components/domain/MemoryList';
import { AgentStack, PageHeader, SectionCard, StatCard } from '@/components/ui';
import { paths } from '@/core';
import { useProject } from '@/hooks/useProject';
import { useRemote } from '@/hooks/useRemote';

/** Accueil du projet Diagnoskin : activité de toutes les pharmacies (comme l'accueil du dashboard admin). */
export default function DiagnoskinHomePage() {
  const project = useProject()!;
  const [period, setPeriod] = useState<ActivityPeriod>('today');
  const stats = useRemote(() => diagnoskinApi.globalStats(period), [period]);
  const ranking = useRemote(() => diagnoskinApi.ranking(period), [period]);
  const questionnaires = useRemote(() => diagnoskinApi.questionnaires(), []);
  const s = stats.data;
  const activeQuestionnaires = questionnaires.data?.filter((q) => q.isActive).length;

  return (
    <>
      <PageHeader
        title={project.name}
        description={project.summary}
        actions={
          <>
            <AgentStack agentIds={project.agentIds} max={5} />
            <Button variant="default" leftSection={<IconSpeakerphone size={16} />} component={Link} to={paths.communication(project.id)}>
              Communication
            </Button>
          </>
        }
      />

      <Group justify="space-between" mb="sm">
        <Text size="sm" c="dimmed">
          Activité de toutes les pharmacies · {periodLabel[period].toLowerCase()}
        </Text>
        <PeriodControl value={period} onChange={setPeriod} />
      </Group>

      {s ? (
        <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }} spacing="md" mb="md">
          <StatCard label="Analyses" value={s.analysesCount} icon={<IconStethoscope size={17} />} hint={<DeltaHint delta={s.analysesDelta} />} to={paths.analytics()} />
          <StatCard
            label="Recommandations délivrées"
            value={s.productsRecommendedCount}
            icon={<IconSparkles size={17} />}
            tone="sage"
            hint={<DeltaHint delta={s.productsRecommendedDelta} />}
          />
          <StatCard
            label="Pharmacie la plus active"
            value={<Text fz={20} fw={700} truncate>{s.topPharmacy?.name ?? '—'}</Text>}
            icon={<IconTrophy size={17} />}
            tone="orange"
            hint={s.topPharmacy ? `${s.topPharmacy.analysesCount} analyse${s.topPharmacy.analysesCount > 1 ? 's' : ''}` : 'Aucune analyse sur la période'}
            to={s.topPharmacy ? paths.pharmacy(s.topPharmacy.id) : undefined}
          />
          <StatCard
            label="Questionnaires actifs"
            value={activeQuestionnaires ?? '…'}
            icon={<IconClipboardList size={17} />}
            tone="blue"
            hint={questionnaires.data ? `${questionnaires.data.length} au total` : undefined}
            to={paths.questionnaires()}
          />
        </SimpleGrid>
      ) : (
        <Stack mb="md">
          <DiagnoskinState loading={stats.loading} error={stats.error} onRetry={stats.reload} />
        </Stack>
      )}

      <Grid gutter="md">
        <Grid.Col span={{ base: 12, md: 7 }}>
          <SectionCard
            title="Pharmacies les plus actives"
            icon={<IconPill size={18} />}
            action={
              <Anchor component={Link} to={paths.analytics()} size="sm">
                Toutes les analyses
              </Anchor>
            }
          >
            {!ranking.data ? (
              <DiagnoskinState loading={ranking.loading} error={ranking.error} onRetry={ranking.reload} />
            ) : ranking.data.length === 0 ? (
              <Text size="sm" c="dimmed">
                Aucune pharmacie pour l’instant.
              </Text>
            ) : (
              <Table verticalSpacing="xs">
                <Table.Tbody>
                  {ranking.data.slice(0, 5).map((p, i) => (
                    <Table.Tr key={p.id}>
                      <Table.Td w={28}>
                        <Text size="sm" c="dimmed" fw={600}>
                          {i + 1}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Anchor component={Link} to={paths.pharmacy(p.id)} size="sm" fw={600}>
                          {p.name}
                        </Anchor>
                        {p.city && (
                          <Text size="xs" c="dimmed">
                            {p.city}
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td ta="right">
                        <Text size="sm" fw={600}>
                          {p.analysesCount} analyse{p.analysesCount > 1 ? 's' : ''}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {p.productsRecommendedCount} produit{p.productsRecommendedCount > 1 ? 's' : ''} recommandé{p.productsRecommendedCount > 1 ? 's' : ''}
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            )}
          </SectionCard>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 5 }}>
          <SectionCard title="Mémoire du projet" icon={<IconBrain size={18} />}>
            <MemoryList notes={project.memory.slice(0, 5)} />
          </SectionCard>
        </Grid.Col>
      </Grid>
    </>
  );
}
