-- Invoice numbers are rendered from invoice_id (HD- plus at least eight digits).
ALTER TABLE ORDERS
    ADD UNIQUE KEY uk_invoice_order_customer (order_id, customer_id);

CREATE TABLE INVOICE (
    invoice_id BIGINT NOT NULL AUTO_INCREMENT,
    order_id VARCHAR(40) NOT NULL,
    customer_id VARCHAR(40) NOT NULL,
    issued_by_user_id VARCHAR(40) NOT NULL,
    issued_at DATETIME(6) NOT NULL,
    order_number_snapshot VARCHAR(60) NOT NULL,
    seller_name_snapshot VARCHAR(160) NOT NULL,
    seller_address_snapshot VARCHAR(1200) NOT NULL,
    buyer_name_snapshot VARCHAR(160) NOT NULL,
    buyer_address_snapshot VARCHAR(1200) NOT NULL,
    buyer_address_type VARCHAR(16) NOT NULL,
    currency_code VARCHAR(3) NOT NULL,
    list_subtotal DECIMAL(19,2) NOT NULL,
    combo_discount_total DECIMAL(19,2) NOT NULL,
    other_discount_total DECIMAL(19,2) NOT NULL,
    shipping_fee DECIMAL(19,2) NOT NULL,
    tax_total DECIMAL(19,2) NOT NULL,
    grand_total DECIMAL(19,2) NOT NULL,
    payment_method VARCHAR(32) NOT NULL,
    paid_amount DECIMAL(19,2) NOT NULL,
    paid_at DATETIME(6) NOT NULL,
    PRIMARY KEY (invoice_id),
    UNIQUE KEY uk_invoice_order (order_id),
    KEY idx_invoice_order_customer (order_id, customer_id),
    KEY idx_invoice_customer_issued (customer_id, issued_at, invoice_id),
    KEY idx_invoice_issued (issued_at, invoice_id),
    KEY idx_invoice_order_number (order_number_snapshot),
    CONSTRAINT fk_invoice_order_customer FOREIGN KEY (order_id, customer_id)
        REFERENCES ORDERS (order_id, customer_id) ON DELETE RESTRICT,
    CONSTRAINT fk_invoice_issuer FOREIGN KEY (issued_by_user_id)
        REFERENCES USER_ACCOUNT (user_id) ON DELETE RESTRICT,
    CONSTRAINT chk_invoice_address_type CHECK (buyer_address_type IN ('BILLING', 'SHIPPING')),
    CONSTRAINT chk_invoice_payment_method CHECK (payment_method IN ('COD', 'BANK_TRANSFER', 'E_WALLET', 'CARD')),
    CONSTRAINT chk_invoice_currency CHECK (CHAR_LENGTH(currency_code) = 3),
    CONSTRAINT chk_invoice_money CHECK (
        list_subtotal >= 0 AND combo_discount_total >= 0 AND other_discount_total >= 0
        AND shipping_fee >= 0 AND tax_total >= 0 AND grand_total > 0 AND paid_amount >= 0
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE INVOICE_ITEM (
    invoice_item_id BIGINT NOT NULL AUTO_INCREMENT,
    invoice_id BIGINT NOT NULL,
    -- Accept the full unsigned ranges of the source ORDER_ITEM without Java narrowing.
    source_order_item_id DECIMAL(20,0) NOT NULL,
    line_position INT NOT NULL,
    sku_snapshot VARCHAR(80) NOT NULL,
    product_name_snapshot VARCHAR(200) NOT NULL,
    combo_name_snapshot VARCHAR(255) NULL,
    quantity BIGINT NOT NULL,
    list_unit_price DECIMAL(19,2) NOT NULL,
    allocated_discount_amount DECIMAL(19,2) NOT NULL,
    line_total DECIMAL(19,2) NOT NULL,
    PRIMARY KEY (invoice_item_id),
    UNIQUE KEY uk_invoice_item_source (invoice_id, source_order_item_id),
    UNIQUE KEY uk_invoice_item_position (invoice_id, line_position),
    CONSTRAINT fk_invoice_item_invoice FOREIGN KEY (invoice_id)
        REFERENCES INVOICE (invoice_id) ON DELETE RESTRICT,
    CONSTRAINT chk_invoice_item_source CHECK (source_order_item_id BETWEEN 1 AND 18446744073709551615),
    CONSTRAINT chk_invoice_item_position CHECK (line_position > 0),
    CONSTRAINT chk_invoice_item_quantity CHECK (quantity BETWEEN 1 AND 4294967295),
    CONSTRAINT chk_invoice_item_money CHECK (
        list_unit_price >= 0 AND allocated_discount_amount >= 0 AND line_total >= 0
        AND allocated_discount_amount <= list_unit_price * quantity
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
