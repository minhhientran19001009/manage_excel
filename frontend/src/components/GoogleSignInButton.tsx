import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '../api';

type GoogleIdentity = {
  initialize(options: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
  }): void;
  renderButton(host: HTMLElement, options: {
    type: 'standard';
    theme: 'outline';
    size: 'large';
    text: 'signin_with';
    shape: 'rectangular';
    logo_alignment: 'left';
    width: number;
    locale: 'vi';
  }): void;
};

type ButtonStatus = 'loading' | 'ready' | 'disabled' | 'error';

let identityRequest: Promise<GoogleIdentity | null> | undefined;

function getGoogleIdentity() {
  return (window as Window & { google?: { accounts?: { id?: GoogleIdentity } } })
    .google?.accounts?.id;
}

function loadGoogleIdentity() {
  const loaded = getGoogleIdentity();
  if (loaded) return Promise.resolve(loaded);
  if (identityRequest) return identityRequest;

  // Share an in-flight request across remounts, including React Strict Mode.
  identityRequest = new Promise<GoogleIdentity | null>((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;

    const finish = (identity?: GoogleIdentity) => {
      window.clearTimeout(timeout);
      script.removeEventListener('load', handleLoad);
      script.removeEventListener('error', handleError);
      if (!identity) script.remove();
      resolve(identity ?? null);
    };
    const handleLoad = () => finish(getGoogleIdentity());
    const handleError = () => finish();
    const timeout = window.setTimeout(handleError, 10_000);
    script.addEventListener('load', handleLoad);
    script.addEventListener('error', handleError);
    document.head.appendChild(script);
  }).finally(() => { identityRequest = undefined; });

  return identityRequest;
}

export default function GoogleSignInButton({ onCredential }: {
  onCredential: (credential?: string) => void | Promise<void>;
}) {
  const buttonHost = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<ButtonStatus>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const host = buttonHost.current;
    if (!host) return;

    const controller = new AbortController();
    let cancelled = false;
    let settled = false;

    function finish(next: Exclude<ButtonStatus, 'loading'>) {
      if (cancelled || settled) return;
      settled = true;
      window.clearTimeout(timeout);
      controller.abort();
      host?.removeEventListener('load', handleFrameLoad, true);
      if (next !== 'ready') host?.replaceChildren();
      setStatus(next);
    }

    function handleFrameLoad({ target }: Event) {
      // The SDK can insert a placeholder before its interactive iframe loads.
      if (target instanceof HTMLIFrameElement && target.getAttribute('src')?.startsWith('https://accounts.google.com/')) {
        finish('ready');
      }
    }

    const timeout = window.setTimeout(() => finish('error'), 15_000);
    const identityPromise = loadGoogleIdentity().catch(() => null);

    void (async () => {
      try {
        const config = await api.get('/auth/google/config/', { signal: controller.signal });
        if (cancelled || settled) return;
        if (config?.enabled === false) {
          finish('disabled');
          return;
        }
        if (config?.enabled !== true || typeof config.client_id !== 'string' || !config.client_id.trim()) {
          finish('error');
          return;
        }

        const identity = await identityPromise;
        if (cancelled || settled) return;
        if (!identity) {
          finish('error');
          return;
        }

        identity.initialize({
          client_id: config.client_id,
          callback: ({ credential }) => {
            if (!cancelled) void onCredential(credential);
          },
        });

        host.addEventListener('load', handleFrameLoad, true);
        identity.renderButton(host, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'signin_with',
          shape: 'rectangular',
          logo_alignment: 'left',
          width: Math.min(host.clientWidth, 400),
          locale: 'vi',
        });
      } catch {
        finish('error');
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      controller.abort();
      host.removeEventListener('load', handleFrameLoad, true);
      host.replaceChildren();
    };
  }, [attempt, onCredential]);

  return (
    <div className="google-signin-slot">
      <div
        ref={buttonHost}
        className={`google-signin-host${status === 'ready' ? ' is-ready' : ''}`}
        aria-hidden={status !== 'ready'}
        inert={status !== 'ready'}
      />
      {status === 'loading' && (
        <div className="google-signin-status" role="status" aria-label="Đang tải đăng nhập Google">
          <Loader2 size={20} className="google-signin-spinner" aria-hidden="true" />
        </div>
      )}
      {status === 'disabled' && (
        <div className="google-signin-status google-signin-unavailable" role="status">
          Đăng nhập Google chưa được cấu hình. Vui lòng liên hệ quản trị viên.
        </div>
      )}
      {status === 'error' && (
        <div className="google-signin-status google-signin-unavailable">
          <span role="status">Không tải được nút Google.</span>
          <button type="button" className="google-signin-retry" onClick={() => {
            setStatus('loading');
            setAttempt((previous) => previous + 1);
          }}>Thử lại</button>
        </div>
      )}
    </div>
  );
}
