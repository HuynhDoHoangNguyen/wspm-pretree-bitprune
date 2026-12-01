import React, { useEffect, useState } from 'react';
import { Alert, Anchor, Box, Button, Container, Group, Input, InputWrapper, Paper, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { InvoiceAudience, InvoicePage, invoicesApi } from 'api/invoices';
import AuthGate from 'auth/AuthGate';
import { authSession, useSharedAuth } from 'auth/session';
import InvoiceDocumentView, { invoiceAmount, invoiceTime } from './InvoiceDocumentView';
import { InvoiceError, InvoiceLoading } from './invoiceFeedback';
import {
  adminInvoiceLabel, adminInvoicePath, customerInvoiceLabel, customerInvoicePath, filterFields,
  invoiceFilters, maxInvoicePage, validInvoiceId
} from './invoiceLocation';
import IssueInvoiceModal from './IssueInvoiceModal';

type ReadState<T> = { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready'; data: T };

function useInvoiceRead<T>(read: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<ReadState<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    read(controller.signal).then(data => {
      if (!controller.signal.aborted) setState({ status: 'ready', data });
    }, error => {
      if (!controller.signal.aborted) setState({ status: 'error', error });
    });
    return () => controller.abort();
  }, [read, attempt]);
  return { state, retry: () => {
    setState({ status: 'loading' });
    setAttempt(current => current + 1);
  } };
}

function InvoiceFilterForm({ params, apply }: { params: URLSearchParams; apply: (params: URLSearchParams) => void }) {
  const [fields, setFields] = useState(() => filterFields(params));
  const [error, setError] = useState('');
  const labels = { invoiceNumber: 'Số hóa đơn', orderNumber: 'Mã đơn hàng', from: 'Từ ngày', to: 'Đến ngày' };
  function submit(event: React.FormEvent) {
    event.preventDefault();
    const next = new URLSearchParams();
    Object.entries(fields).forEach(([name, value]) => { if (value.trim()) next.set(name, value.trim()); });
    try {
      invoiceFilters(next, true);
    } catch (failure) {
      setError((failure as Error).message);
      return;
    }
    setError('');
    apply(next);
  }
  return <Paper withBorder p="md" radius="md"><form onSubmit={submit}>
    <Stack spacing="sm">
      <Group align="flex-end">
        {(Object.keys(labels) as (keyof typeof labels)[]).map(name => {
          const style = { flex: '1 1 150px', minWidth: 0 };
          const onChange = (event: React.ChangeEvent<HTMLInputElement>) => {
            setFields({ ...fields, [name]: event.currentTarget.value });
            setError('');
          };
          return name === 'from' || name === 'to'
            ? <InputWrapper key={name} id={'invoice-' + name} label={labels[name]} style={style}>
              <Input id={'invoice-' + name} type="date" value={fields[name]} onChange={onChange}/>
            </InputWrapper>
            : <TextInput key={name} label={labels[name]} value={fields[name]} style={style} onChange={onChange}/>;
        })}
      </Group>
      <Text size="sm" color="dimmed">Ngày phát hành theo giờ Việt Nam.</Text>
      {error && <Alert role="alert" color="red">{error}</Alert>}
      <Group>
        <Button type="submit">Áp dụng bộ lọc</Button>
        <Button type="button" variant="default" onClick={() => {
          const empty = new URLSearchParams();
          setFields(filterFields(empty)); setError(''); apply(empty);
        }}>Xóa bộ lọc</Button>
      </Group>
    </Stack>
  </form></Paper>;
}

function InvoiceRows({ page, invoiceLink, goTo }: {
  page: InvoicePage; invoiceLink: (id: string) => string; goTo: (page: number) => void;
}) {
  const total = BigInt(page.totalElements);
  const hasNext = page.page < maxInvoicePage && BigInt((page.page + 1) * page.size) < total;
  return <Stack>
    {page.items.length ? <Box role="region" aria-label="Danh sách hóa đơn" tabIndex={0} sx={{ overflowX: 'auto' }}>
      <Table striped sx={{ minWidth: 510 }}>
        <thead><tr>
          <th scope="col">Số hóa đơn</th><th scope="col">Mã đơn hàng</th><th scope="col">Phát hành</th>
          <th scope="col" style={{ textAlign: 'right' }}>Tổng thanh toán</th>
        </tr></thead>
        <tbody>{page.items.map(item => <tr key={item.invoiceId}>
          <td><Anchor component={Link} to={invoiceLink(item.invoiceId)}>{item.invoiceNumber}</Anchor></td>
          <td>{item.orderNumber}</td><td>{invoiceTime(item.issuedAt)}</td>
          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{invoiceAmount(item.grandTotal, item.currencyCode)}</td>
        </tr>)}</tbody>
      </Table>
    </Box> : <Alert role="status">Chưa có hóa đơn trong danh sách này.</Alert>}
    <Group position="apart">
      <Text size="sm">Trang {page.page + 1} · {invoiceAmount(page.totalElements)} hóa đơn</Text>
      <Group spacing="xs">
        <Button variant="default" disabled={page.page === 0} onClick={() => goTo(page.page - 1)}>Trang trước</Button>
        <Button variant="default" disabled={!hasNext} onClick={() => goTo(page.page + 1)}>Trang sau</Button>
      </Group>
    </Group>
  </Stack>;
}

