import React from 'react';
import { render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { MemoryRouter } from 'react-router-dom';
import { useSharedAuth } from './session';
import IdentityPanel from './IdentityPanel';
jest.mock('./session', () => ({ useSharedAuth: jest.fn() }));
const identity = useSharedAuth as unknown as jest.Mock;
beforeEach(() => { Object.defineProperty(window, 'matchMedia', { configurable: true, value: jest.fn(() => ({ matches: false,
  addListener: jest.fn(), removeListener: jest.fn(), addEventListener: jest.fn(), removeEventListener: jest.fn() })) }); });
it.each([
  { roles: ['ADMIN'], label: 'Quản lý hóa đơn', path: '/admin/invoices' },
  { roles: ['CUSTOMER'], label: 'Hóa đơn của tôi', path: '/account/invoices' },
  { roles: ['CUSTOMER', 'ADMIN'], label: 'Quản lý hóa đơn', path: '/admin/invoices' },
])('shows the invoice action for $roles and honest missing profile fields', ({ roles, label, path }) => {
  identity.mockReturnValue({ user: { displayName: 'Nguyễn An', username: null, email: null, emailVerified: false, roles, status: 'ACTIVE' } });
  render(<MemoryRouter><MantineProvider><IdentityPanel/></MantineProvider></MemoryRouter>);
  expect(screen.getByRole('heading', { name: 'Thông tin tài khoản' })).toBeVisible();
  expect(screen.getByText('Nguyễn An')).toBeVisible(); expect(screen.getByText('Chưa có email')).toBeVisible();
  expect(screen.getByText('Chưa có email để xác minh')).toBeVisible(); expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', path);
  expect(screen.queryByRole('link', { name: roles.includes('ADMIN') ? 'Hóa đơn của tôi' : 'Quản lý hóa đơn' }))
    .not.toBeInTheDocument();
});
it('distinguishes an existing unverified email from a verified email', () => {
  const user = { displayName: 'An', username: 'an', email: 'an@example.test', emailVerified: false, roles: ['ADMIN'], status: 'ACTIVE' };
  identity.mockReturnValue({ user }); const view = render(<MemoryRouter><MantineProvider><IdentityPanel/></MantineProvider></MemoryRouter>);
  expect(screen.getByText('Chưa xác minh')).toBeVisible();
  identity.mockReturnValue({ user: { ...user, emailVerified: true } });
  view.rerender(<MemoryRouter><MantineProvider><IdentityPanel/></MantineProvider></MemoryRouter>);
  expect(screen.getByText('Đã xác minh')).toBeVisible(); expect(screen.queryByText('Chưa xác minh')).not.toBeInTheDocument();
});
