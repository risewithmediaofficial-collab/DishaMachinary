import { useLayoutEffect } from 'react';
import { useEffect } from 'react';
import { selectAppSettings } from '@/redux/settings/selectors';
import { useDispatch, useSelector } from 'react-redux';

import { Layout } from 'antd';
import { useLocation } from 'react-router-dom';

import { useAppContext } from '@/context/appContext';

import Navigation from '@/apps/Navigation/NavigationContainer';

import HeaderContent from '@/apps/Header/HeaderContainer';
import PageLoader from '@/components/PageLoader';

import { settingsAction } from '@/redux/settings/actions';

import { selectSettings } from '@/redux/settings/selectors';

import AppRouter from '@/router/AppRouter';

import useResponsive from '@/hooks/useResponsive';

import storePersist from '@/redux/storePersist';

export default function ErpCrmApp() {
  const { Content } = Layout;
  const { pathname } = useLocation();
  const isPosRoute = pathname === '/pos';

  const { isMobile } = useResponsive();

  const dispatch = useDispatch();

  useLayoutEffect(() => {
    dispatch(settingsAction.list({ entity: 'setting' }));
  }, []);

  const { isSuccess: settingIsloaded } = useSelector(selectSettings);

  const AppFooter = () => (
    <footer
      style={{
        textAlign: 'center',
        padding: '14px 12px 10px',
        marginTop: 18,
        borderTop: '1px solid #e2e8f0',
        fontSize: 12.5,
        color: '#64748b',
      }}
    >
      <span>
        Made with <span style={{ color: '#ef4444' }}>❤️</span> by{' '}
        <strong style={{ color: '#0f172a' }}>RiseWithMedia</strong>
      </span>
      <span style={{ margin: '0 8px' }}>|</span>
      <span>
        For queries / help contact:{' '}
        <a
          href="https://risewithmedia.com/contact"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: '#2563eb', fontWeight: 600 }}
        >
          risewithmedia.com/contact
        </a>
        {' · '}
        <a href="tel:9342544648" style={{ color: '#0f172a', fontWeight: 600 }}>
          📞 9342544648
        </a>
      </span>
    </footer>
  );

  if (settingIsloaded)
    return (
      <Layout hasSider={!isMobile} className={isPosRoute ? 'pos-shell' : undefined}>
        <Navigation />

        {isMobile ? (
          <Layout className={isPosRoute ? 'pos-content-shell' : undefined} style={{ marginLeft: 0 }}>
            <HeaderContent />
            <Content
              className={isPosRoute ? 'pos-content' : undefined}
              style={{
                margin: '8px auto 16px',
                overflowY: 'auto',
                overflowX: 'hidden',
                width: '100%',
                padding: '0 8px',
                maxWidth: 'none',
              }}
            >
              <AppRouter />
              <AppFooter />
            </Content>
          </Layout>
        ) : (
          <Layout
            className={isPosRoute ? 'pos-content-shell' : undefined}
            style={{
              marginLeft: 256,
              height: '100dvh',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              minWidth: 0,
            }}
          >
            <HeaderContent />
            <Content
              className={isPosRoute ? 'pos-content' : undefined}
              style={{
                flex: 1,
                overflowY: 'auto',
                overflowX: 'hidden',
                padding: isPosRoute ? '12px 20px 32px' : '16px 32px 24px',
                maxWidth: '100%',
              }}
            >
              <div style={{ maxWidth: 1400, margin: '0 auto', width: '100%' }}>
                <AppRouter />
                <AppFooter />
              </div>
            </Content>
          </Layout>
        )}
      </Layout>
    );
  else return <PageLoader />;
}
