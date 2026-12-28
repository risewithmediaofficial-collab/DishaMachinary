import { useEffect, useState } from 'react';
import {
  EyeOutlined,
  EditOutlined,
  DeleteOutlined,
  FilePdfOutlined,
  BarcodeOutlined,
  PrinterOutlined,
  CreditCardOutlined,
  RedoOutlined,
  PlusOutlined,
  EllipsisOutlined,
  ArrowRightOutlined,
  ArrowLeftOutlined,
} from '@ant-design/icons';
import { Table, Button, Modal, Space, Tooltip, Popconfirm, message, Select, Tag } from 'antd';
import { PageHeader } from '@ant-design/pro-layout';

import AutoCompleteAsync from '@/components/AutoCompleteAsync';
import BillViewer from '@/components/BillTemplate';
import { request } from '@/request';
import { useSelector, useDispatch } from 'react-redux';
import useLanguage from '@/locale/useLanguage';
import { erp } from '@/redux/erp/actions';
import { selectListItems } from '@/redux/erp/selectors';
import { useErpContext } from '@/context/erp';
import { useNavigate } from 'react-router-dom';

import { DOWNLOAD_BASE_URL } from '@/config/serverApiConfig';

function AddNewItem({ config }) {
  const navigate = useNavigate();
  const { ADD_NEW_ENTITY, entity } = config;

  const handleClick = () => {
    navigate(`/${entity.toLowerCase()}/create`);
  };

  return (
    <Button onClick={handleClick} type="primary" icon={<PlusOutlined />}>
      {ADD_NEW_ENTITY}
    </Button>
  );
}

