-- Keep the database record-key allowlist aligned with the client and batch RPC.
-- The original table constraint predates purchaseOrders, fifoLayers and subcontractJobs.
alter table public.hesab_records
  drop constraint if exists hesab_records_record_key_check;

alter table public.hesab_records
  add constraint hesab_records_record_key_check
  check (record_key in (
    'journals','invoices','cheques','assets','inventory','movements','bankTxs',
    'auditLogs','notifications','company','invoiceSettings','currencies',
    'filterPresets','parties','costCenters','accounts','employees','importDossiers',
    'voucherTemplates','pettyCash','recurringVouchers','bankLoans','dyeLots',
    'warehouseSlips','bomFormulas','installments','pinnedInvoices','lockedFiscalYears',
    'purchaseOrders','fifoLayers','subcontractJobs'
  ));
