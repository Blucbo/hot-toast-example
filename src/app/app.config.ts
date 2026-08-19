import {
  ApplicationConfig,
  ErrorHandler,
  Injectable,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideHotToastConfig } from '@ngxpert/hot-toast';

/**
 * Custom ErrorHandler that captures errors into a shared array
 * so the demo can display them on-screen.
 */
@Injectable()
export class DemoErrorHandler implements ErrorHandler {
  static errors: { message: string; timestamp: Date }[] = [];

  handleError(error: unknown): void {
    const msg =
      error instanceof Error ? error.message : String(error);
    DemoErrorHandler.errors.push({ message: msg, timestamp: new Date() });
    // Also log to console so DevTools shows the error
    console.error('[DemoErrorHandler]', error);
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideHotToastConfig(),
    { provide: ErrorHandler, useClass: DemoErrorHandler },
  ],
};
