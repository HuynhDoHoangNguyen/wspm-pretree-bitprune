import React, { useLayoutEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { Link } from 'react-router-dom';
import { WdmApiError } from 'api/admin/data-mining';
import { InvoicePreview, invoicesApi } from 'api/invoices';
import InvoiceDocumentView from './InvoiceDocumentView';
import { InvoiceError } from './invoiceFeedback';

interface Props {
  close: () => void;
  invoiceLink: (id: string) => string;
  onIssued: (id: string) => void;
}

export default function IssueInvoiceModal({ close, invoiceLink, onIssued }: Props) {
  const [orderNumber, setOrderNumber] = useState('');
  const [preview, setPreview] = useState<InvoicePreview>();
  const [reasons, setReasons] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState<'lookup' | 'issue'>();
  const request = useRef<AbortController>();
  useLayoutEffect(() => () => request.current?.abort(), []);

  function clearPreview() {
    setPreview(undefined);
    setError(undefined);
    setNotice('');
    setReasons([]);
  }

  async function lookup(code: string, signal: AbortSignal) {
    try {
      const result = await invoicesApi.preview(code, signal);
      if (!signal.aborted) setPreview(result);
    } catch (failure) {
      if (!signal.aborted) setError(failure);
    }
  }

  async function findOrder(event: React.FormEvent) {
    event.preventDefault();
    if (request.current) return;
    const code = orderNumber.trim();
    if (!code || Array.from(code).length > 60) {
      setNotice('Nhập mã đơn hàng có tối đa 60 ký tự.');
      return;
    }
    clearPreview();
    const controller = new AbortController();
    request.current = controller;
    setBusy('lookup');
    try {
      await lookup(code, controller.signal);
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setBusy(undefined);
    }
  }

  async function issue() {
    if (request.current || !preview?.eligible || !preview.previewVersion) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy('issue');
    setNotice('');
    try {
      const detail = await invoicesApi.issue(preview.orderId, preview.previewVersion, controller.signal);
      if (!controller.signal.aborted) onIssued(detail.invoiceId);
    } catch (failure) {
      if (controller.signal.aborted) return;
      clearPreview();
      if (failure instanceof WdmApiError && failure.code === 'STALE_INVOICE_PREVIEW') {
        setBusy('lookup');
        setNotice('Dữ liệu đơn đã thay đổi. Kiểm tra bản xem trước mới rồi xác nhận lại.');
        await lookup(preview.orderNumber, controller.signal);
      } else if (failure instanceof WdmApiError && failure.code === 'INVOICE_NOT_ELIGIBLE') {
        setNotice('Đơn hàng hiện chưa đủ điều kiện phát hành.');
        setReasons(failure.details.map(detail => detail.message));
      } else {
        setNotice('Tra cứu lại đơn để kiểm tra trạng thái phát hành.');
        setError(failure);
      }
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setBusy(undefined);
    }
  }

  return <Modal opened onClose={close} title="Phát hành từ đơn hàng" size={960}
    closeOnEscape={busy !== 'issue'} closeOnClickOutside={busy !== 'issue'} withCloseButton={busy !== 'issue'}
    closeButtonLabel="Đóng bản xem trước">
    <Stack>
      <form onSubmit={findOrder}>
        <Group align="flex-end" spacing="sm">
          <TextInput label="Mã đơn hàng" placeholder="Nhập đúng mã đơn" value={orderNumber}
            required disabled={!!busy} style={{ flex: '1 1 220px' }} onChange={event => {
              setOrderNumber(event.currentTarget.value);
              clearPreview();
            }}/>
          <Button type="submit" loading={busy === 'lookup'} disabled={!!busy}>Tra cứu</Button>
        </Group>
      </form>
      {notice && <Alert color="yellow" role="status">
        <Text>{notice}</Text>
        {!!reasons.length && <ul>{reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>}
      </Alert>}
      {error != null && <InvoiceError error={error} missing="Không tìm thấy đơn hàng."/>}
      {preview?.existingInvoice && <Alert color="blue" role="status">
        Đơn đã phát hành hóa đơn <Link to={invoiceLink(preview.existingInvoice.invoiceId)}>{preview.existingInvoice.invoiceNumber}</Link>.
      </Alert>}
      {!!preview?.reasons.length && <Alert color="yellow" title="Chưa đủ điều kiện phát hành" role="status">
        <ul>{preview.reasons.map(reason => <li key={reason.code}>{reason.message}</li>)}</ul>
      </Alert>}
      {preview?.document && <Box><InvoiceDocumentView document={preview.document}/></Box>}
      {preview?.eligible && <Group position="right">
        <Button loading={busy === 'issue'} disabled={!!busy} onClick={() => void issue()}>Xác nhận phát hành</Button>
      </Group>}
    </Stack>
  </Modal>;
}
