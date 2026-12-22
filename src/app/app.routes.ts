import { Routes } from '@angular/router';
import { signedInGuard, signedOutGuard } from './core/guards';

export const routes: Routes = [
  // Signed-in pages first: for '/' the router must not settle on the auth layout with an empty outlet.
  {
    path: '',
    canActivate: [signedInGuard],
    loadComponent: () => import('./features/shell/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', title: 'Home · Virtual Bank', loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard) },
      { path: 'accounts', title: 'Accounts · Virtual Bank', loadComponent: () => import('./features/accounts/accounts').then((m) => m.Accounts) },
      { path: 'accounts/:number', title: 'Account · Virtual Bank', loadComponent: () => import('./features/accounts/account-detail').then((m) => m.AccountDetail) },
      { path: 'withdraw', title: 'Withdraw · Virtual Bank', loadComponent: () => import('./features/withdraw/withdraw').then((m) => m.Withdraw) },
      { path: 'convert', title: 'Convert · Virtual Bank', loadComponent: () => import('./features/convert/convert').then((m) => m.Convert) },
      { path: 'move', title: 'Move money · Virtual Bank', loadComponent: () => import('./features/move/move').then((m) => m.MoveMoney) },
      { path: 'add-money', title: 'Add money · Virtual Bank', loadComponent: () => import('./features/topup/add-money').then((m) => m.AddMoney) },
      { path: 'send', title: 'Send money · Virtual Bank', loadComponent: () => import('./features/transfer/send').then((m) => m.Send) },
      { path: 'operations/paypal', title: 'PayPal account · Virtual Bank', loadComponent: () => import('./features/ops/paypal-account').then((m) => m.PayPalAccount) },
      { path: 'settings', title: 'Settings · Virtual Bank', loadComponent: () => import('./features/settings/settings').then((m) => m.Settings) },
    ],
  },
  {
    path: '',
    loadComponent: () => import('./features/auth/auth-layout').then((m) => m.AuthLayout),
    children: [
      { path: 'login', canActivate: [signedOutGuard], title: 'Sign in · Virtual Bank', loadComponent: () => import('./features/auth/login').then((m) => m.Login) },
      { path: 'register', canActivate: [signedOutGuard], title: 'Open an account · Virtual Bank', loadComponent: () => import('./features/auth/register').then((m) => m.Register) },
      { path: 'activate', title: 'Activate · Virtual Bank', loadComponent: () => import('./features/auth/activate').then((m) => m.Activate) },
      { path: 'forgot-password', title: 'Forgot password · Virtual Bank', loadComponent: () => import('./features/auth/password-recovery').then((m) => m.ForgotPassword) },
      { path: 'reset-password', title: 'Reset password · Virtual Bank', loadComponent: () => import('./features/auth/password-recovery').then((m) => m.ResetPassword) },
    ],
  },
  { path: '**', redirectTo: '' },
];