function InvoiceListResults({ audience, search, invoiceLink, goTo }: {
  audience: InvoiceAudience; search: string; invoiceLink: (id: string) => string; goTo: (page: number) => void;
}) {
  const read = React.useCallback(async (signal: AbortSignal) => invoicesApi.list(audience,
    invoiceFilters(new URLSearchParams(search), audience === 'admin'), signal), [audience, search]);
  const { state, retry } = useInvoiceRead(read);
  if (state.status === 'loading') return <InvoiceLoading/>;
  if (state.status === 'error') return <InvoiceError error={state.error} missing="Không tìm thấy danh sách hóa đơn." retry={retry}/>;
  return <InvoiceRows page={state.data} invoiceLink={invoiceLink} goTo={goTo}/>;
}

function InvoiceList({ audience, base }: { audience: InvoiceAudience; base: string }) {
  const [params, setParams] = useSearchParams();
  const { search } = useLocation();
  const navigate = useNavigate();
  const [issuing, setIssuing] = useState(false);
  const admin = audience === 'admin';
  const invoiceLink = (id: string) => base + '/' + id + search;
  const goTo = (page: number) => {
    const next = new URLSearchParams(params);
    if (page) next.set('page', String(page)); else next.delete('page');
    setParams(next);
  };
  let filterError = '';
  try { invoiceFilters(params, admin); } catch (failure) { filterError = (failure as Error).message; }
  return <Stack spacing="lg">
    <Group position="apart">
      <Title order={1}>{admin ? adminInvoiceLabel : customerInvoiceLabel}</Title>
      {admin && <Button onClick={() => setIssuing(true)}>Phát hành từ đơn hàng</Button>}
      {!admin && <Anchor component={Link} to="/user">Tài khoản</Anchor>}
    </Group>
    {admin && <InvoiceFilterForm key={JSON.stringify(filterFields(params))} params={params} apply={next => setParams(next)}/>}
    {filterError ? <Alert role="alert" color="red">{filterError}</Alert>
      : <InvoiceListResults key={search} audience={audience} search={search} invoiceLink={invoiceLink} goTo={goTo}/>}
    {issuing && <IssueInvoiceModal close={() => setIssuing(false)} invoiceLink={invoiceLink}
      onIssued={id => navigate(invoiceLink(id))}/>}
  </Stack>;
}

function InvoiceDetailRead({ audience, id }: { audience: InvoiceAudience; id: string }) {
  const read = React.useCallback((signal: AbortSignal) => invoicesApi.detail(audience, id, signal), [audience, id]);
  const { state, retry } = useInvoiceRead(read);
  if (state.status === 'loading') return <InvoiceLoading/>;
  if (state.status === 'error') return <InvoiceError error={state.error} missing="Không tìm thấy hóa đơn." retry={retry}/>;
  const invoice = state.data;
  return <Stack spacing="lg">
    <div><Title order={1} sx={{ overflowWrap: 'anywhere', fontSize: 'clamp(1.45rem, 4vw, 2rem)' }}>Hóa đơn {invoice.invoiceNumber}</Title>
      <Text color="dimmed">Phát hành {invoiceTime(invoice.issuedAt)} · Giờ Việt Nam</Text></div>
    <InvoiceDocumentView document={invoice.document}/>
  </Stack>;
}

function InvoiceScreen({ audience, invoiceId }: { audience: InvoiceAudience; invoiceId?: string }) {
  const { search } = useLocation();
  const base = audience === 'admin' ? adminInvoicePath : customerInvoicePath;
  return <Container size="lg" py="xl" sx={{ minWidth: 0 }}>
    {invoiceId === undefined ? <InvoiceList audience={audience} base={base}/> : <Stack spacing="md">
      <Anchor component={Link} to={base + search} style={{ alignSelf: 'flex-start' }}>Về danh sách hóa đơn</Anchor>
      {validInvoiceId(invoiceId) ? <InvoiceDetailRead key={invoiceId} audience={audience} id={invoiceId}/>
        : <Alert role="alert" color="red">Không tìm thấy hóa đơn.</Alert>}
    </Stack>}
  </Container>;
}

export function AdminInvoices() {
  const { user } = useSharedAuth();
  const { invoiceId } = useParams();
  return user ? <InvoiceScreen key={user.userId} audience="admin" invoiceId={invoiceId}/> : null;
}

export function CustomerInvoices() {
  const state = useSharedAuth();
  const { invoiceId } = useParams();
  const { search } = useLocation();
  const returnTo = customerInvoicePath + (invoiceId && validInvoiceId(invoiceId) ? '/' + invoiceId : '') + search;
  if (state.status === 'unavailable') return <Container py="xl"><Alert role="alert" color="orange" title="Chưa xác minh được phiên">
    <Stack align="flex-start"><Text>{state.error || 'Vui lòng đăng nhập lại để xem hóa đơn.'}</Text>
      <Button component={Link} to="/signin" state={{ invoiceReturnTo: returnTo }}>Đăng nhập lại</Button>
    </Stack></Alert></Container>;
  if (state.status !== 'authenticated' && state.status !== 'anonymous') return <AuthGate/>;
  if (state.status === 'anonymous' || !state.user) {
    return <Navigate to="/signin" state={{ invoiceReturnTo: returnTo }} replace/>;
  }
  if (!state.forbidden && state.user.roles.includes('ADMIN')) return <Navigate to={adminInvoicePath} replace/>;
  if (state.forbidden || !state.user.roles.includes('CUSTOMER')) return <Container py="xl">
    <Alert role="alert" color="red">Tài khoản không có quyền xem hóa đơn khách hàng.</Alert>
    {state.forbidden && <Button mt="md" variant="light" onClick={() => void authSession.checkIdentity().catch(() => undefined)}>
      Kiểm tra lại quyền
    </Button>}
  </Container>;
  return <InvoiceScreen key={state.user.userId} audience="customer" invoiceId={invoiceId}/>;
}
