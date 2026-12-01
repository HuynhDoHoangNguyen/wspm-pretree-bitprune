import React, { useState } from 'react';
import { Box, createStyles, Group, Image, Stack, Text } from '@mantine/core';
import { PhotoOff } from 'tabler-icons-react';
import type { CustomerOrderDetail } from 'api/orders';
import { formatDecimalAmount } from 'utils/commerce-format';

const useStyles = createStyles(theme => ({
  list: { listStyle: 'none', padding: 0, margin: 0 },
  row: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1.35fr) minmax(0, 1fr)',
    alignItems: 'center',
    gap: theme.spacing.md,
    padding: `${theme.spacing.md}px 0`,
    borderTop: `1px solid ${theme.colorScheme === 'dark' ? theme.colors.dark[4] : theme.colors.gray[2]}`,
    '&:first-of-type': { borderTop: 0, paddingTop: 0 },
    '&:last-of-type': { paddingBottom: 0 },
    [`@media (max-width: ${theme.breakpoints.sm}px)`]: { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
  values: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: theme.spacing.xs,
    margin: 0,
    textAlign: 'right',
    [`@media (max-width: ${theme.breakpoints.sm}px)`]: { textAlign: 'left' },
  },
  thumbnail: {
    flex: '0 0 64px',
    width: 64,
    height: 64,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colorScheme === 'dark' ? theme.colors.dark[6] : theme.colors.gray[0],
    display: 'grid',
    placeItems: 'center',
    color: theme.colorScheme === 'dark' ? theme.colors.dark[2] : theme.colors.gray[6],
  },
}));

function Thumbnail({ url, name }: { url?: string | null; name: string }) {
  const { classes } = useStyles();
  const [failed, setFailed] = useState(false);
  const showImage = !failed && url && !url.includes('..') && /^\/uploads\/products\/[a-z0-9_-][a-z0-9_.-]*\.(jpe?g|png|gif)$/i.test(url);
  return <Box className={classes.thumbnail}>
    {showImage ? <Image src={url} alt={name} width={60} height={60} fit="contain" imageProps={{
      loading: 'lazy', onError: () => setFailed(true),
    }}/> : <Box role="img" aria-label={'Chưa có ảnh cho ' + name}><PhotoOff size={24} aria-hidden="true"/></Box>}
  </Box>;
}

export default function CustomerOrderItems({ items, currency }: {
  items: CustomerOrderDetail['items'];
  currency: string;
}) {
  const { classes } = useStyles();
  const money = (amount: string) => formatDecimalAmount(amount, currency);
  if (!items.length) return <Text>Chưa có dòng sản phẩm.</Text>;
  return <Box role="region" aria-label="Dòng sản phẩm">
    <Box component="ul" className={classes.list}>
      {items.map((item, index) => {
        const name = item.productName || 'Chưa có dữ liệu';
        const values = [
          ['Số lượng', String(item.quantity)], ['Đơn giá', money(item.listUnitPrice)],
          ['Giảm phân bổ', money(item.allocatedDiscountAmount)], ['Thành tiền', money(item.lineTotal)],
        ];
        return <Box component="li" className={classes.row} key={index}>
          <Group noWrap align="center">
            <Thumbnail key={item.imageUrl} url={item.imageUrl} name={name}/>
            <Stack spacing={3} sx={{ minWidth: 0 }}>
              <Text size="sm" weight={600}>{name}</Text>
              <Text size="xs" color="dimmed">{item.sku || 'Chưa có dữ liệu'}</Text>
              {item.comboName && <Text size="xs" color="dimmed">{item.comboName}</Text>}
            </Stack>
          </Group>
          <Box component="dl" className={classes.values}>
            {values.map(([label, value]) => <Box key={label}>
              <Text component="dt" size="xs" color="dimmed">{label}</Text>
              <Text component="dd" size="sm" sx={{ margin: 0 }} weight={label === 'Thành tiền' ? 700 : 500}>{value}</Text>
            </Box>)}
          </Box>
        </Box>;
      })}
    </Box>
  </Box>;
}
