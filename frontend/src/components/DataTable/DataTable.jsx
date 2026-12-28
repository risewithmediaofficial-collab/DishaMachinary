import { useCallback, useEffect, useState } from 'react';

import {
  EyeOutlined,
  EditOutlined,
  DeleteOutlined,
  RedoOutlined,
  ArrowRightOutlined,
  ArrowLeftOutlined,
} from '@ant-design/icons';
import { Table, Button, Input, Space, Tooltip, Popconfirm, message, Select } from 'antd';
import { PageHeader } from '@ant-design/pro-layout';

import { useSelector, useDispatch } from 'react-redux';
import { crud } from '@/redux/crud/actions';
import { selectListItems } from '@/redux/crud/selectors';
import useLanguage from '@/locale/useLanguage';
import { dataForTable } from '@/utils/dataStructure';
import { useMoney, useDate } from '@/settings';
import { request } from '@/request';

import { generate as uniqueId } from '@/utils/uniqueId';

import { useCrudContext } from '@/context/crud';

function AddNewItem({ config }) {
  const { crudContextAction } = useCrudContext();
  const { collapsedBox, panel } = crudContextAction;
  const { ADD_NEW_ENTITY } = config;

  const handelClick = () => {
    panel.open();
    collapsedBox.close();
  };

  return (
    <Button onClick={handelClick} type="primary">
      {ADD_NEW_ENTITY}
    </Button>
  );
}
export default function DataTable({ config, extra = [] }) {
  let { entity, dataTableColumns, DATATABLE_TITLE, fields, searchConfig } = config;
  const { crudContextAction } = useCrudContext();
  const { panel, collapsedBox, modal, readBox, editBox, advancedBox } = crudContextAction;
  const translate = useLanguage();
  const { moneyFormatter } = useMoney();
  const { dateFormat } = useDate();
  const dispatch = useDispatch();
  const [datePreset, setDatePreset] = useState('all');
  const [sortOption, setSortOption] = useState('created_desc');

  const updateBooleanField = async (record, fieldName, value) => {
    await request.update({
      entity,
      id: record._id,
      jsonData: { [fieldName]: value },
    });
    dispatch(crud.list({ entity }));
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

  const handleRead = (record) => {
    dispatch(crud.currentItem({ data: record }));
    panel.open();
    collapsedBox.open();
    readBox.open();
  };
  function handleEdit(record) {
    dispatch(crud.currentItem({ data: record }));
    dispatch(crud.currentAction({ actionType: 'update', data: record }));
    editBox.open();
    panel.open();
    collapsedBox.open();
  }
  function handleDelete(record) {
    dispatch(crud.currentAction({ actionType: 'delete', data: record }));
    modal.open();
  }

  function handleUpdatePassword(record) {
    dispatch(crud.currentItem({ data: record }));
    dispatch(crud.currentAction({ actionType: 'update', data: record }));
    advancedBox.open();
    panel.open();
    collapsedBox.open();
  }

  let dispatchColumns = [];
  if (dataTableColumns && dataTableColumns.length > 0) {
    dispatchColumns = [...dataTableColumns];
  } else if (fields) {
    dispatchColumns = [
      ...dataForTable({
        fields,
        translate,
        moneyFormatter,
        dateFormat,
        interactiveBooleanFields: config.interactiveBooleanFields,
        onBooleanChange: (record, key, value) => updateBooleanField(record, key, value),
      }),
    ];
  } else {
    dispatchColumns = [...(dataTableColumns || [])];
  }

  dispatchColumns = dispatchColumns.map((col) => {
    if (col.sorter || !col.dataIndex) return col;
    const keyPath = Array.isArray(col.dataIndex) ? col.dataIndex : [col.dataIndex];
    const getVal = (row) => keyPath.reduce((acc, k) => (acc && acc[k] !== undefined ? acc[k] : undefined), row);
    return {
      ...col,
      sorter: (a, b) => {
        const va = getVal(a);
        const vb = getVal(b);
        if (va === vb) return 0;
        if (va === undefined || va === null) return 1;
        if (vb === undefined || vb === null) return -1;
        if (typeof va === 'number' && typeof vb === 'number') return va - vb;
        return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' });
      },
    };
  });

  dataTableColumns = [
    ...dispatchColumns,
    {
      title: translate('Action') || 'Action',
      key: 'action',
      fixed: 'right',
      width: 150,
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

  const { result: listResult, isLoading: listIsLoading } = useSelector(selectListItems);

  const { pagination, items: dataSource } = listResult;

  const handelDataTableLoad = useCallback((pagination) => {
    const options = { page: pagination.current || 1, items: pagination.pageSize || 10 };
    dispatch(crud.list({ entity, options }));
  }, []);

  const filterTable = (e) => {
    const value = e.target.value;
    const options = { q: value, fields: searchConfig?.searchFields || '' };
    dispatch(crud.list({ entity, options }));
  };

  const dispatcher = () => {
    dispatch(crud.list({ entity }));
  };

  const [selectedRowKeys, setSelectedRowKeys] = useState([]);
  const [batchDeleting, setBatchDeleting] = useState(false);

  const handleBatchDelete = async () => {
    if (!selectedRowKeys.length) return;
    setBatchDeleting(true);
    try {
      const response = await request.deleteMany({ entity, ids: selectedRowKeys });
      if (!response?.success) {
        // Fallback: delete sequentially / in parallel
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
      dispatch(crud.list({ entity }));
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

  useEffect(() => {
    const controller = new AbortController();
    dispatcher();
    return () => {
      controller.abort();
    };
  }, []);

  return (
    <>
      <PageHeader
        onBack={() => window.history.back()}
        backIcon={<ArrowLeftOutlined />}
        title={DATATABLE_TITLE}
        ghost={false}
        extra={[
          <Input
            key={`searchFilterDataTable}`}
            onChange={filterTable}
            placeholder={translate('search')}
            allowClear
          />,
          <Select
            key="date-filter-crud"
            value={datePreset}
            style={{ width: 145 }}
            onChange={(val) => {
              setDatePreset(val);
              const [sortBy, dir] = sortOption.split('_');
              dispatch(
                crud.list({
                  entity,
                  options: {
                    page: 1,
                    items: 10,
                    sortBy,
                    sortValue: dir === 'asc' ? 1 : -1,
                    ...(val !== 'all' ? { datePreset: val } : {}),
                  },
                })
              );
            }}
            options={[
              { value: 'all', label: 'Date: All Time' },
              { value: 'today', label: 'Date: Today' },
              { value: 'week', label: 'Date: This Week' },
              { value: 'month', label: 'Date: This Month' },
              { value: 'year', label: 'Date: This Year' },
            ]}
          />,
          <Select
            key="sort-select-crud"
            value={sortOption}
            style={{ width: 165 }}
            onChange={(val) => {
              setSortOption(val);
              const [sortBy, dir] = val.split('_');
              dispatch(
                crud.list({
                  entity,
                  options: {
                    page: 1,
                    items: 10,
                    sortBy,
                    sortValue: dir === 'asc' ? 1 : -1,
                    ...(datePreset !== 'all' ? { datePreset } : {}),
                  },
                })
              );
            }}
            options={[
              { value: 'created_desc', label: 'Sort: Newest First' },
              { value: 'created_asc', label: 'Sort: Oldest First' },
              { value: 'name_asc', label: 'Sort: Name (A–Z)' },
              { value: 'name_desc', label: 'Sort: Name (Z–A)' },
            ]}
          />,
          <Button onClick={handelDataTableLoad} key={`${uniqueId()}`} icon={<RedoOutlined />}>
            {translate('Refresh')}
          </Button>,

          <AddNewItem key={`${uniqueId()}`} config={config} />,
        ]}
        style={{
          padding: '20px 0px',
        }}
      ></PageHeader>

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
        scroll={{ x: 'max-content' }}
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
    </>
  );
}
