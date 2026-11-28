import { Anchor, Button, Table, Text, TextInput } from '@mantine/core';
import { IconBuildingHospital, IconPlus, IconSearch } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { diagnoskinApi } from '@/api/diagnoskin';
import { PharmacyModal } from '@/components/diagnoskin/PharmacyModal';
import { DiagnoskinState } from '@/components/diagnoskin/shared';
import { EmptyState, PageHeader, SectionCard } from '@/components/ui';
import { fmtDate, paths } from '@/core';
import { useRemote } from '@/hooks/useRemote';

/** Pharmacies équipées d'une borne Diagnoskin. */
export default function PharmaciesPage() {
  const { data, loading, error, reload } = useRemote(() => diagnoskinApi.pharmacies(), []);
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data ?? []).filter((p) => !needle || [p.name, p.slug, p.address, p.city].some((v) => v?.toLowerCase().includes(needle)));
  }, [data, q]);

  return (
    <>
      <PageHeader
        title="Pharmacies"
        description="Officines clientes : informations, comptes pharmaciens, catalogue et activité de la borne."
        actions={
          <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>
            Ajouter une pharmacie
          </Button>
        }
      />

      {!data ? (
        <DiagnoskinState loading={loading} error={error} onRetry={reload} />
      ) : (
        <SectionCard title={`Pharmacies (${data.length})`} icon={<IconBuildingHospital size={18} />}>
          <TextInput placeholder="Rechercher une pharmacie" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} mb="md" maw={360} />
          {list.length === 0 ? (
            <EmptyState compact title={data.length ? 'Aucune pharmacie ne correspond' : 'Aucune pharmacie'} description={data.length ? undefined : 'Ajoutez la première officine.'} />
          ) : (
            <Table.ScrollContainer minWidth={560}>
              <Table verticalSpacing="sm" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Pharmacie</Table.Th>
                    <Table.Th>Adresse</Table.Th>
                    <Table.Th w={120}>Comptes</Table.Th>
                    <Table.Th w={130}>Créée le</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {list.map((p) => (
                    <Table.Tr key={p.id}>
                      <Table.Td>
                        <Anchor component={Link} to={paths.pharmacy(p.id)} size="sm" fw={600}>
                          {p.name}
                        </Anchor>
                        <Text size="xs" c="dimmed">
                          {p.slug}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">{[p.address, p.city].filter(Boolean).join(', ') || '—'}</Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">
                          {p.usersCount} pharmacien{p.usersCount > 1 ? 's' : ''}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" c="dimmed">
                          {fmtDate(p.createdAt)}
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}
        </SectionCard>
      )}

      <PharmacyModal pharmacy={null} opened={creating} onClose={() => setCreating(false)} onSaved={(id) => navigate(paths.pharmacy(id))} />
    </>
  );
}
