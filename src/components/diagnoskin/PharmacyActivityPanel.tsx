import { AreaChart } from '@mantine/charts';
import { SimpleGrid, Stack, Text } from '@mantine/core';
import { IconClipboardList, IconMoodSmile, IconSparkles, IconStethoscope } from '@tabler/icons-react';
import { useState } from 'react';
import { diagnoskinApi, type ActivityPeriod } from '@/api/diagnoskin';
import { SectionCard, StatCard } from '@/components/ui';
import { useRemote } from '@/hooks/useRemote';
import { DeltaHint, DiagnoskinState, PeriodControl } from './shared';

/** Activité de la borne d'une pharmacie : analyses, recommandations, satisfaction et courbe des analyses. */
export function PharmacyActivityPanel({ pharmacyId }: { pharmacyId: string }) {
  const [period, setPeriod] = useState<ActivityPeriod>('7d');
  const stats = useRemote(() => diagnoskinApi.pharmacyStats(pharmacyId, period), [pharmacyId, period]);
  const chart = useRemote(() => diagnoskinApi.pharmacyChart(pharmacyId, period), [pharmacyId, period]);
  const s = stats.data;

  return (
    <Stack gap="md">
      <PeriodControl value={period} onChange={setPeriod} />
      {!s ? (
        <DiagnoskinState loading={stats.loading} error={stats.error} onRetry={stats.reload} />
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }} spacing="md">
          <StatCard label="Analyses" value={s.analysesCount} icon={<IconStethoscope size={17} />} hint={<DeltaHint delta={s.analysesDelta} />} />
          <StatCard label="Produits recommandés" value={s.productsRecommendedCount} icon={<IconSparkles size={17} />} tone="sage" hint={<DeltaHint delta={s.productsRecommendedDelta} />} />
          <StatCard
            label="Satisfaction"
            value={s.satisfactionPercent !== null ? `${s.satisfactionPercent} %` : '—'}
            icon={<IconMoodSmile size={17} />}
            tone="orange"
            hint={s.ratingsCount ? `${s.ratingsCount} avis${s.satisfactionAverage !== null ? ` · ${s.satisfactionAverage.toFixed(1)}/5` : ''}` : 'Aucun avis sur la période'}
          />
          <StatCard
            label="Questionnaire le plus utilisé"
            value={<Text fz={18} fw={700} lineClamp={2}>{s.topQuestionnaire?.name ?? '—'}</Text>}
            icon={<IconClipboardList size={17} />}
            tone="blue"
            hint={s.topQuestionnaire ? `${s.topQuestionnaire.submissionsCount} bilan${s.topQuestionnaire.submissionsCount > 1 ? 's' : ''}` : undefined}
          />
        </SimpleGrid>
      )}
      <SectionCard title="Analyses réalisées" icon={<IconStethoscope size={18} />}>
        {!chart.data ? (
          <DiagnoskinState loading={chart.loading} error={chart.error} onRetry={chart.reload} />
        ) : (
          <AreaChart
            h={240}
            data={chart.data.points}
            dataKey="label"
            series={[{ name: 'count', label: 'Analyses', color: '#4353C9' }]}
            curveType="monotone"
            gridAxis="y"
            withDots={false}
            yAxisProps={{ allowDecimals: false }}
          />
        )}
      </SectionCard>
    </Stack>
  );
}
