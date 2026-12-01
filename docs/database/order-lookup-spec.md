# ORD-01 — Đặc tả tra cứu đơn hàng

**Phạm vi:** danh sách và chi tiết đơn cho Admin và khách hàng. Đặc tả này
là đầu vào cho ORD-02 (API), ORD-03 (Admin), ORD-04 (khách) và ORD-05 (kiểm thử).
Checkout, ghi nhận thanh toán, cập nhật/hủy đơn và phát hành hóa đơn thuộc các
luồng nghiệp vụ riêng.

## 1. Nguồn và hiện trạng

| Nguồn | Bằng chứng |
|---|---|
| [Flyway V2](../../backend/src/main/resources/db/migration/V2__complete_laptop_combo_schema.sql) | `ORDERS`, `ORDER_ITEM`, `CUSTOMER`, `ORDER_ADDRESS`, `ORDER_STATUS_HISTORY`, `PAYMENT`, `ORDER_APPLIED_COMBO`. `order_number` duy nhất. Mỗi đơn có tối đa một thanh toán và một địa chỉ mỗi loại. |
| [Flyway V6](../../backend/src/main/resources/db/migration/V6__invoice_schema.sql) | Một hóa đơn cho mỗi đơn, liên kết bằng cặp `order_id` và `customer_id`. |
| [App.tsx](../../frontend/src/App.tsx), [ClientOrder](../../frontend/src/pages/client-order/ClientOrder.tsx), [ClientOrderDetail](../../frontend/src/pages/client-order-detail/ClientOrderDetail.tsx) | Đang có màn Admin `/admin/order` và màn khách `/order`, `/order/detail/:code`. Màn khách gọi API cũ dưới `/client-api/orders` và dùng mã trạng thái số. |
| [OrderResponse](../../backend/src/main/java/vn/edu/wspm/backend/dto/order/OrderResponse.java), [OrderRepository](../../backend/src/main/java/vn/edu/wspm/backend/repositories/OrderRepository.java), [OrderItemEntity](../../backend/src/main/java/vn/edu/wspm/backend/entities/OrderItemEntity.java) | DTO, repository và entity hiện có chỉ bao phủ một phần dữ liệu cần đọc. Qua rà soát controller, chưa có API tra cứu danh sách/chi tiết đơn tổng quát khớp với các màn cũ. |
| [InvoiceController](../../backend/src/main/java/vn/edu/wspm/backend/controllers/api/v1/invoice/InvoiceController.java), [InvoiceOrderRepository](../../backend/src/main/java/vn/edu/wspm/backend/repositories/invoice/InvoiceOrderRepository.java), [OrderExportController](../../backend/src/main/java/vn/edu/wspm/backend/controllers/api/v1/admin/OrderExportController.java) | Hiện có tra cứu nguồn để phát hành hóa đơn và xuất CSV. Invoice cung cấp mẫu quyền theo vai trò, phân trang và phản hồi lỗi. |

### Kiểm kê MySQL local ngày 2026-12-01

Đọc `wspm_combo` trên MySQL 8.4.13 bằng giao dịch `READ ONLY`. Flyway V1–V6
đều có `success = 1`. Các cột dưới đây đếm số **đơn** có bản ghi tương ứng.
“Có TK” nghĩa là khách sở hữu có `CUSTOMER.user_id`. “Giao hàng” và “Lập hóa
đơn” trong nhóm địa chỉ lần lượt là `SHIPPING` và `BILLING`.

| Nguồn | Trạng thái | Số đơn | Có TK | Có dòng hàng | Có địa chỉ giao hàng | Có địa chỉ lập hóa đơn | Có thanh toán | Có combo | Có hóa đơn | Có lịch sử | Có checkout |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `IMPORT` | `CANCELLED` | 50 | 50 | 50 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| `IMPORT` | `COMPLETED` | 900 | 900 | 900 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| `IMPORT` | `PENDING_PAYMENT` | 50 | 50 | 50 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| `INVOICE_DEMO` | `COMPLETED` | 1 | 1 | 1 | 0 | 1 | 1 | 0 | 1 | 0 | 0 |
| `SYNTHETIC_SEEDER2` | `COMPLETED` | 65 | 3 | 65 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **Tổng** | | **1.066** | **1.004** | **1.066** | **0** | **1** | **1** | **0** | **1** | **0** | **0** |

