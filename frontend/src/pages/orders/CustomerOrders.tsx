import React from 'react';
import {
  Alert, Badge, Box, Button, Container, createStyles, Group, Modal, Paper, Stack, Table, Text, Title
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { ArrowLeft, ArrowRight } from 'tabler-icons-react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { customerOrdersApi } from 'api/orders';
import type { CustomerOrderPage, OrderFilters } from 'api/orders';
import AuthGate from 'auth/AuthGate';
import { authSession, useSharedAuth } from 'auth/session';
import useTitle from 'hooks/use-title';
import { customerInvoicePath } from 'pages/invoices/invoiceLocation';
import { formatDecimalAmount, formatVietnamTime } from 'utils/commerce-format';
import { OrderFilterForm, OrderPager, OrderRead } from './OrderControls';
import CustomerOrderItems from './CustomerOrderItems';
import OrderDetailView from './OrderDetailView';
import {
  customerOrderListHref, customerOrderNumber, customerOrdersLabel,
  customerOrdersPath, customerOrderSignInDestination
} from './customer-order-location';
import { orderFilters, orderStatusLabels } from './order-query';

const useStyles = createStyles(theme => ({
  surface: {
    minHeight: '55vh',
    backgroundColor: theme.colorScheme === 'dark' ? theme.colors.dark[8] : theme.colors.gray[0],
  },
  table: {
    tableLayout: 'fixed',
    '& thead tr th': {
      padding: theme.spacing.md,
      backgroundColor: theme.colorScheme === 'dark' ? theme.colors.dark[6] : theme.colors.gray[0],
    },
    '& tbody tr td': { padding: theme.spacing.md, verticalAlign: 'middle', overflowWrap: 'anywhere' },
    '& thead tr th:nth-last-of-type(2), & tbody tr td:nth-last-of-type(2)': { textAlign: 'right' },
    '& thead tr th:last-of-type, & tbody tr td:last-of-type': { width: 150, textAlign: 'right' },
  },
}));

const statusColors: Record<string, string> = {
  PENDING_PAYMENT: 'orange', PAID: 'teal', PROCESSING: 'blue', COMPLETED: 'green',
  CANCELLED: 'red', EXPIRED: 'gray', RETURNED: 'grape', REFUNDED: 'cyan',
};

function CustomerOrderStatus({ status }: { status: string }) {
  return <Badge variant="light" color={statusColors[status] ?? 'gray'}>{orderStatusLabels.get(status) ?? status}</Badge>;
}

type CustomerOrderSummary = CustomerOrderPage['items'][number];

function CustomerOrderListItems({ orders, open, mobile }: {
  orders: CustomerOrderSummary[];
  open: (orderNumber: string) => void;
  mobile: boolean;
}) {
  const { classes } = useStyles();
  function detailButton(order: CustomerOrderSummary) {
    return <Button fullWidth={mobile} size="sm" rightIcon={<ArrowRight size={15} aria-hidden="true"/>}
      aria-haspopup="dialog" aria-label={'Xem chi tiết đơn ' + order.orderNumber} onClick={() => open(order.orderNumber)}>
      Xem chi tiết
    </Button>;
  }
  if (mobile) return <Box component="ul" aria-label="Danh sách đơn hàng của tôi"
    sx={theme => ({ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: theme.spacing.sm })}>
    {orders.map(order => <Paper component="li" withBorder radius="lg" p="md" key={order.orderNumber}>
      <Stack spacing="sm">
        <Group position="apart" align="flex-start">
          <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            <Text weight={700}>{order.orderNumber}</Text>
            <Text size="xs" color="dimmed">{formatVietnamTime(order.orderedAt)}</Text>
          </Box>
          <CustomerOrderStatus status={order.status}/>
        </Group>
        <Group position="apart" spacing="xs">
          <Text size="sm" color="dimmed">Tổng phải trả</Text>
          <Text weight={700}>{formatDecimalAmount(order.grandTotal, order.currencyCode)}</Text>
        </Group>
        {detailButton(order)}
      </Stack>
    </Paper>)}
  </Box>;
  return <Paper withBorder radius="lg" sx={{ overflow: 'hidden' }}>
    <Table highlightOnHover className={classes.table} aria-label="Danh sách đơn hàng của tôi">
      <thead><tr>
        <th scope="col">Mã đơn</th><th scope="col">Ngày đặt (giờ Việt Nam)</th>
        <th scope="col">Trạng thái đơn</th><th scope="col">Tổng phải trả</th><th scope="col">Thao tác</th>
      </tr></thead>
      <tbody>{orders.map(order => <tr key={order.orderNumber}>
        <td><Text weight={700}>{order.orderNumber}</Text></td>
        <td>{formatVietnamTime(order.orderedAt)}</td>
        <td><CustomerOrderStatus status={order.status}/></td>
        <td><Text weight={700}>{formatDecimalAmount(order.grandTotal, order.currencyCode)}</Text></td>
        <td>{detailButton(order)}</td>
      </tr>)}</tbody>
    </Table>
  </Paper>;
}

function CustomerOrderResults({ filters, goTo, signIn, open, mobile }: {
  filters: OrderFilters;
  goTo: (page: number) => void;
  signIn: React.ReactNode;
  open: (orderNumber: string) => void;
  mobile: boolean;
}) {
  const read = React.useCallback((signal: AbortSignal) => customerOrdersApi.list(filters, signal), [filters]);
  return <OrderRead read={read} signIn={signIn}>{page => <Stack>
    {page.items.length ? <CustomerOrderListItems orders={page.items} open={open} mobile={mobile}/>
      : <Paper withBorder radius="lg" p="xl"><Text align="center" role="status">
        {BigInt(page.totalElements) > BigInt(0) ? 'Trang này chưa có đơn hàng.'
          : filters.orderNumber || filters.status ? 'Không có đơn phù hợp.' : 'Bạn chưa có đơn hàng.'}
      </Text></Paper>}
    <OrderPager page={page} goTo={goTo}/>
  </Stack>}</OrderRead>;
}

function CustomerOrderList({ signIn }: { signIn: React.ReactNode }) {
  const [params, setParams] = useSearchParams();
  const { search } = useLocation();
  const mobile = useMediaQuery('(max-width: 767px)');
  const [selected, setSelected] = React.useState<string | null>(null);
  const parsed = React.useMemo(() => {
    try {
      return { filters: orderFilters(new URLSearchParams(search)), error: '' };
    } catch (error) {
      return { filters: null, error: (error as Error).message };
    }
  }, [search]);
  function goTo(page: number) {
    const next = new URLSearchParams(params);
    if (page) next.set('page', String(page));
    else next.delete('page');
    setParams(next);
  }
  return <Stack spacing="lg">
    <Title order={1}>{customerOrdersLabel}</Title>
    <OrderFilterForm key={'filters:' + search} params={params} apply={setParams} customer/>
    {parsed.filters ? <CustomerOrderResults key={'results:' + search} filters={parsed.filters}
      goTo={goTo} signIn={signIn} open={setSelected} mobile={mobile}/>
      : <Alert role="alert" color="red">{parsed.error}</Alert>}
    <Modal opened={Boolean(selected)} onClose={() => setSelected(null)} centered overflow="inside"
      size={mobile ? '100%' : 920} radius="lg" shadow="xl" overlayBlur={2} overlayOpacity={0.48}
      closeOnClickOutside={false} closeButtonLabel="Đóng chi tiết đơn hàng" transitionDuration={0}
      styles={{
        inner: { padding: mobile ? 8 : undefined },
        modal: { maxWidth: '100%' },
        title: { minWidth: 0, overflowWrap: 'anywhere' },
        body: { maxHeight: mobile ? 'calc(100dvh - 110px)' : 'calc(100dvh - 180px)' },
      }}
      title={selected ? <Title order={2} sx={{ fontSize: '1.25rem' }}>Đơn hàng {selected}</Title> : undefined}>
      {selected && <Stack spacing="lg">
        <CustomerOrderDetailRead key={selected} orderNumber={selected} signIn={signIn} inDialog/>
        <Group position="right"><Button variant="default" onClick={() => setSelected(null)}>Đóng</Button></Group>
      </Stack>}
    </Modal>
  </Stack>;
}

function CustomerOrderDetailRead({ orderNumber, signIn, inDialog = false }: {
  orderNumber: string; signIn: React.ReactNode; inDialog?: boolean;
}) {
  const read = React.useCallback((signal: AbortSignal) => customerOrdersApi.detail(orderNumber, signal), [orderNumber]);
  return <OrderRead read={read} signIn={signIn}>
    {order => <OrderDetailView order={order} invoicePath={customerInvoicePath} customer={{
      products: <CustomerOrderItems items={order.items} currency={order.totals.currencyCode}/>,
      status: <CustomerOrderStatus status={order.status}/>,
      inDialog,
    }}/>}
  </OrderRead>;
}

export default function CustomerOrders({ detail = false }: { detail?: boolean }) {
  useTitle(detail ? 'Chi tiết đơn hàng' : customerOrdersLabel);
  const { status, user, forbidden, error } = useSharedAuth();
  const { classes } = useStyles();
  const { pathname, search, state } = useLocation();
  const orderReturnTo = customerOrderSignInDestination(pathname + search) ?? customerOrdersPath;
  const signInState = { orderReturnTo };
  const signIn = <Button component={Link} to="/signin" state={signInState} variant="light">Đăng nhập lại</Button>;
  if (status === 'unavailable') return <Container size="lg" py="xl">
    <Alert title="Chưa xác minh được phiên" color="orange" role="alert">
      <Stack align="flex-start">{error || 'Vui lòng đăng nhập lại để xem đơn hàng.'}{signIn}</Stack>
    </Alert>
  </Container>;
  if (status !== 'authenticated' && status !== 'anonymous') return <AuthGate/>;
  if (status === 'anonymous' || !user) return <Navigate to="/signin" state={signInState} replace/>;
  if (forbidden || !user.roles.includes('CUSTOMER')) return <Container size="lg" py="xl">
    <Alert role="alert" color="red">Tài khoản không có quyền xem đơn hàng khách hàng.</Alert>
    {forbidden && <Button mt="md" variant="light" onClick={() => void authSession.checkIdentity().catch(() => undefined)}>
      Kiểm tra lại quyền
    </Button>}
  </Container>;

  const orderNumber = detail ? customerOrderNumber(pathname, search) : '';
  return <Box className={classes.surface} key={user.userId}>
    <Container size="lg" py="xl" sx={{ minWidth: 0 }}>
      {detail ? <Stack spacing="lg">
        <Button component={Link} to={customerOrderListHref(state?.orderListSearch)} variant="default"
          leftIcon={<ArrowLeft size={16} aria-hidden="true"/>} sx={{ alignSelf: 'flex-start' }}>
          Về danh sách đơn hàng
        </Button>
        {orderNumber ? <CustomerOrderDetailRead key={orderNumber} orderNumber={orderNumber} signIn={signIn}/>
          : <Alert role="alert" color="red">Mã đơn hàng trong liên kết không hợp lệ.</Alert>}
      </Stack> : <CustomerOrderList signIn={signIn}/>}
    </Container>
  </Box>;
}
