import React from 'react';
import { Alert, Button, Loader, Stack, Text } from '@mantine/core';
import { WdmApiError } from 'api/admin/data-mining';

export function invoiceErrorMessage(error: unknown, missing: string) {
  if (!(error instanceof WdmApiError)) return 'Không thể đọc dữ liệu hóa đơn.';
  if (error.status === 404) return missing;
  if (error.status === 400) return 'Thông tin tra cứu không hợp lệ.';
  if (error.status === 401) return 'Phiên đã hết hạn. Vui lòng đăng nhập lại.';
  if (error.status === 403) return 'Bạn không có quyền truy cập.';
  if (error.status === 503 || error.kind === 'network') return 'Không thể kết nối với dịch vụ hóa đơn. Vui lòng thử lại.';
  return 'Dịch vụ hóa đơn trả về lỗi. Vui lòng thử lại.';
}

export function InvoiceError({ error, missing, retry }: { error: unknown; missing: string; retry?: () => void }) {
  const problem = error instanceof WdmApiError ? error : undefined;
  return <Alert role="alert" color="red"><Stack spacing="xs" align="flex-start">
    <Text>{invoiceErrorMessage(error, missing)}</Text>
    {problem?.requestId && <Text size="xs">Mã yêu cầu {problem.requestId}</Text>}
    {retry && ![400, 401, 403, 404].includes(problem?.status || 0)
      && <Button variant="light" onClick={retry}>Thử lại</Button>}
  </Stack></Alert>;
}

export function InvoiceLoading() {
  return <Stack role="status" align="center" py="xl"><Loader size="sm"/><Text>Đang tải hóa đơn…</Text></Stack>;
}