Có 2.800 dòng hàng, gồm 2.705 `IMPORT`, 1 `INVOICE_DEMO` và 94
`SYNTHETIC_SEEDER2`. Tất cả có SKU và tên sản phẩm đã lưu khác chuỗi rỗng.
Có 1.065/1.066 đơn (99,91%) thiếu bản ghi thanh toán, 1.066/1.066 đơn
(100%) thiếu địa chỉ giao hàng và 62/1.066 đơn (5,82%) chưa có tài khoản
khách liên kết.
Có 147 hồ sơ khách, trong đó 106 hồ sơ liên kết tài khoản. Số đơn và số hồ sơ
khách là hai nhóm đếm riêng. 65 đơn và 94 dòng hàng của `SYNTHETIC_SEEDER2`
khớp tiêu chí trong [seeder2.sql](../demo/combo-demo/data/seeder2.sql).

`NOT VERIFIED` đối với đơn được tạo qua luồng checkout đang chạy và đơn có
combo áp dụng phát sinh qua ứng dụng. Cả hai nhóm đều chưa có bản ghi phù hợp
trong lần kiểm kê. Mẫu combo bên dưới lấy từ fixture Invoice.

## 2. Trường hiển thị theo màn

### Admin — Danh sách

| Hiển thị | Trường trả về và nguồn | Quy tắc |
|---|---|---|
| Mã đơn | `orderNumber` ← `ORDERS.order_number` | Mã để tìm kiếm và mở chi tiết. |
| Ngày đặt | `orderedAt` ← `ORDERS.ordered_at` | Hiển thị giờ Việt Nam. |
| Khách hàng | `customerId` ← `ORDERS.customer_id` | Admin dùng mã khách để nhận diện. |
| Trạng thái đơn | `status` ← `ORDERS.status` | Nhãn tiếng Việt theo bảng trạng thái. |
| Thanh toán | `paymentStatus` ← `PAYMENT.status` cùng đơn | `null` hiển thị **Chưa có thông tin thanh toán**. |
| Tổng phải trả | `grandTotal`, `currencyCode` ← `ORDERS` | Tổng đã lưu kèm loại tiền. |
| Xem chi tiết | `orderNumber` | Mở đúng đơn và giữ bộ lọc/trang khi quay lại. |

### Admin — Chi tiết

| Hiển thị | Trường trả về và nguồn | Quy tắc |
|---|---|---|
| Tổng quan | `orderNumber`, `orderedAt`, `status`, `completedAt`, `source`, `customerId` ← `ORDERS` | Chỉ hiện mốc hoàn tất khi có giá trị. `source` và `customerId` phục vụ đối chiếu Admin. |
| Dòng sản phẩm | `items[]` ← `ORDER_ITEM` | Dùng tên/SKU đã lưu, số lượng, đơn giá, giảm đã phân bổ và thành tiền. Xếp theo `order_item_id ASC`. |
| Combo đã áp dụng | `appliedCombos[]` ← `ORDER_APPLIED_COMBO` cùng đơn | Hiện tên và giảm giá đã lưu. Dòng hàng liên kết qua `order_applied_combo_id` cùng đơn. |
| Tổng hợp tiền | `totals` ← `ORDERS` | Tiền hàng, giảm combo, giảm khác, phí giao hàng, thuế và tổng phải trả. |
| Địa chỉ giao hàng | `shippingAddress` ← `ORDER_ADDRESS` loại `SHIPPING` | Gồm người nhận, số điện thoại và địa chỉ đã lưu. Thiếu bản ghi hiện **Chưa có thông tin giao hàng**. |
| Thanh toán | `payment` ← `PAYMENT` | Phương thức, trạng thái, loại tiền, số đã thu, số đã hoàn và mốc thu tiền nếu có. |
| Lịch sử trạng thái | `statusHistory[]` ← `ORDER_STATUS_HISTORY` | Hiện mốc thời gian, trạng thái trước/sau và lý do nếu có. Sắp `created_at DESC, order_status_history_id DESC`. Nếu rỗng thì ẩn mục. |
| Hóa đơn | `invoice` ← `INVOICE` cùng cặp `order_id`, `customer_id` | Có bản ghi thì hiện số hóa đơn và liên kết xem. Khi thiếu, hiện **Chưa có hóa đơn**. |

