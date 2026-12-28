import { useState, useEffect } from 'react';
import { Card, Row, Col, Statistic, Button, Table, Tag, Alert, Space, Typography, message } from 'antd';
import {
  SyncOutlined,
  CloudOutlined,
  DisconnectOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  ReloadOutlined,
  DatabaseOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import axios from 'axios';
import { API_BASE_URL } from '@/config/serverApiConfig';
import storePersist from '@/redux/storePersist';

const { Title, Text } = Typography;

export default function SyncDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const getHeaders = () => {
    const auth = storePersist.get('auth');
    const token = auth?.current?.token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchStatus = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE_URL}sync/status`, {
        headers: getHeaders(),
        timeout: 6000,
      });
      if (res.data?.success) {
        setData(res.data.result);
      }
    } catch (err) {
      message.error('Unable to reach local server sync status');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
    const timer = setInterval(fetchStatus, 10000);
    return () => clearInterval(timer);
  }, []);

  const handleManualSync = async (forceRetry = false) => {
    setRetrying(true);
    try {
      const endpoint = forceRetry ? 'sync/retry' : 'sync/trigger';
      const res = await axios.post(`${API_BASE_URL}${endpoint}`, {}, { headers: getHeaders(), timeout: 20000 });
      if (res.data?.success) {
        setData(res.data.result);
        if (res.data.result?.internetStatus === 'ONLINE') {
          message.success(forceRetry ? 'Retry completed' : 'Synchronization completed');
        } else {
          message.warning('Internet is offline. Changes remain safely queued locally.');
        }
      }
    } catch (err) {
      message.error('Sync request failed: ' + (err.response?.data?.message || err.message));
    } finally {
      setRetrying(false);
    }
  };

  const columns = [
    {
      title: 'Entity',
      dataIndex: 'entityType',
      key: 'entityType',
      render: (val) => <Tag color="blue">{String(val || '').toUpperCase()}</Tag>,
    },
    {
      title: 'Operation',
      dataIndex: 'operation',
      key: 'operation',
      render: (val) => <Tag>{String(val || '').toUpperCase()}</Tag>,
    },
    {
      title: 'Retries',
      dataIndex: 'retryCount',
      key: 'retryCount',
      width: 90,
    },
    {
      title: 'Error',
      dataIndex: 'lastError',
      key: 'lastError',
      ellipsis: true,
    },
    {
      title: 'Queued At',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 170,
      render: (val) => (val ? dayjs(val).format('DD/MM/YYYY HH:mm:ss') : '-'),
    },
  ];

  const isOnline = data?.internetStatus === 'ONLINE';
  const syncStatus = data?.syncStatus || 'OFFLINE';

  return (
    <div style={{ padding: '8px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
        <div>
          <Title level={3} style={{ margin: 0 }}>
            Cloud Synchronization & Offline Queue
          </Title>
          <Text type="secondary">
            Branch: <strong>{data?.branchId || 'SHOP-001'}</strong> | Mode:{' '}
            <strong>{String(data?.appMode || 'local').toUpperCase()}</strong>
          </Text>
        </div>

        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={fetchStatus} loading={loading}>
            Refresh
          </Button>
          <Button
            type="primary"
            icon={<SyncOutlined spin={retrying} />}
            onClick={() => handleManualSync(false)}
            loading={retrying}
          >
            Sync Now
          </Button>
          <Button
            danger
            icon={<ExclamationCircleOutlined />}
            onClick={() => handleManualSync(true)}
            loading={retrying}
            disabled={!data || data.failedCount === 0}
          >
            Retry Failed ({data?.failedCount || 0})
          </Button>
        </Space>
      </div>

      {!isOnline && data?.appMode !== 'cloud' && (
        <Alert
          type="warning"
          showIcon
          icon={<DisconnectOutlined />}
          message="Offline Mode Active — Local Billing Continues Normally"
          description="Internet connectivity is unavailable or cloud sync is paused. All invoices, payments, customers, and stock updates are safely saved in the local database and queued for automatic MongoDB Atlas synchronization when internet returns."
          style={{ marginBottom: 18, borderRadius: 10 }}
        />
      )}

      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title="Connection & Sync Status"
              value={syncStatus}
              prefix={isOnline ? <CloudOutlined style={{ color: '#16a34a' }} /> : <DisconnectOutlined style={{ color: '#d97706' }} />}
              valueStyle={{ fontSize: 18, fontWeight: 700, color: syncStatus === 'SYNC FAILED' ? '#dc2626' : isOnline ? '#16a34a' : '#d97706' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title="Pending Sync Records"
              value={data?.pendingCount ?? 0}
              prefix={<DatabaseOutlined style={{ color: '#2563eb' }} />}
              valueStyle={{ fontWeight: 700, color: (data?.pendingCount || 0) > 0 ? '#2563eb' : '#0f172a' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title="Failed Records"
              value={data?.failedCount ?? 0}
              prefix={<ExclamationCircleOutlined style={{ color: (data?.failedCount || 0) > 0 ? '#dc2626' : '#64748b' }} />}
              valueStyle={{ fontWeight: 700, color: (data?.failedCount || 0) > 0 ? '#dc2626' : '#0f172a' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title="Total Synced Invoices"
              value={data?.totalSyncedInvoices ?? 0}
              prefix={<CheckCircleOutlined style={{ color: '#16a34a' }} />}
              valueStyle={{ fontWeight: 700 }}
            />
          </Card>
        </Col>
      </Row>

      <Card style={{ marginBottom: 18 }}>
        <Row gutter={[16, 8]}>
          <Col xs={24} md={12}>
            <Text type="secondary">Last Successful Synchronization: </Text>
            <Text strong>
              {data?.lastSuccessfulSyncAt
                ? dayjs(data.lastSuccessfulSyncAt).format('DD/MM/YYYY hh:mm:ss A')
                : 'Not yet synchronized'}
            </Text>
          </Col>
          <Col xs={24} md={12}>
            <Text type="secondary">Total Synced Outbox Events: </Text>
            <Text strong>{data?.syncedCount ?? 0}</Text>
          </Col>
          {data?.lastError && (
            <Col span={24} style={{ marginTop: 8 }}>
              <Alert type="error" showIcon message={`Last Sync Message: ${data.lastError}`} />
            </Col>
          )}
        </Row>
      </Card>

      <Card title={`Failed Synchronization Events (${data?.recentFailures?.length || 0})`}>
        <Table
          rowKey="eventId"
          columns={columns}
          dataSource={data?.recentFailures || []}
          pagination={{ pageSize: 10 }}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: 'No failed synchronization events' }}
        />
      </Card>
    </div>
  );
}
