import { Button, Grid, Stack, Table, Tabs, Text } from '@mantine/core';
import { IconChartLine, IconInfoCircle, IconPencil, IconPlus, IconSpray, IconUsers } from '@tabler/icons-react';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { diagnoskinApi } from '@/api/diagnoskin';
import { PharmacistModal } from '@/components/diagnoskin/PharmacistModal';
import { PharmacyActivityPanel } from '@/components/diagnoskin/PharmacyActivityPanel';
import { PharmacyModal } from '@/components/diagnoskin/PharmacyModal';
import { PharmacyProductsPanel } from '@/components/diagnoskin/PharmacyProductsPanel';
import { DiagnoskinState } from '@/components/diagnoskin/shared';
import { EmptyState, PageHeader, SectionCard } from '@/components/ui';
import { fmtDate } from '@/core';
import { useRemote } from '@/hooks/useRemote';

/** Fiche d'une pharmacie Diagnoskin : informations et comptes, activité de la borne, catalogue. */
export default function PharmacyDetailPage() {
  const { pharmacyId = '' } = useParams();
  const { data: p, loading, error, reload } = useRemote(() => diagnoskinApi.pharmacy(pharmacyId), [pharmacyId]);
  const [params, setParams] = useSearchParams();
  const tab = params.get('onglet') ?? 'infos';
  const [editing, setEditing] = useState(false);
  const [addingAccount, setAddingAccount] = useState(false);

  if (!p) return <DiagnoskinState loading={loading} error={error} onRetry={reload} />;

  return (
    <>
      <PageHeader
        eyebrow={
          <Text size="xs" c="dimmed" fw={600} tt="uppercase">
            Pharmacie · {p.slug}
          </Text>
        }
        title={p.name}
        description={[p.address, p.city].filter(Boolean).join(', ') || undefined}
        actions={
          <Button variant="default" leftSection={<IconPencil size={16} />} onClick={() => setEditing(true)}>
            Modifier
          </Button>
        }
      />

      <Tabs value={tab} onChange={(v) => setParams(v && v !== 'infos' ? { onglet: v } : {}, { replace: true })} keepMounted={false} mb="md">
        <Tabs.List mb="md">
          <Tabs.Tab value="infos" leftSection={<IconInfoCircle size={16} />}>
            Informations
          </Tabs.Tab>
          <Tabs.Tab value="activite" leftSection={<IconChartLine size={16} />}>
            Activité
          </Tabs.Tab>
          <Tabs.Tab value="catalogue" leftSection={<IconSpray size={16} />}>
            Catalogue
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="infos">
          <Grid gutter="md">
            <Grid.Col span={{ base: 12, md: 5 }}>
              <SectionCard title="Officine" icon={<IconInfoCircle size={18} />}>
                <Stack gap="xs">
                  {[
                    ['Nom', p.name],
                    ['Identifiant', p.slug],
                    ['Adresse', p.address],
                    ['Ville', p.city],
                    ['Créée le', fmtDate(p.createdAt)],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <Text size="xs" c="dimmed">
                        {label}
                      </Text>
                      <Text size="sm">{value || '—'}</Text>
                    </div>
                  ))}
                </Stack>
              </SectionCard>
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 7 }}>
              <SectionCard
                title={`Comptes pharmaciens (${p.pharmacists.length})`}
                icon={<IconUsers size={18} />}
                action={
                  <Button size="compact-sm" leftSection={<IconPlus size={14} />} onClick={() => setAddingAccount(true)}>
                    Compte
                  </Button>
                }
              >
                {p.pharmacists.length === 0 ? (
                  <EmptyState compact title="Aucun compte" description="Créez le compte du titulaire pour qu’il accède au dashboard." />
                ) : (
                  <Table verticalSpacing="xs">
                    <Table.Tbody>
                      {p.pharmacists.map((a) => (
                        <Table.Tr key={a.id}>
                          <Table.Td>
                            <Text size="sm" fw={600}>
                              {a.fullName}
                            </Text>
                            <Text size="xs" c="dimmed">
                              {a.email}
                            </Text>
                          </Table.Td>
                          <Table.Td ta="right">
                            <Text size="xs" c="dimmed">
                              Depuis le {fmtDate(a.createdAt)}
                            </Text>
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                )}
              </SectionCard>
            </Grid.Col>
          </Grid>
        </Tabs.Panel>

        <Tabs.Panel value="activite">
          <PharmacyActivityPanel pharmacyId={p.id} />
        </Tabs.Panel>

        <Tabs.Panel value="catalogue">
          <PharmacyProductsPanel pharmacyId={p.id} />
        </Tabs.Panel>
      </Tabs>

      <PharmacyModal pharmacy={p} opened={editing} onClose={() => setEditing(false)} onSaved={reload} />
      <PharmacistModal pharmacyId={p.id} opened={addingAccount} onClose={() => setAddingAccount(false)} onSaved={reload} />
    </>
  );
}