### Khách — Đơn hàng của tôi

| Hiển thị | Trường trả về và nguồn | Quy tắc |
|---|---|---|
| Mã đơn, ngày đặt, trạng thái | `orderNumber`, `orderedAt`, `status` ← `ORDERS` thuộc khách | Dùng cùng nhãn với Admin. |
| Tổng phải trả | `grandTotal`, `currencyCode` ← `ORDERS` thuộc khách | Tổng đã lưu kèm loại tiền. |
| Xem chi tiết | `orderNumber` thuộc khách | Mỗi lần mở chi tiết đều xác định lại quyền ở backend. |

### Khách — Chi tiết

| Hiển thị | Trường trả về và nguồn | Quy tắc |
|---|---|---|
| Tổng quan | `orderNumber`, `orderedAt`, `status`, `completedAt` ← `ORDERS` thuộc khách | Mốc hoàn tất chỉ hiện khi có giá trị. |
| Dòng sản phẩm và combo | `items[]`, `appliedCombos[]` ← các bản ghi cùng đơn | Hiện SKU, tên, số lượng, đơn giá, giảm giá, thành tiền và tên combo đã áp dụng. |
| Tổng hợp tiền | `totals` ← `ORDERS` thuộc khách | Các khoản đã lưu và tổng phải trả. |
| Địa chỉ và thanh toán | `shippingAddress`, `payment` ← bản ghi cùng đơn | Cùng quy tắc dữ liệu thiếu như Admin. |
| Hóa đơn | `invoice` ← hóa đơn đã phát hành của chính đơn | Có bản ghi thì hiện số và liên kết **Xem hóa đơn**. |

Danh sách và chi tiết chỉ trả các trường đã định cho từng vai trò. Kết quả phía
khách loại khỏi dữ liệu trả về `customerId`, `source`, lịch sử nội bộ và thông tin
người thao tác. Cả hai phía chỉ cần thông tin thanh toán tổng hợp. Mã giao dịch
cổng thanh toán, dữ liệu webhook và địa chỉ lập hóa đơn thuộc các luồng riêng.

## 3. Quy ước dữ liệu và quyền

- **Dữ liệu lúc đặt.** `sku_snapshot`, `product_name_snapshot`,
  `combo_name_snapshot` và các khoản tiền đã lưu là nguồn hiển thị. Nếu bản ghi
  cũ có tên hoặc SKU trống thì dùng nhãn **Chưa có dữ liệu** tại ô tương ứng.
  `items = []` hiển thị **Chưa có dòng sản phẩm**. Chi tiết của đơn vẫn truy cập
  được khi thiếu một nhóm thông tin.
- **Địa chỉ.** Chỉ dùng bản ghi `SHIPPING` của đơn. `BILLING` được dùng theo
  quy tắc riêng của hóa đơn. Sửa địa chỉ tài khoản sau khi đặt cũng không đổi
  địa chỉ giao hàng của đơn cũ.
