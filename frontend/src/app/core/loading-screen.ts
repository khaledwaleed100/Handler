/** The full-page loading screen lives in index.html + boot.js, so it can show before the app does. */
export interface LoadingScreen {
  /** Covers the app (the server is slow). */
  show(): void;
  /** The app is ready. The greeting appears only if the person was away for 8 hours or more. */
  done(greeting?: string): void;
  /** Back in an app that stayed open: greets only after 8 hours or more away. */
  greet(greeting: string): void;
}

export const loadingScreen = () => (window as unknown as { handlerSplash?: LoadingScreen }).handlerSplash;
