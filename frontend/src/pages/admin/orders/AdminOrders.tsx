import React from 'react';
import { Alert, Anchor, Badge, Container, Stack, Title } from '@mantine/core';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { adminOrdersApi } from 'api/orders';
import type { AdminOrderPage, OrderFilters } from 'api/orders';
import { useSharedAuth } from 'auth/session';
import useTitle from 'hooks/use-title';
import { OrderFilterForm, OrderPager, OrderRead, OrderTable } from 'pages/orders/OrderControls';
import { normalizedOrderNumber, orderFilters, orderStatusLabels, paymentStatusLabels } from 'pages/orders/order-query';
import { formatDecimalAmount, formatVietnamTime } from 'utils/commerce-format';
import AdminOrderDetailView from './AdminOrderDetailView';
import { orderDetailHref, orderListHref } from './order-location';

function OrderRows({ page, search, filtered, goTo }: {
  page: AdminOrderPage;
  search: string;
  filtered: boolean;
  goTo: (page: number) => void;
}) {
  return <Stack>
    {page.items.length > 0 ? <OrderTable label="Danh sách đơn hàng">
      <thead><tr>
        <th scope="col">Mã đơn</th><th scope="col">Ngày đặt (giờ Việt Nam)</th><th scope="col">Mã khách</th>
        <th scope="col">Trạng thái đơn</th><th scope="col">Thanh toán</th>
        <th scope="col">Tổng phải trả</th><th scope="col">Chi tiết</th>
      </tr></thead>
      <tbody>{page.items.map(order => <tr key={order.orderNumber}>
        <td>{order.orderNumber}</td><td>{formatVietnamTime(order.orderedAt)}</td><td>{order.customerId}</td>
        <td><Badge variant="light">{orderStatusLabels.get(order.status) ?? order.status}</Badge></td>
        <td>{order.paymentStatus ? paymentStatusLabels.get(order.paymentStatus) ?? order.paymentStatus
          : 'Chưa có thông tin thanh toán'}</td>
        <td style={{ whiteSpace: 'nowrap' }}>{formatDecimalAmount(order.grandTotal, order.currencyCode)}</td>
        <td><Anchor component={Link} to={orderDetailHref(order.orderNumber)} state={{ orderListSearch: search }}
          aria-label={'Xem chi tiết đơn ' + order.orderNumber}>Xem chi tiết</Anchor></td>
      </tr>)}</tbody>
    </OrderTable> : <Alert role="status">{page.totalElements !== '0' ? 'Trang này chưa có đơn hàng.'
      : filtered ? 'Không tìm thấy đơn hàng theo bộ lọc.' : 'Chưa có đơn hàng.'}</Alert>}
    <OrderPager page={page} goTo={goTo}/>
  </Stack>;
}

function OrderListData({ search, goTo }: { search: string; goTo: (page: number) => void }) {
  const result = React.useMemo(() => {
    try {
      return { filters: orderFilters(new URLSearchParams(search)), error: '' };
    } catch (error) {
      return { filters: null, error: (error as Error).message };
    }
  }, [search]);
  if (result.filters === null) return <Alert role="alert" color="red">{result.error}</Alert>;
  return <OrderListRead filters={result.filters} search={search} goTo={goTo}/>;
}

function OrderListRead({ filters, search, goTo }: {
  filters: OrderFilters;
  search: string;
  goTo: (page: number) => void;
}) {
  const read = React.useCallback((signal: AbortSignal) => adminOrdersApi.list(filters, signal), [filters]);
  return <OrderRead read={read}>{page => <OrderRows
    page={page} search={search} filtered={!!(filters.orderNumber || filters.status)} goTo={goTo}
  />}</OrderRead>;
}

function OrderList() {
  const [params, setParams] = useSearchParams();
  const { search } = useLocation();
  function goTo(page: number) {
    const next = new URLSearchParams(params);
    if (page) next.set('page', String(page));
    else next.delete('page');
    setParams(next);
  }
  return <Stack spacing="lg">
    <Title order={1}>Danh sách đơn hàng</Title>
    <OrderFilterForm key={'filters:' + search} params={params} apply={setParams}/>
    <OrderListData key={'results:' + search} search={search} goTo={goTo}/>
  </Stack>;
}

function OrderDetailRead({ orderNumber }: { orderNumber: string }) {
  const read = React.useCallback((signal: AbortSignal) => adminOrdersApi.detail(orderNumber, signal), [orderNumber]);
  return <OrderRead read={read}>{order => <AdminOrderDetailView order={order}/>}</OrderRead>;
}

function OrderDetail() {
  const [params] = useSearchParams();
  const { state } = useLocation();
  let orderNumber = '';
  try {
    const values = params.getAll('orderNumber');
    if (values.length === 1 && Array.from(params.keys()).length === 1) orderNumber = normalizedOrderNumber(values[0]);
  } catch {
    // Invalid direct links are handled before making an API request.
  }
  return <Stack spacing="lg">
    <Anchor component={Link} to={orderListHref(state?.orderListSearch)} sx={{ alignSelf: 'flex-start' }}>
      Về danh sách đơn hàng
    </Anchor>
    {orderNumber ? <OrderDetailRead key={orderNumber} orderNumber={orderNumber}/>
      : <Alert role="alert" color="red">Mã đơn hàng trong liên kết không hợp lệ.</Alert>}
  </Stack>;
}

export default function AdminOrders({ detail = false }: { detail?: boolean }) {
  useTitle(detail ? 'Chi tiết đơn hàng' : 'Danh sách đơn hàng');
  const { user } = useSharedAuth();
  if (!user) return null;
  return <Container key={user.userId} size="lg" py="xl" sx={{ minWidth: 0 }}>
    {detail ? <OrderDetail/> : <OrderList/>}
  </Container>;
}