- **Tiền.** Dùng chuỗi thập phân hai chữ số sau dấu chấm từ `DECIMAL(19,2)`
  và loại tiền của từng nhóm. `totals` có `listSubtotal`, `comboDiscountTotal`,
  `otherDiscountTotal`, `shippingFee`, `taxTotal`, `grandTotal`, `currencyCode`.
  `items` có `sku`, `productName`, `quantity`, `listUnitPrice`,
  `allocatedDiscountAmount`, `lineTotal`, `comboName` (có thể `null`).
  `appliedCombos` chứa `comboName`, `discountAmount`, `currencyCode`. Giao diện
  định dạng số để đọc, giữ độ chính xác và dùng `grandTotal` đã lưu.
- **Thanh toán.** `payment = null` khi thiếu bản ghi. Khi có, trả `method`,
  `status`, `currencyCode`, `paidAmount`, `refundedAmount`, `paidAt`.
  `PENDING` hiển thị **Chờ thanh toán**. `COD` chỉ là phương thức. Ngay cả đơn
  `COMPLETED` vẫn có thể thiếu dữ liệu thu tiền. Khi nhóm thanh toán có loại tiền
  khác tổng đơn, hiển thị mỗi nhóm theo loại tiền của chính nó.
- **Thời gian.** Đọc `DATETIME(6)` theo quy ước lưu UTC đã dùng trong
  [OrderExportRepository](../../backend/src/main/java/vn/edu/wspm/backend/repositories/export/OrderExportRepository.java).
  API trả ISO-8601 có `Z`. Giao diện định dạng `vi-VN`, múi giờ `Asia/Ho_Chi_Minh`.
- **Hóa đơn.** `invoice` là `null` hoặc gồm `invoiceId` dạng chuỗi và
  `invoiceNumber`. Dẫn tới `/admin/invoices/:invoiceId` hoặc
  `/account/invoices/:invoiceId` theo vai trò. Chức năng xem trước, kiểm tra đủ
  điều kiện và phát hành thuộc [luồng Invoice hiện có](invoice-business-spec.md).

| Trạng thái đơn | Nhãn | Trạng thái thanh toán | Nhãn |
|---|---|---|---|
| `PENDING_PAYMENT` | Chờ thanh toán | `PENDING` | Chờ thanh toán |
| `PAID` | Đã thanh toán | `AUTHORIZED` | Đã ủy quyền thanh toán |
| `PROCESSING` | Đang xử lý | `PAID` | Đã thanh toán |
| `COMPLETED` | Hoàn tất | `PARTIALLY_REFUNDED` | Đã hoàn tiền một phần |
| `CANCELLED` | Đã hủy | `REFUNDED` | Đã hoàn tiền |
| `EXPIRED` | Hết hạn | `FAILED` | Thanh toán thất bại |
| `RETURNED` | Đã trả hàng | `CANCELLED` | Thanh toán đã hủy |
| `REFUNDED` | Đã hoàn tiền | | |

| Danh tính | Danh sách Admin | Chi tiết Admin | Danh sách của tôi | Chi tiết của tôi |
|---|---|---|---|---|
| Admin | Tất cả đơn | Đơn tồn tại | `403` nếu thiếu vai trò `CUSTOMER` | `403` nếu thiếu vai trò `CUSTOMER` |
| Khách có liên kết, sở hữu đơn | `403` | `403` | Chỉ các đơn của mình | `200` |
| Khách có liên kết, xem đơn của người khác | `403` | `403` | Chỉ các đơn của mình | `404 RESOURCE_NOT_FOUND` |
| Khách đăng nhập, chưa liên kết hồ sơ khách | `403` | `403` | `200`, danh sách rỗng | `404 RESOURCE_NOT_FOUND` |
| Chưa xác thực | `401` | `401` | `401` | `401` |

Quyền Admin và Customer được kiểm tra theo từng nhóm route. Nếu danh tính có
cả hai vai trò, route `/me` vẫn chỉ đọc đơn của hồ sơ khách liên kết. Danh sách
(cả tổng số kết quả) và chi tiết đều gắn chủ sở hữu trong truy vấn qua quan hệ
`CUSTOMER.user_id` → `CUSTOMER.customer_id` → `ORDERS.customer_id`. Đơn không
tồn tại trả cùng phản hồi `404 RESOURCE_NOT_FOUND` như đơn ngoài phạm vi khách.

