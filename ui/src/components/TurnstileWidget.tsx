import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

type TurnstileApi = {
  render: (el: HTMLElement, opts: { sitekey: string; callback: (token: string) => void; theme?: "light" | "dark" | "auto" }) => string;
  reset: (widgetId?: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

// The Turnstile script is loaded at most once per page, even if multiple
// TurnstileWidget instances mount over the component's lifetime (e.g. one in
// the template-confirm card, another in the profile-review step).
let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>("script[data-turnstile]");
    const onReady = () => resolve(window.turnstile!);
    if (existing) {
      if (window.turnstile) resolve(window.turnstile);
      else existing.addEventListener("load", onReady, { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.dataset.turnstile = "true";
    script.addEventListener("load", onReady, { once: true });
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export interface TurnstileHandle {
  reset: () => void;
}

/** Renders a Cloudflare Turnstile widget and reports completed tokens via onToken. */
const TurnstileWidget = forwardRef<TurnstileHandle, { siteKey: string; onToken: (token: string) => void }>(
  ({ siteKey, onToken }, ref) => {
    const elRef = useRef<HTMLDivElement>(null);
    const widgetId = useRef<string | undefined>(undefined);

    useEffect(() => {
      let cancelled = false;
      loadTurnstile().then((turnstile) => {
        if (cancelled || !elRef.current) return;
        widgetId.current = turnstile.render(elRef.current, { sitekey: siteKey, callback: onToken, theme: "light" });
      });
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [siteKey]);

    useImperativeHandle(ref, () => ({
      reset: () => {
        if (widgetId.current) window.turnstile?.reset(widgetId.current);
      },
    }));

    return <div ref={elRef} />;
  },
);
TurnstileWidget.displayName = "TurnstileWidget";

export default TurnstileWidget;
