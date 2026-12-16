import { TestBed } from '@angular/core/testing';
import { SkeletonComponent } from './skeleton.component';

describe('Skeleton', () => {
  it('shows placeholders while loading', () => {
    const f = TestBed.createComponent(SkeletonComponent);
    f.detectChanges();
    expect(f.nativeElement.querySelector('.skeleton')).not.toBeNull();
    expect(f.nativeElement.querySelector('button')).toBeNull();
  });

  it('offers Try again instead of shimmering forever when loading failed', () => {
    const f = TestBed.createComponent(SkeletonComponent);
    f.componentRef.setInput('failed', true);
    let retried = 0;
    f.componentInstance.retry.subscribe(() => retried++);
    f.detectChanges();
    expect(f.nativeElement.querySelector('.skeleton')).toBeNull();
    (f.nativeElement.querySelector('button') as HTMLButtonElement).click();
    expect(retried).toBe(1);
  });
});