## 4. Hợp đồng đọc chuyển sang ORD-02

| Phương thức và đường dẫn đề xuất | Tham số |
|---|---|
| `GET /api/v1/admin/orders` | `page`, `size`, `orderNumber`, `status` |
| `GET /api/v1/admin/orders/detail` | `orderNumber` bắt buộc |
| `GET /api/v1/me/orders` | `page`, `size`, `orderNumber`, `status` |
| `GET /api/v1/me/orders/detail` | `orderNumber` bắt buộc |

- Tìm theo toàn bộ `order_number` bằng phép bằng của DB, theo collation của cột.
  MySQL local dùng `utf8mb4_0900_ai_ci` cho `ORDERS.order_number`. Hiển thị mã gốc
  trả về từ bản ghi. Dùng query parameter để mã có ký tự dành riêng được mã hóa
  như dữ liệu. `order_id` dùng để liên kết nội bộ. UI giữ `/admin/order` và
  `/order` làm lối vào danh sách. ORD-03/04 xử lý điều hướng chi tiết và giữ
  tương thích với liên kết khách hiện có `/order/detail/:code`.
- `page` bắt đầu từ 0. API mặc định 20 dòng, nhận `size` từ 1 đến 100 và xác
  thực offset theo giới hạn repository. Sắp `ordered_at DESC, order_id DESC`.
  `status` là một mã trong bảng trên. Mã đơn tối đa 60 ký tự, bỏ khoảng trắng
  hai đầu, từ chối chuỗi rỗng đã truyền và ký tự điều khiển. Dùng quy ước lỗi
  tham số chung cho khóa lạ, trùng khóa hoặc giá trị sai kiểu (`400`).
- Dùng phong bì `ApiResponse` theo Invoice. `data` của danh sách gồm `page`,
  `size`, `totalElements` (chuỗi số) và `items`. Khi bộ lọc hợp lệ và chưa có
  đơn phù hợp, trả `200` với `items: []`. Giao diện giữ bộ lọc và trang trên URL,
  đưa về trang đầu khi đổi bộ lọc, có trạng thái đang tải, rỗng và thử lại khi lỗi.
- `data` của chi tiết gồm các trường tổng quan theo vai trò, `items`,
  `appliedCombos`, `totals`, `shippingAddress`, `payment`, `invoice` và
  `statusHistory` cho Admin. `shippingAddress` là `null` hoặc gồm
  `recipientName`, `phone`, `addressLine`, `wardName`, `districtName`,
  `provinceName`, `postalCode`, `countryCode`. Mỗi mục lịch sử có
  `fromStatus`, `toStatus`, `changedAt`, `reason`.
- ORD-02 ưu tiên truy vấn phân trang theo đơn, đọc phần chi tiết sau khi xác
  định đúng đơn trong phạm vi quyền. Ước lượng chi phí truy vấn và nhu cầu chỉ
  mục ở bước triển khai bằng kế hoạch thực thi và dữ liệu kiểm thử.

Ví dụ `data` phía khách cho một đơn local thiếu địa chỉ, thanh toán và hóa đơn:

```json
{
  "page": 0,
  "size": 20,
  "totalElements": "1",
  "items": [
    {
      "orderNumber": "s2-history-mixed",
      "orderedAt": "2026-11-02T00:00:01Z",
      "status": "COMPLETED",
      "grandTotal": "4650000.00",
      "currencyCode": "VND"
    }
  ]
}
```

Ví dụ danh sách giả định đang lọc theo đúng mã đơn. Ví dụ `data` đầy đủ cho
chi tiết cùng đơn ở phía khách:

