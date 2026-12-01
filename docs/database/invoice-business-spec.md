# INV-01 — Đặc tả nghiệp vụ hóa đơn bán hàng nội bộ

**Trạng thái** — Bản trình duyệt nghiệp vụ. Kế hoạch thực hiện INV-01 đã được
duyệt. Các quyết định nghiệp vụ ở cuối tài liệu cần chủ dự án xác nhận trước
khi dùng làm đầu vào cho INV-02.

## 1. Phạm vi và căn cứ

MVP cho phép Admin phát hành thủ công một hóa đơn bán hàng nội bộ cho một
đơn đủ điều kiện. Customer xem, in và tải hóa đơn đã phát hành của mình.
Phát hành tự động từ checkout, gửi email, hóa đơn điện tử/VAT và chứng từ
điều chỉnh thuộc các phạm vi được đặc tả riêng.

| Nguồn | Bằng chứng sử dụng |
|---|---|
| [Flyway V2 runtime](../../backend/src/main/resources/db/migration/V2__complete_laptop_combo_schema.sql) | Xác nhận cấu trúc của khách, đơn, dòng hàng, địa chỉ, combo áp dụng và thanh toán trong mã nguồn. |
| [Thiết kế hệ thống, mục 5](laptop-combo-system-redesign.md#5-giá-order-snapshots-checkout-và-payment) | Mô tả giảm giá combo phân bổ trên dòng, giảm khác cấp đơn, snapshot khi đặt hàng và xác nhận thanh toán phía server. Đây là quy tắc thiết kế. |
| [Seeder demo](../demo/combo-demo/data/seeder2.sql) và phần chuyển dữ liệu V1 trong Flyway V2 | Có bằng chứng ghi đơn và dòng hàng lịch sử với giảm giá phân bổ bằng 0. Hai nguồn này không tạo dữ liệu thu tiền cho các đơn đó. |
| [API xuất đơn](../../backend/src/main/java/vn/edu/wspm/backend/controllers/api/v1/admin/OrderExportController.java) và [repository xuất đơn](../../backend/src/main/java/vn/edu/wspm/backend/repositories/export/OrderExportRepository.java) | Đọc các đơn hoàn tất và dữ liệu dòng cho CSV. Readiness của hóa đơn cần kiểm tra thêm thanh toán, địa chỉ và đối soát cấp đơn. |
| [Truy vấn theo khách đã đăng nhập](../../backend/src/main/java/vn/edu/wspm/backend/repositories/recommendation/ComboReadRepository.java) và [chính sách API Auth](../../backend/src/main/java/vn/edu/wspm/backend/web/auth/ApiSecurityFilter.java) | Có tiền lệ xác định khách từ tài khoản và khai báo đường dẫn API. Route hóa đơn sẽ cần chính sách vai trò và kiểm tra chủ sở hữu riêng. |

Rà soát tĩnh tìm thấy schema checkout/payment và các entity tương ứng. Nguồn
ghi giao dịch bán hàng thực tế tạo đơn combo, cập nhật xác nhận COD/capture và
ghi refund chưa được xác minh trong backend hiện tại. Trạng thái dữ liệu trên
môi trường chạy thật và khả năng đối soát đơn combo thực tế là **NOT VERIFIED**.

## 2. Luồng và điều kiện phát hành

1. Admin tra cứu bằng `ORDERS.order_number`. Đơn chưa có hóa đơn hiển thị
   bản xem trước và lý do chặn nếu thiếu điều kiện. Đơn đã có hóa đơn mở bản
   đã phát hành. Đơn không tồn tại hiển thị lỗi tra cứu.
2. Admin xác nhận trên bản xem trước. Server xác định đơn nguồn và kiểm tra
   lại trạng thái, thanh toán, dữ liệu hiển thị và số tiền. Nếu thông tin ảnh
   hưởng đến nội dung đã đổi, yêu cầu Admin xem lại. Nếu điều kiện đã mất,
   hiển thị lý do chặn hiện tại.
3. Khi hợp lệ, hệ thống cấp số và lưu nội dung đã phát hành. Đề xuất dùng số
   duy nhất toàn hệ thống, dạng `HD-00000001`. Thời điểm phát hành lấy từ
   server, lưu theo UTC và hiển thị theo giờ Việt Nam. Một yêu cầu thất bại
   không để lộ hóa đơn hoặc dòng hàng ghi dở.
4. Nếu thao tác được gửi lại hoặc hai Admin cùng xác nhận, kết quả nghiệp vụ
   là một hóa đơn cho đơn nguồn. Sau khi bản đầu tiên được lưu thành công,
   lần tra cứu hoặc xác nhận tiếp theo trả về bản đó. Điều kiện của đơn hiện
   tại áp dụng cho lần phát hành đầu.
5. Customer đăng nhập, mở danh sách của mình, xem chi tiết, in hoặc tải PDF.
   Nội dung được đọc từ bản đã lưu. Bản xem trước chỉ dành cho Admin.

| Tình huống | Kết quả mong đợi |
|---|---|
| Đơn `COMPLETED`, có `completed_at`, `PAYMENT.status = PAID`, `paid_at` có giá trị, số đã thu bằng tổng đơn, cùng loại tiền, số hoàn bằng 0 và dữ liệu đầy đủ | Cho phép xác nhận phát hành lần đầu. |
| COD `PENDING` hoặc đơn thiếu bản ghi thanh toán | Chặn. Hiển thị **Chưa xác nhận thu tiền**. Phương thức COD tự nó không xác nhận việc thu tiền. |
| Thanh toán lỗi, thiếu thời điểm thu, lệch loại tiền, thiếu tiền hoặc số thu khác tổng đơn | Chặn. Hiển thị lý do thanh toán tương ứng. |
| Đơn chưa hoàn tất, đã hủy, hết hạn, trả hàng hoặc hoàn tiền | Chặn lần phát hành đầu. |
| Thanh toán đã hoàn một phần hoặc toàn bộ trước lần phát hành đầu | Chặn, kể cả khi đơn vẫn đang mang trạng thái `COMPLETED`. |
| Thiếu thông tin người bán, người mua hoặc dòng hàng, hay các khoản tiền không đối soát được | Chặn. Chỉ ra nhóm dữ liệu cần kiểm tra. |
| Đơn có tổng bằng 0 | Đề xuất chặn trong MVP, chờ quy tắc riêng cho giao dịch không phát sinh thu tiền. |
| Đơn đã có hóa đơn hoặc vừa được Admin khác phát hành | Mở bản đã phát hành, giữ nguyên số và ngày phát hành. |
| Đơn hoàn tiền hoặc bị thay đổi sau khi đã phát hành | Giữ bản đã phát hành để tra cứu. Quy trình chứng từ điều chỉnh được đặc tả riêng. |

Khi có nhiều lý do chặn, bản xem trước có thể hiện nhiều lỗi có thể khắc
phục. Lần xác nhận phải kiểm tra lại ở server. Kết quả đối với các dòng
`COMPLETED` và `PAID` vẫn phụ thuộc vào nguồn ghi tin cậy. Admin phát hành
hóa đơn dựa trên dữ liệu đã lưu, không dùng thao tác này để xác nhận thu tiền.

## 3. Nguồn dữ liệu và nội dung lưu khi phát hành

| Nhóm | Nguồn | Quy tắc |
|---|---|---|
| Mã đơn, khách sở hữu, thời điểm hoàn tất, loại tiền | `ORDERS.order_id`, `order_number`, `customer_id`, `completed_at`, `currency_code` | Bắt buộc cho lần đầu. Lưu định danh đơn/khách và mã đơn để tra cứu. Kiểm tra trạng thái và thời điểm hoàn tất. |
| Quyền Customer | `CUSTOMER.customer_id`, `CUSTOMER.user_id` và tài khoản đã xác thực | Áp dụng quan hệ theo định danh khách của hóa đơn. Khách chưa có tài khoản liên kết chưa có luồng truy cập Customer trong MVP. Tên, số điện thoại và địa chỉ người nhận chỉ là dữ liệu chứng từ. |
| Thông tin người mua | `ORDER_ADDRESS` theo đơn, ưu tiên `BILLING`, dự phòng `SHIPPING` nếu thiếu bản ghi `BILLING` | Ghi lại tên và địa chỉ trên bản đã phát hành. Hiển thị nguồn ở bản xem trước. Nếu bản ghi được chọn thiếu tên hoặc địa chỉ cần thiết, chặn phát hành. |
| Thông tin người bán | Cấu hình cửa hàng dự kiến cung cấp lúc triển khai | Tên và địa chỉ là bắt buộc. Ghi lại cùng chứng từ. Tên và địa chỉ trong ví dụ dưới đây là dữ liệu minh họa. |
| Dòng hàng | `ORDER_ITEM` gồm định danh dòng, `sku_snapshot`, `product_name_snapshot`, `quantity`, `list_unit_price`, `allocated_discount_amount`, `line_total` | Đơn phải có ít nhất một dòng, số lượng dương và tên/SKU có giá trị. Lưu nội dung đã đối soát và thứ tự ổn định theo định danh dòng nguồn. |
| Combo của dòng | `ORDER_ITEM.order_applied_combo_id` và `ORDER_APPLIED_COMBO` cùng đơn | Nếu có combo, dùng tên đã lưu khi đặt hàng. Kiểm tra tiền giảm theo từng combo và loại tiền của combo. |
| Tổng tiền | `ORDERS.list_subtotal`, `combo_discount_total`, `other_discount_total`, `shipping_fee`, `tax_total`, `grand_total` | Ghi toàn bộ số tiền đã đối soát, cùng loại tiền của đơn. Thuế lấy theo đơn nguồn. |
| Thanh toán | `PAYMENT` theo đơn, gồm `method`, `status`, `currency_code`, `paid_amount`, `refunded_amount`, `paid_at` | Kiểm tra điều kiện thu đủ. Trên chứng từ hiển thị phương thức, số đã thu và thời điểm thu. |
| Phát hành | Dữ liệu được tạo phía server | Lưu số hóa đơn, thời điểm, Admin phát hành và nội dung đã chụp. Thông tin Admin phát hành phục vụ truy vết nội bộ. |

Tên/địa chỉ người bán, người mua, tên/SKU sản phẩm, tên combo và các khoản tiền
trên chứng từ đã phát hành được đọc từ dữ liệu đã lưu của hóa đơn. Áp dụng
cùng nguồn cho trang chi tiết, bản in và PDF.

## 4. Quy tắc đối soát tiền

Dùng quy ước trong [thiết kế hệ thống, mục 5](laptop-combo-system-redesign.md#5-giá-order-snapshots-checkout-và-payment)
cho dữ liệu MVP được biết là tuân thủ quy ước này. `allocated_discount_amount`
là phần giảm giá combo đã phân bổ. `other_discount_total` là khoản giảm ở cấp
đơn. So sánh chính xác theo tiền thập phân đã lưu. Xử lý làm tròn khoản giảm
tại nguồn ghi đơn, không phân bổ lại khi lập hóa đơn.

```text
Tiền trước giảm của dòng = số lượng × đơn giá niêm yết
Thành tiền dòng = tiền trước giảm của dòng − giảm combo phân bổ
Tổng tiền hàng = tổng tiền trước giảm của các dòng
Tổng giảm combo = tổng giảm combo phân bổ của các dòng
Tổng phải trả = tổng thành tiền dòng − giảm khác + phí giao hàng + thuế
Số tiền đã thu = tổng phải trả
```

Kiểm tra tổng tiền hàng, tổng giảm combo và tổng phải trả theo các trường
tương ứng trên đơn. Mỗi dòng giảm combo phải liên kết với combo áp dụng cùng
đơn. Với từng combo, tổng giảm phân bổ của các dòng liên kết bằng
`ORDER_APPLIED_COMBO.discount_amount`. Đơn thiếu dữ liệu đối chiếu, có sai lệch,
hoặc có cách phân bổ khác chưa được xác nhận thì chặn phát hành trong MVP.

### Ví dụ đối soát

Các số dưới đây dùng VND và là dữ liệu minh họa.

| Ca | Tính tiền | Kết quả |
|---|---|---|
| **Đơn thường** | Một sản phẩm giá 500.000. Giảm combo 0, giảm khác 0, phí giao hàng 30.000, thuế 0. Tổng phải trả **530.000**. Đã thu **530.000**. | Qua kiểm tra tiền. |
| **Đơn combo** | Laptop 1 × 1.000.000, giảm combo 60.000, thành tiền 940.000. Chuột 2 × 150.000, giảm combo 40.000, thành tiền 260.000. Tổng tiền hàng 1.300.000, giảm combo 100.000, tổng thành tiền dòng 1.200.000. Giảm khác 50.000, phí 30.000, thuế 25.000. Tổng phải trả và đã thu **1.205.000**. | Qua kiểm tra tiền. |
| **Đơn combo lệch tổng** | Dùng các dòng và khoản tiền của đơn combo trên, nhưng `grand_total` lưu 1.105.000. Sai lệch 100.000 bằng đúng khoản giảm combo đã tính trên dòng. | Chặn vì lệch tổng, kể cả khi số đã thu tình cờ bằng tổng đang lưu. |

## 5. Quyền và mẫu hiển thị

| Thao tác | Admin | Customer sở hữu | Customer khác |
|---|---|---|---|
| Tra cứu đơn, xem trước, phát hành | Có | Chặn | Chặn |
| Danh sách hóa đơn | Các hóa đơn đã phát hành theo phạm vi Admin | Hóa đơn đã phát hành thuộc khách của tài khoản | Hóa đơn của chính khách đó |
| Chi tiết, in, tải PDF của hóa đơn đang xét | Có | Có | Chặn, cùng kết quả như hóa đơn không tồn tại |

Yêu cầu chưa xác thực bị chặn ở các đường dẫn riêng tư. Bản in dùng nội dung
đã được cấp quyền từ trang chi tiết. Đường dẫn PDF phải kiểm tra lại quyền
ở backend khi tải trực tiếp. Bản chưa phát hành chưa xuất hiện ở phía Customer.

Mẫu dưới đây sử dụng đơn combo ở mục 4.

**HÓA ĐƠN BÁN HÀNG NỘI BỘ · HD-00000001**

Đơn hàng **DEMO-COMBO-01** · Phát hành **27/11/2026 10:00**

Người bán **Cửa hàng Demo** · 10 Đường Mẫu, TP. Hồ Chí Minh

Người mua **Nguyễn Văn A** · 20 Đường Mẫu, TP. Hồ Chí Minh

| SKU | Sản phẩm | SL | Đơn giá | Giảm combo | Thành tiền |
|---|---|---:|---:|---:|---:|
| LAP-DEMO | Laptop Demo | 1 | 1.000.000 | 60.000 | 940.000 |
| MOU-DEMO | Chuột Demo | 2 | 150.000 | 40.000 | 260.000 |

Tiền hàng 1.300.000 ₫ · Giảm combo 100.000 ₫ · Giảm khác 50.000 ₫

Phí giao hàng 30.000 ₫ · Thuế theo đơn 25.000 ₫

**Tổng phải trả 1.205.000 ₫** · **Đã thu qua COD 1.205.000 ₫** lúc 09:45 cùng ngày

## 6. Kịch bản fixture và tiêu chí bàn giao

Fixture của bước triển khai cần một Admin và hai Customer có tài khoản riêng.
Customer A sở hữu đơn combo hợp lệ với địa chỉ, dòng hàng, combo áp dụng và
thanh toán COD đã xác nhận đúng số tiền. Bổ sung đơn thường hợp lệ, đơn thiếu
thanh toán, đơn COD chưa xác nhận thu, đơn đã hủy và đơn lệch tổng. Fixture
dùng trên môi trường cô lập, với chứng từ và thông tin cá nhân giả lập.

| Tiêu chí | Bằng chứng hoặc trạng thái |
|---|---|
| Nguồn dữ liệu và quy tắc khi thiếu | Có bảng ánh xạ đối chiếu schema. Việc ghi thanh toán và combo trên giao dịch thực tế là **NOT VERIFIED**. |
| Điều kiện và tính duy nhất khi phát hành | Có bảng quyết định cho luồng chuẩn, lỗi dữ liệu, thao tác lặp và thay đổi sau xem trước. Kiểm thử đồng thời ở runtime là **NOT VERIFIED**. |
| Đối soát tiền | Có quy tắc tham chiếu thiết kế, hai ví dụ hợp lệ và một ví dụ lệch. Đối soát đơn thực tế là **NOT VERIFIED**. |
| Quyền và mẫu chứng từ | Có ma trận quyền và mẫu tiếng Việt. API, PDF và trình duyệt là **NOT VERIFIED** ở giai đoạn đặc tả. |
| Duyệt đầu vào INV-02 | Chờ chủ dự án xác nhận các lựa chọn bên dưới. |

### Quyết định cần xác nhận

1. Dùng bằng chứng đã thu đủ ở phía server, gồm trạng thái, số tiền, loại tiền,
   thời điểm thu và số đã hoàn. Dùng dữ liệu fixture riêng cho demo trong lúc
   nguồn ghi đơn và thanh toán thực tế chưa có bằng chứng.
2. Dùng địa chỉ `SHIPPING` của đơn khi thiếu bản ghi `BILLING`. Nếu bản ghi được
   chọn thiếu trường bắt buộc, chặn. Xác nhận tên và địa chỉ cửa hàng để dùng
   cho bản triển khai.
3. Dùng định dạng số `HD-00000001` và duy nhất toàn hệ thống.
4. Tạm giới hạn MVP ở đơn có tổng dương và phù hợp quy ước phân bổ giảm giá
   tại mục 4. Giữ chứng từ gốc khi hoàn tiền sau phát hành.
5. Với đơn của khách chưa liên kết tài khoản, Admin được phát hành nếu đơn đủ
   điều kiện. Phía Customer chỉ truy cập khi có quan hệ sở hữu được xác thực.

INV-02 nhận các quyết định đã duyệt, bảng dữ liệu cần lưu và ma trận nghiệm thu.
Kế hoạch kỹ thuật cấp số, transaction và migration được triển khai ở bước đó.
