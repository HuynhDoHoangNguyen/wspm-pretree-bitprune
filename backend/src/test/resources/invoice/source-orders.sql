-- Synthetic source records used only for invoice persistence tests.
INSERT INTO USER_ACCOUNT (user_id, username, password_hash, display_name, status)
VALUES ('inv-admin', 'invoice-test-admin', 'test-placeholder', 'Admin thử nghiệm', 'ACTIVE'),
       ('inv-user-a', 'invoice-test-a', 'test-placeholder', 'Khách A', 'ACTIVE'),
       ('inv-user-b', 'invoice-test-b', 'test-placeholder', 'Khách B', 'ACTIVE');
INSERT INTO ROLE (role_id, code, name) VALUES ('inv-role-admin', 'ADMIN', 'Admin'),
                                            ('inv-role-customer', 'CUSTOMER', 'Customer');
INSERT INTO USER_ROLE (user_id, role_id)
VALUES ('inv-admin', 'inv-role-admin'), ('inv-user-a', 'inv-role-customer'), ('inv-user-b', 'inv-role-customer');
INSERT INTO CUSTOMER (customer_id, user_id, anonymous_code)
VALUES ('inv-customer-a', 'inv-user-a', 'INVOICE-TEST-A'),
       ('inv-customer-b', 'inv-user-b', 'INVOICE-TEST-B'),
       ('inv-guest', NULL, 'INVOICE-TEST-GUEST');

INSERT INTO CATEGORY (category_id, name, slug) VALUES ('inv-cat', 'Thiết bị', 'invoice-test-equipment');
INSERT INTO PRODUCT (product_id, sku, name, slug, category_id, current_price)
VALUES ('inv-laptop', 'LAP-DEMO', 'Laptop thử nghiệm', 'invoice-test-laptop', 'inv-cat', 1000000),
       ('inv-mouse', 'MOU-DEMO', 'Chuột thử nghiệm', 'invoice-test-mouse', 'inv-cat', 150000),
       ('inv-keyboard', 'KEY-DEMO', 'Bàn phím thử nghiệm', 'invoice-test-keyboard', 'inv-cat', 500000);

-- Synthetic parent references for the applied combo. No mined patterns are seeded.
INSERT INTO DATASET_SNAPSHOT (snapshot_id, source_type, source_name, validation_status, conversion_report_json, sequence_count)
VALUES ('inv-compat-snapshot', 'CSV', 'invoice-persistence-fixture', 'PENDING', '{}', 0);
INSERT INTO MINING_RUN (run_id, snapshot_id, algorithm, status, dataset_source,
                        minsup_mode, minsup_configured, effective_threshold, mean_w)
VALUES ('inv-compat-run', 'inv-compat-snapshot', 'WSPM_PRETREE', 'SUCCEEDED',
        'invoice-persistence-fixture', 'ABSOLUTE', 1, 1, 1);
INSERT INTO COMBO_BATCH (batch_id, run_id, ranking_policy, pattern_weight_policy, top_k)
VALUES ('inv-compat-batch', 'inv-compat-run', 'UNCONFIRMED', 'UNCONFIRMED', 1);
INSERT INTO COMBO (combo_id, batch_id, name, combo_kind, support_abs, support_ratio, pattern_weight, explanation)
VALUES ('inv-combo', 'inv-compat-batch', 'Combo thử nghiệm', 'SAME_ORDER_BUNDLE', 1, 1, 1, 'Synthetic invoice fixture');

INSERT INTO ORDERS (order_id, order_number, customer_id, ordered_at, completed_at, status, source,
                    list_subtotal, combo_discount_total, other_discount_total, shipping_fee, tax_total, grand_total)
VALUES ('inv-order-combo', 'DEMO-COMBO-01', 'inv-customer-a', '2026-11-27 01:30:00', '2026-11-27 02:50:00',
        'COMPLETED', 'INVOICE_TEST', 1300000, 100000, 50000, 30000, 25000, 1205000),
       ('inv-order-plain', 'DEMO-PLAIN-01', 'inv-guest', '2026-11-27 01:30:00', '2026-11-27 02:50:00',
        'COMPLETED', 'INVOICE_TEST', 500000, 0, 0, 30000, 0, 530000),
       ('inv-order-unpaid', 'DEMO-UNPAID-01', 'inv-customer-a', '2026-11-27 01:30:00', '2026-11-27 02:50:00',
        'COMPLETED', 'INVOICE_TEST', 500000, 0, 0, 30000, 0, 530000),
       ('inv-order-cancelled', 'DEMO-CANCELLED-01', 'inv-customer-b', '2026-11-27 01:30:00', NULL,
        'CANCELLED', 'INVOICE_TEST', 500000, 0, 0, 30000, 0, 530000);

INSERT INTO ORDER_APPLIED_COMBO (order_applied_combo_id, order_id, combo_id, combo_name_snapshot,
                                discount_type_snapshot, discount_value_snapshot, currency_code, list_subtotal,
                                discount_base_subtotal, discount_amount, final_subtotal, applied_at)
VALUES ('inv-applied-combo', 'inv-order-combo', 'inv-combo', 'Combo thử nghiệm', 'FIXED_AMOUNT', 100000,
        'VND', 1300000, 1300000, 100000, 1200000, '2026-11-27 01:30:00');

INSERT INTO ORDER_ITEM (order_item_id, order_id, product_id, order_applied_combo_id, quantity,
                        list_unit_price, allocated_discount_amount, line_total, sku_snapshot, product_name_snapshot)
VALUES (101, 'inv-order-combo', 'inv-laptop', 'inv-applied-combo', 1, 1000000, 60000, 940000, 'LAP-DEMO', 'Laptop thử nghiệm'),
       (102, 'inv-order-combo', 'inv-mouse', 'inv-applied-combo', 2, 150000, 40000, 260000, 'MOU-DEMO', 'Chuột thử nghiệm'),
       (103, 'inv-order-plain', 'inv-keyboard', NULL, 1, 500000, 0, 500000, 'KEY-DEMO', 'Bàn phím thử nghiệm'),
       (104, 'inv-order-unpaid', 'inv-keyboard', NULL, 1, 500000, 0, 500000, 'KEY-DEMO', 'Bàn phím thử nghiệm'),
       (105, 'inv-order-cancelled', 'inv-keyboard', NULL, 1, 500000, 0, 500000, 'KEY-DEMO', 'Bàn phím thử nghiệm');

INSERT INTO ORDER_ADDRESS (order_address_id, order_id, address_type, recipient_name, phone, address_line,
                           ward_name, district_name, province_name)
VALUES ('inv-billing', 'inv-order-combo', 'BILLING', 'Nguyễn Văn A', '0000000000', '20 Đường Mẫu',
        'Phường Mẫu', 'Quận Mẫu', 'TP. Hồ Chí Minh'),
       ('inv-shipping', 'inv-order-plain', 'SHIPPING', 'Khách vãng lai', '0000000000', '30 Đường Mẫu',
        'Phường Mẫu', 'Quận Mẫu', 'TP. Hồ Chí Minh');

INSERT INTO PAYMENT (payment_id, order_id, method, currency_code, amount, status, paid_amount, paid_at)
VALUES ('inv-paid-combo', 'inv-order-combo', 'COD', 'VND', 1205000, 'PAID', 1205000, '2026-11-27 02:45:00'),
       ('inv-paid-plain', 'inv-order-plain', 'BANK_TRANSFER', 'VND', 530000, 'PAID', 530000, '2026-11-27 02:40:00');
