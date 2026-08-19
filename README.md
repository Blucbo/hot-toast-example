# @ngxpert/hot-toast — Bug Reproduction Demo

Minimal Angular 18 app that reproduces two bugs in [`@ngxpert/hot-toast`](https://github.com/ngxpert/hot-toast).  
Both defects verified against **3.1.2** and re-checked against **main** (`6.4.1`) — still present.

## Quick Start

```bash
nvm use          # Node 20
npm install
npm start        # opens http://localhost:4200
```

Click the two buttons on the page to trigger each bug. Errors are captured on-screen and in DevTools Console.

---

## Bug 1 — `addToast()` crash leaves `HotToastRef` without `dispose`

### What happens

When more toasts than `visibleToasts` (default 5) are created **before** the container's first change detection, `addToast()` throws. The ref has already been registered and rendered, but `HotToastRef.appendTo()` never reaches the line that assigns `dispose` — so calling `close()` on that toast later fails with:

```
TypeError: this._dispose is not a function
    at HotToastRef.close (ngxpert-hot-toast.mjs)
```

### Root cause

`addToast()` registers the ref first and assigns `dispose` last, with a call that can throw in between:

```ts
addToast(ref, skipAttachToParent) {
  this.toastRefs.push(ref);                 // 1. ref is registered → will be rendered
  this.toasts.push(ref.getToast());
  if (this.defaultConfig().visibleToasts !== 0
      && this.unGroupedToasts.length > this.defaultConfig().visibleToasts) {
    closeToasts.forEach((t) => {
      if (t.autoClose) this.closeToast(t.id);   // 2. throws here ⬇
    });
  }
  // ...
  return { dispose: () => this.closeToast(toast.id), ... };  // 3. never reached
}
```

`closeToast()` dereferences the `@ViewChildren` query without a guard:

```ts
const comp = this.hotToastComponentList.find(
  (item) => item.toast.id === id
);
```

`hotToastComponentList` is `undefined` until the container's **first** change detection, which is not controlled by the container — it is created via `ViewService.createComponent(...)` + `appRef.attachView(...)`, so nothing runs CD synchronously. Any batch of more than `visibleToasts` toasts created in a single tick hits this window.

### How to reproduce (in this demo)

Click **"💥 Reproduce Bug 1: Batch 10 Toasts"** — creates 10 `loading()` toasts synchronously. Errors appear in the on-page log and DevTools Console.

### Minimal code

```ts
for (let i = 0; i < 10; i++) {
  this.toast.loading('Toast ' + i, { autoClose: true, duration: 5000 });
}
```

### Observed results

| Setup | Result |
|---|---|
| default config, 10 toasts in one tick | 5 × `TypeError: Cannot read properties of undefined (reading 'find')`, 5 refs with `typeof _dispose === 'undefined'` |
| default config, 6 toasts in one tick | 1 throw, 1 broken ref |
| `visibleToasts: 0`, 10 toasts | no throw, no broken refs |
| one `ApplicationRef.tick()` before the batch | no throw, no broken refs |

### Suggested fix

1. **Guard the query** — `this.hotToastComponentList?.find(...)` and `this.hotToastComponentList?.forEach(...)` in `closeToast()`. Toasts that cannot be found yet have not rendered, so there is nothing to close.
2. **Make `addToast()` failure-safe** — assign `dispose` before any optional work, or move the eviction block behind the `return` (e.g. into a microtask), so a throw can never leave a registered ref half-initialised.

---

## Bug 2 — Eviction is indistinguishable from a user dismissal

### What happens

Once Bug 1 is fixed (or worked around), the eviction path works — and closes excess toasts through `HotToastComponent.close()`, which sets `isManualClose = true`. `afterClosed` then emits `{ dismissedByAction: true }`, **exactly like a real user dismissal**:

```ts
this.ngZone.run(() =>
  this.afterClosed.emit({
    dismissedByAction: this.isManualClose,
    id: this.toast.id,
  })
);
```

Any app that uses `dismissedByAction` as a cancel/undo signal (the documented pattern for a CANCEL button in a custom template) will silently treat limit-evicted toasts as cancelled by the user.

### How to reproduce (in this demo)

Click **"⚠️ Reproduce Bug 2: Eviction vs Dismiss"** — creates 8 toasts. Watch the `afterClosed` log: evicted toasts report `dismissedByAction: true`, identical to manual close.

### Suggested fix

Report the reason distinctly — e.g. keep `dismissedByAction: false` for eviction, or add a reason field (`'action' | 'timeout' | 'limit'`) to `HotToastClose`.

---

## Environment

| Package | Version |
|---|---|
| `@ngxpert/hot-toast` | 3.1.2 |
| `@angular/core` | 18.2.x |
| `@ngneat/overview` | 6.1.1 |
| Node.js | 20.x |
| Chrome | 151, macOS |

Both defects re-verified against `main` (6.4.1): `closeToast()` still has no guard and `dispose` is still assigned after the eviction block.
