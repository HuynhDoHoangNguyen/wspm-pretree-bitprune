const vietnamTime = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh',
});

export function formatVietnamTime(iso: string | null) {
  return iso ? vietnamTime.format(new Date(iso)) : 'Chưa ghi nhận';
}

export function formatDecimalAmount(amount: string, currency?: string) {
  const [integer, fraction] = amount.split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return grouped + (fraction ? ',' + fraction : '') + (currency ? '\u00a0' + currency : '');
}
