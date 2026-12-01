import BackButton from 'components/BackButton/BackButton';
import React, { useEffect, useState } from 'react';
import { Alert, Button, Group, NativeSelect, Paper, Stack, Table, Text, TextInput } from '@mantine/core';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { runResultApi } from 'api/admin/data-mining';
import { isRunId } from 'api/admin/data-mining/mining-run-response';
import { isPatternKind, PatternKind } from 'api/admin/data-mining/run-results';
import useTitle from 'hooks/use-title';
import { useWorkspaceRead } from './useWorkspaceRead';
import { ReadError } from './WorkspacePanels';
import RunResultExportButton from './RunResultExportButton';
import AdminPageHeader from './AdminPageHeader';

const MAX_PAGE = 100000;

function parsePage(value: string) {
  return /^[1-9][0-9]{0,5}$/.test(value) && Number(value) <= MAX_PAGE ? Number(value) : null;
}

export default function PatternsPage() {
  useTitle('Mẫu khai phá');
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const origin = (location.state as { runReturnTo?: { returnTo?: string } } | null)?.runReturnTo;
  const history = typeof origin?.returnTo === 'string' && origin.returnTo.startsWith('/admin/mining-runs?')
    ? origin.returnTo : '/admin/mining-runs?tab=history';
  const runId = params.get('runId') || '';
  const requestedView = params.get('view') === 'published' ? 'published' : params.get('view') === 'staging' ? 'staging' : 'auto';
  const requestedKind = params.get('kind');
  const kind = isPatternKind(requestedKind) ? requestedKind : undefined;
  const page = parsePage(params.get('page') || '1') ?? 1;
  const [pageInput, setPageInput] = useState(String(page));
  const [pageError, setPageError] = useState(false);
  useEffect(() => { setPageInput(String(page)); setPageError(false); }, [runId, page, kind]);
  const [input, setInput] = useState(runId);
  const [inputError, setInputError] = useState(false);
  useEffect(() => { setInput(runId); setInputError(false); }, [runId]);
  const valid = isRunId(runId);
  const read = useWorkspaceRead(valid ? `patterns:${runId}:${page}:${requestedView}:${kind ?? 'all'}` : '', async signal => {
    let selected: 'auto' | 'published' | 'staging' = requestedView;
    if (selected === 'auto') {
      const metadata = await runResultApi.metadata(runId, signal);
      selected = metadata.publishedReadable ? 'published' : 'staging';
    }
    if (signal.aborted) throw new Error('Read aborted');
    return kind ? runResultApi.patterns(runId, page, signal, selected, kind) : runResultApi.patterns(runId, page, signal, selected);
  });
  const result = read.loading ? null : read.value;
  const view = result ? (result.result.publishedReadable ? 'published' : 'staging') : requestedView === 'auto' ? null : requestedView;
  const patternParams = (next: number, filter?: PatternKind) => ({
    page: String(next), ...(view ? { view } : {}), ...(filter ? { kind: filter } : {}),
  });
  const move = (next: number) => setParams({ runId, ...patternParams(next, kind) }, { state: location.state });
  const lastPage = result ? (BigInt(result.total) + BigInt(result.size - 1)) / BigInt(result.size) : BigInt(0);
  const maxPage = Math.max(1, lastPage > BigInt(MAX_PAGE) ? MAX_PAGE : Number(lastPage));
  return <Stack spacing="lg" mb={30}>
    <AdminPageHeader title="Mẫu khai phá" description="Duyệt các mẫu đã lưu theo từng lần chạy khai phá."/>
    <Group>
      <BackButton to={history}>Lịch sử run</BackButton>
      {valid && <Button component={Link} to={'/admin/mining-runs/' + runId}
        state={origin} variant="light">Chi tiết run</Button>}
    </Group>
    <Paper withBorder p="md" radius="md"><form onSubmit={event => {
      event.preventDefault();
      if (!isRunId(input.trim())) { setInputError(true); return; }
      setInputError(false); setParams({ runId: input.trim(), page: '1' });
    }}><Group align="flex-start">
        <TextInput label="Run ID" value={input} onChange={event => setInput(event.currentTarget.value)}
          error={inputError ? 'Nhập UUID chữ thường hợp lệ.' : undefined} style={{ flex: 1, minWidth: 220 }}/>
        <Button type="submit" mt={25}>Mở kết quả</Button>
      </Group></form></Paper>
    {!runId && <Text>Chọn run từ lịch sử hoặc nhập Run ID. Trang tự chọn kết quả đã công bố khi server xác minh được.</Text>}
    {!!runId && !valid && <Alert color="yellow" role="alert">Run ID trên URL chưa hợp lệ. Nhập UUID chữ thường để tiếp tục.</Alert>}
    {valid && <>
      {view === 'published' ? <Text size="sm" weight={600}>Kết quả đã công bố</Text> :
        view === 'staging' ? <Alert color="yellow">Kết quả tạm (staging), chưa đủ điều kiện bàn giao Combo.</Alert> : null}
      {result && view && <Group>
        <RunResultExportButton key={runId + view} runId={runId} view={view}/>
        {kind && <Text size="xs" color="dimmed">Tệp tải xuống chứa toàn bộ mẫu của RUN.</Text>}
      </Group>}
      <Group position="apart"><Text size="sm" style={{ overflowWrap: 'anywhere' }}>Run: {runId}</Text>
        <Button onClick={read.refresh} disabled={read.loading}>Làm mới danh sách</Button></Group>
      <NativeSelect label="Loại mẫu" value={kind ?? ''} style={{ maxWidth: 280 }} onChange={event => {
        const value = event.currentTarget.value;
        setParams({ runId, ...patternParams(1, isPatternKind(value) ? value : undefined) }, { state: location.state });
      }} data={[
        { value: '', label: 'Tất cả' },
        { value: 'SAME_ORDER_BUNDLE', label: 'Mua cùng đơn' },
        { value: 'SEQUENTIAL_CROSS_SELL', label: 'Mua theo thứ tự' },
        { value: 'MIXED_SEQUENCE', label: 'Kết hợp' },
      ]}/>
      {read.loading && <Text role="status">Đang tải pattern…</Text>}
      {read.error && (read.error.status === 409 ? <Alert color="yellow" role="alert" title="Chưa thể đọc kết quả Pattern">
        <Text>Chế độ đọc chưa khả dụng, hoặc metadata/kết quả chưa nhất quán. Kiểm tra trạng thái công bố trước khi tiếp tục.</Text>
        {read.error.requestId && <Text size="xs">Mã yêu cầu: {read.error.requestId}</Text>}
        <Button variant="subtle" onClick={read.refresh}>Thử lại</Button>
        {requestedView === 'staging' && <Button variant="subtle" onClick={() => setParams({ runId, page: '1', ...(kind ? { kind } : {}) }, { state: location.state })}>Tự chọn kết quả theo trạng thái công bố</Button>}
        <Button component={Link} to={'/admin/mining-runs/' + runId} variant="subtle">Kiểm tra trạng thái công bố tại chi tiết run</Button>
      </Alert> : <ReadError error={read.error} retry={read.refresh}/>)}
      {result && <>
        <Text>Pattern đã lưu tại thời điểm đọc: <strong>{result.result.storedPatternCount}</strong>
          {kind && <> · Khớp bộ lọc: <strong>{result.total}</strong></>}</Text>
        {!result.items.length ? <Text role="status">{page === 1
          ? (kind ? 'Không có pattern khớp loại đã chọn.' : view === 'published' ? 'Kết quả đã công bố có 0 pattern.' : 'Chưa có pattern trong staging tại thời điểm đọc. Điều này không chứng minh engine tìm được 0 pattern.')
          : 'Trang này không có pattern. Hãy về trang đầu hoặc nhập một số trang hợp lệ.'}</Text>
          : <div style={{ overflowX: 'auto' }}><Table striped highlightOnHover aria-label={view === 'published' ? 'Pattern đã công bố' : 'Pattern staging'} style={{ minWidth: 760 }}>
            <thead><tr><th>Pattern (mã item)</th><th>Support tuyệt đối</th><th>Tỷ lệ support</th><th>Pattern weight</th><th>Weighted support</th><th>Cấu trúc</th></tr></thead>
            <tbody>{result.items.map(p => <tr key={p.patternId}>
              <td><Text component="code" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{p.canonicalPattern}</Text>
                <Text size="xs" color="dimmed">ID: {p.patternId}</Text>
                <Button component={Link} size="xs" variant="subtle" aria-label={'Xem chi tiết pattern ' + p.patternId}
                  to={'/admin/patterns/' + runId + '/' + p.patternId + '?' + new URLSearchParams(patternParams(page, kind)).toString()} state={location.state}>Xem chi tiết</Button></td>
              <td>{p.supportAbs}</td><td>{p.supportRatio}</td><td>{p.patternWeight}</td><td>{p.weightedSupport}</td>
              <td>{p.itemsetCount} itemset · {p.patternItemCount} item</td>
            </tr>)}</tbody>
          </Table></div>}
        <Group position="apart" align="flex-end">
          <Group><Button variant="default" disabled={page === 1} onClick={() => move(1)}>Trang đầu</Button>
            <Button variant="default" disabled={page === 1} onClick={() => move(page - 1)}>Trang trước</Button>
            <Text>Trang {page}</Text><Button variant="default" disabled={page >= maxPage} onClick={() => move(page + 1)}>Trang sau</Button>
            <Button variant="default" disabled={page === maxPage} onClick={() => move(maxPage)}>Trang cuối</Button></Group>
          <form onSubmit={event => {
            event.preventDefault();
            const next = parsePage(pageInput.trim());
            if (next === null || next > maxPage) { setPageError(true); return; }
            setPageError(false);
            setPageInput(String(next));
            if (next !== page) move(next);
          }}>
            <Group align="flex-start" spacing="xs">
              <TextInput size="sm" label="Số trang" description={'Từ 1 đến ' + maxPage} inputMode="numeric"
                value={pageInput} onChange={event => { setPageInput(event.currentTarget.value); setPageError(false); }}
                error={pageError ? 'Nhập số nguyên từ 1 đến ' + maxPage + '.' : undefined} style={{ width: 160 }}/>
              <Button type="submit" size="sm" variant="light" sx={{ alignSelf: 'flex-start', marginTop: 41 }}>Đến trang</Button>
            </Group>
          </form>
        </Group>
        <details><summary>Thông tin sắp xếp và kiểm chứng</summary>
          <Text size="sm" mt="xs">Thứ tự: support giảm dần → weight giảm dần → ID giảm dần.
            {view === 'published' ? ' Kết quả mỗi lần đọc được kiểm chứng với manifest công bố.' : ' Dữ liệu staging có thể thay đổi giữa các lần đọc. Danh sách staging chưa xác minh temporal rows.'}
            {' '}Mở chi tiết để xem ranh giới itemset và tên/SKU snapshot.</Text>
        </details>
        <Text size="xs" color="dimmed">Chính sách weight: EQ2_EQ3_ARITHMETIC_MEAN_V1. Các giá trị được hiển thị từ API.</Text>
      </>}
    </>}
  </Stack>;
}