export default function DataTable({ config, extra = [] }) {
  const translate = useLanguage();
  let { entity, dataTableColumns, disableAdd = false, searchConfig } = config;

  const { DATATABLE_TITLE } = config;

  const { result: listResult, isLoading: listIsLoading } = useSelector(selectListItems);

  const { pagination, items: dataSource } = listResult;

  const { erpContextAction } = useErpContext();
  const { modal } = erpContextAction;

  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [selectedInvoiceForPrint, setSelectedInvoiceForPrint] = useState(null);
  const [printFormat, setPrintFormat] = useState('a4');
  const [datePreset, setDatePreset] = useState('all');
  const [sortOption, setSortOption] = useState('date_desc');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('all');
  const [modeSummary, setModeSummary] = useState({
    cash: 0,
    upi: 0,
    card: 0,
    bank_transfer: 0,
    totalCollected: 0,
  });

  const fetchModeSummary = async (preset = datePreset) => {
    if (!['invoice', 'payment'].includes(entity)) return;
    try {
      const q = preset && preset !== 'all' ? `?datePreset=${preset}` : '';
      const res = await request.get({ entity: `payment/mode-summary${q}` });
      if (res?.success && res.result) {
        setModeSummary(res.result);
      }
    } catch (e) {}
  };

  useEffect(() => {
    fetchModeSummary(datePreset);
  }, [entity, datePreset]);

  const applyListQuery = (nextDate = datePreset, nextSort = sortOption, nextMode = paymentMethodFilter) => {
    const [sortBy, dir] = nextSort.split('_');
    dispatch(
      erp.list({
        entity,
        options: {
          page: 1,
          items: 10,
          sortBy,
          sortValue: dir === 'asc' ? 1 : -1,
          ...(nextDate !== 'all' ? { datePreset: nextDate } : {}),
          ...(nextMode !== 'all' ? { paymentMethod: nextMode } : {}),
        },
      })
    );
  };

  const handlePrintBill = (record, format = 'a4') => {
    setSelectedInvoiceForPrint(record);
    setPrintFormat(format);
    setPrintModalOpen(true);
  };

  const items = [
    {
      label: translate('Show'),
      key: 'read',
      icon: <EyeOutlined />,
    },
    {
      label: translate('Edit'),
      key: 'edit',
      icon: <EditOutlined />,
    },
    ...(entity === 'invoice'
      ? [
          {
            label: 'Print A4 Bill',
            key: 'print_a4',
            icon: <PrinterOutlined />,
          },
          {
            label: 'Print Thermal (80mm)',
            key: 'print_thermal',
            icon: <BarcodeOutlined />,
          },
          {
            label: 'Download A4 Bill',
            key: 'download_a4',
            icon: <FilePdfOutlined />,
          },
          {
            label: 'Download Thermal (80mm)',
            key: 'download_thermal',
            icon: <BarcodeOutlined />,
          },
          {
            label: 'Record Payment',
            key: 'recordPayment',
            icon: <CreditCardOutlined />,
          },
        ]
      : [
          {
            label: translate('Download'),
            key: 'download',
            icon: <FilePdfOutlined />,
          },
        ]),
    ...extra,
    {
      type: 'divider',
    },

    {
      label: translate('Delete'),
      key: 'delete',
      icon: <DeleteOutlined />,
    },
  ];

  const navigate = useNavigate();

  const handleRead = (record) => {
    dispatch(erp.currentItem({ data: record }));
    navigate(`/${entity}/read/${record._id}`);
  };
  const handleEdit = (record) => {
    const data = { ...record };
    dispatch(erp.currentAction({ actionType: 'update', data }));
    navigate(`/${entity}/update/${record._id}`);
  };
  const handleDownload = (record) => {
    window.open(`${DOWNLOAD_BASE_URL}${entity}/${entity}-${record._id}.pdf`, '_blank');
  };
  const handleDownloadThermal = (record) => {
    window.open(`${DOWNLOAD_BASE_URL}${entity}/${entity}-thermal-${record._id}.pdf`, '_blank');
  };

  const handleDelete = (record) => {
    dispatch(erp.currentAction({ actionType: 'delete', data: record }));
    modal.open();
  };

  const handleRecordPayment = (record) => {
    dispatch(erp.currentItem({ data: record }));
    navigate(`/invoice/pay/${record._id}`);
  };

  dataTableColumns = [
    ...dataTableColumns,
    {
      title: translate('Action') || 'Action',
      key: 'action',
      fixed: 'right',
      width: entity === 'invoice' ? 280 : 160,
      render: (_, record) => (
        <Space size={6} onClick={(e) => e.stopPropagation()}>
          <Tooltip title={translate('Show') || 'View Details'}>
            <Button
              type="text"
              size="small"
              icon={<EyeOutlined style={{ color: '#2563eb' }} />}
              onClick={() => handleRead(record)}
              style={{
                borderRadius: 6,
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                fontWeight: 600,
                fontSize: 12,
                color: '#1d4ed8',
                padding: '2px 8px',
              }}
            >
              View
            </Button>
          </Tooltip>
          <Tooltip title={translate('Edit') || 'Edit Record'}>
            <Button
              type="text"
              size="small"
              icon={<EditOutlined style={{ color: '#16a34a' }} />}
              onClick={() => handleEdit(record)}
              style={{
                borderRadius: 6,
                backgroundColor: '#f0fdf4',
                border: '1px solid #bbf7d0',
                fontWeight: 600,
                fontSize: 12,
                color: '#15803d',
                padding: '2px 8px',
              }}
            >
              Edit
            </Button>
          </Tooltip>
          {entity === 'invoice' && Math.max(0, Number(record.total || 0) - Number(record.credit || 0)) > 0 && (
            <Tooltip title="Collect Due / Record Payment">
              <Button
                type="text"
                size="small"
                icon={<CreditCardOutlined style={{ color: '#b45309' }} />}
                onClick={() => handleRecordPayment(record)}
                style={{
                  borderRadius: 6,
                  backgroundColor: '#fffbeb',
                  border: '1px solid #fde68a',
                  fontWeight: 600,
                  fontSize: 12,
                  color: '#b45309',
                  padding: '2px 8px',
                }}
              >
                Pay
              </Button>
            </Tooltip>
          )}
          {entity === 'invoice' && (
            <Tooltip title="Print Bill (A4 / Thermal 80mm)">
              <Button
                type="text"
                size="small"
                icon={<PrinterOutlined style={{ color: '#0f172a' }} />}
                onClick={() => handlePrintBill(record, 'a4')}
                style={{
                  borderRadius: 6,
                  backgroundColor: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  fontWeight: 600,
                  fontSize: 12,
                  color: '#0f172a',
                  padding: '2px 8px',
                }}
              >
                Print
              </Button>
            </Tooltip>
          )}
          <Tooltip title={translate('Delete') || 'Delete'}>
            <Button
              type="text"
              size="small"
              danger
              icon={<DeleteOutlined style={{ fontSize: 14 }} />}
              onClick={() => handleDelete(record)}
              style={{
                borderRadius: 6,
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                padding: '2px 6px',
              }}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  const dispatch = useDispatch();

  const handelDataTableLoad = (pagination) => {
    const options = { page: pagination.current || 1, items: pagination.pageSize || 10 };
    dispatch(erp.list({ entity, options }));
  };

  const dispatcher = () => {
    dispatch(erp.list({ entity }));
  };

  useEffect(() => {
    const controller = new AbortController();
    dispatcher();
    return () => {
      controller.abort();
    };
  }, []);

  const [selectedRowKeys, setSelectedRowKeys] = useState([]);
  const [batchDeleting, setBatchDeleting] = useState(false);

  const handleBatchDelete = async () => {
    if (!selectedRowKeys.length) return;
    setBatchDeleting(true);
    try {
      const response = await request.deleteMany({ entity, ids: selectedRowKeys });
      if (!response?.success) {
        const results = await Promise.allSettled(
          selectedRowKeys.map((id) => request.delete({ entity, id }))
        );
        const successCount = results.filter(
          (r) => r.status === 'fulfilled' && r.value?.success
        ).length;
        if (successCount > 0) {
          message.success(
            `Successfully deleted ${successCount} ${successCount === 1 ? 'record' : 'records'}`
          );
        } else {
          message.error('Failed to delete selected records');
        }
      }
      setSelectedRowKeys([]);
      dispatch(erp.list({ entity }));
    } catch (err) {
      message.error(err?.message || 'Failed to delete selected records');
    } finally {
      setBatchDeleting(false);
    }
  };

  const rowSelection = {
    selectedRowKeys,
    onChange: (keys) => {
      setSelectedRowKeys(keys);
    },
    selections: [
      Table.SELECTION_ALL,
      Table.SELECTION_INVERT,
      Table.SELECTION_NONE,
    ],
  };

  const filterTable = (value) => {
    const options = { equal: value, filter: searchConfig?.entity };
    dispatch(erp.list({ entity, options }));
  };

  return (
    <>
      <PageHeader
        title={DATATABLE_TITLE}
        ghost={true}
        onBack={() => window.history.back()}
        backIcon={<ArrowLeftOutlined />}
        extra={[
          <AutoCompleteAsync
            key="search-auto-complete"
            entity={searchConfig?.entity}
            displayLabels={['name']}
            searchFields={'name'}
            onChange={filterTable}
            // redirectLabel={'Add New Client'}
            // withRedirect
            // urlToRedirect={'/customer'}
          />,
          <Select
            key="date-filter-erp"
            value={datePreset}
            style={{ width: 140 }}
            onChange={(val) => {
              setDatePreset(val);
              applyListQuery(val, sortOption, paymentMethodFilter);
            }}
            options={[
              { value: 'all', label: 'Date: All Time' },
              { value: 'today', label: 'Date: Today' },
              { value: 'week', label: 'Date: This Week' },
              { value: 'month', label: 'Date: This Month' },
              { value: 'year', label: 'Date: This Year' },
            ]}
          />,
          ...(['invoice', 'payment'].includes(entity)
            ? [
                <Select
                  key="mode-filter-erp"
                  value={paymentMethodFilter}
                  style={{ width: 145 }}
                  onChange={(val) => {
                    setPaymentMethodFilter(val);
                    applyListQuery(datePreset, sortOption, val);
                  }}
                  options={[
                    { value: 'all', label: 'Mode: All' },
                    { value: 'cash', label: 'Cash' },
                    { value: 'upi', label: 'UPI' },
                    { value: 'card', label: 'Card' },
                    { value: 'bank_transfer', label: 'Bank Transfer' },
                    ...(entity === 'invoice' ? [{ value: 'pending', label: 'Pending / Due' }] : []),
                  ]}
                />,
              ]
            : []),
          <Select
            key="sort-select-erp"
            value={sortOption}
            style={{ width: 170 }}
            onChange={(val) => {
              setSortOption(val);
              applyListQuery(datePreset, val, paymentMethodFilter);
            }}
            options={[
              { value: 'date_desc', label: 'Sort: Newest First' },
              { value: 'date_asc', label: 'Sort: Oldest First' },
              { value: 'total_desc', label: 'Sort: Amount High–Low' },
              { value: 'total_asc', label: 'Sort: Amount Low–High' },
              { value: 'number_desc', label: 'Sort: Number High–Low' },
            ]}
          />,
          <Button
            onClick={() => {
              handelDataTableLoad({ current: 1, pageSize: 10 });
              fetchModeSummary(datePreset);
            }}
            key="refresh-button"
            icon={<RedoOutlined />}
          >
            {translate('Refresh')}
          </Button>,

          !disableAdd && <AddNewItem config={config} key="add-new-item" />,
        ]}
        style={{
          padding: '20px 0px',
        }}
      ></PageHeader>

      {['invoice', 'payment'].includes(entity) && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 14,
            padding: '10px 14px',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 10,
            alignItems: 'center',
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 700, color: '#475569', marginRight: 4 }}>
            Collected ({datePreset === 'all' ? 'All Time' : datePreset.toUpperCase()}):
          </span>
          {[
            { key: 'all', label: 'Total Collected', amount: modeSummary.totalCollected, color: 'blue' },
            { key: 'cash', label: 'Cash', amount: modeSummary.cash, color: 'green' },
            { key: 'upi', label: 'UPI', amount: modeSummary.upi, color: 'purple' },
            { key: 'card', label: 'Card', amount: modeSummary.card, color: 'cyan' },
            { key: 'bank_transfer', label: 'Bank Transfer', amount: modeSummary.bank_transfer, color: 'geekblue' },
          ].map((item) => (
            <Tag
              key={item.key}
              color={paymentMethodFilter === item.key ? item.color : 'default'}
              onClick={() => {
                setPaymentMethodFilter(item.key);
                applyListQuery(datePreset, sortOption, item.key);
              }}
              style={{
                cursor: 'pointer',
                padding: '4px 10px',
                fontSize: 12.5,
                fontWeight: 700,
                borderRadius: 6,
                margin: 0,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {item.label}: ₹{Number(item.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </Tag>
          ))}
        </div>
      )}

      {selectedRowKeys.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 16px',
            marginBottom: 14,
            borderRadius: 8,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <Space size={12}>
            <span style={{ fontWeight: 700, color: '#991b1b', fontSize: 13.5 }}>
              ✓ {selectedRowKeys.length} {selectedRowKeys.length === 1 ? 'record' : 'records'} selected
            </span>
            <Button
              size="small"
              type="link"
              onClick={() => setSelectedRowKeys([])}
              style={{ padding: 0, height: 'auto', color: '#64748b', fontSize: 12.5 }}
            >
              Clear Selection
            </Button>
          </Space>

          <Popconfirm
            title={`Delete ${selectedRowKeys.length} selected ${selectedRowKeys.length === 1 ? 'record' : 'records'}?`}
            description="Are you sure you want to delete these records? This action cannot be undone."
            onConfirm={handleBatchDelete}
            okText="Yes, Delete All"
            cancelText="Cancel"
            okButtonProps={{ danger: true, loading: batchDeleting }}
          >
            <Button
              type="primary"
              danger
              size="middle"
              icon={<DeleteOutlined />}
              loading={batchDeleting}
              style={{
                fontWeight: 700,
                borderRadius: 6,
                boxShadow: '0 2px 6px rgba(220, 38, 38, 0.25)',
              }}
            >
              Delete Selected ({selectedRowKeys.length})
            </Button>
          </Popconfirm>
        </div>
      )}

      <Table
        rowSelection={rowSelection}
        columns={dataTableColumns}
        rowKey={(item) => item._id}
        dataSource={dataSource}
        pagination={pagination}
        loading={listIsLoading}
        onChange={handelDataTableLoad}
        scroll={{ x: 'max-content', y: 'calc(100vh - 290px)' }}
        onRow={(record) => ({
          onClick: (e) => {
            if (
              e.target.closest('.ant-table-selection-column') ||
              e.target.closest('.ant-checkbox-wrapper') ||
              e.target.closest('.ant-checkbox') ||
              e.target.closest('button') ||
              e.target.closest('.ant-btn')
            ) {
              return;
            }
            handleRead(record);
          },
          style: { cursor: 'pointer' },
        })}
      />

      {entity === 'invoice' && (
        <Modal
          title={null}
          open={printModalOpen}
          onCancel={() => setPrintModalOpen(false)}
          footer={null}
          width={printFormat === 'thermal' ? 480 : 920}
          destroyOnClose
          centered
          style={{ maxWidth: 'calc(100vw - 24px)', top: 16, paddingBottom: 16 }}
          bodyStyle={{ maxHeight: '88vh', overflowY: 'auto', overflowX: 'hidden', padding: '16px' }}
        >
          {selectedInvoiceForPrint && (
            <div style={{ padding: '4px 0' }}>
              <BillViewer
                invoice={selectedInvoiceForPrint}
                entity={entity}
                defaultFormat={printFormat}
                onFormatChange={(fmt) => setPrintFormat(fmt)}
                showToolbar={true}
              />
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
