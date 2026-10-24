ALTER TABLE tenant_delivery_catalog_items
    ADD COLUMN IF NOT EXISTS ifood_item_id VARCHAR(100),
    ADD COLUMN IF NOT EXISTS ifood_product_id VARCHAR(100);
