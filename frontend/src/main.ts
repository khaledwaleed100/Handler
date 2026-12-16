import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';

// iPhone Safari only shows :active press styles on a page that listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true });

bootstrapApplication(AppComponent, appConfig)
  .catch((err) => console.error(err));
