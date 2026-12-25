import { TestBed } from '@angular/core/testing';
import { SwPush } from '@angular/service-worker';
import { NEVER, of } from 'rxjs';
import { Api } from '../api.service';
import { AuthService } from '../auth.service';
import { PushService } from './push.service';

describe('PushService.detach (signing out)', () => {
  const setup = (subscription: unknown) => {
    const removePush = jasmine.createSpy('removePush').and.resolveTo({ ok: true });
    TestBed.configureTestingModule({
      providers: [
        { provide: SwPush, useValue: { isEnabled: true, subscription } },
        { provide: Api, useValue: { removePush } },
        { provide: AuthService, useValue: { pushKey: () => null } }
      ]
    });
    return { push: TestBed.inject(PushService), removePush };
  };

  it('does not block signing out when the service worker never answers', async () => {
    const { push, removePush } = setup(NEVER);
    await push.detach(20);
    expect(removePush).not.toHaveBeenCalled();
  });

  it('removes this phone\'s subscription when there is one', async () => {
    const { push, removePush } = setup(of({ endpoint: 'https://push.example/1' }));
    await push.detach();
    expect(removePush).toHaveBeenCalledOnceWith('https://push.example/1');
  });
});
