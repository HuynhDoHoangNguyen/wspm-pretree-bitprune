# INV-03 — Hợp đồng API hóa đơn nội bộ

Hợp đồng này dùng [quy tắc nghiệp vụ INV-01](../docs/database/invoice-business-spec.md)
và [schema V6](src/main/resources/db/migration/V6__invoice_schema.sql).
Các request gửi access token trong header `Authorization: Bearer …`. Response
riêng tư dùng `Cache-Control: no-store`. Response JSON thành công có
`code`, `message`, `requestId` và `data`, với `requestId` khớp `X-Request-Id`.

## Admin

| Method và path | Query hoặc body | Kết quả |
|---|---|---|
| GET `/api/v1/admin/orders/invoice-preview` | `orderNumber` bắt buộc | `200` với `Preview`, hoặc `404` nếu mã đơn không tồn tại. |
| POST `/api/v1/admin/orders/{orderId}/invoice` | JSON `{"previewVersion":"<version>"}` | `201` với `Detail` và `Location` khi phát hành mới. `200` với cùng chứng từ khi đơn đã phát hành. |
| GET `/api/v1/admin/invoices` | `page`, `size`, `invoiceNumber`, `orderNumber`, `from`, `to` | `200` với `Page`. |
| GET `/api/v1/admin/invoices/{invoiceId}` | | `200` với `Detail`, hoặc `404`. |

`orderNumber` là mã đơn người dùng nhập. UI lấy `orderId` và
`previewVersion` từ cùng một bản xem trước để gọi POST. Khi `eligible` là
`false`, hiển thị `reasons`. Nếu `existingInvoice` có giá trị, UI mở hóa đơn
đã phát hành bằng `existingInvoice.invoiceId`.

`page` bắt đầu từ 0, mặc định 0. `size` từ 1 đến 100, mặc định 20. Bộ lọc
`invoiceNumber` và `orderNumber` so khớp nguyên mã. `from` bao gồm mốc đầu,
`to` loại trừ mốc cuối. Mốc thời gian dùng ISO 8601 có offset và phải biểu
diễn được chính xác ở độ phân giải microsecond. Danh sách sắp theo
`issuedAt` giảm dần và `invoiceId` giảm dần khi cùng thời điểm.

## Customer

| Method và path | Query | Kết quả |
|---|---|---|
| GET `/api/v1/me/invoices` | `page`, `size` | `200` với `Page` của khách gắn với tài khoản đang đăng nhập. |
| GET `/api/v1/me/invoices/{invoiceId}` | | `200` với `Detail` thuộc khách, hoặc `404`. |

Nếu tài khoản Customer chưa liên kết khách, danh sách rỗng. ID của hóa đơn
thuộc khách khác trả cùng lỗi `404` với ID không tồn tại. Dùng lại truy vấn
chi tiết theo chủ sở hữu cho endpoint PDF ở INV-05.

## DTO trong `data`

- **Preview** có `orderId`, `orderNumber`, `eligible`, `previewVersion`,
  `reasons[]` (mỗi lý do có `code` và `message`), `document` và
  `existingInvoice` (Summary). `previewVersion` chỉ có giá trị khi đủ điều
  kiện. Nếu đã phát hành, `document` và `previewVersion` là null, còn
  `existingInvoice` có giá trị.
- **Page** có `page`, `size`, `totalElements` và `items[]` (Summary).
- **Summary** có `invoiceId`, `invoiceNumber`, `orderNumber`, `issuedAt`,
  `currencyCode` và `grandTotal`.
- **Detail** có `invoiceId`, `invoiceNumber`, `issuedAt` và `document`.
- **Document** có `orderNumber`, `seller`, `buyer`, `buyerAddressType`,
  `totals`, `payment` và `items[]`. `seller` và `buyer` chứa `name` và
  `address`. `buyerAddressType` là `BILLING` hoặc `SHIPPING`.
  `totals` chứa `currencyCode`, `listSubtotal`, `comboDiscountTotal`,
  `otherDiscountTotal`, `shippingFee`, `taxTotal` và `grandTotal`.
  `payment` chứa `method`, `paidAmount` và `paidAt`. Dòng hàng chứa
  `position`, `sku`, `productName`, `comboName`, `quantity`,
  `listUnitPrice`, `allocatedDiscountAmount` và `lineTotal`. Bản xem
  trước bị chặn có thể thiếu người mua hoặc thông tin thanh toán.

ID, tổng số bản ghi và các khoản tiền dùng chuỗi. Thời điểm trả dạng ISO UTC.
Dòng hàng sắp theo `position` tăng dần. Hóa đơn đã phát hành hiển thị snapshot.

## Lỗi và cấu hình

| HTTP | Mã | Xử lý |
|---|---|---|
| 400 | `VALIDATION_FAILED` hoặc `MALFORMED_REQUEST` | Hiển thị lỗi request. |
| 401 | `AUTHENTICATION_REQUIRED` | Yêu cầu đăng nhập. |
| 403 | `ACCESS_DENIED` | Chặn truy cập. |
| 404 | `RESOURCE_NOT_FOUND` | Đơn hoặc hóa đơn không tìm thấy trong phạm vi được phép. |
| 409 | `INVOICE_NOT_ELIGIBLE` | Hiển thị `details[]` của đơn. |
| 409 | `STALE_INVOICE_PREVIEW` | Tải lại bản xem trước trước khi xác nhận. |
| 413 | `PAYLOAD_TOO_LARGE` | Giới hạn JSON xác nhận là 1 KiB. |
| 503 | `SERVICE_UNAVAILABLE` | Cho người dùng thử lại nếu hệ thống tạm thời không thể phát hành. |

Cấu hình `INVOICE_SELLER_NAME` và `INVOICE_SELLER_ADDRESS` trên backend.
Thiếu dữ liệu này, bản xem trước trả `SELLER_DETAILS_MISSING` và chặn phát hành
mới. Mã lý do khác gồm `ORDER_NOT_COMPLETED`, `ORDER_TOTAL_NOT_POSITIVE`,
`ORDER_CURRENCY_INVALID`, `BUYER_ADDRESS_MISSING`, `PAYMENT_UNCONFIRMED`, `PAYMENT_REFUNDED`,
`PAYMENT_MISMATCH`, `ORDER_ITEMS_MISSING` và `ORDER_TOTALS_INCONSISTENT`.
