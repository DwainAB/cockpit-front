import { Badge, SegmentedControl, Text } from '@mantine/core';
import type { ActivityDelta, ActivityPeriod, ProductStatus, QuestionnaireSection } from '@/api/diagnoskin';
import { RemoteState } from '@/components/restaurant/RemoteState';

export const periodLabel: Record<ActivityPeriod, string> = { today: 'Aujourd’hui', '7d': '7 derniers jours', '30d': '30 derniers jours' };

export const sectionLabel: Record<QuestionnaireSection, string> = { ESSENTIELS: 'Essentiels', SPECIALISES: 'Spécialisés' };

export const productStatus: Record<ProductStatus, { label: string; color: string }> = {
  ACTIVE: { label: 'Actif', color: 'sage' },
  OUT_OF_STOCK: { label: 'En rupture', color: 'orange' },
  DISABLED: { label: 'Désactivé', color: 'gray' },
};

export function PeriodControl({ value, onChange }: { value: ActivityPeriod; onChange: (p: ActivityPeriod) => void }) {
  return (
    <SegmentedControl
      size="xs"
      value={value}
      onChange={(v) => onChange(v as ActivityPeriod)}
      data={(Object.keys(periodLabel) as ActivityPeriod[]).map((p) => ({ value: p, label: periodLabel[p] }))}
    />
  );
}

/** Évolution par rapport à la période précédente (« +12 % vs période précédente »). */
export function DeltaHint({ delta }: { delta: ActivityDelta }) {
  if (delta.direction === 'flat') return <>Stable vs période précédente</>;
  const sign = delta.direction === 'up' ? '+' : '−';
  return (
    <Text span size="xs" c={delta.direction === 'up' ? 'sage.8' : 'red.7'}>
      {sign}
      {delta.percent !== null ? `${Math.abs(delta.percent)} %` : Math.abs(delta.value)} vs période précédente
    </Text>
  );
}

export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  return (
    <Badge size="sm" variant="light" color={productStatus[status].color} tt="none">
      {productStatus[status].label}
    </Badge>
  );
}

/** Chargement ou erreur d'une donnée lue dans Diagnoskin. */
export function DiagnoskinState(props: { loading: boolean; error: string | null; onRetry: () => void }) {
  return <RemoteState {...props} source="Diagnoskin" />;
}
