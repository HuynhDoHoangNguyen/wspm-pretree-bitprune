import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Group, Loader, NativeSelect, Paper, Stack, Table, Text, TextInput } from '@mantine/core';
import { WdmApiError } from 'api/admin/data-mining';
import { formatDecimalAmount } from 'utils/commerce-format';
import { maxOrderPage, normalizedOrderNumber, orderStatusLabels } from './order-query';
import { Search } from 'tabler-icons-react';

type ReadState<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; error: unknown };

export function OrderRead<T>({ read, signIn, children }: {
  read: (signal: AbortSignal) => Promise<T>;
  signIn?: React.ReactNode;
  children: (data: T) => React.ReactNode;
}) {
  const [state, setState] = useState<ReadState<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    read(controller.signal).then(
      data => { if (!controller.signal.aborted) setState({ status: 'ready', data }); },
      error => { if (!controller.signal.aborted) setState({ status: 'error', error }); }
    );
    return () => controller.abort();
  }, [read, attempt]);

  if (state.status === 'loading') return <Group position="center" role="status" py="xl"><Loader size="sm"/>
    <Text>Đang tải đơn hàng…</Text></Group>;
  if (state.status === 'ready') return <>{children(state.data)}</>;

  const error = state.error instanceof WdmApiError ? state.error : undefined;
  const messages: Record<number, string> = {
    400: 'Thông tin tra cứu đơn hàng không hợp lệ.',
    401: 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
    403: 'Bạn không có quyền tra cứu đơn hàng.',
    404: 'Không tìm thấy đơn hàng.',
  };
  const message = messages[error?.status ?? 0]
    ?? (error?.kind === 'network' ? 'Không thể kết nối đến dịch vụ đơn hàng.'
      : 'Không thể đọc dữ liệu đơn hàng.');
  return <Alert role="alert" color="red"><Stack align="flex-start" spacing="xs">
    <Text>{message}</Text>
    {error?.requestId && <Text size="xs">Mã yêu cầu {error.requestId}</Text>}
    {error?.status === 401 && signIn}
    {![400, 401, 403, 404].includes(error?.status ?? 0) && <Button variant="light" onClick={() => {
      setState({ status: 'loading' });
      setAttempt(current => current + 1);
    }}>Thử lại</Button>}
  </Stack></Alert>;
}

export function OrderFilterForm({ params, apply, customer = false }: {
  params: URLSearchParams; apply: (next: URLSearchParams) => void; customer?: boolean;
}) {
  const [number, setNumber] = useState(params.get('orderNumber') ?? '');
  const [status, setStatus] = useState(() => {
    const value = params.get('status') ?? '';
    return orderStatusLabels.has(value) ? value : '';
  });
  const [error, setError] = useState('');
  function submit(event: React.FormEvent) {
    event.preventDefault();
    try {
      const orderNumber = normalizedOrderNumber(number);
      const next = new URLSearchParams();
      if (orderNumber) next.set('orderNumber', orderNumber);
      if (status) next.set('status', status);
      setNumber(orderNumber);
      setError('');
      apply(next);
    } catch (problem) {
      setError((problem as Error).message);
    }
  }
  return <Paper withBorder radius={customer ? 'lg' : 'md'} p={customer ? 'lg' : 'md'}>
    <form aria-label="Lọc đơn hàng" onSubmit={submit}>
      <Stack spacing="sm">
        <Group align="flex-end">
          <TextInput label="Mã đơn" value={number} error={error}
            style={{ flex: '1 1 230px', minWidth: 0 }}
            onChange={event => { setNumber(event.currentTarget.value); setError(''); }}/>
          <NativeSelect label="Trạng thái đơn" value={status} style={{ flex: '1 1 190px', minWidth: 0 }}
            onChange={event => setStatus(event.currentTarget.value)}
            data={[{ value: '', label: 'Tất cả trạng thái' },
              ...Array.from(orderStatusLabels, ([value, label]) => ({ value, label }))]}/>
        </Group>
        <Group>
          <Button type="submit" leftIcon={customer ? <Search size={16} aria-hidden="true"/> : undefined}>Tìm kiếm</Button>
          <Button type="button" variant="default" disabled={customer && !number && !status && !params.toString()} onClick={() => {
            setNumber(''); setStatus(''); setError(''); apply(new URLSearchParams());
          }}>Xóa bộ lọc</Button>
        </Group>
      </Stack>
    </form>
  </Paper>;
}

export function OrderTable({ label, children }: React.PropsWithChildren<{ label: string }>) {
  return <Box role="region" aria-label={label} tabIndex={0} sx={{ minWidth: 0, overflowX: 'auto' }}>
    <Table striped sx={{ minWidth: 620 }}>{children}</Table>
  </Box>;
}

export function OrderPager({ page, goTo }: {
  page: { page: number; size: number; totalElements: string };
  goTo: (page: number) => void;
}) {
  const hasNext = page.page < maxOrderPage && BigInt(page.page + 1) * BigInt(page.size) < BigInt(page.totalElements);
  return <Group position="apart">
    <Text size="sm">Trang {page.page + 1} · {formatDecimalAmount(page.totalElements)} đơn hàng</Text>
    <Group spacing="xs">
      <Button variant="default" disabled={page.page === 0} onClick={() => goTo(page.page - 1)}>Trang trước</Button>
      <Button variant="default" disabled={!hasNext} onClick={() => goTo(page.page + 1)}>Trang sau</Button>
    </Group>
  </Group>;
}
