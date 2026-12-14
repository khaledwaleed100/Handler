import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, finalize, from, switchMap, throwError } from 'rxjs';
import { WakeService } from './wake.service';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

const isApi = (req: HttpRequest<unknown>) => req.url.startsWith(environment.apiUrl);
const isAuthCall = (req: HttpRequest<unknown>) => req.url.startsWith(`${environment.apiUrl}/auth/`);

/**
 * Adds the access token to API calls. If a refresh is already under way (e.g. the
 * app just opened), the call waits for it. If the token has expired (401), it gets
 * a new one with the refresh cookie and retries once, so people are never thrown
 * out of the app every 15 minutes.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isApi(req)) return next(req);
  const auth = inject(AuthService);
  const wake = inject(WakeService);

  // Our own header on every call: the server only accepts the cookie-based calls (refresh, sign-out)
  // with it, which a form or script on another website can't add.
  const marked = req.clone({ setHeaders: { 'X-Requested-With': 'handler' } });
  const withToken = (r: HttpRequest<unknown>) => {
    const token = auth.token();
    return token && !isAuthCall(r) ? r.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : r;
  };

  const send = () => next(withToken(marked)).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status !== 401 || isAuthCall(req)) return throwError(() => err);
      return from(auth.refresh()).pipe(
        switchMap(ok => {
          if (!ok) {
            // Only leave for the login page when the session really ended (not when offline).
            if (!auth.isLoggedIn()) auth.toLogin();
            return throwError(() => err);
          }
          return next(withToken(marked));
        })
      );
    })
  );

  const pending = isAuthCall(req) ? null : auth.pending();
  const result = pending ? from(pending).pipe(switchMap(() => send())) : send();
  // Slow reads and sign-ins mean the server is waking up (uploads and sends may be slow anyway).
  if (req.method !== 'GET' && !isAuthCall(req)) return result;
  const done = wake.track();
  return result.pipe(finalize(done));
};

/** Turns any HTTP error into a human message. */
export const errorMessage = (err: unknown, fallback = 'Something went wrong'): string => {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return navigator.onLine ? 'Can\'t reach the server. Try again in a moment.' : 'You are offline';
    const msg = (err.error as { message?: string } | null)?.message;
    if (typeof msg === 'string' && msg) return msg;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
};
