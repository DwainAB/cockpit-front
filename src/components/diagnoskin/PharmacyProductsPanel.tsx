import { ActionIcon, Avatar, Button, Group, Select, Table, Text, TextInput, Tooltip } from '@mantine/core';
import { IconPencil, IconPlus, IconSearch, IconSpray, IconTrash } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { diagnoskinApi, type PharmacyProduct, type ProductStatus } from '@/api/diagnoskin';
import { ConfirmModal, EmptyState, SectionCard } from '@/components/ui';
import { euro } from '@/core';
import { useRemote } from '@/hooks/useRemote';
import { notifySuccess } from '@/lib/notify';
import { PharmacyProductModal } from './PharmacyProductModal';
import { DiagnoskinState, productStatus, ProductStatusBadge } from './shared';

/** Catalogue de parapharmacie d'une officine, dans lequel l'IA choisit ses recommandations. */
export function PharmacyProductsPanel({ pharmacyId }: { pharmacyId: string }) {
  const { data, loading, error, reload } = useRemote(() => diagnoskinApi.products(pharmacyId), [pharmacyId]);
  const [q, setQ] = useState('');
  const [brand, setBrand] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [editing, setEditing] = useState<PharmacyProduct | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<PharmacyProduct | null>(null);

  const brands = useMemo(() => [...new Set((data ?? []).map((p) => p.brand?.name).filter((b): b is string => Boolean(b)))].sort(), [data]);
  const products = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data ?? []).filter(
      (p) =>
        (!needle || [p.name, p.cip, p.brand?.name, p.range?.name].some((v) => v?.toLowerCase().includes(needle))) &&
        (!brand || p.brand?.name === brand) &&
        (!status || p.status === status),
    );
  }, [data, q, brand, status]);

  if (!data) return <DiagnoskinState loading={loading} error={error} onRetry={reload} />;

  return (
    <SectionCard
      title={`Produits (${data.length})`}
      icon={<IconSpray size={18} />}
      action={
        <Button size="compact-sm" leftSection={<IconPlus size={14} />} onClick={() => setEditing(null)}>
          Produit
        </Button>
      }
    >
      <Group gap="sm" mb="md" wrap="wrap">
        <TextInput placeholder="Produit, code CIP, marque…" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} style={{ flex: '1 1 220px' }} />
        <Select placeholder="Toutes les marques" clearable searchable value={brand} onChange={setBrand} data={brands} w={200} />
        <Select
          placeholder="Tous les statuts"
          clearable
          value={status}
          onChange={setStatus}
          data={(Object.keys(productStatus) as ProductStatus[]).map((s) => ({ value: s, label: productStatus[s].label }))}
          w={170}
        />
      </Group>

      {products.length === 0 ? (
        <EmptyState
          compact
          title={data.length ? 'Aucun produit ne correspond aux filtres' : 'Catalogue vide'}
          description={data.length ? undefined : 'Ajoutez les produits de parapharmacie de l’officine.'}
        />
      ) : (
        <Table.ScrollContainer minWidth={680}>
          <Table verticalSpacing="xs" highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Produit</Table.Th>
                <Table.Th w={100}>Prix</Table.Th>
                <Table.Th w={80}>Stock</Table.Th>
                <Table.Th w={120}>Statut</Table.Th>
                <Table.Th w={80} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {products.map((p) => (
                <Table.Tr key={p.id}>
                  <Table.Td>
                    <Group gap="sm" wrap="nowrap">
                      <Avatar src={p.imageUrl} radius="sm" size={40} color="gray">
                        <IconSpray size={18} />
                      </Avatar>
                      <div style={{ minWidth: 0 }}>
                        <Text size="sm" fw={600} truncate>
                          {p.name ?? 'Sans nom'}
                        </Text>
                        <Text size="xs" c="dimmed" truncate>
                          {[p.brand?.name, p.range?.name, p.cip && `CIP ${p.cip}`].filter(Boolean).join(' · ') || '—'}
                        </Text>
                      </div>
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" fw={600}>
                      {p.price === null ? '—' : euro(Number(p.price), 2)}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{p.stock ?? '—'}</Text>
                  </Table.Td>
                  <Table.Td>
                    <ProductStatusBadge status={p.status} />
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      <Tooltip label="Modifier">
                        <ActionIcon variant="subtle" color="gray" onClick={() => setEditing(p)} aria-label="Modifier">
                          <IconPencil size={16} />
                        </ActionIcon>
                      </Tooltip>
                      <Tooltip label="Supprimer">
                        <ActionIcon variant="subtle" color="red" onClick={() => setDeleting(p)} aria-label="Supprimer">
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}

      <PharmacyProductModal pharmacyId={pharmacyId} product={editing ?? null} opened={editing !== undefined} onClose={() => setEditing(undefined)} onSaved={reload} />
      <ConfirmModal
        opened={deleting !== null}
        title="Supprimer le produit"
        message={`« ${deleting?.name ?? 'Ce produit'} » ne sera plus proposé par la borne.`}
        confirmLabel="Supprimer"
        onConfirm={async () => {
          await diagnoskinApi.deleteProduct(pharmacyId, deleting!.id);
          notifySuccess('Produit supprimé');
          reload();
        }}
        onClose={() => setDeleting(null)}
      />
    </SectionCard>
  );
}
