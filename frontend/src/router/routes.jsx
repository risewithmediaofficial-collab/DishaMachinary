import { lazy } from 'react';

import { Navigate } from 'react-router-dom';

const Logout = lazy(() => import('@/pages/Logout.jsx'));
const NotFound = lazy(() => import('@/pages/NotFound.jsx'));

const Customer = lazy(() => import('@/pages/Customer'));
const Supplier = lazy(() => import('@/pages/Supplier'));
const Product = lazy(() => import('@/pages/Product'));
const Inventory = lazy(() => import('@/pages/Inventory'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Pos = lazy(() => import('@/pages/Pos'));
const Quote = lazy(() => import('@/pages/Quote'));
const Invoice = lazy(() => import('@/pages/Invoice'));
const InvoiceCreate = lazy(() => import('@/pages/Invoice/InvoiceCreate'));

const InvoiceRead = lazy(() => import('@/pages/Invoice/InvoiceRead'));
const InvoiceUpdate = lazy(() => import('@/pages/Invoice/InvoiceUpdate'));
const InvoiceRecordPayment = lazy(() => import('@/pages/Invoice/InvoiceRecordPayment'));

const Payment = lazy(() => import('@/pages/Payment/index'));
const PaymentRead = lazy(() => import('@/pages/Payment/PaymentRead'));
const PaymentUpdate = lazy(() => import('@/pages/Payment/PaymentUpdate'));
const Expense = lazy(() => import('@/pages/Expense'));

const Settings = lazy(() => import('@/pages/Settings/Settings'));

const Profile = lazy(() => import('@/pages/Profile'));
const SyncDashboard = lazy(() => import('@/pages/SyncDashboard'));

const About = lazy(() => import('@/pages/About'));

let routes = {
  expense: [],
  default: [
    {
      path: '/login',
      element: <Navigate to="/" />,
    },
    {
      path: '/logout',
      element: <Logout />,
    },
    {
      path: '/about',
      element: <About />,
    },
    {
      path: '/',
      element: <Dashboard />,
    },
    {
      path: '/pos',
      element: <Pos />,
    },
    {
      path: '/customer',
      element: <Customer />,
    },
    {
      path: '/supplier',
      element: <Supplier />,
    },
    {
      path: '/product',
      element: <Product />,
    },
    {
      path: '/inventory',
      element: <Inventory />,
    },
    {
      path: '/quote',
      element: <Quote />,
    },
    {
      path: '/invoice',
      element: <Invoice />,
    },
    {
      path: '/invoice/create',
      element: <InvoiceCreate />,
    },
    {
      path: '/invoice/read/:id',
      element: <InvoiceRead />,
    },
    {
      path: '/invoice/update/:id',
      element: <InvoiceUpdate />,
    },
    {
      path: '/invoice/pay/:id',
      element: <InvoiceRecordPayment />,
    },
    {
      path: '/payment',
      element: <Payment />,
    },
    {
      path: '/expense',
      element: <Expense />,
    },
    {
      path: '/payment/read/:id',
      element: <PaymentRead />,
    },
    {
      path: '/payment/update/:id',
      element: <PaymentUpdate />,
    },
    {
      path: '/settings',
      element: <Settings />,
    },
    {
      path: '/settings/edit/:settingsKey',
      element: <Settings />,
    },
    {
      path: '/profile',
      element: <Profile />,
    },
    {
      path: '/sync',
      element: <SyncDashboard />,
    },
    {
      path: '*',
      element: <NotFound />,
    },
  ],
};

export default routes;
