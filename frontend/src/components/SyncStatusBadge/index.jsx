import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Tag, Tooltip } from 'antd';
import {
  CloudOutlined,
  DisconnectOutlined,
  SyncOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
} from '@ant-design/icons';
import axios from 'axios';
import { API_BASE_URL } from '@/config/serverApiConfig';
import storePersist from '@/redux/storePersist';

const STATUS_META = {
  ONLINE: { color: 'green', icon: <CloudOutlined />, label: 'ONLINE' },
  OFFLINE: { color: 'orange', icon: <DisconnectOutlined />, label: 'OFFLINE (Local Active)' },
  SYNCING: { color: 'processing', icon: <SyncOutlined spin />, label: 'SYNCING' },
  'SYNC COMPLETED': { color: 'green', icon: <CheckCircleOutlined />, label: 'SYNC COMPLETED' },
  'SYNC FAILED': { color: 'red', icon: <ExclamationCircleOutlined />, label: 'SYNC FAILED' },
};

export default function SyncStatusBadge() {
  const [statusData, setStatusData] = useState(null);
  const navigate = useNavigate();

  const fetchSyncStatus = async () => {
    try {
      const auth = storePersist.get('auth');
      const token = auth?.current?.token;
      if (!token) return;
      const res = await axios.get(`${API_BASE_URL}sync/status`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 4000,
      });
      if (res.data?.success) {
        setStatusData(res.data.result);
      }
    } catch (e) {
      // Do not show misleading cloud errors during local operation
    }
  };

  useEffect(() => {
    fetchSyncStatus();
    const timer = setInterval(fetchSyncStatus, 15000);
    return () => clearInterval(timer);
  }, []);

  if (!statusData) return null;
  if (statusData.appMode === 'cloud') {
    return (
      <Tag color="blue" icon={<CloudOutlined />} style={{ margin: 0, fontWeight: 600 }}>
        CLOUD
      </Tag>
    );
  }
  if (!statusData.cloudConfigured) {
    return (
      <Tag color="green" icon={<CheckCircleOutlined />} style={{ margin: 0, fontWeight: 600 }}>
        LOCAL DB
      </Tag>
    );
  }

  const currentStatus = statusData.syncStatus || 'OFFLINE';
  const meta = STATUS_META[currentStatus] || STATUS_META.OFFLINE;
  const pending = Number(statusData.pendingCount || 0);
  const failed = Number(statusData.failedCount || 0);

  return (
    <Tooltip
      title={`Internet: ${statusData.internetStatus} | Pending: ${pending} | Failed: ${failed} (Click for Sync Dashboard)`}
    >
      <Tag
        color={meta.color}
        icon={meta.icon}
        onClick={() => navigate('/sync')}
        style={{
          margin: 0,
          cursor: 'pointer',
          fontWeight: 700,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          padding: '2px 8px',
          borderRadius: 6,
        }}
      >
        <span>{meta.label}</span>
        {pending > 0 && <span style={{ fontSize: 11, opacity: 0.85 }}>({pending})</span>}
      </Tag>
    </Tooltip>
  );
}
