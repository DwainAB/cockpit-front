import { Anchor, Group, Progress, SimpleGrid, Table, Text } from '@mantine/core';
import { IconChartBar, IconSparkles, IconStethoscope, IconTrophy } from '@tabler/icons-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { diagnoskinApi, type ActivityPeriod } from '@/api/diagnoskin';
import { DeltaHint, DiagnoskinState, PeriodControl } from '@/components/diagnoskin/shared';
import { EmptyState, PageHeader, SectionCard, StatCard } from '@/components/ui';
import { paths } from '@/core';
import { useRemote } from '@/hooks/useRemote';

/** Analyses : classement des pharmacies par nombre d'analyses sur la période. */
export default function DiagnoskinAnalyticsPage() {
  const [period, setPeriod] = useState<ActivityPeriod>('7d');
  const stats = useRemote(() => diagnoskinApi.globalStats(period), [period]);
  const ranking = useRemote(() => diagnoskinApi.ranking(period), [period]);
  const max = Math.max(1, ...(ranking.data ?? []).map((p) => p.analysesCount));

  return (
    <>
      <PageHeader title="Analyses" description="Activité des bornes Diagnoskin, pharmacie par pharmacie." actions={<PeriodControl value={period} onChange={setPeriod} />} />

      {stats.data && (
        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md" mb="md">
          <StatCard label="Analyses" value={stats.data.analysesCount} icon={<IconStethoscope size={17} />} hint={<DeltaHint delta={stats.data.analysesDelta} />} />
          <StatCard
            label="Recommandations délivrées"
            value={stats.data.productsRecommendedCount}
            icon={<IconSparkles size={17} />}
            tone="sage"
            hint={<DeltaHint delta={stats.data.productsRecommendedDelta} />}
          />
          <StatCard label="Pharmacie la plus active" value={<Text fz={20} fw={700} truncate>{stats.data.topPharmacy?.name ?? '—'}</Text>} icon={<IconTrophy size={17} />} tone="orange" />
        </SimpleGrid>
      )}

      <SectionCard title="Classement des pharmacies" icon={<IconChartBar size={18} />}>
        {!ranking.data ? (
          <DiagnoskinState loading={ranking.loading} error={ranking.error} onRetry={ranking.reload} />
        ) : ranking.data.length === 0 ? (
          <EmptyState compact title="Aucune pharmacie" description="Les pharmacies créées apparaîtront ici." />
        ) : (
          <Table.ScrollContainer minWidth={560}>
            <Table verticalSpacing="sm" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th w={40}>#</Table.Th>
                  <Table.Th>Pharmacie</Table.Th>
                  <Table.Th w="35%">Analyses</Table.Th>
                  <Table.Th w={150} ta="right">
                    Produits recommandés
                  </Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {ranking.data.map((p, i) => (
                  <Table.Tr key={p.id}>
                    <Table.Td>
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
                    <Table.Td>
                      <Group gap="sm" wrap="nowrap">
                        <Progress value={(p.analysesCount / max) * 100} color="night" size="sm" style={{ flex: 1 }} />
                        <Text size="sm" fw={600} w={40} ta="right">
                          {p.analysesCount}
                        </Text>
                      </Group>
                    </Table.Td>
                    <Table.Td ta="right">
                      <Text size="sm">{p.productsRecommendedCount}</Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </SectionCard>
    </>
  );
}
