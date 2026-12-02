import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { InfoService, InfoTopic } from '../../core/info.service';
import { TPipe } from '../../core/i18n/i18n.service';
import { IconComponent } from './icon.component';

/** The ⓘ next to a screen's title. */
@Component({
  selector: 'app-info',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, IconComponent],
  host: { class: 'inline-flex shrink-0' },
  template: `<button type="button" class="icon-btn" (click)="info.topic.set(topic())" [attr.aria-label]="'info.open' | t"><app-icon name="info" /></button>`
})
export class InfoButtonComponent {
  info = inject(InfoService);
  topic = input.required<InfoTopic>();
}
