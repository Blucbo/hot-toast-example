import { ChangeDetectorRef, Component, inject, TemplateRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HotToastService } from '@ngxpert/hot-toast';
import { DemoErrorHandler } from './app.config';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent {
  private cdr = inject(ChangeDetectorRef);
  private toast = inject(HotToastService);

  /** Shared error log from DemoErrorHandler */
  get errors() {
    return DemoErrorHandler.errors;
  }

  /** Log entries for Bug 2 — afterClosed observations */
  afterClosedLog: { id: string; dismissedByAction: boolean; source: string }[] = [];

  /** Whether Bug 1 reproduction is running */
  bug1Running = false;

  /** Whether Bug 2 reproduction is running */
  bug2Running = false;

  @ViewChild('closableToast') closableToastTpl!: TemplateRef<any>;

  /**
   * Bug 1: Create 10 loading toasts in a single tick.
   *
   * With the default visibleToasts = 5, the 6th toast triggers the
   * eviction branch in addToast(). At that point hotToastComponentList
   * is still undefined (no CD has run yet), so closeToast() throws
   * "Cannot read properties of undefined (reading 'find')".
   *
   * The ref is already registered but appendTo() never reaches the
   * line that assigns `dispose`, so calling toastRef.close() later
   * throws "this._dispose is not a function".
   */
  reproduceBug1(): void {
    this.bug1Running = true;
    DemoErrorHandler.errors.length = 0;

    const refs: { index: number; ref: any; disposeType: string }[] = [];

    // Create 10 toasts synchronously — no CD runs between them
    for (let i = 0; i < 10; i++) {
      try {
        const ref = this.toast.loading(`Toast #${i + 1}`, {
          autoClose: true,
          duration: 8000,
        });
        refs.push({ index: i + 1, ref, disposeType: typeof (ref as any)?._dispose });
      } catch (e: any) {
        const message = e instanceof Error ? e.message : String(e);
        DemoErrorHandler.errors.push({
          message: `[Creation] Toast #${i + 1}: ${message}`,
          timestamp: new Date(),
        });
        console.warn(`Toast #${i + 1} threw during creation:`, e);
      }
    }
    this.cdr.detectChanges();

    // Check which refs have a working dispose
    setTimeout(() => {
      refs.forEach((r) => {
        const disposeType = typeof r.ref?.close;
        console.log(
          `Toast #${r.index}: close is ${disposeType}, _dispose was ${r.disposeType}`
        );
      });

      // Try to close each ref — some will throw
      refs.forEach((r) => {
        try {
          r.ref?.close();
        } catch (e: any) {
          const message = e instanceof Error ? e.message : String(e);
          DemoErrorHandler.errors.push({
            message: `[Close] Toast #${r.index}: ${message}`,
            timestamp: new Date(),
          });
          console.error(`Toast #${r.index} failed on close:`, e);
        }
      });
      this.bug1Running = false;
      this.cdr.detectChanges();
    }, 500);
  }

  /**
   * Bug 2: Eviction reports dismissedByAction: true.
   *
   * When visibleToasts limit is reached, excess toasts are closed via
   * HotToastComponent.close() which sets isManualClose = true.
   * afterClosed then emits { dismissedByAction: true } — identical
   * to a real user clicking a close/cancel button.
   *
   * We use ApplicationRef.tick() before creating toasts to avoid Bug 1,
   * so we can observe Bug 2 in isolation.
   */
  reproduceBug2(): void {
    this.bug2Running = true;
    this.afterClosedLog = [];

    // Stagger creation: create one toast first, wait for CD, then create the batch
    // This ensures the container is initialized before the eviction branch runs
    const warmup = this.toast.show('Warmup toast (initialising container...)', {
      duration: 800,
      autoClose: true,
    });

    const createBatch = () => {
      for (let i = 0; i < 8; i++) {
        const ref = this.toast.show(`Eviction toast #${i + 1}`, {
          autoClose: true,
          duration: 15000,
          dismissible: true,
        });

        ref.afterClosed.subscribe((event) => {
          this.afterClosedLog.push({
            id: `Toast #${i + 1}`,
            dismissedByAction: event.dismissedByAction,
            source:
              event.dismissedByAction
                ? '⚠️ dismissedByAction: true (BUG: automatic eviction reported as user manual action!)'
                : '✅ dismissedByAction: false (natural timeout)',
          });
          this.cdr.detectChanges();
        });
      }
      this.bug2Running = false;
      this.cdr.detectChanges();
    };

    setTimeout(() => {
      createBatch();
    }, 300);
  }

  clearErrors(): void {
    DemoErrorHandler.errors.length = 0;
    this.cdr.detectChanges();
  }

  clearAfterClosedLog(): void {
    this.afterClosedLog = [];
    this.cdr.detectChanges();
  }
}
