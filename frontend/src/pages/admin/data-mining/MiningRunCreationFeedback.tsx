import React from 'react';
import { Alert, Button, Stack, Text } from '@mantine/core';
import { MiningRequest, WdmApiError } from 'api/admin/data-mining';
import { CreationPhase } from './useMiningRunCreation';
import { runErrorMessage } from './mining-run-lifecycle';

export default function MiningRunCreationFeedback({ phase, submitted, error, onReset }: {
  phase: CreationPhase; submitted: MiningRequest | null; error: WdmApiError | null; onReset: () => void;
}) {
  if (phase === 'ready') return null;
  return <Alert role={error ? 'alert' : 'status'} color={phase === 'uncertain' ? 'yellow' : error ? 'red' : 'blue'}
    title={phase === 'uncertain' ? 'Chưa xác định kết quả tạo run' : phase === 'submitting' ? 'Đang gửi yêu cầu tạo run' : phase === 'accepted' ? 'Đã tiếp nhận run' : 'Yêu cầu chưa được chấp nhận'}>
    <Stack spacing="xs">
      {submitted && <Text size="sm">Đã gửi: {submitted.snapshotId} · {submitted.algorithm} · {submitted.minsupMode}: {String(submitted.minsupValue)}</Text>}
      {error && <Text>{runErrorMessage(error)}</Text>}
      {phase === 'submitting' && <Text>Rời trang hoặc hủy chờ không hủy thực thi trên máy chủ.</Text>}
      {phase === 'uncertain' && <Text>RUN có thể đã được tạo. Hãy kiểm tra lịch sử trước khi gửi lại và giữ mã yêu cầu để đối chiếu.</Text>}
      {error?.requestId && <Text size="sm">Mã yêu cầu: {error.requestId}</Text>}
      {['uncertain', 'rejected'].includes(phase) && <Button size="xs" variant="outline" onClick={onReset}>Tạo yêu cầu mới và kiểm tra lại</Button>}
    </Stack>
  </Alert>;
}
