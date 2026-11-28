import { Autocomplete, Button, Group, Modal, NumberInput, Select, SimpleGrid, Stack, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { useDebouncedValue } from '@mantine/hooks';
import { useEffect, useState } from 'react';
import { diagnoskinApi, type PharmacyProduct, type ProductStatus } from '@/api/diagnoskin';
import { useRemote } from '@/hooks/useRemote';
import { notifySuccess } from '@/lib/notify';
import { productStatus } from './shared';

interface Values {
  name: string;
  brandName: string;
  rangeName: string;
  price: number | string;
  stock: number | string;
  cip: string;
  imageUrl: string;
  status: ProductStatus;
}

interface Props {
  pharmacyId: string;
  /** Produit à modifier ; `null` : nouveau produit. */
  product: PharmacyProduct | null;
  opened: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const empty: Values = { name: '', brandName: '', rangeName: '', price: '', stock: '', cip: '', imageUrl: '', status: 'ACTIVE' };
const optionalNumber = (v: number | string) => (v === '' ? undefined : Number(v));

/** Produit du catalogue d'une pharmacie. Marque et gamme sont proposées depuis la base partagée, ou créées à la volée. */
export function PharmacyProductModal({ pharmacyId, product, opened, onClose, onSaved }: Props) {
  const [saving, setSaving] = useState(false);
  const form = useForm<Values>({
    initialValues: empty,
    validate: { imageUrl: (v) => (!v.trim() || /^https?:\/\//.test(v.trim()) ? null : 'URL invalide') },
  });

  useEffect(() => {
    if (!opened) return;
    form.setValues(
      product
        ? {
            name: product.name ?? '',
            brandName: product.brand?.name ?? '',
            rangeName: product.range?.name ?? '',
            price: product.price === null ? '' : Number(product.price),
            stock: product.stock ?? '',
            cip: product.cip ?? '',
            imageUrl: product.imageUrl ?? '',
            status: product.status,
          }
        : empty,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, product]);

  const [brandQuery] = useDebouncedValue(form.values.brandName, 250);
  const brands = useRemote(() => (opened ? diagnoskinApi.brands(brandQuery) : Promise.resolve([])), [opened, brandQuery]);
  const brandId = brands.data?.find((b) => b.name.toLowerCase() === form.values.brandName.trim().toLowerCase())?.id;
  const [rangeQuery] = useDebouncedValue(form.values.rangeName, 250);
  const ranges = useRemote(() => (brandId ? diagnoskinApi.ranges(brandId, rangeQuery) : Promise.resolve([])), [brandId, rangeQuery]);

  const submit = form.onSubmit(async (v) => {
    const input = {
      name: v.name.trim() || undefined,
      brandName: v.brandName.trim() || undefined,
      rangeName: v.rangeName.trim() || undefined,
      price: optionalNumber(v.price),
      stock: optionalNumber(v.stock),
      cip: v.cip.trim() || undefined,
      imageUrl: v.imageUrl.trim() || undefined,
      status: v.status,
    };
    setSaving(true);
    try {
      if (product) await diagnoskinApi.updateProduct(pharmacyId, product.id, input);
      else await diagnoskinApi.createProduct(pharmacyId, input);
      notifySuccess(product ? 'Produit modifié' : 'Produit ajouté');
      onSaved();
      onClose();
    } catch {
      // Erreur déjà signalée par une notification.
    } finally {
      setSaving(false);
    }
  });

  return (
    <Modal opened={opened} onClose={onClose} title={product ? 'Modifier le produit' : 'Nouveau produit'} size="lg" centered>
      <form onSubmit={submit}>
        <Stack gap="sm">
          <TextInput label="Nom" placeholder="Crème hydratante apaisante" data-autofocus {...form.getInputProps('name')} />
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Autocomplete label="Marque" placeholder="Avène" data={(brands.data ?? []).map((b) => b.name)} {...form.getInputProps('brandName')} />
            <Autocomplete
              label="Gamme"
              placeholder="Tolérance"
              data={(ranges.data ?? []).map((r) => r.name)}
              disabled={!form.values.brandName.trim()}
              {...form.getInputProps('rangeName')}
            />
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <NumberInput label="Prix (€)" min={0} decimalScale={2} decimalSeparator="," {...form.getInputProps('price')} />
            <NumberInput label="Stock" min={0} allowDecimal={false} {...form.getInputProps('stock')} />
            <TextInput label="Code CIP" {...form.getInputProps('cip')} />
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput label="Image (URL)" placeholder="https://…" {...form.getInputProps('imageUrl')} />
            <Select
              label="Statut"
              allowDeselect={false}
              data={(Object.keys(productStatus) as ProductStatus[]).map((s) => ({ value: s, label: productStatus[s].label }))}
              {...form.getInputProps('status')}
            />
          </SimpleGrid>
          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={onClose} disabled={saving}>
              Annuler
            </Button>
            <Button type="submit" loading={saving}>
              {product ? 'Enregistrer' : 'Ajouter'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