```json
{
  "orderNumber": "s2-history-mixed",
  "orderedAt": "2026-11-02T00:00:01Z",
  "status": "COMPLETED",
  "completedAt": "2026-11-02T00:00:01Z",
  "items": [
    {
      "sku": "SV3V2-P06", "productName": "Bàn phím Lenovo", "quantity": 1,
      "listUnitPrice": "250000.00", "allocatedDiscountAmount": "0.00",
      "lineTotal": "250000.00", "comboName": null
    },
    {
      "sku": "SV3V2-P12", "productName": "Chuột gaming Logitech G502 Hero", "quantity": 1,
      "listUnitPrice": "1100000.00", "allocatedDiscountAmount": "0.00",
      "lineTotal": "1100000.00", "comboName": null
    },
    {
      "sku": "SV3V2-P05", "productName": "Loa Bluetooth JBL Flip 3", "quantity": 1,
      "listUnitPrice": "1800000.00", "allocatedDiscountAmount": "0.00",
      "lineTotal": "1800000.00", "comboName": null
    },
    {
      "sku": "SV3V2-P04", "productName": "Loa Bose MediaMate", "quantity": 1,
      "listUnitPrice": "1500000.00", "allocatedDiscountAmount": "0.00",
      "lineTotal": "1500000.00", "comboName": null
    }
  ],
  "appliedCombos": [],
  "totals": {
    "currencyCode": "VND", "listSubtotal": "4650000.00", "comboDiscountTotal": "0.00",
    "otherDiscountTotal": "0.00", "shippingFee": "0.00", "taxTotal": "0.00", "grandTotal": "4650000.00"
  },
  "shippingAddress": null,
  "payment": null,
  "invoice": null
}
```

## 5. Mẫu đối chiếu và tiêu chí chuyển bước

| Ca | Nguồn và mức đối chiếu | Kết quả cần đạt khi triển khai |
|---|---|---|
| Đơn thường có địa chỉ giao hàng và thanh toán | `DEMO-PLAIN-01` trong [fixture Invoice](../../backend/src/test/resources/invoice/source-orders.sql), xác nhận từ SQL nguồn | Admin thấy một dòng hàng, tổng 530.000 VND và thanh toán `BANK_TRANSFER / PAID`. Đơn thuộc hồ sơ khách chưa liên kết tài khoản. |
| Đơn combo | `DEMO-COMBO-01` trong fixture Invoice, xác nhận từ SQL nguồn. Đơn combo trên DB local **NOT VERIFIED**. | Hiện hai dòng dùng cùng combo đã lưu, giảm phân bổ 60.000 và 40.000 VND, tổng giảm combo 100.000 VND, tổng phải trả 1.205.000 VND. Mẫu chỉ có địa chỉ `BILLING`. |
| Đơn seed thiếu địa chỉ và thanh toán | `s2-history-mixed` đã đối chiếu trên DB local. Có một khách với tài khoản liên kết và bốn dòng hàng. | Chủ đơn thấy tổng 4.650.000 VND và nhãn dữ liệu thiếu. Khách khác mở trực tiếp cùng mã nhận `404`. |
| Đơn đã có hóa đơn | `DEMO-INV-C006-001` đã đối chiếu trên DB local. Có `COD / PAID`, đã thu 125.000 VND, hoàn 0, hóa đơn `HD-00000001`. | Admin và chủ đơn có liên kết đến chứng từ. Chi tiết đơn vẫn hiển thị thiếu địa chỉ giao hàng vì chỉ có `BILLING`. |
| Đơn khách chưa liên kết tài khoản | `s2-demo-mixed-1-1-1` đã đối chiếu trên DB local. | Admin có thể đọc đơn. Không có tài khoản Customer sở hữu đơn này qua liên kết hiện tại. |

ORD-02 cần kiểm thử tìm đúng mã, trạng thái theo chuỗi, phân trang ổn định khi
trùng ngày đặt và số tổng của khách đã áp quyền. Kiểm thử thêm chi tiết có tiền
chính xác, dữ liệu thiếu, catalog đổi tên/giá và quyền mở trực tiếp từ hai tài
khoản khách. Các kiểm thử HTTP, giao diện và liên kết hóa đơn qua luồng Order mới
được thực hiện ở ORD-02 đến ORD-05.
