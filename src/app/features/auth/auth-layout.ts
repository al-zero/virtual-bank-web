import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Icon, Logo } from '../../shared/icon';

/** Split screen for every signed-out page: brand panel on the left, the form on the right. */
@Component({
  selector: 'vb-auth-layout',
  imports: [RouterOutlet, Logo, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth">
      <aside class="hero">
        <vb-logo [size]="40" />
        <div class="hero-copy">
          <h1>Banking that moves<br />at your speed.</h1>
          <p>Hold USD and ZWG side by side, send money in seconds and see every cent, live.</p>
        </div>

        <div class="mock" aria-hidden="true">
          <div class="mock-card">
            <div class="row-between"><span class="chip">USD</span><span class="sub">Virtual Bank</span></div>
            <div class="mock-balance">$12,480.50</div>
            <div class="row-between sub"><span>1023 4567 89</span><span>Active</span></div>
          </div>
          <div class="mock-tx">
            <span class="dot"><vb-icon name="down" [size]="16" /></span>
            <span class="grow">Received from Tariro C.</span>
            <b>+$250.00</b>
          </div>
        </div>

        <ul class="points">
          <li><vb-icon name="shield" [size]="18" /> 6-digit transaction PIN on every transfer</li>
          <li><vb-icon name="lock" [size]="18" /> Daily limits and lockout protection</li>
        </ul>
      </aside>

      <main class="panel">
        <div class="panel-inner fade-in">
          <vb-logo class="mobile-logo" [size]="36" />
          <router-outlet />
        </div>
      </main>
    </div>
  `,
  styles: `
    .auth { min-height: 100dvh; display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); }
    .hero {
      position: relative; overflow: hidden; color: #fff; padding: 48px 56px;
      display: flex; flex-direction: column; gap: 40px;
      background:
        radial-gradient(900px 500px at 110% 110%, rgb(34 211 238 / .35), transparent 60%),
        radial-gradient(700px 400px at -10% -10%, rgb(110 231 183 / .18), transparent 60%),
        linear-gradient(150deg, #06173a 0%, #0b2a5b 45%, #1d4ed8 100%);
    }
    .hero::after {
      content: ''; position: absolute; inset: 0; pointer-events: none; opacity: .5;
      background-image: linear-gradient(rgb(255 255 255 / .05) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / .05) 1px, transparent 1px);
      background-size: 44px 44px; mask-image: linear-gradient(180deg, transparent, #000 30%, #000 70%, transparent);
    }
    .hero > * { position: relative; z-index: 1; }
    .hero-copy h1 { font-size: clamp(2rem, 3.2vw, 2.9rem); font-weight: 800; letter-spacing: -0.035em; }
    .hero-copy p { margin-top: 14px; max-width: 30rem; color: rgb(255 255 255 / .75); font-size: 1.05rem; }
    .mock { display: grid; gap: 14px; max-width: 360px; }
    .mock-card {
      padding: 22px; border-radius: 20px; display: grid; gap: 18px;
      background: linear-gradient(135deg, rgb(255 255 255 / .2), rgb(255 255 255 / .06));
      border: 1px solid rgb(255 255 255 / .22); backdrop-filter: blur(12px);
      box-shadow: 0 30px 60px -30px rgb(0 0 0 / .6); transform: rotate(-3deg);
    }
    .mock-balance { font-size: 2rem; font-weight: 800; letter-spacing: -0.03em; }
    .chip { padding: 2px 10px; border-radius: 999px; background: rgb(255 255 255 / .18); font-weight: 700; font-size: .75rem; }
    .sub { color: rgb(255 255 255 / .7); font-size: .8125rem; }
    .mock-tx {
      display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-radius: 16px; margin-left: 40px;
      background: rgb(255 255 255 / .95); color: #0f172a; font-size: .875rem; box-shadow: 0 20px 40px -20px rgb(0 0 0 / .5);
    }
    .mock-tx b { color: #15803d; }
    .dot { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 10px; background: #e7f7ee; color: #15803d; }
    .points { list-style: none; padding: 0; margin: auto 0 0; display: grid; gap: 10px; color: rgb(255 255 255 / .8); font-size: .9rem; }
    .points li { display: flex; align-items: center; gap: 10px; }
    .panel { display: grid; place-items: center; padding: 40px 24px; }
    .panel-inner { width: 100%; max-width: 420px; }
    .mobile-logo { display: none; margin-bottom: 28px; }
    @media (max-width: 960px) {
      .auth { grid-template-columns: 1fr; }
      .hero { display: none; }
      .mobile-logo { display: inline-flex; }
      .panel { place-items: start center; padding-top: 48px; }
    }
  `,
})
export class AuthLayout {}
